// Unscored local rehearsal. No registration, result, input or timing is copied
// into a production plan. Run from workshop with node --import tsx.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdirSync,readFileSync,readdirSync,writeFileSync,realpathSync} from 'node:fs'
import {gzipSync,gunzipSync} from 'node:zlib'
import {join,resolve} from 'node:path'
import {createRequire} from 'node:module'
import {preview,browserReady} from '../../workshop/tools/serve.mjs'
import {execute,viewport} from '../../workshop/qa/ct-drive.mjs'
import {validate} from '../../workshop/qa/ct-check.mjs'
import {publicContent} from '../../workshop/qa/ct-plan.mjs'
import {plan as trialPlan} from '../../workshop/tools/replay-core.ts'
import {ctSummary} from '../../workshop/workbench/catalog/ct-export.ts'
import {fixture,solution} from './ct-probes.mjs'
import {sha,hash,checkJobs} from './ct-expect.mjs'

const [op,source,output,...rest]=process.argv.slice(2)
assert(['capture','audit'].includes(op)&&source&&output&&!rest.length,'capture CONTROLLED NEW_DIR or audit CAPTURE NEW_DIR')
const out=resolve(output)
mkdirSync(out)
const write=(dir,name,value)=>writeFileSync(join(dir,name),value,{flag:'wx'})
const save=(dir,name,value)=>write(dir,name,JSON.stringify(value,null,2)+'\n')
const level=fixture({level:'motion',seed:42})
const key='motion@1'
const partial={id:'partial',source:'author',initial:'reset',steps:[solution.steps[0]],observeMs:350,
  expected:{raw:{'objects/target-1/alive':false,'objects/target-2/alive':true},tolerance:0,settlements:0}}
const idle={...partial,id:'idle',steps:[],
  expected:{raw:{'objects/target-1/alive':true,'objects/target-2/alive':true},tolerance:0,settlements:0}}
const wait={...idle,id:'waiting',steps:[{type:'wait',durationMs:100,timeoutMs:500}]}
const {steps,timeoutMs}=solution
const ref={schemaVersion:1,levelId:'motion',revision:1,seed:42}
const inputs={[key]:{level,solution:{...ref,steps,timeoutMs},acceptance:{...ref,cases:[idle,wait,partial]}}}
const trials=trialPlan({id:'motion',revision:1},{kind:'all'},level,inputs[key].solution,inputs[key].acceptance).trials
const negative=trials.filter(t=>t.kind==='author')
assert.deepEqual(negative.map(t=>[t.id,t.timeoutMs]),[['idle',1350],['waiting',1850],['partial',2350]])
assert.deepEqual(trials.at(-1),solution)
const modes=['mouse','touch']
const variants=['A','B','C']
const reg={protocol:{CT:{rows:13,variants,total:39}},expected:[]}
for(const mode of modes){
  const add=(group,caseId,offset,expectedSettlements)=>reg.expected.push({scope:'current',key,mode,group,seed:42,
    caseId,offset,expectedSettlements,viewport:mode==='mouse'?'1280x720':'390x844'})
  for(const id of ['idle','waiting','partial'])add('negative',id,0,0)
  for(const i of [1,2,3])add('normal-'+i,'solve',0,1)
  if(mode==='touch')add('offset','solve',4,1)
}
const nav={schemaVersion:1,defaultKey:key,entries:[{id:'motion',revision:1,label:level.scene.title}]}
const scripts=hash([inputs[key].solution,inputs[key].acceptance])
const rows=[]
for(const group of ['negative','normal-1','normal-2','normal-3','offset']){
  for(const mode of group==='offset'?['touch']:modes){
    for(const test of group==='negative'?negative:[solution])
      for(const variant of variants)rows.push({key,group,mode,seed:42,caseId:test.id,offset:group==='offset'?4:0,
        scripts,viewport:mode==='mouse'?'1280x720':'390x844',test,variant,session:randomUUID()})
  }
}
function digest(root){
  const files=readdirSync(root,{recursive:true,withFileTypes:true}).filter(f=>f.isFile())
  return hash(files.map(f=>[join(f.parentPath,f.name).slice(root.length),sha(readFileSync(join(f.parentPath,f.name)))]).sort())
}
const dir=op==='capture'?join(out,'capture'):join(realpathSync.native(source),'capture')
const planPath=join(dir,'plan.json')
if(op==='capture'){
  const build=realpathSync.native(source)
  const {chromium}=createRequire(resolve('package.json'))('playwright')
  const levels=join(out,'levels'),folder=join(levels,'motion','1')
  mkdirSync(folder,{recursive:true})
  mkdirSync(dir)
  save(folder,'level.json',level)
  const server=preview(build,0,undefined,undefined,nav,levels)
  let browser
  try{
    await browserReady(server)
    browser=await chromium.launch({channel:'msedge'})
    const plan={scope:'unscored-motion-rehearsal',source:{build,controlled:digest(build),schema:'ct-browser/1',
      player:digest(resolve('dist')),observe:digest(resolve('dist-test'))},
      nav,browser:browser.version(),batch:randomUUID(),jobs:rows,contents:{[key]:publicContent(level,levels)}}
    checkJobs(reg,plan,inputs)
    save(dir,'plan.json',plan)
    const pin=sha(readFileSync(planPath))
    save(out,'rehearsal.json',{scope:plan.scope,pin,reg,inputs})
    save(dir,'started.json',{pin,start:new Date()})
    const results=[],reported=[]
    for(const [i,job] of rows.entries()){
      const stem=String(i+1).padStart(3,'0')
      const touch=job.mode==='touch'
      const page=await browser.newPage({hasTouch:touch,isMobile:touch,viewport:viewport(job.mode),serviceWorkers:'block'})
      page.setDefaultTimeout(12000)
      const trace={schema:'ct-browser/1',pin,session:job.session,job:hash(job),start:new Date().toISOString(),
        frames:[],draws:[],input:[],commands:[],dispatch:[],waits:[],errors:[]}
      page.on('pageerror',e=>trace.errors.push(e.message))
      let png
      try{
        await page.goto('http://127.0.0.1:'+server.address().port+'/?id=motion&v=1')
        await page.waitForFunction(()=>window.ct&&window.observe(-2).ready)
        await execute(page,job,trace)
        png=await page.screenshot()
        trace.renderer=await page.evaluate(()=>{
          const gl=document.querySelector('canvas').getContext('webgl2')
          const ext=gl.getExtension('WEBGL_debug_renderer_info')
          return String(gl.getParameter(ext?ext.UNMASKED_RENDERER_WEBGL:gl.RENDERER))
        })
        validate(job,trace,png,levels)
        const expected={idle:[21,0,1050],waiting:[27,0,1350],partial:[21,2,1050],solve:[13,4,1700]}
        assert.deepEqual([trace.tick,trace.input.length,trace.last.units],expected[job.caseId])
      }catch(error){
        trace.errors.push(error.stack)
        png??=await page.screenshot().catch(()=>undefined)
        throw error
      }finally{
        await page.close()
        trace.end=new Date().toISOString()
        const bytes=gzipSync(JSON.stringify(trace))
        write(dir,stem+'.json.gz',bytes)
        if(png)write(dir,stem+'.png',png)
        const result={session:job.session,trace:sha(bytes),png:png&&sha(png),errors:trace.errors}
        results.push(result)
        reported.push({...job,proof:hash(result)})
        console.log(stem,job.group,job.mode,job.variant,trace.tick,trace.errors.length)
      }
    }
    assert.equal(digest(build),plan.source.controlled)
    save(dir,'index.json',{pin,results})
    save(dir,'summary.json',ctSummary(plan.source,pin,reported,plan.contents))
    console.log(plan.scope,results.length,pin)
  }finally{
    server.close()
    await browser?.close()
  }
}else{
  const {review,verify,publicDigest}=await import('./ct-review.mjs')
  const plan=JSON.parse(readFileSync(planPath))
  const pin=sha(readFileSync(planPath))
  assert.equal(plan.scope,'unscored-motion-rehearsal')
  assert.deepEqual(JSON.parse(readFileSync(join(source,'rehearsal.json'))),{scope:plan.scope,pin,reg,inputs})
  assert.equal(plan.source.controlled,digest(plan.source.build))
  assert.equal(plan.source.player,digest(resolve('dist')))
  assert.equal(plan.source.observe,digest(resolve('dist-test')))
  assert.deepEqual(plan.contents,{[key]:publicDigest(source,level)})
  checkJobs(reg,plan,inputs)
  // Only a shape for the cross-mode rejection checks. No RT score or production receipt.
  const realtime=join(out,'synthetic-rt.json')
  save(out,'synthetic-rt.json',{dispatchClock:true,timing:{},dispatch:[{ms:1,ackMs:2}],input:[{}]})
  const report=review(dir,plan,pin,realtime,inputs)
  assert.deepEqual([report.verified,report.independentEpochs,report.uniqueRecordings,report.negative,
    report.exactOffset,report.settlements,report.checks.length],[39,39,39,18,3,21,16])
  assert(report.checks.every(r=>r.restored&&r.mutated!==r.original))
  assert.equal(report.rows.filter(r=>!r.received).length,12)
  const at=id=>{
    const index=plan.jobs.findIndex(j=>j.caseId===id)
    const file=join(dir,String(index+1).padStart(3,'0'))
    return {job:plan.jobs[index],trace:JSON.parse(gunzipSync(readFileSync(file+'.json.gz'))),png:readFileSync(file+'.png')}
  }
  const scenarios={idle:at('idle'),waiting:at('waiting'),partial:at('partial')}
  const faults=[]
  function replaceInput(c,ref){
    c.job.test=structuredClone(ref.job.test)
    c.job.caseId=ref.job.caseId
  }
  for(const [id,name,change,reason,productReason] of [
    ['idle','missing registered action',c=>replaceInput(c,scenarios.partial),/SCRIPT_RECEIPTS/,/按下次数不符/],
    ['partial','unexpected input',c=>replaceInput(c,scenarios.idle),/SCRIPT_RECEIPTS/,/按下次数不符/],
    ['waiting','wrong window',c=>c.job.test.observeMs++,/WINDOW/,/E_CT_OBSERVE/],
    ['idle','wrong final step',c=>c.trace.last.tick--,/LAST/,/E_CT_LAST/],
    ['waiting','wrong observation',c=>c.trace.observeAt.tick--,/OBSERVED/,/E_CT_OBSERVE/]
  ]){
    const clean=scenarios[id],copy=structuredClone(clean)
    const product=c=>validate(c.job,{...c.trace,job:hash(c.job)},clean.png,join(source,'levels'))
    const independent=c=>verify(c.trace,c.job,level)
    product(clean)
    independent(clean)
    change(copy)
    assert.throws(()=>product(copy),productReason)
    assert.throws(()=>independent(copy),reason)
    product(clean)
    independent(clean)
    faults.push(name)
  }
  report.observationRejections=faults
  save(out,'audit.json',{scope:plan.scope,pin,report})
  console.log(plan.scope,report.verified,'controls',report.checks.length)
}
