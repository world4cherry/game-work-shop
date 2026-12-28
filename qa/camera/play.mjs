import assert from 'node:assert/strict'
import {join} from 'node:path'
import {readFileSync} from 'node:fs'
import {point,store} from './browser.mjs'
import {elapsed,screen,state} from './actions.mjs'
import {audit} from './play-proof.mjs'

async function win(page){
  const dialog=page.locator('dialog[open]')
  await dialog.waitFor({timeout:6000})
  const text=await dialog.textContent()
  assert.match(text,/挑战成功/)
  return text
}

export async function play({page,control,record,dir}){
  const {code,key}=record
  const {event,swipe}=control
  await elapsed(page,90)
  const initial=record.initial=await screen(page,code)
  assert.deepEqual([initial.raw,initial.revision],['gallery',1])
  assert(initial.visible.payload&&initial.framing.uniform)
  const start=record.start=initial.screen.payload
  await event('down',start)
  const down=record.down=await state(page)
  assert.equal(down.last.hitId,'payload')
  const [x,y,z]=down.last.ray.hits[0].point
  // Translate the actual surface contact on its horizontal drag plane.
  const end=record.end=point(down.projection,[x+2.35,y,z])
  await swipe(start,end,8,320)
  await elapsed(page,(await state(page)).tick+48)
  const held=record.held=await state(page)
  assert(!held.show&&held.grab?.id==='payload'&&held.pos.payload[0]>1.58)
  assert.equal(await page.locator('dialog[open]').count(),0)
  await event('up')
  record.message=await win(page)
  const witness=await page.evaluate(()=>{
    const {raw,input,frames,presentation}=window.observe()
    return {raw,input,presentation,frames:frames.map(({tick,events,inZone,objects})=>({
      tick,events,inZone,objects:objects.filter(o=>o.id==='payload').map(
        ({id,position,alive,enabled,resetting,dragging})=>({id,position,alive,enabled,resetting,dragging}))
    }))}
  })
  const file=key+'-receipts.json'
  store(dir,file,{touch:record.touch,inputs:record.inputs,start,end,...witness})
  record.proof=audit(JSON.parse(readFileSync(join(dir,file),'utf8')))
  return {start,end,inputs:record.inputs}
}

export async function replay({page,control,record},verified){
  assert(verified,'matching observed case failed')
  const {start,end}=verified
  const {event,swipe}=control
  await page.waitForTimeout(1750)
  await event('down',start)
  await swipe(start,end,8,320)
  await page.waitForTimeout(800)
  assert.equal(await page.locator('dialog[open]').count(),0)
  await event('up')
  assert.deepEqual(record.inputs,verified.inputs)
  record.message=await win(page)
}
