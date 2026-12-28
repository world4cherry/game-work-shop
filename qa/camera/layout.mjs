// Only the CSS box and viewport are faulted. All presses go through the browser.
import assert from 'node:assert/strict'
import {choice,elapsed,ready,state} from './actions.mjs'

async function counts(cdp){
  const sizes={}
  for(const expression of ['window','document','document.querySelector("canvas")','document.querySelector("nav")']){
    const {result}=await cdp.send('Runtime.evaluate',{expression})
    const {listeners}=await cdp.send('DOMDebugger.getEventListeners',{objectId:result.objectId})
    await cdp.send('Runtime.releaseObject',{objectId:result.objectId})
    sizes[expression]=listeners.map(x=>x.type).sort()
  }
  return sizes
}

const item='cube-1'
export async function layout({page,record,control}){
  const {cdp,reset,event,button}=control
  const size=async(width,height)=>{
    await page.setViewportSize({width,height})
    await page.waitForTimeout(120)
    return ready(page)
  }
  await elapsed(page,65)
  const first=record.first=await ready(page)
  assert.deepEqual([first.raw,first.revision],['interaction',3])
  const freshPress=async()=>{
    const s=await ready(page)
    await event('down',s.screen[item])
    const down=await state(page)
    assert.equal(down.last.hitId,item)
    assert(down.last.seq>(s.last?.seq??0))
    return down.last
  }
  await freshPress()
  await page.waitForFunction(()=>window.observe(-2).gesture==='carry')
  const resized=record.resized=await size(1000,720)
  assert(!resized.grab&&resized.gesture==='idle')
  await event('up')
  assert.notEqual(resized.projection.width,first.projection.width)
  assert.deepEqual((await size(1280,720)).projection,first.projection)
  await reset()
  await freshPress()
  await page.waitForFunction(()=>window.observe(-2).gesture==='carry')
  const translated=record.translated=await page.evaluate(()=>{
    document.querySelector('canvas').style.transform='translateX(16px)'
    return {ready:window.observe(-2).viewReady,screen:window.observe(-3,-1).screen}
  })
  assert.deepEqual(translated,{ready:false,screen:{}})
  await page.waitForFunction(()=>window.observe(-2).gesture==='idle')
  assert(!(await state(page)).grab)
  await event('up')
  await page.evaluate(()=>{document.querySelector('canvas').style.transform=''})
  await freshPress()
  await event('up')
  await reset()
  for(const key of ['width','height']){
    const recordHidden=record[key]=await page.evaluate(async key=>{
      const canvas=document.querySelector('canvas')
      const read=()=>{
        const {tick,rendered,screen}=window.observe(-3,-1)
        return {tick,rendered,screen,ready:window.observe(-2).viewReady}
      }
      canvas.style[key]='0px'
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
      const hidden=read()
      await new Promise(done=>setTimeout(done,280))
      const last=read()
      canvas.style[key]=''
      return {hidden,last,instant:read()}
    },key)
    assert.deepEqual(recordHidden.hidden,recordHidden.last)
    for(const s of Object.values(recordHidden)){
      assert(!s.ready)
      assert.deepEqual(s.screen,{})
    }
    recordHidden.recovery=await freshPress()
    await event('up')
    await reset()
  }
  record.remounts=[]
  for(let i=0;i<4;i++){
    const before=await ready(page)
    await size(844,390)
    await size(390,844)
    assert.deepEqual((await size(1280,720)).projection,before.projection)
    for(const code of ['B','C','A'])await button(choice(code))
    await reset()
    const fresh=await ready(page)
    assert(fresh.readyAt>before.readyAt)
    assert.deepEqual(fresh.orbit,first.orbit)
    const snapshot={resources:fresh.resources,handlers:await counts(cdp)}
    record.remounts.push(snapshot)
    assert.deepEqual(snapshot,record.remounts[0])
  }
  const log=record.stale={changes:[],pause:[]}
  const issue=async selector=>{
    await page.evaluate(selector=>{
      document.querySelector(selector).addEventListener('click',()=>{
        const now=window.observe(-2),last=window.observe(-3,-1)
        window.staleCheck={ready:now.viewReady,current:now.screen,screen:last.screen,
          matrix:now.projection.matrix,paint:now.framing?.matrix,drawn:now.framing?.draw,rendered:now.rendered}
      },{once:true})
    },selector)
    await page.locator(selector).click()
    const immediate=await page.evaluate(()=>window.staleCheck)
    await page.waitForFunction(()=>window.observe(-2).viewReady)
    const after=await page.evaluate(()=>{
      const z=window.observe(-2),d=window.observe(-3,-1)
      return {current:z.screen,screen:d.screen,drawn:z.framing.draw,rendered:z.rendered}
    })
    log.changes.push({selector,immediate,after})
  }
  await issue('[data-lens=C]')
  await issue('[data-yaw="-45"]')
  await issue('#closer')
  await page.getByRole('button',{name:'显示碰撞'}).click()
  await page.click('#pause')
  const sample=async()=>{
    const s=await page.evaluate(()=>{
      const c=document.querySelector('#physics-overlay'),z=window.observe(-2)
      const data=c.getContext('2d').getImageData(0,0,c.width,c.height).data
      return {tick:z.tick,visible:!c.hidden,painted:data.some(x=>x!==0),ready:z.viewReady,paused:z.paused}
    })
    log.pause.push(s)
  }
  await sample()
  await page.setViewportSize({width:1000,height:720})
  await page.waitForTimeout(220)
  await sample()
  await page.click('#action')
  await page.waitForFunction(()=>window.observe(-2).viewReady)
  await sample()
  for(const {immediate,after} of log.changes){
    assert.deepEqual(immediate.screen,immediate.ready?immediate.current:{},'same-frame read')
    if(immediate.ready)assert.deepEqual(immediate.matrix,immediate.paint)
    assert.deepEqual(after.current,after.screen)
    assert.equal(after.drawn,after.rendered)
  }
  assert.deepEqual(log.pause.map(s=>[s.paused,s.ready,s.painted,s.visible]),[
    [true,true,true,true],[true,false,false,true],[false,true,true,true]
  ])
  assert.equal(log.pause[0].tick,log.pause[1].tick)
  record.afterResume=await freshPress()
  await event('up')
}
