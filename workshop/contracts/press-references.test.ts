import {expect,it} from 'vitest'
import {authorReferences,capabilityReferences} from './author'
import {validate} from './validate'
import type {Level} from '../engine/types'
import sample from './examples/level.json'

function panel(){
  const level=structuredClone(sample) as Level
  level.scene.art='art@1'
  const body=level.objects[0]
  body.controls=[{id:'hold.1',part:'key',type:'press',min:-.008771002292633057,max:0,initial:0,
    pressed:-.008771002292633057,partProfile:'radio-button1@1'}]
  body.pressGroups=[{id:'solo',modes:[{key:'hold.1',repeat:'release'}]}]
  return level
}

it('merges group paths across bodies with identical controls while preserving the capability list',()=>{
  const level=panel()
  level.objects.push({...structuredClone(level.objects[0]),id:'twin'})
  const source=structuredClone(level)
  const rows=authorReferences(level)
  expect(rows.map(r=>r.ref)).toEqual(capabilityReferences(level).map(r=>r.ref))
  expect(rows.filter(r=>'features' in r)).toHaveLength(1)
  expect(rows.find(r=>r.ref==='press@1')).toMatchObject({
    features:{partProfile:1,pressGroups:1},
    featurePaths:{
      pressGroups:['/objects/0/pressGroups','/objects/1/pressGroups'],
      partProfile:['/objects/0/controls/0/partProfile','/objects/1/controls/0/partProfile']
    }
  })
  expect(level).toEqual(source)
  delete level.objects[0].pressGroups
  expect(authorReferences(level).find(r=>r.ref==='press@1')).toMatchObject({
    featurePaths:{pressGroups:['/objects/1/pressGroups']}})
})

it('keeps latched expressions and event subscriptions on their respective owner rows',()=>{
  const level=panel()
  level.signals=[{id:'held',kind:'input',object:'parcel',control:'hold.1',property:'latched'}]
  level.winCondition={type:'state',source:'held',op:'==',value:true}
  const checkState=(rows:ReturnType<typeof authorReferences>)=>{
    expect(rows.find(r=>r.ref==='state@1')).toMatchObject({
      features:{mechanicalEvents:1},featurePaths:{mechanicalEvents:['/signals/0/property']}})
    expect(rows.filter(r=>'signalPlan' in r)).toHaveLength(1)
  }
  const only=authorReferences(level)
  checkState(only)
  expect(only.find(r=>r.ref==='link@1')).toBeUndefined()
  expect(only.find(r=>r.ref==='state@1')).toMatchObject({
    signalPlan:{signals:[{id:'held',resolvedUnit:null,property:'latched'}]}})
  level.signals.push(...['entered','released','exited'].map(id=>({id,kind:'flag' as const,initial:false})))
  level.links=(['latched','released','unlatched'] as const).map((event,i)=>({
    type:'link',op:'set',on:{object:'parcel',control:'hold.1',event},write:['entered','released','exited'][i]}))
  const mixed=authorReferences(level)
  checkState(mixed)
  expect(mixed.find(r=>r.ref==='link@1')).toMatchObject({
    features:{mechanicalEvents:1},featurePaths:{mechanicalEvents:['/links/0/on/event','/links/2/on/event']}})
  expect(mixed.find(r=>r.ref==='pointer@1')).not.toHaveProperty('features')
})

it('preserves a property path without inventing a missing state or link owner',()=>{
  const level=panel()
  level.signals=[{id:'held',kind:'input',object:'parcel',control:'hold.1',property:'latched'}]
  for(const owner of ['press@1','indicator@1']){
    if(owner==='indicator@1')level.outputs=[{type:'indicator',source:'held',mode:'progress',label:'状态'}]
    const rows=authorReferences(level)
    expect(rows.some(r=>r.ref==='state@1'||r.ref==='link@1')).toBe(false)
    expect(rows.find(r=>r.ref===owner)).toMatchObject({features:{mechanicalEvents:1},
      featurePaths:{mechanicalEvents:['/signals/0/property']},signalPlan:{signals:[{id:'held'}]}})
  }
})

it.each(['idle','ready','indirect'])('rejects a companion gate that cancels its own primary via %s',source=>{
  const level=panel(),body=level.objects[0]
  const port=(control:string)=>({object:body.id,control})
  for(const id of ['second','third','guard'])body.controls!.push({id,part:id,type:'press',min:0,max:1,initial:0,pressed:1})
  body.pressGroups![0].modes=[
    {key:'hold.1',also:['second'],repeat:'release'},
    {key:'second',also:['third'],repeat:'release'},
    {key:'third',repeat:'release'}
  ]
  level.signals=[
    {id:'busy',kind:'input',...port('hold.1'),property:'active'},
    {id:'idle',kind:'not',sources:['busy']},
    {id:'power',kind:'constant',initial:true},
    {id:'ready',kind:'stable',sources:['power'],seconds:.25,released:[port('hold.1')]},
    {id:'indirect',kind:'input',...port('guard'),property:'active'}
  ]
  const target=port('second')
  level.links=[{type:'link',op:'enable',source,target}]
  if(source==='indirect')level.links.push({type:'link',op:'enable',source:'idle',target:port('guard')})
  expect(()=>validate('Level',level)).toThrow('Level /links/0/source E_CYCLE')
  // Selecting hold.1 requires second, but does not enter second's own mode.
  target.control='third'
  validate('Level',level)
})
