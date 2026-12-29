import {readFileSync} from 'node:fs'
import {afterEach,expect,it,vi} from 'vitest'
import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {partRecord} from '../contracts/parts'
import {createControls} from '../engine/controls'
import {createSignals} from '../engine/signals'
import type {Control,Level,RuleObject,Spec} from '../engine/types'
import type {Sim} from '../engine/world'
import {controlFeedback} from './feedback'
import {controls} from './input'
import {beginStrictDrag} from './strict-drag'
import {bindParts,partRoutes,type PartTarget} from './part-targets'
import {bindView,disposeTrees} from './stage'

const observe=import.meta.env.MODE==='observe'
const cleanup:(()=>void)[]=[]
afterEach(()=>{
  for(const fn of cleanup.splice(0))fn()
  vi.unstubAllGlobals()
})

type Pixel=[number,number]
const R=-.0004939734935760498,F=-.05949397385120392,L=.70,D=.94,epsilon=.0024
const q=(d:number)=>R+(F-R)*d
const rest=-.00021423399448394775,pressed=-.003214240074157715
const lever:Control={id:'lever',part:'handle',type:'slide',min:F,max:R,initial:R,strict:true,gesture:'axisDrag',
  partProfile:'toaster-lever@1',latch:{catchAt:L,tripAt:D,returnSteps:21,cancelControl:'cancel'}}
const key:Control={id:'cancel',part:'reset',type:'press',min:pressed,max:rest,pressed,initial:rest,
  returnSteps:6,partProfile:'toaster-cancel@1'}
const record=partRecord('nvidia-simready/appliance-toaster-a01@1')!
const port={object:'north',control:'lever'}

// Actual marked front faces in local model coordinates. Project desired
// positions independently from the input's q, matrices or screen samples.
async function panel({pointerType='mouse',dual=false,automatic=false,perspective=false}={}){
  const width=pointerType==='touch'?390:1280,height=pointerType==='touch'?844:720
  vi.stubGlobal('self',globalThis)
  vi.stubGlobal('createImageBitmap',async()=>({width:1,height:1}))
  vi.stubGlobal('innerWidth',width);vi.stubGlobal('innerHeight',height)
  vi.stubGlobal('window',new EventTarget())
  const doc=Object.assign(new EventTarget(),{hidden:false})
  vi.stubGlobal('document',doc)
  const bytes=readFileSync('../art-review/catalog/objects/'+record.sha256+'.glb')
  const {scene:template,parser}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'')
  const routes=partRoutes(template,parser.associations)
  template.traverse(node=>{if(node instanceof T.Mesh)node.geometry.computeBoundingBox()})
  const objects:Spec[]=(dual?['south','north']:['north']).map(id=>{
    const specs=structuredClone([lever,key])
    if(automatic)specs[0].latch!.completeSignal='finished'
    return {id,prefab:'box@1',position:[0,0,dual?(id==='north'?.17:-.17):0],physics:{type:'fixed'},controls:specs}
  })
  const machine=createControls({objects})
  const level:Level={schemaVersion:1,id:'return',revision:1,seed:12,objects,zones:[],
    scene:{template:'studio@1',gravity:[0,0,0]},signals:[
      {kind:'input',id:'held',...port,property:'latched'},
      {kind:'stable',id:'finished',sources:['held'],seconds:7},
      {kind:'counter',id:'arrivals',initial:0,min:0,max:99,unit:'count'}
    ],links:[{type:'link',op:'increment',on:{...port,event:'returned'},write:'arrivals'}],
    winCondition:{type:'state',source:'arrivals',op:'>=',value:10,unit:'count'},onWin:[{type:'showSuccess'}]}
  const witnesses=objects.map(({id})=>({id,alive:true} as RuleObject))
  const signals=createSignals(level,machine,witnesses)
  const targets:PartTarget[]=[],scene=new T.Scene()
  const bodies=objects.map(s=>{
    const root=new T.Group(),model=template.clone(true)
    model.traverse(node=>{
      if(node instanceof T.Mesh)node.material=Array.isArray(node.material)?node.material.map(m=>m.clone()):node.material.clone()
    })
    if(s.id==='south'){model.scale.setScalar(.86);model.rotation.y=.16}
    root.add(model);scene.add(root)
    targets.push(...bindParts(model,routes,record,s.id,{handle:'lever',reset:'cancel'},s.controls))
    return root
  })
  const items=objects.map(s=>({s,alive:true,body:{isEnabled:()=>true,translation:()=>new T.Vector3(...s.position),
    rotation:()=>new T.Quaternion()}}))
  let tick=0
  const sim={items,controls:machine,get tick(){return tick},hold:{events:0}} as unknown as Sim
  const cover=new T.Mesh(new T.BoxGeometry(.008,.008,.008),new T.MeshStandardMaterial())
  cover.visible=false;scene.add(cover)
  const h=Math.max(.194,(dual?.81:.15)*height/width),w=h*width/height
  const camera=perspective?new T.PerspectiveCamera(30,width/height,.01,10):
    new T.OrthographicCamera(-w/2,w/2,h/2,-h/2,.01,10)
  const focus=new T.Vector3(.14,.095,0),eye=new T.Vector3(1,.32,.18).normalize()
  camera.position.copy(focus).addScaledVector(eye,perspective?h*.5/Math.tan(Math.PI/12):2)
  camera.lookAt(focus);camera.updateMatrixWorld()
  const pointers=new Set<number>(),session=new AbortController()
  const canvas=Object.assign(new EventTarget(),{
    setPointerCapture:(id:number)=>pointers.add(id),hasPointerCapture:(id:number)=>pointers.has(id),
    releasePointerCapture:(id:number)=>pointers.delete(id)
  }) as unknown as HTMLCanvasElement
  const stage={scene,camera,gl:{render:()=>scene.updateMatrixWorld(true),info:{memory:{}}},scale:()=>1}
  const ui=bindView(stage as unknown as Parameters<typeof bindView>[0],sim,bodies,[...bodies,cover],[],targets)
  const input=controls(canvas,session.signal,sim,ui,{} as Parameters<typeof controls>[4],()=>false)
  const paint=()=>ui.render(undefined,0,input.pressed,undefined,input.activePart)
  const send=(type:string,[clientX,clientY]:Pixel)=>canvas.dispatchEvent(Object.assign(new Event(type),{
    pointerId:1,isPrimary:true,button:0,pointerType,clientX,clientY}))
  const state=(id='north',part='handle')=>machine.get(id,part)!
  const target=(id='north',part='handle')=>targets.find(t=>t.objectId===id&&t.part===part)!
  const pose=(id='north',part='handle')=>ui.partPoints!()[id][part]
  const hint=()=>controlFeedback(input.gauge!).hint
  const pixel=(world:T.Vector3):Pixel=>{
    const p=world.clone().project(camera)
    return [width*(1+p.x)/2,height*(1-p.y)/2]
  }
  function world(d:number,id='north',part='handle'){
    const t=target(id,part),local=part==='handle'?new T.Vector3(.0175965608,.0014893122+q(d),.01043):
      new T.Vector3(.0061300535+rest,.0007374188,-.0025192232)
    local.add(new T.Vector3().fromArray(t.descriptor.rest))
    return t.node.parent!.localToWorld(local)
  }
  const at=(d:number,id='north')=>pixel(world(d,id))
  function step(count=1){
    const events=[]
    for(let i=0;i<count;i++){
      input.cancelStale()
      events.push(...signals.advance(witnesses,machine.step))
      tick++;input.sync()
    }
    paint()
    return events
  }
  function grab(d:number,id='north'){
    if(observe)expect(pose(id).surfaces!.face!.visible).toBe(true)
    send('pointerdown',at(d,id))
    expect(input.capture).toMatchObject({objectId:id,part:'handle',controlId:'lever',gesture:'axisDrag',
      fallback:false,detached:false,wasLatched:d===L})
  }
  function lock(id='north'){
    grab(0,id)
    send('pointermove',at(.85,id));paint()
    send('pointerup',at(.85,id))
    expect(step().map(e=>e.kind)).toEqual(['changed','latched','released'])
    expect(state(id)).toMatchObject({q:q(L),committed:q(L),latched:true,returning:false})
  }
  cleanup.push(()=>{session.abort();machine.dispose();disposeTrees([scene,template])})
  paint()
  return {input,pose,paint,send,step,state,target,at,world,pixel,cover,eye,lock,grab,hint,pointers,session,doc,signals}
}

it('requires a freshly drawn visible low face and drops motion perpendicular to the rail',async()=>{
  const {input,grab,at,send,paint,state,pose}=await panel()
  const start=at(0),p=at(.85)
  grab(0)
  send('pointermove',[start[0]+60,start[1]])
  expect(state().q).toBe(R)
  send('pointermove',p);paint()
  expect(state().q).toBeCloseTo(q(.85),9)
  send('pointerup',p)
  expect(state().q).toBe(q(L))
  if(observe)expect(pose().surfaces!.face!.reason).toBe('stale')
  send('pointerdown',at(L))
  expect(input.capture).toBeNull()
  paint()
  if(observe)for(const [i,pixel] of at(L).entries())expect(pose().anchors.face![i]).toBeCloseTo(pixel,10)
  grab(L)
})

it('also stops at the catch when a generic slider rests at its low endpoint',()=>{
  const camera=new T.OrthographicCamera(-.2,.2,.15,-.15,.01,10)
  camera.position.set(0,0,2);camera.updateMatrixWorld()
  const projection=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
  const drag=beginStrictDrag({type:'slide',id:'rail',part:'pad',min:-.05,max:.05,initial:-.05,
    strict:true,gesture:'axisDrag',latch:{catchAt:.6,tripAt:.8,returnSteps:10}},[400,300],
    {axis:new T.Vector3(1,0,0),contact:new T.Vector3(),pivot:new T.Vector3(),projection,scale:2,q:.01,
      latched:true,rect:{left:0,top:0,width:800,height:600}})
  expect(drag.move([200,300])).toBe(0)
  expect(drag.move([240,300])).toBeCloseTo(.1,12)
  expect(drag.move([150,300])).toBeCloseTo(-.1,12)
})

it.each(['mouse','touch'])('follows a visible %s stroke, catches on release and returns with the finger still held',async pointerType=>{
  const {input,grab,at,send,paint,state,pose,step,target,hint,signals}=await panel({pointerType,perspective:pointerType==='touch'})
  const s=state()
  for(const path of [[.4],[.85,L-epsilon]]){
    grab(0)
    for(const d of path){
      send('pointermove',at(d));paint()
      expect(s.q).toBeCloseTo(q(d),8)
      expect(s.latched).toBe(false)
    }
    send('pointerup',at(path.at(-1)!))
    expect(step().map(e=>e.kind)).toEqual(['released'])
    expect(s.q).toBe(R)
  }
  grab(0);send('pointermove',at(1.2))
  expect(step(60)).toEqual([])
  expect(s).toMatchObject({q:F,active:true,latched:false,returning:false})
  expect(hint()).toContain('松手')
  send('pointerup',at(1.2))
  if(observe)expect(input.samples.at(-1)).toMatchObject({latchQ:q(L),latched:true,cycle:3,pressSequence:3})
  expect(step().map(e=>e.kind)).toEqual(['changed','latched','released'])
  expect(hint()).toContain('已卡住')
  for(const d of [L,.2,D-epsilon]){
    grab(L);send('pointermove',at(d));paint()
    expect(s.q).toBeCloseTo(q(Math.max(L,d)),8)
    send('pointerup',at(d))
    expect(step().map(e=>e.kind)).toEqual(['released'])
    expect(s.q).toBe(q(L))
  }
  grab(L)
  const receipt={pressSequence:7,cycle:3,pressQ:q(L),wasLatched:true,activated:false}
  send('pointermove',at(.99))
  expect(s).toMatchObject({active:false,latched:true,returning:false})
  const start=s.q
  expect(start).toBeCloseTo(q(.99),8)
  if(observe){
    expect(input.samples.at(-1)).toMatchObject({...receipt,detached:true,latchQ:start,latched:true,returning:false})
    expect(input.samples.at(-1)!.deltaRatio).toBeCloseTo(-.29,7)
  }
  send('pointermove',at(0))
  if(observe)expect(input.samples.at(-1)).toMatchObject({...receipt,detached:true,latchQ:start,deltaRatio:0})
  expect(step()).toMatchObject([{kind:'unlatched',cause:'manual',manualSequence:7,cycle:3}])
  expect(hint()).toContain('二次下压')
  expect(hint()).toContain('回程中')
  for(let k=1;k<=21;k++){
    expect(step().map(e=>e.kind)).toEqual(k===21?['returned']:[])
    const expected=start+(R-start)*k/21
    expect(s.q).toBeCloseTo(expected,12)
    expect(target().node.position.y-target().descriptor.rest[1]).toBeCloseTo(expected,12)
    expect(input.capture).toMatchObject({pressSequence:7,detached:true,returning:k<21,latched:false})
    expect(signals.values.arrivals).toBe(k===21?1:0)
    if(observe)expect(pose()).toMatchObject({q:s.q,visualQ:s.q,cycle:3,locked:k<21,returning:k<21,returnSource:'manual'})
  }
  expect(hint()).toContain('已复位，请松手')
  send('pointermove',at(1));send('pointerup',at(1))
  expect(hint()).not.toContain('请松手')
  if(observe)expect(input.samples.at(-1)).toMatchObject({...receipt,deltaRatio:0,detached:true,returning:false,
    returnSource:'manual',latchQ:R,termination:'pointerup',tap:false})
  expect(step(42)).toEqual([])
  expect(s.q).toBe(R)
  expect(signals.values.arrivals).toBe(1)
  grab(0)
  expect(input.capture?.pressSequence).toBe(8)
})

it('discards reverse overtravel at the catch and detects a trip on pointerup without a released event',async()=>{
  const {input,send,at,grab,lock,state,step,paint,hint}=await panel({perspective:true})
  lock();grab(L)
  const p=at(L),back:Pixel=[p[0],p[1]-110]
  send('pointermove',back)
  expect(state().q).toBe(q(L))
  if(observe)expect(input.samples.at(-1)?.deltaRatio).toBe(0)
  const p84=at(.84)
  send('pointermove',[back[0]+p84[0]-p[0],back[1]+p84[1]-p[1]])
  expect(state().q).toBeCloseTo(q(.84),8)
  const p99=at(.99)
  send('pointerup',[back[0]+p99[0]-p[0],back[1]+p99[1]-p[1]])
  expect(input.capture).toBeNull()
  if(observe)expect(input.samples.at(-1)).toMatchObject({type:'pointerup',detached:true,activated:false,pressSequence:2})
  expect(step().map(e=>e.kind)).toEqual(['unlatched'])
  for(let i=0;i<3;i++){
    const d=.99*(21-i)/21
    send('pointerdown',at(d))
    expect(input.capture).toBeNull()
    expect(input.partNotice).toContain('回程')
    if(observe)expect(input.samples.at(-1)).toMatchObject({hitPart:'handle',termination:'locked',capturedPart:null,gestureId:null})
    send('pointerup',at(d))
    expect(step()).toEqual([])
  }
  expect(step(18).map(e=>e.kind)).toEqual(['returned'])
  expect(input.partNotice).toBe('')
  expect(hint()).toContain('已复位')
  paint()
  grab(0)
  expect(input.capture?.pressSequence).toBe(3)
})

it.each(['mouse','touch'])('only a visible deliberate %s cancel press initiates a return',async pointerType=>{
  const {input,send,at,pose,world,pixel,cover,eye,lock,step,state,paint,hint}=await panel({pointerType})
  lock()
  const origin=world(0,'north','reset'),p=pixel(origin)
  if(observe)expect(pose('north','reset')).toMatchObject({cancelFor:'lever',surfaces:{face:{visible:true}}})
  cover.position.copy(origin).addScaledVector(eye,.02);cover.visible=true;paint()
  send('pointerdown',p)
  expect(input.capture).toBeNull()
  cover.visible=false;paint()
  for(const [i,reason] of ['pointercancel','outside','back','cover','valid'].entries()){
    send('pointerdown',p);paint()
    expect(input.capture).toMatchObject({controlId:'cancel',cancelFor:'lever',pressSequence:i+2,pressQ:rest})
    expect(state('north','reset').q).toBe(pressed)
    if(reason==='cover'){cover.visible=true;paint()}
    if(reason==='back')send('pointermove',at(L))
    send(reason==='pointercancel'?reason:'pointerup',reason==='outside'?at(L):p)
    const accepted=reason==='valid'
    if(observe)expect(input.samples.at(-1)).toMatchObject({cancelFor:'lever',pressSequence:i+2,
      activated:accepted,tap:accepted,...(reason==='pointercancel'?{}:{inside:accepted})})
    cover.visible=false
    const events=step()
    if(!accepted){
      expect(events).toEqual([])
      expect(state()).toMatchObject({latched:true,returning:false,q:q(L)})
      expect(step(5)).toEqual([])
    }else{
      expect(events.map(e=>e.kind)).toEqual(['activate','released','unlatched'])
      expect(events[2]).toMatchObject({control:'lever',cause:'cancel',cancelSequence:i+2})
      expect(hint()).toContain('实体取消')
      expect(step(21).map(e=>e.kind)).toEqual(['returned'])
    }
  }
  expect(state('north','reset').activations).toBe(1)
})

it('transfers a partial second press to a seven-second completion edge and ignores a late up',async()=>{
  const {input,grab,at,send,paint,state,step,lock,hint,signals}=await panel({automatic:true})
  lock()
  expect(step(418)).toEqual([])
  grab(L);send('pointermove',at(.84));paint()
  expect(state().q).toBeCloseTo(q(.84),8)
  expect(step()).toMatchObject([{kind:'unlatched',cause:'complete',source:'finished'}])
  expect(state()).toMatchObject({active:false,latched:false,returning:true})
  expect(input.capture).toMatchObject({pressSequence:2,detached:true,returnSource:'complete'})
  expect(hint()).toContain('完成信号')
  expect(step(3)).toEqual([])
  send('pointerup',at(1))
  if(observe)expect(input.samples.at(-1)).toMatchObject({detached:true,deltaRatio:0,returning:true,activated:false})
  expect(step(18).map(e=>e.kind)).toEqual(['returned'])
  expect(step(42)).toEqual([])
  expect(signals.values.arrivals).toBe(1)
})

it('keeps a trip after immediate pointer cancellation and displays the resolved source of simultaneous requests',async()=>{
  const {input,grab,at,send,paint,world,pixel,step,lock,hint}=await panel({automatic:true})
  lock();step(418)
  grab(L);send('pointermove',at(.99));paint()
  send('pointercancel',at(.99))
  if(observe)expect(input.samples.at(-1)).toMatchObject({pressSequence:2,detached:true,latched:true,
    activated:false,termination:'pointercancel'})
  const cancel=pixel(world(0,'north','reset'))
  send('pointerdown',cancel);send('pointerup',cancel)
  const events=step()
  expect(events.map(e=>[e.control,e.kind])).toEqual([['cancel','activate'],['cancel','released'],['lever','unlatched']])
  expect(events[2]).toMatchObject({cause:'complete',causes:['complete','cancel','manual'],manualSequence:2,cancelSequence:3})
  expect(hint()).toContain('完成信号')
  expect(step(21)).toMatchObject([{kind:'returned',cause:'complete'}])
})

it('shows the signal-driven return even when no grip or previous meter is on screen',async()=>{
  const {input,lock,send,step,hint}=await panel({automatic:true})
  lock()
  send('pointerdown',[10,10]);send('pointerup',[10,10])
  expect(input.gauge).toBeUndefined()
  expect(step(419)).toMatchObject([{kind:'unlatched',cause:'complete'}])
  expect(hint()).toContain('完成信号，回程中')
  expect(step(21)).toMatchObject([{kind:'returned'}])
  expect(hint()).toContain('已复位')
})

it.each(['pointercancel','lostpointercapture','blur','hidden','resize','orientationchange'])(
  'rolls back each preview on %s but lets an autonomous return finish',async reason=>{
    const {input,send,at,grab,lock,state,step,paint,pointers,doc,signals}=await panel()
    for(const [start,d] of [[0,.85],[L,.84],[L,.99]]){
      if(start===L&&!state().latched)lock()
      grab(start);send('pointermove',at(d));paint()
      const released=d>=D
      if(released)expect(step(5).map(e=>e.kind)).toEqual(['unlatched'])
      if(reason==='pointercancel'||reason==='lostpointercapture')send(reason,at(d))
      else if(reason==='hidden'){doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));doc.hidden=false}
      else window.dispatchEvent(new Event(reason))
      expect(input.capture).toBeNull()
      expect(pointers.size).toBe(0)
      if(observe)expect(input.samples.at(-1)).toMatchObject({detached:released,deltaRatio:0,activated:false,
        termination:reason==='orientationchange'?'orientation':reason})
      send('pointermove',at(1));send('pointerup',at(1))
      expect(step(17).map(e=>e.kind)).toEqual(released?['returned']:[])
      expect(state().q).toBe(released?R:q(start))
      expect(signals.values.arrivals).toBe(released?1:0)
    }
    lock()
  })

it('keeps a scaled second body latched and clears a half-finished return on restart',async()=>{
  const a=await panel({dual:true})
  a.lock('south');a.lock('north')
  a.grab(L);a.send('pointermove',a.at(.99))
  expect(a.step(11)).toMatchObject([{object:'north',kind:'unlatched',cycle:2}])
  expect(a.state()).toMatchObject({returning:true})
  expect(a.state('south')).toMatchObject({latched:true,q:q(L),cycle:1})
  a.session.abort()
  expect(a.input.capture).toBeNull()
  const b=await panel()
  a.send('pointerup',a.at(.99))
  expect(b.step(42)).toEqual([])
  expect(b.state()).toMatchObject({latched:false,returning:false,q:R,cycle:0})
  expect(b.signals.values.arrivals).toBe(0)
  b.lock()
  expect(b.state().cycle).toBe(1)
})
