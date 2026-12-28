import {requireProduction} from '../tools/project-paths.mjs'
import {pathToFileURL} from 'node:url'
import {movingTargets} from '../engine/motion.fixture.ts'
// A separate positive/negative control, never a scored replay.
// Delay sampling replies or both outgoing touch commands. Do not delay
// calibration, write timestamps, modify game state or issue extra input.
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,writeFileSync} from 'node:fs'
import {setTimeout as delay} from 'node:timers/promises'
import {chromium} from 'playwright'
import {preview,browserReady} from '../tools/serve.mjs'
import {drive,recorder} from '../tools/replay-browser.ts'

// Dedicated instrumentation. It is never a scored member of a production batch.
export function calibration(){
  const level=movingTargets(2)
  // A long initial straight consumes 75% of the sampling budget before a
  // first measurement. Give both the first and replacement observations
  // genuine motion after a turn, without changing the driver's time limits.
  level.seed=331
  Object.assign(level.objects[0].behaviors[0],{min:[-2.4,.63,-.52],max:[2.4,.67,-.48],speed:1.6})
  const steps=[
    {type:'wait',durationMs:900,timeoutMs:4500},
    {type:'click',target:'target-1',durationMs:0,timeoutMs:4500},
    {type:'click',target:'target-2',durationMs:0,timeoutMs:4500}
  ]
  return {level,trial:{kind:'solution',steps,timeoutMs:15000,observeMs:0}}
}

export async function calibrate(build,out){
  const {level,trial}=calibration()
  const nav={schemaVersion:1,defaultKey:level.id+'@'+level.revision,
    entries:[{id:level.id,revision:level.revision,label:level.scene.title}]}
  const server=preview(build,0,undefined,undefined,nav,out)
  let browser
  try{
    await browserReady(server)
    browser=await chromium.launch({channel:'msedge'})
    const controls=['normal','all','normal','all','normal','all','first','outgoing']
    const failures=[]
    for(const [index,mode] of controls.entries()){
      const hold=mode==='normal'?0:20
      const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'})
      try{
        const base='http://127.0.0.1:'+server.address().port
        await page.route(base+'/levels/'+level.id+'/'+level.revision+'/level.json',route=>route.fulfill({json:level}))
        await page.goto(base+'/?id='+level.id+'&v='+level.revision)
        await page.waitForSelector('canvas[data-ready]')
        const session=await page.context().newCDPSession(page)
        const reads=[],commands=[],probes=[]
        let gate,quarantined=false
        const testPage={
          // Isolate this adapter immediately. Retain the read-only page for
          // the independent zero-input check, then close it in finally.
          close:async()=>{quarantined=true},
          viewportSize:()=>page.viewportSize(),
          evaluate:page.evaluate.bind(page),
          context:()=>({newCDPSession:()=>({
            async send(method,params){
              if(method==='Input.dispatchTouchEvent'){
                const entered=performance.now()
                if(mode==='outgoing'){
                  // One ordered gate after the driver's final age check.
                  // Neither command waits on the other command's receipt.
                  gate??=delay(hold)
                  await gate
                }
                if(quarantined)throw Error('late command after deadline')
                commands.push({type:params.type,entered,issued:performance.now()})
              }
              const response=await session.send(method,params)
              if(method==='Runtime.evaluate'){
                const value=response.result?.value
                if(params.expression==='performance.now()')probes.push(value)
                else{
                  const received=performance.now()
                  if(mode==='all'||mode==='first'&&!reads.length)await delay(hold)
                  if(quarantined)return response
                  reads.push({received,released:performance.now(),sample:value?.sample,
                    returnedMs:value?.returnedMs,expiresMs:value?.expiresMs})
                }
              }
              return response
            }
          })})
        }
        const log=recorder(page)
        let error
        // Use the single-action observation path only for this auxiliary
        // control. A first-target hit alone cannot win a two-target level.
        const run=mode==='first'?{...trial,kind:'author',steps:trial.steps.slice(0,2)}:trial
        try{await drive(testPage,true,run,4,log)}catch(e){error=String(e)}
        const actionMs=log.actionMs
        const clock=await log.calibrate()
        const state=await page.evaluate(()=>window.observe())
        const [row]=log.timing
        const samples=reads.length
        const data={mode,hold,error,samples,quarantined,reads,commands,probes,timing:log.timing,dispatch:log.input,input:state.input,clock,
          timeline:log.timeline,trial:run,actionMs,ready:state.ready,paused:state.paused,pauses:state.pauses,
          tick:state.tick,frames:state.frames,presentation:state.presentation,projection:state.projection,
          seed:state.seed,browser:browser.version(),draws:state.draws}
        writeFileSync(out+'/'+index+'.json',JSON.stringify(data),{flag:'wx'})
        assert.deepEqual([state.raw.id,state.raw.revision,state.seed],[level.id,level.revision,level.seed])
        assert.equal(probes.length,3)
        assert(probes.every(Number.isFinite))
        assert(samples>0)
        const first=reads[0]
        if(mode==='all'||mode==='first'){
          assert.equal(first.sample.lead,2)
          assert(first.released-first.received>1000/60)
          assert(first.returnedMs+first.released-first.received>first.expiresMs)
        }
        if(mode==='all'){
          assert.match(error,/E_OFFSET .*sampling budget exhausted/)
          assert(samples>=2)
          assert(reads.every(r=>r.released-r.received>1000/60))
          assert.deepEqual(commands,[])
          assert.deepEqual(log.input,[])
          assert.deepEqual(state.input,[])
          console.log(index,{mode,hold,samples,error})
          continue
        }
        assert.equal(samples,row.transport.skipped.length+1)
        if(mode==='first'){
          assert.equal(samples,2)
          assert.equal(row.transport.skipped[0].returnedMs,first.returnedMs)
          assert(row.sample.tick>first.sample.tick)
        }
        const pairs=mode==='normal'?2:1
        assert.deepEqual(commands.map(c=>c.type),Array(pairs).fill(['touchStart','touchEnd']).flat())
        assert.deepEqual(state.input.map(c=>c.type),Array(pairs).fill(['pointerdown','pointerup']).flat())
        assert.equal(row.sample.lead,2)
        assert.equal(row.hitId,trial.steps[1].target)
        assert.equal(row.eventMs,state.input[0].time)
        assert.equal(row.receivedTick,state.input[0].tick)
        const steps=row.receivedTick-row.sample.tick,probe=row.dispatchProbe
        const elapsed=row.eventMs-row.sample.selectedMs
        const lower=row.eventMs-probe.invokeMs-clock.bounds.high
        console.log(index,{mode,hold,samples,steps,elapsed,lower,error})
        if(mode==='outgoing'){
          assert(commands[0].issued-commands[0].entered>1000/60)
          assert(commands[1].entered<=commands[0].issued)
          assert(commands[1].issued>=commands[0].issued)
          assert.match(error,/E_OFFSET .*event-time offset/)
          assert(steps>2&&elapsed>1000/60&&lower>1000/60)
          assert.deepEqual(log.input.map(x=>x.type),['down','up'])
        }else{
          assert.equal(error,undefined)
          assert.equal(steps,2)
          assert.deepEqual(log.input.map(x=>x.type),Array(pairs).fill(['down','up']).flat())
        }
      }catch(error){
        failures.push({index,mode,error:error.stack})
      }finally{await page.close()}
    }
    assert.deepEqual(failures,[],'E_DELAY '+JSON.stringify(failures))
  }finally{
    await browser?.close()
    server.close()
  }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  requireProduction()
  assert.equal(process.argv.length,2)
  mkdirSync('evidence',{recursive:true})
  const out=mkdtempSync('evidence/dispatch-delay-')
  console.log(out)
  await calibrate('dist-test',out)
}
