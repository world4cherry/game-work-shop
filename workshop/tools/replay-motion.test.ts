import type {Page} from 'playwright'
import {afterEach,expect,it,vi} from 'vitest'
import {drive,recorder} from './replay-browser'
import type {Trial} from './replay-core'

// Advance the driver's monotonic clock by the actual wait and the full cost of
// each browser acknowledgement. No synthetic timestamps go to the browser.
const clock=vi.hoisted(()=>({ms:0}))
vi.mock('node:timers/promises',()=>({setTimeout:async(ms:number)=>{clock.ms+=ms}}))
afterEach(()=>vi.unstubAllGlobals())

async function stroke(hold:number,receipt:number,gesture='pending',duration=470,timeout=3000,endY=215){
  clock.ms=0
  vi.stubGlobal('performance',{now:()=>clock.ms})
  let active=false
  const cdp={async send(method:string,event:{type:string}){
    expect(method).toBe('Input.dispatchTouchEvent')
    expect(event).not.toHaveProperty('timestamp')
    expect(active).toBe(false)
    active=true
    await Promise.resolve()
    clock.ms+=receipt
    active=false
  }}
  const answers:unknown[]=[
    {xy:[100,200],visible:true,moving:false,sample:{tick:1,seq:1}},
    {hitId:'piece',time:0,receivedAt:receipt,gesture,x:100,y:200,visible:true},
    true
  ]
  const page={context:()=>({newCDPSession:async()=>cdp}),evaluate:async()=>answers.shift()} as unknown as Page
  const log=recorder(page)
  const trial:Trial={kind:'solution',id:'stroke',observeMs:0,timeoutMs:5000,
    expected:{raw:{},tolerance:0,settlements:1},steps:[
      {type:'down',target:'piece',durationMs:hold,timeoutMs:1500},
      {type:'move',x:120,y:endY,durationMs:duration,timeoutMs:timeout},
      {type:'up',x:120,y:endY,durationMs:0,timeoutMs:1000}
    ]}
  await drive(page,true,trial,0,log)
  const moves=log.input.slice(1,-1)
  expect(log.input.map(x=>x.type)).toEqual(['down',...Array(10).fill('move'),'up'])
  for(const [i,event] of log.input.entries()){
    expect(event.ackMs).toBe(event.ms+receipt)
    if(i>0)expect(event.ms).toBeGreaterThanOrEqual(log.input[i-1].ackMs!)
  }
  return moves
}

it('keeps a short linear push on schedule including browser receipts',async()=>{
  for(const receipt of [0,30,50,75]){
    const events=await stroke(40,receipt)
    expect(events.map(x=>x.x)).toEqual([102,104,106,108,110,112,114,116,118,120])
    expect(events[9].y).toBe(215)
    expect(events[3].ms+receipt).toBeLessThan(500)
    expect(events[3].ms).toBe(40+receipt+47+3*Math.max(receipt,47))
    // Do not repay delayed dispatches by speeding up the physical push.
    for(let i=4;i<10;i++)expect(events[i].ms-events[i-1].ackMs!).toBe(47)
  }
})

it('retains the zero-hold curve, ordinary drags and the long-press boundary',async()=>{
  const immediate=await stroke(0,50)
  expect(immediate[0].x).toBeCloseTo(103.8)
  expect(immediate[0].ms).toBe(97)
  for(const [hold,gesture] of [[40,'drag'],[500,'pending'],[870,'pending']] as const){
    const events=await stroke(hold,50,gesture)
    expect(events[0].x).toBe(102)
    expect(events[9].ms).toBe(hold+10*(50+47))
  }
  expect((await stroke(499,30))[9].ms).toBe(499+30+470+6*30)
})

it('keeps pacing at exactly eight touch pixels and preserves spacing beyond them',async()=>{
  const events=await stroke(40,50,'pending',470,3000,200)
  expect(events[3].x).toBe(108)
  expect(events[4].ms).toBe(events[3].ackMs)
  expect(events[5].ms).toBe(events[4].ackMs!+47)
})

it('counts receipt time toward the original move timeout',async()=>{
  await expect(stroke(40,90,'pending',470,250)).rejects.toThrow('E_TIMEOUT /steps/1')
})
