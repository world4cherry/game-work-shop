import assert from 'node:assert/strict'
import {firstPartHit,inputPlan,receiptPoint} from './input-contract.mjs'
import {anchorPoint,panGesture,project,transition} from './input-geometry.mjs'
const eq=assert.deepStrictEqual
const pair=xy=>Array.isArray(xy)&&xy.length===2&&xy.every(Number.isFinite)
export function offsetCheck(q,shift,anchor){
 const [x,y]=receiptPoint({target:q.hitId,part:q.hitPart??undefined,anchor},q)
 assert([q.x,q.y,x+shift].every(Number.isFinite),'finite touch coordinates')
 eq(q.x,Math.fround(x+shift),'exact horizontal offset')
 eq(q.y,Math.fround(y),'exact vertical offset')
}

function sampleDraw(raw,sample,from,minimum){
 const d=raw.draws[sample?.seq-1],next=raw.draws[sample?.seq],e=raw.input[from]
 assert(d&&d.seq===sample.seq&&d.seq>=minimum&&d.tick===sample.tick&&d.time===sample.drawMs,'sampling draw')
 assert(Number.isFinite(sample.selectedMs)&&d.time<=sample.selectedMs&&(!next||sample.selectedMs<=next.time)&&
   sample.selectedMs<=e?.receivedAt,'stale sample')
 const prior=raw.input[from-1]
 if(prior&&sample.selectedMs<prior.receivedAt){
   assert(prior.type==='pointermove'&&prior.time<=sample.selectedMs&&d.received<from&&
     prior.receivedAt<=e.receivedAt&&prior.time<=e.time,'sample before prior receipt')
 }
 return d
}

function stroke(raw,steps,step,from){
 const start=raw.dispatch[from-1],last=raw.dispatch[from+9],prev=steps[step-1]
 const immediate=raw.input[from-1].gesture==='pending'&&prev.type==='down'&&prev.target&&prev.durationMs===0
 const origin=immediate?start.ms:raw.timeline[step].start
 assert(last.ms>=origin+steps[step].durationMs,'drag duration')
 for(let n=1;n<=10;n++){
   const sent=raw.dispatch[from+n-1],fraction=n/10,f=immediate?fraction*(2-fraction):fraction
   assert(sent.ms>=raw.dispatch[from+n-2].ms,'drag clock')
   for(const key of ['x','y']){
     const expected=start[key]+(last[key]-start[key])*f
     assert(Math.abs(sent[key]-expected)<1e-8,'drag sample '+n+' '+key)
   }
 }
}

function targetAfterView(raw,s,t,from,end){
 const sample=t.sample,d=raw.draws[sample.seq-1],id=s.target
 const [x,y]=d.screen[id],lead=sample.lead
 let goal=[x,y]
 if(lead!==0){
   const earlier=raw.draws.slice(0,d.seq-1).findLast(row=>row.tick<d.tick&&row.visible[id])
   assert(earlier&&lead>0&&lead<=1,'target lead')
   const [u,v]=earlier.screen[id],fraction=lead/(d.tick-earlier.tick)
   goal=[x+(x-u)*fraction,y+(y-v)*fraction]
 }
 const a=raw.dispatch[end-1]
 eq([a.target,a.visible,t.offset],[id,true,0],'target after view')
 assert(Math.abs(a.x-goal[0])<1e-8&&Math.abs(a.y-goal[1])<1e-8,'target endpoint after view')
 if(s.type==='click')eq([raw.dispatch[from].x,raw.dispatch[from].y],[a.x,a.y],'target click')
}

// Sample time and receipt time need not share a physics tick. Reconstruct
// both projections, without borrowing a centre for an obscured surface.
function partStep(raw,level,s,{kind,shift},t,from,end,down){
 const {target,part,anchor,deltaView}=s,sample=t.sample,d=raw.draws?.[sample?.seq-1]
 const item=d?.parts?.[target]?.[part],q=raw.input[from]
 assert(item&&item.partId&&sample.selectedMs>=d.time&&sample.selectedMs<=q.receivedAt,'part sample time')
 eq([t.target,t.part,t.anchor,t.deltaView,t.touch,t.offset],[target,part,anchor,deltaView,true,shift],'part timing')
 eq([sample.seq,sample.tick,sample.drawMs,sample.lead,sample.part,sample.partId,sample.center],
   [d.seq,d.tick,d.time,0,part,item.partId,item.center],'part sample')
 eq(sample.viewport,[d.projection.width,d.projection.height],'part viewport')
 let xy
 if(kind==='delta'){
   const short=Math.min(...sample.viewport),origin=[down.x,down.y]
   eq([sample.reason,sample.origin,sample.short],['part-delta',origin,short],'part drag origin')
   eq([down.ray.projection.width,down.ray.projection.height],sample.viewport,'drag viewport')
   xy=origin.map((v,i)=>v+deltaView[i]*short)
 }else{
   xy=anchorPoint(level,s,item,d.projection)
   eq([sample.anchor,sample.reason,sample.visible],[anchor??'center','part-anchor',true],'part aim')
   if(kind==='surface')eq([sample.partProfile,sample.surface],[item.partProfile,item.surfaces[anchor]],'surface projection')
 }
 eq(sample.xy,xy,'part point')
 for(let i=from;i<end;i++){
   const a=raw.dispatch[i],e=raw.input[i]
   eq([a.target,a.part,a.anchor,a.deltaView,a.visible],[target,part,anchor,deltaView,sample.visible],'part dispatch')
   eq(e.capturedPartId,item.partId,'captured part projection')
 }
 const last=raw.dispatch[end-1]
 eq([last.x,last.y],[xy[0]+shift,xy[1]],'part dispatch endpoint')
 if(q.type!=='pointerdown')return
 const a=raw.dispatch[from],b=t.transport
 eq([a.x,a.y],[xy[0]+shift,xy[1]],'part press')
 assert(b&&b.driverGotMs<=a.ms&&a.ms<b.sendBefore&&b.sendBefore<=b.limitMs,'expired part press')
 const live=raw.draws.findLast(v=>v.received<q.seq),hit=live?.parts?.[target]?.[part]
 assert(hit&&live.tick===q.tick&&live.seq>=d.seq&&q.gesture==='part'&&
   Number.isSafeInteger(q.gestureId)&&q.gestureId>0,'part receipt draw')
 eq([hit.partId,hit.nodePath,hit.controlId,hit.partProfile],
   [item.partId,item.nodePath,item.controlId,item.partProfile],'part identity')
 firstPartHit(s,hit,q)
 const origin=receiptPoint(s,q)
 eq(anchorPoint(level,s,hit,live.projection),origin,'part receipt point')
 if(kind==='surface'){
   eq([q.ray.projection,q.partSurfaces[anchor],q.partProfile,t.receivedProfile,t.receivedAnchor,t.receivedSeq],
     [live.projection,hit.surfaces[anchor],item.partProfile,item.partProfile,origin,q.seq],'surface receipt')
 }
}

function viewClick(raw,s,step,from,t,level){
 const down=raw.input[from],up=raw.input[from+1],view=s.view
 assert(s.type==='click'&&view&&!s.target&&!s.part&&!s.anchor,'view step')
 eq([t?.step,t?.touch,t?.offset,t?.view,t?.target],[step,true,0,view,undefined],'view timing')
 const {sample,paint}=t,d=raw.draws?.[sample?.seq-1],r=d?.viewButtons?.[view]
 assert(d&&r?.visible===true&&r.enabled===true,'visible view button')
 eq([sample.view,sample.topHit,sample.seq,sample.tick,sample.received,d.received,sample.orbit,sample.drawMs],
   [view,view,d.seq,d.tick,from,from,d.orbit,d.time],'view sample')
 assert(sample.selectedMs>=d.time&&sample.selectedMs<=down.receivedAt,'view sample time')
 const xy=[Math.fround(r.left+r.width/2),Math.fround(r.top+r.height/2)]
 const {left,top,width,height}=r
 assert(pair(xy)&&r.width>0&&r.height>0&&r.left>=0&&r.top>=0&&
   r.left+r.width<=d.projection.width&&r.top+r.height<=d.projection.height,'view bounds')
 eq([sample.xy,sample.rect,sample.viewport],[xy,{left,top,width,height},
   [d.projection.width,d.projection.height]],'view geometry')
 for(const [i,q] of [down,up].entries()){
   const sent=raw.dispatch[from+i],before=raw.draws[q.drawSeq-1]
   eq([sent.view,sent.target,sent.part,sent.anchor,sent.seq,sent.visible,sent.x,sent.y],
     [view,undefined,undefined,undefined,q.seq,true,...xy],'view dispatch')
   eq([q.view,q.gesture,q.isTrusted,q.hitId,q.capturedId,q.x,q.y],[view,'view',true,null,null,...xy],'view receipt')
   assert(q.hitPart==null&&q.captured==null&&q.controlId==null&&q.actionIndex==null&&q.ray==null&&
     q.capturedPart==null&&q.gestureId==null&&q.button===0,'view ownership')
   assert(before&&before.seq===q.drawSeq&&before.seq>=d.seq&&before.received<q.seq&&
     before.time<=q.receivedAt&&before.tick===q.tick&&raw.draws[q.drawSeq]?.received>=q.seq,'view receipt draw')
   eq([before.viewButtons?.[view],q.viewButton,q.viewBefore,before.orbit],[r,r,d.orbit,d.orbit],'view button')
 }
 const after=raw.draws[paint?.after-1]
 eq([down.orbit,down.viewAccepted],[d.orbit,undefined],'view before')
 eq([up.viewAccepted,paint?.down,paint?.up,paint?.before],[true,down.seq,up.seq,down.drawSeq],'view accepted')
 assert(after&&after.seq===paint.after&&after.seq>up.drawSeq&&after.received===up.seq&&up.orbit,'view paint')
 eq([paint.orbit,after.orbit],[up.orbit,up.orbit],'view orbit')
 transition(level.scene.orbit,raw.draws[0].orbit,raw.draws[up.drawSeq-1],view,up.orbit)
 return after.seq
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
  const plan=inputPlan(solution.steps,'touch',offset)
  assert(input.length)
  eq(input.length,dispatch.length,'touch receipt count')
  const first=solution.steps.find(s=>s.type==='down'||s.type==='click')
  let i=0,samples=0,pointer=null,previousPaint=0,latest=0,down,lastPress,panStart
  for(const [step,s] of solution.steps.entries()){
    const events=[],from=i,{kind,shift}=plan[step]
    const t=s.target||s.view?timing[samples++]:undefined
    if(s.target||s.view)eq(t?.step,step,'touch sample order')
    if(t&&(level||t.sample)){
      const d=sampleDraw(raw,t.sample,from,latest)
      latest=d.seq
      if(previousPaint)assert(d.received>=raw.draws[previousPaint-1].received,'stale sample after view')
      if(kind==='target'){
        eq([d.visible[s.target],d.screen[s.target]],[true,t.sample.center],'sampled object')
      }
    }
    while(dispatch[i]?.step===step){
      const a=dispatch[i],q=input[i++]
      events.push(a.type)
      eq([q.pointerType,q.type,q.seq],['touch','pointer'+a.type,i],'touch order')
      assert(Math.abs(q.x-a.x)<1e-4&&Math.abs(q.y-a.y)<1e-4,'touch coordinates')
      eq([q.x,q.y],[Math.fround(a.x),Math.fround(a.y)],'touch receipt coordinates')
      if(s.view===undefined)assert(q.gesture!=='view'&&q.view===undefined&&a.view===undefined,'unexpected view')
      if(a.type==='down'){
        eq(pointer,null)
        pointer=q.pointerId
        down=q
        if(kind==='view')lastPress=undefined
        else if(kind!=='repeat')lastPress=[a.x,a.y]
        if(s.target){
          eq([q.hitId,q.hitPart??null],[s.target,s.part??null],'touch target')
          eq([t?.target,t?.touch,t?.offset,t?.receivedTick,t?.eventMs,t?.receivedMs],
            [s.target,true,shift,q.tick,q.time,q.receivedAt],'touch timing')
          if(shift||kind==='surface')offsetCheck(q,shift,s.anchor)
        }else if(s.type==='down'&&previousPaint&&raw.draws[previousPaint-1].orbit.panMode){
          panStart=from
        }
      }else{
        assert(pointer!=null&&pointer===q.pointerId,'lost capture')
        if(a.type==='up')pointer=null
      }
      if(down?.gesture==='part'){
        eq([q.gesture,q.capturedId,q.capturedPart,q.capturedPartId,q.gestureId,q.termination],
          ['part',down.hitId,down.hitPart,down.hitPartId,down.gestureId,a.type==='up'?'pointerup':null],'part capture')
      }
    }
    const types={click:['down','up'],wait:[],down:['down'],move:Array(10).fill('move'),
      up:events.length===2?['move','up']:['up']}
    eq(events,types[s.type],'step '+step)
    if(s.type==='move')stroke(raw,solution.steps,step,from)
    if(kind==='view')latest=previousPaint=viewClick(raw,s,step,from,t,level)
    else if(kind==='target'&&previousPaint)targetAfterView(raw,s,t,from,i)
    else if(kind==='surface'||kind==='delta'||kind==='part'&&level){
      partStep(raw,level,s,plan[step],t,from,i,down)
    }else if(kind==='screen'||kind==='world'||kind==='repeat'){
      let goal=kind==='screen'?[s.x,s.y]:lastPress
      if(kind==='world'){
        const d=raw.draws[raw.timeline[step].draw-1]
        const time=raw.timeline[step].selectedMs
        assert(d?.seq>=latest&&d.time<=time&&(!raw.draws[d.seq]||time<=raw.draws[d.seq].time)&&
          time<=input[from].receivedAt,'world draw')
        latest=d.seq
        goal=project(s.world,d.projection)
      }
      const last=dispatch[i-1]
      assert(pair(goal)&&Math.abs(last.x-goal[0])<1e-8&&Math.abs(last.y-goal[1])<1e-8,'touch endpoint')
      if(s.type==='click')eq([dispatch[from].x,dispatch[from].y].map(Math.fround),goal.map(Math.fround),'click start')
    }
    if(s.type==='up'&&panStart!==undefined){
      panGesture(input.slice(panStart,i),input[panStart].orbit,level.scene.orbit.pan.limit)
      panStart=undefined
    }
  }
  eq([i,pointer,samples],[input.length,null,timing.length],'unconsumed touch')
  assert(raw.presentation.history.at(-1)?.pageShown,'no success page')
  if(offset&&first.type==='click'&&!first.part&&!first.durationMs)return telemetry(raw,false,solution,level)
  return null
}
