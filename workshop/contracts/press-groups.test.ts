import {expect,it} from 'vitest'
import type {Control,Level,Link,PressGroup,Spec} from '../engine/types'
import {compileSignals} from './signals'
import {validate} from './validate'

const port=(control:string,object='left')=>({object,control})
const enable=(control:string,source:string,object='left'):Link=>({type:'link',op:'enable',source,target:port(control,object)})
function panel(id:string,bank:PressGroup):Spec{
  const controls=['feed','pair','back','stop','guard'].map((key):Control=>({
    type:'press',id:key,part:'face.'+key,min:0,max:.01,initial:.01,pressed:0,returnSteps:6
  }))
  return {id,prefab:'box@1',physics:{type:'fixed'},position:[id==='left'?-1:1,0,0],controls,pressGroups:[bank]}
}

// Identical key and group names, but feed is a mode on the left and a release on the right.
function panels():Level{
  return {
    schemaVersion:1,id:'panels',revision:1,seed:23,
    scene:{template:'studio@1',gravity:[0,0,0],art:'art@1'},
    objects:[
      panel('left',{id:'bank',release:'stop',modes:[
        {key:'feed',from:[null],repeat:'ignore'},{key:'pair',from:['feed'],also:['feed']},{key:'back',from:['pair']}
      ]}),
      panel('right',{id:'bank',release:'feed',modes:[{key:'stop'}]})
    ],
    zones:[],winCondition:{type:'at',target:'left',position:[0,1,0],tolerance:0},onWin:[{type:'showSuccess'}]
  }
}
const rejects=(data:Level,reason:string)=>expect(()=>validate('Level',data)).toThrow('Level '+reason)

it('distinguishes a route back to idle from a trapped branch in a partly releasable group',()=>{
  const data=panels()
  const bank=data.objects[0].pressGroups![0]
  delete bank.release
  bank.modes[2].repeat='release'
  validate('Level',data)
  bank.modes[2].from=['feed']
  rejects(data,'/objects/0/pressGroups/0/modes/1/key E_DEPENDENCY')
})

it.each<[string,(g:PressGroup)=>void,string]>([
  ['no start despite a release key',g=>g.modes[0].from=['back'],'0/from E_DEPENDENCY'],
  ['empty allowlist',g=>g.modes[0].from=[],'0/from E_MINITEMS'],
  ['undeclared blacklist',g=>Object.assign(g.modes[0],{except:['back']}),'0/except E_ADDITIONALPROPERTIES'],
  ['unknown repeat strategy',g=>Object.assign(g.modes[0],{repeat:'activate'}),'0/repeat E_ENUM'],
  ['part name instead of control id',g=>g.modes[0].key='face.feed','0/key E_REF'],
  ['release as predecessor',g=>g.modes[0].from=['stop'],'0/from/0 E_REF'],
  ['release held by a mode',g=>g.modes[1].also=['stop'],'1/also/0 E_REF'],
  ['duplicate co-held key',g=>g.modes[1].also=['feed','feed'],'1/also E_UNIQUEITEMS'],
  ['indirect co-hold cycle',g=>{g.modes[0].also=['back'];g.modes[2].also=['pair']},'1/also/0 E_CYCLE']
])('rejects unsafe key roles and mode guards: %s',(_,change,reason)=>{
  const data=panels()
  change(data.objects[0].pressGroups![0])
  rejects(data,'/objects/0/pressGroups/0/modes/'+reason)
})

it('prevents assigning the same momentary release key to a second group',()=>{
  const data=panels()
  data.objects[0].pressGroups!.push({id:'aux',release:'stop',modes:[{key:'guard'}]})
  rejects(data,'/objects/0/pressGroups/1/release E_CONFLICT')
})

it('keeps committed latch signals out of preview dependencies and isolates gates on like-named keys',()=>{
  const data=panels()
  const [left,right]=data.objects.map(o=>o.controls!)
  data.signals=[
    {id:'held',kind:'input',...port('feed'),property:'latched'},
    {id:'busy',kind:'input',...port('guard'),property:'active'},
    {id:'free',kind:'not',sources:['busy']},
    {id:'parked',kind:'input',...port('stop','right'),property:'latched'}
  ]
  data.links=[enable('pair','held'),enable('feed','free'),enable('stop','free'),enable('feed','parked','right')]
  data.outputs=[
    {type:'indicator',mode:'lamp',...port('feed'),source:'held'},
    {type:'indicator',mode:'lamp',...port('feed','right'),source:'parked'}
  ]
  for(const objects of [data.objects,[...data.objects].reverse()]){
    const level={...data,objects}
    const before=structuredClone(level)
    validate('Level',level)
    const {enables,info}=compileSignals(level)
    expect(level).toEqual(before)
    expect(info.get('held')!.unit).toBeNull()
    expect(info.get('held')!.preview.size).toBe(0)
    expect(info.get('free')!.preview.size).toBe(1)
    expect(info.get('free')!.preview.has(left[4])).toBe(true)
    expect(enables.size).toBe(4)
    expect(enables.get(left[0])).toBe('free')
    expect(enables.get(left[1])).toBe('held')
    expect(enables.get(left[3])).toBe('free')
    expect(enables.get(right[0])).toBe('parked')
  }
  data.outputs.push({type:'indicator',mode:'lamp',...port('feed'),source:'busy'})
  rejects(data,'/outputs/2/control E_CONFLICT')
})

it.each([['left','stop'],['right','feed'],['right','pair']])('limits %s.%s to ordinary press events', (object,key)=>{
  const data=panels()
  const subject=port(key,object)
  data.signals=[{id:'seen',kind:'flag',initial:false}]
  for(const event of ['activate','released'] as const){
    data.links=[{type:'link',op:'set',on:{...subject,event},write:'seen'}]
    validate('Level',data)
  }
  for(const event of ['latched','unlatched'] as const){
    data.links=[{type:'link',op:'set',on:{...subject,event},write:'seen'}]
    rejects(data,'/links/0/on/event E_DEPENDENCY')
  }
  delete data.links
  data.signals=[{id:'held',kind:'input',...subject,property:'latched'}]
  rejects(data,'/signals/0/property E_REF')
})

it('allows separate subscriptions to a group transition and a physical press but only one writer per state',()=>{
  const data=panels()
  data.signals=[{id:'seen',kind:'flag',initial:false},{id:'done',kind:'flag',initial:false}]
  data.links=[
    {type:'link',op:'set',on:{...port('feed'),event:'latched'},write:'seen'},
    {type:'link',op:'set',on:{...port('pair'),event:'activate'},write:'done'}
  ]
  validate('Level',data)
  data.links.push({type:'link',op:'clear',on:{...port('feed'),event:'unlatched'},write:'seen'})
  rejects(data,'/links/2/write E_CONFLICT')
  for(const event of ['changed','returned'] as const){
    data.links=[{type:'link',op:'set',on:{...port('feed'),event},write:'done'}]
    rejects(data,'/links/0/on/event E_DEPENDENCY')
  }
  data.signals.push({id:'motion',kind:'input',...port('feed'),property:'returning'})
  delete data.links
  rejects(data,'/signals/2/property E_REF')
})

it.each<[string,Link[],string]>([
  ['preview of self',[enable('pair','pressing')],'0/source E_CYCLE'],
  ['mutual preview',[enable('pair','feeding'),enable('feed','pressing')],'0/source E_CYCLE'],
  ['numeric activation count',[enable('stop','count')],'0/source E_UNIT'],
  ['two enabling sources',[enable('feed','pressing'),enable('feed','held')],'1/target E_CONFLICT'],
  ['external drive',[{type:'link',op:'drive',source:'count',target:port('pair')}],'0/target E_CONFLICT']
])('rejects conflicting writes to group controls: %s',(_,links,reason)=>{
  const data=panels()
  data.signals=[
    {id:'feeding',kind:'input',...port('feed'),property:'active'},
    {id:'pressing',kind:'input',...port('pair'),property:'active'},
    {id:'held',kind:'input',...port('feed'),property:'latched'},
    {id:'count',kind:'input',...port('pair'),property:'activations',unit:'count'}
  ]
  data.links=links
  rejects(data,'/links/'+reason)
})
