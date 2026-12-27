import {expect,it} from 'vitest'
import {verifyControlTrace} from './observe-r10'
import {assess,requireInteraction} from './replay-core'
import type {Control,Level} from '../engine/types'

function fixture(type:Control['type']){
  const tap=type==='press'||type==='toggle'
  const spec:Control={type,id:'key',part:'top',min:0,max:1,initial:0,...(type==='press'?{pressed:1}:{})}
  const level:Pick<Level,'objects'>={objects:[{id:'panel',position:[0,0,0],prefab:'box@1',physics:{type:'fixed'},controls:[spec]}]}
  const common={gesture:'part',pointerId:5,gestureId:7,controlId:'key',capturedId:'panel',capturedPart:'top',
    capturedPartId:'upper',deltaRatio:0,degraded:false,fallback:false}
  const input:any[]=[
    {...common,seq:1,tick:0,type:'pointerdown',hitId:'panel',hitPart:'top',hitPartId:'upper',termination:null},
    {...common,seq:2,tick:1,type:'pointerup',inside:tap,termination:'pointerup'}
  ]
  const kinds=[...(tap?['activate']:[]),...(type==='press'?[]:['changed']),'released']
  const frames:any[]=[0,1,2].map(tick=>{
    const e=input[tick-1]
    const partInputs=e?[{id:'panel',part:'top',partId:'upper',seq:e.seq,type:e.type,gestureId:7,pointerId:5,termination:e.termination}]:[]
    const q=tick===0?0:type==='press'?1:tick===1?0:1
    const state={q,committed:type!=='press'&&tick===2?1:0,enabled:true,active:tick===1,
      ratio:q,value:q,index:q,on:type==='toggle'&&tick===2,activations:tick===2&&tap?1:0}
    return {tick,events:tick===2?1:0,inputs:[],partInputs,controls:{panel:{key:state}},
      controlEvents:tick===2?kinds.map(kind=>({kind,object:'panel',control:'key'})):[]}
  })
  return {frames,level,input,spec}
}

it.each(['press','toggle','rotate','slide','hinge'] as const)('credits only an accepted %s release before settlement',type=>{
  const {frames,level,input}=fixture(type)
  verifyControlTrace(frames,input,level)
  expect(()=>requireInteraction(frames,input,2,level)).not.toThrow()
  expect(()=>requireInteraction(frames,input,1,level)).toThrow('E_INTERACTION')
  expect(()=>requireInteraction(frames,input,null,level)).toThrow('E_INTERACTION')
  const report=assess(frames,{settlements:1,tolerance:0,raw:{'controls/panel/key/active':false,'controls/panel/key/value':1}})
  expect(report.failures).toEqual([])
})

it('disallows bare geometry hits, link targets, cancelled or mismatched receipts and no-op releases',()=>{
  for(const edit of [
    (p:ReturnType<typeof fixture>)=>{delete p.level.objects[0].controls},
    (p:ReturnType<typeof fixture>)=>{p.spec.driver='link'},
    (p:ReturnType<typeof fixture>)=>{p.input[1].type='pointercancel'},
    (p:ReturnType<typeof fixture>)=>{p.input[1].capturedPart='bottom'},
    (p:ReturnType<typeof fixture>)=>{p.input[0].hitPartId='lower'},
    (p:ReturnType<typeof fixture>)=>{p.frames[1].partInputs=[]},
    (p:ReturnType<typeof fixture>)=>{p.frames[2].partInputs[0].gestureId++},
    (p:ReturnType<typeof fixture>)=>{p.frames[2].controlEvents.shift()},
    (p:ReturnType<typeof fixture>)=>{p.frames[2].controlEvents[0].control='other'}
  ]){
    const data=fixture('rotate')
    edit(data)
    expect(()=>requireInteraction(data.frames,data.input,2,data.level)).toThrow('E_INTERACTION')
  }
})

it('checks the release sequence, state bounds, activation count and owner on both replay paths',()=>{
  for(const edit of [
    (frames:any[])=>{frames[2].controlEvents.reverse()},
    (frames:any[])=>{frames[2].controls.panel.key.q=1.5},
    (frames:any[])=>{frames[2].controls.panel.key.activations++},
    (frames:any[])=>{frames[2].controlEvents[0].object='other'},
    (frames:any[])=>{frames[0].controls.panel.key.q=1}
  ]){
    const {frames,level,input}=fixture('toggle')
    edit(frames)
    expect(()=>verifyControlTrace(frames,input,level)).toThrow('E_TRACE')
  }
  const {frames,level,input}=fixture('press')
  input[1].inside=false
  expect(()=>requireInteraction(frames,input,2,level)).toThrow('E_INTERACTION')
  expect(()=>verifyControlTrace(frames,input,level)).toThrow('E_TRACE')
})
