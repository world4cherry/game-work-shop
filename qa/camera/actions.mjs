import assert from 'node:assert/strict'
import {profiles} from '../../workshop/experiments/lens-comparison/cases.mjs'

export const lenses=Object.keys(profiles)
export const choice=code=>'[data-lens="'+code+'"]'
export const angle=yaw=>'[data-yaw="'+yaw+'"]'
export const close=(a,b,tolerance=.001)=>assert(Math.abs(a-b)<=tolerance,a+' vs '+b)
export async function ready(page){
  await page.waitForFunction(()=>window.observe?.(-2).viewReady)
  return state(page)
}
export const elapsed=(page,tick)=>page.waitForFunction(t=>window.observe(-2).tick>=t,tick)
export async function screen(page,code){
  const s=await ready(page)
  assert.equal(s.framing.profile,profiles[code])
  return s
}
export const state=page=>page.evaluate(()=>{
  const z=window.observe(-2)
  const status=document.querySelector('#status').textContent
  const {projection,orbit,grab,framing,viewReady,readyAt,gesture,visible,screen,tick,resources,raw,guide}=z
  return {projection,orbit,grab,framing,viewReady,readyAt,gesture,visible,screen,tick,resources,
    raw:raw.id,revision:raw.revision,rendered:z.rendered,guide,status,paused:z.paused,last:z.input.at(-1),show:z.presentation.active,
    pos:Object.fromEntries(Object.entries(z.visuals).map(([k,v])=>[k,v.position]))}
})
export async function controls(page,touch,inputs){
  const cdp=await page.context().newCDPSession(page)
  const send=async(type,points)=>{
    inputs.push({type,points})
    await cdp.send('Input.dispatchTouchEvent',{type:'touch'+type,touchPoints:points.map(([x,y],i)=>({x,y,id:i+1}))})
  }
  const event=async(type,xy)=>{
    if(xy){
      const {width,height}=page.viewportSize()
      assert(xy[0]>0&&xy[0]<width&&xy[1]>0&&xy[1]<height,'offscreen '+xy)
    }
    if(touch)return send(({down:'Start',move:'Move',up:'End',cancel:'Cancel'})[type],xy?[xy]:[])
    inputs.push({type,xy})
    if(type==='down'){await page.mouse.move(...xy);await page.mouse.down()}
    if(type==='move')await page.mouse.move(...xy)
    if(type==='up')await page.mouse.up()
  }
  const button=selector=>touch?page.locator(selector).tap():page.locator(selector).click()
  const swipe=async(a,b,n,ms)=>{
    for(let i=1;i<=n;i++){
      await event('move',a.map((v,k)=>v+(b[k]-v)*i/n))
      if(ms)await page.waitForTimeout(ms/n)
    }
  }
  const reset=async(selector='#reset')=>{
    const before=await state(page)
    await button(selector)
    await page.waitForFunction(t=>window.observe?.(-2)?.readyAt>t&&document.querySelector('canvas[data-ready]'),before.readyAt)
    await page.waitForTimeout(180)
  }
  return {event,cdp,swipe,button,reset,send}
}
