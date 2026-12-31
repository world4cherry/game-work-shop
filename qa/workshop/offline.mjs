// Only the exported HTML is placed in each target. No preview server, project
// directory, package files, cached browser storage or service workers.
import assert from 'node:assert/strict'
import {constants,copyFileSync,mkdirSync,readFileSync,readdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {createRequire} from 'node:module'
import {createHash} from 'node:crypto'

const [kit,destination,...only]=process.argv.slice(2)
const author=resolve(kit,'author'),out=resolve(destination)
const {chromium}=createRequire(join(author,'package.json'))('playwright')
const read=p=>JSON.parse(readFileSync(p))
const index=read(join(kit,'reference-library/case-index.json'))
const players=[...index.examples,...index.supplements,{code:'practice',id:'ws-switch-check',revision:2}]
const selected=only.length?players.filter(p=>only.includes(p.code)):players
assert(selected.length&&(!only.length||selected.length===only.length))
mkdirSync(out)
const browser=await chromium.launch({channel:'msedge',args:['--mute-audio']})
try{
  for(const {code,id,revision} of selected){
    const dir=join(author,'output',id,String(revision)),folder=join(out,code)
    const dest=join(folder,'game.html'),url=pathToFileURL(dest).href
    mkdirSync(folder)
    copyFileSync(join(dir,'game.html'),dest,constants.COPYFILE_EXCL)
    assert.deepEqual(readdirSync(folder),['game.html'])
    const sha=createHash('sha256').update(readFileSync(dest)).digest('hex')
    assert.equal(sha,read(join(dir,'manifest.json')).files.find(f=>f.path==='game.html').sha256)
    const phone=code==='practice'
    const context=await browser.newContext({offline:true,serviceWorkers:'block',hasTouch:phone,
      viewport:phone?{width:390,height:844}:{width:1280,height:800}})
    try{
      const page=await context.newPage(),issues=[]
      page.on('pageerror',e=>issues.push(String(e)))
      page.on('request',r=>{
        if(r.url()!==url&&!/^(blob:|data:)/.test(r.url()))issues.push(r.url())
      })
      await page.goto(url)
      assert.equal(await page.evaluate(()=>navigator.onLine),false)
      await page.waitForSelector('main:not([hidden])')
      await page.waitForSelector('#pause:enabled')
      assert(await page.locator('canvas').first().isVisible())
      if(phone){
        const keys=page.locator('button[data-view="keys"]')
        await keys.tap()
        await page.waitForSelector('button[data-view="keys"][aria-pressed="true"]')
        await page.locator('#reset').tap()
        await page.waitForSelector('button[data-view="keys"][aria-pressed="false"]')
      }else await page.locator('#reset').click()
      await page.waitForSelector('#pause:enabled')
      await page.waitForTimeout(350)
      assert.doesNotMatch(await page.innerText('#status'),/失败/)
      assert.deepEqual(issues,[])
      console.log('OFFLINE',code,sha)
    }finally{await context.close()}
  }
}finally{await browser.close()}
