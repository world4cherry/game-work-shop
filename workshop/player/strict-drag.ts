import {MathUtils,Plane,Ray,Vector2,Vector3,Vector4,type Matrix4} from 'three'
import type {Control} from '../engine/types'

type Pixel=[number,number]
export type DragIssue='center'|'crossing'|'projection'|'rebase'
export type StrictFrame={
  contact:Vector3,pivot:Vector3,axis:Vector3,scale:number,q:number,latched?:boolean,
  projection:Matrix4,rect:{left:number,top:number,width:number,height:number}
}
type Sample={delta:number,issue?:DragIssue}
const deadRadius=4
const unreliable:Sample={delta:0,issue:'projection'}

// Work in the plane of the actual grabbed surface, not the parallel plane
// through the node origin. In an oblique view their projected centres differ.
function arcDrag(frame:StrictFrame){
  const {contact,pivot,axis,projection,rect}=frame
  const plane=new Plane().setFromNormalAndCoplanarPoint(axis,contact)
  const center=plane.projectPoint(pivot,new Vector3())
  // The hit must be visible. In a close-up of a long arm its pivot can
  // project outside the viewport, but must still be at a valid depth.
  const {left,top,width,height}=rect
  const ref=new Vector4(center.x,center.y,center.z,1).applyMatrix4(projection)
  if(!(width>0&&height>0&&ref.w>0&&Math.abs(ref.z)<=ref.w))return
  const cx=left+(1+ref.x/ref.w)*width/2,cy=top+(1-ref.y/ref.w)*height/2
  if(![cx,cy,ref.w,width,height].every(Number.isFinite))return
  const inverse=projection.clone().invert()
  let previous:{point:Pixel,radius:Vector3}|undefined
  return (point:Pixel,first:boolean):Sample=>{
    const prior=previous
    previous=undefined
    const [x,y]=point
    if(Math.hypot(x-cx,y-cy)<deadRadius)return {delta:0,issue:'center'}
    const u=2*(x-left)/width-1,v=1-2*(y-top)/height
    const origin=new Vector3(u,v,-1).applyMatrix4(inverse)
    const ray=new Ray(origin,new Vector3(u,v,0).applyMatrix4(inverse).sub(origin).normalize())
    if(Math.abs(ray.direction.dot(axis))<.04)return unreliable
    const radius=ray.intersectPlane(plane,new Vector3())?.sub(center)
    if(!radius||!(radius.lengthSq()>0))return unreliable
    previous={point,radius}
    if(!prior)return {delta:0,issue:first?undefined:'rebase'}
    // The two delivered samples may both be well outside the dead zone.
    // A segment through it still has no unambiguous winding direction.
    const [a,b]=prior.point,dx=x-a,dy=y-b
    const t=MathUtils.clamp(((cx-a)*dx+(cy-b)*dy)/(dx*dx+dy*dy||1),0,1)
    if(Math.hypot(a+t*dx-cx,b+t*dy-cy)<deadRadius)return {delta:0,issue:'crossing'}
    const sine=new Vector3().crossVectors(prior.radius,radius).dot(axis)
    return {delta:MathUtils.radToDeg(Math.atan2(sine,prior.radius.dot(radius)))}
  }
}

// Invert displacement along the positive projected tangent. A prismatic
// stroke is a projective line. A rocker follows the projected path of the
// actual contact. Keep a continuous q here even when the display is snapped.
function axisDrag(spec:Control,frame:StrictFrame){
  const {contact,pivot,axis,scale,projection,rect:{width,height}}=frame
  const linear=spec.type==='slide',offset=contact.clone().sub(pivot)
  // A second press starts at the catch. Releasing tension cannot lift it
  // above that stop. Keep the perspective solver on the same physical q.
  const caught=linear&&spec.latch&&frame.latched
  const min=caught&&spec.initial===spec.min?frame.q:spec.min
  const max=caught&&spec.initial===spec.max?frame.q:spec.max
  function at(q:number,curvature=false){
    const delta=q-frame.q
    const p=linear?contact.clone().addScaledVector(axis,scale*delta):
      offset.clone().applyAxisAngle(axis,MathUtils.degToRad(delta)).add(pivot)
    const d=linear?axis.clone().multiplyScalar(scale):
      axis.clone().cross(p.clone().sub(pivot)).multiplyScalar(Math.PI/180)
    // At zero screen velocity the projected centripetal vector gives the
    // one-sided direction without requiring a second point beyond the clip.
    if(curvature)d.crossVectors(axis,d)
    const c=new Vector4(p.x,p.y,p.z,1).applyMatrix4(projection)
    const v=new Vector4(d.x,d.y,d.z,0).applyMatrix4(projection)
    if(!(c.w>0)||Math.abs(c.z)>c.w)return
    const pixel=new Vector2(width*c.x,-height*c.y).multiplyScalar(.5/c.w)
    const velocity=new Vector2(width*v.x,-height*v.y).multiplyScalar(.5/c.w).addScaledVector(pixel,-v.w/c.w)
    return {pixel,velocity,depthRate:v.w/c.w}
  }
  const span=Math.min(spec.max-spec.min,linear?Infinity:90)
  let q=frame.q,previous:Pixel|undefined,incoming:Vector2|undefined
  // Follow only the local monotone branch, never a second crossing of
  // the same screen coordinate on the far side of the pivot.
  function angle(origin:Vector2,direction:Vector2,distance:number){
    const end=distance>0?max:min
    if(q===end)return q
    let lo=q,hi=MathUtils.clamp(end,q-90,q+90)
    for(let i=0;i<44;i++){
      const mid=(lo+hi)/2,candidate=at(mid)
      if(!candidate||candidate.velocity.dot(direction)<=0||
          candidate.pixel.sub(origin).dot(direction)/distance>=1)hi=mid
      else lo=mid
    }
    if(Math.abs(hi-end)<1e-10)hi=end
    // At a depth boundary only the inner bracket is usable on the next move.
    if(!at(hi))hi=lo
    return Math.abs(hi-q)<1e-10?q:hi
  }
  function tangent({pixel,velocity}:NonNullable<ReturnType<typeof at>>){
    const estimate=velocity.length()*span
    if(estimate>=1)return velocity.clone().normalize()
    if(linear)return
    let direction=velocity.normalize()
    // At a stationary projection the two sides overlap. Retrace the
    // incoming branch, or use the only available side at a physical stop.
    if(estimate<1e-9){
      if(incoming)direction=incoming
      else{
        const side=q===min?1:q===max?-1:0
        if(!side)return
        direction=at(q,true)!.velocity.multiplyScalar(side).normalize()
      }
    }
    // A low instantaneous speed can still leave a full pixel of travel.
    // Test both signs with the same clipped, monotone inverse as the drag.
    for(const sign of [1,-1]){
      const probe=at(angle(pixel,direction,sign))
      if(probe&&probe.pixel.sub(pixel).dot(direction)*sign>=1)return direction
    }
  }
  return (point:Pixel,first:boolean):Sample=>{
    const prior=previous
    previous=undefined
    const start=at(q)
    const direction=start&&tangent(start)
    if(!start||!direction)return unreliable
    previous=point
    if(!prior)return {delta:0,issue:first?undefined:'rebase'}
    const distance=direction.dot(new Vector2(point[0]-prior[0],point[1]-prior[1]))
    if(Math.abs(distance)<1e-9)return {delta:0}
    const end=distance>0?max:min
    let next=end
    if(linear){
      // In perspective the denominator varies along the rail. Discard
      // overshoot on every sample, including motion past a vanishing point.
      const divisor=start.velocity.length()-distance*start.depthRate
      if(divisor>0)next=MathUtils.clamp(q+distance/divisor,min,max)
    }else next=angle(start.pixel,direction,distance)
    const delta=next-q
    if(delta)incoming=direction
    q=next
    return {delta}
  }
}

export function beginStrictDrag(spec:Control,point:Pixel,frame?:StrictFrame){
  const gesture=spec.gesture
  const sample=frame&&(gesture==='arcDrag'?arcDrag(frame):gesture==='axisDrag'?axisDrag(spec,frame):undefined)
  let issue=(sample?.(point,true)??unreliable).issue
  const blocked=!!issue
  function move(point:Pixel){
    if(blocked||!sample)return 0
    const result=sample(point,false)
    issue=result.issue
    return result.delta/(spec.max-spec.min)
  }
  return {gesture,move,get degraded(){return !!issue},get issue(){return issue},fallback:false}
}
