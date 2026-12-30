// Reopen both real player artifacts without looking up data in the checkout.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {readFileSync} from 'node:fs'
const [kit,...codes]=process.argv.slice(2)
const author=resolve(kit,'author')
const {chromium}=createRequire(join(author,'package.json'))('playwright')
const index=JSON.parse(readFileSync(resolve(kit,'reference-library/case-index.json')))
const rows=[...index.examples,...index.supplements]
const browser=await chromium.launch({channel:'msedge',args:['--mute-audio']})
async function play(url){
  const errors=[]
  const page=await browser.newPage({serviceWorkers:'block'})
  try{
    await page.route('**/*',route=>{
      const target=route.request().url()
      if(target===url||url.startsWith('http:')&&target.startsWith(url))return route.continue()
      errors.push(target)
      return route.abort()
    })
    page.on('pageerror',e=>errors.push(e.message))
    page.on('response',r=>{if(r.status()>=400)errors.push(r.url())})
    await page.goto(url)
    await page.waitForSelector('main:not([hidden])')
    await page.waitForSelector('#pause:enabled')
    assert((await page.locator('h1').innerText()).trim())
    assert(await page.locator('canvas').first().isVisible())
    await page.locator('#reset').click()
    await page.waitForSelector('#pause:enabled')
    await page.waitForTimeout(350)
    assert.doesNotMatch(await page.innerText('#status'),/失败/)
    assert.deepEqual(errors,[])
  }finally{await page.close()}
}
try{
  for(const code of codes.length?codes:rows.map(r=>r.code)){
    const {id,revision}=rows.find(r=>r.code===code)
    const dir=join(author,'output',id,String(revision))
    const site=spawn(process.execPath,['--permission','--allow-fs-read='+dir,join(dir,'start.mjs')],{
      cwd:dir,env:{...process.env,Path:'',PATH:'',NODE_OPTIONS:'',NODE_PATH:''},stdio:['ignore','pipe','inherit']})
    try{
      const url=await Promise.race([once(site.stdout,'data').then(([b])=>b.toString().trim()),
        once(site,'exit').then(()=>{throw Error('启动站点失败')})])
      assert.match(url,/^http:\/\/127\.0\.0\.1:\d+\/$/)
      await play(pathToFileURL(join(dir,'game.html')).href)
      await play(url)
      console.log('PASS',code,'html + site')
    }catch(e){console.error('FAIL',code,e.message);process.exitCode=1}
    finally{site.kill()}
  }
}finally{await browser.close()}
