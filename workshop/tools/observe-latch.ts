import type {Control,Level,Signal} from '../engine/types'
import {compileSignals} from '../contracts/signals'

type Grip={sequence:number,gesture:number,q:number,held:boolean,detached:boolean}
type Cause='complete'|'cancel'|'manual'
type Motion={
  cause:Cause,causes:Cause[],source:string,from:number,manualSequence?:number,cancelSequence?:number,
  completeEdge?:{signal:string,phase:string}
}
type Latch={
  object:string,spec:Control,d:number,cycle:number,held:boolean,grip?:Grip,correction:number,
  manual?:number,cancel?:number,returnSource?:Cause,travel?:{start:number,motion:Motion},timer?:Signal,
  ticks:number,upstream?:Latch
}
type Expected={control:string,kind:string,sequence?:number,cycle?:number,source?:string}
function requireAt(value:unknown,path:string):asserts value{
  if(!value)throw Error('E_TRACE '+path+' inconsistent latch')
}
const sign=(c:Control)=>c.initial===c.min?1:-1
const at=(c:Control,d:number)=>d===1?(sign(c)>0?c.max:c.min):c.initial+sign(c)*(c.max-c.min)*d
const close=(v:number,q:number)=>Number.isFinite(v)&&Math.abs(v-q)<=32*Number.EPSILON*Math.max(1,Math.abs(q))
const reached=(d:number,threshold:number)=>d+2*Number.EPSILON>=threshold

// A downward drag is measured from the declared rest end, which may be
// max. Retain the signed sample increment, including the one that trips.
function move(l:Latch,delta:number){
  if(delta===0)return
  const c=l.spec,lower=l.held?c.latch!.catchAt:0
  const step=sign(c)*delta-l.correction
  const d=l.d+step
  l.correction=d>lower&&d<1?(d-l.d)-step:0
  l.d=Math.min(1,Math.max(lower,d))
}

// Control events contain the edge witness because an evaluation can
// immediately clear the very signal which triggered the return. For a
// stable window on this latch, also check its independent tick boundary.
function complete(l:Latch,event:any,f:any,prior:any,path:string){
  const key=l.spec.latch!.completeSignal
  const edge=event?.completeEdge
  if(edge)requireAt(key&&edge.signal===key&&['input','step','mechanical'].includes(edge.phase),path+'/completeEdge')
  if(l.timer&&prior){
    const w=prior.windows?.[l.timer.id]
    requireAt(w&&w.ticks===l.ticks&&w.ready===false,path+'/window')
    const due=++l.ticks/60>=l.timer.seconds!
    requireAt(due===!!edge&&(!due||edge.phase==='step'),path+'/completeEdge')
  }
  if(l.upstream){
    const due=l.upstream.travel?.start===f.tick
    requireAt(due===!!edge&&(!due||edge.phase==='mechanical'),path+'/completeEdge')
  }
  return edge
}

export function observeLatches(level:Level|Pick<Level,'objects'|'signals'>,input:any[]){
  const levers=new Map<string,Latch>(),buttons=new Map<string,Latch>()
  const signals=new Map(level.signals?.map(s=>[s.id,s]))
  for(const {id:object,controls} of level.objects)for(const spec of controls??[]){
    if(!spec.latch)continue
    const {cancelControl,completeSignal}=spec.latch
    const l:Latch={object,spec,d:0,cycle:0,held:false,correction:0,ticks:0}
    levers.set(object+'/'+spec.id,l)
    if(cancelControl)buttons.set(object+'/'+cancelControl,l)
    const timer=completeSignal&&signals.get(completeSignal)
    if(timer&&timer.kind==='stable'&&!timer.released?.length){
      const source=signals.get(timer.sources![0])
      if(source?.kind==='input'&&source.object===object&&source.control===spec.id&&source.property==='latched')l.timer=timer
    }
  }
  // Completed returns retain declaration order. Newly initiated returns
  // are ordered by synchronous dependencies, then by declaration.
  const ordered=[...levers.values()]
  if(ordered.length>1&&'winCondition' in level&&level.objects.some(o=>
    o.controls?.some(c=>c.latch?.completeSignal)&&o.controls.filter(c=>c.latch).length>1)){
    const {latchDepths}=compileSignals(level)
    const depth=(l:Latch)=>latchDepths.get(l.object)?.get(l.spec.id)??0
    ordered.sort((a,b)=>depth(a)-depth(b))
    for(const l of ordered){
      const id=l.spec.latch!.completeSignal,source=id&&signals.get(id)
      if(source&&source.kind==='input'&&source.property==='returning')
        l.upstream=levers.get(source.object+'/'+source.control)
    }
  }
  const disabled=new Map<number,any>()
  if(levers.size)for(const e of input)
    if(e.type==='pointercancel'&&e.termination==='locked'&&e.pressSequence)disabled.set(e.pressSequence,e)
  let last=0
  const keys=new Map<string,Grip>()
  function reconcile(object:string,spec:Control,e:any,path:string){
    const key=object+'/'+spec.id
    const l=levers.get(key)??buttons.get(key)
    if(!l)return
    const button=buttons.has(key)
    requireAt(e&&e.controlId===spec.id&&e.capturedId===object&&e.pressGroup===undefined&&
      e.cancelFor===(button?l.spec.id:undefined),path+'/controlId')
    if(e.type==='pointerdown'){
      requireAt(!keys.has(key)&&Number.isSafeInteger(e.pressSequence)&&e.pressSequence>last,path+'/pressSequence')
      last=e.pressSequence
      requireAt(Number.isFinite(e.pressQ)&&e.pressQ>=spec.min&&e.pressQ<=spec.max&&
        (button||!l.travel&&!l.manual&&close(e.pressQ,at(spec,l.d))),path+'/pressQ')
      const grip={sequence:last,gesture:e.gestureId,q:e.pressQ,held:!button&&l.held,detached:false}
      keys.set(key,grip)
      if(!button){
        l.grip=grip
        l.correction=0
        l.returnSource=undefined
      }
    }
    const grip=keys.get(key)
    requireAt(grip&&e.pressSequence===grip.sequence&&e.gestureId===grip.gesture&&
      e.pressQ===grip.q&&e.wasLatched===grip.held,path+'/pressSequence')
    const up=e.type==='pointerup',end=up||e.type!=='pointermove'&&e.type!=='pointerdown'
    const expected:Expected[]=[]
    const control=spec.id,sequence=grip.sequence
    if(button){
      const activated=up&&e.inside&&!e.moved
      requireAt(e.activated===activated&&e.tap===activated&&e.latched===false&&
        (!up||typeof e.restRelease==='boolean'&&(!e.restRelease||activated)),path+'/activated')
      if(activated){
        expected.push({control,kind:'activate'},{control,kind:'released'})
        if(l.held)l.cancel??=sequence
      }
    }else{
      const {catchAt,tripAt}=spec.latch!
      const drag=!grip.detached&&(up||e.type==='pointermove')
      requireAt(e.activated===false&&e.tap===false&&(drag||e.deltaRatio===0),path+'/deltaRatio')
      if(drag){
        move(l,e.deltaRatio)
        if(l.held&&reached(l.d,tripAt)){
          grip.detached=true
          l.manual=sequence
        }
      }
      if(end&&!grip.detached){
        if(up&&!l.held&&reached(l.d,catchAt)){
          l.held=true
          l.cycle=sequence
          expected.push({control,kind:'changed',sequence},{control,kind:'latched',sequence,cycle:sequence,source:control})
        }
        if(up)expected.push({control,kind:'released',sequence})
        l.d=l.held?catchAt:0
      }
      requireAt(e.detached===grip.detached&&e.latched===l.held&&e.returning===!!l.travel&&
        e.cycle===l.cycle&&e.returnSource===l.returnSource&&close(e.latchQ,at(spec,l.d)),path+'/latchQ')
      if(end)l.grip=undefined
    }
    if(end)keys.delete(key)
    return expected
  }

  function settle(f:any,prior:any,next:number){
    function consume(l:Latch,kind:'unlatched'|'returned',motion:Motion){
      const event=f.controlEvents[next++]
      const path='/frames/'+f.tick+'/controlEvents/'+(next-1)
      requireAt(event?.kind===kind&&event.object===l.object&&event.control===l.spec.id&&
        event.sequence===l.cycle&&event.cycle===l.cycle&&event.group===undefined&&
        event.source===motion.source&&event.cause===motion.cause&&close(event.from,motion.from)&&
        event.manualSequence===motion.manualSequence&&event.cancelSequence===motion.cancelSequence&&
        event.completeEdge?.signal===motion.completeEdge?.signal&&event.completeEdge?.phase===motion.completeEdge?.phase&&
        Array.isArray(event.causes)&&event.causes.length===motion.causes.length&&
        motion.causes.every((cause,i)=>cause===event.causes[i]),path+'/'+kind)
    }
    for(const l of levers.values()){
      const {spec,grip,travel}=l
      // A solver-side disable precedes input.sync's cancellation receipt.
      const cut=grip&&disabled.get(grip.sequence)
      if(grip&&!grip.detached&&cut?.tick===f.tick&&cut.gestureId===grip.gesture&&cut.capturedId===l.object){
        l.d=l.held?spec.latch!.catchAt:0
        l.grip=undefined
      }
      if(!travel)continue
      const fraction=(f.tick-travel.start)/spec.latch!.returnSteps
      l.d=(travel.motion.from-spec.initial)*sign(spec)/(spec.max-spec.min)*(1-fraction)
      if(fraction===1){
        consume(l,'returned',travel.motion)
        l.travel=undefined
      }
    }
    for(const l of ordered){
      if(!l.held)continue
      const spec=l.spec,config=spec.latch!,event=f.controlEvents[next]
      const own=event?.object===l.object&&event.control===spec.id&&event.kind==='unlatched'
      const completeEdge=complete(l,own?event:undefined,f,prior,'/frames/'+f.tick+'/controls/'+l.object+'/'+spec.id)
      const causes:Cause[]=[]
      if(completeEdge)causes.push('complete')
      if(l.cancel)causes.push('cancel')
      if(l.manual)causes.push('manual')
      if(!causes.length)continue
      const cause=causes[0],source=cause==='complete'?config.completeSignal!:cause==='cancel'?config.cancelControl!:spec.id
      const motion={cause,causes,source,from:at(spec,l.d),manualSequence:l.manual,cancelSequence:l.cancel,completeEdge}
      consume(l,'unlatched',motion)
      l.returnSource=cause
      l.held=false
      l.ticks=0
      if(l.grip)l.grip.detached=true
      l.travel={start:f.tick,motion}
      l.manual=l.cancel=undefined
    }
    return next
  }
  function pose(object:string,spec:Control,s:any,path:string,f:any){
    const l=levers.get(object+'/'+spec.id)
    if(!l)return
    const committed=at(spec,l.held||l.travel?spec.latch!.catchAt:0)
    if(l.timer)requireAt(f.windows?.[l.timer.id]?.ticks===l.ticks,path+'/window')
    requireAt(s.active===(!!l.grip&&!l.grip.detached)&&s.latched===l.held&&s.returning===!!l.travel&&
      s.cycle===l.cycle&&s.returnSource===l.returnSource,path+'/latched')
    requireAt(close(s.q,at(spec,l.d))&&close(s.committed,committed)&&close(s.ratio,(s.q-spec.min)/(spec.max-spec.min))&&
      (l.travel?s.q!==spec.initial:l.held||s.active||s.q===spec.initial&&s.committed===spec.initial),path+'/latchQ')
  }
  return {reconcile,settle,pose}
}
