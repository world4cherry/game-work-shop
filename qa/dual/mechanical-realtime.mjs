// One live, unpaused Edge page per solution. This engineering probe has no authority
// to open or count a production window. Preserve the first failed attempt.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {join,resolve} from 'node:path'
import {gzipSync,gunzipSync} from 'node:zlib'
import {preview,browserReady} from '../../workshop/tools/serve.mjs'
import {drive,recorder} from '../../workshop/tools/replay-browser.ts'
import {options,plan,checkFormalOffset} from '../../workshop/tools/replay-core.ts'
import {checkInput} from '../../workshop/tools/input-proof.ts'
import {checkWindowOffset} from '../../workshop/experiments/check-x26.mjs'
import {checkImage} from './rt-observe.mjs'
import {touchProof} from './rt-touch.mjs'
import {oracle} from './rt-oracle.mjs'
import {json,save,sha,fs} from './rt-files.mjs'
import {mechanicalScenes} from './mechanical-scenes.mjs'
import {panScene} from './pan-scene.mjs'

const {chromium}=createRequire(new URL('../../workshop/package.json',import.meta.url))('playwright')
const viewport={width:390,height:844}
function register(levels,scene){
  const id=scene.level.id,dir=join(levels,id,'1'),offset=scene.offset?4:0
  const level=json(join(dir,'level.json')),solution=json(join(dir,'solution.json'))
  assert.deepEqual([level,solution],[scene.level,scene.solution],'real-time fixture identity')
  const opts=options(['--id',id,'--revision','1','--mode','touch','--case','solution','--offset-x',String(offset),'--levels',levels])
  const [test]=plan(opts.selections[0],opts,level,solution).trials
  if(offset)checkFormalOffset(test.steps)
  return {level,solution,test,offset,check:scene.check}
}

async function attempt(root,browser,url,{level,solution,test,offset,check}){
  const file=name=>join(root,'realtime-'+level.id+name)
  const result={ok:false,key:level.id+'@1',seed:level.seed,mode:'touch',offset,viewport,errors:[]}
  let log,page
  function record(){
    const original=gzipSync(JSON.stringify({...log.state,timing:log.timing,timeline:log.timeline,dispatch:log.input}))
    fs.writeFileSync(file('.frames.json.gz'),original,{flag:'wx'})
    result.trace=sha(original)
    return JSON.parse(gunzipSync(fs.readFileSync(file('.frames.json.gz'))))
  }
  try{
    page=await browser.newPage({viewport,hasTouch:true,isMobile:true,serviceWorkers:'block'})
    page.on('pageerror',e=>result.errors.push(String(e)))
    await page.goto(url+'/?id='+level.id+'&v=1')
    await page.waitForSelector('canvas[data-ready]',{timeout:30000})
    log=recorder(page,level)
    await drive(page,true,test,offset,log)
    result.actionMs=log.actionMs
    await page.waitForFunction(()=>{
      const state=window.observe(-1,-1)
      return state.draws.at(-1).received===state.raw.received
    },undefined,{timeout:4500})
    await log.capture()
    const raw=record()
    const png=await page.screenshot()
    fs.writeFileSync(file('.png'),png,{flag:'wx'})
    result.image=sha(png)
    checkImage(png,viewport.width,viewport.height)
    assert.deepEqual(result.errors,[])
    assert.deepEqual(raw.pauses,[])
    assert.deepEqual([raw.raw.id,raw.raw.revision,raw.seed],[level.id,1,level.seed])
    assert(raw.frames.every(f=>!('units' in f))&&!raw.commands&&!raw.session,'controlled trace')
    result.sent=raw.dispatch.length
    result.received=raw.input.length
    checkInput(raw,'touch',offset,test,result.actionMs,viewport)
    touchProof(raw,solution,offset,level)
    if(offset){
      const hit=raw.input[0],step=test.steps[0]
      assert.deepEqual([step.type,step.anchor],['down','rim'])
      checkWindowOffset(hit,raw.timing[0],step,offset)
      result.origin=hit.partAnchors.rim
      result.receipt=[hit.x,hit.y]
    }
    result.oracle=oracle(level,raw,1)
    check({test,offset,mode:'touch'},raw)
    result.ok=true
  }catch(error){
    result.error=String(error.stack??error).slice(0,2000)
    if(log&&!log.state&&!log.abandoned)await log.capture().catch(e=>result.captureError=String(e))
  }finally{
    if(log&&!result.trace)record()
    await page?.close()
    save(file('.json'),result)
  }
  return result
}

export async function runRealtime(root){
  const levels=join(root,'levels'),build=resolve(import.meta.dirname,'../../workshop/dist-test')
  const scenes=[...mechanicalScenes(),panScene()]
  const jobs=scenes.map(scene=>register(levels,scene))
  const summary={ok:false,production:false,build,expected:jobs.length,results:[]}
  const server=preview(build,0,undefined,undefined,undefined,levels)
  let browser
  try{
    await browserReady(server)
    browser=await chromium.launch({channel:'msedge',headless:true})
    summary.browser=browser.version()
    for(const job of jobs){
      const result=await attempt(root,browser,'http://127.0.0.1:'+server.address().port,job)
      summary.results.push(result)
      console.log('RT',job.level.id,result.ok?'passed':result.error)
    }
    const failed=summary.results.filter(row=>!row.ok)
    assert.equal(failed.length,0,'failed RT sessions: '+failed.map(row=>row.key).join(', '))
    summary.ok=true
    return summary
  }catch(error){
    summary.error=String(error)
    throw error
  }finally{
    await browser?.close()
    server.close()
    save(join(root,'realtime.json'),summary)
  }
}
