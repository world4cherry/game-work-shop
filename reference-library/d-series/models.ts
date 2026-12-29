import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { sha256 } from '@noble/hashes/sha2.js'
import type { Level, XYZ } from '../../workshop/engine/world'
import { bindParts, partRoutes, type PartTarget } from '../../workshop/player/part-targets'
import { partRecord } from '../../workshop/contracts/parts'
import { disposeTrees } from '../../workshop/player/stage'
import { miniature, type Model } from '../../workshop/player/miniatures'
import { studioLight } from '../../workshop/player/studio-light'

export type Key = 'd2' | 'd3' | 'd1'
type Placement = { asset:string; position:XYZ; bind?:string; extent:number; yaw:number; pivot:string; stretch?:XYZ; partBindings?:Record<string,string> }
type Asset = {id:string; sha256:string; bytes:number}
export type Lesson = {level:Level; art:{placements:Placement[]; models?:Model[]; assets:Asset[]}}
export type Library = {
  games:Record<Key,Lesson>
  models:{id:string; source:string; author:string; license:string}[]
  licenses:string[]
}

// HTTP 试玩与可双击的离线版共用完全相同的关卡和字节校验。
const tag = document.getElementById('bundle')
const bundle: {data:Library; resources:Record<string,string>} | null = tag && JSON.parse(tag.textContent!)
tag?.remove()

export async function library():Promise<Library> {
  if (bundle) return bundle.data
  const res = await fetch('./lessons.json')
  if (!res.ok) throw Error('找不到关卡清单')
  return res.json()
}

export async function license(name:string):Promise<string> {
  const path='licenses/'+name+'.txt'
  if (bundle) return bundle.resources[path]
  const res = await fetch('./'+path)
  if (!res.ok) throw Error('许可文件不可用')
  return res.text()
}

async function model(row:Asset, signal:AbortSignal) {
  const file='models/'+row.sha256+'.glb'
  let bytes:ArrayBuffer
  if (bundle) {
    const raw=atob(bundle.resources[file]), data=new Uint8Array(raw.length)
    for (let i=0;i<raw.length;i++) data[i]=raw.charCodeAt(i)
    bytes=data.buffer
  } else {
    const response=await fetch('./'+file,{signal})
    if(!response.ok) throw Error('模型加载失败 '+row.id)
    bytes=await response.arrayBuffer()
  }
  signal.throwIfAborted()
  const sum=Array.from(sha256(new Uint8Array(bytes)),x=>x.toString(16).padStart(2,'0')).join('')
  if (row.bytes!==bytes.byteLength || sum!==row.sha256) throw Error('模型与目录不一致 '+row.id)
  const manager = new T.LoadingManager()
  manager.setURLModifier(u=>{if(!u.startsWith('blob:'))throw Error('只使用模型内置贴图');return u})
  const {scene,parser}=await new GLTFLoader(manager).parseAsync(bytes,'')
  if(signal.aborted){disposeTrees([scene]);signal.throwIfAborted()}
  return {scene,routes:partRoutes(scene,parser.associations)}
}

export async function templates(lesson:Lesson, signal:AbortSignal) {
  const rows=new Map<string,Awaited<ReturnType<typeof model>>>()
  const release=()=>disposeTrees(Array.from(rows.values(),r=>r.scene))
  signal.addEventListener('abort',release,{once:true})
  await Promise.all(lesson.art.assets.map(async a=>rows.set(a.id,await model(a,signal))))
  signal.throwIfAborted()
  signal.removeEventListener('abort',release)
  return rows
}

export function lighting(scene:T.Scene,gl:T.WebGLRenderer,span:number) {
  scene.environment=studioLight()
  scene.environmentIntensity=.7
  gl.shadowMap.enabled=true
  gl.shadowMap.type=T.PCFShadowMap
  const key=new T.DirectionalLight(0xfff4e5,2.15)
  key.position.set(-.65,1.62,.91).multiplyScalar(span)
  key.castShadow=true
  const edge=span*1.2
  Object.assign(key.shadow.camera,{left:-edge,right:edge,top:edge,bottom:-edge,near:span*.02,far:span*5})
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.mapSize.set(1536,1536)
  key.shadow.normalBias=.001*span
  key.shadow.bias=-.00016
  key.shadow.radius=4
  const fill=new T.DirectionalLight(0xf4faff,.54)
  fill.position.set(2,1,1)
  scene.add(key,fill,new T.HemisphereLight(0xfffcf2,0xb9ccdd,.32))
}

// 保留模型局部层级和标定轴。所有交互都绑定在当前场景的实例上。
export function assemble(scene:T.Scene, lesson:Lesson, rows:Awaited<ReturnType<typeof templates>>) {
  const {level,art}=lesson
  const visuals:T.Object3D[]=[], targets:PartTarget[]=[]
  const bodies=level.objects.map(o=>{
    const body=new T.Group()
    body.position.fromArray(o.position)
    body.userData.item=o.id
    scene.add(body)
    return body
  })
  const owner=(bind?:string)=>bind?bodies[level.objects.findIndex(o=>o.id===bind)]:scene
  const instances=new Map<string,T.Object3D>()
  for(const spec of art.models??[]){
    const group=miniature(spec)
    owner(spec.bind).add(group)
    visuals.push(group)
  }
  for(const p of art.placements) {
    const row=rows.get(p.asset)!
    const model=row.scene.clone(true), holder=new T.Group()
    const bounds=new T.Box3().setFromObject(model,true)
    const center=bounds.getCenter(new T.Vector3()), size=bounds.getSize(new T.Vector3())
    if(p.pivot==='top')center.y=bounds.max.y
    if(p.pivot==='base')center.y=bounds.min.y
    model.position.sub(center)
    holder.add(model)
    holder.scale.setScalar(p.extent/Math.max(size.x,size.y,size.z))
    if(p.stretch)holder.scale.multiply(new T.Vector3(...p.stretch))
    holder.rotation.y=T.MathUtils.degToRad(p.yaw)
    holder.position.fromArray(p.position)
    model.traverse(mesh=>{
      if(!(mesh instanceof T.Mesh))return
      mesh.castShadow=mesh.receiveShadow=true
      if(p.bind) {
        mesh.geometry.computeBoundingBox()
        mesh.material=Array.isArray(mesh.material)?mesh.material.map(m=>m.clone()):mesh.material.clone()
      }
    })
    if(p.bind)instances.set(p.bind,model)
    if(p.bind&&p.partBindings) {
      const spec=level.objects.find(o=>o.id===p.bind)!
      targets.push(...bindParts(model,row.routes,partRecord(p.asset)!,p.bind,p.partBindings,spec.controls))
    }
    owner(p.bind).add(holder)
    visuals.push(holder)
  }
  const bounds=new T.Box3()
  for(const group of bodies)bounds.expandByObject(group)
  const span=bounds.getSize(new T.Vector3()).length()
  const floor=new T.Mesh(new T.PlaneGeometry(40*span,40*span),new T.ShadowMaterial({color:0x1d2742,opacity:.21}))
  floor.rotation.x=-Math.PI/2
  floor.position.y=Math.min(0,bounds.min.y)-.002*span
  floor.receiveShadow=true
  scene.add(floor)
  return {bodies,targets,visuals,instances,span}
}
