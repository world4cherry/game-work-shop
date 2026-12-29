import {expect,it,vi} from 'vitest'
import {createControls} from '../engine/controls'
import {createSignals} from '../engine/signals'
import type {Level} from '../engine/types'
import sample from '../contracts/examples/level.json'
import {verifyControlTrace,verifySignalTrace} from './observe-r10'
import {assess,rawValidator,requireInteraction} from './replay-core'
import {pendingGroupDraw,readPartView} from './replay-parts'

const port={object:'parcel',control:'lever'}
function panel(steps=2,rest=1,timer=7){
  const level=structuredClone(sample) as Level
  level.objects=level.objects.slice(0,1)
  level.objects[0].controls=[
    {id:'lever',part:'handle',type:'slide',min:0,max:1,initial:rest,strict:true,gesture:'axisDrag',
      latch:{catchAt:.7,tripAt:.94,returnSteps:steps,cancelControl:'stop',completeSignal:'finished'}},
    {id:'stop',part:'key',type:'press',min:0,max:1,initial:0,pressed:1}
  ]
  level.signals=[
    {kind:'input',id:'caught',...port,property:'latched'},
    {kind:'input',id:'returning',...port,property:'returning'},
    {kind:'stable',id:'finished',sources:['caught'],seconds:timer},
    ...['latched','unlatched','returned','released'].map(id=>({
      id,kind:'counter' as const,unit:'count',min:0,max:100,initial:0
    }))
  ]
  level.links=(['latched','unlatched','returned','released'] as const).map(event=>({
    type:'link',op:'increment',write:event,on:{...port,event},
    ...event==='latched'?{when:'caught'}:event==='unlatched'?{when:'returning'}:{}
  }))
  return level
}

// Use the public engine to produce events, but construct receipts from
// the input side. No observer expectations are used to drive this fixture.
function session(level=panel()){
  const controls=createControls(level),signals=createSignals(level,controls,[])
  const frames:any[]=[],input:any[]=[],batch:any[]=[]
  let grip:any
  function step(){
    const controlEvents=frames.length?signals.advance([],controls.step):[]
    frames.push({tick:frames.length,events:0,controls:controls.snapshot(),controlEvents,
      partInputs:batch.splice(0),...signals.snapshot()})
  }
  step()
  function sample(type:string,delta=0,part='handle'){
    const button=part==='key',object=port.object,s=controls.get(object,part)!
    const down=type==='pointerdown',up=type==='pointerup'
    if(down){
      const pressQ=s.q
      expect(controls.down(object,part)).toBe(true)
      const pressSequence=controls.sequence(object,part)!
      grip={gestureId:pressSequence+20,wasLatched:!!s.latched,pressSequence,pressQ}
    }
    const detached=()=>controls.detached(object,part,grip.pressSequence)
    if(delta)controls.drag(object,part,delta)
    if(up&&!detached())controls.up(object,part,button)
    if(type==='pointercancel')controls.cancel(object,part)
    const e={...grip,type,tick:frames.length-1,seq:input.length+1,gesture:'part',pointerId:3,
      controlId:s.spec.id,capturedId:object,capturedPart:part,capturedPartId:part+'Id',
      hitId:object,hitPart:part,hitPartId:part+'Id',termination:down||type==='pointermove'?null:type,
      partGesture:s.spec.gesture,deltaRatio:delta,degraded:false,fallback:false,moved:!button&&!down,
      tap:up&&button,inside:up&&!detached()?button:undefined,restRelease:false,
      activated:up&&button,latched:!!s.latched,...button?{cancelFor:'lever'}:
        {latchQ:s.q,cycle:s.cycle,returnSource:s.returnSource,returning:s.returning,detached:detached()}}
    input.push(e)
    batch.push({...e,id:object,part,partId:e.capturedPartId})
  }
  const down=()=>sample('pointerdown'),up=()=>sample('pointerup'),move=(v:number)=>sample('pointermove',v)
  const lock=()=>{down();move(level.objects[0].controls![0].initial?-1:1);up()}
  const click=()=>{sample('pointerdown',0,'key');sample('pointerup',0,'key')}
  const other=(d:number)=>{
    sample('pointerdown',0,'extra')
    sample('pointermove',d,'extra')
    sample('pointerup',0,'extra')
  }
  const cancel=()=>sample('pointercancel')
  return {input,frames,level,down,move,up,step,click,lock,cancel,other}
}
type Trial=ReturnType<typeof session>
function check(t:Trial){
  verifyControlTrace(t.frames,t.input,t.level)
  verifySignalTrace(t.frames,t.level)
}

it('requires Boolean fields on a declared latch only, including dotted IDs and specific instances',()=>{
  const level=panel()
  const twin=structuredClone(level.objects[0])
  twin.id='other.unit'
  delete twin.controls![0].latch
  level.objects.push(twin)
  const validate=rawValidator(level)
  for(const field of ['latched','returning']){
    const key='controls/parcel/lever/'+field
    validate({[key]:true},'/raw')
    expect(()=>validate({[key]:1},'/raw')).toThrow('E_TYPE')
    for(const k of ['parcel/stop','parcel/handle','other.unit/lever'])
      expect(()=>validate({['controls/'+k+'/'+field]:false},'/raw')).toThrow('E_REF')
    const frame={tick:0,events:0,controls:{parcel:{lever:{[field]:1}}}}
    expect(assess([frame],{raw:{[key]:1},settlements:0,tolerance:0}).failures).toHaveLength(1)
  }
})

it.each([0,1])('checks the rest end %i on reversals, interrupts, re-presses and late releases',rest=>{
  const t=session(panel(1,rest))
  const dir=rest?-1:1
  t.down();t.move(dir);t.step();t.move(-dir*.31);t.up();t.step()
  t.down();t.move(dir);t.cancel();t.step()
  expect(t.frames.at(-1).signals.latched).toBe(0)
  expect(()=>requireInteraction(t.frames,t.input,3,t.level)).toThrow('E_INTERACTION')
  t.lock();t.step()
  for(const delta of [0,-.4,.23]){
    t.down();t.move(dir*delta);t.up();t.step()
  }
  t.down();t.move(dir*.22);t.cancel();t.step()
  expect(t.frames.at(-1).signals).toMatchObject({latched:1,unlatched:0,released:5})
  t.down();t.move(dir*.24);t.step();t.step();t.up();t.step()
  expect(t.frames.at(-1).signals).toMatchObject({unlatched:1,returned:1,released:5})
  check(t)
})

function manual(){
  const t=session()
  t.lock();t.step()
  t.down();t.move(-.24);t.step()
  t.move(0);t.step();t.step();t.up();t.step()
  return t
}
it('credits only the initial commit before settlement, even when arrival has no contemporaneous release',()=>{
  const t=manual()
  check(t)
  requireInteraction(t.frames,t.input,4,t.level)
  expect(()=>requireInteraction(t.frames,t.input,0,t.level)).toThrow('E_INTERACTION')
  expect(()=>requireInteraction(t.frames,t.input.slice(3),5,t.level)).toThrow('E_INTERACTION')
  const keys=['detached','activated','returning','wasLatched','cycle','latched','pressQ','pressSequence']
  for(const key of keys){
    const f=manual(),e=f.input[2]
    e[key]=typeof e[key]==='boolean'?!e[key]:e[key]+1
    expect(()=>requireInteraction(f.frames,f.input,4,f.level),key).toThrow('E_INTERACTION')
  }
  for(const i of [0,1,2]){
    const t=manual()
    t.frames[1].controlEvents[i].sequence++
    expect(()=>requireInteraction(t.frames,t.input,4,t.level)).toThrow('E_INTERACTION')
  }
})

it('rejects a forged receipt, premature arrival, wrong cycle, cross-body source or missing subscription',()=>{
  const corrupt:((t:Trial)=>void)[]=[
    t=>{t.input[3].pressSequence=1},t=>{t.input[4].detached=false},t=>{t.input[5].deltaRatio=.01},
    t=>{t.input[5].latchQ=1},t=>{t.input[6].cycle++},t=>{t.input[6].returnSource='cancel'},
    t=>{t.frames[1].controlEvents[1].source='stop'},t=>{t.frames[2].controlEvents[0].from=.8},
    t=>{t.frames[2].controlEvents[0].manualSequence=3},t=>{t.frames[2].controlEvents[0].cause='cancel'},
    t=>{t.frames[2].controlEvents[0].completeEdge={phase:'step',signal:'finished'}},
    t=>{t.frames[2].controls.parcel.lever.active=true},t=>{t.frames[3].controls.parcel.lever.q=1},
    t=>{t.frames[3].controls.parcel.lever.returning=false},t=>{t.frames[3].signals.returned=1},
    t=>{t.frames[3].controlEvents.push(t.frames[4].controlEvents.pop())},
    t=>{t.frames[4].controlEvents[0].object='other'},t=>{t.frames[4].controlEvents[0].cycle++},
    t=>{t.frames[4].controlEvents[0].source='stop'},t=>{t.frames[4].controlEvents[0].causes.push('cancel')},
    t=>{t.frames[5].controlEvents.push(t.frames[4].controlEvents[0])},
    t=>{t.frames[5].controlEvents.push({...port,kind:'released',sequence:2})},
    t=>{t.frames[4].writes.length=0},t=>{t.frames[4].writes[0].sequence++},
    t=>{t.frames[4].writes[0].qualifiedOnDown=true},t=>{t.frames[4].writes[0].after=0},
    t=>{t.frames[4].writes.push(t.frames[4].writes[0])},t=>{t.frames[5].signals.returned=0}
  ]
  for(const edit of corrupt){
    const t=manual()
    edit(t)
    expect(()=>check(t),String(edit)).toThrow('E_TRACE')
  }
})

it('reconciles a physical cancel, detached pointer cancellation and the first valid cancel sequence',()=>{
  const t=session()
  t.lock();t.down();t.move(-.24);t.cancel();t.click();t.click();t.step();t.step();t.step()
  expect(t.frames[1].controlEvents.at(-1)).toMatchObject({
    cause:'cancel',causes:['cancel','manual'],cancelSequence:3,manualSequence:2})
  check(t)
  requireInteraction(t.frames,t.input.slice(6),3,t.level)
  t.frames[1].controlEvents.at(-1).cancelSequence=4
  expect(()=>check(t)).toThrow('E_TRACE')
})

it('verifies stable expiry, a forced release during preview and delayed arrival with no further up',()=>{
  const t=session(panel(21))
  t.lock()
  for(let tick=1;tick<420;tick++)t.step()
  t.down();t.move(-.1);t.step()
  expect(t.frames[420].controlEvents[0]).toMatchObject({kind:'unlatched',cause:'complete',
    completeEdge:{signal:'finished',phase:'step'}})
  for(let i=0;i<21;i++)t.step()
  expect(t.frames[440].signals.returned).toBe(0)
  expect(t.frames[441].signals.returned).toBe(1)
  check(t)
  t.up();t.step()
  check(t)
  t.frames[419].windows.finished.ticks--
  expect(()=>check(t)).toThrow('E_TRACE')
})

it('checks competing causes in priority order in a single fixed step',()=>{
  const t=session(panel(1,1,.05))
  t.lock();t.step();t.step()
  t.down();t.move(-.25);t.up();t.click();t.step();t.step()
  expect(t.frames[3].controlEvents.at(-1)).toMatchObject({cause:'complete',causes:['complete','cancel','manual']})
  check(t)
  t.frames[3].controlEvents.at(-1).causes.reverse()
  expect(()=>check(t)).toThrow('E_TRACE')
})

it.each([false,true])('checks same-tick dependency order with a concurrent second manual request = %s',manual=>{
  const level=panel()
  const controls=level.objects[0].controls!
  controls.unshift({...controls[0],id:'second',part:'extra',
    latch:{catchAt:.7,tripAt:.94,returnSteps:2,completeSignal:'returning'}})
  level.signals!.push({id:'allHome',kind:'flag',initial:false})
  level.links!.push({type:'link',on:{object:'parcel',control:'second',event:'returned'},write:'allHome',op:'set'})
  const t=session(level)
  t.lock();t.other(-1);t.step()
  if(manual)t.other(-.24)
  t.down();t.move(-.24);t.up();t.step();t.step();t.step()
  const [a,b]=t.frames[2].controlEvents
  expect(a).toMatchObject({control:'lever',kind:'unlatched',cycle:1,cause:'manual'})
  expect(b).toMatchObject({control:'second',kind:'unlatched',cycle:2,cause:'complete',
    causes:manual?['complete','manual']:['complete'],completeEdge:{phase:'mechanical',signal:'returning'}})
  expect(t.frames[4].controlEvents.map((e:any)=>e.control)).toEqual(['second','lever'])
  expect(t.frames[4].signals.allHome).toBe(true)
  check(t)
  for(const edit of [(e:any)=>{e.cycle=1},(e:any)=>{e.completeEdge.phase='step'},(e:any)=>{e.causes=[]}]){
    t.frames[2].controlEvents[1]=structuredClone(b)
    edit(t.frames[2].controlEvents[1])
    expect(()=>check(t)).toThrow('E_TRACE')
  }
  t.frames[2].controlEvents=[b,a]
  expect(()=>check(t)).toThrow('E_TRACE')
})

it('waits for paint only after the same lever has actually locked at the original visible point',()=>{
  const prior={partId:'lever',controlId:'lever',partProfile:'toaster-lever@1',nodePath:'/nodes/1',
    anchors:{face:[14,16]},surfaces:{face:{visible:true,reason:null,point:[14,16]}}}
  const current={...prior,cycle:1,latched:true,returning:false,anchors:{},
    surfaces:{face:{visible:false,reason:'stale',point:[14,16]}}}
  const projection={width:390,height:844}
  const draw={parts:{parcel:{handle:prior}},projection,seq:2,tick:0,received:2}
  const last={...manual().input[2],capturedPartId:'lever'}
  let data:any
  const ready=(patch={},live={})=>{
    data={draws:[draw],input:[{...last,...patch}],parts:{parcel:{handle:{...current,...live}}},
      projection,tick:0,rendered:2,capture:null,raw:{received:3}}
    const target={target:'parcel',part:'handle'}
    return pendingGroupDraw({...target,type:'down',anchor:'face',timeoutMs:400,durationMs:0},readPartView(target))
  }
  vi.stubGlobal('window',{observe:()=>data})
  try{
    expect(ready()).toBe(true)
    for(const patch of [{type:'pointercancel'},{detached:true},{wasLatched:true},{latched:false},
      {cycle:2},{returning:true},{capturedId:'other'},{capturedPart:'other'},{capturedPartId:'other'},
      {controlId:'other'},{pressSequence:2},{tick:1},{seq:2}])expect(ready(patch)).toBe(false)
    for(const live of [{cycle:2},{latched:false},{returning:true},{nodePath:'/nodes/2'},
      {surfaces:{face:{visible:false,reason:'occluded'}}}])expect(ready({},live)).toBe(false)
    draw.received=3
    expect(ready()).toBe(false)
  }finally{vi.unstubAllGlobals()}
})
