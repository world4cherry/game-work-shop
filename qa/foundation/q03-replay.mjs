// Run from workshop after building dist-test and a private CT player.
// All actions cross the browser's mouse or touch input boundary.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {mkdirSync,writeFileSync,readFileSync,readdirSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {gzipSync} from 'node:zlib'
import {installQ03,sha} from './q03-scene.mjs'
import {preview,browserReady} from '../../workshop/tools/serve.mjs'
import {execute,viewport,collect} from '../../workshop/qa/ct-drive.mjs'
import {validate,canonical,compare} from '../../workshop/qa/ct-check.mjs'
import {hash} from '../../workshop/qa/ct-plan.mjs'
import {drive,recorder} from '../../workshop/tools/replay-browser.ts'
import {checkInput} from '../../workshop/tools/input-proof.ts'
import {assess,requireInteraction,options,plan} from '../../workshop/tools/replay-core.ts'
import {diagnoseInput} from '../../workshop/tools/input-diagnosis.ts'
import {checkPress} from '../../workshop/tools/trace-audit.ts'
import {validate as validateDocument} from '../../workshop/contracts/validate.ts'

const {chromium}=createRequire(new URL('../../workshop/package.json',import.meta.url))('playwright')
const controls=process.argv[4]==='--controls'
assert.equal(process.argv.length,controls?5:4,'node --import tsx ../qa/foundation/q03-replay.mjs <ct-build> <new-directory>')
const ctBuild=resolve(process.argv[2]),root=resolve(process.argv[3])
const summary={ok:false,builds:{ct:ctBuild,rt:resolve('dist-test')},attempts:[]}
summary.players=Object.fromEntries(Object.entries(summary.builds).map(([key,dir])=>{
  const files=['index.html',...readdirSync(join(dir,'assets')).sort().map(n=>'assets/'+n)]
  return [key,Object.fromEntries(files.map(file=>[file,sha(readFileSync(join(dir,file)))]))]
}))
mkdirSync(root)
const write=(name,bytes)=>writeFileSync(join(root,name),bytes,{flag:'wx'})
const save=(name,data)=>write(name,JSON.stringify(data,null,2)+'\n')
const {level,levels,dir}=installQ03(root)
if(controls){
  for(const body of level.objects.slice(0,2))body.controls=['top','bottom'].map(part=>({
    type:'press',id:'press-'+part,part,min:0,max:.003,initial:0,pressed:.003,returnSteps:6
  }))
  validateDocument('Level',level)
  writeFileSync(join(dir,'level.json'),JSON.stringify(level,null,2)+'\n')
}
const obstacle=installQ03(root,{id:'shielded',blocked:true})
// This fixture turns the panel, making the second button reachable by
// the ordinary integer --offset-x route without altering dispatch at all.
const sideways=installQ03(root,{id:'sideways'})
sideways.level.objects[0].rotation=[0,0,90]
sideways.level.objects[0].position=[-.42,.74,0]
sideways.level.objects[1].position=[.93,.74,0]
validateDocument('Level',sideways.level)
writeFileSync(join(sideways.dir,'level.json'),JSON.stringify(sideways.level,null,2)+'\n')
const base={schemaVersion:1,levelId:level.id,seed:level.seed,revision:1}
const step=(type,fields,durationMs=0)=>({type,...fields,durationMs,timeoutMs:5500})
const left={target:'left',part:'top'},right={target:'right',part:'bottom'}
const delta={...left,deltaView:[0,.09]}
const solution={...base,timeoutMs:30000,steps:[
  step('down',{...left,anchor:'center'},50),step('move',delta,370),step('up',delta),
  step('click',right,65),...(controls?[step('wait',{},150)]:[]),step('click',{target:'win'},80),step('wait',{},600)
]}
const acceptance={...base,cases:[{id:'repeat',source:'author',initial:'reset',steps:[
  step('down',right),step('up',{...right,anchor:'center'}),step('click',{repeat:true},60),
  step('click',{world:[-.59,.74,0]},60),step('click',{x:180,y:214},60),step('wait',{},170)
],observeMs:340,expected:{settlements:0,raw:{'objects/win/on':false,'objects/left/dragging':false},tolerance:0}}]}
save('solution.json',solution)
save('acceptance.json',acceptance)
const opts=options(['--id',level.id,'--revision','1','--mode','both','--levels',levels])
const {trials}=plan(opts.selections[0],opts,level,solution,acceptance)
const modes=['mouse','touch']
const nonRelease=trials.find(t=>t.kind==='author')
const testOf=(...steps)=>({...nonRelease,id:'misdirect',steps})
const faults=[
  ['wrong-role',testOf(step('click',left,50)),/E_HIT/],
  ['offset-role',testOf(step('click',left,50)),/E_HIT/],
  ['blocked',testOf(step('click',left,50)),/E_INPUT/],
  ['wrong-capture',testOf(step('down',left),step('move',{...delta,part:'bottom'},370)),/E_CAPTURE/],
  ['expired',testOf(step('click',left,60)),null]
]
async function serve(dir){
  const server=preview(dir,0,undefined,undefined,undefined,levels)
  await browserReady(server)
  return server
}
function endpoints(t){
  return t.input.filter(e=>e.type!=='pointermove').map(e=>({seq:e.seq,tick:e.tick,type:e.type,
    hit:[e.hitId,e.hitPart,e.hitPartId],captured:[e.capturedId,e.capturedPart,e.capturedPartId],
    x:e.x,y:e.y,gestureId:e.gestureId,termination:e.termination}))
}
async function faultInjection(page,mode,kind){
  if(kind==='wrong-role'){
    // Deliver the actual pointer to the other key of this same model. Leave
    // the sampled point, driver logs, game state and receipts untouched.
    const [x,y]=await page.evaluate(()=>window.observe(-2).parts.left.bottom.center)
    if(mode==='mouse'){
      const down=page.mouse.down.bind(page.mouse)
      page.mouse.down=async(...args)=>{await page.mouse.move(x,y);return down(...args)}
    }else{
      const context=page.context(),open=context.newCDPSession.bind(context)
      context.newCDPSession=async target=>{
        const session=await open(target),send=session.send.bind(session)
        session.send=(method,p)=>send(method,p?.type==='touchStart'?{...p,touchPoints:[{id:1,x,y}]}:p)
        return session
      }
    }
  }
  if(kind==='expired'){
    const evaluate=page.evaluate.bind(page)
    let delayed=false
    page.evaluate=async(...args)=>{
      const result=await evaluate(...args)
      if(!delayed&&result?.draw?.seq&&result?.current?.partId){
        delayed=true
        await delay(310)
      }
      return result
    }
  }
}

async function attempt(browser,server,mode,test,variant,fault,expectedError){
  const real=variant==='RT',touch=mode==='touch',size=viewport(mode)
  const source=fault==='blocked'?obstacle.level:fault==='offset-role'?sideways.level:level
  const label=[mode,variant,fault??test.id].join('-')
  const entry={label,mode,variant,expectedError:expectedError?.source??null,ok:false}
  summary.attempts.push(entry)
  console.log(label)
  const page=await browser.newPage({viewport:size,isMobile:touch,hasTouch:touch,serviceWorkers:'block'})
  const job={key:source.id+'@1',mode,test,seed:source.seed,offset:0,session:label,variant,viewport:size.width+'x'+size.height}
  const log=recorder(page,source)
  const trace={schema:'ct-browser/1',session:job.session,job:hash(job),frames:[],draws:[],input:[],
    dispatch:[],errors:[],commands:[],waits:[]}
  const rtState=()=>({...log.state,dispatch:log.input,timeline:log.timeline,timing:log.timing,errors:trace.errors})
  const errors=trace.errors
  page.on('pageerror',e=>errors.push(String(e)))
  let t=trace
  try{
    await page.goto('http://127.0.0.1:'+server.address().port+'/?id='+source.id+'&v=1')
    await page.waitForSelector('canvas[data-ready]',{timeout:30000})
    if(fault)await faultInjection(page,mode,fault)
    if(fault==='offset-role'){
      const {top,bottom}=await page.evaluate(()=>window.observe(-2).parts.left)
      assert(top.visible&&bottom.visible)
      const dx=Math.round(bottom.center[0]-top.center[0])
      assert(dx>0&&Math.abs(bottom.center[1]-top.center[1])<1)
      job.offset=entry.offset=dx
      trace.job=hash(job)
    }
    let failure
    try{
      if(real)await drive(page,touch,test,job.offset,log)
      else await execute(page,job,trace)
    }catch(e){failure=e}
    const actionMs=log.actionMs
    if(real){
      await page.waitForFunction(()=>{const o=window.observe(-1,-1);return o.draws.at(-1).received===o.raw.received},
        undefined,{timeout:4500})
      await log.capture()
      t=rtState()
      t.actionMs=actionMs
      t.diagnosis=diagnoseInput(t,test,size,failure?.message)
    }else if(failure)await collect(page,trace)
    const png=await page.screenshot()
    write(label+'.png',png)
    entry.events=endpoints(t)
    entry.dispatched=t.dispatch.length
    assert.deepEqual(t.errors,[])
    if(expectedError){
      assert.match(String(failure),expectedError)
      entry.rejected=String(failure)
      if(fault==='wrong-role'||fault==='offset-role'){
        const hit=t.input.find(e=>e.type==='pointerdown')
        assert.equal(hit.hitId,'left');assert.equal(hit.hitPart,'bottom')
        if(real)entry.reason=t.diagnosis.firstError?.reason
        if(fault==='offset-role'){
          const sent=t.dispatch[0]
          assert.deepEqual([hit.x,hit.y],[Math.fround(sent.x),Math.fround(sent.y)])
          if(real)assert.equal(entry.reason,'wrong-part')
        }
      }else if(fault==='blocked')assert.equal(t.dispatch.length,0)
      else if(fault==='wrong-capture')assert.equal(t.dispatch.length,1)
    }else{
      if(failure)throw failure
      if(real){
        checkInput(t,mode,0,test,actionMs,size)
        checkPress(t,mode,0,test.steps)
        const {actual,failures}=assess(t.frames,test.expected)
        assert.deepEqual(failures,[])
        if(test.kind==='solution')requireInteraction(t.frames,t.input,actual.firstSettlementTick,source)
        if(fault==='expired'){
          assert(t.timing[0].transport.skipped.some(s=>s.reason==='late-response'))
          assert.equal(t.dispatch.length,2)
        }
        assert.equal(t.diagnosis.firstError,null,JSON.stringify(t.diagnosis.firstError))
        entry.actual=actual
      }else entry.actual=validate(job,t,png,levels)
      if(controls&&!fault){
        const end=t.frames.at(-1)
        const releases=t.frames.flatMap(f=>f.controlEvents).filter(e=>e.kind==='activate')
        const count=test.kind==='solution'?1:2
        assert.equal(end.controls.right['press-bottom'].activations,count)
        assert.equal(end.controls.left['press-top'].activations,0)
        assert.equal(end.controls.right['press-bottom'].q,0)
        assert.equal(releases.filter(e=>e.object==='right'&&e.control==='press-bottom').length,count)
        entry.activationCount=count
        assert(t.frames.some(f=>f.controls.right['press-bottom'].q>0))
      }
      if(test.kind==='solution'){
        const part=t.input.filter(e=>e.gestureId===1)
        assert(part.some(e=>e.type==='pointermove'&&e.hitPart==='bottom'))
        assert(part.every(e=>e.capturedId==='left'&&e.capturedPart==='top'))
        assert(t.frames.some(f=>f.partInputs?.some(e=>e.seq===part[0].seq)))
        const last=part.at(-1)
        assert.equal(last.type,'pointerup')
        assert(Math.abs(last.y-part[0].y-.09*Math.min(size.width,size.height))<.001)
        assert.equal(t.input.filter(e=>e.type==='pointerdown')[1].hitPart,'bottom')
      }
    }
    entry.ok=true
    if(!real&&!expectedError)return canonical(t)
  }catch(e){
    entry.error=e.stack
    console.error(label,String(e).slice(0,360))
    if(real)t=rtState()
  }finally{
    const raw=gzipSync(JSON.stringify({job,trace:t}))
    write(label+'.json.gz',raw)
    entry.sha256=sha(raw)
    await page.close()
  }
}
const servers=[]
let browser
try{
  const rt=await serve(summary.builds.rt)
  servers.push(rt)
  const ct=await serve(ctBuild)
  servers.push(ct)
  browser=await chromium.launch({channel:'msedge',headless:true})
  summary.browser=browser.version()
  for(const mode of modes){
    for(const test of trials){
      await attempt(browser,rt,mode,test,'RT')
      let standard
      for(const variant of ['A','B','C']){
        const result=await attempt(browser,ct,mode,test,variant)
        if(standard&&result)compare(standard,result)
        standard??=result
      }
    }
    for(const [fault,test,reason] of faults){
      await attempt(browser,rt,mode,test,'RT',fault,reason)
      if(fault!=='expired')await attempt(browser,ct,mode,test,'A',fault,reason)
    }
  }
  assert(summary.attempts.every(a=>a.ok),summary.attempts.filter(a=>!a.ok).map(a=>a.label).join(', '))
  summary.ok=true
}finally{
  await browser?.close()
  for(const server of servers)server.close()
  save('summary.json',summary)
}
