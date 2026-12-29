import {expect,it} from 'vitest'
import {authorReferences,capabilityReferences} from './author'
import {inspectCombination,searchCapabilities} from './author-guide'
import {validate} from './validate'
import type {Level,Signal} from '../engine/types'
import sample from './examples/level.json'

function panel(){
  const level=structuredClone(sample) as Level
  level.scene.art='art@1'
  const body=level.objects[0]
  body.controls=[
    {id:'reset',part:'key',type:'press',min:0,max:1,initial:0,pressed:1},
    {id:'slide.1',part:'handle',type:'slide',min:-1,max:0,initial:0,strict:true,gesture:'axisDrag',
      latch:{catchAt:.7,tripAt:.94,returnSteps:21,cancelControl:'reset'}}
  ]
  level.signals=[
    {id:'held',kind:'input',object:body.id,control:'slide.1',property:'latched'},
    {id:'travel',kind:'input',object:body.id,control:'slide.1',property:'returning'}
  ]
  return level
}

it('attributes each unconsumed property to its actual control even when a cancel button appears first',()=>{
  const level=panel()
  const button=level.objects[0].controls![0]
  level.objects.push({...structuredClone(level.objects[0]),id:'twin',controls:[{...button,id:'slide.1'}],
    pressGroups:[{id:'solo',modes:[{key:'slide.1',repeat:'release'}]}]})
  level.signals!.push({id:'key',kind:'input',object:'twin',control:'slide.1',property:'latched'})
  const rows=authorReferences(level)
  expect(rows.map(r=>r.ref)).toEqual(capabilityReferences(level).map(r=>r.ref))
  expect(rows.filter(r=>'signalPlan' in r)).toHaveLength(1)
  expect(rows.find(r=>r.ref==='slide@1')).toMatchObject({
    features:{strict:1,latch:1,mechanicalEvents:1},
    featurePaths:{latch:['/objects/0/controls/1/latch'],mechanicalEvents:['/signals/0/property','/signals/1/property']},
    signalPlan:{signals:[{id:'held'},{id:'travel'},{id:'key'}]}
  })
  expect(rows.find(r=>r.ref==='press@1')).toMatchObject({
    featurePaths:{pressGroups:['/objects/1/pressGroups'],mechanicalEvents:['/signals/2/property']}})
})

it('keeps released distinct from the three mechanical events and rejects a returned subscription on a button',()=>{
  const level=panel()
  const events=['latched','released','unlatched','returned'] as const
  level.signals!.push(...events.map(id=>({id,kind:'flag' as const,initial:false})))
  level.winCondition={type:'state',source:'returned',op:'==',value:true}
  level.links=events.map(event=>({type:'link',op:'set',on:{object:'parcel',control:'slide.1',event},write:event}))
  const rows=authorReferences(level)
  expect(rows.find(r=>r.ref==='link@1')).toMatchObject({featurePaths:{
    mechanicalEvents:['/links/0/on/event','/links/2/on/event','/links/3/on/event']}})
  expect(rows.find(r=>r.ref==='state@1')).toMatchObject({featurePaths:{
    mechanicalEvents:['/signals/0/property','/signals/1/property']}})
  expect(rows.find(r=>r.ref==='press@1')).not.toHaveProperty('features')
  const last=level.links[3]
  if('on' in last)last.on.control='reset'
  expect(()=>authorReferences(level)).toThrow('E_DEPENDENCY')
})

it('shows the release boundary and timing on the installed slide and event options',()=>{
  const result=inspectCombination(['slide@1','state@1','link@1'])
  expect(result.features).toMatchObject({strict:1,latch:1,mechanicalEvents:1})
  expect(result.constraints.join()).toMatch(/initial.*catchAt.*tripAt.*completeSignal.*cancelControl.*returnSteps/)
  for(const term of ['压杆','catchAt','tripAt','completeSignal','cancelControl'])
    expect(searchCapabilities('control',term).results.map(r=>r.ref)).toContain('slide@1')
  expect(searchCapabilities('link','returned').fieldHints.join()).toMatch(/returning.*returned.*released/)
})

function gatedPanel(completeSignal:string,control:string){
  const level=panel(),body=level.objects[0]
  const port=(control:string)=>({object:body.id,control})
  const latch=body.controls![1].latch!
  latch.completeSignal=completeSignal
  for(const id of ['primary','companion','other'])body.controls!.push({...body.controls![0],id,part:id})
  body.pressGroups=[{id:'bank',modes:[
    {key:'primary',also:['companion'],repeat:'release'},
    {key:'companion',also:['other'],repeat:'release'},
    {key:'other',repeat:'release'}
  ]}]
  body.controls!.push({id:'power',part:'power',type:'toggle',min:0,max:1,initial:0})
  const twin=structuredClone(body)
  twin.id='twin'
  twin.controls=twin.controls!.filter(c=>!c.latch)
  level.objects.push(twin)
  const remote:Signal={id:'remote',kind:'input',object:twin.id,control:'power',property:'on'}
  level.signals!.push(remote,
    {id:'timer',kind:'stable',sources:['remote'],seconds:1},
    {id:'free',kind:'not',sources:['timer']},
    {id:'busy',kind:'input',...port('primary'),property:'active'},
    {id:'idle',kind:'not',sources:['busy']},
    {id:'saved',kind:'input',...port('primary'),property:'latched'},
    {id:'ready',kind:'stable',sources:['held'],seconds:.25,released:[port('reset')]},
    {id:'settled',kind:'stable',sources:['held'],seconds:.25,released:[port('primary')]}
  )
  const target=port(control)
  level.links=[{type:'link',op:'enable',source:'free',target}]
  return {level,latch,target,remote}
}

const completionPath='Level /objects/0/controls/1/latch/completeSignal '
it.each([['idle','companion'],['ready','reset'],['settled','companion']])(
  'checks the gate of %s through %s for foreign completion sources',(source,key)=>{
    const {level,remote}=gatedPanel(source,key)
    expect(()=>validate('Level',level)).toThrow(completionPath+'E_CONFLICT')
    remote.object='parcel'
    validate('Level',level)
  })

it('keeps unrelated gates, committed holds and like-named keys on another body out of completion previews',()=>{
  const {level,latch,target}=gatedPanel('idle','other')
  validate('Level',level)
  target.control='companion'
  target.object='twin'
  validate('Level',level)
  target.object='parcel'
  latch.completeSignal='saved'
  validate('Level',level)
})

it('detects synchronous feedback through a companion gate but retains the released window delay',()=>{
  const {level,latch,target}=gatedPanel('idle','companion')
  level.links=[{type:'link',op:'enable',source:'held',target}]
  expect(()=>validate('Level',level)).toThrow(completionPath+'E_CYCLE')
  latch.completeSignal='settled'
  validate('Level',level)
})
