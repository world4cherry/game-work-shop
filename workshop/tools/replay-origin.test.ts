import {expect,it} from 'vitest'
import type {Page} from 'playwright'
import {drive,recorder} from './replay-browser'
import {readPartView} from './replay-parts'
import {checkInput} from './input-proof'
import type {Step,Trial} from './replay-core'

const view={width:1280,height:720,left:0,top:0}
const center=[676.731873649205,414.6491710086769]
const [x,y]=center.map(Math.fround)
const role={target:'device',part:'handle',durationMs:0,timeoutMs:1000}
const up:Step={...role,type:'up',deltaView:[0,0]}

// Exercise the real driver and proof reader against the same page protocol.
// Use a separate synthetic page clock for deterministic input durations.
async function replay(touch:boolean,move?:[number,number],end:Step=up,lose=false){
  const steps:Step[]=[{...role,type:'down'}]
  if(move)steps.push({...role,type:'move',deltaView:move})
  steps.push(end)
  const trial:Trial={id:'release',kind:'solution',steps,timeoutMs:3000,observeMs:0,
    expected:{raw:{},settlements:1,tolerance:0}}
  const item={partId:'lever',nodePath:'/lever',center,anchors:{center},visible:true}
  const draw={parts:{device:{handle:item}},seq:1,tick:0,time:10,screen:{device:center},projection:view,received:0}
  const mode=touch?'touch':'mouse'
  const hit={tick:0,type:'pointerdown',seq:1,time:14,receivedAt:15,gesture:'part',pointerId:2,pointerType:mode,
    hitId:'device',hitPart:'handle',hitPartId:'lever',center,partCenter:center,partVisible:true,
    capturedId:'device',capturedPart:'handle',capturedPartId:'lever',gestureId:1,x,y,termination:null}
  const capture={objectId:'device',part:'handle',partId:'lever',pointerId:2,gestureId:1}
  const page={
    viewportSize:()=>view,context:()=>({newCDPSession:async()=>({send:async()=>{}})}),
    mouse:{move:async()=>{},down:async()=>{},up:async()=>{}},
    evaluate:async(fn:unknown)=>{
      if(fn!==readPartView)return log.input.at(-1)?.type==='up'?true:hit
      const received=log.input.length,startedMs=11+received*30
      return {current:item,previous:item,draw,tick:0,rendered:1,projection:view,received,startedMs,
        selectedMs:startedMs+1,capture:received&&!lose?capture:null}
    }
  } as unknown as Page
  const log=recorder(page)
  await drive(page,touch,trial,0,log)
  const input=log.input.map((e,i)=>({...hit,seq:i+1,type:'pointer'+e.type,time:14+i*30,receivedAt:15+i*30,
    x:Math.fround(e.x),y:Math.fround(e.y),termination:e.type==='up'?'pointerup':null}))
  const trace={input,dispatch:log.input,draws:[draw],tick:1,projection:view,timeline:log.timeline,timing:log.timing,
    ready:true,paused:false,pauses:[],frames:[{tick:0,events:0},{tick:1,events:1}],
    presentation:{history:[{tick:1,pageShown:true}]}}
  return {trace,trial,check:()=>checkInput(trace,mode,0,trial,log.actionMs!,view)}
}

it.each([true,false])('sends only up for the same float origin and checks both receipt coordinates, touch=%s',async touch=>{
  const {trace,check}=await replay(touch)
  expect(trace.dispatch.map(e=>e.type)).toEqual(['down','up'])
  expect(trace.dispatch[0].x).not.toBe(x)
  expect(trace.dispatch[0].y).not.toBe(y)
  check()
  for(const key of ['x','y'] as const){
    const saved=trace.input[1][key]
    trace.input[1][key]=Math.fround(saved+.001)
    expect(check).toThrow('/steps/1/receipt')
    trace.input[1][key]=saved
  }
  await expect(replay(touch,undefined,up,true)).rejects.toThrow('E_CAPTURE /steps/1')
})

it.each([true,false])('moves back after real travel on either axis and rejects a missing return, touch=%s',async touch=>{
  for(const delta of [[.04,0],[0,.04]] as [number,number][]){
    const {trace,check}=await replay(touch,delta)
    expect(trace.dispatch.slice(-2)).toMatchObject([{step:2,type:'move',x,y},{step:2,type:'up',x,y}])
    check()
    trace.dispatch.splice(-2,1)
    trace.input.splice(-2,1)
    expect(check).toThrow('/steps/2/up point')
  }
})

it('retains the real drag requirement for tiny nonzero offsets even if receipts round back to the origin',async()=>{
  const {trace,check}=await replay(false,undefined,{...up,deltaView:[1e-10,0]})
  expect(trace.dispatch.map(e=>e.type)).toEqual(['down','move','up'])
  expect(trace.input[1].x).toBe(x)
  expect(check).toThrow('/input/drag')
})

it.each([true,false])('rejects an offset disguised as a coordinate-only release or another part, touch=%s',async touch=>{
  const {trace,trial,check}=await replay(touch)
  trial.steps[1]={...up}
  const step=trial.steps[1],sent=trace.dispatch[1],aim=trace.timing[1]
  for(const patch of [{target:'other'},{target:'device',part:'sibling'}]){
    for(const row of [step,sent,aim])Object.assign(row,patch)
    expect(check).toThrow('/steps/1/deltaView')
  }
  for(const row of [step,sent]){
    delete row.target
    delete row.part
  }
  Object.assign(step,{x,y})
  trace.timing.pop()
  expect(check).toThrow('/steps/1/deltaView')
})
