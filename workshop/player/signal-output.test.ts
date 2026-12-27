import {afterEach,expect,it,vi} from 'vitest'
import {BoxGeometry,Group,Mesh,MeshStandardMaterial,OrthographicCamera,Scene} from 'three'
import type {Output,Spec} from '../engine/types'
import type {Sim} from '../engine/world'
import {createControls} from '../engine/controls'
import {partRecord} from '../contracts/parts'
import {buildEffects,noiseSamples} from './effects'
import {displayedPosition,mountSignalPanel,readOutputs,signalLevels} from './signal-outputs'
import {controls} from './input'
import {bindView,disposeTrees} from './stage'
import {jointMotion} from './joint-motion'
import type {PartTarget} from './part-targets'

afterEach(()=>vi.unstubAllGlobals())
const specs:Output[]=[
  {type:'indicator',mode:'lamp',object:'a',control:'pulse',source:'level',range:[10,20],color:'#00ff00'},
  {type:'indicator',mode:'progress',label:'开度',source:'level',range:[10,20]},
  {type:'indicator',mode:'text',label:'就绪',source:'ready'},
  {type:'signalAudio',mode:'gain',label:'音量',source:'level',range:[10,20]},
  {type:'signalAudio',mode:'noise',label:'噪声',source:'ready'}
]
const read=(level:number,ready=true)=>readOutputs(specs,{level,ready})

it('V15 uses one bounded level for the local lamp, progress and audible channel',()=>{
  expect(read(-1).map(r=>r.ratio)).toEqual([0,0,1,0,1])
  expect(read(15).map(r=>r.ratio)).toEqual([.5,.5,1,.5,1])
  expect(read(100,false).map(r=>r.ratio)).toEqual([1,1,0,1,0])
  expect(signalLevels(read(15))).toEqual({gain:.5,noise:1})
  expect(signalLevels([read(15)[4]])).toEqual({gain:1,noise:1})
  expect(signalLevels([read(15)[3]])).toEqual({gain:.5,noise:1})
  expect(signalLevels([])).toEqual({gain:0,noise:0})
  expect(()=>read(NaN)).toThrow('E_OUTPUT_VALUE')
})

it('V15 retains equivalent audio readouts without a sound device and removes the panel on teardown',()=>{
  class Tag {
    children:Tag[]=[]
    dataset:Record<string,string>={}
    style={setProperty:vi.fn()}
    setAttribute=vi.fn()
    remove=vi.fn()
    textContent=''
    get childElementCount(){return this.children.length}
    append(...items:Tag[]){this.children.push(...items)}
  }
  vi.stubGlobal('document',{createElement:()=>new Tag()})
  const host={before:vi.fn()},session=new AbortController()
  const update=mountSignalPanel(specs,host as unknown as HTMLElement,session.signal)
  update(read(15))
  const panel=host.before.mock.calls[0][0] as Tag
  expect(panel.children.map(t=>t.children.map(c=>c.textContent))).toEqual([
    ['开度','50%'],['就绪','是'],['音量','50%'],['噪声','100%']])
  update(read(20,false))
  expect(panel.children[1].children[1].textContent).toBe('否')
  expect(panel.children[2].setAttribute).toHaveBeenCalledWith('aria-valuenow','100')
  session.abort()
  expect(panel.remove).toHaveBeenCalledOnce()
})

it('V15 synthesizes reproducible centered broadband samples locally without clipping',()=>{
  const left=new Float32Array(48000),right=new Float32Array(48000)
  noiseSamples(left);noiseSamples(right)
  expect(left.every((v,i)=>v===right[i]&&Math.abs(v)<=1)).toBe(true)
  const mean=left.reduce((a,x)=>a+x,0)/left.length
  const rms=Math.sqrt(left.reduce((a,x)=>a+x*x,0)/left.length)
  expect(Math.abs(mean)).toBeLessThan(.02)
  expect(rms).toBeGreaterThan(.54)
  expect(rms).toBeLessThan(.61)
})

function soundRig(){
  const loops:{start:ReturnType<typeof vi.fn>,stop:ReturnType<typeof vi.fn>,disconnect:ReturnType<typeof vi.fn>}[]=[]
  const ramp=vi.fn()
  const params={setValueAtTime:vi.fn(),linearRampToValueAtTime:vi.fn(),exponentialRampToValueAtTime:vi.fn(),setTargetAtTime:ramp}
  const voice=()=>({start:vi.fn(),stop:vi.fn(),disconnect:vi.fn(),connect:(node:unknown)=>node})
  vi.stubGlobal('AudioContext',class{
    state='running'
    currentTime=1
    sampleRate=48000
    resume(){return Promise.resolve()}
    createOscillator(){return {...voice(),frequency:params}}
    createBuffer(){return {getChannelData:()=>new Float32Array(48000)}}
    createBufferSource(){const v=voice();loops.push(v);return v}
    createGain(){return {gain:params,connect:vi.fn(),disconnect:vi.fn()}}
  })
  const button={setAttribute:vi.fn()} as unknown as HTMLButtonElement
  const effects=buildEffects(button,{classList:{add:vi.fn(),remove:vi.fn()},replaceChildren:vi.fn()} as unknown as HTMLElement)
  return {effects,ramp,loops,toggle:()=>button.onclick!(new Event('click') as PointerEvent)}
}
it('V15 reuses the active source and silences it on mute, pause, zero, reset and delayed resume',async()=>{
  const {effects,ramp,loops,toggle}=soundRig()
  effects.signal(.5,1)
  expect(effects.audioState()).toMatchObject({enabled:false,sources:0,level:0})
  toggle();await Promise.resolve()
  expect(effects.audioState()).toMatchObject({enabled:true,sources:1,level:.04})
  for(let i=0;i<120;i++)effects.signal(.5,1)
  expect(ramp).toHaveBeenCalledOnce()
  effects.signal(.25,.5)
  expect(ramp).toHaveBeenLastCalledWith(.01,1,.015)
  expect(loops.length).toBe(1)
  effects.pause()
  expect(effects.audioState()).toMatchObject({paused:true,totalSources:0})
  effects.signal(.8,.5)
  expect(effects.audioState().sources).toBe(0)
  effects.resume()
  expect(effects.audioState()).toMatchObject({level:.032,sources:1})
  effects.signal(0,1)
  expect(effects.audioState().sources).toBe(0)
  for(let i=0;i<20;i++){
    effects.signal(1,1)
    expect(effects.audioState().sources).toBe(1)
    effects.reset()
    expect(effects.audioState()).toMatchObject({totalSources:0,gain:0,noise:0})
  }
  effects.signal(1,1)
  toggle()
  expect(effects.audioState()).toMatchObject({enabled:false,totalSources:0})
  toggle();effects.reset();await Promise.resolve()
  expect(effects.audioState().totalSources).toBe(0)
  for(const source of loops){
    expect(source.start).toHaveBeenCalledOnce()
    expect(source.stop).toHaveBeenCalledOnce()
    expect(source.disconnect).toHaveBeenCalledOnce()
  }
})

function panel(){
  vi.stubGlobal('window',Object.assign(new EventTarget(),{performance}))
  vi.stubGlobal('document',new EventTarget())
  vi.stubGlobal('innerWidth',800);vi.stubGlobal('innerHeight',600)
  const specs:Spec[]=['a','b'].map((id,i)=>({id,prefab:'box@1',position:[i?1:-1,0,0],physics:{type:'fixed'},
    controls:[{id:'pulse',part:'button',type:'press',min:0,max:.003,initial:0,pressed:.003,returnSteps:6}]}))
  const machine=createControls({objects:specs})
  const items=specs.map(s=>({s,alive:true,body:{isEnabled:()=>true,rotation:()=>({x:0,y:0,z:0,w:1}),
    translation:()=>({x:s.position[0],y:0,z:0})}}))
  const sim={controls:machine,items,hold:{events:0},tick:0} as unknown as Sim
  const descriptor=partRecord('cozy-home/doorbell@1')!.parts[0]
  const scene=new Scene(),camera=new OrthographicCamera(-2,2,1.5,-1.5,.1,20)
  camera.position.z=4;camera.updateMatrixWorld()
  const bodies=items.map(()=>new Group())
  const targets:PartTarget[]=items.map(({s},i)=>{
    const node=new Mesh(new BoxGeometry(.7,.7,.013),new MeshStandardMaterial())
    bodies[i].add(node)
    return {objectId:s.id,part:'button',partId:descriptor.partId,node,descriptor,
      lamps:new Set([node.material]),descendants:new Map(),motion:jointMotion(node,descriptor.joint!)}
  })
  scene.add(...bodies)
  const stage={camera,scene,gl:{render:()=>scene.updateMatrixWorld(),info:{memory:{}}},scale:()=>200}
  const ui=bindView(stage as unknown as Parameters<typeof bindView>[0],sim,bodies,bodies,[],targets)
  const session=new AbortController(),pointers=new Set<number>()
  const canvas=Object.assign(new EventTarget(),{setPointerCapture:(i:number)=>pointers.add(i),
    releasePointerCapture:(i:number)=>pointers.delete(i),hasPointerCapture:(i:number)=>pointers.has(i)}) as unknown as HTMLCanvasElement
  const input=controls(canvas,session.signal,sim,ui,{} as Parameters<typeof controls>[4],()=>false)
  const send=(type:string)=>canvas.dispatchEvent(Object.assign(new Event(type),{
    clientX:200,clientY:300,pointerType:'touch',pointerId:1,isPrimary:true,button:0}))
  const draw=(value:number,time=0)=>ui.render(undefined,time,undefined,undefined,undefined,read(value))
  const colors=()=>targets.map(t=>[...t.lamps][0].emissive.getHex())
  const close=()=>{session.abort();disposeTrees([scene]);machine.dispose()}
  draw(10)
  return {machine,input,send,targets,ui,pointers,draw,colors,close}
}

it('V15 lights the named control only, avoids accumulation and restores original emission at zero',()=>{
  const {colors,draw,ui,close}=panel()
  try{
    expect(colors()).toEqual([0,0])
    draw(15)
    const half=colors()
    expect(half[0]).toBeGreaterThan(0)
    expect(half[1]).toBe(0)
    draw(15)
    expect(colors()).toEqual(half)
    draw(20)
    expect(colors()).toEqual([0x00ff00,0])
    if(import.meta.env.MODE==='observe'){
      expect(ui.partPoints!().a.button.lamp).toEqual({ratio:1,color:'#00ff00',emissive:[0x00ff00]})
      expect(ui.partPoints!().b.button.lamp).toBeUndefined()
    }
    draw(10)
    expect(colors()).toEqual([0,0])
  }finally{close()}
})

it('V15 drops physical capture when a logical disable is immediately followed by re-enable',()=>{
  const {input,send,machine,pointers,close}=panel()
  try{
    const state=machine.get('a','button')!
    send('pointerdown')
    expect(input.capture?.objectId).toBe('a')
    state.enabled=false
    machine.cancel('a','button')
    state.enabled=true
    input.sync()
    expect(input.lastPartEnd?.termination).toBe('locked')
    expect(input.capture).toBeNull()
    expect(pointers.size).toBe(0)
    send('pointerup')
    expect(state.activations).toBe(0)
    send('pointerdown');send('pointerup')
    expect(state.activations).toBe(1)
  }finally{close()}
})

it('V15 finishes the visible spring after winning without advancing the frozen control',()=>{
  const {machine,targets,draw,close}=panel()
  try{
    const state=machine.get('a','button')!
    machine.down('a','button')
    machine.up('a','button',true)
    machine.step()
    const before=machine.snapshot()
    draw(10,0)
    expect(targets[0].visualQ).toBeCloseTo(.0025)
    draw(10,2/60)
    expect(targets[0].visualQ).toBeCloseTo(.0015)
    draw(10,.35)
    expect(targets[0].node.position.z).toBe(0)
    expect(displayedPosition({...state,spec:{...state.spec,returnSteps:120}},.35)).toBe(0)
    expect(machine.snapshot()).toEqual(before)
  }finally{close()}
})
