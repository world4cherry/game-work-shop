// Load the real CT driver from the installation under test. The only injected
// fault is a viewport change after an actual point has been sampled.
import {createRequire} from 'node:module'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {requireProduction} from '../../scripts/paths.mjs'
import {fixture,probeJob} from './ct-probes.mjs'

export async function guardView(build,version){
  const from=p=>import(pathToFileURL(resolve(p)))
  const {chromium}=createRequire(resolve('package.json'))('playwright')
  const {execute,viewport}=await from('qa/ct-drive.mjs')
  const {browserReady,preview}=await from('tools/serve.mjs')
  const level=fixture({level:'motion',seed:42})
  const nav={schemaVersion:1,entries:[{id:'motion',revision:1,label:'motion'}],defaultKey:'motion@1'}
  const server=preview(build,0,undefined,undefined,nav,build)
  let browser
  const results=[]
  try{
    await browserReady(server)
    browser=await chromium.launch({channel:'msedge'})
    if(version)assert.equal(browser.version(),version)
    for(const mode of ['mouse','touch'])for(const changed of [true,false]){
      const job=probeJob(mode)
      const touch=mode==='touch',size=viewport(mode)
      const page=await browser.newPage({hasTouch:touch,isMobile:touch,viewport:size,serviceWorkers:'block'})
      try{
        const base='http://127.0.0.1:'+server.address().port
        await page.route(base+'/levels/motion/1/level.json',route=>route.fulfill({json:level}))
        await page.goto(base+'/?id=motion&v=1')
        await page.waitForSelector('canvas[data-ready]')
        const trace={frames:[],input:[],draws:[],commands:[],dispatch:[],waits:[],errors:[]}
        let sampled=false
        const proxy=new Proxy(page,{get(target,k){
          if(k==='evaluate')return async(...args)=>{
            const result=await page.evaluate(...args)
            if(!sampled&&result?.screen&&result?.projection&&result?.seq){
              sampled=true
              if(changed){
                await page.setViewportSize({...size,width:size.width+40})
                await page.waitForFunction(w=>window.innerWidth===w,size.width+40)
              }
            }
            return result
          }
          return typeof target[k]==='function'?target[k].bind(target):target[k]
        }})
        let error=''
        try{await execute(proxy,job,trace)}catch(e){error=e.message}
        assert(sampled)
        const received=await page.evaluate(()=>window.observe(-2).raw.received)
        if(changed){
          assert.match(error,/E_CT_STALE_(SESSION|VIEW|POINT)/)
          assert.equal(trace.dispatch.length,0)
          assert.equal(received,0)
        }else{
          assert.equal(error,'')
          assert.equal(received,4)
          assert.deepEqual(trace.input.map(e=>e.hitId),['target-1','target-1','target-2','target-2'])
          assert.deepEqual(trace.input.filter(e=>e.type==='pointerup').map(e=>e.capturedId),['target-1','target-2'])
          assert.deepEqual(trace.frames.filter(f=>f.events).map(f=>f.tick),[13])
          assert.equal(trace.last.tick,13)
          assert(trace.last.finished)
        }
        const row={mode,changed,received,issued:trace.dispatch.length,error:error.split('\n')[0]}
        results.push(row)
        console.log(JSON.stringify(row))
      }finally{await page.close()}
    }
    return results
  }finally{server.close();await browser?.close()}
}

if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1])){
  requireProduction()
  const [dir,...extra]=process.argv.slice(2)
  assert(!extra.length&&/^evidence\/ct-[\w-]+$/.test(dir),'E_CT_DIR')
  const {registration,checkCT}=await import('./rt-registration.mjs')
  const plan=JSON.parse(readFileSync(dir+'/plan.json'))
  checkCT(registration(),plan)
  await guardView(plan.source.build,plan.browser)
}
