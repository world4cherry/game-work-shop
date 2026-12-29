import {expect,it} from 'vitest'
import R from '@dimforge/rapier3d-compat'
import {createControls} from './controls'
import {createSignals} from './signals'
import {simulate} from './world'
import type {Control,Level,Signal} from './types'

const key=(id:string):Control=>({id,part:id,type:'press',initial:0,pressed:1,min:0,max:1})
const port=(control:string)=>({object:'panel',control})
const counter=(id:string):Signal=>({id,kind:'counter',unit:'count',initial:0,min:0,max:50})
function level():Level{
  return {schemaVersion:1,id:'groups',revision:1,seed:98,scene:{template:'studio@1',gravity:[0,0,0],art:'art@1'},
    objects:[{id:'panel',prefab:'box@1',position:[0,1,0],physics:{type:'fixed'},
      controls:[key('base'),key('boost'),key('stop'),{id:'gate',part:'gate',type:'toggle',min:0,max:1,initial:1}],
      pressGroups:[{id:'mode',release:'stop',modes:[{key:'base'},{key:'boost',also:['base']}]}]}],zones:[],
    signals:[
      {id:'power',kind:'input',...port('gate'),property:'on'},
      {id:'low',kind:'input',...port('base'),property:'latched'},
      {id:'high',kind:'input',...port('boost'),property:'latched'},
      {id:'both',kind:'and',sources:['low','high']},
      {id:'either',kind:'or',sources:['low','high']},
      {id:'idle',kind:'not',sources:['either']},
      {id:'memory',kind:'flag',initial:false},
      ...['pairs','button','manual','exits','stops','gated','other'].map(counter)
    ],
    links:[
      {type:'link',op:'increment',on:{...port('boost'),event:'activate'},when:'both',write:'button'},
      {type:'link',op:'set',on:{...port('base'),event:'latched'},when:'both',write:'memory'},
      {type:'link',op:'increment',on:{...port('boost'),event:'latched'},when:'memory',write:'gated'},
      {type:'link',op:'increment',on:{...port('boost'),event:'latched'},when:'both',write:'pairs'},
      {type:'link',op:'increment',on:{...port('base'),event:'activate'},write:'manual'},
      {type:'link',op:'increment',on:{...port('base'),event:'unlatched'},when:'idle',write:'exits'},
      {type:'link',op:'increment',on:{...port('stop'),event:'activate'},write:'stops'},
      {type:'link',op:'increment',on:{...port('base'),event:'released'},write:'other'}
    ],winCondition:{type:'state',source:'pairs',unit:'count',op:'==',value:3},onWin:[{type:'showSuccess'}]}
}
function session(data=level()){
  const c=createControls(data)
  const observations:boolean[][]=[]
  const s:ReturnType<typeof createSignals>=createSignals(data,c,[],()=>{
    observations.push([s.values.low===true,s.values.high===true])
  })
  const down=(id:string)=>c.down('panel',id)
  const up=(id:string)=>c.up('panel',id,true)
  const click=(id:string)=>{expect(down(id)).toBe(true);up(id)}
  const step=()=>{
    const events=c.step()
    s.advance([])
    return {events,writes:s.snapshot().writes}
  }
  return {c,s,down,up,click,step,observations}
}

it.each([false,true])('samples mechanical gates on one complete state with reversed links=$0',reverse=>{
  const data=level()
  if(reverse)data.links!.reverse()
  const {c,s,down,up,step,observations}=session(data)
  expect(down('boost')).toBe(true)
  expect(c.sequence('panel','boost')).toBe(1)
  expect(s.values).toMatchObject({low:false,high:false,pairs:0})
  up('boost')
  expect(c.sequence('panel','boost')).toBeUndefined()
  expect(observations).toEqual([[false,false],[true,true]])
  expect(s.values).toMatchObject({low:true,high:true,pairs:1,button:0,manual:0,other:0,memory:true,gated:0})
  const {events,writes}=step()
  const context={object:'panel',sequence:1}
  expect(events).toEqual([
    {...context,control:'boost',kind:'activate'},
    {...context,control:'base',kind:'latched',source:'boost',group:'mode'},
    {...context,control:'boost',kind:'latched',source:'boost',group:'mode'},
    {...context,control:'boost',kind:'released'}
  ])
  expect(writes).toHaveLength(4)
  expect(writes.map(w=>w.write)).toEqual(['button','memory',...reverse?['pairs','gated']:['gated','pairs']])
  expect(writes.find(w=>w.write==='button')).toMatchObject({accepted:false,qualifiedOnDown:false,reason:'early',sequence:1})
  const index=(name:string)=>data.links!.findIndex(l=>'on' in l&&l.write===name)
  expect(writes.find(w=>w.write==='gated')).toEqual({index:index('gated'),sequence:1,write:'gated',
    accepted:false,before:0,after:0,qualification:'mechanical',reason:'condition'})
  expect(writes.find(w=>w.write==='pairs')).toEqual({index:index('pairs'),sequence:1,write:'pairs',
    accepted:true,before:0,after:1,qualification:'mechanical',reason:'committed'})
  expect(step()).toEqual({events:[],writes:[]})
})

it('keeps each real click and each exit receipt in a single tick, including idle stop',()=>{
  const {s,click,step,observations}=session()
  for(const id of ['base','boost','boost','stop','stop','boost'])click(id)
  const {events,writes}=step()
  expect(events.filter(e=>e.kind==='released').map(e=>e.sequence)).toEqual([1,2,3,4,5,6])
  expect(events.flatMap(e=>e.kind==='unlatched'?[[e.control,e.source,e.sequence]]:[]))
    .toEqual([['base','stop',4],['boost','stop',4]])
  expect(events.filter(e=>e.kind==='latched').map(e=>[e.control,e.sequence]))
    .toEqual([['base',1],['boost',2],['base',6],['boost',6]])
  expect(writes.filter(w=>w.write==='manual'||w.write==='other').map(w=>w.sequence)).toEqual([1,1])
  expect(writes.filter(w=>w.write==='stops').map(w=>w.sequence)).toEqual([4,5])
  expect(writes.filter(w=>w.write==='exits').map(w=>w.sequence)).toEqual([4])
  expect(writes.filter(w=>w.write==='pairs').map(w=>w.sequence)).toEqual([2,6])
  expect(s.values).toMatchObject({low:true,high:true,pairs:2,exits:1,stops:2})
  expect(observations).not.toContainEqual([false,true])
})

it.each(['base','boost'])('invalidates an entire gesture when %s loses enable before release',disabled=>{
  const data=level()
  data.links!.push({type:'link',op:'enable',source:'power',target:port(disabled)})
  const {c,s,click,down,up,step}=session(data)
  click('base')
  step()
  expect(down('boost')).toBe(true)
  click('gate')
  expect(c.active()).toEqual([])
  expect(c.byId('panel','boost')).toMatchObject({active:false,q:0,latched:false})
  expect(down('boost')).toBe(false)
  click('gate')
  up('boost')
  const {events,writes}=step()
  expect(events.every(e=>e.control==='gate')).toBe(true)
  expect(writes).toEqual([])
  expect(s.values).toMatchObject({low:true,high:false,pairs:0})
  click('boost')
  expect(step().writes.find(w=>w.write==='pairs')).toMatchObject({accepted:true,sequence:5})
  expect(s.values).toMatchObject({low:true,high:true,pairs:1})
})

it('separates an interrupted release-key subscription from valid mechanical exits',()=>{
  const data=level()
  for(const link of data.links!)if('on' in link&&link.write==='stops')link.when='power'
  const {click,down,up,step}=session(data)
  click('boost')
  step()
  down('stop')
  click('gate');click('gate')
  up('stop')
  const {writes}=step()
  expect(writes.find(w=>w.write==='stops')).toMatchObject({
    sequence:2,before:0,after:0,accepted:false,reason:'interrupted',qualifiedOnDown:true
  })
  expect(writes.find(w=>w.write==='exits')).toMatchObject({
    sequence:2,before:0,after:1,accepted:true,reason:'committed',qualification:'mechanical'
  })
})

it.each([false,true])('retains ordinary per-link evaluation with clear-first=$0',clearFirst=>{
  const data=level()
  data.signals!.find(s=>s.id==='memory')!.initial=true
  data.links=[
    {type:'link',op:'clear',on:{...port('gate'),event:'released'},write:'memory'},
    {type:'link',op:'increment',on:{...port('gate'),event:'activate'},when:'memory',write:'manual'}
  ]
  if(!clearFirst)data.links.reverse()
  const {c,down,click,up,step,s}=session(data)
  down('gate')
  c.cancel()
  up('gate')
  click('gate')
  up('gate')
  const {writes,events}=step()
  expect(events).toEqual(['activate','changed','released'].map(kind=>({...port('gate'),kind})))
  expect(writes.map(w=>w.write)).toEqual(clearFirst?['memory','manual']:['manual','memory'])
  expect(writes.find(w=>w.write==='manual')).toMatchObject({sequence:2,qualifiedOnDown:true,
    accepted:!clearFirst,reason:clearFirst?'interrupted':'committed'})
  expect(s.values).toMatchObject({memory:false,manual:clearFirst?0:1})
  expect(step()).toEqual({events:[],writes:[]})
})

it('associates two bodies with one physics tick and starts a clean world after disposal',async()=>{
  await R.init()
  const data=level()
  data.objects.unshift({...structuredClone(data.objects[0]),id:'copy',position:[2,1,0]})
  data.signals!.push({id:'copyOn',kind:'input',object:'copy',control:'base',property:'latched'},counter('copyClicks'))
  data.links!.push({type:'link',op:'increment',on:{object:'copy',control:'base',event:'activate'},write:'copyClicks'})
  const g=simulate(data)
  try{
    g.controls.down('panel','boost')
    g.controls.down('copy','base')
    g.controls.up('copy','base',true)
    g.controls.up('panel','boost',true)
    g.step()
    const frame=g.snapshot()
    expect(frame.controlEvents!.filter(e=>e.kind==='released').map(e=>e.sequence)).toEqual([2,1])
    expect(frame.signals).toMatchObject({low:true,high:true,pairs:1,copyOn:true,copyClicks:1,manual:0})
    expect(frame.writes!.find(w=>w.write==='copyClicks')?.sequence).toBe(2)
    expect(frame.writes!.find(w=>w.write==='pairs')?.sequence).toBe(1)
    g.controls.down('panel','stop')
    g.controls.up('panel','stop',true)
    g.step()
    expect(g.controls.byId('panel','stop')!.q).toBeCloseTo(5/6,12)
    expect(g.snapshot().signals).toMatchObject({low:false,high:false,copyOn:true,exits:1,stops:1})
    g.controls.down('panel','boost')
  }finally{g.dispose()}
  const fresh=simulate(data)
  try{
    g.controls.up('panel','boost',true)
    fresh.step()
    expect(fresh.snapshot()).toMatchObject({controlEvents:[],writes:[],
      signals:{low:false,high:false,copyOn:false,copyClicks:0,pairs:0,exits:0,stops:0}})
    expect(fresh.controls.byId('panel','stop')).toMatchObject({q:0,activations:0})
    fresh.controls.down('panel','boost')
    expect(fresh.controls.sequence('panel','boost')).toBe(1)
  }finally{fresh.dispose()}
})
