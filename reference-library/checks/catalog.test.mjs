import test from 'node:test'
import assert from 'node:assert/strict'
import {checkInventory,index,lesson,readJSON,roster,selectSeries} from '../catalog.mjs'
import {makeVariant} from '../variant.mjs'

const copy=()=>structuredClone(index)

// Exercise changes on a small, synthetic series independent of the live lineup.
function seriesFixture(){
  const examples=['X1','X2','X3','Y3'].map((code,i)=>{
    const id=code.toLowerCase()+'-sample'
    return {code,id,revision:i+1,seed:61+i,guide:id+'/README.md',
      level:id+'/example/level.json',layout:id+'/example/layout.json',
      verification:{solution:id+'/verification/solution.json',cases:id+'/verification/acceptance.json'}}
  })
  const apps=examples.map(({code,guide})=>({code,title:code,guide,scope:'test',source:'scene.ts'}))
  return {examples,supplements:[],applications:{bySeries:{X:{},Y:{}},examples:apps}}
}
function unlist(catalog,code){
  catalog.examples=catalog.examples.filter(e=>e.code!==code)
  const apps=catalog.applications
  apps.examples=apps.examples.filter(e=>e.code!==code)
}

test('中间撤关、换序、增补不改变其他关的身份或直达地址',()=>{
  const c=seriesFixture()
  const [a,b,z]=selectSeries('X',undefined,c)
  const app=c.applications.examples.find(e=>e.code===b.code)
  unlist(c,b.code)
  const codes=()=>selectSeries('X',undefined,c).map(e=>e.code)
  assert.deepEqual(codes(),[a.code,z.code])
  assert.throws(()=>selectSeries('X','x2',c),/无可装配案例/)
  assert.deepEqual(selectSeries('X','x3',c),[z])
  c.applications.examples.reverse()
  c.examples.push(b)
  c.applications.examples.push(app)
  assert.deepEqual(codes(),[z.code,a.code,b.code])
  assert.deepEqual(selectSeries('X','x2',c),[b])
})

test('单关系列保留原编号，系列下线不得残留入口',()=>{
  const c=seriesFixture()
  assert.deepEqual(selectSeries('Y',undefined,c).map(e=>e.code),['Y3'])
  unlist(c,'Y3')
  assert.throws(()=>roster(c),/系列没有可装配案例/)
  delete c.applications.bySeries.Y
  assert.throws(()=>selectSeries('Y',undefined,c),/无可装配案例/)
})

test('目录漏登、重复编号、跨目录和缺少文件都应报错',()=>{
  const c=copy()
  const e=c.examples.shift()
  assert.throws(()=>checkInventory(c),/案例目录与登记不符/)
  c.examples.push(e,e)
  assert.throws(()=>roster(c),/重复案例/)
  c.examples.pop()
  e.level=c.examples[0].level
  assert.throws(()=>roster(c),/原生文件位置/)
  assert.throws(()=>lesson({...e,level:'../missing-level-for-test.json'}),{code:'ENOENT'})
})

test('缺少、重复或悬空的应用登记均不可装配',()=>{
  const c=seriesFixture(),apps=c.applications.examples
  const entry=apps.pop()
  assert.throws(()=>roster(c),/试玩登记不匹配/)
  apps.push(entry,entry)
  assert.throws(()=>roster(c),/试玩登记无效/)
  apps.pop()
  entry.source=''
  assert.throws(()=>roster(c),/入口或说明缺失/)
  c.examples=c.examples.filter(e=>e.code!==entry.code)
  assert.throws(()=>roster(c),/试玩登记无效/)
})

test('规则与导航按登记取值，不退回最新或其他关',()=>{
  const e=index.examples[0]
  for(const field of ['revision','seed'])assert.throws(()=>lesson({...e,[field]:e[field]+1}),/规则身份/)
  const {level,layout}=lesson(e)
  const load=path=>path===e.level?level:layout
  const nav=layout.navigation[0]
  delete nav.id
  assert.equal(lesson(e,load).level,level) // Earlier layouts allow an implicit local ID.
  nav.id='other'
  assert.throws(()=>lesson(e,load),/布局导航/)
  nav.id=e.id
  nav.revision++
  assert.throws(()=>lesson(e,load),/布局导航/)
})

test('兼容变体来自精确修订，只有预制体和项目身份可以不同',()=>{
  const c=copy(),s=c.supplements.find(e=>e.code==='F2-rock')
  const base=roster(c).get(s.base)
  const {level,layout}=lesson(base)
  const v=makeVariant(s.code,c)
  const obj=level.objects.find(o=>o.id==='blueL')
  assert.equal(obj.prefab,'ball@1')
  obj.prefab='rock@1'
  assert.deepEqual(v.level,{...level,id:s.id,revision:s.revision})
  for(const nav of layout.navigation)Object.assign(nav,{id:s.id,revision:s.revision})
  assert.deepEqual(v.layout,layout)
  for(const [file,path] of [[v.solution,base.verification.solution],[v.acceptance,base.verification.cases]]){
    assert.deepEqual(file,{...readJSON(path),levelId:s.id,revision:s.revision})
  }
  assert.equal(lesson(base).level.objects.find(o=>o.id==='blueL').prefab,'ball@1')
  s.baseRevision++
  assert.throws(()=>makeVariant(s.code,c),/确切的基准案例/)
  unlist(c,s.base)
  assert.throws(()=>roster(c),/确切的基准案例/)
})
