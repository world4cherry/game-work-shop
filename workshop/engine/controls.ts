import type {Control,Level} from './types'

const clamp=(v:number)=>Math.max(0,Math.min(1,v))
const clean=(v:number)=>v===0?0:v
const mix=(a:number,b:number,t:number)=>clean(t===0?a:t===1?b:a+(b-a)*t)
export type ControlEvent={object:string,control:string,kind:'activate'|'changed'|'released'}
export type ControlChange=(phase:'down'|'drag'|'up'|'cancel',object:string,state:ControlState,events:ControlEvent[])=>void
export type ControlState={
  spec:Control,q:number,committed:number,active:boolean,enabled:boolean,
  ratio:number,value:number,on:boolean,index:number,activations:number
}

function entry(object:string,spec:Control){
  const {min,max,initial,steps,type}=spec
  const state:ControlState={spec,q:initial,committed:initial,active:false,enabled:true,
    ratio:0,value:0,on:false,index:0,activations:0}
  let accumulator=0,remaining=0
  const duration=spec.returnSteps??6
  function show(q:number){
    state.q=clean(q)
    const t=clamp((q-min)/(max-min))
    state.ratio=t
    state.index=steps?Math.round(t*steps):Number(t===1)
    const [a,b]=spec.map??[min,max]
    state.value=spec.map||spec.reverse?mix(a,b,spec.reverse?1-t:t):state.q
    state.on=type==='toggle'&&q===max
  }
  function preview(t:number){
    accumulator=clamp(t)
    show(mix(min,max,steps?Math.round(accumulator*steps)/steps:accumulator))
  }
  show(initial)
  return {
    object,state,
    down(){
      if(state.active||!state.enabled||spec.driver==='link')return false
      if(type==='press'&&spec.requireReturn&&remaining>0)return false
      state.active=true
      remaining=0
      accumulator=state.ratio
      if(type==='press')show(spec.pressed!)
      return true
    },
    drag(delta:number){
      if(state.active&&type!=='press'&&type!=='toggle'&&Number.isFinite(delta))preview(accumulator+delta)
    },
    finish(inside:boolean,cancel:boolean,emit:(kind:ControlEvent['kind'])=>void){
      if(!state.active)return
      state.active=false
      if(type==='press')remaining=duration
      if(cancel||!inside&&(type==='press'||type==='toggle')){
        if(type!=='press')show(state.committed)
        return
      }
      if(type==='toggle')show(state.on?min:max)
      if(type==='hinge'&&spec.snap){
        if(state.ratio<=spec.snap)show(min)
        else if(state.ratio>=1-spec.snap)show(max)
      }
      const changed=type!=='press'&&state.committed!==state.q
      if(changed)state.committed=state.q
      if(type==='press'||type==='toggle'){state.activations++;emit('activate')}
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
  const bodies=new Map(level.objects.filter(o=>o.controls?.length).map(o=>{
    const own=rows.filter(r=>r.object===o.id)
    return [o.id,{roles:new Map(own.map(r=>[r.state.spec.part,r])),ids:new Map(own.map(r=>[r.state.spec.id,r]))}]
  }))
  const events:ControlEvent[]=[]
  let listener:ControlChange|undefined
  const publish=(phase:Parameters<ControlChange>[0],row:typeof rows[number],from=events.length)=>{
    listener?.(phase,row.object,row.state,events.slice(from))
  }
  const find=(id:string,part:string)=>bodies.get(id)?.roles.get(part)
  const cancel=(id?:string,part?:string)=>{
    for(const row of rows)if((id===undefined||row.object===id)&&(part===undefined||row.state.spec.part===part))
      if(row.state.active){row.finish(false,true,()=>{});publish('cancel',row)}
  }
  return {
    get:(id:string,part:string)=>find(id,part)?.state,
    byId:(id:string,key:string)=>bodies.get(id)?.ids.get(key)?.state,
    listen(fn:ControlChange){listener=fn},
    active:()=>rows.filter(r=>r.state.active).map(r=>({object:r.object,control:r.state.spec.id})),
    down(id:string,part:string){
      const row=find(id,part)
      if(!row?.down())return false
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
      const from=events.length
      row.finish(inside,false,kind=>events.push({object:id,control:row.state.spec.id,kind}))
      publish('up',row,from)
    },
    cancel,
    drive:(id:string,key:string,t:number)=>bodies.get(id)?.ids.get(key)?.drive(t)??false,
    step(){for(const row of rows)row.step();return events.splice(0)},
    snapshot(){
      return Object.fromEntries(Array.from(bodies,([id,b])=>[id,Object.fromEntries(
        Array.from(b.ids,([key,r])=>{const {spec,...data}=r.state;return [key,data] as const})
      )]))
    },
    dispose(){listener=undefined;cancel();rows.length=events.length=0;bodies.clear()}
  }
}
