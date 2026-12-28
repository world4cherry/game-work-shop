import {expect,it} from 'vitest'
import {authorReferences,inspectCombination,searchCapabilities} from './author'
import {assessDesign} from './author-guide'
import {installedSignalCapabilities} from './assembly'
import sample from './examples/level.json'
import type {Level} from '../engine/types'

it.each([
  ['link','link','联动','drive'],['rule','state','信号判定','state'],
  ['feedback','indicator','指示灯','lamp'],['feedback','signalAudio','噪声','gain']
])('discovers %s/%s with exact version, English and Chinese search',(category,id,cn,en)=>{
  const ref=id+'@1'
  for(const term of [cn,en,ref]){
    const hit=searchCapabilities(category,term).results.find(r=>r.ref===ref)
    expect(hit).toMatchObject({category,installation:'已装配',constraints:expect.stringContaining('signals')})
  }
  expect(()=>searchCapabilities(category,id+'@2')).toThrow('E_CAPABILITY')
})

it('separates field values, role constraints and core capability gaps',()=>{
  expect(installedSignalCapabilities).toEqual(['link@1','state@1','indicator@1','signalAudio@1'])
  expect(inspectCombination(['stable@1']).issues.join()).toContain('signals')
  expect(inspectCombination(['press@1','toggle@1']).constraints.join()).toContain('翻转 flag')
  expect(searchCapabilities('*','拆卸').reason).toContain('插槽')
  expect(inspectCombination(['detach@1']).issues.join()).toContain('分离')
  const request=(requirement:string)=>assessDesign({
    task:'装置操作',key:'box@1',catalog:'本版',budget:'within',permission:'verified',
    challenge:'旋转',controls:'按键',recovery:'重置',observation:'检查姿态',questions:[],
    goals:[{id:'a',requirement,scope:'data',basis:'转动控制',positive:'转到目标',
      negative:'未转到',measure:'角度',feedback:'亮灯',refs:['rotate@1']}]
  })
  for(const term of ['真正拆卸电池','螺丝拧下再取走','移除电池再装回','detach panel']){
    const assessed=request(term)
    expect(assessed).toMatchObject({proposal:'C',gaps:[{path:'/goals/0',reason:expect.stringContaining('刚体')}]})
  }
  expect(request('旋转到位，无需拆卸')).toMatchObject({proposal:'A',issues:[]})
})

it('traces resolved units and identities across the event, state test and multiple outputs',()=>{
  const level=structuredClone(sample) as Level
  level.scene.art='art@1'
  level.objects[0].controls=[{type:'press',id:'go.1',part:'button',min:0,max:.01,initial:0,pressed:.01}]
  level.signals=[{id:'ready',kind:'between',sources:['count.1'],range:[1,3]},
    {id:'count.1',kind:'counter',unit:'count',initial:0,min:0,max:3}]
  level.links=[{type:'link',on:{object:'parcel',control:'go.1',event:'activate'},write:'count.1',op:'increment'}]
  level.outputs=[{type:'indicator',source:'ready',mode:'lamp',object:'parcel',control:'go.1'},
    {type:'signalAudio',source:'count.1',mode:'gain',label:'增益',range:[0,3]}]
  level.winCondition={type:'state',source:'ready',op:'==',value:true}
  const rows=authorReferences(level)
  const paths=['/links/0/type','/winCondition/type','/outputs/0/type','/outputs/1/type']
  for(const [i,ref] of installedSignalCapabilities.entries())
    expect(rows.find(row=>row.ref===ref)?.paths).toEqual([paths[i]])
  const plans=rows.filter(r=>'signalPlan' in r)
  expect(plans).toHaveLength(1)
  expect(plans[0]).toMatchObject({signalPlan:{
    signals:[{path:'/signals/1',id:'count.1',resolvedUnit:'count'},{path:'/signals/0',id:'ready',resolvedUnit:null}],
    controls:[{object:'parcel',control:'go.1',part:'button'}],
    links:[{path:'/links/0',write:'count.1'}],outputs:[{path:'/outputs/0'},{path:'/outputs/1'}]}})
})
