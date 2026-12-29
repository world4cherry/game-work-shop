import type {Control,Level} from './types'
import {createPressGroup} from './press-groups'
import {createSlideLatch,type CompletionPhase,type LatchEvent,type ReturnEvent,type ReturnSource} from './slide-latch'

const clamp=(v:number)=>Math.max(0,Math.min(1,v))
const clean=(v:number)=>v===0?0:v
const mix=(a:number,b:number,t:number)=>clean(t===0?a:t===1?b:a+(b-a)*t)
// Normalising the starting position and adding a drag can put a half-step
// just below its boundary. Resolve rounding noise toward the higher index.
const ratioRoundoff=2*Number.EPSILON
function nearestStop(stops:NonNullable<Control['stops']>,q:number){
  let low=0,high=stops.length-1
  const roundoff=(stops[high].q-stops[0].q)*ratioRoundoff
  while(low<high){
    const i=(low+high)>>1
    const a=stops[i].q,b=stops[i+1].q
    if(q<=a||q<(a+b)/2-roundoff)high=i
    else low=i+1
  }
  return low
}

type InputEvent='activate'|'changed'|'released'
type SignalValues=Readonly<Record<string,number|boolean>>
export type ControlEvent=LatchEvent|{object:string,control:string}&(
  {kind:InputEvent,sequence?:number}|
  {kind:'latched'|'unlatched',sequence:number,group:string,source:string}
)
export type ControlChange=(phase:'down'|'drag'|'up'|'cancel',object:string,state:ControlState,events:ControlEvent[],sequence:number)=>void
export type ControlState={
  spec:Control,q:number,committed:number,active:boolean,enabled:boolean,
  ratio:number,value:number,on:boolean,index:number,activations:number,latched?:boolean,
  returning?:boolean,cycle?:number,returnSource?:ReturnSource
}

function entry(object:string,spec:Control){
  const {min,max,initial,steps,stops,type}=spec
  const state:ControlState={spec,q:initial,committed:initial,active:false,enabled:true,
    ratio:0,value:0,on:false,index:0,activations:0}
  let accumulator=0,correction=0,remaining=0
  const duration=spec.returnSteps??6
  const initialStep=spec.strict&&steps?Math.round((initial-min)/(max-min)*steps):undefined
  function show(q:number){
    const index=stops?nearestStop(stops,q):0
    const stop=stops?.[index]
    state.q=clean(stop?.q??q)
    const t=clamp((state.q-min)/(max-min))
    state.ratio=t
    if(stop){
      state.index=index
      state.value=clean(stop.value)
      return
    }
    state.index=steps?Math.round(t*steps):Number(t===1)
    const [a,b]=spec.map??[min,max]
    state.value=spec.map||spec.reverse?mix(a,b,spec.reverse?1-t:t):state.q
    state.on=type==='toggle'&&q===max
  }
  function preview(t:number){
    // Accumulate continuous travel, independent of the displayed detent.
    // Discard motion outside the range so reversing works immediately.
    accumulator=clamp(t)
    if(!steps)return show(mix(min,max,accumulator))
    const index=Math.round((spec.strict?accumulator+ratioRoundoff:accumulator)*steps)
    // Reuse the declared position to avoid a spurious change on decimal steps.
    show(index===initialStep?initial:mix(min,max,index/steps))
  }
  show(initial)
  const latch=spec.latch&&createSlideLatch(object,state,show)
  return {
    object,state,latch,sequence:0,
    hold(pressed:boolean){
      state.latched=pressed
      state.committed=pressed?spec.pressed!:initial
      show(state.committed)
    },
    down(){
      if(state.active||!state.enabled||spec.driver==='link'||latch?.blocked())return false
      if(type==='press'&&spec.requireReturn&&remaining>0)return false
      state.active=true
      remaining=0
      accumulator=state.ratio
      correction=0
      if(type==='press')show(spec.pressed!)
      return true
    },
    drag(delta:number){
      if(!state.active||type==='press'||type==='toggle'||!Number.isFinite(delta))return
      if(!spec.strict&&!stops)return preview(accumulator+delta)
      if(delta===0)return
      if(latch)return latch.drag(delta)
      // Compensated summation keeps long drags on the same half-step as
      // a single sample. Reaching a limit also discards the correction.
      const increment=delta-correction
      const next=accumulator+increment
      correction=next>0&&next<1?(next-accumulator)-increment:0
      preview(next)
    },
    finish(inside:boolean,cancel:boolean,emit:(kind:InputEvent)=>void,accepted=true){
      if(!state.active)return
      state.active=false
      correction=0
      if(latch){
        if(latch.finish(cancel))emit('changed')
        if(!cancel)emit('released')
        return
      }
      if(state.latched!==undefined)show(state.committed)
      else if(type==='press')remaining=duration
      if(cancel||!inside&&(type==='press'||type==='toggle')){
        if(type!=='press')show(state.committed)
        return
      }
      if(type==='toggle')show(state.on?min:max)
      if(type==='hinge'&&spec.snap&&(!spec.strict||state.q!==state.committed)){
        if(state.ratio<=spec.snap)show(min)
        else if(state.ratio>=1-spec.snap)show(max)
      }
      const changed=type!=='press'&&state.committed!==state.q
      if(changed)state.committed=state.q
      if(accepted&&(type==='press'||type==='toggle')){state.activations++;emit('activate')}
      if(changed)emit('changed')
      emit('released')
    },
    drive(t:number){
      if(spec.driver!=='link'||!Number.isFinite(t))return false
      preview(t)
      state.committed=state.q
      return true
    },
    step(){
      if(remaining>0)show(mix(initial,spec.pressed!,--remaining/duration))
    }
  }
}

// Key by body first. A role is a hit domain, an id is a stable gameplay address.
export function createControls(level:Pick<Level,'objects'>){
  const rows=level.objects.flatMap(o=>(o.controls??[]).map(c=>entry(o.id,c)))
  type Row=typeof rows[number]
  const groups=new Map<Row,ReturnType<typeof createPressGroup<Row>>>()
  const latches=rows.flatMap(r=>r.latch?[r.latch]:[])
  let layers=latches.length?[latches]:[]
  const cancels=new Map<Row,NonNullable<Row['latch']>>()
  const bodies=new Map(level.objects.filter(o=>o.controls?.length).map(o=>{
    const own=rows.filter(r=>r.object===o.id)
    const ids=new Map(own.map(r=>[r.state.spec.id,r]))
    for(const row of own){
      const cancel=row.state.spec.latch?.cancelControl
      if(cancel)cancels.set(ids.get(cancel)!,row.latch!)
    }
    for(const spec of o.pressGroups??[]){
      const group=createPressGroup(spec,ids)
      for(const row of group.rows)groups.set(row,group)
    }
    return [o.id,{roles:new Map(own.map(r=>[r.state.spec.part,r])),ids}]
  }))
  const events:ControlEvent[]=[]
  let listener:ControlChange|undefined,sequence=0
  let mechanical:((events:ReturnEvent[],depth?:number)=>SignalValues|void)|undefined
  function notify(batch:ReturnEvent[],depth?:number){
    if(!batch.length&&depth===undefined)return
    events.push(...batch)
    return mechanical?.(batch,depth)
  }
  const publish=(phase:Parameters<ControlChange>[0],row:Row,from=events.length)=>{
    listener?.(phase,row.object,row.state,events.slice(from),row.sequence)
  }
  const find=(id:string,part:string)=>bodies.get(id)?.roles.get(part)
  function interrupt(row:Row){
    row.finish(false,true,()=>{})
    publish('cancel',row)
  }
  const cancel=(id?:string,part?:string)=>{
    for(const row of rows)if((id===undefined||row.object===id)&&(part===undefined||row.state.spec.part===part))
      if(row.state.active)interrupt(row)
  }
  return {
    get:(id:string,part:string)=>find(id,part)?.state,
    byId:(id:string,key:string)=>bodies.get(id)?.ids.get(key)?.state,
    sequence(id:string,part:string){
      const row=find(id,part)
      return row?.state.active?row.sequence:undefined
    },
    detached:(id:string,part:string,sequence:number)=>find(id,part)?.latch?.detached(sequence)??false,
    sampleCompletions(values:SignalValues,phase:CompletionPhase){
      for(const latch of latches)latch.sample(values,phase)
    },
    // A companion losing enable invalidates the primary capture immediately.
    setEnabled(id:string,key:string,enabled:boolean){
      const row=bodies.get(id)?.ids.get(key)
      if(!row||row.state.enabled===enabled)return false
      row.state.enabled=enabled
      if(enabled)return false
      const group=groups.get(row),active=group?group.active():row
      if(!active?.state.active||group?.enabled(active))return false
      interrupt(active)
      return true
    },
    listen(fn:ControlChange,onMechanical?:typeof mechanical,depths?:Map<string,Map<string,number>>){
      listener=fn
      mechanical=onMechanical
      if(!depths?.size)return
      layers=[]
      for(const row of rows)if(row.latch){
        const depth=depths.get(row.object)!.get(row.state.spec.id)!
        ;(layers[depth]??=[]).push(row.latch)
      }
    },
    active:()=>rows.filter(r=>r.state.active).map(r=>({object:r.object,control:r.state.spec.id})),
    down(id:string,part:string){
      const row=find(id,part)
      if(!row)return false
      const group=groups.get(row)
      if(group&&(group.active()||!group.enabled(row)))return false
      if(!row.down())return false
      row.sequence=++sequence
      row.latch?.begin(row.sequence)
      publish('down',row)
      return row.state.active
    },
    drag(id:string,part:string,delta:number){
      const row=find(id,part)
      if(!row?.state.active)return
      row.drag(delta)
      publish('drag',row)
    },
    up(id:string,part:string,inside:boolean){
      const row=find(id,part)
      if(!row?.state.active)return
      const group=groups.get(row)
      if(group&&!group.enabled(row))return interrupt(row)
      const from=events.length,control=row.state.spec.id
      const changes=inside?group?.commit(control):undefined
      row.finish(inside,false,kind=>{
        if(kind==='activate')cancels.get(row)?.cancel(row.sequence)
        if(!group&&!row.latch){events.push({object:id,control,kind});return}
        events.push({object:id,control,kind,sequence:row.sequence})
        if(row.latch&&kind==='changed')events.push({object:id,control,kind:'latched',
          sequence:row.sequence,cycle:row.sequence,source:control})
        if(group&&kind==='activate'&&changes)for(const change of changes)
          events.push({object:id,...change,group:group.id,source:control,sequence:row.sequence})
      },!group||changes!==undefined)
      publish('up',row,from)
    },
    cancel,
    drive:(id:string,key:string,t:number)=>bodies.get(id)?.ids.get(key)?.drive(t)??false,
    step(sample?:()=>void){
      for(const row of rows)row.step()
      if(latches.length){
        const arrived=notify(latches.flatMap(l=>l.advance()??[]))
        if(arrived)for(const latch of latches)latch.sample(arrived,'mechanical')
      }
      sample?.()
      // Sample a dependent latch only after all its upstream transitions and
      // writes have settled. Peers in a layer always commit as a single batch.
      let settled:SignalValues|undefined
      for(const [depth,layer] of layers.entries()){
        if(settled)for(const latch of layer)latch.sample(settled,'mechanical')
        const batch=layer.flatMap(l=>l.resolve()??[])
        // A previous layer may have changed a window whose last dependency
        // has only now settled, even when this layer emits nothing.
        if(!batch.length&&!settled)continue
        const next=notify(batch,depth)
        if(next)settled=next
      }
      return events.splice(0)
    },
    snapshot(){
      return Object.fromEntries(Array.from(bodies,([id,b])=>[id,Object.fromEntries(
        Array.from(b.ids,([key,r])=>{const {spec,...data}=r.state;return [key,data] as const})
      )]))
    },
    dispose(){
      listener=mechanical=undefined
      cancel()
      rows.length=events.length=latches.length=layers.length=0
      bodies.clear();groups.clear();cancels.clear()
    }
  }
}
