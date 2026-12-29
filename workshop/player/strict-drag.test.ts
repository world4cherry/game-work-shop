import {expect,it} from 'vitest'
import {Matrix4,OrthographicCamera,PerspectiveCamera,Vector3} from 'three'
import type {Control} from '../engine/types'
import {beginPartDrag} from './part-drag'
import type {StrictFrame} from './strict-drag'

type Pixel=[number,number]
const rect={left:21,top:12,width:640,height:480}
const pivot=new Vector3(.08,-.11,.03)
const axis=new Vector3(0,0,1)
const rotate:Control={id:'adjust',part:'cap',type:'rotate',min:-180,max:180,initial:0,strict:true,gesture:'arcDrag'}

function projection(perspective:boolean,eye=new Vector3(1.6,-1.3,2)){
  const camera=perspective?new PerspectiveCamera(28,4/3,.1,30):new OrthographicCamera(-1,1,.75,-.75,.1,30)
  camera.position.copy(eye)
  camera.lookAt(pivot)
  camera.updateMatrixWorld()
  function pixel(world:Vector3):Pixel{
    const p=world.clone().project(camera)
    return [rect.left+(p.x+1)*320,rect.top+(1-p.y)*240]
  }
  const projection=new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
  function begin(spec:Control,contact:Vector3,options:Partial<StrictFrame>={}){
    const frame={rect,projection,pivot,axis,contact,scale:1,q:spec.initial,...options}
    // Legacy screen angle, direction and fallback data deliberately cannot
    // explain the movement. The strict branch must use the frozen frame.
    return beginPartDrag(spec,pixel(contact),{pivot:null,facing:0,shortSide:480,axisDirection:null,frame})!
  }
  return {pixel,begin}
}

const center=pivot.clone().addScaledVector(axis,.18)
function ring(degrees:number){
  const theta=degrees*Math.PI/180
  return center.clone().add(new Vector3(.31*Math.cos(theta),.31*Math.sin(theta),0))
}

it.each([true,false])('recovers signed angles in the contact plane under oblique projection, perspective=%s',perspective=>{
  for(const sign of [1,-1]){
    const {begin,pixel}=projection(perspective,new Vector3(1.5,-1.1,sign*1.6))
    const drag=begin(rotate,ring(179))
    expect(drag.degraded).toBe(false)
    expect(drag.fallback).toBe(false)
    for(const [to,expected] of [[-179,2],[179,-2],[112,-67],[158,46]]){
      expect(drag.move(pixel(ring(to)))*360).toBeCloseTo(expected,8)
    }
  }
})

it.each([false,true])('allows an off-screen pivot for a visible arm but preserves depth clipping, perspective=%s',perspective=>{
  const {begin,pixel}=projection(perspective,pivot.clone().add(new Vector3(0,0,3)))
  const pin=center.clone().add(new Vector3(1.5,0,0))
  const start=center.clone()
  const next=start.clone().sub(pin).applyAxisAngle(axis,Math.PI/12).add(pin)
  expect(pixel(pin)[0]).toBeGreaterThan(rect.left+rect.width)
  expect(pixel(next)[1]).toBeLessThan(rect.top+rect.height)
  const drag=begin(rotate,start,{pivot:pin})
  expect(drag.degraded).toBe(false)
  expect(drag.move(pixel(next))*360).toBeCloseTo(15,8)
  for(const z of [4,-31]){
    const clipped=begin(rotate,new Vector3(0,0,z),{pivot:pin})
    expect(clipped.issue).toBe('projection')
    expect(clipped.move(pixel(next))).toBe(0)
  }
})

it('accepts short horizontal tangents, rejects sampled and unsampled crossings and rebases exactly once',()=>{
  const {begin,pixel}=projection(false,pivot.clone().add(new Vector3(0,0,3)))
  const top=pixel(ring(90)),bottom=pixel(ring(-90)),middle=pixel(center)
  const drag=begin(rotate,ring(90))
  expect(drag.move([top[0]+2,top[1]])*360).toBeCloseTo(-Math.atan2(2,99.2)*180/Math.PI,8)
  expect(drag.move(bottom)).toBe(0)
  expect(drag.issue).toBe('crossing')
  expect(drag.move(pixel(ring(-70)))*360).toBeCloseTo(20,8)
  expect(drag.move(middle)).toBe(0)
  expect(drag.issue).toBe('center')
  expect(drag.move(top)).toBe(0)
  expect(drag.issue).toBe('rebase')
  expect(drag.move(pixel(ring(81)))*360).toBeCloseTo(-9,8)
  expect(drag.degraded).toBe(false)
  const horizontal=begin(rotate,ring(180))
  expect(horizontal.move(pixel(ring(0)))).toBe(0)
  expect(horizontal.issue).toBe('crossing')
})

it('refuses a centre start or grazing view for the whole press, even with a fallback',()=>{
  const flat=projection(false,pivot.clone().add(new Vector3(0,0,3)))
  const side=projection(false,pivot.clone().add(new Vector3(3,0,.01)))
  for(const drag of [flat.begin(rotate,center),side.begin({...rotate,fallback:'horizontalDrag'},ring(90))]){
    expect(drag.degraded).toBe(true)
    expect(drag.fallback).toBe(false)
    expect(drag.move([15,22])).toBe(0)
  }
})

it.each([true,false])('inverts scaled axial travel, ignores sideways drift and drops excess at each stop, perspective=%s',perspective=>{
  const {begin,pixel}=projection(perspective)
  const slide:Control={...rotate,type:'slide',gesture:'axisDrag',min:-.03,max:.07}
  const rail=new Vector3(.12,.7,-.8).normalize()
  const position=(q:number)=>ring(50).addScaledVector(rail,q*3.5)
  const drag=begin(slide,position(0),{scale:3.5,axis:rail})
  const [x,y]=pixel(position(0)),[u,v]=pixel(position(.023))
  expect(drag.move([x+v-y,y-u+x])).toBe(0)
  expect(drag.move([u,v])).toBeCloseTo(.23,10)
  const end=pixel(position(.13))
  expect(drag.move(end)).toBeCloseTo(.47,10)
  const [a,b]=pixel(position(.07)),[c,d]=pixel(position(.069))
  expect(drag.move([end[0]+c-a,end[1]+d-b])).toBeCloseTo(-.01,10)
})

it.each([true,false])('uses rocker travel at the three original stops, perspective=%s',perspective=>{
  const {begin,pixel}=projection(perspective,new Vector3(.23,2,1))
  const spec:Control={...rotate,gesture:'axisDrag',min:-24.5827,max:25.9492,initial:-24.5827}
  const contact=(q:number)=>pivot.clone().add(new Vector3(.01,.12,0).applyAxisAngle(new Vector3(1,0,0),q*Math.PI/180))
  const drag=begin(spec,contact(spec.initial),{axis:new Vector3(1,0,0)})
  let previous=spec.initial
  for(const q of [0,spec.max,0,spec.min]){
    expect(drag.move(pixel(contact(q)))*(spec.max-spec.min)).toBeCloseTo(q-previous,8)
    previous=q
  }
})

it('rejects axial motion that is indistinguishable from depth',()=>{
  const {begin}=projection(false,pivot.clone().add(new Vector3(0,0,3)))
  const drag=begin({...rotate,type:'slide',gesture:'axisDrag',min:-.05,max:.05},center)
  expect(drag.issue).toBe('projection')
  expect(drag.move([200,250])).toBe(0)
})

// A circle seen edge-on projects to a straight segment. The radial screen
// coordinate is proportional to r cos(a)/(3+r sin(a)) in perspective, so its
// maximum is at sin(a)=-r/3. Vary the projected axis and the approach side.
const approaches=[false,true].flatMap(perspective=>[-1,1].map(side=>({perspective,side})))
function rocker(perspective:boolean,side:number,r=.2,margin=0){
  const {begin,pixel}=projection(perspective,pivot.clone().add(new Vector3(0,0,3)))
  const a=(side===1?0:perspective?37:90)*Math.PI/180
  const radial=new Vector3(Math.cos(a),Math.sin(a),0)
  const pin=new Vector3(-radial.y,radial.x,0)
  const turn=perspective?-Math.asin(r/3):0
  const contact=(q:number)=>radial.clone().multiplyScalar(r)
    .applyAxisAngle(pin,turn+(q+side*margin)*Math.PI/180).add(pivot)
  const at=(q:number)=>pixel(contact(q))
  function grip(initial:number,both=false){
    const min=both||side===-1?-60:0,max=both||side===1?60:0
    const spec:Control={...rotate,gesture:'axisDrag',min,max,initial}
    const drag=begin(spec,contact(initial),{axis:pin})
    return {drag,move:(point:Pixel)=>drag.move(point)*(max-min)}
  }
  const shifted=([x,y]:Pixel,along:number,across=0):Pixel=>
    [x+radial.x*along+radial.y*across,y-radial.y*along+radial.x*across]
  return {at,grip,shifted}
}

it.each(approaches)('reverses from a low-speed angular stop, perspective=$perspective side=$side',({perspective,side})=>{
  const {at,grip,shifted}=rocker(perspective,side,.2,.15)
  const {drag,move}=grip(side*22)
  expect(move(shifted(at(0),5))).toBeCloseTo(-side*22,5)
  expect(move(shifted(at(0),5,8))).toBe(0)
  expect(move(shifted(at(side*13),5,8))).toBeCloseTo(side*13,5)
  expect(drag.degraded).toBe(false)
  expect(drag.fallback).toBe(false)
})

it.each(approaches)('starts at a stationary one-sided stop, perspective=$perspective side=$side',({perspective,side})=>{
  const {at,grip,shifted}=rocker(perspective,side)
  const {drag,move}=grip(0)
  expect(drag.degraded).toBe(false)
  expect(move(shifted(at(0),0,6))).toBe(0)
  expect(move(at(side*22))).toBeCloseTo(side*22,5)
})

it.each(approaches)('retraces the incoming branch at a fold, perspective=$perspective side=$side',({perspective,side})=>{
  const {at,grip,shifted}=rocker(perspective,side)
  const {drag,move}=grip(side*22,true)
  expect(move(shifted(at(0),5))).toBeCloseTo(-side*22,5)
  expect(move(shifted(at(0),10))).toBeCloseTo(0,5)
  expect(move(shifted(at(side*13),10))).toBeCloseTo(side*13,5)
  expect(drag.degraded).toBe(false)
  // On a fresh press there is no evidence for choosing either branch.
  expect(grip(0,true).drag.issue).toBe('projection')
})

it.each([false,true])('keeps genuinely invisible and subpixel axes blocked, perspective=%s',perspective=>{
  const {begin}=projection(perspective,pivot.clone().add(new Vector3(0,0,3)))
  const rail=begin({...rotate,type:'slide',gesture:'axisDrag',min:-.05,max:.05},pivot)
  const tiny=rocker(perspective,1,.004,.15)
  expect(Math.abs(tiny.at(0)[0]-tiny.at(60)[0])).toBeLessThan(1)
  for(const drag of [rail,tiny.grip(0).drag,rocker(perspective,1,0).grip(0).drag]){
    expect(drag.issue).toBe('projection')
    expect(drag.move([10,20])).toBe(0)
    expect(drag.fallback).toBe(false)
  }
})

it('retraces a visible arc even when the middle of the requested travel is clipped',()=>{
  const {begin,pixel}=projection(false,pivot.clone().add(new Vector3(0,0,.2)))
  const pin=new Vector3(0,1,0)
  const at=(q:number)=>new Vector3(.4,0,0).applyAxisAngle(pin,q*Math.PI/180).add(pivot)
  const spec:Control={...rotate,gesture:'axisDrag',min:-60,max:0}
  const drag=begin(spec,at(0),{axis:pin})
  const [x,y]=pixel(at(-12)),limit=-Math.asin(.1/.4)*180/Math.PI
  expect(drag.move([x,y])*60).toBeCloseTo(-12,5)
  expect(drag.move([x-8,y])*60).toBeCloseTo(limit+12,5)
  const back=x-pixel(at(limit))[0]
  expect(drag.move([x-8+back,y])*60).toBeCloseTo(-12-limit,5)
  expect(drag.degraded).toBe(false)
})
