// Explicit witnesses. No simulation imports or results from a previous play.
import assert from 'node:assert/strict'
import test from 'node:test'
import {oracle} from './rt-oracle.mjs'
import {supported} from './support-witness.mjs'
import {offsetCheck,touchProof} from './rt-touch.mjs'

function body(id,x=0,y=0){
  const position=[x,y,0],orientation=[0,0,0,1]
  const collider={shape:'box',position,orientation,present:true,enabled:true,size:[1,1,1]}
  return {id,position,orientation,velocity:[0,0,0],angularVelocity:[0,0,0],rotation:[0,0,0],
    present:true,enabled:true,dragging:false,alive:true,locked:false,on:false,resetting:false,
    mass:1,worldCom:position,zones:[],zoneParts:[],colliders:[collider]}
}
function level(winCondition){
  return {id:'plate',revision:8,objects:[{id:'sample',physics:{type:'fixed'},tags:['set']}],
    zones:[],winCondition,onWin:[{type:'showSuccess'}]}
}
function trial(n,win=false){
  return {frames:Array.from({length:n+1},(_,i)=>({tick:i,events:Number(win&&i===n),
    sensors:[],inputs:[],objects:[body('sample')],signals:{progress:1},controls:{sample:{key:{active:false}}}}))}
}
const run=(l,t,count)=>oracle(l,t,count,{logic:true})
const still={type:'still',tag:'set'}
const hold=child=>({type:'hold',seconds:.5,child})
const at={type:'at',target:'sample',position:[0,0,0],tolerance:.02}

test('timers check every sibling on fixed steps and ignore the reported detail',()=>{
  const l=level({type:'all',children:[{type:'compare',target:'sample',property:'on',op:'==',value:false},
    hold({type:'all',children:[at,still]})]})
  const t=trial(30,true)
  for(const f of t.frames){f.detail={ok:false};f.elapsed=900}
  assert.equal(run(l,t,1).actual,30)
  assert.throws(()=>run(l,trial(29,true),1),/early settlement/)
  assert.throws(()=>run(l,trial(32,true),1),/late settlement/)
  assert.equal(run(l,trial(29),0).tick,null)
})

for(const [name,change] of [
  ['inter-step carry',f=>f.inputs=[{type:'grab',id:'sample'},{type:'release',id:'sample'}]],
  ['pending push',f=>f.inputs=[{type:'push',id:'sample'}]],
  ['reset',f=>f.objects[0].resetting=true],
  ['angular speed',f=>f.objects[0].angularVelocity[0]=.101],
  ['held',f=>f.objects[0].dragging=true],
  ['displaced',f=>f.objects[0].position[2]=.021]
])test('hold interrupted by '+name,()=>{
  const l=level(hold({type:'all',children:[at,still]}))
  const t=trial(30,true)
  change(t.frames[15])
  assert.throws(()=>run(l,t,1),/early settlement/)
  const restored=trial(name==='inter-step carry'||name==='pending push'?44:45,true)
  change(restored.frames[15])
  assert.equal(run(l,restored,1).tick,restored.frames.length-1)
})

test('compound sensor contacts count a body once and cannot silently disappear',()=>{
  const l=level({type:'countInZone',tag:'set',zone:'pad',op:'==',value:1}),t=trial(1,true)
  l.zones=[{id:'pad',center:[0,0,0],size:[2,3,2],shape:'box'}]
  for(const f of t.frames){
    f.sensors=[{...l.zones[0],orientation:[0,0,0,1],enabled:true,sensor:true}]
    const o=f.objects[0]
    o.colliders.push(structuredClone(o.colliders[0]))
    o.zones=['pad'];o.zoneParts=[[true,true]]
  }
  assert.equal(run(l,t,1).tick,1)
  t.frames[1].objects[0].zones=[]
  assert.throws(()=>run(l,t,1),/zone membership/)
  t.frames[1].objects[0].zoneParts=[[false,false]]
  assert.throws(()=>run(l,t,1),/sensor geometry/)
})

test('part capture gates a numeric signal and a released but wrong value fails',()=>{
  const l=level({type:'state',source:'progress',op:'between',value:[.8,1]})
  l.objects[0].controls=[{id:'key'}]
  const t=trial(2,true)
  t.frames[1].controls.sample.key.active=true
  assert.equal(run(l,t,1).tick,2)
  t.frames[2].signals.progress=.79
  assert.throws(()=>run(l,t,1),/early settlement/)
})

test('a switch needs the registered action, its own transition, and paired receipts',()=>{
  const l=level({type:'compare',target:'sample',property:'on',op:'==',value:true})
  l.objects[0].behaviors=[{type:'click',action:'toggle'}]
  const t=trial(1,true)
  const pointer={tick:0,hitId:'sample',capturedId:'sample',pointerId:7,visible:true}
  t.input=[{...pointer,seq:1,type:'pointerdown'},{...pointer,seq:2,type:'pointerup'}]
  t.frames[1].inputs=[{type:'toggle',id:'sample',before:{sample:false},after:{sample:true}}]
  t.frames[1].objects[0].on=true
  t.presentation={history:[{tick:1,pageShown:true}]}
  assert.equal(oracle(l,t,1).tick,1)
  t.input[1].pointerId=8
  assert.throws(()=>oracle(l,t,1),/unpaired hit/)
  t.frames[1].inputs[0].before.sample=true
  assert.throws(()=>run(l,t,1),/switch before/)
})

// Both clicks land between ticks 29 and 30. Their final state is identical
// to the previous snapshot, but the intermediate state is observable.
function doubleTap(condition,initial,ticks){
  const l=level(condition),t=trial(ticks,true)
  l.objects[0].behaviors=[{type:'click',action:'toggle',initial}]
  const pointer={tick:29,hitId:'sample',capturedId:'sample',pointerId:7,visible:true}
  t.input=['pointerdown','pointerup','pointerdown','pointerup'].map((type,i)=>({...pointer,type,seq:i+1}))
  for(const f of t.frames)f.objects[0].on=initial
  t.frames[30].inputs=[initial,!initial].map(value=>({
    type:'toggle',id:'sample',before:{sample:value},after:{sample:!value}
  }))
  t.presentation={history:[{tick:ticks,pageShown:true}]}
  return {l,t}
}

for(const initial of [true,false])test('an off-and-back input interrupts the on='+initial+' hold before the next tick',()=>{
  const condition=hold({type:'compare',target:'sample',property:'on',op:'==',value:initial})
  for(const logic of [false,true]){
    const early=doubleTap(condition,initial,30),correct=doubleTap(condition,initial,59)
    assert.throws(()=>oracle(early.l,early.t,1,{logic}),/early settlement/)
    assert.equal(oracle(correct.l,correct.t,1,{logic}).tick,59)
  }
})

test('an unrelated switch neither charges nor clears the surviving sibling timer',()=>{
  const condition={type:'any',children:[
    hold({type:'compare',target:'sample',property:'on',op:'==',value:true}),hold(still)
  ]}
  const {l,t}=doubleTap(condition,true,30)
  assert.equal(oracle(l,t,1).tick,30)
  assert.equal(run(l,t,1).tick,30)
})

test('an intermediate click affects derived boolean state even when the recorded end state is unchanged',()=>{
  const condition=hold({type:'state',source:'ready',op:'==',value:true})
  for(const ticks of [30,59]){
    const {l,t}=doubleTap(condition,false,ticks)
    l.signals=[{id:'ready',kind:'not',sources:['enabled']},
      {id:'enabled',kind:'input',object:'sample',property:'on'}]
    for(const f of t.frames)f.signals={enabled:false,ready:true}
    if(ticks===30)assert.throws(()=>run(l,t,1),/early settlement/)
    else assert.equal(oracle(l,t,1).tick,59)
  }
})

test('projected support requires real contacts, adequate area, correct normals and load',()=>{
  const floor=body('base'),a=body('lower',0,1),b=body('upper',0,2)
  const pair=(from,to)=>({from,to,fromPart:0,toPart:0,gap:0,normal:[0,1,0]})
  const links=[pair('base','lower'),pair('lower','upper')]
  const ok=()=>supported(floor,[b,a],links,true)
  assert(ok())
  assert.equal(supported(floor,[b,a],links.slice(1),true),false)
  links[1].normal=[1,0,0]
  assert(!ok())
  links[1]=pair('lower','upper')
  b.position[0]=.75
  assert(!ok())
  b.worldCom=[.45,2,0]
  assert(ok())
  b.position[0]=.751
  assert(!ok())
  b.position[0]=0
  const half=Math.PI/8
  b.colliders[0].orientation=[0,Math.sin(half),0,Math.cos(half)]
  assert(ok())
})

test('touch offset belongs to the first part or object only',()=>{
  const steps=['a','b'].map(target=>({target,type:'click',part:'key',durationMs:0}))
  const raw={input:[],timing:[],dispatch:[],presentation:{history:[{pageShown:true}]}}
  for(const [step,s] of steps.entries()){
    const offset=step===0?4:0
    raw.timing.push({step,target:s.target,touch:true,offset,receivedTick:step,eventMs:20*step,receivedMs:20*step+1})
    for(const type of ['down','up']){
      raw.dispatch.push({type,step,x:100+offset,y:110})
      raw.input.push({type:'pointer'+type,pointerType:'touch',pointerId:step+1,seq:raw.input.length+1,
        x:100+offset,y:110,partVisible:true,partCenter:[100,110],hitPart:'key',hitId:s.target,
        tick:step,time:20*step,receivedAt:20*step+1})
    }
  }
  touchProof(raw,{steps},4)
  assert.throws(()=>offsetCheck({...raw.input[0],partVisible:false},4))
  raw.timing[1].offset=4
  assert.throws(()=>touchProof(raw,{steps},4),/touch timing/)
  raw.timing[1].offset=0
  raw.input.pop()
  assert.throws(()=>touchProof(raw,{steps},4),/receipt count/)
})

// Independently constructed CDP receipts. Driver time is relative to the
// trial and the page clock is ahead by about 100 ms.
function stationaryTap(){
  const level={objects:[{id:'pad',physics:{type:'fixed'},behaviors:[{type:'click',action:'toggle'}]}]}
  const solution={timeoutMs:3000,steps:[{type:'click',durationMs:0,target:'pad',timeoutMs:2000}]}
  const probes=[1,3,5].map(before=>({before,page:before+101,after:before+2}))
  const draw=(seq,tick,time)=>({seq,tick,time,screen:{pad:[100,110]},visible:{pad:true}})
  const raw={
    presentation:{history:[{pageShown:true}]},timeline:[{start:0}],
    draws:[draw(1,1,100),draw(2,5,105),draw(3,6,110)],
    dispatch:['down','up'].map(type=>({type,step:0,x:104,y:110,target:'pad',visible:true})),
    input:['pointerdown','pointerup'].map((type,i)=>({
      seq:i+1,type,pointerId:2,pointerType:'touch',hitId:'pad',x:104,y:110,
      center:[100,110],visible:true,tick:8+i,time:134+i,receivedAt:135+i
    })),
    timing:[{step:0,target:'pad',touch:true,offset:4,eventMs:134,receivedMs:135,receivedTick:8,
      transport:{probes,bounds:{low:98.9,high:101.1},skipped:[],limitMs:1200,driverGotMs:21,sendBefore:1200},
      sample:{tick:6,seq:3,drawMs:110,frameMs:109,selectedMs:112,lead:0,reason:'direct',
        costs:[1],intervals:[],renderSpikes:0,center:[100,110]},
      dispatchProbe:{route:'cdp',returnedMs:120,driverGotMs:21,invokeMs:22,enqueuedMs:23,ackMs:42}}]
  }
  return {level,solution,raw}
}

test('a stationary offset tap uses its sampling limit without a motion deadline',()=>{
  const {raw,solution,level}=stationaryTap()
  const result=touchProof(raw,solution,4,level)
  assert.equal(result.timing.deadline,null)
  assert.equal(result.timing.driverRemaining,1178)
  assert.equal(result.timing.drawAge,10)
})

test('a direct tap still needs the registered click, stable visible draw, clocks and receipt',()=>{
  for(const mutate of [
    ({level})=>{level.objects[0].behaviors=[]},
    ({level})=>{level.objects[0].behaviors.push({type:'wander'})},
    ({raw})=>{raw.draws[0].screen.pad[0]--},
    ({raw})=>{raw.draws[1].screen.pad[1]++},
    ({raw})=>{raw.draws[2].visible.pad=false},
    ({raw})=>{raw.timing[0].sample.center[0]++},
    ({raw})=>{raw.timing[0].sample.lead=2},
    ({raw})=>{raw.timing[0].transport.expiresMs=121},
    ({raw})=>{raw.timing[0].transport.bounds.low--},
    ({raw})=>{raw.timing[0].transport.sendBefore++},
    ({raw})=>{raw.timing[0].dispatchProbe.invokeMs=1200},
    ({raw})=>{raw.timing[0].dispatchProbe.ackMs=15},
    ({raw})=>{raw.timing[0].sample.selectedMs=121},
    ({raw})=>{raw.input[0].tick++},
    ({raw})=>{raw.input[0].center[0]++},
    ({solution})=>{solution.steps[0].timeoutMs=1000}
  ]){
    const attempt=stationaryTap()
    mutate(attempt)
    const {raw,solution,level}=attempt
    assert.throws(()=>touchProof(raw,solution,4,level),{code:'ERR_ASSERTION'})
  }
})

test('moving offset taps require both projection cutoffs and cannot claim a direct hit',()=>{
  const {raw,solution,level}=stationaryTap()
  const t=raw.timing[0]
  level.objects[0].behaviors.push({type:'wander'})
  assert.throws(()=>touchProof(raw,solution,4,level),/stationary click/)
  raw.draws[1].screen.pad[0]=99
  raw.draws[2].screen.pad[0]=99.5
  Object.assign(t.sample,{reason:'steady',lead:2,selectedMs:111,center:[99.5,110]})
  Object.assign(t.dispatchProbe,{returnedMs:111.5,driverGotMs:12,invokeMs:13,enqueuedMs:13.2})
  Object.assign(t.transport,{driverGotMs:12,expiresMs:116,pageCutoffMs:109+1000/120,sendBefore:116-101.1})
  assert.equal(touchProof(raw,solution,4,level).timing.deadline,116)
  for(const field of ['expiresMs','pageCutoffMs']){
    const forged=structuredClone(raw)
    delete forged.timing[0].transport[field]
    assert.throws(()=>touchProof(forged,solution,4,level),{code:'ERR_ASSERTION'})
  }
})
