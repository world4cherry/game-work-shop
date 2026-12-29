import {oracle} from './rt-oracle.mjs'
import {offsetCheck,touchProof} from './rt-touch.mjs'
import {receiptPoint} from './input-contract.mjs'
export {offsetCheck,telemetry} from './rt-touch.mjs'
import {assert,hash,sha,read,eq,json,tree,list} from './rt-files.mjs'
import {inflateSync} from 'node:zlib'
export function checkImage(bytes,width,height){
 eq(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
 eq(bytes.readUInt32BE(16),width);eq(bytes.readUInt32BE(20),height)
 eq(bytes[24],8);assert([2,6].includes(bytes[25]));eq(bytes[28],0)
 let i=8,parts=[],ended=false
 while(i+12<=bytes.length){
  const tag=bytes.toString('ascii',i+4,i+8),sz=bytes.readUInt32BE(i)
  if(tag==='IDAT')parts.push(bytes.subarray(i+8,i+8+sz));i+=sz+12
  if(tag==='IEND'){eq(sz,0);ended=true;break}
 }
 assert(ended&&i===bytes.length&&parts.length)
 const size=(1+width*(bytes[25]===6?4:3))*height,raw=inflateSync(Buffer.concat(parts),{maxOutputLength:size});eq(raw.length,size)
}
export const failure=(row,why)=>{row.issues??=[];row.issues.push(why)}
export function mark(seen,raw){
 const sum=sha(JSON.stringify([raw.frames,raw.draws,raw.input]));assert(!seen.has(sum),'duplicate trajectory');seen.add(sum);return sum
}
export function checkContent(path,ref,code,seed,group){
 const prefix='levels/'+code.replace('@','/')+'/',names=list(path).filter(x=>x.startsWith('models/')||x.startsWith('levels/'))
 const required=new Set(),base=ref+'/'+prefix
 const docs=['level']
 assert(group==='negative'||group==='all'||group==='solution'||group==='offset'||/^normal-[123]$/.test(group),'unknown group')
 if(group==='negative'||group==='all')docs.push('acceptance')
 if(group!=='negative')docs.push('solution')
 if(json(base+'level.json').scene.art)docs.push('art')
 for(const f of docs){
  const name=prefix+f+'.json';required.add(name)
  const expected=json(ref+'/'+name),actual=json(path+'/'+name)
  if(f!=='art')expected.seed=seed
  eq(actual,expected)
  if(f==='art')for(const asset of expected.assets){const fn='models/'+asset.sha256+'.glb';required.add(fn);eq(hash(path+'/'+fn),asset.sha256);eq(hash(ref+'/'+fn),asset.sha256)}
 }
 assert(required.has(prefix+'level.json'))
 eq(names.sort(),[...required].sort());const content=sha(tree(path,names));eq(hash(path+'/content-0.tsv'),content)
 return content
}
export function calcHit(raw,q,anchor){
 const p=q.ray.projection,m=p.matrix,target=raw.frames[q.tick].objects.find(o=>o.id===q.hitId)
 assert(target?.alive&&target.enabled&&target.present)
 const [x,y,z]=target.position,u=x*m[3]+y*m[7]+z*m[11]+m[15],a=x*m[0]+y*m[4]+z*m[8]+m[12],b=x*m[1]+y*m[5]+z*m[9]+m[13]
 const center=[p.left+(1+a/u)*p.width/2,p.top+(1-b/u)*p.height/2]
 assert(center.every((v,i)=>Math.abs(v-q.center[i])<1e-6),'reprojection')
 const origin=q.hitPart==null?center:receiptPoint({target:q.hitId,part:q.hitPart,anchor},q)
 return [q.x-origin[0],q.y-origin[1]]
}
export function elapsed(raw,q){
 const t=raw.timing?.[0],p=t?.dispatchProbe,s=t?.sample
 if(!p||!s||!q)return undefined
 const result={route:p.route,sample:s.tick,received:q.tick,steps:q.tick-s.tick,selected:s.selectedMs,returned:p.returnedMs,driverGot:p.driverGotMs,invoke:p.invokeMs,enqueued:p.enqueuedMs,ack:p.ackMs,generated:q.time,receipt:q.receivedAt,selectedToReturn:p.returnedMs-s.selectedMs,driver:p.invokeMs-p.driverGotMs,invokeToEnqueued:p.enqueuedMs-p.invokeMs,inBrowser:q.receivedAt-q.time}
 const probes=raw.dispatchClock?.probes
 if(probes?.length===5&&probes.every(x=>[x.before,x.page,x.after].every(Number.isFinite)&&x.before<=x.after)){
 const lo=Math.max(...probes.map(x=>x.page-x.after))-.1,hi=Math.min(...probes.map(x=>x.page-x.before))+.1
 if(lo<=hi){
  eq(raw.dispatchClock.bounds,{low:lo,high:hi})
  result.returnToDriver=[p.driverGotMs+lo-p.returnedMs,p.driverGotMs+hi-p.returnedMs]
  result.invokeToEvent=[q.time-p.invokeMs-hi,q.time-p.invokeMs-lo]
 }}
 return result
}
export function inspect({d,n,sm,row,seen,imageSize,trial,window,content}){
 const c=sm.cases[n-1],p=d+'/case-'+n,doc=json(p+'.json'),a=doc.actual,raw=json(p+'.frames.json')
 Object.assign(row,{trace:hash(p+'.frames.json'),report:hash(p+'.json'),actual:a.settlements,first:a.firstSettlementTick,
   sent:doc.input.length,code:doc.errorCode,reported:doc.result})
 if(doc.result==='失败'){
  failure(row,'recorded failure '+doc.errorCode)
  const path=p+'.first-error.json'
  assert(doc.evidence.includes(path),'missing first failure attachment')
  row.firstError=hash(path)
  const first=json(path)
  eq(raw.failureCapture.path,path)
  eq([first.errorCode,first.firstFailure],[doc.errorCode,doc.failures[0]])
 }
 eq(c.path,p+'.json');eq(doc.seed,trial.seed);eq(doc.levelId+'@'+doc.revision,trial.key)
 eq([c.id+'@'+c.revision,c.mode,c.seed,c.caseId,c.code,c.result],[trial.key,trial.mode,trial.seed,trial.caseId,doc.errorCode,doc.result])
 eq(sm.commit,doc.commit);eq(sm.buildHash,doc.buildHash);eq(content,a.contentHash)
 if(!Array.isArray(raw.input)||!Array.isArray(raw.frames)||!Array.isArray(raw.draws)){
  eq(doc.result,'失败','incomplete observation on a successful case')
  eq(raw.dispatch,doc.input)
  failure(row,'incomplete observation '+raw.failureCapture.status)
  return
 }
 const q=raw.input[0],pic=read(p+'.png')
 row.image=sha(pic);row.received=raw.input.length
 row.fingerprint=mark(seen,raw)
 const base=d+'/levels/'+trial.key.replace('@','/')+'/'
 const solution=window||trial.offset?json(base+'solution.json'):null
 const first=solution?.steps.find(s=>s.type==='down'||s.type==='click')
 if(window){
  row.ticks=raw.input.map(v=>v.tick)
  if(q?.hitId){row.delta=calcHit(raw,q,first?.anchor);row.latency=elapsed(raw,q);row.receivedAt=q.tick}
 }
 eq(raw.raw.id+'@'+raw.raw.revision,trial.key);eq(raw.seed,trial.seed)
 eq(doc.caseId,trial.caseId);eq(a.observedSeed,trial.seed);eq(doc.expected.settlements,trial.expectedSettlements)
 checkImage(pic,...imageSize)
 eq(raw.input,a.samples);eq(raw.dispatch,doc.input);eq(raw.pauses,[]);eq(raw.errors,[])
 assert(raw.input.every(e=>e.pointerType===trial.mode));eq(raw.raw.received,raw.input.length)
 if(trial.offset&&q)offsetCheck(q,trial.offset,first?.anchor)
 if(doc.result==='失败')return
 eq(doc.result,'通过');eq(doc.errorCode,null);eq(doc.failures,[]);eq(row.actual,trial.expectedSettlements)
 eq(raw.frames.find(x=>x.events)?.tick??null,a.firstSettlementTick)
 assert(raw.frames.every((x,i)=>x.tick===i&&x.events===+(a.firstSettlementTick!==null&&i>=a.firstSettlementTick)))
 eq(raw.frames.at(-1).events,trial.expectedSettlements)
 assert(raw.frames.every(x=>!('units' in x))&&!raw.commands&&!raw.session,'CT as RT')
 assert(raw.draws.every((e,i)=>e.seq===i+1&&(!i||raw.draws[i-1].time<=e.time)))
 assert(raw.input.every((e,i)=>e.seq===i+1&&(!i||raw.input[i-1].receivedAt<=e.receivedAt)))
 const level=json(base+'level.json')
 eq([level.id+'@'+level.revision,level.seed],[trial.key,trial.seed])
 row.oracle=oracle(level,raw,trial.expectedSettlements)
 if(window||trial.offset){
  eq(doc.expected.timeoutMs,solution.timeoutMs)
  row.transport=touchProof(raw,solution,trial.offset,level)
  if(window&&trial.offset){
    const sample=raw.timing[0].sample
    row.window=sample.reason+' / '+(q.tick-sample.tick)
  }
 }
}
