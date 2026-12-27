import {requireProduction} from '../scripts/paths.mjs'
const {suites,scope} = requireProduction()
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { startPreview } from '../scripts/preview.mjs'
import { combinedLevels, levelDir, root } from '../scripts/paths.mjs'
import { preview, browserReady } from '../workshop/tools/serve.mjs'

const {chromium}=createRequire(join(root,'workshop/package.json'))('playwright')
const evidence=join(root,'workshop/evidence')
mkdirSync(evidence,{recursive:true})
const out=mkdtempSync(join(evidence,'play-'))
console.log(out)
const browser=await chromium.launch({channel:'msedge'})
const record={browser:browser.version(),checks:[]}
const servers=[]
try{
  const current=await startPreview(scope.defaultKey,0)
  servers.push(current)
  const dev=preview('dist',0,undefined,undefined,undefined,combinedLevels())
  servers.push(dev)
  await browserReady(dev)
  for (const key of [...suites.current,'lab@1','interaction@3']){
    const [id,revision]=key.split('@')
    const dir=levelDir(id,revision)
    const deployed=suites.current.includes(key)
    const origin='http://127.0.0.1:'+(deployed?current:dev).address().port
    const path='/levels/'+id+'/'+revision+'/'
    const level=JSON.parse(readFileSync(join(dir,'level.json')))
    const assets=level.scene.art ? JSON.parse(readFileSync(join(dir,'art.json'))).assets : []
    const expected=new Set(assets.map(a=>'/models/'+a.sha256+'.glb'))
    const entry={key,errors:[],models:[],requests:[],reset:false}
    record.checks.push(entry)
    const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'})
    page.on('pageerror',e=>entry.errors.push(e.message))
    page.on('request',r=>{
      const u=new URL(r.url())
      if(u.protocol==='blob:' && u.origin===origin)return
      const name=u.pathname
      entry.requests.push(name)
      if(name.startsWith('/models/'))entry.models.push(name)
      if(u.origin!==origin||r.method()!=='GET'||!(name==='/'||name==='/navigation.json'||
        name===path+'level.json'||name===path+'art.json'||expected.has(name)||/^\/assets\/[\w.-]+\.(?:js|css|wasm)$/.test(name)))
        entry.errors.push('Unexpected '+r.url())
    })
    page.on('response',r=>{if(!r.ok())entry.errors.push(r.status()+' '+r.url())})
    const ready=()=>page.waitForSelector('canvas[data-ready="1"]')
    await page.goto(origin+(key===scope.defaultKey?'/':'/?id='+id+'&v='+revision))
    await ready()
    assert.equal(await page.evaluate(()=>'observe' in window),false)
    if(deployed){
      assert.equal(await page.locator('h1').textContent(),level.scene.title)
      assert.deepEqual(await page.locator('nav a').evaluateAll(rows=>rows.map(a=>a.search)),
        suites.current.map(k=>'?id='+k.replace('@','&v=')))
    }
    assert(entry.requests.includes(path+'level.json'))
    await page.screenshot({path:join(out,key+'.png')})
    const reloaded=page.waitForResponse(r=>new URL(r.url()).pathname===path+'level.json')
    await page.tap('#reset')
    await reloaded
    await ready()
    assert.deepEqual(new Set(entry.models),expected,key)
    assert.deepEqual(entry.errors,[])
    entry.reset=true
    await page.close()
    console.log(key,'ready, reset, public interface,',expected.size,'models')
  }
}finally{
  writeFileSync(join(out,'checks.json'),JSON.stringify(record,null,2)+'\n',{flag:'wx'})
  for(const server of servers){
    server.close()
    server.closeAllConnections()
  }
  await browser.close()
  console.log('Preview servers and browser closed')
}
