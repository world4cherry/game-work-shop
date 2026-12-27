import {readFileSync} from 'node:fs'
import {afterEach,beforeAll,expect,it,vi} from 'vitest'
import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import R from '@dimforge/rapier3d-compat'
import {partRecord} from '../contracts/parts'
import {simulate,type Level} from '../engine/world'
import {bindView,disposeTrees,type PickEvidence} from './stage'
import {bindParts,partRoutes,type PartTarget,type Surface} from './part-targets'
import {controls} from './input'
import {orbitCamera} from './orbit'
import {clipProjector} from './clip'
import {partProjection} from './part-targets'
import {labelPositions} from './debug-view'

it('P1 keeps adjacent two-instance overlay labels off each other and the projected controls',()=>{
  for(const [width,height] of [[390,844],[360,800],[430,932],[1280,720]]){
    const marks=[.32,.71].flatMap(x=>[.47,.51].map(y=>({x:width*x,y:height*y,width:175})))
    const boxes=labelPositions(marks,width,height)
    for(const box of boxes){
      expect(box).not.toBeNull()
      const {left,top,width:w}=box!
      expect(boxes.filter(b=>b&&left<b.left+b.width&&b.left<left+w&&top<b.top+20&&b.top<top+20)).toHaveLength(1)
      expect(marks.some(m=>m.x+22>left&&m.x-22<left+w&&m.y+22>top&&m.y-22<top+20)).toBe(false)
    }
  }
})

const door=partRecord('cozy-home/doorbell@1')!
const observe=import.meta.env.MODE==='observe'
type Pixel=[number,number]
const cleanup:(()=>void)[]=[]
beforeAll(async()=>{await R.init()})
afterEach(()=>{
  cleanup.splice(0).forEach(fn=>fn())
  vi.unstubAllGlobals()
})

async function load(row:typeof door){
  // The GLB and Three node graph are real. Node does not need to decode
  // texture pixels to evaluate mesh ownership, intersections or projections.
  vi.stubGlobal('self',globalThis)
  vi.stubGlobal('createImageBitmap',async()=>({width:1,height:1}))
  const bytes=readFileSync('../art-review/catalog/objects/'+row.sha256+'.glb')
  const {scene,parser}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'')
  cleanup.push(()=>disposeTrees([scene]))
  return {scene,routes:partRoutes(scene,parser.associations)}
}

it('P1 resolves verified GLB routes on cloned scenes without using display names',async()=>{
  for(const id of [door.id,'cozy-home/oven@1','cozy-home/spray-bottle@1','cozy-home/thermostat@1',
    'cozy-bathroom/pump-bottle@1','nvidia-simready/appliance-radio-old-a01@1']){
    const row=partRecord(id)!,{scene,routes}=await load(row)
    const model=scene.clone(true)
    model.traverse(n=>{n.name='same'})
    const drivers=row.parts.filter(p=>p.status==='verified'&&p.access==='drive')
    const bindings=Object.fromEntries(drivers.map((p,i)=>['role'+i,p.partId]))
    const parts=bindParts(model,routes,row,'fixture',bindings)
    expect(parts).toHaveLength(drivers.length)
    for(const target of parts){
      expect(target.node.position.toArray()).toEqual(target.descriptor.rest)
      expect(target.lamps.size).toBeGreaterThan(0)
    }
    expect(()=>bindParts(model,new Map(),row,'fixture',bindings)).toThrow('E_PART_NODE')
  }
})

async function fixture(perspective=false){
  const template=await load(door)
  const width=800,height=600
  vi.stubGlobal('innerWidth',width);vi.stubGlobal('innerHeight',height)
  vi.stubGlobal('window',Object.assign(new EventTarget(),{performance}))
  const doc=Object.assign(new EventTarget(),{hidden:false})
  vi.stubGlobal('document',doc)
  const captures=new Set<number>()
  const rect={left:0,top:0,width,height}
  const canvas=Object.assign(new EventTarget(),{
    setPointerCapture:(id:number)=>captures.add(id),releasePointerCapture:(id:number)=>captures.delete(id),
    hasPointerCapture:(id:number)=>captures.has(id),getBoundingClientRect:()=>rect
  }) as unknown as HTMLCanvasElement
  const abort=new AbortController()
  const camera=perspective?new T.PerspectiveCamera(30,4/3,.1,60):new T.OrthographicCamera(-2,2,1.5,-1.5,.1,60)
  camera.position.set(0,1,5.6)
  const orbit=orbitCamera(camera,new T.Vector3(0,1,0),{minPitch:0})
  const level:Level={schemaVersion:1,id:'probe',revision:1,seed:2,scene:{template:'studio@1',gravity:[0,-9.81,0]},
    objects:['first','second'].map((id,i)=>({id,prefab:'box@1',size:[1.1,1.95,.7],
      position:[i?.72:-.72,1,0],physics:{type:'kinematic'},behaviors:[{type:'drag',plane:'XZ'}]})),
    zones:[],winCondition:{type:'compare',property:'x',target:'first',op:'>',value:4},onWin:[{type:'showSuccess'}]}
  const sim=simulate(level),scene=new T.Scene()
  const targets:PartTarget[]=[]
  const bodies=sim.items.map(item=>{
    const body=new T.Group(),model=template.scene.clone(true)
    model.traverse(n=>{
      if(n instanceof T.Mesh)n.material=Array.isArray(n.material)?n.material.map(m=>m.clone()):n.material.clone()
    })
    targets.push(...bindParts(model,template.routes,door,item.s.id,{top:'upper',bottom:'lower'}))
    model.position.y=-.94;model.scale.setScalar(5.5)
    body.add(model);scene.add(body)
    return body
  })
  const glass=new T.Mesh(new T.BoxGeometry(.6,.6,.02),new T.MeshStandardMaterial({transparent:true,opacity:.3}))
  glass.visible=false
  scene.add(glass)
  const stage={camera,scene,orbit,gl:{domElement:canvas,render:()=>scene.updateMatrixWorld(),info:{memory:{}}},scale:()=>200}
  const ui=bindView(stage as unknown as Parameters<typeof bindView>[0],sim,bodies,[...bodies,glass],[],targets)
  const effects={play:vi.fn(),burst:vi.fn()} as unknown as Parameters<typeof controls>[4]
  const input=controls(canvas,abort.signal,sim,ui,effects,()=>false)
  const render=()=>ui.render(undefined,0,input.pressed,undefined,input.activePart)
  render()
  const send=(type:string,[clientX,clientY]:Pixel,id=1,pointerType='touch')=>{
    canvas.dispatchEvent(Object.assign(new Event(type),{clientX,clientY,pointerId:id,pointerType,isPrimary:id===1,button:0}))
  }
  const pick=([clientX,clientY]:Pixel)=>{
    let surface:Surface|undefined,ray:PickEvidence|undefined
    const item=ui.pick({clientX,clientY},undefined,r=>{ray=r},s=>{surface=s})
    return {item,surface,ray}
  }
  const world=(index:number)=>new T.Vector3(0,0,.006500002).applyMatrix4(targets[index].node.matrixWorld)
  function pixel(index:number):Pixel{
    const v=world(index).project(camera)
    return [rect.left+width*(1+v.x)/2,rect.top+height*(1-v.y)/2]
  }
  cleanup.push(()=>{abort.abort();disposeTrees([scene]);sim.dispose()})
  return {canvas,abort,rect,captures,doc,camera,orbit,sim,glass,bodies,targets,ui,input,render,send,pick,world,pixel}
}

it.each(['mouse','touch'])('P1 captures a role on one clone across other roles and instances with %s',async pointerType=>{
  const {input,send,pixel,targets,captures,render,sim}=await fixture()
  send('pointerdown',pixel(0),1,pointerType)
  expect(input.capture).toMatchObject({objectId:'first',part:'top',partId:'upper',pointerId:1,moved:false})
  expect(captures.size).toBe(1)
  render()
  const light=(index:number)=>[...targets[index].lamps][0].emissive.r
  expect(light(0)).toBeGreaterThan(light(2))
  expect(light(1)).toEqual(light(3))
  send('pointermove',pixel(1),1,pointerType)
  send('pointermove',pixel(3),1,pointerType)
  expect(input.capture).toMatchObject({part:'top',moved:true})
  send('pointerup',[-80,300],1,pointerType)
  expect(input.capture).toBeNull()
  expect(input.lastPartEnd?.termination).toBe('pointerup')
  expect(captures.size).toBe(0)
  expect(sim.items.some(o=>o.dragging)).toBe(false)
  sim.step();render()
  expect(light(0)).toEqual(light(2))
  if(observe){
    expect(input.samples[1]).toMatchObject({type:'pointermove',hitPart:'bottom',capturedPart:'top',capturedId:'first'})
    expect(input.samples[2]).toMatchObject({hitId:'second',capturedId:'first',hitPartId:'lower',capturedPartId:'upper'})
    expect(input.samples[3]).toMatchObject({hitId:null,hitPart:null,capturedPart:'top',termination:'pointerup',tap:false})
    const frame=sim.frames.at(-1)!
    expect(frame.inputs).toEqual([])
    expect(frame.partInputs?.map(e=>e.seq)).toEqual([1,2,3,4])
    expect(frame.partInputs?.every(e=>e.gestureId===1&&e.part==='top')).toBe(true)
    sim.step()
    expect(sim.frames.at(-1)!.partInputs).toBeUndefined()
  }
})

it.each([false,true])('P1 obeys drawn glass, stale cameras and the previous visible surface in perspective=%s',async perspective=>{
  const {input,send,pick,pixel,world,render,glass,orbit,ui,targets,camera,rect}=await fixture(perspective)
  const point=pixel(0)
  const result=pick(point)
  expect(result.surface?.target).toBe(targets[0])
  if(observe){
    expect(result.ray!.hits[0]).toMatchObject({id:'first',part:'top',partId:'upper',nodePath:'/nodes/3/nodes/1'})
    const projected=ui.partPoints!().first.top
    expect(projected.visible).toBe(true)
    expect(projected.anchors.center).toEqual(projected.center)
    expect(Math.hypot(projected.center[0]-point[0],projected.center[1]-point[1])).toBeLessThan(1e-8)
  }
  const project=clipProjector(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse),rect)
  const info=partProjection(targets[0],project,true,()=>targets[0],false,false)
  if(!perspective)expect(info.axisDegraded).toBe(true)
  glass.position.copy(world(0));glass.position.z+=.3
  glass.visible=true;render()
  expect(pick(point).item).toBeUndefined()
  if(observe)expect(ui.partPoints!().first.top).toMatchObject({reason:'occluded',visible:false,anchors:{}})
  send('pointerdown',point)
  send('pointermove',[point[0]+100,point[1]])
  expect(input.capture).toBeNull()
  expect(orbit.read().yaw).toBe(0)
  glass.material.opacity=0;render()
  expect(pick(point).surface?.target).toBe(targets[0])
  send('pointerdown',point)
  orbit.rotate(45,50)
  expect(ui.viewReady()).toBe(false)
  expect(pick(point).item).toBeUndefined()
  if(observe)expect(ui.partPoints!().first.top.reason).toBe('stale')
  input.cancelStale()
  expect(input.lastPartEnd?.termination).toBe('stale')
  render()
  expect(pick(pixel(0)).surface?.target).toBe(targets[0])
  if(observe)expect(ui.partPoints!().first.top.axisDegraded).toBe(false)
  send('pointerdown',pixel(0))
  rect.left+=10
  input.cancelStale()
  expect(input.capture).toBeNull()
  expect(input.lastPartEnd?.termination).toBe('stale')
})

it.each(['blur','hidden','resize','orientation','pointercancel','lostpointercapture','abort','pause'] as const)(
  'P1 releases ownership once on %s and ignores late pointerup',async reason=>{
    const {input,captures,doc,send,pixel,abort}=await fixture()
    const point=pixel(0)
    send('pointerdown',point)
    if(reason==='hidden'){
      doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));doc.hidden=false
    }else if(reason==='abort')abort.abort()
    else if(reason==='pause')input.cancel(undefined,'pause')
    else if(reason==='pointercancel'||reason==='lostpointercapture')send(reason,point)
    else window.dispatchEvent(new Event(reason==='orientation'?'orientationchange':reason))
    send('pointerup',point)
    send('lostpointercapture',point)
    expect(captures.size).toBe(0)
    expect(input.capture).toBeNull()
    expect(input.gesture).toBe('idle')
    expect(input.lastPartEnd).toMatchObject({termination:reason,part:'top',gestureId:1})
    if(observe)expect(input.samples.filter(s=>s.termination).map(s=>s.termination)).toEqual([reason])
    if(reason!=='abort'){
      send('pointerdown',pixel(1))
      expect(input.capture).toMatchObject({part:'bottom',gestureId:2})
    }
  })

it('P1 cancels before handing two fingers to the camera without transferring the first grip',async()=>{
  const {input,send,pixel,captures,orbit}=await fixture()
  send('pointerdown',pixel(0))
  send('pointerdown',pixel(1),2)
  expect(input.lastPartEnd?.termination).toBe('secondary')
  expect(input.capture).toBeNull()
  expect([...captures]).toEqual([1,2])
  send('pointermove',[100,520],2)
  expect(orbit.read().zoom).not.toBe(1)
  send('pointerup',[100,520],2)
  send('pointerup',pixel(1))
  expect(captures.size).toBe(0)
  expect(input.capture).toBeNull()
  if(observe)expect(input.samples.filter(s=>s.gesture==='part').map(s=>s.type)).toEqual(['pointerdown','pointercancel'])
})

it('P1 marks locked surfaces, separates tap thresholds and never falls back to body or camera',async()=>{
  const {input,send,pixel,captures,sim,orbit}=await fixture()
  const point=pixel(0)
  sim.items[0].locked=true
  send('pointerdown',point)
  send('pointermove',pixel(1))
  expect(input.partNotice).toContain('锁定')
  expect(captures.size).toBe(0)
  expect(orbit.read().yaw).toBe(0)
  expect(sim.items[0].dragging).toBe(false)
  sim.items[0].locked=false
  for(const type of ['mouse','touch']){
    send('pointerdown',point,1,type)
    send('pointermove',[point[0]+6,point[1]],1,type)
    expect(input.capture?.moved).toBe(type==='mouse')
    send('pointerup',point,1,type)
    if(observe)expect(input.samples.at(-1)?.tap).toBe(type==='touch')
  }
  send('pointerdown',point)
  sim.items[0].locked=true
  input.sync()
  expect(input.capture).toBeNull()
  expect(input.lastPartEnd?.termination).toBe('locked')
})
