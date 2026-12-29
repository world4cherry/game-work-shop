// CT-specific event, dispatch and barrier evidence.
import assert from 'node:assert/strict'
import {transition} from './input-geometry.mjs'
import {firstPartHit} from './input-contract.mjs'
const eq=assert.deepStrictEqual

export function partHit(step,item,e,point,shift){
  firstPartHit(step,item,e)
  if(step.anchor==='rim'||step.anchor==='face'){
    eq([e.partAnchors,e.partSurfaces],[item.anchors,item.surfaces],'PART_HIT')
    eq([e.x,e.y],[Math.fround(point[0]+shift),Math.fround(point[1])],shift?'OFFSET':'PART_HIT')
  }
}

// A toolbar click is not a ray cast. Prove the sample is from the current
// draw, the button received both events, and the ensuing paint shows the
// declared pose. Focus is resolved at release, not at the earlier down.
export function viewClick(t,index,view,viewport,cfg){
  const a=t.dispatch[index],b=t.dispatch[index+1],down=t.input[index],up=t.input[index+1]
  const d=t.draws[a.draw-1],r=d.viewButtons?.[view],sample=a.button
  assert(r?.visible===true&&r.enabled===true&&sample&&d.received===index,'VIEW_SAMPLE')
  const {left,top,width,height}=r
  assert([left,top,width,height].every(Number.isFinite)&&left>=0&&top>=0&&width>0&&height>0&&
    left+width<=viewport[0]&&top+height<=viewport[1],'VIEW_SAMPLE')
  const xy=[Math.fround(left+width/2),Math.fround(top+height/2)]
  eq([d.projection.width,d.projection.height],viewport,'VIEW_SAMPLE')
  eq([a.sampleDraw,b?.sampleDraw,sample.seq,sample.tick,sample.received,sample.drawMs,sample.viewport,
    sample.view,sample.topHit,sample.rect,sample.xy,sample.orbit],
    [d.seq,d.seq,d.seq,d.tick,index,d.time,viewport,view,view,{left,top,width,height},xy,d.orbit],'VIEW_SAMPLE')
  assert(Number.isFinite(sample.selectedMs)&&sample.selectedMs>=d.time&&sample.selectedMs<=down.receivedAt,'VIEW_SAMPLE')
  for(const [s,e] of [[a,down],[b,up]]){
    const prior=t.draws[s.draw-1],next=t.draws[s.draw]
    eq([s.view,s.target,e.drawSeq,e.view,e.gesture,e.isTrusted,e.button,e.hitId,e.capturedId,e.captured,
      e.visible,e.center,e.viewButton,prior.viewButtons?.[view],e.viewBefore,prior.orbit,e.x,e.y],
      [view,undefined,s.draw,view,'view',true,0,null,null,null,false,null,r,r,d.orbit,d.orbit,...xy],'VIEW_RECEIPT')
    assert(e.ray==null&&e.hitPart==null&&e.capturedPart==null&&e.controlId==null&&e.actionIndex==null&&
      e.gestureId==null&&e.pressSequence==null&&e.activated==null&&prior.time<=e.receivedAt&&
      prior.tick===e.tick&&prior.received===e.seq-1,'VIEW_RECEIPT')
    eq([next?.received,next?.orbit],[e.seq,e.orbit],'VIEW_PAINT')
  }
  eq([down.viewAccepted,up.viewAccepted,down.orbit],[undefined,true,d.orbit],'VIEW_RECEIPT')
  transition(cfg,t.draws[0].orbit,t.draws[b.draw-1],view,up.orbit)
  return xy
}
