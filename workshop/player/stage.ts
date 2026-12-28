import * as T from 'three'
import {QueryFilterFlags,Ray} from '@dimforge/rapier3d-compat'
import {viewCamera} from './camera-projection'
import {eyeClearance} from './camera-clearance'
import {presentationLens} from './camera-presentation'
import {paintedCamera} from './camera-frame'
import {clipProjector} from './clip'
import {partDirection,partProjection,type PartProjections,type PartTarget,type Surface} from './part-targets'
import {displayedPosition,type Reading} from './signal-outputs'
import {landingOverlay,predictLanding,type CarryGuide} from './landing'
import type {Level, Sim} from '../engine/world'
import type {Motion} from '../engine/types'

/** A single level owns its GPU allocations, including bitmaps decoded by GLTFLoader. */
export function disposeTrees(roots:T.Object3D[]) {
  const geometries=new Set<T.BufferGeometry>()
  const materials=new Set<T.Material>()
  const textures=new Set<T.Texture>()
  const bitmaps=new Set<ImageBitmap>()
  for(const root of roots) root.traverse(node=>{
    if(node instanceof T.Scene && node.environment) textures.add(node.environment)
    if(node instanceof T.DirectionalLight) node.shadow.dispose()
    if(node instanceof T.SkinnedMesh) node.skeleton.dispose()
    if(node instanceof T.Mesh){
      geometries.add(node.geometry)
      for(const material of [node.material].flat()) materials.add(material)
    }
  })
  for(const geo of geometries) geo.dispose()
  for(const material of materials){
    for(const entry of Object.values(material)) if(entry instanceof T.Texture) textures.add(entry)
    material.dispose()
  }
  for(const tex of textures){
    if(typeof ImageBitmap!=='undefined' && tex.image instanceof ImageBitmap) bitmaps.add(tex.image)
    tex.dispose()
  }
  for(const image of bitmaps) image.close()
}

export function setup(canvas:HTMLCanvasElement,level:Level,signal:AbortSignal,resources:T.Object3D[]=[]) {
  signal.throwIfAborted()
  const gl=new T.WebGLRenderer({canvas,alpha:true,antialias:true})
  const scene=new T.Scene()
  signal.addEventListener('abort',()=>{
    disposeTrees([scene,...resources])
    gl.resetState()
    gl.clear()
    gl.dispose()
  },{once:true})
  const rig=viewCamera(level)
  const painted=rig.framing?paintedCamera():undefined
  let lastWidth=0,lastHeight=0,lastRatio=0,usable=false
  let lastRevision:number|undefined
  function resize(){
    const {width:vw,height:vh}=canvas.getBoundingClientRect()
    const positive=vw>0&&vh>0
    const fitted=positive&&rig.fit(vw,vh,document.body.classList.contains('collection'))
    if(!fitted)painted?.invalidate()
    if(positive){
      gl.setPixelRatio(Math.min(devicePixelRatio,2))
      // Match even a tiny canvas to clear the old stretched picture.
      // An inline pixel width would prevent the mobile layout from shrinking.
      gl.setSize(vw,vh,false)
    }
    // Commit the result only after fit and buffer allocation both succeed.
    lastWidth=vw;lastHeight=vh;lastRatio=devicePixelRatio
    lastRevision=rig.framing?.revision
    usable=fitted
  }
  resize()
  window.addEventListener('resize',resize,{signal})
  if(typeof ResizeObserver!=='undefined'){
    const sizing=new ResizeObserver(()=>{
      const r=canvas.getBoundingClientRect()
      if(r.width!==lastWidth||r.height!==lastHeight)resize()
    })
    sizing.observe(canvas)
    signal.addEventListener('abort',()=>sizing.disconnect(),{once:true})
  }
  const overlay=level.objects.some(o=>o.behaviors?.some(b=>b.type==='drag'&&b.liftMode==='vertical'))
    ?landingOverlay(canvas,signal):undefined
  function refresh(){
    const r=canvas.getBoundingClientRect()
    if(r.width!==lastWidth||r.height!==lastHeight||lastRatio!==devicePixelRatio||
       (!usable&&lastRevision!==rig.framing?.revision))resize()
    return usable
  }
  return {gl,scene,get camera(){return rig.camera},orbit:rig.orbit,framing:rig.framing,scale:rig.scale,overlay,refresh,painted}
}

type Stage=ReturnType<typeof setup>
type Item=Sim['items'][number]
export type PickEvidence={
  projection:{matrix:number[],left:number,top:number,width:number,height:number}
  origin:number[],direction:number[]
  hits:{id:string|null,distance:number,point:number[],part?:string|null,partId?:string|null,
    mesh?:string,nodePath?:string|null,faceIndex?:number|null}[]
}

// A placement hint only. The simulation decides actual contact and support.
function below(sim:Sim,o:Item,owners:Map<number,string>){
  const p=o.body.translation()
  const down=new Ray(p,{x:0,y:-1,z:0})
  const hit=sim.world.castRay(down,32,true,QueryFilterFlags.EXCLUDE_SENSORS,undefined,undefined,o.body)
  if(!hit) return null
  const id=owners.get(hit.collider.handle)
  if(!id) return null
  let depth=0
  for(const c of o.colliders) if(c.isEnabled()) depth=Math.max(depth,c.castRay(down,32,false))
  return {id,y:p.y-hit.timeOfImpact,gap:Math.max(0,hit.timeOfImpact-depth)}
}
export function checkPassage(bounds:T.Box3,finish:NonNullable<Motion['finish']>,atStart:boolean){
  const {axis,direction,line}=finish
  const tail=(direction===1?bounds.min:bounds.max)[axis]
  if(bounds.isEmpty() || !Number.isFinite(tail) || (direction*(tail-line)>0)===atStart)
    throw Error('/onWin/0/motion/finish '+(atStart?'演出起点无效':'模型尾端未越过终点'))
}

export function lerpPosition(origin:T.Vector3Like,motion:Motion,elapsed:number){
  const t=Math.max(0,Math.min(1,elapsed/motion.seconds))
  return new T.Vector3().copy(origin).lerp(new T.Vector3(...motion.to),t)
}

// Victory motion is a translation with a frozen orientation. Project the real
// vertices at both ends once, so an offset model that already fits never zooms.
function frameMotion(camera:Stage['camera'],body:T.Object3D,motion:Motion,elapsed:number){
  const zoom=camera.zoom
  const view=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
  const delta=new T.Vector3(...motion.to).sub(body.position)
  const shift=new T.Vector4(delta.x,delta.y,delta.z,0).applyMatrix4(view)
  const vertex=new T.Vector3(),clip=new T.Vector4()
  let start=1,end=1,minW=Infinity
  body.updateWorldMatrix(true,true)
  body.traverseVisible(mesh=>{
    if(!(mesh instanceof T.Mesh))return
    const matrix=new T.Matrix4().multiplyMatrices(view,mesh.matrixWorld)
    for(let i=0;i<mesh.geometry.attributes.position.count;i++){
      mesh.getVertexPosition(i,vertex)
      clip.set(vertex.x,vertex.y,vertex.z,1).applyMatrix4(matrix)
      // Changing zoom cannot rescue geometry crossing the camera plane.
      if(clip.w<=0||clip.w+shift.w<=0)continue
      minW=Math.min(minW,clip.w)
      start=Math.max(start,Math.abs(clip.x)/clip.w,Math.abs(clip.y)/clip.w)
      clip.add(shift)
      end=Math.max(end,Math.abs(clip.x)/clip.w,Math.abs(clip.y)/clip.w)
    }
  })
  // For perspective, a receding point travels faster in screen space at
  // first. Bound that progress using the nearest vertex. Orthographic w=1.
  const depthGain=Math.max(0,shift.w/minW)
  return (time:number)=>{
    if(start===1&&end===1)return
    const t=elapsed>=motion.seconds?1:T.MathUtils.clamp((time-elapsed)/(motion.seconds-elapsed),0,1)
    const progress=t*(1+depthGain)/(1+t*depthGain)
    const extent=start+Math.max(0,end-start)*progress
    // The input zoom limits apply to gestures, not to the locked presentation.
    const next=zoom/extent
    if(next<camera.zoom){
      camera.zoom=next
      camera.updateProjectionMatrix()
    }
  }
}

export function bindView(stage:Stage,sim:Sim,bodies:T.Object3D[],visuals:T.Object3D[],
                         shadows:T.Object3D[]=[],targets:PartTarget[]=[]) {
  const {gl,scene}=stage
  const ray=new T.Raycaster()
  const viewPoint=new T.Vector3()
  const moving:T.Object3D[]=[]
  scene.traverse(node=>{if(node.userData.flutter)moving.push(node)})
  const roots=new Map<T.Object3D,Item>(bodies.map((b,i)=>[b,sim.items[i]]))
  const parts=new Map(targets.map(p=>[p.node,p]))
  const partOwners=new Map(sim.items.map(item=>[item.s.id,item]))
  // Legacy art without a framing profile still needs the last painted
  // projection for part input. Orbit updates can precede the next render.
  const partBasis=targets.length&&!stage.framing?new T.Matrix4():undefined
  let paintedRect:number[]|undefined,highlighted:PartTarget|undefined,projected:PartProjections|undefined
  // Observe builds sample the center and four edges per control. Reuse
  // immutable samples only while the complete painted pick scene is stable.
  // Keep the cache local to this stage and never reuse a player input ray.
  const samples: {node:T.Object3D,matrix:T.Matrix4,visible:boolean}[]=[]
  const materials=new Set<T.Material>()
  if(import.meta.env.MODE==='observe'&&targets.length)for(const root of visuals)root.traverse(node=>{
    samples.push({node,matrix:new T.Matrix4(),visible:false})
    if(node instanceof T.Mesh)for(const material of [node.material].flat())materials.add(material)
  })
  let previous:string|undefined
  function refreshPoints(){
    let changed=false
    for(const sample of samples){
      const {node}=sample
      if(sample.visible!==node.visible||!sample.matrix.equals(node.matrixWorld)){
        sample.visible=node.visible
        sample.matrix.copy(node.matrixWorld)
        changed=true
      }
    }
    const {camera}=stage
    const key=JSON.stringify([pixels(),innerWidth,innerHeight,camera.projectionMatrix.elements,
      camera.matrixWorldInverse.elements,camera.near,camera.far,bodies.map(b=>b.visible),
      [...materials].map(m=>[m.visible,m.transparent,m.opacity,m.alphaTest,m.side]),
      targets.map(t=>{
        const state=sim.controls.get(t.objectId,t.part)
        return [t===highlighted,partOwners.get(t.objectId)?.locked,state?.q,state?.committed,
          state?.enabled,state?.active,state?.activations,t.visualQ,t.lamp?.ratio,
          [...t.lamps].map(m=>m.emissive.getHex())]
      })])
    if(changed||key!==previous)projected=undefined
    previous=key
  }
  const lights=bodies.map((body,i)=>{
    const lamps=new Map<T.MeshStandardMaterial,T.Color>()
    const toggle=sim.items[i].s.behaviors?.some(b=>b.type==='click' && b.action==='toggle')
    body.traverse(node=>{
      if(node instanceof T.Mesh) for(const m of [node.material].flat())
        if(m instanceof T.MeshStandardMaterial) lamps.set(m,m.emissive.clone())
    })
    return {lamps,toggle}
  })
  const viewport=()=>gl?.domElement?.getBoundingClientRect()??{left:0,top:0,width:innerWidth,height:innerHeight}
  const painted=stage.framing?(stage.painted??paintedCamera()):undefined
  function drawable(){
    if(!painted||stage.refresh?.()!==false)return true
    painted.invalidate()
    return false
  }
  const checkEye=stage.framing?eyeClearance(sim,stage.framing.sweep,visuals.filter(root=>{
    for(let node:T.Object3D|null=root;node;node=node.parent){
      const owner=roots.get(node)
      if(owner)return owner.s.physics?.type==='fixed'
    }
    return true
  })):undefined
  function pixels(){
    const {left,top,width,height}=viewport()
    return [left,top,width,height,globalThis.devicePixelRatio??1]
  }
  function viewReady(){
    if(painted)return painted.ready(stage.camera,viewport(),stage.framing?.revision)
    if(!partBasis)return true
    const rect=pixels()
    if(!paintedRect||!rect[2]||!rect[3]||rect.some((n,i)=>n!==paintedRect![i])){
      paintedRect=undefined
      return false
    }
    return partBasis.equals(new T.Matrix4().multiplyMatrices(stage.camera.projectionMatrix,stage.camera.matrixWorldInverse))
  }
  const hasFrame=()=>painted?.hasFrame()??true
  const projector=()=>clipProjector(new T.Matrix4().multiplyMatrices(
    stage.camera.projectionMatrix,stage.camera.matrixWorldInverse),viewport())
  function aim(point:{clientX:number,clientY:number}){
    const {left,top,width,height}=viewport()
    ray.setFromCamera(new T.Vector2((point.clientX-left)*2/(width||1)-1,1-(point.clientY-top)*2/(height||1)),stage.camera)
    return ray.ray
  }
  // Use the visible line through the actual contact, not the object's centre.
  // In perspective, parallel rails need not share a screen direction.
  function railDirection(contact:T.Vector3,axis:0|2){
    const step=new T.Vector3().setComponent(axis,1)
    const line=projector().line(contact.clone().sub(step),contact.clone().add(step))
    if(!line)return
    const [[x0,y0],[x1,y1]]=line
    const direction=new T.Vector2(x1-x0,y1-y0)
    if(direction.lengthSq()>1e-12)return direction.normalize()
  }
  function partBasisAt(target:PartTarget,contact:T.Vector3){
    const project=projector(),{axis,axisDirection,pivot}=partDirection(target,project,contact)
    const {width,height}=viewport(),center=project.point(pivot)
    const facing=center?-axis.dot(aim({clientX:center[0],clientY:center[1]}).direction):0
    return {pivot:center,axisDirection,facing,shortSide:Math.min(width,height)}
  }
  function drawn(hit:T.Intersection){
    const {camera}=stage
    // Raycaster measures along the ray, clipping uses camera depth.
    const depth=-viewPoint.copy(hit.point).applyMatrix4(camera.matrixWorldInverse).z
    if(depth<camera.near||depth>camera.far)return false
    if(hit.object instanceof T.Mesh){
      const materials=hit.object.material
      const material=Array.isArray(materials)?materials[hit.face?.materialIndex??0]:materials
      if(!material?.visible||material.transparent&&material.opacity===0||material.opacity<material.alphaTest)return false
    }
    for(let node:T.Object3D|null=hit.object;node;node=node.parent)if(!node.visible)return false
    return true
  }
  function pick(point:{clientX:number,clientY:number},out?:T.Vector3,record?:(ray:PickEvidence)=>void,
                surface?:(value:Surface)=>void){
    const {camera}=stage
    if((stage.framing||parts.size)&&(!viewReady()||!inView(point.clientX,point.clientY)))return
    aim(point)
    // Observe the very same sorted intersections used by the player. Keep
    // the first visible surface per owner, including unbound scenery (null).
    const inspect=import.meta.env.MODE==='observe'&&record
    const hits:PickEvidence['hits']|undefined=inspect?[]:undefined
    if(inspect&&hits){
      const {left,top,width,height}=viewport()
      const matrix=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).toArray()
      inspect({origin:ray.ray.origin.toArray(),direction:ray.ray.direction.toArray(),
        projection:{matrix,left,top,width,height},hits})
    }
    let first:Item|undefined
    // A visible foreground decoration blocks selection. Hidden/dead items do not.
    for(const hit of ray.intersectObjects(visuals,true)){
      if(!drawn(hit))continue
      let node:T.Object3D|null=hit.object
      let selected:Item|undefined,target:PartTarget|undefined
      while(node?.visible) {
        target??=parts.get(node)
        selected=roots.get(node)??selected
        node=node.parent
      }
      if(!node){
        if(!hits?.length){
          surface?.({target,mesh:hit.object.name,faceIndex:hit.faceIndex??null,distance:hit.distance,
            background:!selected&&hit.object.parent===scene&&hit.object.userData.background===true})
          if(selected&&out)out.copy(hit.point)
          if(!hits)return selected
          first=selected
        }
        const id=selected?.s.id??null
        if(!hits.some(h=>h.id===id&&h.part===(target?.part??(parts.size?null:undefined))))
          hits.push({id,distance:hit.distance,point:hit.point.toArray(),
            ...(parts.size?{part:target?.part??null,partId:target?.partId??null,mesh:hit.object.name,
              nodePath:target?.descriptor.path??null,faceIndex:hit.faceIndex??null}:{})})
      }
    }
    return first
  }
  // A small key can descend clear of a stationary fingertip. Only a key
  // acquired on down may use its exact rest surface to qualify a release.
  // Never change the live scene or override a nearer first intersection.
  function releaseAtRest(target:PartTarget,point:{clientX:number,clientY:number},initial:number,nearest:number){
    if(!target.motion||!viewReady()||!inView(point.clientX,point.clientY))return false
    const center=partDirection(target,projector()).center
    if(!center)return false
    let visible=false
    pick({clientX:center[0],clientY:center[1]},undefined,undefined,s=>{visible=s.target===target})
    if(!visible)return false
    const rest=target.node.clone(true)
    rest.matrixAutoUpdate=false
    rest.matrix.copy(target.motion.at(initial))
    if(target.node.parent)rest.matrix.premultiply(target.node.parent.matrixWorld)
    rest.updateMatrixWorld(true)
    aim(point)
    const hit=ray.intersectObject(rest,true).find(drawn)
    return !!hit&&hit.distance<nearest
  }
  // The physical pose is frozen during a translation-only presentation.
  // Measure all mesh vertices once, including offsets and local scales in the GLB.
  let offsets:T.Box3|undefined
  let framing:{width:number,height:number,apply:(time:number)=>void}|undefined
  let presentation:{camera:Stage['camera'],revision:number,motion:Motion,plan:ReturnType<typeof presentationLens>}|undefined
  let guide:CarryGuide|null=null
  let anchor:{item:Item,local:T.Vector3}|undefined
  function setAnchor(item?:Item,point?:T.Vector3){
    anchor=item&&point?{item,local:bodies[sim.items.indexOf(item)].worldToLocal(point.clone())}:undefined
    // A pause can cancel the gesture and suspend all future render calls.
    if(!anchor&&guide){
      guide=null
      stage.overlay?.(null,gl.domElement.getBoundingClientRect(),projector(),false)
    }
  }
  const supports:Record<string,NonNullable<ReturnType<typeof below>>>=Object.create(null)
  const owners=new Map<number,string>()
  for(const o of sim.items) for(const c of o.colliders??[]) owners.set(c.handle,o.s.id)
  const opacity=shadows.map(s=>s instanceof T.Mesh ? s.material.opacity:0)
  // Art models already cast real shadows. Add a small landing marker under the
  // held body so its vertical projection is visible from oblique angles.
  const marker=new T.Mesh(new T.RingGeometry(.84,1,48),
    new T.MeshBasicMaterial({color:0x177769,side:T.DoubleSide,transparent:true,opacity:.72,depthWrite:false}))
  marker.rotation.x=-Math.PI/2
  marker.visible=false
  scene.add(marker)
  function render(motion?:Motion,elapsed=0,pressed?:Item,carryPointer?:{clientX:number,clientY:number,suspended?:boolean},
                  activePart?:PartTarget,outputs?:Reading[]){
    if(!drawable())return
    const {camera}=stage
    let gripVisible=false
    const previousGuide=guide
    guide=null
    marker.visible=false
    for(const node of moving){
      const {start,amplitude}=node.userData.flutter
      node.rotation.z=start+amplitude*Math.sin(sim.tick*.63)
    }
    sim.items.forEach((o,i)=>{
      const body=bodies[i],p=o.body.translation()
      body.visible=o.alive && o.body.isEnabled()
      body.position.copy(motion?.target===o.s.id ? lerpPosition(p,motion,elapsed) : p)
      body.quaternion.copy(o.body.rotation())
      const shadow=shadows[i]
      const carrying=body.visible&&o.dragging&&o.drag?.liftMode==='vertical'&&carryPointer
      const landing=carrying?predictLanding(sim,o,owners):null
      if(carrying&&anchor?.item===o){
        const world=body.localToWorld(anchor.local.clone())
        gripVisible=!!projector().point(world)
        guide={id:o.s.id,pointer:[carrying.clientX,carrying.clientY],unstable:landing?.unstable??false,
          grip:toScreen(world),landing,
          state:carrying.suspended?'suspended':sim.canPlace(o)?'snap':sim.carryBlocked(o)||!landing?'blocked':'clear'}
      }
      const support=carrying?landing:body.visible&&(o.dragging||shadow&&o.s.physics.type!=='fixed')?below(sim,o,owners):null
      if(support) supports[o.s.id]=support
      else delete supports[o.s.id]
      if(shadow){
        shadow.visible=body.visible&&!!support
        if(support){
          const lift=Math.min(support.gap,3)
          shadow.position.set(body.position.x+.07,support.y+.009,body.position.z+.07)
          shadow.scale.setScalar(1+lift*.12)
          if(shadow instanceof T.Mesh) shadow.material.opacity=opacity[i]/(1+lift)
        }
      }
      if(!carrying&&o.dragging&&support&&support.gap>.05){
        marker.position.set(p.x,support.y+.042,p.z)
        marker.scale.setScalar(T.MathUtils.clamp(o.size[0]*.36,.12,.38))
        marker.visible=true
      }
      const {lamps,toggle}=lights[i]
      for(const [material,base] of lamps){
        material.emissive.copy(base)
        if(toggle) material.emissive.setHex(o.on?0xffbc43:0)
        if(o.dragging||pressed===o&&!activePart||activePart?.lamps.has(material)) material.emissive.addScalar(.16)
      }
    })
    // Each local pose is rebuilt from its calibrated rest. Three applies
    // ancestors in scene order in the following world-matrix update.
    for(const target of targets)if(target.motion){
      const state=sim.controls.get(target.objectId,target.part)
      if(!state)continue
      target.visualQ=displayedPosition(state,elapsed)
      target.motion.apply(target.visualQ)
      const lamp=outputs?.find(row=>row.type==='indicator'&&row.mode==='lamp'&&
        row.object===target.objectId&&row.control===state.spec.id)
      if(lamp?.type==='indicator'){
        const color=lamp.color!,ratio=lamp.ratio
        target.lamp={color,ratio}
        const emission=new T.Color(color).multiplyScalar(ratio)
        for(const material of target.lamps)material.emissive.add(emission)
      }else target.lamp=undefined
    }
    const lens=stage.framing?.read()
    if(lens){
      let previous=0
      if(presentation&&(presentation.revision!==lens.revision||presentation.motion!==motion)){
        if(presentation.motion===motion&&presentation.camera===camera)previous=presentation.plan.extra
        presentation.plan.restore(presentation.revision!==lens.revision)
        presentation=undefined
      }
      if(motion){
        if(!presentation){
          const body=bodies[sim.items.findIndex(o=>o.s.id===motion.target)]
          const plan=presentationLens(camera,lens,body,motion,elapsed,previous)
          checkEye!(camera,lens.radius,plan.retreat)
          presentation={camera,revision:lens.revision,motion,plan}
        }
        presentation.plan.apply(elapsed)
      }else checkEye!(camera,lens.radius)
    }else if(motion&&stage.orbit){
      const {width,height}=viewport()
      if(!framing||width!==framing.width||height!==framing.height){
        const body=bodies[sim.items.findIndex(o=>o.s.id===motion.target)]
        framing={width,height,apply:frameMotion(camera,body,motion,elapsed)}
      }
      framing.apply(elapsed)
    }
    gl.render(scene,camera)
    highlighted=activePart
    if(import.meta.env.MODE==='observe'&&targets.length)refreshPoints()
    if(partBasis){
      partBasis.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
      paintedRect=pixels()
    }
    if(lens)painted!.record(camera,viewport(),sim.tick,lens,presentation?.plan.factor??1)
    if(stage.overlay&&(guide||previousGuide))stage.overlay(guide,gl.domElement.getBoundingClientRect(),projector(),gripVisible)
    if(motion && (motion.finish || import.meta.env.MODE==='observe')){
      const body=bodies[sim.items.findIndex(o=>o.s.id===motion.target)]
      if(!body.visible && motion.finish) throw Error('/onWin/0/motion/target 演出对象不可见')
      offsets??=new T.Box3().setFromObject(body,true).translate(body.position.clone().negate())
      const box=offsets.clone().translate(body.position)
      if(motion.finish && (elapsed===0 || elapsed>=motion.seconds)) checkPassage(box,motion.finish,elapsed===0)
      if(import.meta.env.MODE==='observe') return {position:body.position.toArray(),
        bounds:{min:box.min.toArray(),max:box.max.toArray()}}
    }
  }
  function toScreen(position:T.Vector3):[number,number]{
    const p=position.clone().project(stage.camera)
    const {left,top,width,height}=viewport()
    // Keep the historical tuple shape while preventing a point outside the
    // depth interval from being mistaken for a visible centre.
    if(stage.framing&&(!(p.z>=-1&&p.z<=1)||!Number.isFinite(p.x)||!Number.isFinite(p.y)))
      return [left-1,top-1]
    return [left+(p.x+1)*width/2,top+(1-p.y)*height/2]
  }
  function inView(x:number,y:number){
    const {left,top,width,height}=viewport()
    return x>=left&&y>=top&&x<left+width&&y<top+height&&x>=0&&y>=0&&x<innerWidth&&y<innerHeight
  }
  const project=(body:T.Object3D)=>toScreen(body.position)
  function partPoints():PartProjections{
    const ready=viewReady()
    if(ready&&projected)return projected
    const rows:PartProjections=Object.create(null),project=projector()
    function hit(clientX:number,clientY:number){
      let found:PartTarget|undefined
      pick({clientX,clientY},undefined,undefined,surface=>{found=surface.target})
      return found
    }
    for(const p of targets){
      const object=rows[p.objectId]??=Object.create(null)
      const state=sim.controls.get(p.objectId,p.part)
      object[p.part]=partProjection(p,project,ready,hit,!!partOwners.get(p.objectId)?.locked||
        state?.enabled===false||state?.spec.driver==='link',p===highlighted,state)
    }
    if(ready)projected=rows
    return rows
  }
  function observe(){
    const {camera}=stage
    const screen:Record<string,number[]>=Object.create(null)
    const visible:Record<string,boolean>=Object.create(null)
    const rendered:Record<string,{position:number[],emissive:number[],colors:number[],intensity:number[],scale:number[]}>=Object.create(null)
    bodies.forEach((body,i)=>{
      const o=sim.items[i],id=o.s.id
      const [x,y]=screen[id]=project(body)
      visible[id]=body.visible&&inView(x,y)&&pick({clientX:x,clientY:y})===o
      const materials=Array.from(lights[i].lamps.keys())
      rendered[id]={position:body.position.toArray(),emissive:materials.map(m=>m.emissive.getHex()),
        intensity:materials.map(m=>m.emissiveIntensity),scale:body.scale.toArray(),
        colors:materials.map(m=>m.color.getHex())}
    })
    const matrix=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).toArray()
    const world=anchor&&bodies[sim.items.indexOf(anchor.item)].localToWorld(anchor.local.clone())
    const grab=anchor&&world?{id:anchor.item.s.id,local:anchor.local.toArray(),world:world.toArray(),screen:toScreen(world)}:null
    const {left,top,width,height}=viewport()
    return {frames:sim.frames,width:stage.scale()*(presentation?.plan.factor??1),screen,visible,visuals:rendered,guide,
      ...(parts.size?{parts:partPoints()}:{}),
      ...(painted?{framing:painted.sample(),viewReady:viewReady()}:{}),
      orbit:stage.orbit?.read()??null,grab,supports,
      projection:{matrix,left,top,width,height},
      resources:{...gl.info.memory,bodies:sim.world.bodies.len(),colliders:sim.world.colliders.len()}}
  }
  function center(item:Item){
    const [x,y]=project(bodies[sim.items.indexOf(item)])
    return {center:[x,y],visible:inView(x,y)&&pick({clientX:x,clientY:y})===item}
  }
  return {aim,railDirection,pick,render,orbit:stage.orbit,framing:stage.framing,viewReady,drawable,hasFrame,setAnchor,get guide(){return guide},
    hasParts:parts.size>0,partBasisAt,releaseAtRest,
    ...(import.meta.env.MODE==='observe'&&parts.size?{partPoints}:{}),
    ...(import.meta.env.MODE==='observe'?{observe,center,visualSource:()=>({stage,bodies,visuals})}:{})}
}
