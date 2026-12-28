import {json,read,eq,assert,save,hash,expected,fs,root,lines} from './rt-base.mjs'
import {checkProbes} from './rt-probes.mjs'
import {inspect} from './rt-observe.mjs'
import {dir,o,protocol} from './rt-base.mjs'
const seal=json(dir+'/seal.json')
process.chdir(o.work)
const report=json(dir+'/review.json'),win=report.shots.filter(k=>k.scope==='window')
const row=win.find(k=>k.offset===4),d=row.d,trace=json(d+'/case-1.frames.json'),image=read(d+'/case-1.png')
const sm=json(d+'/summary.json'),trial=expected.find(k=>k.scope==='window'&&k.group===row.group&&k.round===row.round&&k.seed===row.seed&&k.offset===4)
const doc=json(d+'/case-1.json'),opts={d,n:1,sm,row:{},seen:new Set(),imageSize:[390,844],trial,window:true,content:doc.actual.contentHash}
inspect(opts);eq(opts.row.fingerprint,row.fingerprint)
// Use a known moving touch for transport challenges even if the registered
// solution begins with a stationary drag or a part gesture.
const delay=lines(o.log+'/delay.log')[0]
assert(/^evidence\/dispatch-delay-[\w-]+$/.test(delay))
const control=json(dir+'/controls.json').rows[0],path=delay+'/0.json'
eq([control.mode,control.hash],['normal',hash(path)])
const timed=json(path)
eq([timed.mode,timed.timing[0].target],['normal','target-1'])
const checks=checkProbes({opts,win,trace,timed,image,groups:report.groups,expected,negative:protocol.negative})
// Retain negative controls even when a later receipt or X26 is unavailable.
// This file has no authority to link or approve the run.
save(dir+'/challenge-controls.json',{script:hash(root+'/rt-challenge.mjs'),checks})
const mismatches=[]
for(const x of report.shots.filter(k=>k.sent!==k.received)){
 eq([x.scope,x.sent-x.received,x.expectedSettlements,x.actual],['history',1,0,0])
 const f=json(x.d+'/case-'+x.n+'.frames.json')
 const index=x.sent-2
 assert(index>=0&&f.dispatch.length===x.sent&&f.input.length===x.received)
 const [last]=f.diagnosis.events.filter(e=>e.status!=='received')
 eq(f.diagnosis.events.filter(e=>e.status!=='received').map(e=>[e.index,e.type,e.step,e.status]),
   [[index,'move',f.dispatch[index].step,'unmatched-move']])
 eq([f.diagnosis.issues,f.diagnosis.pending],[[],[]])
 const a=f.dispatch[index],b=f.input.at(-1)
 eq([a.type,f.dispatch.at(-1).type,b.type],['move','up','pointerup'])
 assert(Math.abs(a.x-b.x)<1e-4&&Math.abs(a.y-b.y)<1e-4)
 mismatches.push([x.key,x.mode,x.caseId,last.index])
}
assert(fs.statSync(o.log+'/x26.log').size>0,'E_X26_MISSING')
const x26=json(o.log+'/x26.log')
eq(x26.identity,[seal.commit,seal.dirty,seal.identities['dist-test']]);eq(x26.plan,report.reports.independent.plan)
function statistics(scope){
 const rows=report.shots.filter(r=>r.scope===scope)
 const expectedRows=expected.filter(r=>r.scope===scope)
 eq(rows.length,expectedRows.length)
 const sum=field=>rows.reduce((n,r)=>n+r[field],0)
 const settlements=expectedRows.reduce((n,r)=>n+r.expectedSettlements,0)
 eq(sum('actual'),settlements)
 return {cases:rows.length,offset:expectedRows.filter(r=>r.offset).length,sent:sum('sent'),received:sum('received'),settlements}
}
eq(x26.unique,protocol.counts.independent+protocol.counts.window)
eq(x26.touch,statistics('window'))
eq(x26.current,statistics('independent'))
const windows={}
for(const row of win.filter(r=>r.offset)){
 assert(row.window)
 windows[row.window]=(windows[row.window]??0)+1
}
eq(x26.windows,windows)
const guards={at:new Date().toISOString(),script:hash(root+'/rt-challenge.mjs'),checks,mismatches,x26:hash(o.log+'/x26.log')}
save(dir+'/challenge.json',guards);console.log(checks.length,hash(dir+'/challenge.json'))
