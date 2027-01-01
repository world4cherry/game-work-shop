// Engineering-only exercise using existing Lab data. Never distributed.
import {readFileSync,writeFileSync,existsSync,lstatSync,mkdirSync,readdirSync,renameSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'

assert.equal(process.argv.length,5,'node experiments/check-author-43.mjs <fresh source> <fresh receiver> <new work dir>')
const [source,receiver,base]=process.argv.slice(2).map(p=>resolve(p))
const read=file=>JSON.parse(readFileSync(file,'utf8'))
const save=(file,data)=>writeFileSync(file,JSON.stringify(data,null,2)+'\n')
const hash=file=>createHash('sha256').update(readFileSync(file)).digest('hex')
assert.notEqual(source,receiver)
for(const root of [source,receiver])assert(!existsSync(join(root,'projects')))
assert.equal(hash(join(source,'CONTENTS.sha256')),hash(join(receiver,'CONTENTS.sha256')))
// Measure the fresh receiver before any project or self-check can add files.
// Keep this independent of the planner and its actual allocation result.
const installedBytes=readdirSync(receiver,{recursive:true,withFileTypes:true}).reduce((n,entry)=>{
  if(entry.isDirectory())return n
  assert(entry.isFile(),entry.name)
  return n+lstatSync(join(entry.parentPath,entry.name)).size
},0)
mkdirSync(base)
const events=[]
function run(cwd,args,exit=0,match,env={}){
  const r=spawnSync(process.execPath,['tools/level.mjs',...args],{cwd,encoding:'utf8',windowsHide:true,
    env:{...process.env,...env},timeout:600000,maxBuffer:32*1024*1024})
  if(r.error)throw r.error
  events.push({args,exit:r.status,expected:exit,stderr:r.stderr,stdout:r.stdout})
  save(join(base,'commands.json'),events)
  console.log(events.length,args.slice(0,2).join(' '),r.status)
  assert.equal(r.status,exit,r.stderr.slice(-800)+r.stdout.slice(-1000))
  if(match){assert.match(r.stderr,match);return}
  return JSON.parse(r.stdout)
}
const call=(...args)=>run(source,args)
const recv=(...args)=>run(receiver,args)
const missing=run(source,['environment'],1,null,{WORKSHOP_BROWSER_PATH:join(base,'no-browser.exe')})
assert(missing.staticReady&&!missing.graphicsReady&&missing.stages.browser.status==='failed')
assert.equal(call('environment','--static').graphics,'pending')
assert.equal(recv('environment').graphics,'passed')
const dir=resolve(source,call('create','lab').path)
for(const file of ['level.json','solution.json','acceptance.json']){
  const d=read(resolve('../qa/fixtures/levels/lab/1',file))
  for(const steps of [d.steps??[],...(d.cases??[]).map(c=>c.steps)])for(const a of steps){
    if(a.x===undefined)continue
    a.world=[(a.x-195)*9.5/390,.6,0]
    delete a.x
    delete a.y
  }
  save(join(dir,file),d)
}
const a=join(base,'a.json'),b=join(base,'b.json')
const good=call('transfer','create','lab@1',a)
assert.equal(good.sha256,hash(a))
assert.equal(good.tasks.length,8)
assert.deepEqual(recv('transfer','verify',a,hash(a)),good)
assert(!existsSync(join(receiver,'projects')))
run(receiver,['transfer','receive',a,'0'.repeat(64)],1,/E_HASH/)
assert.deepEqual(recv('transfer','receive',a,hash(a)),good)
run(receiver,['transfer','receive',a,hash(a)],1,/E_EXISTS/)
assert(recv('draft','lab@1').draft)
call('revise','lab@1')
const input=join(source,'projects/lab/selfcheck/lab@2.input.json')
save(input,{schemaVersion:1,levelId:'lab',revision:2,seed:42,
  intents:[{kind:'solution',caseId:'solve',step:1,object:'orb',result:'stationary'}]})
const bad=call('transfer','create','lab@2',b)
assert.equal(bad.sha256,hash(b))
const first={file:'a.json',sha256:hash(a)},second={file:'b.json',sha256:hash(b)}
// Each job reserves an installation, three copies of the transfer and
// trace space per task and second. A fixed GiB ceases to exercise the second
// volume as soon as the installation shrinks. Test both sides of the boundary.
const estimates=[a,b].map(file=>{
  const {tasks}=read(file).manifest
  const seconds=tasks.reduce((n,t)=>n+Math.ceil((t.durationMs+t.observeMs)/1000),0)
  return installedBytes+3*lstatSync(file).size+(128+16*tasks.length+seconds)*1024**2
})
const total=estimates[0]+estimates[1]
function plan(name,items,reserveBytes=0,volumeBytes=total-1){
  const file=join(base,name+'.json')
  save(file,{schemaVersion:1,volumeBytes,reserveBytes,items})
  return file
}
const full=plan('full',[first,second]),out=join(base,'both')
const batch=(op,file,dest)=>['batch',op,file,hash(file),dest]
const inspect=(op='status')=>recv(...batch(op,full,out))
const fits=plan('fits',[first,second],0,total)
for(const [file,volumes] of [[fits,1],[full,2]]){
  const preview=recv('batch','plan',file)
  assert.equal(preview.totalBytes,total)
  assert.deepEqual(preview.rows.map(r=>r.bytes),estimates)
  assert.equal(preview.volumes,volumes)
  assert.deepEqual(preview.rows.map(r=>r.volume),[1,volumes])
}
run(receiver,['batch','plan',plan('duplicate',[first,first])],1,/E_DUPLICATE/)
const large=plan('large',[first],2**50)
const space=join(base,'space')
assert.equal(run(receiver,batch('run',large,space),1).pause,'space')
assert.equal(recv(...batch('feedback',large,space)).pause,'space')
const pause=run(receiver,[...batch('run',full,out),'1'],1)
assert.equal(pause.passed,1)
assert.equal(pause.pause,'limit')
assert.equal(inspect().pause,'limit')
assert.equal(inspect('feedback').pause,'limit')
const one=join(out,'volume-1/item-1/attempt-000001')
const proof=hash(join(one,'result.json'))
const resumed=run(receiver,batch('resume',full,out),1)
assert.equal(resumed.passed,1)
assert.equal(resumed.failed,1)
assert.equal(resumed.rows[1].history[0].phase,'check')
assert.equal(hash(join(one,'result.json')),proof)
const failure=join(out,'volume-2/item-2/attempt-000001')
assert.match(read(join(failure,'diagnose.json')).stdout,/unexpected-movement/)
const reply=inspect('feedback')
assert.doesNotMatch(JSON.stringify(reply),/lab|orb|selfcheck|[\\/@]|stationary|steps|solution|seed|sha256/i)
save(join(base,'feedback.json'),reply)
run(receiver,batch('resume',plan('reorder',[second,first]),out),1,/E_PLAN_CHANGED.*lab/)
// Interrupted before the first result was published. The next run gets a new directory.
const single=plan('single',[first]),recovery=join(base,'recovery')
const unavailable=run(receiver,batch('run',single,recovery),1,null,{WORKSHOP_BROWSER_PATH:join(base,'no-browser.exe')})
assert.equal(unavailable.rows[0].history[0].phase,'environment')
const parent=join(recovery,'volume-1/item-1')
mkdirSync(join(parent,'attempt-000002'))
const incomplete=recv(...batch('status',single,recovery))
assert.equal(incomplete.rows[0].status,'interrupted')
const fixed=recv(...batch('resume',single,recovery))
assert.equal(fixed.status,'complete')
assert.equal(fixed.passed,1)
assert.equal(fixed.rows[0].attempts,3)
assert.deepEqual(recv(...batch('resume',single,recovery)),fixed)
// Losing a published failure is evidence loss even when the last run passed.
const firstFailure=join(parent,'attempt-000001','result.json')
const held=join(base,'held-result.json')
renameSync(firstFailure,held)
const loss=recv(...batch('feedback',single,recovery))
assert.equal(loss.status,'review')
assert.equal(loss.losses,1)
assert.equal(loss.items[0].firstFailure.status,'missing')
assert.equal(loss.items[0].firstFailure.phase,'environment')
assert(!JSON.stringify(loss).includes('receipt'))
renameSync(held,firstFailure)
assert.equal(recv(...batch('status',single,recovery)).status,'complete')
const captured=join(parent,'attempt-000003','cover.json')
renameSync(captured,join(base,'removed-cover.json'))
const changed=recv(...batch('status',single,recovery))
assert.equal(changed.rows[0].status,'invalid')
assert.equal(changed.passed,0)
assert.equal(hash(join(one,'result.json')),proof)
assert(readdirSync(failure).includes('failure.json'))
save(join(base,'summary.json'),{ok:true,contents:hash(join(source,'CONTENTS.sha256')),events:events.length,
  rejected:events.filter(e=>e.exit!==0).length,first:pause,resumed,fixed,loss,changed})
