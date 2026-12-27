import type {Step} from './replay-core'
import {isDeepStrictEqual as same} from 'node:util'

export type PartPress={
  target:string,part:string,partId:string,pointerId:number,gestureId:number,
  origin:[number,number],width:number,height:number
}
export function partFields(s:Pick<Step,'part'|'anchor'|'deltaView'>){
  return s.part?{part:s.part,...(s.anchor?{anchor:s.anchor}:{}),...(s.deltaView?{deltaView:s.deltaView}:{})}:{}
}

const point=(p:any):p is [number,number]=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)
const location=(s:Step,path:string)=>path+'/part '+s.target+'/'+s.part
export function partAim(s:Step,d:any,held:PartPress|undefined,path:string){
  const ref=location(s,path)
  const item=d?.parts?.[s.target!]?.[s.part!],anchor=s.anchor??'center'
  if(!s.part||!s.target||typeof item?.partId!=='string'||!item.partId||!point(item.center))
    throw Error('E_INPUT '+ref+' missing part projection')
  if(!d.projection||![d.projection.width,d.projection.height].every(n=>Number.isFinite(n)&&n>0))
    throw Error('E_INPUT '+ref+' invalid viewport')
  if(s.type==='move'||s.type==='up'){
    if(!held||held.target!==s.target||held.part!==s.part||held.partId!==item.partId||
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
  const xy=item.anchors?.[anchor]??(anchor==='center'?item.center:undefined)
  if(anchor!=='center'||!point(xy)||!same(xy,item.center))
    throw Error('E_INPUT '+ref+' missing anchor '+anchor)
  if(item.visible!==true)throw Error('E_INPUT '+ref+' hidden or occluded')
  return {xy,partId:item.partId as string,center:item.center,visible:true,reason:'part-anchor',anchor}
}

export function verifyOwner(capture:any,held:PartPress,path:string){
  if(!capture||capture.objectId!==held.target||capture.part!==held.part||
    capture.partId!==held.partId||capture.pointerId!==held.pointerId||
    capture.gestureId!==undefined&&capture.gestureId!==held.gestureId)
    throw Error('E_CAPTURE '+path+' expected '+held.target+'/'+held.part+' ('+held.partId+')')
}

export function verifyPartReceipt(e:any,held:PartPress,path:string){
  if(e?.gesture!=='part'||e.pointerId!==held.pointerId||e.capturedId!==held.target||
    e.capturedPart!==held.part||e.capturedPartId!==held.partId||e.gestureId!==held.gestureId||
    e.termination!==(e.type==='pointerup'?'pointerup':null))
    throw Error('E_CAPTURE '+path+' expected '+held.target+'/'+held.part+' got '+e?.capturedId+'/'+e?.capturedPart)
}

export function partPress(s:Step,e:any,partId:string,viewport:{width:number,height:number},path:string):PartPress{
  if(!s.target||!s.part||!partId||!e||e.type!=='pointerdown'||e.hitId!==s.target||
    e.hitPart!==s.part||e.hitPartId!==partId||!e.partVisible||!point(e.partCenter))
    throw Error('E_HIT '+location(s,path)+' expected '+partId+' got '+e?.hitId+'/'+e?.hitPart+' ('+e?.hitPartId+')')
  const held:PartPress={target:s.target,part:s.part,partId,pointerId:e.pointerId,gestureId:e.gestureId,
    origin:[e.x,e.y],width:viewport.width,height:viewport.height}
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
  return {startedMs,selectedMs:performance.now(),tick:data.tick,projection:data.projection,
    current,previous:prev?.parts?.[target]?.[part],capture:data.capture,received:data.raw.received,
    lastDown:data.input.findLast((e:any)=>e.type==='pointerdown')?.seq,
    draw:d&&{seq:d.seq,tick:d.tick,time:d.time,projection:d.projection,parts:{[target]:{[part]:d.parts?.[target]?.[part]}}}}
}

export function checkPartView(s:Step,data:ReturnType<typeof readPartView>,path:string){
  const d=data.draw,item=d?.parts?.[s.target!]?.[s.part!],live=data.current
  if(!d||d.tick!==data.tick||!same(d.projection,data.projection)||item?.partId!==live?.partId||
     item?.visible!==live?.visible||!same(item?.center,live?.center)||!same(item?.anchors,live?.anchors)||
     !Number.isFinite(d.time)||data.selectedMs<d.time)
    throw Error('E_INPUT '+location(s,path)+' stale projection')
}
