import {it,expect} from 'vitest'
import {readFileSync} from 'node:fs'
import {capabilityReferences,findCapabilities,inspectCombination,searchAssets,searchCapabilities} from './author'
import {assessDesign} from './author-guide'
import {barrierFixture,compoundFixture,insertionFixture,rowFixture} from '../engine/placement.fixture'

const query=(term:string)=>searchCapabilities('*',term).results
const hit=(term:string,ref:string)=>query(term).find(c=>c.ref===ref)!

it.each([
  ['书本','book@1'],['点击','click@1'],['拖拽','drag@1'],['支撑','stack@1'],['搬运','drag@1'],
  ['积木','box@1'],['堆叠','stack@1'],['对齐','row@1'],['升空飞船',''],['归类','countInZone@1']
])('explains the evidence for %s', (term,ref)=>{
  if(!ref){expect(query(term)).toEqual([]);return}
  expect(hit(term,ref).via.length).toBeGreaterThan(0)
  expect(hit(term,ref)).toMatchObject({installation:'已装配',status:'需验证'})
})

it('covers each installed entry including aliases and exact majors without granting new ones',()=>{
  const assembled=findCapabilities()
  expect(new Set(assembled.map(c=>c.category)).size).toBe(9)
  for(const row of assembled){
    const ref=row.id+'@'+row.version
    const result=searchCapabilities(row.category,ref)
    expect(result.results).toHaveLength(1)
    expect(result.results[0]).toMatchObject({...row,via:['id@version']})
  }
  expect(()=>findCapabilities('behavior','drag@2')).toThrow('behavior drag@1')
  expect(()=>findCapabilities('*','drag@1.0')).toThrow('E_CAPABILITY')
  expect(()=>findCapabilities('rule','click@1')).toThrow('E_CAPABILITY')
  expect(searchCapabilities('object','搬运')).toMatchObject({status:'缺失',results:[],next:expect.stringContaining('类别')})
})

it('looks up parameters and the constraints behind composition terms',()=>{
  for(const term of ['开关','关灯','toggle']){
    const row=hit(term,'click@1')
    expect(row.states).toContain('on')
    expect(row.constraints).toMatch(/action=toggle.*on.*画面/)
  }
  expect(hit('toggle','click@1').via).toContain('parameters.action.range')
  expect(hit('lastSpeed','wander@1')).toMatchObject({
    via:['parameters.lastSpeed'],parameters:{lastSpeed:{type:'number',unit:'m/s',range:expect.stringContaining('[0.001,100]')}},
    constraints:expect.stringContaining('eliminate')
  })
  expect(hit('搬运','drag@1').constraints).toContain('gesture=pushLift')
  expect(hit('积木','box@1').constraints).toContain('stack@1')
  expect(hit('对齐','row@1').constraints).toContain('世界 X')
  expect(hit('垃圾分类','countInZone@1').constraints).toMatch(/相交.*标签.*归属/)
  expect(hit('垃圾分类','allReleased@1').constraints).toContain('松手')
})

it('reports uninstalled, descriptor-only and conflicting combinations',()=>{
  expect(inspectCombination(['snap@1']).closure).toEqual(['snap@1','drag@1','pointer@1'])
  expect(inspectCombination(['snap@1','click@1']).issues.join()).toContain('E_CONFLICT')
  expect(inspectCombination(['custom@1'],['custom@1']).issues.join()).toContain('仅登记')
  expect(inspectCombination(['click@3']).issues.join()).toContain('click@1')
  expect(inspectCombination(['missing@1']).status).toBe('受限')
})

it('keeps assets separate and excludes missing license and proof',()=>{
  const rows=JSON.parse(readFileSync('../art-review/catalog/assets.json','utf8')).assets
  const first=rows[0]
  const report=searchAssets([first,{...first,license:''},{...first,proof:''}],first.id)
  expect(report.restricted).toBe(2)
  expect(report.results).toHaveLength(1)
  expect(report.results[0]).toMatchObject({source:first.source,license:first.license,center:first.center,size:first.size})
  expect(query(first.id.split('@')[0])).toHaveLength(0)
})

const plans=[
  {fixture:rowFixture,requirement:'将方块排成一行',refs:['drag','row'],
    positive:'交换顺序仍能对齐',negative:'两端深度差过大',measure:'X 顺序、整段 Z 跨度、净距及姿态',feedback:'移开后只计连续的一段'},
  {fixture:insertionFixture,requirement:'从上方放入两根圆杆',refs:['drag','snap','at','angle'],
    positive:'两种顺序均能放入',negative:'从侧面平推',measure:'释放高度、锚点位置和三轴角度',feedback:'抬高后再从上方放下'},
  {fixture:compoundFixture,requirement:'将偏心件直立放到目标点',refs:['drag','snap','at','angle'],
    positive:'绕竖轴转动后仍直立',negative:'到位但倾斜',measure:'中心和局部向上轴的倾角',feedback:'调整朝向后重放'},
  {fixture:barrierFixture,requirement:'越过挡墙后放下圆柱',refs:['drag','at'],
    positive:'举过墙顶后落在目标点',negative:'低位横移被挡',measure:'底面高度和落点',feedback:'先抬高再越过挡墙'}
]
function designFor({fixture,...goal}:typeof plans[number]){
  const level=fixture()
  const design={
    task:goal.requirement+'，释放后保持稳定',key:level.id+'@'+level.revision,catalog:'当前装配表',
    budget:'within',permission:'verified',challenge:goal.negative,controls:'鼠标或单指短移推动，长按拿起',
    recovery:goal.feedback,observation:'玩家能否根据反馈修正动作',questions:[],
    goals:[{...goal,id:'place'},{id:'release',requirement:'释放后保持稳定',
      refs:['hold','all','targetsValid','allReleased','still'],positive:'释放后稳定',
      negative:'仍被拿着',measure:'速度和保持时长',feedback:'中断后重新计时'}
    ].map(item=>({...item,refs:item.refs.map(ref=>ref+'@1'),scope:'data',basis:'核验实验对象的配置'}))
  }
  return {level,design}
}
it.each(plans)('traces the task and capability references for $requirement',plan=>{
  const {level,design}=designFor(plan)
  expect(level.scene.task).toBe(design.task)
  const actual=capabilityReferences(level).map(r=>r.ref)
  for(const goal of design.goals){
    expect(level.scene.task).toContain(goal.requirement)
    expect(actual).toEqual(expect.arrayContaining(goal.refs))
  }
  expect(assessDesign(design)).toMatchObject({proposal:'A',issues:[]})
})
it('distinguishes extension review, core work and unresolved issues without approving production',()=>{
  const {design}=designFor(plans[0])
  const goal=design.goals[0]
  const plan=(scope:string)=>({...design,goals:[{...goal,scope}]})
  expect(assessDesign(plan('extension')).proposal).toBe('B')
  expect(assessDesign(plan('core')).proposal).toBe('C')
  for(const patch of [{questions:['目标冲突']},{permission:'missing'},{budget:'over'},{goals:[{...goal,refs:['missing@1']}]}]){
    expect(assessDesign({...design,...patch}).proposal).toBe('待核定')
  }
  expect(()=>assessDesign({...design,goals:[{...goal,negative:''}]})).toThrow('/negative')
  expect(()=>assessDesign({...design,goals:[goal,goal]})).toThrow('/id')
})
