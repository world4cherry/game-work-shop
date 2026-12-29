import type {Level,Link,RuleObject,Signal,Port,Control} from './types'
import {compileSignals} from '../contracts/signals'
import type {ControlEvent,createControls} from './controls'
import type {CompletionPhase} from './slide-latch'

type Value=boolean|number
type Window={ticks:number,epoch:number,ready:boolean,qualified:boolean,reason:string}
type Write={index:number,sequence:number,write:string,accepted:boolean,before:Value,after:Value}&(
  {reason:'committed'|'early'|'interrupted',epoch:number|null,qualifiedOnDown:boolean}|
  {reason:'committed'|'condition',qualification:'mechanical'}
)
type EventLink=Extract<Link,{on:Port}>
type Subscription={link:EventLink,index:number,mechanical:boolean}
type Ticket={sequence:number,valid:boolean,down:boolean,epoch:number|null}
const portKey=(p:Port)=>p.object+'/'+p.control
const bounded=(q:number,a:number,b:number)=>Math.min(b,Math.max(a,q))

// State changes are synchronous. Only advance() owns time. The render path
// reads values and never invokes the graph or grants a qualification.
export function createSignals(level:Level,controls:ReturnType<typeof createControls>,
    initial:RuleObject[],changed:()=>void=()=>{}){
  const {order,drives,enables,latchDepths,windowLayers}=compileSignals(level)
  const windowDepths=new Set([...windowLayers.values()].map(row=>row.depth))
  const definitions=new Map(order.map(s=>[s.id,s]))
  const values:Record<string,Value>=Object.create(null)
  const windows:Record<string,Window>=Object.create(null)
  const interrupted=new Set<string>(),tickets=new Map<EventLink,Ticket>()
  const subscriptions=new Map<string,Subscription[]>()
  for(const [index,link] of (level.links??[]).entries())if('on' in link){
    const key=portKey(link.on),list=subscriptions.get(key)??[]
    list.push({link,index,mechanical:['latched','unlatched','returned'].includes(link.on.event)})
    subscriptions.set(key,list)
  }
  const ports=level.objects.flatMap(o=>(o.controls??[]).map(c=>({
    object:o.id,c,state:controls.byId(o.id,c.id)!
  })))
  const owners=new Map(ports.map(p=>[p.c,p.object]))
  const table=new Map(initial.map(o=>[o.id,o]))
  const pending:Write[]=[]
  let writes:Write[]=[],updating=false
  for(const s of order){
    if(s.initial!==undefined)values[s.id]=s.initial
    if(s.kind==='stable')windows[s.id]={ticks:0,epoch:0,ready:false,qualified:false,reason:'initial'}
  }
  function drive(c:Control){
    const source=drives.get(c)
    if(source)controls.drive(owners.get(c)!,c.id,Number(values[source]))
  }
  function read(s:Signal,advance:boolean,inputs=values):Value{
    const sources=s.sources??[]
    const first=inputs[sources[0]],a=Number(first),b=Number(inputs[sources[1]])
    switch(s.kind){
      case 'input':{
        const k=s.property!
        if(s.control){
          const state=controls.byId(s.object!,s.control)!
          drive(state.spec)
          if((k==='latched'||k==='returning')&&state[k]!==undefined)return state[k]
          if(k==='active'||k==='on'||k==='q'||k==='committed'||k==='ratio'||k==='value'||k==='index'||k==='activations')return state[k]
        }
        const obj=table.get(s.object!)!
        if(k==='x'||k==='y'||k==='z')return obj.position[k==='x'?0:k==='y'?1:2]
        if(k==='dragging'||k==='alive'||k==='on')return obj[k]
        throw Error('E_SIGNAL_INPUT '+s.id)
      }
      case 'constant':case 'flag':case 'counter':return values[s.id]
      case 'and':return sources.every(k=>inputs[k]===true)
      case 'or':return sources.some(k=>inputs[k]===true)
      case 'not':return !first
      case 'select':return inputs[sources[first?1:2]]
      case 'difference':return Math.abs(a-b)
      case 'product':return a*b
      case 'clamp':return bounded(a,...s.range!)
      case 'between':return a>=s.range![0]&&a<=s.range![1]
      case 'map':{
        const [lo,hi]=s.range!,[from,to]=s.map!
        return a<=lo?from:a>=hi?to:from+(to-from)*((a-lo)/(hi-lo))
      }
      case 'stable':{
        const w=windows[s.id]
        const held=s.released?.some(p=>controls.byId(p.object,p.control)?.active)
        const ok=first===true&&!held
        if(inputs!==values)return w.ready&&ok
        if(!ok){
          if(w.qualified){w.epoch++;interrupted.add(s.id)}
          w.ticks=0
          w.reason=held?'captured':'condition'
        }else if(interrupted.has(s.id))w.reason='interrupted'
        else if(advance){
          w.ticks++
          w.reason=w.ticks/60>=s.seconds!?'ready':'timing'
        }else if(!w.qualified)w.reason='entered'
        w.qualified=ok
        w.ready=ok&&w.ticks/60>=s.seconds!
        if(w.ready&&w.ticks>1&&(w.ticks-1)/60>=s.seconds!)w.ticks--
        return w.ready
      }
    }
  }
  const eligible=(l:EventLink)=>!l.when||values[l.when]===true
  const epoch=(l:EventLink)=>l.when?windows[l.when]?.epoch??null:null
  function evaluate(advance=false,phase:CompletionPhase=advance?'step':'input',depth?:number,beforeWrites=false){
    updating=true
    try{
      let repeat=false,deferred=false
      do{
        repeat=false
        for(const s of order){
          if(depth!==undefined&&s.kind==='stable'){
            const last=windowLayers.get(s)
            if(last&&last.depth>depth)continue
            if(last?.depth===depth&&last.afterWrites&&beforeWrites){
              deferred=true
              continue
            }
          }
          const v=read(s,advance)
          if(typeof v!=='boolean'&&!Number.isFinite(v))throw Error('E_SIGNAL_RANGE '+s.id)
          values[s.id]=v===0?0:v
        }
        advance=false
        for(const c of drives.keys())drive(c)
        for(const [link,ticket] of tickets)if(!eligible(link)||ticket.epoch!==epoch(link))ticket.valid=false
        for(const [c,key] of enables){
          if(controls.setEnabled(owners.get(c)!,c.id,values[key]===true))repeat=true
        }
      }while(repeat)
      // A disabled capture can disappear during this evaluation. Sample only
      // its final state, keeping separate inputs within one tick observable.
      if(phase!=='mechanical')controls.sampleCompletions(values,phase)
      return deferred
    }finally{updating=false}
  }
  function refresh(objects:RuleObject[]){
    for(const o of objects)table.set(o.id,o)
    evaluate()
  }
  function plan({link,index,mechanical}:Subscription,sequence:number,qualified=eligible(link)):Write|undefined{
    const ticket=mechanical?undefined:tickets.get(link)
    if(!mechanical&&ticket?.sequence!==sequence)return
    const accepted=qualified&&(!ticket||ticket.valid&&epoch(link)===ticket.epoch)
    const before=values[link.write]
    const spec=definitions.get(link.write)!
    const after=!accepted?before:link.op==='increment'?bounded(Number(before)+(link.by??1),spec.min!,spec.max!):
      link.op==='toggle'?!before:link.op==='set'
    const row={index,sequence,write:link.write,accepted,before,after}
    if(!ticket)return {...row,qualification:'mechanical',reason:accepted?'committed':'condition'}
    return {...row,reason:accepted?'committed':ticket.down?'interrupted':'early',
      epoch:ticket.epoch,qualifiedOnDown:ticket.down}
  }
  function commit(write:Write){
    if(write.accepted)values[write.write]=write.after
    pending.push(write)
  }
  // Resolve all notifications against one post-transition snapshot. A
  // companion or an autonomous return has no pointer ticket of its own.
  function batch(emitted:ControlEvent[],phase:CompletionPhase,depth?:number,deferred=false){
    const writes:Write[]=[]
    // A mechanical guard observes this transition before any peer writes.
    // Read only its expression tree, reusing sampled inputs without driving
    // them again or committing a transient change to a deferred window.
    const observed:Record<string,Value>=depth===undefined?values:Object.create(null)
    function observe(id:string):Value{
      if(observed[id]!==undefined)return observed[id]
      const s=definitions.get(id)!
      if(!s.sources)return observed[id]=values[id]
      for(const source of s.sources)observe(source)
      return observed[id]=read(s,false,observed)
    }
    for(const event of emitted)for(const subscription of subscriptions.get(portKey(event))??[]){
      if(subscription.link.on.event!==event.kind)continue
      const {when}=subscription.link
      const write=plan(subscription,event.sequence!,!when||observe(when)===true)
      if(write)writes.push(write)
    }
    for(const write of writes)commit(write)
    if(deferred||writes.some(w=>w.accepted))evaluate(false,phase,depth)
  }
  evaluate()
  controls.listen((phase,object,state,emitted,sequence)=>{
    const direct=subscriptions.get(object+'/'+state.spec.id)??[]
    if(phase==='cancel'){
      for(const {link} of direct)tickets.delete(link)
      if(updating)return
    }
    if(phase==='down'){
      for(const {link,mechanical} of direct)if(!mechanical){
        const valid=eligible(link)
        tickets.set(link,{sequence,valid,down:valid,epoch:epoch(link)})
      }
    }
    evaluate()
    if(phase==='up'){
      if(emitted[0]?.sequence!==undefined)batch(emitted,'input')
      else{
        // Preserve the original per-link evaluation order for ordinary controls.
        for(const subscription of direct){
          if(!emitted.some(e=>e.kind===subscription.link.on.event))continue
          const write=plan(subscription,sequence)
          if(!write)continue
          commit(write)
          if(write.accepted)evaluate()
        }
      }
      for(const {link} of direct)tickets.delete(link)
    }
    changed()
  },(emitted,depth)=>{
    if(!emitted.length&&!windowDepths.has(depth!))return
    for(const event of emitted)if(event.kind==='unlatched'){
      for(const {link} of subscriptions.get(portKey(event))??[])tickets.delete(link)
    }
    // Do not invalidate a clock, ticket or capture on the pre-write half of
    // the same layer. A guarded write may also be absent or rejected.
    const deferred=evaluate(false,'mechanical',depth,emitted.length>0)
    batch(emitted,'mechanical',depth,deferred)
    return values
  },latchDepths)
  return {values,windows,refresh,
    advance(objects:RuleObject[],stepControls?:typeof controls.step){
      for(const o of objects)table.set(o.id,o)
      // Sample time once, after advancing old returns and before resolving
      // the current tick's requests. Include their writes in this same tick.
      const events=stepControls?.(()=>evaluate(true))??[]
      if(!stepControls)evaluate(true)
      interrupted.clear()
      writes=pending.splice(0)
      return events
    },
    snapshot(){
      return {signals:{...values},windows:structuredClone(windows),writes:writes.slice()}
    }
  }
}
