import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { sha256 } from '@noble/hashes/sha2.js'
import { simulate, type Level, type XYZ } from '../../workshop/engine/world'
import { partRecord } from '../../workshop/contracts/parts'
import { bindView, setup, disposeTrees } from '../../workshop/player/stage'
import { partRoutes, bindParts, type PartTarget } from '../../workshop/player/part-targets'
import { controls } from '../../workshop/player/input'
import { miniature, type Model } from '../../workshop/player/miniatures'
import { studioLight } from '../../workshop/player/studio-light'
import { buildEffects } from '../../workshop/player/effects'
import { pumpPress } from '../c1-pumps/app/press'
import { kettleLamp } from '../c2-kettle/app/lamp'
import { createCassettes } from '../c3-radio/app/cassettes'

export type CaseID = 'c1' | 'c2' | 'c3'
type Placement = { asset:string, bind?:string, extent:number, pivot:string, yaw:number, position:XYZ, partBindings?:Record<string,string> }
type Asset = {id:string, sha256:string, bytes:number}
export type Lesson = {level:Level, art:{models?:Model[], placements:Placement[], assets:Asset[]}}
export type Data = {games:Record<CaseID,Lesson>,models:{id:string,author:string,source:string,license:string,conversion:string}[],licenses:string[]}

async function asset(row:Asset, signal:AbortSignal) {
  const resp = await fetch('./models/'+row.sha256+'.glb', {signal})
  if (!resp.ok) throw Error('模型加载失败 '+row.id)
  const bytes = await resp.arrayBuffer()
  const digest = Array.from(sha256(new Uint8Array(bytes)),b=>b.toString(16).padStart(2,'0')).join('')
  if (row.bytes !== bytes.byteLength || digest !== row.sha256) throw Error('模型与登记不一致 '+row.id)
  const manager = new T.LoadingManager()
  manager.setURLModifier(u=>{if(!u.startsWith('blob:'))throw Error('只使用本地材质');return u})
  const {scene,parser} = await new GLTFLoader(manager).parseAsync(bytes,'')
  if (signal.aborted) {disposeTrees([scene]);signal.throwIfAborted()}
  return {model:scene,routes:partRoutes(scene,parser.associations)}
}

function lights(scene:T.Scene, gl:T.WebGLRenderer) {
  scene.environment = studioLight()
  scene.environmentIntensity = .78
  gl.toneMapping = T.ACESFilmicToneMapping
  gl.toneMappingExposure = 1.18
  gl.shadowMap.enabled = true
  gl.shadowMap.type = T.PCFShadowMap
  const key = new T.DirectionalLight(0xfff1db,2.05)
  key.position.set(-4.4,8.6,5.4)
  key.castShadow=true
  Object.assign(key.shadow.camera,{left:-6,right:6,top:6,bottom:-6,near:.1,far:28})
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.mapSize.set(1536,1536)
  key.shadow.bias=-.00018
  key.shadow.normalBias=.006
  key.shadow.radius=6
  const rim = new T.DirectionalLight(0xe4f4ff,.68)
  rim.position.set(5,6,-4)
  const floor = new T.Mesh(new T.PlaneGeometry(180,180), new T.ShadowMaterial({color:0x1b342a, opacity:.24}))
  floor.rotation.x=-Math.PI/2;floor.position.y=-.055;floor.receiveShadow=true
  scene.add(key,rim,floor,new T.HemisphereLight(0xfffcf6,0xaebdc8,.42))
}

function pose(item:T.Object3D, p:Placement) {
  const holder=new T.Group()
  const bounds=new T.Box3().setFromObject(item,true)
  const center=bounds.getCenter(new T.Vector3()),size=bounds.getSize(new T.Vector3())
  if(p.pivot==='top') center.y=bounds.max.y
  if(p.pivot==='base') center.y=bounds.min.y
  item.position.sub(center)
  holder.add(item)
  holder.scale.setScalar(p.extent/Math.max(size.x,size.y,size.z))
  holder.rotation.y=T.MathUtils.degToRad(p.yaw)
  holder.position.fromArray(p.position)
  item.traverse(m=>{if(m instanceof T.Mesh){
    m.castShadow=true;m.receiveShadow=true
    m.geometry.computeBoundingBox()
  }})
  return holder
}

// The art follows the same verified hierarchy and scaling as the workshop's gallery.
// The application retains references to its own instances only.
export async function createScene(id:CaseID,lesson:Lesson,canvas:HTMLCanvasElement,signal:AbortSignal,
  tapTape:(t:'intro'|'message')=>void,blocked:()=>boolean) {
  const {art} = lesson, level = structuredClone(lesson.level)
  // The enhanced story ends on a media receipt, independent of the recorder exercise.
  if(id==='c3') {
    level.signals!.push({id:'externalFinish',kind:'flag',initial:false})
    level.winCondition={type:'state',source:'externalFinish',op:'==',value:true}
  }
  const views=level.scene.orbit!.views!
  const front:{c1:XYZ,c2:XYZ,c3:XYZ}={c1:[0,1.51,0],c2:[0,2.17,0],c3:[0,1.26,.35]}
  views.push({id:'wide',label:'全景',center:front[id],yaw:0,pitch:{c1:25,c2:18,c3:28}[id],zoom:1})
  if(id==='c3') views.push({id:'tapes',label:'桌上磁带',center:[0,.28,1.32],yaw:0,pitch:54,zoom:2})
  const templates=new Map(await Promise.all(art.assets.map(async a=>[a.id,await asset(a,signal)] as const)))
  signal.throwIfAborted()
  const sim=simulate(level)
  signal.addEventListener('abort',sim.dispose,{once:true})
  const stage=setup(canvas,level,signal,[...templates.values()].map(x=>x.model))
  const {scene,gl}=stage
  // Controls and captions are outside the viewport in this app.
  if(id==='c3')stage.framing!.select(level.scene.framing!.profile,{insets:{top:4,bottom:4,left:4,right:4}})
  lights(scene,gl)
  const bodies=sim.items.map(item=>{
    const group=new T.Group();group.userData.item=item.s.id;scene.add(group);return group
  })
  const visuals:T.Object3D[]=[],targets:PartTarget[]=[]
  let lamp:ReturnType<typeof kettleLamp>|undefined
  const owner=(bind?:string)=>bind?bodies[sim.items.findIndex(o=>o.s.id===bind)]:scene
  for (const m of art.models??[]) {
    const group=miniature(m)
    owner(m.bind).add(group);visuals.push(group)
  }
  for (const p of art.placements) {
    const t=templates.get(p.asset)!
    const model=t.model.clone(true)
    const holder=pose(model,p)
    if(p.bind) model.traverse(n=>{
      if(n instanceof T.Mesh)n.material=Array.isArray(n.material)?n.material.map(m=>m.clone()):n.material.clone()
    })
    if(p.bind&&p.partBindings) {
      const object=sim.items.find(item=>item.s.id===p.bind)!
      targets.push(...bindParts(model,t.routes,partRecord(p.asset)!,p.bind,p.partBindings,object.s.controls))
      if(id==='c2'&&p.bind==='kettle')lamp=kettleLamp(model)
    }
    owner(p.bind).add(holder);visuals.push(holder)
  }
  const ui=bindView(stage,sim,bodies,visuals,[],targets)
  const deck=id==='c3'? createCassettes(scene,targets.find(t=>t.part==='door')!.node):undefined
  if(deck)signal.addEventListener('abort',()=>deck.dispose(),{once:true})
  const effects=buildEffects(document.createElement('button'),document.createElement('div'))
  const pumps=id==='c1'?pumpPress(canvas,sim,ui,()=>input):undefined
  const input:ReturnType<typeof controls>=controls(canvas,signal,pumps?.pointer??sim,ui,effects,blocked)

  if(deck){
    let press:{t:'intro'|'message',id:number,x:number,y:number}|undefined
    const ray=new T.Raycaster()
    function pick(e:PointerEvent){
      const r=canvas.getBoundingClientRect()
      ray.setFromCamera(new T.Vector2(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height),stage.camera)
      return deck!.pick(ray)
    }
    canvas.addEventListener('pointerdown',e=>{
      if(press||blocked()||input.busy()||!e.isPrimary||e.button!==0)return
      const t=pick(e)
      if(!t)return
      e.stopImmediatePropagation();canvas.setPointerCapture(e.pointerId)
      press={t,id:e.pointerId,x:e.clientX,y:e.clientY}
    },{signal,capture:true})
    canvas.addEventListener('pointerup',e=>{
      if(!press||press.id!==e.pointerId)return
      const p=press;press=undefined
      e.stopImmediatePropagation()
      if(!blocked()&&Math.hypot(e.clientX-p.x,e.clientY-p.y)<12&&pick(e)===p.t)tapTape(p.t)
    },{signal,capture:true})
    for(const key of ['pointercancel','lostpointercapture'])canvas.addEventListener(key,()=>{press=undefined},{signal})
  }
  let revision=-1
  // CSS keeps the controls outside the canvas. Fit each named shot to its real
  // available rectangle instead of assuming a particular phone or sidebar size.
  const spans:Record<string,[number,number]>=id==='c1'
    ? {wide:[5.55,4.75],near:[4.68,2.8],tall:[1.88,1.53],short:[1.78,1.52]}
    :id==='c2'?{wide:[4.72,5.48],lid:[3.28,2.82],power:[1.73,1.49],lamp:[2.68,2.25]}
    :{wide:[6.16,4.6],tapes:[3.69,2.04],door:[2.64,2.34],keys:[1.24,.94],source:[1.45,1.04],dial:[1.33,1.15],audio:[1.87,1.54],antenna:[5.92,5.66],mast:[2.34,2.18]}
  function resizeShots(){
    const lens=stage.framing!.read()
    if(revision===lens.revision)return
    revision=lens.revision
    const {width,height}=canvas.getBoundingClientRect()
    const base=stage.scale()/stage.camera.zoom
    for(const view of views){
      if(!spans[view.id])continue
      const [w,h]=spans[view.id]
      view.zoom=T.MathUtils.clamp(Math.min(width/w,height/h)/base,level.scene.orbit!.minZoom??.8,level.scene.orbit!.maxZoom??5)
    }
    const current=stage.orbit!.read()
    const selected=views.find(v=>v.id===current.view)
    if(selected&&!input.busy())stage.orbit!.scale(selected.zoom/stage.camera.zoom)
  }
  const select=(view:string)=>input.selectView(view)
  function draw(){
    if(!ui.drawable())return
    resizeShots()
    lamp?.(sim.signals.values.powerOn===true)
    ui.render(undefined,0,input.pressed,input.carryPointer,input.activePart)
  }
  const seen=new Map<string,{x:number,y:number,z:number,visible:boolean}>()
  function tab(id:string){
    const t=targets.find(t=>t.part===id||t.objectId===id)
    if(!t)return
    // An arc around the pivot needs leverage. For the aerial, mark a point
    // on the rod itself, 72 mm away from its hinge in GLB node coordinates.
    const local=id==='antenna'?new T.Vector3(-.072,0,0):new T.Vector3(...t.descriptor.anchor!.point)
    const world=t.node.localToWorld(local)
    const p=world.project(stage.camera)
    const r=canvas.getBoundingClientRect()
    const x=(p.x+1)*r.width*.5,y=(1-p.y)*r.height*.5
    if(p.z<-1||p.z>1||x<0||x>r.width||y<0||y>r.height)return
    // Mark only the surface a player can actually acquire in this shot.
    // Cache while stationary, otherwise raycast against the painted scene.
    const previous=seen.get(id)
    if(previous&&previous.x===x&&previous.y===y&&previous.z===p.z)return previous
    let visible=false
    ui.pick({clientX:r.left+x,clientY:r.top+y},undefined,undefined,hit=>{visible=hit.target===t})
    const result={x,y,z:p.z,visible}
    seen.set(id,result)
    return result
  }
  draw()
  stage.orbit!.select('wide',ui.resolveFocus)
  draw()
  return {sim,stage,ui,input,draw,views,select,tab,deck,pumps}
}
export type PlayScene=Awaited<ReturnType<typeof createScene>>

// Three single-frame stills from the same GLBs. No scene script or player
// is kept alive behind the menu.
export async function covers(data:Data,signal:AbortSignal) {
  const canvas=document.createElement('canvas')
  const gl=new T.WebGLRenderer({canvas,alpha:true,antialias:true})
  gl.setSize(860,558,false)
  try {
    for(const id of ['c1','c2','c3'] as const){
      signal.throwIfAborted()
      const {level,art}=data.games[id]
      const scene=new T.Scene()
      lights(scene,gl)
      let tapes:ReturnType<typeof createCassettes>|undefined
      try {
        for(const p of art.placements.filter(x=>x.bind)){
          const {model,routes}=await asset(art.assets.find(r=>r.id===p.asset)!,signal)
          const holder=pose(model,p)
          const item=level.objects.find(o=>o.id===p.bind)!
          const parts=bindParts(model,routes,partRecord(p.asset)!,p.bind!,p.partBindings!,item.controls)
          for(const t of parts)t.motion?.apply(item.controls!.find(c=>c.part===t.part)!.initial)
          holder.position.fromArray(item.position)
          if(id==='c2')kettleLamp(model)(false)
          scene.add(holder)
          if(id==='c3')tapes=createCassettes(scene,parts.find(t=>t.part==='door')!.node)
        }
        const [h,y,pitch,yaw]=({c1:[4.23,1.48,22,0],c2:[5.25,2.22,18,0],c3:[4.45,1.08,27,-10]})[id]
        const camera=new T.PerspectiveCamera(23,860/558,.005,90)
        const at=new T.Vector3(0,y,0)
        camera.position.setFromSphericalCoords(h/(2*Math.tan(T.MathUtils.degToRad(11.5))),T.MathUtils.degToRad(90-pitch),T.MathUtils.degToRad(yaw)).add(at)
        camera.lookAt(at)
        gl.render(scene,camera)
        const img=document.querySelector<HTMLImageElement>('[data-cover="'+id+'"]')
        if(img){img.src=canvas.toDataURL('image/webp',.91);img.hidden=false}
      }finally{tapes?.dispose();disposeTrees([scene])}
    }
  }finally{gl.dispose();gl.forceContextLoss()}
}
