import {expect,it} from 'vitest'
import {assess,rawValidator,requireInteraction,type Step} from './replay-core'
import {pendingGroupDraw} from './replay-parts'
import type {Level,Spec} from '../engine/types'
import sample from '../contracts/examples/level.json'

function fixture(){
  const level=structuredClone(sample) as Level
  const body=(id:string):Spec=>({id,prefab:'box@1',position:[0,0,0],physics:{type:'fixed'},
    controls:['play.1','take','stop','moment'].map(key=>({
      id:key,part:key+'Key',type:'press',min:-1,max:0,initial:0,pressed:-1
    }))})
  const deck=body('deck.a')
  deck.pressGroups=[{id:'motor',release:'stop',modes:[{key:'play.1'},{key:'take',also:['play.1']}]}]
  level.objects=[body('deck.b'),deck]
  const base={tick:0,pointerId:3,gestureId:8,pressGroup:'motor',pressSequence:11,
    controlId:'take',capturedId:'deck.a',capturedPart:'takeKey',capturedPartId:'button2',
    gesture:'part',activated:false,moved:false,tap:false,pressQ:0,latched:false,wasLatched:false}
  const input:any[]=[
    {...base,type:'pointerdown',seq:1,termination:null,hitId:'deck.a',hitPart:'takeKey',hitPartId:'button2'},
    {...base,type:'pointerup',seq:2,termination:'pointerup',inside:true,activated:true,tap:true,latched:true}
  ]
  const main={object:'deck.a',control:'take',sequence:11}
  const link={...main,kind:'latched',source:'take',group:'motor'}
  const controlEvents:any[]=[{...main,kind:'activate'},{...link,control:'play.1'},link,{...main,kind:'released'}]
  const consumed=input.map(e=>({...e,id:e.capturedId,part:e.capturedPart,partId:e.capturedPartId}))
  const frames=[{tick:0,events:0},{tick:1,events:1,partInputs:consumed,controlEvents}]
  return {level,input,frames,controlEvents}
}

it('accepts only a Boolean latched field on a declared mode of that exact body',()=>{
  const {level}=fixture()
  const check=rawValidator(level)
  const key='controls/deck.a/play.1/latched'
  const raw={[key]:true,'controls/deck.a/take/latched':false,'controls/deck.a/stop/activations':1}
  check(raw,'/raw')
  for(const bad of ['deck.a/stop','deck.a/moment','deck.b/play.1','deck.a/play.1Key','deck.a/motor']){
    expect(()=>check({['controls/'+bad+'/latched']:false},'/raw')).toThrow('E_REF')
  }
  expect(()=>check({'controls/deck.a/play.1/returning':false},'/raw')).toThrow('E_REF')
  expect(()=>check({[key]:1},'/raw')).toThrow('E_TYPE /raw/controls~1deck.a~1play.1~1latched')
  const frame=(latched:unknown)=>({tick:0,events:0,controls:{'deck.a':{'play.1':{latched}}}})
  const expected={raw:{[key]:true},settlements:0,tolerance:0}
  expect(assess([frame(true)],expected).failures).toEqual([])
  for(const v of [false,undefined,1])expect(assess([frame(v)],expected).failures).toHaveLength(1)
})

it('credits only the actual key, transaction and release by the settlement step',()=>{
  const {level,input,frames}=fixture()
  requireInteraction(frames,input,1,level)
  expect(()=>requireInteraction(frames,input,0,level)).toThrow('E_INTERACTION')
  const edits:((f:ReturnType<typeof fixture>)=>void)[]=[
    f=>{f.input[1].activated=false},f=>{f.input[1].tap=false},f=>{f.input[1].moved=true},
    f=>{f.input[1].pressSequence++},f=>{f.input[0].pressQ=-1},f=>{f.input[1].latched=false},
    f=>{f.input[1].wasLatched=true},f=>{f.input.forEach(e=>{e.pressGroup='unexpected'})},
    f=>{f.input.forEach(e=>{delete e.pressGroup})},f=>{f.controlEvents.pop()},
    f=>{f.controlEvents[0].sequence--},f=>{f.controlEvents[0].control='play.1'},
    f=>{f.controlEvents[1].group='other'},f=>{f.controlEvents[1].source='play.1'},
    f=>{f.controlEvents[2].control='moment'},f=>{f.controlEvents[2].object='deck.b'},
    f=>{f.controlEvents.unshift({...f.controlEvents[0]})},
    f=>{f.frames[1].partInputs!.pop()}
  ]
  for(const edit of edits){
    const f=fixture()
    edit(f)
    expect(()=>requireInteraction(f.frames,f.input,1,f.level),String(edit)).toThrow('E_INTERACTION')
  }
})

it('does not borrow an earlier activation on a repeated key in the same fixed step',()=>{
  const {level,input,frames,controlEvents}=fixture()
  const repeat=input.map(e=>({...e,seq:e.seq+2,gestureId:9,pressSequence:12,pressQ:-1,
    activated:false,latched:true,wasLatched:true}))
  for(const e of repeat)frames[1].partInputs!.push({...e,id:e.capturedId,part:e.capturedPart,partId:e.capturedPartId})
  controlEvents.push({kind:'released',object:'deck.a',control:'take',sequence:12})
  requireInteraction(frames,input,1,level)
  for(const activated of [false,true]){
    repeat[1].activated=activated
    expect(()=>requireInteraction(frames,repeat,1,level)).toThrow('E_INTERACTION')
  }
})

it.each([undefined,'center','face','rim'])('permits a group paint wait only for the stale requested point %s',anchor=>{
  const s:Step={type:'click',target:'device',part:'key',durationMs:0,timeoutMs:500,...(anchor?{anchor}:{})}
  const face=anchor==='face',named=face||anchor==='rim'
  const profile=face?'radio-button1@1':'radio-volume@1'
  const position=[80,77],point=[93,83],name=anchor??'center'
  const prior={partId:face?'button1':'knob2',nodePath:'/nodes/1',controlId:'key',
    visible:!named,center:position,reason:named?'occluded':null,
    ...(named?{partProfile:profile,anchors:{[name]:point},surfaces:{[name]:{point,visible:true,reason:null}}}:
      {anchors:{center:position}})}
  const current={...prior,visible:false,anchors:{},reason:named?'occluded':'stale',
    ...(named?{surfaces:{[name]:{point,visible:false,reason:'stale'}}}:{})}
  const projection={width:400,height:300}
  const draw={seq:3,tick:5,time:6,projection,received:1,parts:{device:{key:prior}}}
  const data={startedMs:7,selectedMs:8,draw,tick:5,rendered:3,current,previous:prior,projection,received:2,
    lastDown:1,capture:null,groupUp:{tick:5,seq:2}}
  expect(pendingGroupDraw(s,data)).toBe(true)
  const blocked={...current,reason:'occluded',surfaces:{[name]:{point,visible:false,reason:'occluded'}}}
  for(const patch of [{capture:{}},{groupUp:undefined},{received:3},{tick:6},{rendered:4},{current:blocked},
    {draw:{...draw,received:2}},{projection:{...projection,width:401}},{current:{...current,nodePath:'/nodes/2'}},
    {current:{...current,partId:'another'}},{current:{...current,partProfile:'unknown@2'}},
    {draw:{...draw,parts:{device:{key:{...prior,visible:false,anchors:{}}}}}}]){
    expect(pendingGroupDraw(s,{...data,...patch} as typeof data)).toBe(false)
  }
  expect(pendingGroupDraw({...s,type:'up'},data)).toBe(false)
})
