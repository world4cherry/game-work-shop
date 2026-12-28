import assert from 'node:assert/strict'
import {plan} from './geometry.mjs'

// Independent of the comparison harness. A change of framing, key or
// revision in that harness must be visible in the projection proof.
export const subjects=[
  {id:'gallery',revision:1,fixed:true,collection:false,min:[-4,-.5,-3.5],max:[4,3.5,3.5]},
  {id:'interaction',revision:3,fixed:false,collection:true,min:[-4,-.5,-3.5],max:[4,3.5,3.5]}
]

// Never infer which preset was actually rendered from the output label or
// its centre scale. B and C share both the projection type and target scale.
export function checkRadius(id,code,position){
  const {min,max}=subjects.find(l=>l.id===id)
  const coefficient=plan.profiles.find(p=>p.key===code).radius
  const expected=coefficient==='legacy'?Math.hypot(12,10):
    coefficient*Math.max(max[0]-min[0],max[2]-min[2])
  const actual=Math.hypot(...position.map((x,i)=>x-plan.projection.anchor[i]))
  assert(Math.abs(actual-expected)<1e-6,[id,code,expected,actual].join(' '))
  return expected
}
