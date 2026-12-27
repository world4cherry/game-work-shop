import {expect,it} from 'vitest'
import {Group,Vector3} from 'three'
import {partRecord,type Joint} from '../contracts/parts'
import type {Control} from '../engine/types'
import {jointMotion} from './joint-motion'
import {beginPartDrag,type DragProjection} from './part-drag'

const position=(node:Group,local:number[])=>node.localToWorld(new Vector3().fromArray(local)).toArray()
function near(actual:number[],expected:number[]){
  expect(Math.hypot(...actual.map((n,i)=>n-expected[i]))).toBeLessThan(1e-8)
}

it.each([.5,2])('P2 preserves nonzero reference position across 100 full strokes under a rotated parent at scale %s',scale=>{
  const button=partRecord('nvidia-simready/appliance-radio-old-a01@1')!.parts.find(p=>p.partId==='button4')!
  const root=new Group(),key=new Group()
  root.position.set(1,2,3);root.rotation.z=Math.PI/2;root.scale.setScalar(scale);root.add(key)
  const [x,y,z]=button.rest
  key.position.fromArray(button.rest)
  const motion=jointMotion(key,button.joint!)
  const high=.00045572221279144287,low=-.008315280079841614
  for(let i=0;i<100;i++)for(const q of [high,(low+high)/2,low,high]){
    motion.apply(q)
    near(position(key,[0,0,0]),[1-(y+q)*scale,2+x*scale,3+z*scale])
  }
  expect(motion.rest[13]-y).toBeCloseTo(high,12)
  expect(()=>motion.apply(Infinity)).toThrow('E_PART_NONFINITE')
})

it.each([.5,2])('P2 preserves a displaced pivot and carries a non-coaxial child at scale %s',scale=>{
  const root=new Group(),door=new Group(),handle=new Group()
  root.rotation.y=Math.PI/2;root.scale.setScalar(scale)
  root.add(door);door.add(handle)
  door.position.set(2,0,0);handle.position.set(0,3,0)
  const joint:Joint={kind:'revolute',axis:[1,0,0],initial:0,pivot:[0,1,0],
    parentPivot:[2,1,0],unit:'deg',range:[0,90]}
  const a=jointMotion(door,joint)
  const b=jointMotion(handle,{...joint,axis:[0,0,1],pivot:[0,0,0],parentPivot:[0,3,0]})
  for(const angle of [0,45,90,45,0]){
    // Child local updates must be independent of the parent's last pose.
    b.apply(90);a.apply(angle)
    const theta=angle*Math.PI/180
    near(position(door,[0,1,0]),[0,scale,-2*scale])
    near(position(handle,[1,0,0]),[scale*3*Math.sin(theta),scale*(1+3*Math.cos(theta)),-2*scale])
  }
})

const basis:DragProjection={pivot:[10,20],axisDirection:[0,-1],shortSide:400,facing:1}
const spec:Control={type:'rotate',id:'dial',part:'dial',min:-180,max:180,initial:0,gesture:'arcDrag'}
const at=(degrees:number):[number,number]=>[10+40*Math.cos(degrees*Math.PI/180),20-40*Math.sin(degrees*Math.PI/180)]

it('P2 unwraps both angle seams, reverses a back-facing axis and rebases through a singular center',()=>{
  const arc=beginPartDrag(spec,at(175),basis)!
  expect(arc.move(at(-175))*360).toBeCloseTo(10)
  expect(arc.move(at(175))*360).toBeCloseTo(-10)
  expect(arc.move([10,20])).toBe(0)
  expect(arc.degraded).toBe(true)
  expect(arc.move(at(0))).toBe(0)
  expect(arc.degraded).toBe(false)
  expect(arc.move(at(90))).toBeCloseTo(.25)
  const reverse=beginPartDrag(spec,at(0),{...basis,facing:-1})!
  expect(reverse.move(at(90))).toBeCloseTo(-.25)
})

it('P2 consumes overshoot, rejects transverse motion and uses frozen canvas-relative travel',()=>{
  const grip=beginPartDrag({...spec,gesture:'axisDrag',travel:.25},[90,80],basis)!
  expect(grip.move([400,80])).toBe(0)
  expect(grip.move([400,-120])).toBe(2)
  expect(grip.move([400,-119])).toBeCloseTo(-.01)
  const horizontal=beginPartDrag({...spec,gesture:'horizontalDrag'},[0,0],basis)!
  expect(horizontal.move([100,400])).toBe(.5)
  expect(horizontal.move([99,600])).toBeCloseTo(-.005)
})

it('P2 freezes invalid directions and uses only an explicit start-time fallback',()=>{
  const hidden={...basis,axisDirection:null,facing:0}
  for(const gesture of ['axisDrag','arcDrag'] as const){
    const stalled=beginPartDrag({...spec,gesture},[10,20],hidden)!
    expect(stalled.degraded).toBe(true)
    expect(stalled.move([100,80])).toBe(0)
    const fallback=beginPartDrag({...spec,gesture,fallback:'horizontalDrag'},[10,20],hidden)!
    expect(fallback.gesture).toBe('horizontalDrag')
    expect(fallback.fallback).toBe(true)
    expect(fallback.move([110,80])).toBe(.5)
  }
  const arc=beginPartDrag({...spec,fallback:'horizontalDrag'},at(0),basis)!
  expect(arc.move([10,20])).toBe(0)
  expect(arc.gesture).toBe('arcDrag')
  expect(arc.fallback).toBe(false)
})
