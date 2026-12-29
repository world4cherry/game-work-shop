import {MathUtils} from 'three'
import type {Control} from '../engine/types'
import {beginStrictDrag,type StrictFrame} from './strict-drag'

type Pixel=[number,number]
export type DragProjection={
  pivot:Pixel|null,axisDirection:Pixel|null,facing:number,shortSide:number,frame?:StrictFrame
}
const radius=4
function angle([x,y]:Pixel,pivot:Pixel|null){
  if(!pivot||Math.hypot(x-pivot[0],y-pivot[1])<radius)return
  return Math.atan2(pivot[1]-y,x-pivot[0])
}

// Freeze the projection and gesture choice on down. Consume the complete
// pointer delta even when the controller clamps it, so reversing at a stop
// never needs to repay motion beyond the stop.
export function beginPartDrag(spec:Control,point:Pixel,basis:DragProjection){
  if(spec.type==='press'||spec.type==='toggle')return
  if(spec.strict)return beginStrictDrag(spec,point,basis.frame)
  const {pivot,axisDirection,facing,shortSide}=basis
  const distance=(spec.travel??.5)*shortSide
  const span=spec.max-spec.min
  let last=point,previous=angle(point,pivot)
  const requested=spec.gesture??'horizontalDrag'
  const unavailable=requested==='axisDrag'?!axisDirection:
    requested==='arcDrag'&&(!pivot||previous===undefined||Math.abs(facing)<.04)
  const gesture=unavailable&&spec.fallback?spec.fallback:requested
  const blocked=!!unavailable&&gesture===requested
  let degraded=blocked
  function move(current:Pixel){
    const dx=current[0]-last[0],dy=current[1]-last[1]
    last=current
    if(blocked)return 0
    if(gesture==='arcDrag'){
      const next=angle(current,pivot),prior=previous
      previous=next
      // A path through the pivot has no defined winding. Rebase on exit.
      degraded=next===undefined
      if(prior===undefined||next===undefined)return 0
      const delta=next-prior
      return Math.sign(facing)*MathUtils.radToDeg(Math.atan2(Math.sin(delta),Math.cos(delta)))/span
    }
    return (gesture==='axisDrag'?dx*axisDirection![0]+dy*axisDirection![1]:dx)/distance
  }
  return {gesture,move,get degraded(){return degraded},issue:undefined,fallback:gesture!==requested}
}
