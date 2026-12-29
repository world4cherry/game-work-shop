import {readFileSync} from 'node:fs'
import {afterEach,expect,it,vi} from 'vitest'
import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {partRecord} from '../contracts/parts'
import {createControls} from '../engine/controls'
import {createSignals} from '../engine/signals'
import type {Control,Level,PressGroup,RuleObject,Spec} from '../engine/types'
import type {Sim} from '../engine/world'
import {controlFeedback} from './feedback'
import {controls} from './input'
import {bindParts,partRoutes,type PartTarget} from './part-targets'
import {bindView,disposeTrees} from './stage'

const observe=import.meta.env.MODE==='observe'
const cleanup:(()=>void)[]=[]
afterEach(()=>{
  for(const fn of cleanup.splice(0))fn()
  vi.unstubAllGlobals()
})

type Pixel=[number,number]
const keys=['pause','record','fast','go','stop','rewind']
const groups:PressGroup[]=[
  {id:'motion',release:'stop',modes:[
    ...['go','fast','rewind'].map(key=>({key,from:[null,'go','fast','rewind'].filter(k=>k!==key)})),
    {key:'record',from:[null,'go'],also:['go']}
  ]},
  {id:'hold',modes:[{key:'pause',repeat:'release'}]}
]
const record=partRecord('nvidia-simready/appliance-radio-old-a01@1')!
const bindings=Object.fromEntries(keys.map((key,i)=>['cap_'+key,'button'+(i+1)]))
const specs:Control[]=keys.map(id=>{
  const part='cap_'+id,button=bindings[part]
  const {rest,pressed}=record.parts.find(p=>p.partId===button)!.endpoints
  return {id,part,type:'press',min:pressed,max:rest,initial:rest,pressed,returnSteps:6,partProfile:'radio-'+button+'@1'}
})

const radio={record,bindings,specs,focus:new T.Vector3(0,.19,.044)}
async function deck({pressGroups=groups,pointerType='mouse',dual=false,gate='',pitch=1.25,panel=radio}={}){
  const {record,bindings,specs,focus}=panel
  vi.stubGlobal('self',globalThis)
  vi.stubGlobal('createImageBitmap',async()=>({width:1,height:1}))
  vi.stubGlobal('window',new EventTarget())
  vi.stubGlobal('innerWidth',800)
  vi.stubGlobal('innerHeight',600)
  const doc=Object.assign(new EventTarget(),{hidden:false})
  vi.stubGlobal('document',doc)
  const bytes=readFileSync('../art-review/catalog/objects/'+record.sha256+'.glb')
  const {scene:template,parser}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'')
  const routes=partRoutes(template,parser.associations)
  template.traverse(node=>{if(node instanceof T.Mesh)node.geometry.computeBoundingBox()})
  const objects:Spec[]=(dual?['south','north']:['north']).map(id=>({
    id,prefab:'box@1',position:[dual?(id==='north'?.29:-.29):0,0,0],physics:{type:'fixed'},
    controls:structuredClone(specs),...(pressGroups.length?{pressGroups}:{})
  }))
  const machine=createControls({objects})
  const witness=(alive:boolean)=>[{id:'north',alive} as RuleObject]
  const signals=gate?createSignals({objects,signals:[{id:'ready',kind:'input',object:'north',property:'alive'}],
    winCondition:{type:'state',source:'ready',op:'==',value:true},
    links:[{type:'link',op:'enable',source:'ready',target:{object:'north',control:gate}}]} as Level,
    machine,witness(true)):undefined
  const scene=new T.Scene(),targets:PartTarget[]=[]
  const bodies=objects.map(s=>{
    const root=new T.Group(),model=template.clone(true)
    model.traverse(node=>{
      if(node instanceof T.Mesh)node.material=Array.isArray(node.material)?node.material.map(m=>m.clone()):node.material.clone()
    })
    if(s.id==='south'){model.scale.setScalar(.83);model.rotation.y=.18}
    root.add(model);scene.add(root)
    targets.push(...bindParts(model,routes,record,s.id,bindings,s.controls))
    return root
  })
  const items=objects.map(s=>({s,alive:true,body:{isEnabled:()=>true,translation:()=>new T.Vector3(...s.position),
    rotation:()=>new T.Quaternion()}}))
  const sim={items,controls:machine,tick:0,hold:{events:0}} as unknown as Sim
  const cover=new T.Mesh(new T.BoxGeometry(.014,.014,.014),new T.MeshStandardMaterial())
  cover.visible=false;scene.add(cover)
  const span=dual?.88:.18
  const camera=new T.OrthographicCamera(-span/2,span/2,span*3/8,-span*3/8,.01,10)
  const eye=new T.Vector3(0,pitch,1).normalize()
  camera.position.copy(focus).addScaledVector(eye,2);camera.lookAt(focus);camera.updateMatrixWorld()
  const pointers=new Set<number>(),session=new AbortController()
  session.signal.addEventListener('abort',machine.dispose,{once:true})
  const canvas=Object.assign(new EventTarget(),{
    setPointerCapture:(id:number)=>pointers.add(id),hasPointerCapture:(id:number)=>pointers.has(id),
    releasePointerCapture:(id:number)=>pointers.delete(id)
  }) as unknown as HTMLCanvasElement
  const stage={scene,camera,gl:{render:()=>scene.updateMatrixWorld(true),info:{memory:{}}},scale:()=>1}
  const ui=bindView(stage as unknown as Parameters<typeof bindView>[0],sim,bodies,[...bodies,cover],[],targets)
  const play=vi.fn()
  const input=controls(canvas,session.signal,sim,ui,{play} as unknown as Parameters<typeof controls>[4],()=>false)
  const paint=(time=0)=>ui.render(undefined,time,input.pressed,undefined,input.activePart)
  const send=(type:string,[clientX,clientY]:Pixel)=>canvas.dispatchEvent(Object.assign(new Event(type),{
    pointerId:1,isPrimary:true,button:0,pointerType,clientX,clientY}))
  const state=(key:string,id='north')=>machine.byId(id,key)!
  const target=(key:string,id='north')=>targets.find(t=>t.objectId===id&&t.part==='cap_'+key)!
  const held=(id='north')=>keys.filter(key=>state(key,id).latched)
  const points=(key:string,id='north')=>ui.partPoints!()[id]['cap_'+key]
  function world(key:string,id='north'){
    const t=target(key,id)
    const local=new T.Vector3().fromArray(t.profile?.anchors.face??t.descriptor.anchor!.point)
    local.add(new T.Vector3().fromArray(t.descriptor.rest))
    local.addScaledVector(new T.Vector3().fromArray(t.descriptor.joint!.axis),state(key,id).q)
    return t.node.parent!.localToWorld(local)
  }
  function point(key:string,id='north'):Pixel{
    const p=world(key,id).project(camera)
    return [400*(1+p.x),300*(1-p.y)]
  }
  function tap(key:string,id='north'){
    const p=point(key,id)
    send('pointerdown',p);paint()
    expect(input.capture).toMatchObject({objectId:id,controlId:key})
    send('pointerup',p)
    const events=machine.step()
    paint()
    return events
  }
  cleanup.push(()=>{session.abort();disposeTrees([scene,template])})
  paint()
  return {input,state,target,points,held,world,point,tap,send,paint,play,cover,eye,doc,pointers,session,machine,
    allow:(yes:boolean)=>signals!.refresh(witness(yes))}
}

it('uses angular travel for a rotating key instead of converting degrees to millimetres',()=>{
  const spec:Control={id:'mode',part:'paddle',type:'press',min:-2,max:13,initial:13,pressed:-2}
  const machine=createControls({objects:[{id:'panel',position:[0,0,0],physics:{type:'fixed'},
    prefab:'box@1',controls:[spec],pressGroups:[{id:'bank',modes:[{key:'mode',repeat:'release'}]}]}]})
  machine.down('panel','paddle')
  const state=machine.byId('panel','mode')!
  const key={pressGroup:'bank',pressSequence:1,pressQ:13,wasLatched:false}
  const gauge=controlFeedback({state,key,label:'角度键',unit:'deg',gesture:undefined,degraded:false})
  expect(gauge).toMatchObject({progress:1,hint:'角度键　15°　按住预览'})
  machine.dispose()
})

it.each(['mouse','touch'])('previews only the real key and commits an entire group on a stationary %s release',async pointerType=>{
  const {input,state,target,held,points,point,send,paint,play,machine}=await deck({pointerType})
  const path:[string,boolean,string[]][]=[
    ['go',true,['go']],['go',false,['go']],['record',true,['record','go']],
    ['fast',false,['record','go']],['pause',true,['pause','record','go']],['stop',true,['pause']],
    ['pause',true,[]],['fast',true,['fast']],['record',false,['fast']],['rewind',true,['rewind']]
  ]
  let sequence=0
  for(const [key,activated,after] of path){
    const before=held(),control=state(key),prior=control.q,p=point(key),wasLatched=!!control.latched
    const pressGroup=key==='pause'?'hold':'motion'
    const receipt={pressGroup,wasLatched,pressQ:prior,pressSequence:++sequence}
    if(observe)expect(points(key).surfaces!.face!.visible).toBe(true)
    send('pointerdown',p);paint()
    expect(input.capture).toMatchObject({...receipt,controlId:key,moved:false})
    expect(held()).toEqual(before)
    expect(control.q).toBe(control.spec.pressed)
    expect(control.committed).toBe(prior)
    if(!wasLatched)expect(Math.abs(point(key)[1]-p[1])).toBeGreaterThan(8)
    const preview={...receipt,activated:false,latched:wasLatched,moved:false}
    expect(controlFeedback(input.gauge!).hint).toContain(wasLatched?'已保持，正在按住':'按住预览')
    expect(controlFeedback(input.gauge!).hint).toContain('8.77 mm')
    if(observe)expect(input.samples.at(-1)).toMatchObject({...preview,type:'pointerdown'})
    send('pointermove',p)
    if(observe)expect(input.samples.at(-1)).toMatchObject({...preview,type:'pointermove'})
    send('pointerup',p)
    expect(input.capture).toBeNull()
    expect(held()).toEqual(after)
    const events=machine.step()
    expect(events.every(e=>e.sequence===sequence)).toBe(true)
    expect(events.filter(e=>e.kind==='activate').map(e=>e.control)).toEqual(activated?[key]:[])
    paint()
    if(observe)expect(input.samples.at(-1)).toMatchObject({...receipt,activated,latched:after.includes(key),
      inside:true,moved:false,tap:true,termination:'pointerup'})
    for(const id of keys.filter(k=>k!=='stop')){
      const t=target(id),s=state(id),latched=after.includes(id),q=latched?s.spec.pressed!:s.spec.initial
      expect(s).toMatchObject({latched,q,committed:q,active:false})
      expect(t.node.position.y-t.descriptor.rest[1]).toBeCloseTo(q,12)
      if(observe)expect(points(id)).toMatchObject({latched,q,visualQ:q,committed:q})
    }
    if(after.includes(key))expect(controlFeedback(input.gauge!).hint).toContain('保持')
    if(key==='stop'){
      expect(state('stop').latched).toBeUndefined()
      paint(.4)
      expect(target('pause').visualQ).toBe(state('pause').spec.pressed)
      expect(target('stop').visualQ).toBe(state('stop').spec.initial)
      if(observe)expect(points('pause').surfaces!.face!.reason).toBeNull()
      for(let i=0;i<5;i++)machine.step()
      paint()
    }
  }
  expect(play).toHaveBeenCalledTimes(path.filter(([,accepted])=>accepted).length)
  expect(state('go').activations).toBe(1)
})

it('qualifies the original surface after travel but never a nearer obstacle, displaced release or round trip',async()=>{
  const {cover,eye,world,point,send,paint,state,input,held,machine,tap}=await deck({pitch:.39})
  const p=point('go')
  const front=world('go').addScaledVector(eye,.06)
  send('pointerdown',p);paint()
  cover.position.copy(front);cover.visible=true;paint()
  send('pointerup',p)
  expect(machine.step()).toEqual([])
  expect(held()).toEqual([])
  if(observe)expect(input.samples.at(-1)).toMatchObject({inside:false,restRelease:false,tap:false})
  paint()
  send('pointerdown',p)
  expect(input.capture).toBeNull()
  cover.visible=false;paint()
  for(const back of [true,false]){
    send('pointerdown',p);paint()
    const adjacent=point('fast')
    send('pointermove',adjacent)
    send('pointerup',back?p:adjacent);paint()
    expect(state('go').activations).toBe(0)
    expect(state('fast').activations).toBe(0)
    expect(machine.step()).toEqual([])
  }
  tap('go')
  expect(held()).toEqual(['go'])
  if(observe)expect(input.samples.at(-1)).toMatchObject({inside:true,restRelease:true,tap:true,activated:true})
})

it.each(['pointercancel','lostpointercapture','blur','hidden','resize','orientationchange'])(
  'restores every key on %s and rejects the abandoned pointer',async reason=>{
    const {tap,held,send,point,paint,input,doc,pointers,machine,state,target}=await deck()
    const steps:[string,string[]][]=[
      ['go',['go']],['record',['record','go']],['pause',['pause','record','go']],['pause',['record','go']],
      ['stop',[]],['fast',['fast']],['rewind',['rewind']]
    ]
    for(const [i,[key,next]] of steps.entries()){
      const p=point(key),before=held(),wasLatched=before.includes(key),pressQ=state(key).q
      send('pointerdown',p);paint()
      expect(input.capture?.controlId).toBe(key)
      if(reason==='pointercancel'||reason==='lostpointercapture')send(reason,p)
      else if(reason==='hidden'){doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));doc.hidden=false}
      else window.dispatchEvent(new Event(reason))
      expect(pointers.size).toBe(0)
      expect(input.capture).toBeNull()
      const type=reason==='lostpointercapture'?reason:'pointercancel'
      if(observe)expect(input.samples.at(-1)).toMatchObject({type,controlId:key,pressQ,
        pressSequence:2*i+1,pressGroup:key==='pause'?'hold':'motion',activated:false,wasLatched,latched:wasLatched,
        termination:reason==='orientationchange'?'orientation':reason})
      send('pointermove',p);send('pointerup',p)
      for(let i=0;i<6;i++)expect(machine.step()).toEqual([])
      expect(held()).toEqual(before)
      paint()
      expect(target(key).visualQ).toBe(pressQ)
      expect(tap(key).filter(e=>e.kind==='activate').map(e=>e.control)).toEqual([key])
      expect(held()).toEqual(next)
    }
  })

it.each([['mouse',4],['touch',8]] as const)('checks %s motion at the click boundary even over a large cap',async(pointerType,px)=>{
  const {point,send,paint,input,machine,held}=await deck({pointerType})
  for(const delta of [px+.01,px]){
    const p=point('go')
    send('pointerdown',p);paint()
    send('pointerup',[p[0]+delta,p[1]])
    const accepted=delta===px
    if(observe)expect(input.samples.at(-1)).toMatchObject({hitPart:'cap_go',inside:accepted,
      tap:accepted,activated:accepted,moved:!accepted})
    expect(held()).toEqual(accepted?['go']:[])
    expect(machine.step().some(e=>e.kind==='activate')).toBe(accepted)
    paint()
  }
})

it('requires the new paint after committing a preview even when the primary key did not move',async()=>{
  const {point,send,input,paint,held,points,tap,machine}=await deck()
  const p=point('pause')
  send('pointerdown',p);paint()
  const low=point('pause')
  send('pointerup',p)
  expect(held()).toEqual(['pause'])
  if(observe)expect(points('pause')).toMatchObject({reason:'stale',visible:false})
  send('pointerdown',low)
  expect(input.capture).toBeNull()
  expect(input.partNotice).toContain('画面更新')
  expect(machine.step().map(e=>e.kind)).toEqual(['activate','latched','released'])
  paint()
  tap('pause')
  expect(held()).toEqual([])
})

it.each(['record','go'])('disabling %s during a preview voids that grip even after immediate re-enable',async gate=>{
  const {send,paint,point,allow,input,held,tap,machine}=await deck({gate})
  const p=point('record')
  send('pointerdown',p);paint()
  expect(input.capture?.controlId).toBe('record')
  allow(false);allow(true);input.sync()
  expect(input.capture).toBeNull()
  expect(input.lastPartEnd?.termination).toBe('locked')
  send('pointerup',p)
  expect(machine.step()).toEqual([])
  expect(held()).toEqual([])
  paint();tap('record')
  expect(held()).toEqual(['record','go'])
})

it('isolates equal group names across two scaled bodies and restarts without reviving the previous owner',async()=>{
  const a=await deck({dual:true})
  a.tap('fast','south');a.tap('record','north');a.tap('stop','north')
  expect(a.held('north')).toEqual([])
  expect(a.held('south')).toEqual(['fast'])
  const p=a.point('pause','south')
  a.send('pointerdown',p);a.paint()
  expect(a.input.capture?.objectId).toBe('south')
  a.session.abort()
  expect(a.input.capture).toBeNull()
  expect(a.input.lastPartEnd?.termination).toBe('abort')
  const next=await deck()
  a.send('pointerup',p)
  expect(next.held()).toEqual([])
  expect(next.machine.step()).toEqual([])
  next.tap('record')
  expect(next.held()).toEqual(['record','go'])
})

it('uses the same physical key as a momentary or independent latching press',async()=>{
  const momentary=await deck({pressGroups:[]})
  momentary.tap('go')
  expect(momentary.state('go').latched).toBeUndefined()
  for(let i=0;i<5;i++)momentary.machine.step()
  momentary.paint()
  expect(momentary.target('go').visualQ).toBe(momentary.state('go').spec.initial)
  const standalone=await deck({pressGroups:[{id:'one',modes:[{key:'go',repeat:'release'}]}]})
  standalone.tap('go')
  expect(standalone.held()).toEqual(['go'])
  standalone.tap('go')
  expect(standalone.held()).toEqual([])
})

it('keeps an ungrouped pump cap momentary and waits for its whole 7 mm return before another press',async()=>{
  const pump:Control={id:'pump',part:'cap_pump',type:'press',min:0,max:.007,initial:0,pressed:.007,
    requireReturn:true,returnSteps:6}
  const panel={record:partRecord('cozy-bathroom/pump-bottle@1')!,bindings:{cap_pump:'pumpHead'},
    specs:[pump],focus:new T.Vector3(0,.164,0)}
  const {state,input,point,send,target,paint,machine,tap}=await deck({pressGroups:[],panel,pitch:8})
  const p=point('pump'),head=target('pump'),top=head.node.position.y
  send('pointerdown',p);paint()
  expect(input.capture?.controlId).toBe('pump')
  expect(input.capture).not.toHaveProperty('pressGroup')
  expect(top-head.node.position.y).toBeCloseTo(.007,12)
  send('pointerup',p)
  for(let i=0;i<6;i++){
    send('pointerdown',point('pump'))
    expect(input.capture).toBeNull()
    send('pointerup',point('pump'))
    expect(machine.step().map(e=>e.kind)).toEqual(i===0?['activate','released']:[])
    paint()
    expect(top-head.node.position.y).toBeCloseTo(.007*(5-i)/6,12)
  }
  expect(state('pump').latched).toBeUndefined()
  expect(state('pump').activations).toBe(1)
  tap('pump')
  expect(state('pump').activations).toBe(2)
})
