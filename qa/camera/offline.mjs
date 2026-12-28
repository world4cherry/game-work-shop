import assert from 'node:assert/strict'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {hash} from './browser.mjs'
import {angle,choice,lenses} from './actions.mjs'

export async function publicPage(browser,file,record){
  const {width,height,dpr,touch,errors}=record
  const page=await browser.newPage({offline:true,viewport:{width,height},serviceWorkers:'block',
    deviceScaleFactor:dpr,hasTouch:touch,isMobile:touch,reducedMotion:'reduce'})
  record.requests=[]
  page.setDefaultTimeout(13500)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',request=>{
    const u=new URL(request.url())
    if(['blob:','data:'].includes(u.protocol))return
    record.requests.push(u.href.slice(0,256))
    if(u.protocol!=='file:'||fileURLToPath(u)!==file)errors.push(u.href.slice(0,256))
  })
  await page.goto(pathToFileURL(file).href)
  assert.equal(new URL(page.url()).search,'')
  await checkPublic(page,'gallery','C',true,true)
  return page
}

export async function checkPublic(page,id,lens,uniform,blind){
  await page.waitForFunction(id=>document.body.dataset.level===id&&document.querySelector('canvas[data-ready]'),id)
  const actual=await page.evaluate(()=>{
    const links=[...document.querySelectorAll('nav a')].map(el=>{
      const q=new URL(el.href).searchParams
      return {key:q.get('id')+'@'+q.get('v'),active:el.classList.contains('active')}
    })
    return {level:document.body.dataset.level,lens:document.body.dataset.cam,links,
      uniform:document.querySelector('#uniform').checked,blind:document.body.hasAttribute('data-blind'),
      private:['observe','controlled','ct','captureVisual','measureDesk'].filter(k=>k in window),
      controls:document.querySelectorAll('dialog[open],#physics-overlay,#view-reset,#step,#visual-overlay').length}
  })
  assert.deepEqual(actual,{level:id,lens,uniform,blind,private:[],controls:0,
    links:[{key:'gallery@1',active:id==='gallery'},{key:'interaction@3',active:id==='interaction'}]})
  await page.evaluate(()=>document.fonts.ready)
  return actual
}

export async function offline({page,control,record,shot}){
  const {button}=control
  const log=record.views=[]
  assert.doesNotMatch(await page.locator('.choices').innerText(),/正交|透视/)
  await button('#names')
  for(const id of ['gallery','interaction']){
    if(id==='interaction'){
      await button(choice('B'))
      await button('.equal .switch')
      await button('nav a:nth-child(2)')
      log.push(await checkPublic(page,id,'B',false,false))
      await button('.equal .switch')
      await button(angle(-45))
    }
    assert.match(await page.locator('.choices').innerText(),/正交[\s\S]+弱透视[\s\S]+自然透视/)
    await page.waitForTimeout(1650)
    const images=new Set()
    for(const code of lenses){
      await button(choice(code))
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
      const snapshot=await checkPublic(page,id,code,true,false)
      assert.equal(await page.getAttribute(choice(code),'aria-pressed'),'true')
      if(id==='interaction')assert.equal(await page.getAttribute(angle(-45),'aria-pressed'),'true')
      snapshot.sha256=hash(await page.locator('canvas').first().screenshot())
      images.add(snapshot.sha256)
      log.push(snapshot)
      await shot(id+'-'+code)
    }
    assert.equal(images.size,3,'identical rendered lenses')
  }
  await button(choice('A'))
  await button('nav a:nth-child(1)')
  log.push(await checkPublic(page,'gallery','A',true,false))
}
