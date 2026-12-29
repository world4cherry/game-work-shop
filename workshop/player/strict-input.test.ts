import {readFileSync} from 'node:fs'
import {afterEach,expect,it,vi} from 'vitest'
import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {partRecord} from '../contracts/parts'
import {createControls} from '../engine/controls'
import type {Control,Spec} from '../engine/types'
import type {Sim} from '../engine/world'
import {controlFeedback} from './feedback'
import {controls} from './input'
import {bindParts,partRoutes} from './part-targets'
import {bindView,disposeTrees} from './stage'

type Pixel=[number,number]
const observe=import.meta.env.MODE==='observe'
const cleanup:(()=>void)[]=[]
afterEach(()=>{
  for(const fn of cleanup.splice(0))fn()
  vi.unstubAllGlobals()
})

// Read the actual asset. The web renderer would update the same matrices
// before drawing. No image decoding or GPU is needed to intersect its faces.
async function device(asset:string,bindings:Record<string,string>,specs:Control[],span:number,
                      eye:number[],perspective=false,pointerType='mouse'){
  vi.stubGlobal('self',globalThis)
  vi.stubGlobal('createImageBitmap',async()=>({width:1,height:1}))
  vi.stubGlobal('innerWidth',800)
  vi.stubGlobal('innerHeight',600)
  vi.stubGlobal('window',new EventTarget())
  const doc=Object.assign(new EventTarget(),{hidden:false})
  vi.stubGlobal('document',doc)
  const record=partRecord(asset)!
  const bytes=readFileSync('../art-review/catalog/objects/'+record.sha256+'.glb')
  const {scene:model,parser}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'')
  // Match gallery's broad phase for thin parts on a dense body mesh.
  model.traverse(node=>{if(node instanceof T.Mesh)node.geometry.computeBoundingBox()})
  const targets=bindParts(model,partRoutes(model,parser.associations),record,'body',bindings,specs)
  const s:Spec={id:'body',prefab:'box@1',position:[0,0,0],physics:{type:'fixed'},controls:specs}
  const machine=createControls({objects:[s]})
  const body={isEnabled:()=>true,translation:()=>new T.Vector3(),rotation:()=>new T.Quaternion()}
  const sim={items:[{s,alive:true,body}],controls:machine,tick:0,hold:{events:0}} as unknown as Sim
  const scene=new T.Scene(),root=new T.Group()
  root.add(model)
  scene.add(root)
  scene.updateMatrixWorld(true)
  const zero=new Map(targets.map(t=>[t.part,t.node.matrixWorld.clone()]))
  const screen=new T.Mesh(new T.BoxGeometry(.006,.006,.006),new T.MeshStandardMaterial())
  screen.visible=false
  scene.add(screen)
  const cover=screen.clone()
  targets[0].node.add(cover)
  const camera=perspective?new T.PerspectiveCamera(30,4/3,.01,10):
    new T.OrthographicCamera(-span/2,span/2,span*3/8,-span*3/8,.01,10)
  const focus=specs.length===1?targets[0].node.getWorldPosition(new T.Vector3()):new T.Vector3(0,.24,0)
  function look(from:number[]){
    camera.position.fromArray(from).setLength(perspective?span*3/8/Math.tan(Math.PI/12):2).add(focus)
    camera.lookAt(focus)
    camera.updateMatrixWorld()
  }
  look(eye)
  const pointers=new Set<number>(),session=new AbortController()
  const rect={left:0,top:0,width:800,height:600}
  const canvas=Object.assign(new EventTarget(),{getBoundingClientRect:()=>rect,
    setPointerCapture:(id:number)=>pointers.add(id),hasPointerCapture:(id:number)=>pointers.has(id),
    releasePointerCapture:(id:number)=>pointers.delete(id)
  }) as unknown as HTMLCanvasElement
  const stage={scene,camera,gl:{domElement:canvas,render:()=>scene.updateMatrixWorld(true),info:{memory:{}}},scale:()=>1}
  const ui=bindView(stage as unknown as Parameters<typeof bindView>[0],sim,[root],[root,screen],[],targets)
  const input=controls(canvas,session.signal,sim,ui,{} as Parameters<typeof controls>[4],()=>false)
  const paint=()=>ui.render(undefined,0,input.pressed,undefined,input.activePart)
  const send=(type:string,[clientX,clientY]:Pixel)=>canvas.dispatchEvent(Object.assign(new Event(type),{
    pointerId:1,isPrimary:true,button:0,pointerType,clientX,clientY}))
  const state=(part:string)=>machine.get('body',part)!
  const points=(part:string)=>ui.partPoints!().body[part]
  function pixel(world:T.Vector3):Pixel{
    const p=world.clone().project(camera)
    return [400*(1+p.x),300*(1-p.y)]
  }
  // Use an absolute zero pose, never a current observed pose, for a path.
  function world(part:string,local:number[],degrees=0){
    const joint=targets.find(t=>t.part===part)!.descriptor.joint!
    return new T.Vector3().fromArray(local).applyAxisAngle(new T.Vector3().fromArray(joint.axis),
      degrees*Math.PI/180).applyMatrix4(zero.get(part)!)
  }
  cleanup.push(()=>{session.abort();machine.dispose();disposeTrees([scene])})
  paint()
  return {world,pixel,screen,cover,targets,paint,look,send,state,points,doc,rect,input,pointers,root,camera}
}

const dial:Control={id:'temp',part:'knob',type:'rotate',initial:0,min:-90,max:90,
  strict:true,gesture:'arcDrag',partProfile:'thermostat-dial@1'}
const rim=[.03281,.00488,.0259999987]
const thermostat=()=>device('cozy-home/thermostat@1',{knob:'dial'},[dial],.16,[0,0,1])

it('rejects the hollow ring centre and stale poses without capture and never converts a through-centre move to rotation',async()=>{
  const {input,send,world,pixel,state,paint,points}=await thermostat()
  const cap=state('knob'),at=(q:number)=>pixel(world('knob',rim,q))
  const center=pixel(world('knob',[0,0,rim[2]]))
  send('pointerdown',center)
  // This model is a ring. The middle belongs to the stationary housing.
  if(observe)expect(input.samples.at(-1)?.ray?.hits[0]).toMatchObject({id:'body',part:null})
  expect(input.capture).toBeNull()
  expect(cap.active).toBe(false)
  send('pointerup',center)
  send('pointerdown',at(0))
  send('pointermove',at(180))
  expect(input.capture).toMatchObject({dragIssue:'crossing',fallback:false})
  expect(cap.q).toBe(0)
  send('pointermove',center)
  send('pointermove',at(0))
  expect(cap.q).toBe(0)
  if(observe)expect(input.samples.slice(-3).map(s=>[s.dragIssue,s.deltaRatio])).toEqual([
    ['crossing',0],['center',0],['rebase',0]])
  send('pointermove',at(65))
  send('pointermove',at(115))
  expect(cap.q).toBe(90)
  send('pointerup',at(114))
  expect(cap.committed).toBeCloseTo(89,8)
  if(observe)expect(points('knob').surfaces!.rim!.reason).toBe('stale')
  send('pointerdown',at(0))
  expect(input.capture).toBeNull()
  paint()
  send('pointerdown',at(89))
  expect(input.capture?.controlId).toBe('temp')
})

it('separates the old surface and rim, including foreground and same-owner occlusion and repicking',async()=>{
  const {screen,cover,targets,world,pixel,send,look,input,paint,points}=await thermostat()
  const target=targets[0],anchor=world('knob',rim)
  const old=world('knob',target.descriptor.anchor!.point)
  screen.position.copy(anchor).add(new T.Vector3(0,0,.025))
  screen.visible=true
  paint()
  if(observe){
    expect(points('knob').visible).toBe(true)
    expect(points('knob').anchors.rim).toBeUndefined()
    expect(points('knob').surfaces!.rim!.reason).toBe('occluded')
  }
  send('pointerdown',pixel(anchor))
  expect(input.capture).toBeNull()
  expect(input.partNotice).toContain('挡')
  send('pointerup',pixel(anchor))
  // Even the same named owner in front of the marked surface blocks it.
  cover.position.copy(target.node.worldToLocal(screen.position.clone()))
  cover.visible=true
  screen.position.copy(old).add(new T.Vector3(0,0,.025))
  paint()
  if(observe)expect(points('knob').surfaces!.rim!.visible).toBe(false)
  cover.visible=false
  paint()
  if(observe){
    const p=points('knob')
    expect(p.visible).toBe(false)
    expect(p.anchors.rim).toEqual(pixel(anchor))
    expect(p.anchors.center).toBeUndefined()
  }
  look([.1,.12,1])
  if(observe)expect(points('knob').surfaces!.rim!.reason).toBe('stale')
  send('pointerdown',pixel(anchor))
  expect(input.capture).toBeNull()
  screen.visible=false
  paint()
  send('pointerdown',pixel(anchor))
  expect(input.capture?.part).toBe('knob')
  if(observe)expect(input.samples.at(-1)).toMatchObject({partProfile:'thermostat-dial@1',hitPartId:'dial',
    capturedId:'body',partSurfaces:{rim:{visible:true,reason:null}},partAnchors:points('knob').anchors})
})

it.each(['pointercancel','lostpointercapture','blur','hidden','orientation','resize','stale','pause'])(
  'rolls a strict preview back to the previous commit on %s, drops late events and accepts a fresh press',async reason=>{
    const {input,state,doc,rect,pointers,paint,send,pixel,world}=await thermostat()
    const at=(q:number)=>pixel(world('knob',rim,q)),cap=state('knob')
    send('pointerdown',at(0));send('pointerup',at(15));paint()
    send('pointerdown',at(15));send('pointermove',at(60));paint()
    expect(cap.q).toBeCloseTo(60,8)
    expect(cap.committed).toBeCloseTo(15,8)
    if(reason==='hidden'){doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));doc.hidden=false}
    else if(reason==='stale'){rect.left++;input.cancelStale();rect.left--}
    else if(reason==='pause')input.cancel(undefined,'pause')
    else if(reason==='pointercancel'||reason==='lostpointercapture')send(reason,at(60))
    else window.dispatchEvent(new Event(reason==='orientation'?'orientationchange':reason))
    send('pointermove',at(75));send('pointerup',at(75))
    expect(input.lastPartEnd?.termination).toBe(reason)
    expect(pointers.size).toBe(0)
    expect(cap.active).toBe(false)
    expect(cap.q).toBe(cap.committed)
    expect(cap.committed).toBeCloseTo(15,8)
    paint()
    send('pointerdown',at(15));send('pointerup',at(45))
    expect(cap.committed).toBeCloseTo(45,8)
  })

it.each(['mouse','touch'])('revisits every measured dial position in both directions with %s',async pointer=>{
  const stops=[-165.2883,-127.9124,-91.7846,-54.009,-19.3291].map((q,i)=>({q,value:5-i}))
  const spec:Control={...dial,min:stops[0].q,max:stops[4].q,initial:stops[4].q,stops,
    partProfile:'toaster-dial@1',unit:'档'}
  const {send,state,paint,pixel,world,input,points}=await device('nvidia-simready/appliance-toaster-a01@1',
    {knob:'dial'},[spec],.12,[1,.26,-.19],pointer==='touch',pointer)
  const cap=state('knob'),at=(q:number)=>pixel(world('knob',[.0159000884,-.000535,-.01249],q))
  const center=pixel(world('knob',[.016001621,0,0]))
  send('pointerdown',center)
  expect(input.capture).toBeNull()
  expect(input.partNotice).toContain('外缘')
  expect(cap.active).toBe(false)
  if(observe)expect(input.samples.at(-1)).toMatchObject({hitPart:'knob',termination:'degraded',dragIssue:'center',deltaRatio:0})
  send('pointerup',center)
  for(const index of [3,2,1,0,1,2,3,4]){
    const {q,value}=stops[index],prior=cap.committed
    if(observe)expect(points('knob').surfaces!.rim!.visible).toBe(true)
    send('pointerdown',at(prior))
    expect(input.capture?.gesture).toBe('arcDrag')
    send('pointermove',at(q));paint()
    expect(cap).toMatchObject({q,index,value,committed:prior,active:true})
    const gauge=controlFeedback(input.gauge!)
    expect(gauge.hint).toContain(value+'档')
    expect(gauge.progress).toBe((value-1)/4)
    expect(gauge.ticks).toBe(4)
    send('pointerup',at(q));paint()
    expect(cap.committed).toBe(q)
    if(observe)expect(points('knob')).toMatchObject({q,visualQ:q,committed:q,index,value})
  }
})

it('moves the radio selectors independently and requires a clear line of sight to the folded antenna',async()=>{
  const specs:Control[]=[
    {...dial,id:'power',part:'gain',min:-100.301,max:200.3241,partProfile:'radio-volume@1'},
    {...dial,id:'freq',part:'tune',min:-135,max:135,partProfile:'radio-tuning@1'},
    {...dial,id:'aerial',part:'rod',min:-200,max:0,partProfile:'radio-antenna@1'},
    {...dial,id:'source',part:'switch',min:-24.5827,max:25.9492,partProfile:'radio-function@1',
      gesture:'axisDrag',stops:[-24.5827,0,25.9492].map((q,value)=>({q,value}))}
  ]
  const bindings={gain:'knob2',tune:'knob6',rod:'antenna',switch:'switch2'}
  const {send,state,points,paint,pixel,world,input,look}=await device('nvidia-simready/appliance-radio-old-a01@1',
    bindings,specs,.86,[.1,1,.1],false,'touch')
  function change(role:string,point:number[],path:number[]){
    const other=specs.filter(c=>c.part!==role).map(c=>state(c.part))
    const before=other.map(c=>c.committed)
    const at=(q:number)=>pixel(world(role,point,q)),control=state(role)
    for(const q of path){
      send('pointerdown',at(control.committed))
      expect(input.capture?.part).toBe(role)
      send('pointermove',at(q));paint()
      send('pointerup',at(q));paint()
      expect(control.committed).toBeCloseTo(q,6)
      expect(other.map(c=>c.committed)).toEqual(before)
    }
  }
  change('gain',[.00819,.0072859364,-.00661],[45])
  change('tune',[.00384,.00715,.01631],[-38])
  change('switch',[-.00179,.0183329992,.00037],[-24.5827,0,25.9492,0,-24.5827])
  const rod=[-.23425,.00099854,.0030258787]
  look([0,.32,1]);paint()
  if(observe)expect(points('rod').surfaces!.face!.reason).toBe('occluded')
  send('pointerdown',pixel(world('rod',rod)))
  expect(input.capture).toBeNull()
  expect(input.partNotice).toContain('挡')
  send('pointerup',pixel(world('rod',rod)))
  look([.12,.65,1]);paint()
  if(observe)expect(points('rod').surfaces!.face!.visible).toBe(true)
  change('rod',rod,[-45,-90])
})

it.each([{zoom:4,x:636,y:360,pointer:'mouse'},{zoom:6,x:634,y:361,pointer:'touch'}])(
  'reverses the real radio switch in the same $pointer capture at $zoom×',async({zoom,x,y,pointer})=>{
    const stops=[-24.5827,0,25.9492].map((q,value)=>({q,value}))
    const spec:Control={...dial,id:'source',part:'switch',min:stops[0].q,max:stops[2].q,
      gesture:'axisDrag',partProfile:'radio-function@1',stops}
    const {root,camera,targets,paint,send,state,rect,input}=await device('nvidia-simready/appliance-radio-old-a01@1',
      {switch:'switch2'},[spec],.86,[0,1,1],false,pointer)
    if(!(camera instanceof T.OrthographicCamera))throw Error('expected an orthographic camera')
    // The art stage is centred on the calibrated face at a 25° pitch.
    // In this landscape viewport the unzoomed lens spans 13.3 m vertically.
    Object.assign(rect,{width:1280,height:720})
    vi.stubGlobal('innerWidth',rect.width)
    vi.stubGlobal('innerHeight',rect.height)
    root.scale.setScalar(10)
    const target=targets[0],focus=target.node.localToWorld(new T.Vector3(...target.descriptor.anchor!.point))
    camera.position.setFromSphericalCoords(Math.hypot(12,10),T.MathUtils.degToRad(65),0).add(focus)
    camera.lookAt(focus)
    camera.top=13.3/2
    camera.right=camera.top*rect.width/rect.height
    camera.left=-camera.right
    camera.bottom=-camera.top
    camera.near=.1
    camera.far=100
    camera.zoom=zoom
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    paint()
    send('pointerdown',[x,y])
    const control=state('switch')
    expect(control).toMatchObject({active:true,q:0,committed:0})
    for(const [dy,q] of [[-zoom,spec.min],[0,0],[3*zoom,spec.max]]){
      send('pointermove',[x,y+dy])
      paint()
      expect(input.capture).toMatchObject({part:'switch',gesture:'axisDrag',degraded:false,fallback:false})
      expect(control).toMatchObject({active:true,q,committed:0})
    }
    send('pointerup',[x,y+3*zoom])
    expect(control).toMatchObject({active:false,q:spec.max,committed:spec.max})
  })
