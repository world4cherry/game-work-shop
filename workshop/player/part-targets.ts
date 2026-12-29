import {Mesh,MeshStandardMaterial,Vector3,type Object3D} from 'three'
import {partProfile,type Part,type PartsRecord} from '../contracts/parts'
import type {Control} from '../engine/types'
import type {ClipProjector} from './clip'
import type {Sim} from '../engine/world'
import {jointMotion} from './joint-motion'
import {preparePartPicking} from './part-picking'

type State=NonNullable<ReturnType<Sim['controls']['get']>>
type PoseInfo={
  controlId:string,q:number,committed:number,ratio:number,value:number,index:number,on:boolean,
  activations:number,active:boolean,enabled:boolean,limit:'min'|'max'|null,pressGroup?:string,latched?:boolean,
  cancelFor?:string,cycle?:number,returning?:boolean,returnSource?:State['returnSource'],
  localMatrix:number[],restMatrix:number[],pivotWorld:number[],descendants:Record<string,{matrix:number[]}>
}

export type PartTarget={
  objectId:string,part:string,partId:string,node:Object3D,descriptor:Part,lamps:Set<MeshStandardMaterial>
  motion?:ReturnType<typeof jointMotion>,descendants:Map<string,Object3D>
  profile?:ReturnType<typeof partProfile>
  pressGroup?:string,cancelFor?:string,paintedQ?:number,paintedLatched?:boolean,paintedReturning?:boolean,
  visualQ?:number,lamp?:{color:string,ratio:number}
}
export type Surface={target?:PartTarget,mesh:string,faceIndex:number|null,background:boolean,distance:number}
type Pixel=[number,number]
type NamedSurface='rim'|'face'
type SurfacePoint={point:Pixel,world:number[],visible:boolean,reason:'occluded'|'stale'|'outside'|null}
export type PartProjection=Partial<PoseInfo>&{
  partId:string,nodePath:string,center:Pixel,visible:boolean,anchors:Partial<Record<'center'|NamedSurface,Pixel>>,
  partProfile?:string,surfaces?:Partial<Record<NamedSurface,SurfacePoint>>,
  reason:SurfacePoint['reason'],locked:boolean,highlighted:boolean,
  world:number[],matrix:number[],pivot:Pixel|null,axisWorld:number[],axisDirection:Pixel|null,
  axisDegraded:boolean,touch44:boolean,perimeter:boolean[]
  visualQ?:number,emissive:number[],lamp?:{color:string,ratio:number,emissive:number[]}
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
                          objectId:string,bindings:Record<string,string>,driven:(string|Pick<Control,'part'|'partProfile'|'strict'>)[]=[]){
  const result:PartTarget[]=[],owners=new Map<Object3D,PartTarget>()
  // Resolve routes before reparenting: glTF siblings can be logical children
  // of a joint even when the exported render graph is flat.
  const nodes=new Map(record.parts.map(p=>[p.partId,routes.get(p.path)?.reduce((parent,i)=>parent?.children[i],model)]))
  for(const [part,partId] of Object.entries(bindings)){
    const descriptor=record.parts.find(p=>p.partId===partId)
    if(!descriptor?.anchor||!descriptor.joint||descriptor.status!=='verified'||descriptor.access!=='drive')
      throw Error('E_PART_INACTIVE '+objectId+'/'+part)
    const node=nodes.get(partId)
    if(!node||owners.has(node))throw Error('E_PART_NODE '+objectId+'/'+part+' '+descriptor.path)
    const target={objectId,part,partId,node,descriptor,lamps:new Set<MeshStandardMaterial>(),descendants:new Map<string,Object3D>()}
    owners.set(node,target)
    result.push(target)
  }
  function follow(parentId:string,parent:Object3D,target:PartTarget){
    for(const p of record.parts)if(p.parent===parentId){
      const child=nodes.get(p.partId)
      if(!child)throw Error('E_PART_NODE '+objectId+'/'+p.path)
      if(!parent.getObjectById(child.id))parent.attach(child)
      target.descendants.set(p.partId,child)
      follow(p.partId,child,target)
    }
  }
  for(const target of result){
    const control=driven.find(c=>(typeof c==='string'?c:c.part)===target.part)
    if(control===undefined)continue
    if(typeof control!=='string'&&control.partProfile){
      target.profile=partProfile(record.id,target.partId,control.partProfile)
      if(!target.profile)throw Error('E_PART_PROFILE '+objectId+'/'+target.part)
    }
    follow(target.partId,target.node,target)
    target.motion=jointMotion(target.node,target.descriptor.joint!)
  }
  function assign(node:Object3D,owner?:PartTarget){
    owner=owners.get(node)??owner
    if(owner&&node instanceof Mesh)for(const m of [node.material].flat())
      if(m instanceof MeshStandardMaterial)owner.lamps.add(m)
    for(const child of node.children)assign(child,owner)
  }
  assign(model)
  if(driven.some(c=>typeof c!=='string'&&(c.strict||c.partProfile)))preparePartPicking(model)
  return result
}

export function partDirection(target:PartTarget,project:ClipProjector,contact?:Vector3){
  const {node,descriptor}=target,joint=descriptor.joint!,matrix=node.matrixWorld
  const point=contact??new Vector3().fromArray(descriptor.anchor!.point).applyMatrix4(matrix)
  const pivot=new Vector3().fromArray(joint.pivot).applyMatrix4(matrix)
  const axis=new Vector3().fromArray(joint.axis).transformDirection(matrix)
  const center=project.point(point)
  // Use the instantaneous positive tangent for a rotating surface. Clip in
  // homogeneous coordinates so that a behind-camera axis never flips sign.
  const direction=joint.kind==='prismatic'?axis.clone():axis.clone().cross(point.clone().sub(pivot))
  let axisDirection:Pixel|null=null
  if(center&&direction.lengthSq()>1e-16){
    const offset=direction.normalize().multiplyScalar(.05)
    const line=project.line(point.clone().sub(offset),point.clone().add(offset))
    if(line){
      const [[x0,y0],[x1,y1]]=line,dx=x1-x0,dy=y1-y0,length=Math.hypot(dx,dy)
      if(length>=.5)axisDirection=[dx/length,dy/length]
    }
  }
  return {point,axis,pivot,center,axisDirection}
}

export function partProjection(target:PartTarget,project:ClipProjector,ready:boolean,
    hit:(x:number,y:number,expected?:Vector3)=>PartTarget|undefined,locked:boolean,highlighted:boolean,state?:State):PartProjection{
  const {node,descriptor,partId}=target,matrix=node.matrixWorld
  const {point,pivot,center,axis,axisDirection:direction}=partDirection(target,project)
  const axisDirection=ready?direction:null
  const onTarget=(x:number,y:number)=>hit(x,y)===target
  const visible=!!(center&&ready&&onTarget(...center))
  const reason=!ready?'stale':!center?'outside':!visible?'occluded':null
  const perimeter=visible?[[22,0],[0,22],[-22,0],[0,-22]].map(([x,y])=>onTarget(center![0]+x,center![1]+y)):[]
  const pixel:Pixel=center??[-1,-1]
  const anchors:PartProjection['anchors']=visible?{center:pixel}:{}
  const surfaces:NonNullable<PartProjection['surfaces']>={}
  if(target.profile)for(const name of ['rim','face'] as const){
    const local=target.profile.anchors[name]
    if(!local)continue
    // A projected back face can hit another triangle of this very same
    // node. Ask for the first intersection at the calibrated depth too.
    const world=new Vector3().fromArray(local).applyMatrix4(matrix)
    const xy=project.point(world)
    const shown=!!(ready&&xy&&hit(...xy,world)===target)
    if(shown)anchors[name]=xy!
    surfaces[name]={point:xy??[-1,-1],world:world.toArray(),visible:shown,
      reason:!ready?'stale':!xy?'outside':!shown?'occluded':null}
  }
  const pose:PoseInfo|undefined=state&&target.motion?{
    controlId:state.spec.id,q:state.q,committed:state.committed,ratio:state.ratio,value:state.value,
    ...(target.pressGroup?{pressGroup:target.pressGroup}:{}),
    ...(target.cancelFor?{cancelFor:target.cancelFor}:{}),
    ...(state.latched!==undefined?{latched:state.latched}:{}),
    ...(state.returning!==undefined?{cycle:state.cycle,returning:state.returning}:{}),
    ...(state.returnSource?{returnSource:state.returnSource}:{}),
    index:state.index,on:state.on,activations:state.activations,active:state.active,enabled:state.enabled,
    limit:state.q===state.spec.min?'min':state.q===state.spec.max?'max':null,
    pivotWorld:pivot.toArray(),localMatrix:node.matrix.toArray(),restMatrix:target.motion.rest,
    descendants:Object.fromEntries([...target.descendants].map(([id,child])=>[id,{matrix:child.matrixWorld.toArray()}]))
  }:undefined
  const emissive=[...target.lamps].map(m=>m.emissive.getHex())
  return {...pose,partId,nodePath:descriptor.path,center:pixel,visible,reason,anchors,
    ...(target.profile?{partProfile:target.profile.id,surfaces}:{}),
    visualQ:target.visualQ,emissive,...(target.lamp?{lamp:{...target.lamp,emissive}}:{}),
    world:point.toArray(),matrix:matrix.toArray(),pivot:project.point(pivot),axisWorld:axis.toArray(),
    axisDirection,axisDegraded:axisDirection===null,locked,highlighted,touch44:visible&&perimeter.every(Boolean),perimeter}
}
