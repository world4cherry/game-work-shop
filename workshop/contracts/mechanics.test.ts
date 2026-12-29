import {expect,it} from 'vitest'
import type {Control,Level,PressGroup} from '../engine/types'
import {validate,capabilityReferences} from './validate'
import {compileSignals} from './signals'
import {checkStops} from './mechanics'

function level(controls:Control[],pressGroups?:PressGroup[]):Level{
  return {
    schemaVersion:1,id:'console',revision:1,seed:5,
    scene:{template:'studio@1',gravity:[0,0,0],art:'art@1'},
    objects:[{id:'station',prefab:'box@1',position:[0,0,0],physics:{type:'fixed'},controls,
      ...(pressGroups?{pressGroups}:{})}],
    zones:[],winCondition:{type:'at',target:'station',position:[1,0,0],tolerance:0},
    onWin:[{type:'showSuccess'}]
  }
}
function valid(data:Level){
  const before=structuredClone(data)
  validate('Level',data)
  expect(data).toEqual(before)
}
const dial:Control={
  id:'tune',part:'outer',type:'rotate',strict:true,gesture:'arcDrag',partProfile:'ring-target@1',
  min:-40,max:60,initial:5,unit:'mark',stops:[{q:-40,value:9},{q:5,value:4},{q:60,value:1}]
}
const press=(id:string):Control=>({id,part:'key.'+id,type:'press',min:1,max:2,initial:2,pressed:1})
const port=(control:string)=>({object:'station',control})
const check=(data:Level,path:string)=>expect(()=>validate('Level',data)).toThrow(path)

it('preserves descending readings and exposes the mechanical index independently of the axis',()=>{
  const data=level([dial])
  data.signals=[
    {id:'reading',kind:'input',...port('tune'),property:'value',unit:'mark'},
    {id:'slot',kind:'input',...port('tune'),property:'index',unit:'1'},
    {id:'angle',kind:'input',...port('tune'),property:'committed',unit:'deg'}
  ]
  valid(data)
  const {info}=compileSignals(data)
  expect(info.get('reading')).toMatchObject({lo:1,hi:9,unit:'mark'})
  expect(info.get('slot')).toMatchObject({lo:0,hi:2,unit:'1'})
  expect(info.get('angle')).toMatchObject({lo:-40,hi:60,unit:'deg'})
  expect(capabilityReferences(data).filter(r=>r.category==='control').map(r=>r.ref)).toEqual(['rotate@1'])
  valid(level([{...dial,type:'slide',gesture:'axisDrag'}]))
  for(const gesture of ['axisDrag','arcDrag'] as const){
    const {stops,...hinge}=dial
    valid(level([{...hinge,type:'hinge',gesture}]))
  }
  checkStops([{q:0,value:1},{q:.1,value:1.5},{q:.7,value:7}],'/profile')
  expect(()=>checkStops([{q:1,value:0},{q:NaN,value:2}],'/scale','Profile')).toThrow('Profile /scale/1/q E_RANGE')
})

it.each<[string,object,string]>([
  ['unknown profile version',{partProfile:'ring-target@2'},'partProfile'],
  ['unversioned profile',{partProfile:'ring-target'},'partProfile'],
  ['non-boolean strict switch',{strict:1},'strict'],
  ['implicit horizontal drag',{gesture:undefined},'gesture'],
  ['horizontal fallback',{fallback:'horizontalDrag'},'fallback'],
  ['screen travel',{travel:.5},'travel'],
  ['duplicate angle',{stops:[{q:-40,value:1},{q:5,value:2},{q:5,value:3},{q:60,value:4}]},'stops/2/q'],
  ['reversed axis',{stops:[{q:-40,value:1},{q:10,value:2},{q:5,value:3},{q:60,value:4}]},'stops/2/q'],
  ['reversed middle reading',{stops:[{q:-40,value:1},{q:5,value:2},{q:60,value:1}]},'stops/2/value'],
  ['duplicate reading',{stops:[{q:-40,value:1},{q:5,value:1},{q:60,value:2}]},'stops/1/value'],
  ['nonfinite reading',{stops:[{q:-40,value:1},{q:60,value:Infinity}]},'stops/1/value'],
  ['missing start',{min:-45},'stops/0/q'],
  ['missing end',{max:65},'stops/2/q'],
  ['unlisted initial',{initial:0},'initial'],
  ['regular grid',{steps:20},'steps'],
  ['second mapping',{map:[1,2]},'map'],
  ['reverse flag',{reverse:false},'reverse'],
  ['hinge stop table',{type:'hinge'},'stops']
])('rejects ambiguous dial configuration: %s',(_,patch,field)=>{
  const spec=Object.fromEntries(Object.entries({...dial,...patch}).filter(([,v])=>v!==undefined)) as Control
  check(level([spec]),'/objects/0/controls/0/'+field)
})

function bank(){
  const data=level(['play','next','previous','pair','stop','pause'].map(press),[
    {id:'drive',release:'stop',modes:[
      {key:'play',from:[null,'next','previous']},
      {key:'next',from:[null,'play','previous']},
      {key:'previous',from:[null,'play','next']},
      {key:'pair',from:[null,'play'],also:['play']}
    ]},
    {id:'pause',modes:[{key:'pause',repeat:'release'}]}
  ])
  data.signals=[{id:'running',kind:'input',...port('play'),property:'latched'},
    {id:'released',kind:'counter',unit:'count',initial:0,min:0,max:10}]
  data.links=[{type:'link',on:{...port('pair'),event:'unlatched'},op:'increment',write:'released'}]
  return data
}

it('resolves each bank on its own instance and distinguishes a momentary release key',()=>{
  const data=bank()
  data.objects.push({...structuredClone(data.objects[0]),id:'other'})
  valid(data)
  expect(compileSignals(data).info.get('running')?.unit).toBeNull()
  data.signals![0].control='stop'
  check(data,'/signals/0/property E_REF')
  data.signals![0].control='play'
  data.links=[{type:'link',on:{...port('play'),event:'returned'},op:'increment',write:'released'}]
  check(data,'/links/0/on/event E_DEPENDENCY')
  data.links=[{type:'link',on:{...port('play'),event:'latched'},op:'increment',write:'released'}]
  valid(data)
})

it.each<[string,(g:PressGroup[])=>void,string]>([
  ['duplicate group',g=>g[1].id='drive','1/id E_DUPLICATE'],
  ['duplicate key',g=>g[0].modes[1].key='play','0/modes/1/key E_DUPLICATE'],
  ['overlapping groups',g=>g[1].modes[0].key='play','1/modes/0/key E_CONFLICT'],
  ['release is a member',g=>g[0].release='play','0/release E_CONFLICT'],
  ['foreign key',g=>g[0].modes[1].key='other.next','0/modes/1/key E_REF'],
  ['self link',g=>g[0].modes[0].also=['play'],'0/modes/0/also/0 E_CYCLE'],
  ['mutual link',g=>g[0].modes[0].also=['pair'],'0/modes/3/also/0 E_CYCLE'],
  ['foreign member',g=>g[0].modes[0].also=['pause'],'0/modes/0/also/0 E_REF'],
  ['unknown predecessor',g=>g[0].modes[0].from=['pause'],'0/modes/0/from/0 E_REF'],
  ['duplicate predecessor',g=>g[0].modes[0].from=[null,null],'0/modes/0/from E_UNIQUEITEMS'],
  ['self predecessor',g=>g[0].modes[0].from=['play'],'0/modes/0/from/0 E_CONFLICT'],
  ['inaccessible cycle',g=>{g[0].modes[0].from=['next'];g[0].modes[1].from=['play']},'0/modes/0/from E_DEPENDENCY'],
  ['trapped mode',g=>delete g[1].modes[0].repeat,'1/modes/0/key E_DEPENDENCY']
])('rejects unsafe group composition: %s',(_,change,at)=>{
  const data=bank()
  change(data.objects[0].pressGroups!)
  check(data,'/objects/0/pressGroups/'+at)
})

it('permits an indirect path to idle and requires each concrete key to be a local press',()=>{
  const data=level([press('a'),press('b')],[{id:'g',modes:[{key:'a',from:[null]},{key:'b',from:['a'],repeat:'release'}]}])
  valid(data)
  data.objects[0].controls![1]={...dial,id:'b'}
  check(data,'/pressGroups/0/modes/1/key E_DEPENDENCY')
})

function latch():Control{
  return {id:'slider',part:'handle',type:'slide',strict:true,gesture:'axisDrag',min:-.06,max:-.001,initial:-.001,
    latch:{catchAt:.7,tripAt:.9,returnSteps:8,cancelControl:'stop',completeSignal:'done'}}
}
function actuator(){
  const data=level([latch(),press('stop')])
  data.signals=[
    {id:'locked',kind:'input',...port('slider'),property:'latched'},
    {id:'busy',kind:'input',...port('slider'),property:'returning'},
    {id:'done',kind:'stable',sources:['locked'],seconds:.5},
    {id:'cycles',kind:'counter',unit:'count',initial:0,min:0,max:20}
  ]
  data.links=[{type:'link',op:'increment',on:{...port('slider'),event:'returned'},write:'cycles'}]
  return data
}
it('accepts both rest endpoints, delayed completion, physical cancellation and a separate arrival event',()=>{
  const data=actuator()
  valid(data)
  const c=data.objects[0].controls![0]
  c.initial=c.min
  c.latch!.tripAt=1
  c.latch!.returnSteps=1
  valid(data)
  c.latch!.returnSteps=600
  delete c.latch!.cancelControl
  delete c.latch!.completeSignal
  valid(data)
})

it.each<[string,(c:Control)=>void,string]>([
  ['unmarked axis',c=>delete c.strict,'latch E_CONFLICT'],
  ['wrong gesture',c=>c.gesture='horizontalDrag','gesture E_CONFLICT'],
  ['non-slide control',c=>c.type='rotate','latch E_CONFLICT'],
  ['midrange rest',c=>c.initial=-.02,'initial E_RANGE'],
  ['grid',c=>c.steps=4,'steps E_CONFLICT'],
  ['duplicate position',c=>c.latch!.tripAt=.7,'latch/tripAt E_RANGE'],
  ['rest as catch',c=>c.latch!.catchAt=0,'latch/catchAt E_EXCLUSIVEMINIMUM'],
  ['past end',c=>c.latch!.tripAt=1.1,'latch/tripAt E_MAXIMUM'],
  ['instant return',c=>c.latch!.returnSteps=0,'latch/returnSteps E_MINIMUM'],
  ['wrong release type',c=>c.latch!.cancelControl='slider','latch/cancelControl E_DEPENDENCY'],
  ['foreign release',c=>c.latch!.cancelControl='other.stop','latch/cancelControl E_REF'],
  ['unknown completion',c=>c.latch!.completeSignal='gone','latch/completeSignal E_REF'],
  ['numeric completion',c=>c.latch!.completeSignal='cycles','latch/completeSignal E_TYPE'],
  ['synchronous self feedback',c=>c.latch!.completeSignal='locked','latch/completeSignal E_CYCLE']
])('rejects invalid latch configuration: %s',(_,change,field)=>{
  const data=actuator()
  change(data.objects[0].controls![0])
  check(data,'/objects/0/controls/0/'+field)
})

it('checks completion writers and dependencies across stable and instantaneous edges',()=>{
  const data=actuator()
  const path='/latch/completeSignal'
  data.signals!.push({id:'loop',kind:'or',sources:['done','locked']})
  data.objects[0].controls![0].latch!.completeSignal='loop'
  check(data,path+' E_CYCLE')
  data.signals![4]={id:'loop',kind:'flag',initial:false}
  data.links!.push({type:'link',op:'set',on:{...port('slider'),event:'latched'},write:'loop'})
  check(data,path+' E_CYCLE')
  data.links![1]={type:'link',op:'set',on:{...port('stop'),event:'activate'},write:'loop'}
  valid(data)
  data.objects.push({...structuredClone(data.objects[0]),id:'other'})
  data.links![1]={type:'link',op:'set',on:{...port('stop'),object:'other',event:'activate'},write:'loop'}
  check(data,path+' E_CONFLICT')
})

it('rejects reciprocal completion and a stop key assigned to two mechanisms',()=>{
  const data=actuator()
  const second=latch()
  second.id='second'
  second.part='otherHandle'
  second.latch!.completeSignal='locked'
  data.objects[0].controls!.push(second)
  check(data,'/controls/2/latch/cancelControl E_CONFLICT')
  delete second.latch!.cancelControl
  data.signals![2]={id:'done',kind:'input',...port('second'),property:'returning'}
  check(data,'/latch/completeSignal E_CYCLE')
  data.signals![2]={id:'done',kind:'constant',initial:false}
  valid(data)
})
