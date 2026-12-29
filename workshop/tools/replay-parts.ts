import type {Step} from './replay-core'
import {isDeepStrictEqual as same} from 'node:util'
import profiles from '../contracts/parts/profiles.json'

export type PartPress={
  target:string,part:string,partId:string,pointerId:number,gestureId:number,
  origin:[number,number],width:number,height:number,partProfile?:string
}
export function partFields(s:Pick<Step,'part'|'anchor'|'deltaView'>){
  return s.part?{part:s.part,...(s.anchor?{anchor:s.anchor}:{}),...(s.deltaView?{deltaView:s.deltaView}:{})}:{}
}

const point=(p:any):p is [number,number]=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)
const profileIndex=new Map(profiles.map(p=>[p.id,p]))
export function surfaceProfile(item:any){
  const profile=profileIndex.get(item?.partProfile)
  return profile&&profile.partId===item.partId?profile:undefined
}
export function namedAnchor(anchor?:string):anchor is 'rim'|'face'{
  return anchor==='rim'||anchor==='face'
}
// The original centre and each calibrated surface have independent visibility.
// Compare the live pixel map against the named sample, never against another point.
export function visibleAnchor(item:any,anchor='center'):[number,number]|undefined{
  if(anchor==='center')return item?.visible===true&&point(item.center)&&
    (item.anchors?.center===undefined||same(item.anchors.center,item.center))?item.center:undefined
  if(!namedAnchor(anchor)||!surfaceProfile(item)?.anchors[anchor])return
  const surface=item.surfaces?.[anchor],xy=item.anchors?.[anchor]
  if(surface?.visible===true&&surface.reason===null&&point(xy)&&same(surface.point,xy))return xy
}
export function receiptAnchor(e:any,anchor?:string){
  return visibleAnchor({partProfile:e?.partProfile,partId:e?.hitPartId,center:e?.partCenter,visible:e?.partVisible,
    anchors:e?.partAnchors,surfaces:e?.partSurfaces},anchor)
}
const location=(s:Step,path:string)=>path+'/part '+s.target+'/'+s.part
export function partAim(s:Step,d:any,held:PartPress|undefined,path:string){
  const ref=location(s,path)
  const item=d?.parts?.[s.target!]?.[s.part!],anchor=s.anchor??'center'
  if(!s.part||!s.target||typeof item?.partId!=='string'||!item.partId||!point(item.center))
    throw Error('E_INPUT '+ref+' missing part projection')
  if(!d.projection||![d.projection.width,d.projection.height].every(n=>Number.isFinite(n)&&n>0))
    throw Error('E_INPUT '+ref+' invalid viewport')
  if(s.type==='move'||s.type==='up'){
    if(!held||held.target!==s.target||held.part!==s.part||held.partId!==item.partId||held.partProfile!==item.partProfile||
       held.width!==d.projection.width||held.height!==d.projection.height)
      throw Error('E_CAPTURE '+ref+' requires the original part and viewport')
  }
  if(s.deltaView){
    if(!held||!['move','up'].includes(s.type)||s.anchor!==undefined||
      !point(s.deltaView)||s.deltaView.some(v=>Math.abs(v)>2))throw Error('E_INPUT '+ref+' invalid deltaView')
    // Each displacement starts at the actual down point. A captured pointer
    // may cross another surface, even when its own part is no longer visible.
    const short=Math.min(held.width,held.height)
    return {xy:held.origin.map((n,k)=>n+s.deltaView![k]*short),partId:item.partId as string,
      center:item.center,visible:item.visible,reason:'part-delta',origin:held.origin,short}
  }
  const xy=visibleAnchor(item,anchor)
  if(!xy){
    const surface=anchor==='center'?item:namedAnchor(anchor)&&item.surfaces?.[anchor]
    if(surface?.visible===false)throw Error('E_INPUT '+ref+' hidden or occluded '+anchor+' '+(surface.reason??''))
    throw Error('E_INPUT '+ref+' missing anchor '+anchor)
  }
  return {xy,partId:item.partId as string,center:item.center,visible:true,reason:'part-anchor',anchor,
    ...(namedAnchor(anchor)?{partProfile:item.partProfile as string}:{})}
}

export function verifyOwner(capture:any,held:PartPress,path:string){
  if(!capture||capture.objectId!==held.target||capture.part!==held.part||
    capture.partId!==held.partId||capture.pointerId!==held.pointerId||
    (held.partProfile!==undefined||capture.gestureId!==undefined)&&capture.gestureId!==held.gestureId)
    throw Error('E_CAPTURE '+path+' expected '+held.target+'/'+held.part+' ('+held.partId+')')
}

export function verifyPartReceipt(e:any,held:PartPress,path:string){
  if(e?.gesture!=='part'||e.pointerId!==held.pointerId||e.capturedId!==held.target||
    e.capturedPart!==held.part||e.capturedPartId!==held.partId||e.gestureId!==held.gestureId||
    e.termination!==(e.type==='pointerup'?'pointerup':null))
    throw Error('E_CAPTURE '+path+' expected '+held.target+'/'+held.part+' got '+e?.capturedId+'/'+e?.capturedPart)
}

export function partPress(s:Step,e:any,partId:string,viewport:{width:number,height:number},path:string,
                          offset=0,profile?:string):PartPress{
  const xy=receiptAnchor(e,s.anchor)
  if(!s.target||!s.part||!partId||!e||e.type!=='pointerdown'||e.hitId!==s.target||
    e.hitPart!==s.part||e.hitPartId!==partId||!xy||!point(e.partCenter))
    throw Error('E_HIT '+location(s,path)+' expected '+partId+' got '+e?.hitId+'/'+e?.hitPart+' ('+e?.hitPartId+')')
  if(e.termination==='degraded')throw Error('E_INPUT '+location(s,path)+' degraded '+e.dragIssue+
    ' 请调整视角，从可见且远离轴心的表面重新按下。')
  if(namedAnchor(s.anchor)){
    const head=e.ray?.hits?.[0],projection=e.ray?.projection
    if(head?.id!==s.target||head.part!==s.part||head.partId!==partId||!head.nodePath||head.nodePath!==e.nodePath||
      profile!==e.partProfile||!Number.isInteger(e.pointerId)||!Number.isSafeInteger(e.gestureId)||e.gestureId<1)
      throw Error('E_HIT '+location(s,path)+' unexpected first surface or profile for '+s.anchor)
    if(projection?.width!==viewport.width||projection.height!==viewport.height||projection.left!==0||projection.top!==0)
      throw Error('E_INPUT '+location(s,path)+' viewport changed')
    if(Math.fround(xy[0]+offset)!==Math.fround(e.x)||Math.fround(xy[1])!==Math.fround(e.y))
      throw Error((offset?'E_OFFSET ':'E_HIT ')+location(s,path)+' event-time anchor mismatch '+s.anchor)
  }
  const held:PartPress={target:s.target,part:s.part,partId,pointerId:e.pointerId,gestureId:e.gestureId,
    origin:[e.x,e.y],width:viewport.width,height:viewport.height,...(e.partProfile?{partProfile:e.partProfile}:{})}
  verifyPartReceipt(e,held,path)
  return held
}

// Read only the named role and the matrices that give it meaning. A live
// projection and the last *drawn* projection must agree before using either.
export function readPartView({target,part}:{target:string,part:string}){
  const startedMs=performance.now()
  const data=(window as any).observe(-1,-2)
  const d=data.draws.at(-1),prev=data.draws.at(-2)
  const current=data.parts?.[target]?.[part]
  const last=data.input.at(-1)
  const released=last?.type==='pointerup'&&last.termination==='pointerup'&&last.gesture==='part'&&
    Number.isSafeInteger(last.pressSequence)&&last.pressSequence>0
  const group=released&&typeof last.pressGroup==='string'&&last.pressGroup
  const locked=released&&last.capturedId===target&&last.capturedPart===part&&last.capturedPartId===current?.partId&&
    last.controlId===current?.controlId&&last.detached===false&&last.wasLatched===false&&last.latched===true&&
    last.returning===false&&last.cycle===last.pressSequence&&current.latched===true&&current.cycle===last.cycle
  return {startedMs,selectedMs:performance.now(),tick:data.tick,projection:data.projection,
    ...(data.rendered!==undefined?{rendered:data.rendered}:{}),
    ...(group?{groupUp:{seq:last.seq,tick:last.tick}}:{}),
    ...(locked?{latchUp:{seq:last.seq,tick:last.tick,cycle:last.cycle}}:{}),
    current,previous:prev?.parts?.[target]?.[part],capture:data.capture,received:data.raw.received,
    lastDown:data.input.findLast((e:any)=>e.type==='pointerdown')?.seq,
    draw:d&&{seq:d.seq,tick:d.tick,time:d.time,received:d.received,projection:d.projection,
      parts:{[target]:{[part]:d.parts?.[target]?.[part]}}}}
}

// A group release or the same lever snapping to its catch can invalidate
// a point until the next paint. Never wait for an occluded point to appear.
export function pendingGroupDraw(s:Step,data:ReturnType<typeof readPartView>){
  const {draw:d,current,groupUp,latchUp}=data
  const release=groupUp??latchUp
  const prior=d?.parts?.[s.target!]?.[s.part!]
  if(!release||data.capture||!d||!prior||!current||s.type!=='click'&&s.type!=='down')return false
  if(latchUp&&(current.cycle!==latchUp.cycle||current.returning!==false||current.latched!==true))return false
  const name=s.anchor??'center'
  const point=name==='center'?current:namedAnchor(name)?current.surfaces?.[name]:undefined
  return release.seq===data.received&&release.tick===data.tick&&d.tick===data.tick&&
    d.seq===data.rendered&&Number.isInteger(d.received)&&d.received>=0&&d.received<data.received&&
    same(d.projection,data.projection)&&prior.partId===current.partId&&prior.nodePath===current.nodePath&&
    prior.controlId===current.controlId&&prior.partProfile===current.partProfile&&!!visibleAnchor(prior,name)&&
    point?.visible===false&&point.reason==='stale'
}

export function checkPartView(s:Step,data:ReturnType<typeof readPartView>,path:string){
  const d=data.draw,item=d?.parts?.[s.target!]?.[s.part!],live=data.current
  if(!d||d.tick!==data.tick||data.rendered!==undefined&&d.seq!==data.rendered||
     !same(d.projection,data.projection)||item?.partId!==live?.partId||item?.nodePath!==live?.nodePath||
     item?.visible!==live?.visible||!same(item?.center,live?.center)||!same(item?.anchors,live?.anchors)||
     item?.partProfile!==live?.partProfile||!same(item?.surfaces,live?.surfaces)||!same(item?.matrix,live?.matrix)||
     !Number.isFinite(d.time)||!Number.isFinite(data.selectedMs)||data.selectedMs<d.time)
    throw Error('E_INPUT '+location(s,path)+' stale projection')
}
