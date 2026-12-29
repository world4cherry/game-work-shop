import {isDeepStrictEqual as same} from 'node:util'
import type {Level} from '../engine/types'
import type {Step} from './replay-core'
import {viewCenter} from './replay-view'

function check(ok:unknown,path:string):asserts ok{
  if(!ok)throw Error('E_TRACE '+path)
}
const vec=(v:any)=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)
const stored=({center,base,panMode,yaw,pitch,zoom}:any)=>({center,base,panMode,yaw,pitch,zoom})
const sameYaw=(a:number,b:number)=>Math.abs(a-b-360*Math.round((a-b)/360))<1e-10
function pose(v:any){
  return v&&vec(v.center)&&vec(v.base)&&typeof v.panMode==='boolean'&&
    [v.yaw,v.pitch,v.zoom].every(Number.isFinite)&&v.zoom>0
}
function reading(v:any){
  return pose(v)&&vec(v.eye)&&v.canBack===(v.saved!==null)&&
    (v.saved===null?v.view===null:pose(v.saved)&&typeof v.view==='string')
}

// Changing zoom alters the projection, not the orbit radius. The eye
// must follow the reported target and angles even when only panning.
function matchesEye(before:any,after:any){
  const radius=Math.hypot(...before.eye.map((x:number,i:number)=>x-before.center[i]))
  const yaw=after.yaw*Math.PI/180,pitch=after.pitch*Math.PI/180
  const direction=[Math.cos(pitch)*Math.sin(yaw),Math.sin(pitch),Math.cos(pitch)*Math.cos(yaw)]
  return radius>0&&Math.hypot(...direction.map((u,i)=>after.eye[i]-after.center[i]-radius*u))<=1e-5
}

// The toolbar never owns a canvas capture. Locate the last actual draw
// preceding this specific receipt, independently of the driver's sample.
export function verifyViewReceipt(e:any,draws:any[],view:string,path:string){
  check(e?.view===view&&e.gesture==='view'&&e.isTrusted===true&&e.button===0&&
    e.hitId===null&&e.center===null&&e.visible===false&&e.capturedId===null&&e.captured===null&&
    e.hitPart==null&&e.capturedPart==null&&e.controlId==null&&e.gestureId==null&&
    e.pressSequence==null&&e.activated==null&&e.ray==null&&e.actionIndex==null,path+'/receipt')
  const d=draws[e.drawSeq-1],next=draws[e.drawSeq],r=e.viewButton
  check(d&&d.seq===e.drawSeq&&d.tick===e.tick&&d.time<=e.receivedAt&&d.received<e.seq&&
    (!next||next.received>=e.seq)&&same(e.viewBefore,d.orbit)&&reading(d.orbit),path+'/draw')
  check(r?.enabled===true&&r.visible===true&&same(r,d.viewButtons?.[view])&&
    Number.isFinite(r.width)&&Number.isFinite(r.height)&&e.x>=r.left&&e.x<r.left+r.width&&
    e.y>=r.top&&e.y<r.top+r.height,path+'/button')
  return d
}

// Compare the transition with its declared view and independently drawn
// focus point. Subsequent close-ups must preserve the first saved pose.
export function verifyViewPair(down:any,up:any,draws:any[],view:string,path:string,level?:Level){
  check(down?.type==='pointerdown'&&up?.type==='pointerup'&&down.seq+1===up.seq&&
    down.pointerType===up.pointerType&&down.pointerId===up.pointerId&&up.viewAccepted===true&&
    down.viewAccepted===undefined&&same(down.viewBefore,down.orbit)&&same(up.viewBefore,down.orbit),path+'/pair')
  verifyViewReceipt(down,draws,view,path+'/down')
  const d=verifyViewReceipt(up,draws,view,path+'/up')
  const before=down.orbit,after=up.orbit,cfg=level?.scene.orbit
  check(reading(after),path+'/orbit')
  check(matchesEye(before,after),path+'/eye')
  if(view==='pan'){
    check((!level||cfg?.pan)&&same(after,{...before,panMode:!before.panMode}),path+'/pan')
  }else if(view==='reset'){
    check((!level||cfg?.pan||cfg?.views?.length)&&same(after,draws[0].orbit),path+'/reset')
  }else if(view==='back'){
    check(before.saved&&after.saved===null&&sameYaw(before.saved.yaw,after.yaw)&&
      same({...stored(after),yaw:before.saved.yaw},before.saved),path+'/back')
  }else{
    check(after.view===view&&after.panMode===false&&same(after.base,after.center)&&
      same(after.saved,before.saved??stored(before)),path+'/saved')
    if(!level)return
    const v=cfg?.views?.find(v=>v.id===view)
    check(v&&v.label===up.viewButton.label&&v.zoom===after.zoom&&
      sameYaw(after.yaw,v.yaw??before.yaw)&&after.pitch===(v.pitch??before.pitch),path+'/preset')
    const focus=v.focus
    const point=focus?focus.part?d.parts?.[focus.object]?.[focus.part]?.world:
      d.focusOrigins?.[focus.object]:v.center
    check(vec(point)&&same(point,after.center),path+'/focus')
  }
}

export function verifyViewObservations(input:any[],draws:any[],level:Level){
  for(const [i,e] of input.entries()){
    if(e.gesture!=='view'&&e.view===undefined)continue
    const path='/input/'+i+'/view'
    check(typeof e.view==='string'&&e.gesture==='view'&&
      (e.type==='pointerdown'||e.type==='pointerup'&&typeof e.viewAccepted==='boolean'),path)
    // Interrupted clicks are evidence of a failure, never a successful step.
    if(e.viewAccepted)verifyViewPair(input[i-1],e,draws,e.view,path,level)
  }
}

export function verifyPanGesture(down:any,moves:any[],up:any,path:string){
  const origin=down.orbit,events=[...moves,up]
  check(down.isTrusted===true&&down.gesture==='camera'&&down.hitId===null&&down.capturedId===null&&
    reading(origin)&&origin.panMode&&events.every(e=>e.isTrusted===true&&e.gesture==='camera'&&
      e.capturedId===null&&reading(e.orbit)&&e.orbit.panMode&&matchesEye(origin,e.orbit)&&
      e.orbit.yaw===origin.yaw&&e.orbit.pitch===origin.pitch&&e.orbit.zoom===origin.zoom&&
      same(e.orbit.base,origin.base)&&same(e.orbit.saved,origin.saved)&&e.orbit.view===origin.view)&&
    (!moves.length||events.some(e=>!same(e.orbit.center,origin.center))),path+'/pan')
}

export function verifyViewStep(state:any,step:Step,index:number,mode:string,offset:number,got:number,
  timing:any,part:any[],previousDraw:number){
  const {input,draws}=state,view=step.view!,path='/steps/'+index+'/view'
  const sample=timing?.sample,paint=timing?.paint,d=draws[sample?.seq-1]
  check(timing?.step===index&&timing.view===view&&timing.touch===(mode==='touch')&&
    timing.offset===offset&&timing.target===undefined&&sample?.view===view&&sample.topHit===view&&
    sample.received===got&&d&&d.received===got&&sample.seq===d.seq&&d.seq>=previousDraw&&d.tick===sample.tick&&
    same(d.orbit,sample.orbit)&&same(sample.viewport,[d.projection.width,d.projection.height])&&
    d.time===sample.drawMs&&sample.selectedMs>=d.time&&Number.isFinite(sample.selectedMs)&&
    (!draws[d.seq]||sample.selectedMs<=draws[d.seq].time)&&
    (!got||input[got-1].receivedAt<=sample.selectedMs),path+'/sample')
  if(timing.released){
    const old=draws[timing.released.draw-1],prior=input[got-1]
    check(old&&old.seq<d.seq&&old.received<got&&prior?.type==='pointerup'&&
      prior.gesture!=='view'&&prior.seq===timing.released.seq,path+'/released')
  }
  const r=d.viewButtons?.[view]
  check(r?.visible&&r.enabled&&r.left>=0&&r.top>=0&&r.left+r.width<=d.projection.width&&
    r.top+r.height<=d.projection.height&&same(sample.xy,viewCenter(r))&&
    same(sample.rect,{left:r.left,top:r.top,width:r.width,height:r.height}),path+'/button')
  const down=input[got],up=input[got+1]
  verifyViewPair(down,up,draws,view,path)
  check(down.drawSeq>=d.seq&&down.receivedAt>=sample.selectedMs&&same(down.orbit,sample.orbit)&&
    down.pointerType===mode&&same(down.viewButton,r)&&same(up.viewButton,r),path+'/hit')
  check(part.length===2&&part[0].type==='down'&&part[1].type==='up'&&part.every((sent,i)=>{
    const e=input[got+i]
    return sent.view===view&&sent.seq===got+i+1&&e.seq===sent.seq&&sent.visible===true&&
      sent.target===undefined&&sent.part===undefined&&sent.anchor===undefined&&sent.deltaView===undefined&&
      same([sent.x,sent.y],sample.xy)&&e.x===sent.x&&e.y===sent.y
  }),path+'/dispatch')
  const after=draws[paint?.after-1]
  check(paint?.down===down.seq&&paint.up===up.seq&&paint.before===down.drawSeq&&
    after&&after.seq===paint.after&&paint.after>up.drawSeq&&after.received===up.seq&&
    same(after.orbit,up.orbit)&&same(paint.orbit,up.orbit),path+'/paint')
  return paint.after as number
}
