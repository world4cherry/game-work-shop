import assert from 'node:assert/strict'
import {angle,choice,close,elapsed,ready,screen,state} from './actions.mjs'
import {profiles} from '../../workshop/experiments/lens-comparison/cases.mjs'

const item='cube-1'
const drift=(a,b)=>Math.hypot(...[0,2].map(k=>a.pos[item][k]-b.pos[item][k]))
export async function switches({page,record,control,shot}){
  const {width,height,touch}=record
  const {button,event,swipe,send,reset}=control
  record.snapshots=[]
  const scene=async(label,delay=70)=>{
    await page.waitForTimeout(delay)
    const s=await ready(page)
    record.snapshots.push({label,s})
    return s
  }
  await elapsed(page,70)
  const base=await scene('initial')
  assert.deepEqual([base.raw,base.revision],['interaction',3])
  const panelState=()=>page.evaluate(()=>{
    const root=document.querySelector('aside')
    return {blind:document.body.hasAttribute('data-blind'),text:root.querySelector('.choices').innerText,
      icons:new Set([...root.querySelectorAll('.symbol')].map(el=>el.innerHTML)).size,
      overflow:[root.scrollWidth-root.clientWidth,root.scrollHeight-root.clientHeight]}
  })
  const initial=await panelState()
  assert(initial.blind&&initial.icons===1)
  if(height>width){
    const gap=await page.evaluate(()=>document.querySelector('aside').getBoundingClientRect().top-
      document.querySelector('#physics-overlay+button').getBoundingClientRect().bottom)
    assert(gap>=0,'internal overlay switch covers comparison panel')
  }
  assert.doesNotMatch(initial.text,/正交|透视/)
  await button('#names')
  const named=await panelState()
  assert(!named.blind&&named.icons===3)
  assert.match(named.text,/正交[\s\S]+弱透视[\s\S]+自然透视/)
  assert(named.overflow.every(n=>n<=1),'panel overflow '+named.overflow)
  const reveal=await scene('names')
  assert.deepEqual([reveal.readyAt,reveal.orbit,reveal.framing.profile],[base.readyAt,base.orbit,base.framing.profile])
  await button('#names')
  assert.deepEqual(await panelState(),initial)
  await shot('blind')
  await button('#names')
  assert(base.projection.top>0&&base.projection.width<=width&&base.projection.height<height)
  const panel=await page.evaluate(()=>{
    const q=document.querySelector('aside')
    return [q.scrollWidth-q.clientWidth,q.scrollHeight-q.clientHeight]
  })
  record.panel=panel
  assert(panel.every(v=>v<=1),'panel overflow '+panel)
  const {top}=base.projection
  const a=[17,top+22],b=[116,top+22]
  await event('down',a)
  await swipe(a,b,5,95)
  await event('up')
  const after=await scene('swipe')
  close(after.orbit.yaw,-.32*(b[0]-a[0]),.33)
  if(touch){
    const p=[45,top+28],q=[135,top+28],r=[157,top+28]
    await send('Start',[p])
    await send('Start',[p,q])
    await send('Move',[p,r])
    await send('End',[])
    const pinch=await scene('pinch')
    assert(pinch.orbit.zoom>1.1)
    close(pinch.orbit.yaw,after.orbit.yaw,.5)
    await button('#closer')
    close((await scene('unzoom')).orbit.zoom,1)
  }
  else{
    await page.mouse.wheel(0,-220)
    assert((await scene('wheel',140)).orbit.zoom>1.05)
    await button('#closer')
    close((await scene('unzoom')).orbit.zoom,1)
  }
  await button('#closer')
  close((await scene('detail')).orbit.zoom,1.4)
  await button('#closer')
  await button(angle(-45))
  const original=await scene('before')
  for(const code of ['A','B','C']){
    if(touch)await button(choice(code))
    else await page.keyboard.press(code)
    const z=await scene('switch-'+code)
    assert.deepEqual(z.orbit,original.orbit)
    assert.equal(z.readyAt,base.readyAt)
    assert.equal(z.framing.profile,profiles[code])
    assert(z.framing.uniform)
    close(z.framing.scale,original.framing.scale,1e-6)
    for(const k in original.pos)
      original.pos[k].forEach((v,i)=>close(v,z.pos[k][i],.003))
  }
  await button('.equal .switch')
  assert(!(await scene('own')).framing.uniform)
  await button('.equal .switch')
  assert((await scene('same')).framing.uniform)
  await button('#pause')
  await page.waitForSelector('dialog[open]')
  await page.keyboard.press('A')
  const paused=await scene('paused')
  assert(paused.paused&&paused.framing.profile===profiles.C)
  await button('#action')
  await button(angle(0))
  const start=await scene('restored')
  const xy=start.screen[item]
  await event('down',xy)
  await event('move',[xy[0]+24,xy[1]])
  await page.keyboard.press('B')
  const push=await scene('push',120)
  assert.equal(push.gesture,'push')
  assert.equal(push.framing.profile,profiles.C)
  await event('up')
  const moved=await scene('moved')
  assert(drift(moved,start)>.005,'push did not move the object')
  assert(!moved.show&&!moved.grab)
  await button(choice('A'))
  assert.equal((await screen(page,'A')).readyAt,base.readyAt)
  await reset()
  const fresh=await scene('before-lift',350)
  assert.deepEqual(fresh.orbit,base.orbit)
  assert(drift(fresh,base)<.01,'reset retained movement')
  await event('down',fresh.screen[item])
  await page.waitForFunction(()=>window.observe(-2).gesture==='carry',null,{timeout:3000})
  await page.keyboard.press('B')
  const held=await scene('lifted',360)
  assert.equal(held.grab?.id,item)
  assert.equal(held.gesture,'carry')
  assert.equal(held.framing.profile,profiles.A)
  assert(held.pos[item][1]-fresh.pos[item][1]>1&&drift(held,fresh)<.01,'vertical lift')
  await shot('lift')
  await event(touch?'cancel':'up')
  const released=await scene('released')
  assert.equal(released.gesture,'idle')
  assert(!released.grab&&!released.show)
  await button(choice('B'))
  await screen(page,'B')
  await reset()
  const clean=await scene('clean',330)
  assert.equal(clean.status,base.status)
  assert.equal(clean.framing.profile,profiles.B)
  assert.deepEqual(clean.orbit,base.orbit)
  assert(!clean.grab&&!clean.show&&drift(clean,base)<.01)
  await event('down',clean.screen[item])
  assert.equal((await state(page)).last.hitId,item)
  await event('up')
}
