// Browser-level A09 exercises. Always use a new rehearsal library.
import {chromium} from 'playwright'
import {mkdirSync,mkdtempSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
import {startDesk} from './server.ts'
import {inspectCheck} from './inspect/browser.mjs'
import {shareHost} from './share/host.ts'
import {readRoster} from '../tools/project-paths.mjs'

mkdirSync('evidence',{recursive:true})
const out=mkdtempSync('evidence/desk-browser-')
console.log(out)
const runs=process.argv.slice(2)
const drafts=process.env.WORKSHOP_TEST_DRAFT?[resolve(process.env.WORKSHOP_TEST_DRAFT)]:[]
const settings={home:resolve(out,'test-home'),mode:'演练',runs,drafts,qa:[],port:0}
const desk=await startDesk(settings)
const {scope,suites,desk:registered}=readRoster()
const evidence={errors:[],checks:[],rounds:[]}
let browser,page,site
const mark=name=>{evidence.checks.push(name);console.log(name)}
const shot=name=>page.screenshot({path:out+'/'+name+'.png',fullPage:true})
const t=id=>page.getByTestId(id)
const game=()=>page.frameLocator('iframe')
const ready=async key=>{
  await page.waitForFunction(key=>{
    const frame=document.querySelector('iframe')
    return frame?.contentDocument?.querySelector('canvas[data-ready]')&&
      new URLSearchParams(location.search).get('key')===key&&
      !document.querySelector('.loading')
  },key)
  await page.waitForTimeout(150)
}
const choose=async key=>{await t('level-'+key).click();await ready(key)}
const save=()=>writeFileSync(out+'/results.json',JSON.stringify(evidence,null,2))
async function reset(key){
  const before=await t('player').elementHandle()
  try{
    await t('reset').click()
    await before.waitForElementState('hidden')
  }finally{await before.dispose()}
  await ready(key)
}
async function device(hasTouch){
  const p=await browser.newPage({viewport:{width:1460,height:900},hasTouch})
  p.setDefaultTimeout(15000)
  p.on('pageerror',e=>evidence.errors.push(String(e)))
  await p.goto(desk.origin+'/desk/')
  page=p
  if(scope.defaultKey){
    await ready(scope.defaultKey)
    assert.equal(await p.getByLabel('目录分组').inputValue(),'current')
    for(const key of suites.current){
      await choose(key)
      assert.equal(await game().locator('h1').innerText(),desk.db.item(key).title)
      assert.equal(await game().locator('dialog[open]').count(),0)
    }
    await p.getByLabel('目录分组').selectOption('interaction')
    await t('level-interaction@3').click()
  }else{
    await p.getByRole('heading',{name:'仅研发模式'}).waitFor()
    assert.equal(await p.locator('iframe').count(),0)
    assert.equal(await p.locator('nav a').count(),desk.db.state().entries.length)
    await p.locator('a[href="?key=interaction%403"]').click()
  }
  await ready('interaction@3')
}
async function settleAndReset(touch){
  await t('diagnose').click()
  await ready('interaction@3')
  await page.getByLabel('目录分组').selectOption('lab')
  await choose('lab@1')
  await page.waitForFunction(()=>document.querySelector('iframe').contentWindow.observe(-2).tick>=90)
  const {x,y,dx}=await t('player').evaluate(f=>{
    const s=f.contentWindow.observe(-2),r=f.getBoundingClientRect(),scale=r.width/f.contentWindow.innerWidth
    const [u,v]=s.screen.orb
    return {x:r.left+u*scale,y:r.top+v*scale,dx:2.6*s.width*scale}
  })
  const cdp=await page.context().newCDPSession(page)
  const point=(type,p)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:p==null?[]:[{x:p,y,id:1}]})
  if(touch)await point('touchStart',x)
  else{await page.mouse.move(x,y);await page.mouse.down()}
  for(let i=1;i<=12;i++){
    const px=x+dx*i/12
    if(touch)await point('touchMove',px)
    else await page.mouse.move(px,y)
    await page.waitForTimeout(25)
  }
  if(touch)await point('touchEnd')
  else await page.mouse.up()
  await game().locator('dialog[open] h2').filter({hasText:'挑战成功'}).waitFor()
  await reset('lab@1')
  assert.equal(await game().locator('dialog[open]').count(),0)
  await page.getByLabel('目录分组').selectOption('interaction')
  await choose('interaction@3')
  await t('play').click()
  await ready('interaction@3')
  mark('settle-reset-'+(touch?'touch':'mouse'))
}
async function delayedResponse(touch=false){
  await page.getByLabel('目录分组').selectOption('lab')
  const slow='**/levels/lab/2/level.json'
  let observed,release
  const received=new Promise(r=>observed=r),gate=new Promise(r=>release=r)
  await page.route(slow,async route=>{observed();await gate;await route.continue().catch(()=>{})},{times:1})
  try{
    if(touch)await t('level-lab@2').tap()
    else await t('level-lab@2').click()
    await Promise.race([received,page.waitForTimeout(5000).then(()=>{throw Error('未收到延迟请求')})])
    if(touch){await t('level-lab@1').tap();await ready('lab@1')}
    else await choose('lab@1')
  }finally{release()}
  await page.waitForTimeout(400)
  await ready('lab@1')
  await page.getByLabel('目录分组').selectOption('interaction')
  await choose('interaction@3')
  mark(touch?'delayed-response-touch':'delayed-response-mouse')
}
async function inputProbe(){
  // Use the observed projection only to measure iframe input mapping.
  const cdp=await page.context().newCDPSession(page)
  const project=()=>t('player').evaluate(frame=>{
    const win=frame.contentWindow,s=win.observe(-2),rect=frame.getBoundingClientRect()
    const [x,y]=s.screen['book-red']
    return {x:rect.left+x*rect.width/win.innerWidth,y:rect.top+y*rect.height/win.innerHeight,
      scale:rect.width/win.innerWidth,gesture:s.gesture,position:s.frames[0].objects.find(o=>o.id==='book-red').position}
  })
  const point=async(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,
    touchPoints:x==null?[]:[{x,y,id:1}]})
  const samples=[]
  page.once('dialog',d=>d.dismiss())
  await t('viewport').selectOption('3')
  assert.equal(await t('viewport').inputValue(),'0')
  page.on('dialog',d=>d.accept())
  await t('diagnose').click()
  await ready('interaction@3')
  for(const i of [0,1,2,3]){
    if(i)await t('viewport').selectOption(String(i))
    await ready('interaction@3')
    const before=await project()
    await point('touchStart',before.x,before.y)
    for(let n=1;n<=8;n++){
      await point('touchMove',before.x-4*n*before.scale,before.y-2*n*before.scale)
      await page.waitForTimeout(35)
    }
    const after=await project()
    await point('touchCancel')
    await page.waitForTimeout(140)
    assert.equal(after.gesture,'push')
    assert.notDeepEqual(after.position,before.position)
    assert.equal((await project()).gesture,'idle')
    const retry=await project()
    await point('touchStart',retry.x,retry.y)
    await point('touchMove',retry.x+22,retry.y+6)
    assert.equal((await project()).gesture,'push')
    if(i===3){
      await reset('interaction@3')
      await point('touchEnd')
    }else await point('touchEnd')
    await page.waitForTimeout(100)
    assert.equal((await project()).gesture,'idle')
    samples.push({i,before,after})
  }
  evidence.touch=samples
  await t('viewport').selectOption('0')
  await ready('interaction@3')
  await t('play').click()
  await ready('interaction@3')
}
try{
  browser=await chromium.launch({channel:'msedge'})
  await device(false)
  const state=desk.db.state()
  assert.equal(Boolean(state.rehearsal),scope.entries.some(row=>row.parent))
  assert.deepEqual(state.entries.filter(e=>e.group!=='draft').map(e=>e.key),registered)
  assert.ok(state.entries.every(e=>e.playable && e.readonly===(e.group!=='current')))
  assert.equal(new Set(state.entries.map(e=>e.key)).size,state.entries.length)
  for(const name of ['sign','return','fresh'])assert.equal(await t(name).count(),0)
  await shot('dashboard')
  mark('catalog')
  const inspector=await inspectCheck(page,out)
  evidence.maxMs=inspector.maxMs
  mark('diagnostics')
  page.on('dialog',d=>d.accept())
  await ready('interaction@3')
  for(const [i,w,h] of [[1,360,800],[2,430,932],[3,1280,720],[0,390,844]]){
    await t('viewport').selectOption(String(i))
    await ready('interaction@3')
    assert.deepEqual(await t('player').evaluate(f=>[f.contentWindow.innerWidth,f.contentWindow.innerHeight]),[w,h])
    await game().locator('#pause').click()
    await game().locator('dialog[open]').waitFor()
    await game().locator('#action').click()
    await shot('viewport-'+w)
  }
  await delayedResponse()
  await settleAndReset(false)
  mark('viewports-navigation')
  await page.getByLabel('目录分组').selectOption('lab')
  const cdp=await page.context().newCDPSession(page)
  for(let i=0;i<20;i++){
    const key='lab@'+(i%2+1)
    await choose(key)
    await reset(key)
    await cdp.send('HeapProfiler.collectGarbage')
    const counters=await cdp.send('Memory.getDOMCounters')
    assert.equal(page.frames().length,2)
    assert.equal(await game().locator('canvas[data-ready]').count(),1)
    assert.equal(await game().locator('dialog[open]').count(),0)
    evidence.rounds.push({key,...counters})
    save()
  }
  const listeners=evidence.rounds.filter(r=>r.key==='lab@1').map(r=>r.jsEventListeners)
  assert.ok(listeners.at(-1)<=Math.max(...listeners.slice(0,3)) &&
    Math.max(...listeners)-Math.min(...listeners)<=5,JSON.stringify(listeners))
  mark('20-rounds')
  await page.close()
  await device(true)
  await delayedResponse(true)
  await inputProbe()
  await settleAndReset(true)
  await game().locator('#pause').tap()
  await game().locator('#action').tap()
  await reset('interaction@3')
  await page.setViewportSize({width:390,height:844})
  await shot('narrow')
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  mark('touch')
  // Deliberately local. This never counts as proof of access from a second device.
  site=await shareHost(desk.c,'127.0.0.1',0)
  await assert.rejects(site.urlFor('interaction@3'))
  for(const route of ['/api/state','/desk/','/diagnose/','/levels/lab/1/solution.json','/levels/lab/1/level.json',
    '/play/'+desk.c.siteHash+'/','/play/'+desk.c.siteHash+'/?id=interaction&v=3'])
    assert.equal((await page.request.get(site.origin+route)).status(),404)
  mark('share-loopback-only')
  assert.deepEqual(evidence.errors,[])
}catch(e){
  evidence.failure=String(e.stack)
  await shot('failure').catch(()=>{})
  throw e
}finally{
  save()
  desk.close()
  site?.server.close()
  await browser?.close()
}
