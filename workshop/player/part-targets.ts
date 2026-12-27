import {Mesh,MeshStandardMaterial,Vector3,type Object3D} from 'three'
import type {Part,PartsRecord} from '../contracts/parts'
import type {ClipProjector} from './clip'

export type PartTarget={
  objectId:string,part:string,partId:string,node:Object3D,descriptor:Part,lamps:Set<MeshStandardMaterial>
}
export type Surface={target?:PartTarget,mesh:string,faceIndex:number|null,background:boolean}
type Pixel=[number,number]
export type PartProjection={
  partId:string,nodePath:string,center:Pixel,visible:boolean,anchors:{center?:Pixel},
  reason:'occluded'|'stale'|'outside'|null,locked:boolean,highlighted:boolean,
  world:number[],matrix:number[],pivot:Pixel|null,axisWorld:number[],axisDirection:Pixel|null,
  axisDegraded:boolean,touch44:boolean,perimeter:boolean[]
}
export type PartProjections=Record<string,Record<string,PartProjection>>

// A glTF node index is not a Three child index. In particular, a multi-primitive
// mesh may insert its own Group. Resolve original hierarchical glTF paths once
// and replay only the corresponding structural route in each deep clone.
export function partRoutes(scene:Object3D,associations:{get:(node:Object3D)=>{nodes?:number}|undefined}){
  const routes=new Map<string,number[]>()
  function visit(node:Object3D,path:string,route:number[]){
    const index=associations.get(node)?.nodes
    if(index!==undefined){
      path+='/nodes/'+index
      if(routes.has(path))throw Error('E_PART_AMBIGUOUS '+path)
      routes.set(path,route)
    }
    node.children.forEach((child,i)=>visit(child,path,[...route,i]))
  }
  visit(scene,'',[])
  return routes
}
export function bindParts(model:Object3D,routes:Map<string,number[]>,record:PartsRecord,
                          objectId:string,bindings:Record<string,string>){
  const result:PartTarget[]=[],owners=new Map<Object3D,PartTarget>()
  for(const [part,partId] of Object.entries(bindings)){
    const descriptor=record.parts.find(p=>p.partId===partId)
    if(!descriptor?.anchor||!descriptor.joint||descriptor.status!=='verified'||descriptor.access!=='drive')
      throw Error('E_PART_INACTIVE '+objectId+'/'+part)
    const route=routes.get(descriptor.path)
    const node=route?.reduce((parent,i)=>parent?.children[i],model)
    if(!node||owners.has(node))throw Error('E_PART_NODE '+objectId+'/'+part+' '+descriptor.path)
    const target={objectId,part,partId,node,descriptor,lamps:new Set<MeshStandardMaterial>()}
    owners.set(node,target)
    result.push(target)
  }
  function assign(node:Object3D,owner?:PartTarget){
    owner=owners.get(node)??owner
    if(owner&&node instanceof Mesh)for(const m of [node.material].flat())
      if(m instanceof MeshStandardMaterial)owner.lamps.add(m)
    for(const child of node.children)assign(child,owner)
  }
  assign(model)
  return result
}

export function partProjection(target:PartTarget,project:ClipProjector,ready:boolean,
    hit:(x:number,y:number)=>PartTarget|undefined,locked:boolean,highlighted:boolean):PartProjection{
  const {node,descriptor,partId}=target,joint=descriptor.joint!,matrix=node.matrixWorld
  const point=new Vector3().fromArray(descriptor.anchor!.point).applyMatrix4(matrix)
  const pivot=new Vector3().fromArray(joint.pivot).applyMatrix4(matrix)
  const axis=new Vector3().fromArray(joint.axis).transformDirection(matrix)
  const center=project.point(point)
  const onTarget=(x:number,y:number)=>hit(x,y)===target
  const visible=!!(center&&ready&&onTarget(...center))
  const reason=!ready?'stale':!center?'outside':!visible?'occluded':null
  const perimeter=visible?[[22,0],[0,22],[-22,0],[0,-22]].map(([x,y])=>onTarget(center![0]+x,center![1]+y)):[]
  // Use the instantaneous positive tangent for a rotating surface. Clip in
  // homogeneous coordinates so that a behind-camera axis never flips sign.
  const direction=joint.kind==='prismatic'?axis.clone():axis.clone().cross(point.clone().sub(pivot))
  const pixel:Pixel=center??[-1,-1]
  let axisDirection:Pixel|null=null
  if(ready&&center&&direction.lengthSq()>1e-16){
    const offset=direction.normalize().multiplyScalar(.05)
    const line=project.line(point.clone().sub(offset),point.clone().add(offset))
    if(line){
      const [[x0,y0],[x1,y1]]=line,dx=x1-x0,dy=y1-y0,length=Math.hypot(dx,dy)
      if(length>=.5)axisDirection=[dx/length,dy/length]
    }
  }
  return {partId,nodePath:descriptor.path,center:pixel,visible,reason,anchors:visible?{center:pixel}:{},
    world:point.toArray(),matrix:matrix.toArray(),pivot:project.point(pivot),axisWorld:axis.toArray(),
    axisDirection,axisDegraded:axisDirection===null,locked,highlighted,touch44:visible&&perimeter.every(Boolean),perimeter}
}
