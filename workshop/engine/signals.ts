import type {Level,Link,RuleObject,Signal,Port,Control} from './types'
import {compileSignals} from '../contracts/signals'
import type {createControls} from './controls'

type Value=boolean|number
type Window={ticks:number,epoch:number,ready:boolean,qualified:boolean,reason:string}
type Write={index:number,sequence:number,write:string,accepted:boolean,before:Value,after:Value,
  reason:string,epoch:number|null,qualifiedOnDown:boolean}
type EventLink=Extract<Link,{on:Port}>
type Ticket={sequence:number,valid:boolean,down:boolean,epoch:number|null}
const release=(p:Port)=>p.object+'/'+p.control
const bounded=(q:number,a:number,b:number)=>Math.min(b,Math.max(a,q))

// State changes are synchronous. Only advance() owns time. The render path
// reads values and never invokes the graph or grants a qualification.
export function createSignals(level:Level,controls:ReturnType<typeof createControls>,
    initial:RuleObject[],changed:()=>void=()=>{}){
  const {order,drives,enables}=compileSignals(level)
  const definitions=new Map(order.map(s=>[s.id,s]))
  const values:Record<string,Value>=Object.create(null)
  const windows:Record<string,Window>=Object.create(null)
  const interrupted=new Set<string>(),tickets=new Map<EventLink,Ticket>()
  const events=(level.links??[]).flatMap((l,index)=>'on' in l?[{link:l,index,key:release(l.on)}]:[])
  const ports=level.objects.flatMap(o=>(o.controls??[]).map(c=>({
    object:o.id,c,state:controls.byId(o.id,c.id)!
  })))
  const owners=new Map(ports.map(p=>[p.c,p.object]))
  const table=new Map(initial.map(o=>[o.id,o]))
  const pending:Write[]=[]
  let sequence=0,writes:Write[]=[],updating=false
  for(const s of order){
    if(s.initial!==undefined)values[s.id]=s.initial
    if(s.kind==='stable')windows[s.id]={ticks:0,epoch:0,ready:false,qualified:false,reason:'initial'}
  }
  function drive(c:Control){
    const source=drives.get(c)
    if(source)controls.drive(owners.get(c)!,c.id,Number(values[source]))
  }
  function read(s:Signal,advance:boolean):Value{
    const sources=s.sources??[]
    const first=values[sources[0]],a=Number(first),b=Number(values[sources[1]])
    switch(s.kind){
      case 'input':{
        const k=s.property!
        if(s.control){
          const state=controls.byId(s.object!,s.control)!
          drive(state.spec)
          if(k==='active'||k==='on'||k==='q'||k==='committed'||k==='ratio'||k==='value'||k==='index'||k==='activations')return state[k]
        }
        const obj=table.get(s.object!)!
        if(k==='x'||k==='y'||k==='z')return obj.position[k==='x'?0:k==='y'?1:2]
        if(k==='dragging'||k==='alive'||k==='on')return obj[k]
        throw Error('E_SIGNAL_INPUT '+s.id)
      }
      case 'constant':case 'flag':case 'counter':return values[s.id]
      case 'and':return sources.every(k=>values[k]===true)
      case 'or':return sources.some(k=>values[k]===true)
      case 'not':return !first
      case 'select':return values[sources[first?1:2]]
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
  function evaluate(advance=false){
    updating=true
    try{
      let repeat=false
      do{
        repeat=false
        for(const s of order){
          const v=read(s,advance)
          if(typeof v!=='boolean'&&!Number.isFinite(v))throw Error('E_SIGNAL_RANGE '+s.id)
          values[s.id]=v===0?0:v
        }
        advance=false
        for(const c of drives.keys())drive(c)
        for(const [link,ticket] of tickets)if(!eligible(link)||ticket.epoch!==epoch(link))ticket.valid=false
        for(const [c,key] of enables){
          const owner=owners.get(c)!,state=controls.byId(owner,c.id)!
          state.enabled=values[key]===true
          if(!state.enabled&&state.active){controls.cancel(owner,c.part);repeat=true}
        }
      }while(repeat)
    }finally{updating=false}
  }
  function refresh(objects:RuleObject[]){
    for(const o of objects)table.set(o.id,o)
    evaluate()
  }
  evaluate()
  controls.listen((phase,object,state,emitted)=>{
    const key=object+'/'+state.spec.id
    if(phase==='cancel'){
      for(const e of events)if(e.key===key)tickets.delete(e.link)
      if(updating)return
    }
    if(phase==='down'){
      sequence++
      for(const {link,key:k} of events)if(k===key){
        const valid=eligible(link)
        tickets.set(link,{sequence,valid,down:valid,epoch:epoch(link)})
      }
    }
    evaluate()
    if(phase==='up')for(const {link,index,key:k} of events){
      if(k!==key)continue
      const ticket=tickets.get(link)
      tickets.delete(link)
      if(!ticket||!emitted.some(e=>e.kind===link.on.event))continue
      const before=values[link.write]
      const accepted=ticket.valid&&eligible(link)&&epoch(link)===ticket.epoch
      if(accepted){
        const spec=definitions.get(link.write)!
        values[link.write]=link.op==='increment'?bounded(Number(before)+(link.by??1),spec.min!,spec.max!):
          link.op==='toggle'?!before:link.op==='set'
        evaluate()
      }
      pending.push({index,sequence:ticket.sequence,write:link.write,accepted,before,after:values[link.write],
        reason:accepted?'committed':ticket.down?'interrupted':'early',epoch:ticket.epoch,qualifiedOnDown:ticket.down})
    }
    changed()
  })
  return {values,windows,refresh,
    advance(objects:RuleObject[]){
      for(const o of objects)table.set(o.id,o)
      evaluate(true)
      interrupted.clear()
      writes=pending.splice(0)
    },
    snapshot(){
      return {signals:{...values},windows:structuredClone(windows),writes:writes.slice()}
    }
  }
}
