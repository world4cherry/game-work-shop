import {Matrix4,Vector3,MathUtils,type Object3D} from 'three'
import type {Joint} from '../contracts/parts'

// The authored pivot and axis are in the calibrated node's local frame.
// Ancestor translation, rotation and uniform scale are applied by Three once.
export function jointDelta(joint:Joint,amount:number){
  if(!Number.isFinite(amount))throw Error('E_PART_NONFINITE')
  const axis=new Vector3().fromArray(joint.axis)
  if(joint.kind==='prismatic')return new Matrix4().makeTranslation(axis.multiplyScalar(amount))
  const pivot=new Vector3().fromArray(joint.pivot)
  return new Matrix4().makeTranslation(pivot)
    .multiply(new Matrix4().makeRotationAxis(axis,MathUtils.degToRad(amount)))
    .multiply(new Matrix4().makeTranslation(pivot.negate()))
}

export function jointMotion(node:Object3D,joint:Joint){
  node.updateMatrix()
  // The P0 GLB reference is q=0. Normalize the model to its physical rest
  // exactly once, including nonzero rest positions on imported pushbuttons.
  const rest=node.matrix.clone().multiply(jointDelta(joint,joint.initial))
  let last:number|undefined
  const at=(q:number)=>rest.clone().multiply(jointDelta(joint,q-joint.initial))
  function apply(q:number){
    if(last===q)return
    const next=at(q)
    next.decompose(node.position,node.quaternion,node.scale)
    node.updateMatrix()
    last=q
  }
  return {apply,at,get rest(){return rest.toArray()}}
}
