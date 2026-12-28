// Recheck saved browser receipts without importing the player's picking or win logic.
import assert from 'node:assert/strict'

const near=(event,xy)=>Math.hypot(event.x-xy[0],event.y-xy[1])<.001
function movement({touch,inputs,input,raw,start,end}){
  assert.equal(raw.received,input.length,'receipt count')
  assert.deepEqual([raw.id,raw.revision],['gallery',1])
  const sent=inputs.map(s=>touch?s.points[0]:s.xy)
  assert.equal(sent.length,10)
  assert.deepEqual(sent[0],start)
  assert.deepEqual(sent.at(-2),end)
  assert(Math.hypot(start[0]-end[0],start[1]-end[1])>10)
  assert.deepEqual(inputs.map(s=>s.type),[touch?'Start':'down',...Array(8).fill(touch?'Move':'move'),touch?'End':'up'])
  const press=input[0],up=input.at(-1)
  assert(input.length>=3,'missing movement')
  for(const [i,e] of input.entries()){
    assert.equal(e.seq,i+1)
    assert.equal(e.pointerType,touch?'touch':'mouse')
    assert.equal(e.pointerId,press.pointerId,'pointer changed')
    assert.equal(e.gesture,'drag')
    assert(Number.isSafeInteger(e.tick)&&e.tick>=(input[i-1]?.tick??0),'out of order')
    if(i)assert.equal(e.capturedId,'payload','lost capture')
  }
  assert(press.type==='pointerdown'&&press.hitId==='payload'&&near(press,start),'press')
  let next=1
  for(const e of input.slice(1,-1)){
    assert.equal(e.type,'pointermove')
    // Coalescing may discard intermediate events, but cannot insert points or omit the end.
    while(next<=8&&!near(e,sent[next]))next++
    assert(next<=8,'off path')
    next++
  }
  assert.equal(next,9,'endpoint')
  assert(up.type==='pointerup'&&near(up,end),'release')
  return {lastMove:input.at(-2).tick,release:up.tick,received:input.length-2}
}

function outside(f,held){
  const [o]=f.objects
  assert.equal(f.objects.length,1)
  assert.equal(o.id,'payload')
  assert(o.alive&&o.enabled&&!o.resetting&&o.dragging===held,'invalid state')
  assert.equal(f.inZone,0)
  // Locked axis-aligned box, half width .48. The pad extends to ±1.10.
  assert(Number.isFinite(o.position[0])&&Math.abs(o.position[0])-.48>1.1,'still on pad')
}
export function prove(record){
  const motion=movement(record)
  const {frames,presentation}=record
  const first=frames.findIndex(f=>f.events>0)
  assert(first>=30)
  const win=frames[first].tick
  assert.equal(motion.release+30,win,'hold must begin on release')
  assert(motion.release-motion.lastMove>=30,'released too soon')
  for(const [i,f] of frames.entries()){
    if(i)assert.equal(f.tick,frames[i-1].tick+1,'missing tick')
    assert.equal(f.events,Number(i>=first),'settlement count')
  }
  const held=frames.filter(f=>f.tick>motion.release-30&&f.tick<=motion.release)
  assert.equal(held.length,30,'incomplete held window')
  for(const f of held)outside(f,true)
  const released=frames.slice(first-29,first+1)
  for(const f of released)outside(f,false)
  assert.equal(presentation.history.filter(h=>h.pageShown).length,1)
  assert(presentation.history.at(-1).pageShown)
  assert(presentation.history.every(h=>h.tick===win),'simulation continued through the success page')
  assert.equal(presentation.history.at(-1).tick,win)
  assert.equal(frames.at(-1).tick,win)
  return {...motion,win}
}

// Each negative changes a copy. A shortened receipt list is renumbered so that
// the missing move, not an incidental sequence error, must be detected.
export function audit(record){
  const result=prove(record)
  const rejects={
    noMovement:r=>{
      r.input=[r.input[0],r.input.at(-1)]
      r.input[1].seq=r.raw.received=2
    },
    endpoint:r=>{r.input.at(-2).x+=50},
    capture:r=>{r.input[1].capturedId=null},
    pointer:r=>{r.input.at(-1).pointerId++},
    cancel:r=>{r.input.at(-1).type='pointercancel'},
    overlaps:r=>{r.frames.at(-2).objects[0].position[0]=1.5},
    short:r=>{r.frames.splice(-15,1)}
  }
  for(const [key,mutate] of Object.entries(rejects)){
    const copy=structuredClone(record)
    mutate(copy)
    assert.throws(()=>prove(copy),assert.AssertionError,'accepted '+key)
  }
  assert.deepEqual(prove(record),result)
  return {...result,rejected:Object.keys(rejects)}
}
