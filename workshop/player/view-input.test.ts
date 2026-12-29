import {readFileSync} from 'node:fs'
import {afterEach,expect,it,vi} from 'vitest'
import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {partRecord} from '../contracts/parts'
import {createControls} from '../engine/controls'
import type {Level,Spec} from '../engine/types'
import type {Sim} from '../engine/world'
import {controls} from './input'
import {bindParts,partRoutes,type PartTarget} from './part-targets'
import {viewCamera} from './camera-projection'
import {bindView,disposeTrees} from './stage'

type Pixel=[number,number]
const observe=import.meta.env.MODE==='observe'
const cleanups:(()=>void)[]=[]
afterEach(()=>{
  for(const stop of cleanups.splice(0))stop()
  vi.unstubAllGlobals()
})
const options={center:[0,.58,0] as [number,number,number],minPitch:5,maxPitch:70,minZoom:.5,maxZoom:8,
  pan:{limit:1.2},views:[
    {id:'body',label:'机身',focus:{object:'a'},zoom:1.3},
    {id:'detail',label:'开关',focus:{object:'b',part:'switch'},zoom:3.2},
    {id:'idle',label:'静态部件',focus:{object:'a',part:'spare'},zoom:4.8,yaw:-20,pitch:12}
  ]}
type Options=NonNullable<Level['scene']['orbit']>
async function bells(orbitOptions:Options=options,framed=false,perspective=false){
  vi.stubGlobal('self',globalThis);vi.stubGlobal('createImageBitmap',async()=>({width:1,height:1}))
  vi.stubGlobal('window',new EventTarget());vi.stubGlobal('document',Object.assign(new EventTarget(),{hidden:false}))
  const record=partRecord('cozy-home/doorbell@1')!
  const bytes=readFileSync('../art-review/catalog/objects/'+record.sha256+'.glb')
  const {scene:template,parser}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'')
  const routes=partRoutes(template,parser.associations)
  const objects:Spec[]=['b','a'].map(id=>({id,prefab:'box@1',position:[id==='a'?-.49:.41,0,0],physics:{type:'fixed'},
    controls:[{type:'toggle',id:'power',part:'switch',min:0,max:.003,initial:0}]}))
  const level:Level={id:'bells',revision:1,schemaVersion:1,seed:4,objects,zones:[],
    scene:{template:'studio@1',orbit:orbitOptions,gravity:[0,0,0],camera:perspective?'perspective':'orthographic',
      ...(framed?{framing:{profile:perspective?'natural@1':'parallel@1',min:[-2,0,-1],max:[2,2,1]}}:{})},
    winCondition:{type:'at',target:'a',position:[0,2,0],tolerance:.1},onWin:[{type:'showSuccess'}]}
  const rig=viewCamera(level),orbit=rig.orbit!,scene=new T.Scene(),targets:PartTarget[]=[]
  const rect={left:0,top:0,width:1280,height:720}
  function fit(width:number,height:number){
    rect.width=width;rect.height=height
    vi.stubGlobal('innerWidth',width);vi.stubGlobal('innerHeight',height)
    expect(rig.fit(width,height,false)).toBe(true)
  }
  fit(1280,720);orbit.pose({yaw:7,pitch:16,zoom:1.8})
  const machine=createControls(level)
  const bodies=objects.map(s=>{
    const model=template.clone(true),root=new T.Group()
    model.scale.setScalar(s.id==='a'?4:3.4)
    if(s.id==='b')model.rotation.y=.21
    model.traverse(node=>{
      if(node instanceof T.Mesh)node.material=Array.isArray(node.material)?node.material.map(m=>m.clone()):node.material.clone()
    })
    root.add(model);scene.add(root)
    targets.push(...bindParts(model,routes,record,s.id,{switch:'upper',spare:'lower'},s.controls))
    return root
  })
  const items=objects.map(s=>({s,alive:true,colliders:[],body:{isEnabled:()=>true,translation:()=>new T.Vector3(...s.position),
    rotation:()=>new T.Quaternion()}}))
  const sim={items,controls:machine,tick:0,hold:{events:0}} as unknown as Sim
  const pointers=new Set<number>(),session=new AbortController()
  const canvas=Object.assign(new EventTarget(),{getBoundingClientRect:()=>rect,
    setPointerCapture:(id:number)=>pointers.add(id),hasPointerCapture:(id:number)=>pointers.has(id),
    releasePointerCapture:(id:number)=>pointers.delete(id)
  }) as unknown as HTMLCanvasElement
  const stage={...rig,scene,gl:{domElement:canvas,render:()=>scene.updateMatrixWorld(true),info:{memory:{}}}}
  const ui=bindView(stage as unknown as Parameters<typeof bindView>[0],sim,bodies,bodies,[],targets)
  const input=controls(canvas,session.signal,sim,ui,{} as Parameters<typeof controls>[4],()=>false)
  const draw=()=>ui.render(undefined,0,input.pressed,undefined,input.activePart)
  const send=(type:string,[clientX,clientY]:Pixel,pointerId=1,button=0)=>canvas.dispatchEvent(Object.assign(new Event(type),{
    clientX,clientY,pointerId,isPrimary:pointerId===1,button,pointerType:button===2?'mouse':'touch'}))
  const wheel=()=>canvas.dispatchEvent(Object.assign(new Event('wheel',{cancelable:true}),{deltaY:-160,deltaMode:0}))
  const state=(id='b')=>machine.get(id,'switch')!
  function world(id='b',part='switch'){
    const target=targets.find(t=>t.objectId===id&&t.part===part)!
    return new T.Vector3().fromArray(target.descriptor.anchor!.point).applyMatrix4(target.node.matrixWorld)
  }
  function point(id='b',part='switch'):Pixel{
    const p=world(id,part).project(rig.camera)
    return [rect.width*(1+p.x)/2,rect.height*(1-p.y)/2]
  }
  cleanups.push(()=>{session.abort();machine.dispose();disposeTrees([scene,template])})
  draw()
  return {input,ui,orbit,send,wheel,fit,draw,state,world,point,pointers,machine,session,canvas}
}

function menu(canvas:HTMLCanvasElement,button=2,pointerType?:string){
  const e=Object.assign(new Event('contextmenu',{cancelable:true}),{button,...(pointerType===undefined?{}:{pointerType})})
  canvas.dispatchEvent(e)
  return e.defaultPrevented
}

it.each(['down','up'])('suppresses the canvas context menu on right-button %s when panning is enabled',async phase=>{
  const {canvas,orbit,send,point,state,session}=await bells()
  const p=point(),initial=orbit.read()
  send('pointerdown',p,1,2)
  if(phase==='down')expect(menu(canvas,2,'mouse')).toBe(true)
  send('pointerup',[p[0]+24,p[1]],1,2)
  if(phase==='up')expect(menu(canvas)).toBe(true)
  expect(orbit.read().center).not.toEqual(initial.center)
  expect(state().activations).toBe(0)
  expect(menu(canvas,0)).toBe(false)
  expect(menu(canvas,2,'')).toBe(false)
  expect(menu(canvas,2,'touch')).toBe(false)
  session.abort()
  expect(menu(canvas)).toBe(false)
})

it.each([true,false])('leaves a right-button menu alone without pan, named views=%s',async named=>{
  const {canvas,send}=await bells(named?{...options,pan:undefined}:{})
  send('pointerdown',[15,15],1,2)
  expect(menu(canvas,2,'mouse')).toBe(false)
  send('pointerup',[50,35],1,2)
  expect(menu(canvas)).toBe(false)
})

it.each([[false,false],[false,true],[true,false],[true,true]])(
  'focuses the drawn part of its owner, reprojects on resize and preserves the switch, framed=%s perspective=%s',
  async(framed,perspective)=>{
    const {input,orbit,state,world,point,send,draw,ui,fit,machine}=await bells(options,framed,perspective)
    const p=point(),before=world()
    send('pointerdown',p);send('pointerup',p)
    expect(state().on).toBe(true)
    expect(input.selectView('detail')).toBe(false)
    draw()
    expect(world().distanceTo(before)).toBeCloseTo(.003*3.4,8)
    expect(state('a').on).toBe(false)
    machine.step()
    const saved=orbit.read()
    expect(input.selectView('body')).toBe(true)
    expect(orbit.read().center).toEqual([-.49,0,0])
    expect(ui.viewReady()).toBe(false)
    send('pointerdown',p)
    expect(input.capture).toBeNull()
    draw()
    const actual=world()
    expect(input.selectView('detail')).toBe(true)
    expect(orbit.read().center).toEqual(actual.toArray())
    draw()
    expect(point()[0]).toBeCloseTo(640,9)
    expect(point()[1]).toBeCloseTo(360,9)
    expect(state().activations).toBe(1)
    expect(machine.step()).toEqual([])
    for(const [width,height] of [[360,800],[390,844],[430,932],[844,390]]){
      fit(width,height)
      expect(ui.viewReady()).toBe(false)
      draw()
      expect(point()[0]).toBeCloseTo(width/2,9)
      expect(point()[1]).toBeCloseTo(height/2,9)
      const pos=point()
      send('pointerdown',pos)
      expect(input.capture).toMatchObject({objectId:'b',part:'switch'})
      send('pointercancel',pos);draw()
    }
    const fixed=world('a','spare')
    expect(input.selectView('idle')).toBe(true)
    expect(orbit.read()).toMatchObject({center:fixed.toArray(),yaw:-20,pitch:12})
    draw()
    expect(input.selectView('back')).toBe(true)
    expect(orbit.read()).toEqual(saved)
    draw()
    expect(input.selectView('back')).toBe(false)
    expect(input.selectView('reset')).toBe(true)
    draw()
    expect(state()).toMatchObject({on:true,activations:1})
  })

it.each(['pan','views','both'])('gives the initial part exclusive ownership with %s enabled',async features=>{
  const cfg={...options,pan:features==='views'?undefined:options.pan,views:features==='pan'?undefined:options.views}
  const {input,send,point,orbit,state,pointers,draw,wheel}=await bells(cfg)
  for(const firstUp of [false,true]){
    const p=point(),other=point('a'),before=orbit.read(),count=state().activations
    send('pointerdown',p)
    expect(input.capture?.objectId).toBe('b')
    const received=input.received
    send('pointerdown',firstUp?other:[16,20],2)
    send('pointermove',[521,386],2);wheel()
    expect(input.selectView('reset')).toBe(false)
    expect(input.received).toBe(received)
    expect(input.capture?.objectId).toBe('b')
    expect(pointers).toEqual(new Set([1]))
    if(firstUp)send('pointerup',p)
    send('pointermove',other,2);send('pointerup',other,2)
    if(!firstUp)send('pointerup',p)
    expect(pointers.size).toBe(0)
    expect(orbit.read()).toEqual(before)
    expect(state().activations).toBe(count+1)
    expect(state('a').activations).toBe(0)
    draw()
  }
})

it.each([false,true])('keeps the second finger over a switch in a camera-owned pinch, first up=%s',async firstUp=>{
  const {input,send,point,orbit,state,pointers,draw,wheel}=await bells()
  const other=point(),before=orbit.read()
  send('pointerdown',[15,15]);send('pointerdown',other,2)
  expect(pointers.size).toBe(2)
  expect(input.capture).toBeNull()
  if(observe)expect(input.samples.at(-1)).toMatchObject({hitPart:'switch',gesture:'camera',capturedPart:null})
  expect(input.selectView('body')).toBe(false)
  wheel()
  expect(orbit.read()).toEqual(before)
  send('pointermove',[65,15]);draw()
  expect(orbit.read().center).not.toEqual(before.center)
  send('pointerup',firstUp?[65,15]:other,firstUp?1:2)
  send('pointermove',other,firstUp?2:1);send('pointerup',other,firstUp?2:1)
  expect(pointers.size).toBe(0)
  expect(state().activations).toBe(0)
})

it('keeps ordinary left drag, right drag, tool pan and resize distinct, without reusing an old ray',async()=>{
  const {input,send,point,orbit,fit,draw,state,pointers}=await bells()
  const initial=orbit.read()
  send('pointerdown',[15,15]);send('pointerup',[80,35]);draw()
  const rotated=orbit.read()
  expect(rotated.yaw).not.toBe(initial.yaw)
  expect(rotated.center).toEqual(initial.center)
  const p=point()
  send('pointerdown',p,1,2);send('pointerup',[p[0]+27,p[1]+17],1,2)
  expect(state().activations).toBe(0)
  expect(orbit.read().center).not.toEqual(rotated.center)
  draw()
  expect(input.selectView('pan')).toBe(true)
  draw()
  const moved=orbit.read()
  send('pointerdown',[15,15]);send('pointermove',[55,69])
  expect(orbit.read().center).not.toEqual(moved.center)
  expect(orbit.read().yaw).toBe(moved.yaw)
  fit(390,844);input.cancelStale()
  expect(pointers.size).toBe(0)
  const saved=orbit.read()
  send('pointermove',p);send('pointerup',p)
  expect(orbit.read()).toEqual(saved)
  draw()
  const fresh=point()
  send('pointerdown',fresh)
  expect(input.capture?.objectId).toBe('b')
  window.dispatchEvent(new Event('orientationchange'))
  send('pointerup',fresh)
  expect(state().activations).toBe(0)
  expect(pointers.size).toBe(0)
})
