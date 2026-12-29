import assert from 'node:assert/strict'
import {inspect,calcHit,mark,offsetCheck,checkImage,telemetry} from './rt-observe.mjs'
import {json} from './rt-files.mjs'

const eq=assert.deepStrictEqual
export function checkProbes({opts,win,trace,timed,image,groups,expected,negative}){
 const q=trace.input[0]
 const {trial,sm}=opts
 const solution=json(opts.d+'/levels/'+trial.key.replace('@','/')+'/solution.json')
 const {anchor}=solution.steps.find(s=>s.type==='down'||s.type==='click')
 const check=hit=>offsetCheck(hit,4,anchor)
 check(q)
 telemetry(timed)
 const checks=[]
 function reject(name,fn){let message
  try{fn()}catch(e){eq(e.code,'ERR_ASSERTION');message=e.message.split('\n')[0]}
  assert(message,name)
  // Recompute each positive control after rejection, never borrowing the failed clone.
  inspect({...opts,row:{},seen:new Set()})
  telemetry(timed)
  checks.push({name,message,control:'passed'})
 }
 reject('x ULP',()=>check({...q,x:q.x+2**(Math.floor(Math.log2(q.x))-23)}))
 reject('y drift',()=>check({...q,y:q.y+.1}))
 reject('duplicate',()=>mark(opts.seen,{...trace,debug:true}))
 reject('damaged screenshot',()=>checkImage(image.subarray(0,80),390,844))
 reject('changed viewport',()=>checkImage(image,430,932))
 reject('false projected center',()=>calcHit(trace,{...q,center:[q.center[0]+1,q.center[1]]},anchor))
 const hidden=structuredClone(q)
 if(anchor==='rim'||anchor==='face')hidden.partSurfaces[anchor].visible=false
 else if(q.hitPart!=null)hidden.partVisible=false
 else hidden.visible=false
 reject('hidden target',()=>check(hidden))
 const mutate=(name,props)=>reject(name,()=>inspect({...opts,row:{},seen:new Set(),...props}))
 mutate('seed',{trial:{...trial,seed:trial.seed+1}})
 mutate('build',{sm:{...sm,buildHash:'x'}})
 mutate('content',{content:'x'})
 mutate('pointer mode',{trial:{...trial,mode:'mouse'}})
 mutate('offset',{trial:{...trial,offset:6}})
 for(const [name,modify] of [
  ['invoked at cutoff',t=>t.dispatchProbe.invokeMs=t.transport.sendBefore],
  ['changed page cutoff',t=>t.transport.pageCutoffMs+=1],
  ['changed transport cutoff',t=>t.transport.expiresMs+=1],
  ['forged driver bound',t=>t.transport.bounds.high-=.5],
  ['invalid sample limit',t=>t.transport.limitMs+=1],
  ['half frame overdue',t=>t.sample.frameMs-=30],
  ['render spike',t=>t.sample.costs[7]=20],
  ['wrong received step',t=>t.receivedTick++]
 ]){const copy=structuredClone(timed);modify(copy.timing[0]);reject(name,()=>telemetry(copy))}
 const wanted=expected.filter(x=>x.scope==='window')
 const order=x=>[x.key,x.group,x.round,x.seed,x.offset]
 const validate=arr=>{
  eq(arr.length,wanted.length)
  eq(arr.map(order),wanted.map(order))
  assert(arr.every(v=>v.fingerprint))
  eq(new Set(arr.map(x=>x.fingerprint)).size,wanted.length)
 }
 validate(win)
 reject('order',()=>validate([win[1],win[0],...win.slice(2)]))
 reject('missing last trial',()=>validate(win.slice(0,-1)))
 reject('copy across groups',()=>validate([...win.slice(0,-1),{...win.at(-1),fingerprint:win[0].fingerprint}]))
 const gaps=groups=>{for(let i=1;i<groups.length;i++)assert(Date.parse(groups[i].start)-Date.parse(groups[i-1].finish)>=15000)}
 gaps(groups)
 const early=structuredClone(groups);early[1].start=new Date(Date.parse(early[0].finish)+14999).toISOString()
 reject('short gap',()=>gaps(early))
 eq(checks.map(x=>x.name),negative.slice(0,24))
 return checks
}
