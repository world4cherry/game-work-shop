import {readFileSync} from 'node:fs'
import {afterEach,beforeAll,expect,it,vi} from 'vitest'
import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {partRecord} from '../contracts/parts'
import {simulate} from '../engine/world'
import type {Control} from '../engine/types'
import {bindParts,partRoutes} from './part-targets'
import {bindView,disposeTrees} from './stage'
import {controls} from './input'
import {controlFeedback} from './feedback'

const observe=import.meta.env.MODE==='observe'
const cleanups:(()=>void)[]=[]
beforeAll(async()=>{await R.init()})
afterEach(()=>{
  cleanups.splice(0).forEach(fn=>fn())
  vi.unstubAllGlobals()
})

async function visual(asset:string,bindings:Record<string,string>){
  vi.stubGlobal('self',globalThis)
  vi.stubGlobal('createImageBitmap',async()=>({width:1,height:1}))
  const record=partRecord(asset)!
  const bytes=readFileSync('../art-review/catalog/objects/'+record.sha256+'.glb')
  const {scene:model,parser}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'')
  cleanups.push(()=>disposeTrees([model]))
  const targets=bindParts(model,partRoutes(model,parser.associations),record,'panel',bindings,Object.keys(bindings))
  return {targets,model}
}

type Pixel=[number,number]
async function panel(asset:string,bindings:Record<string,string>,specs:Control[]){
  const {targets,model}=await visual(asset,bindings)
  vi.stubGlobal('window',Object.assign(new EventTarget(),{performance}))
  vi.stubGlobal('innerWidth',800)
  vi.stubGlobal('innerHeight',600)
  vi.stubGlobal('document',new EventTarget())
  const sim=simulate({schemaVersion:1,id:'probe',revision:1,seed:1,scene:{template:'studio@1',gravity:[0,-9.81,0]},
    objects:[{id:'panel',position:[0,1,0],prefab:'box@1',physics:{type:'fixed'},size:[1.2,1.95,.8],controls:specs}],
    zones:[],winCondition:{type:'compare',target:'panel',property:'x',op:'>',value:4},onWin:[{type:'showSuccess'}]})
  const camera=new T.OrthographicCamera(-2,2,1.5,-1.5,.1,20)
  camera.position.set(0,1,6);camera.updateMatrixWorld()
  const body=new T.Group(),scene=new T.Scene()
  model.scale.setScalar(5);model.position.y=-.8
  scene.add(body);body.add(model)
  const stage={camera,scene,gl:{render:()=>scene.updateMatrixWorld(),info:{memory:{}}},scale:()=>200}
  const ui=bindView(stage as unknown as Parameters<typeof bindView>[0],sim,[body],[body],[],targets)
  const pointers=new Set<number>(),abort=new AbortController()
  const canvas=Object.assign(new EventTarget(),{
    setPointerCapture:(id:number)=>pointers.add(id),releasePointerCapture:(id:number)=>pointers.delete(id),
    hasPointerCapture:(id:number)=>pointers.has(id)
  }) as unknown as HTMLCanvasElement
  const input=controls(canvas,abort.signal,sim,ui,{} as Parameters<typeof controls>[4],()=>false)
  const paint=()=>ui.render(undefined,0,input.pressed,undefined,input.activePart)
  const step=()=>{sim.step();input.sync();paint()}
  const send=(type:string,[clientX,clientY]:Pixel)=>{
    canvas.dispatchEvent(Object.assign(new Event(type),{clientX,clientY,isPrimary:true,pointerType:'mouse',pointerId:1,button:0}))
  }
  function center(role:string):Pixel{
    const target=targets.find(t=>t.part===role)!
    const point=new T.Vector3().fromArray(target.descriptor.anchor!.point).applyMatrix4(target.node.matrixWorld).project(camera)
    return [400*(1+point.x),300*(1-point.y)]
  }
  cleanups.push(()=>{abort.abort();disposeTrees([scene]);sim.dispose()})
  paint()
  return {sim,ui,targets,input,send,center,paint,step,pointers}
}
const upper:Control={type:'press',id:'ring',part:'first',min:0,max:.003,pressed:.003,initial:0,returnSteps:3}
const lower:Control={type:'toggle',id:'power',part:'second',min:0,max:.003,initial:0}
const dial:Control={type:'rotate',id:'set',part:'disc',min:-90,max:90,initial:0,map:[0,100]}

async function assertEarlyRepeatDoesNotCapture(){
  const {input,sim,send,center,step,pointers}=await panel('cozy-home/doorbell@1',
    {first:'upper',second:'lower'},[{...upper,requireReturn:true},lower])
  const key=sim.controls.get('panel','first')!
  const point=center('first')
  send('pointerdown',point)
  expect(pointers.size).toBe(1)
  send('pointerup',point)
  step()
  send('pointerdown',center('first'))
  expect(pointers.size).toBe(0)
  expect(input.capture).toBeNull()
  expect(input.pressed).toBeUndefined()
  expect(key.q).toBeCloseTo(.002,12)
  send('pointerup',point)
  send('pointerdown',center('second'))
  expect(input.capture?.controlId).toBe('power')
  send('pointerup',center('second'))
  expect(sim.controls.get('panel','second')!.activations).toBe(1)
  step();step()
  expect(key.q).toBe(0)
  expect(key.activations).toBe(1)
  send('pointerdown',point)
  expect(input.capture?.controlId).toBe('ring')
  send('pointerup',point)
  expect(key.activations).toBe(2)
}

it('P2 depresses one doorbell, emits exactly one activation and returns in three physical steps',async()=>{
  const {input,sim,ui,targets,send,center,paint,step}=await panel('cozy-home/doorbell@1',{first:'upper',second:'lower'},[upper,lower])
  const key=sim.controls.get('panel','first')!
  const point=center('first'),reference=targets[0].node.position.z
  send('pointerdown',point);paint()
  expect(input.capture?.controlId).toBe('ring')
  expect(key.q).toBe(.003)
  expect(targets[0].node.position.z).toBeCloseTo(reference-.003,12)
  if(observe)expect(ui.partPoints!().panel.first).toMatchObject({q:.003,controlId:'ring',limit:'max',active:true})
  for(let i=0;i<20;i++)step()
  expect(key.activations).toBe(0)
  send('pointerup',point)
  expect(key.activations).toBe(1)
  for(const q of [.002,.001,0]){step();expect(key.q).toBeCloseTo(q,12)}
  expect(targets[0].node.position.z).toBeCloseTo(reference,12)
  send('pointerdown',point);send('pointerup',center('second'))
  send('pointerdown',point);send('pointercancel',point)
  step();step();step()
  expect(key.q).toBe(0)
  expect(key.activations).toBe(1)
  if(observe){
    expect(sim.frames.flatMap(f=>f.controlEvents??[]).filter(e=>e.kind==='activate'))
      .toEqual([{object:'panel',control:'ring',kind:'activate'}])
    expect(sim.frames.at(-1)!.controls!.panel.ring.q).toBe(0)
  }
  const toggle=sim.controls.get('panel','second')!
  send('pointerdown',center('second'));send('pointermove',point);send('pointerup',center('second'))
  expect(toggle.on).toBe(false)
  send('pointerdown',center('second'));send('pointerup',center('second'))
  expect(toggle.on).toBe(true)
  expect(toggle.activations).toBe(1)
  await assertEarlyRepeatDoesNotCapture()
})

it('P2 previews and commits the actual dial pose, reverses immediately and rolls back on blur',async()=>{
  const {input,sim,targets,send,center,paint}=await panel('cozy-home/thermostat@1',{disc:'dial'},[dial])
  const state=sim.controls.get('panel','disc')!,point=center('disc')
  send('pointerdown',point)
  send('pointermove',[point[0]+300,point[1]]);paint()
  expect(state.q).toBe(90)
  expect(controlFeedback(input.gauge!).hint).toContain('100')
  expect(targets[0].node.quaternion.z).toBeCloseTo(Math.SQRT1_2,10)
  send('pointermove',[point[0]+270,point[1]])
  expect(state.q).toBeCloseTo(72,10)
  expect(state.committed).toBe(0)
  window.dispatchEvent(new Event('blur'));paint()
  expect(state.q).toBe(0)
  expect(targets[0].node.quaternion.z).toBe(0)
  send('pointerdown',point);send('pointerup',[point[0]-75,point[1]]);paint()
  expect(state.committed).toBeCloseTo(-45,10)
  expect(state.active).toBe(false)
})

it('P2 moves native oven glass and reparented radio screen exactly once with their drivers',async()=>{
  for(const [asset,child,amount] of [
    ['cozy-home/oven@1','glass',90],
    ['nvidia-simready/appliance-radio-old-a01@1','screen',.018670998513698578]
  ] as const){
    const {targets:[target],model}=await visual(asset,{leaf:'door'})
    const follower=target.descendants.get(child)!
    model.updateMatrixWorld(true)
    const before=follower.matrixWorld.clone()
    const relative=target.node.matrixWorld.clone().invert().multiply(before)
    target.motion!.apply(amount)
    model.updateMatrixWorld(true)
    const next=target.node.matrixWorld.clone().multiply(relative)
    expect(follower.matrixWorld.elements.every((n,i)=>Math.abs(n-next.elements[i])<1e-9)).toBe(true)
    expect(follower.matrixWorld.equals(before)).toBe(false)
    if(child==='screen')expect(follower.matrixWorld.elements[14]-before.elements[14]).toBeCloseTo(amount,12)
    if(child==='glass')expect(follower.matrixWorld.elements[6]).toBeCloseTo(1,10)
    target.motion!.apply(0);model.updateMatrixWorld(true)
    expect(follower.matrixWorld.elements.every((n,i)=>Math.abs(n-before.elements[i])<1e-9)).toBe(true)
  }
})
