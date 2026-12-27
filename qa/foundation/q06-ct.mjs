// Controlled-time users of the same canvas, pointer delivery and QA scheduler
// as replay. No injected events or assignments to player or audio internals.
import assert from 'node:assert/strict'
import {execute,viewport} from '../../workshop/qa/ct-drive.mjs'
import {checkCommands} from '../../workshop/qa/ct-check.mjs'
import {checkPress} from '../../workshop/tools/trace-audit.ts'
import {checkLogic,checkVisual,readings,faults} from './q06-oracle.mjs'
import {scenario,sha} from './q06-scene.mjs'

export const ctPlan=['mouse','touch'].flatMap(mode=>['A','B','C'].flatMap(variant=>
  [[true,false],[true,true],[false,false]].map(([solve,sound])=>({
    ...viewport(mode),mode,variant,solve,sound,controlled:true,offset:0,test:scenario(solve),
    id:['ct',mode,variant,solve?'win':'early',sound?'sound':'mute'].join('-')}))))
function commands(t,{variant}){
  checkCommands(t)
  let units=0,index=0
  for(const s of t.commands)if(s.op==='advance'){
    const size=s.units-units
    const chunk=variant==='A'?1:variant==='B'?[1,7,13][index%3]:1000
    assert(size>0&&size<=50*chunk)
    units=s.units;index++
  }
  assert(index>0)
  if(variant==='C'){
    assert.equal(t.waits.length,1+t.input.length/2)
    assert(t.waits.every((r,i)=>r.ms===(i?75:600)&&r.elapsed>=r.ms))
  }else assert.equal(t.waits.length,0)
  return index
}
export async function controlled(page,job,trace,shot){
  const {mode,sound,solve}=job
  Object.assign(trace,{commands:[],dispatch:[],draws:[],frames:[],input:[],waits:[]})
  if(sound){
    await page.locator('#sound').click()
    await page.waitForFunction(()=>window.observe(-2).signalAudio.enabled)
  }
  assert.equal(await page.locator('#sound').getAttribute('aria-pressed'),String(sound))
  await execute(page,job,trace)
  const chunks=commands(trace,job)
  checkPress(trace,mode,0,job.test.steps)
  const proof=checkLogic(trace,job)
  const base=trace.draws[0],seen=new Set()
  let mid,verified=0,largestSourceCount=0
  for(const d of trace.draws){
    const audio=d.signalAudio
    assert(audio.sources>=0&&audio.sources<=1)
    largestSourceCount=Math.max(largestSourceCount,audio.sources)
    if(!sound)assert.equal(audio.totalSources,0)
    if(d.tick>=268){assert.equal(audio.sources,0);continue}
    if(!d.received||d.capture)continue
    // A CT input barrier paints the new input before the next physics tick.
    // Compare settled paints with the corresponding independently checked step.
    const last=trace.input[d.received-1]
    if(last.tick>=d.tick)continue
    checkVisual(d,trace.frames[d.tick].signals,base,sound)
    seen.add(d.signals.level)
    if(d.signals.level===.5)mid=d
    verified++
  }
  assert.deepEqual([...seen],[0,.5,1])
  assert.equal(largestSourceCount,Number(sound))
  assert.equal(trace.last.finished,solve)
  if(solve){
    assert(trace.presentation.history.at(-1)?.pageShown)
    assert.equal(trace.draws.at(-1).parts.left.bottom.visualQ,0)
  }else{
    const s=trace.draws.at(-1)
    assert(!s.capture&&!s.signals.confirmed)
    checkVisual(s,readings(true,2,60),base,sound)
  }
  const mutations=job.id==='ct-mouse-A-win-mute'?faults(trace,job,mid,base):[]
  await shot('end')
  // Pointer IDs, wall clock, oscillator tails and rasterization are deliberately
  // absent. All logic tick numbers, controls, windows and outputs are retained.
  const logic=trace.frames.map(({tick,signals,windows,writes,events,controls,controlEvents})=>
    ({tick,signals,windows,writes,events,controls,controlEvents}))
  return {proof,mutations,chunks,logicalHash:sha(JSON.stringify(logic)),draws:trace.draws.length,
    inputs:trace.input.length,verified,largestSourceCount}
}
