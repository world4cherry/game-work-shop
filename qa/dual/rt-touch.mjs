import assert from 'node:assert/strict'
const eq=assert.deepStrictEqual
export function offsetCheck(q,shift){
 const part=q.hitPart!=null,center=part?q.partCenter:q.center
 assert((part?q.partVisible:q.visible)&&center?.length===2&&center.every(Number.isFinite))
 eq(Math.fround(q.x),Math.fround(center[0]+shift),'exact horizontal offset')
 eq(Math.fround(q.y),Math.fround(center[1]),'exact vertical offset')
}
// A direct tap has no extrapolation lifetime. Prove it really used a
// stationary, visible draw before accepting the shared sampling limit.
function verifyDirect(f,level,draw,t){
 const id=t.target,s=t.sample,hit=f.input[0],sent=f.dispatch[0]
 const spec=level?.objects.find(o=>o.id===id)
 assert(spec?.behaviors?.some(b=>b.type==='click')&&!spec.behaviors.some(b=>b.type==='wander'),
   'stationary click target required')
 eq(s.lead,0)
 eq([draw.visible[id],draw.screen[id]],[true,s.center],'visible direct sample')
 eq([sent.target,sent.visible,sent.x,sent.y],[id,true,s.center[0]+t.offset,s.center[1]],'direct dispatch')
 assert(hit.tick>=s.tick&&hit.hitId===id&&hit.visible,'direct receipt')
 eq(hit.center.map(Math.fround),s.center.map(Math.fround),'center changed before receipt')
 // Re-evaluate the motion threshold on the recorded draw history. A target
 // settling under gravity is eligible once its projected center is stable.
 const past=f.draws.slice(Math.max(0,draw.seq-24),draw.seq-1)
 const prev=past.findLast(d=>d.tick<s.tick&&d.visible[id])
 if(prev){
   const [x,y]=prev.screen[id],gap=s.tick-prev.tick
   assert(Math.hypot((x-s.center[0])/gap,(y-s.center[1])/gap)<=.01,'moving direct sample')
   const earlier=past.findLast(d=>d.tick<=s.tick-5&&d.visible[id])
   if(earlier)eq(earlier.screen[id],s.center,'unstable direct target')
 }
}

// Recompute the end-to-end budget against original dispatch clocks.
function verifyTiming(f,trial,deadline,high,cadence){
 const t=f.timing[0],p=t.dispatchProbe,s=t.sample,b=t.transport
 assert(s.drawMs<=s.selectedMs&&s.selectedMs<=p.returnedMs,'sample order')
 const stepEnd=f.timeline[t.step].start+trial.steps[t.step].timeoutMs
 assert(b.limitMs<=Math.min(trial.timeoutMs,stepEnd,b.probes[0].before+1200)+1e-6,'shared sampling limit')
 const sendBefore=deadline===null?b.limitMs:Math.min(b.limitMs,deadline-high)
 eq(b.sendBefore,sendBefore)
 assert(p.driverGotMs>=b.probes.at(-1).after&&p.driverGotMs<=p.invokeMs&&p.invokeMs<sendBefore)
 assert(p.invokeMs<=p.enqueuedMs&&p.enqueuedMs<=p.ackMs)
 const hit=f.input[0]
 eq(t.receivedTick,hit.tick);eq(t.eventMs,hit.time);eq(t.receivedMs,hit.receivedAt)
 return {cadence,deadline,driverRemaining:sendBefore-p.invokeMs,drawAge:p.returnedMs-s.drawMs,frameAge:p.returnedMs-s.frameMs,skipped:b.skipped.length}
}

export function telemetry(f,control=false,trial=f.trial,level){
 const t=f.timing[0],b=t.transport,p=t.dispatchProbe,s=t.sample
 const step=trial.steps.findIndex(x=>x.type!=='wait'),first=trial.steps[step]
 assert(first?.type==='click'&&first.durationMs===0&&!first.part&&first.target,'timed tap required')
 eq([t.step,t.target,t.touch,t.offset],[step,first.target,true,4])
 if(control)eq([step,first.target],[1,'target-1'])
 eq(b.probes.length,3)
 const low=Math.max(...b.probes.map(x=>x.page-x.after))-.1,high=Math.min(...b.probes.map(x=>x.page-x.before))+.1
 assert(low<=high);eq(b.bounds,{low,high})
 for(let [i,x] of b.probes.entries()){assert(x.before<=x.after);if(i)assert(x.before>=b.probes[i-1].after)}
 const periods=s.intervals.slice().sort((a,b)=>a-b)
 const interval=periods.length>=4?periods[Math.floor(periods.length/2)]:1000/60
 const direct=s.reason==='direct'
 const draw=f.draws[s.seq-1]
 assert(draw&&draw.seq===s.seq,'draw identity')
 eq([draw.time,draw.tick],[s.drawMs,s.tick])
 assert(Number.isSafeInteger(s.renderSpikes)&&s.renderSpikes>=0)
 assert(b.limitMs<=b.probes[0].before+1200+1e-6)
 for(const skip of b.skipped)assert(skip.driverGotMs>=skip.expiresMs-high&&skip.driverGotMs<b.limitMs)
 if(direct){
   assert(!control&&p,'direct tap needs dispatch proof')
   verifyDirect(f,level,draw,t)
   eq([b.pageCutoffMs,b.expiresMs],[undefined,undefined],'unexpected direct deadline')
 }else{
   assert(['measured-pair','post-correction','steady'].includes(s.reason)&&s.lead===2,'moving sample required')
   const last=s.costs.at(-1),median=s.costs.slice(0,-1).sort((a,b)=>a-b)[3]
   assert(!(s.costs.length===8&&last>interval/5&&last>1.5*median))
   eq(b.pageCutoffMs,s.frameMs?s.frameMs+interval/2:undefined)
   eq(b.sendBefore,Math.min(b.limitMs,b.expiresMs-high))
 }
 let timing
 if(p){
   eq(p.route,'cdp');eq(p.driverGotMs,b.driverGotMs)
   if(!direct){
     assert(p.returnedMs-s.drawMs<6&&p.returnedMs-s.frameMs<=interval/2)
     eq(b.expiresMs,Math.min(s.drawMs+6,p.returnedMs+interval/2))
   }
   assert(p.invokeMs<b.sendBefore&&p.driverGotMs<=p.invokeMs)
   if(!control)timing=verifyTiming(f,trial,direct?null:b.expiresMs,high,interval)
 }else{
   assert(control,'dispatch proof missing')
   assert(b.driverGotMs>=b.limitMs||t.expiredAtMs>=b.sendBefore||
     control&&b.skipped.length&&b.skipped.at(-1).driverGotMs===b.driverGotMs&&b.driverGotMs>=b.sendBefore)
   eq([f.dispatch.length,f.input.length],[0,0])
 }
 return {interval,skipped:b.skipped.length,spikes:s.renderSpikes,margin:p?b.sendBefore-p.invokeMs:null,cutoff:b.pageCutoffMs,expires:b.expiresMs,timing}
}

// Check a complete solution against its declared presses, ten move samples
// per stroke and optional last move at release. A successful touch window
// may not lose receipts, invent an input or reuse someone else's pointer.
export function touchProof(raw,solution,offset,level){
  const {input,dispatch,timing}=raw
  assert(input.length&&[0,4].includes(offset))
  eq(input.length,dispatch.length,'touch receipt count')
  let i=0,pointer=null
  for(const [step,s] of solution.steps.entries()){
    const events=[]
    while(dispatch[i]?.step===step){
      const a=dispatch[i],q=input[i++]
      events.push(a.type)
      eq([q.pointerType,q.type,q.seq],['touch','pointer'+a.type,i],'touch order')
      assert(Math.abs(q.x-a.x)<1e-4&&Math.abs(q.y-a.y)<1e-4,'touch coordinates')
      if(a.type==='down'){
        eq(pointer,null)
        pointer=q.pointerId
        if(s.target){
          eq([q.hitId,q.hitPart??null],[s.target,s.part??null],'touch target')
          const t=timing.find(v=>v.step===step)
          const shift=i===1?offset:0
          eq([t.target,t.touch,t.offset,t.receivedTick,t.eventMs,t.receivedMs],
            [s.target,true,shift,q.tick,q.time,q.receivedAt],'touch timing')
          if(shift)offsetCheck(q,shift)
        }
      }else{
        assert(pointer!=null&&pointer===q.pointerId,'lost capture')
        if(a.type==='up')pointer=null
      }
    }
    const types={click:['down','up'],wait:[],down:['down'],move:Array(10).fill('move'),
      up:events.length===2?['move','up']:['up']}
    eq(events,types[s.type],'step '+step)
  }
  eq([i,pointer],[input.length,null],'unconsumed touch')
  assert(raw.presentation.history.at(-1)?.pageShown,'no success page')
  const first=solution.steps.find(s=>s.type!=='wait')
  if(offset&&first.type==='click'&&!first.part&&!first.durationMs)return telemetry(raw,false,solution,level)
  return null
}
