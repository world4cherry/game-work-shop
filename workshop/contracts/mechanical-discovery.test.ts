import {afterEach,expect,it,vi} from 'vitest'
import {findCapabilities,inspectCombination,searchCapabilities} from './author-guide'
import registry from './registry.json'

// Simulate different package versions only in the search layer. The real
// allowlist never comes from a query, a level or a separate descriptor.
const bundle=vi.hoisted(()=>({versions:{} as Record<string,number>}))
vi.mock('./mechanical-features',()=>({get installedMechanicalFeatures(){return bundle.versions}}))
afterEach(()=>{bundle.versions={};vi.unstubAllGlobals()})

function inspectNext(next:string,publicKit=false){
  const command=next.match(/(node tools\/level\.mjs )?author inspect ([^，。]+)/)
  expect(command,next).not.toBeNull()
  expect(!!command![1]).toBe(publicKit)
  const inspected=inspectCombination(command![2].split(' '))
  expect(inspected.issues).toEqual([])
  return inspected
}

const queries=[
  ['strict','control','真实旋转','rotate@1','controls[].strict','arcDrag'],
  ['strict','control','沿轴拖动','slide@1','controls[].strict','axisDrag'],
  ['partProfile','control','外缘旋钮','rotate@1','partProfile','rim'],
  ['partProfile','control','face','press@1','partProfile','face'],
  ['stops','control','非等距','slide@1','stops','value'],
  ['pressGroups','control','按住不弹','press@1','pressGroups','repeat'],
  ['pressGroups','control','互锁','press@1','pressGroups','also'],
  ['latch','control','再压一次弹起','slide@1','latch','tripAt'],
  ['mechanicalEvents','link','机械回位','link@1','links[].on.event','released'],
  ['mechanicalEvents','rule','锁定事件','state@1','signals[].property','latched'],
  ['pan','interaction','平移','orbit@1','scene.orbit.pan','limit'],
  ['pan','interaction','平移镜头','orbit@1','scene.orbit.pan','双指'],
  ['views','interaction','聚焦','orbit@1','scene.orbit.views','focus'],
  ['views','interaction','局部放大','orbit@1','scene.orbit.views','zoom'],
  ['views','interaction','预设视角','orbit@1','scene.orbit.views','yaw'],
  ['views','interaction','恢复视角','orbit@1','scene.orbit.views','back'],
  ['views','interaction','重置镜头','orbit@1','scene.orbit.views','reset'],
  ['viewClick','interaction','click.view','pointer@1','steps[].view','pan']
]
it.each(queries)('gates %s in %s searches for %s',(name,category,term,owner,path,hint)=>{
  for(const versions of [{},{[name]:2}]){
    bundle.versions=versions
    const missing=searchCapabilities(category,term)
    expect(missing).toMatchObject({status:'缺失',results:[],reason:expect.stringContaining('未开放')})
    expect(missing.next).not.toContain('author inspect')
    expect(missing.related.map(row=>row.ref)).toContain(owner)
    expect(missing.fieldHints.join()).toContain(path)
    expect(inspectCombination([owner],[name+'@1'])).not.toHaveProperty('features')
  }
  bundle.versions=term==='机械回位'?{[name]:1,latch:1}:{[name]:1}
  const result=searchCapabilities(category,term)
  expect(result.results.find(r=>r.ref===owner)).toMatchObject({features:{[name]:1},status:'需验证'})
  expect(result.fieldHints.join()).toContain(hint)
  const next=inspectNext(result.next)
  expect(next.features).toMatchObject({[name]:1})
  expect(next.constraints.join()).toContain(path)
  const inspect=inspectCombination([owner])
  expect(inspect.features).toEqual({[name]:1})
  expect(inspect.constraints.join()).toContain(path)
  expect(()=>searchCapabilities('*',name+'@1')).toThrow(/E_CAPABILITY.*配置选项/)
  expect(inspectCombination([name+'@1'])).toMatchObject({status:'受限',closure:[]})
  expect(inspectCombination([owner]).issues).toEqual([])
})

it.each([
  ['control','latch','latch','toggle@1 slide@1','slide@1','tripAt'],
  ['*','face','partProfile','ball@1 box@1 rock@1 book@1 press@1 toggle@1 rotate@1 slide@1 hinge@1','press@1','face'],
  ['*','back','views','rotate@1 slide@1 hinge@1 orbit@1','orbit@1','back'],
  ['*','reset','views','ball@1 box@1 rock@1 book@1 orbit@1','orbit@1','reset'],
  ['*','恢复','views','drag@1 orbit@1','orbit@1','恢复']
])('follows the installed option in %s %s without reordering legacy hits',async(category,term,name,order,owner,field)=>{
  const installed=await vi.importActual<typeof import('./mechanical-features')>('./mechanical-features')
  for(const publicKit of [false,true]){
    vi.stubGlobal('__AUTHOR_KIT__',publicKit)
    bundle.versions={...installed.installedMechanicalFeatures}
    const found=searchCapabilities(category,term)
    expect(found.results.map(r=>r.ref)).toEqual(order.split(' '))
    const next=inspectNext(found.next,publicKit)
    expect(next.refs).toEqual([owner])
    expect(next.features).toMatchObject({[name]:1})
    expect(next.constraints.join()).toContain(field)
    for(const version of [undefined,2]){
      if(version===undefined)delete bundle.versions[name]
      else bundle.versions[name]=version
      const legacy=searchCapabilities(category,term)
      expect(legacy.results.map(r=>r.id)).toEqual(findCapabilities(category,term).map(r=>r.id))
      const fallback=inspectNext(legacy.next,publicKit)
      expect(fallback.refs).toEqual([legacy.results[0].ref])
      expect(fallback).not.toHaveProperty('features.'+name)
    }
  }
})

it('respects the category boundary for options, ordinary words and exact references',()=>{
  bundle.versions=Object.fromEntries(queries.map(([name])=>[name,1]))
  for(const [category,term,ref,outside] of [
    ['link','latch','link@1','slide@1'],['object','face','ball@1','press@1'],['control','back','rotate@1','orbit@1']
  ]){
    const hit=searchCapabilities(category,term)
    expect(hit.results.every(r=>r.category===category)).toBe(true)
    expect(hit.related.map(r=>r.ref)).toContain(outside)
    expect(inspectNext(hit.next).refs).toEqual([ref])
  }
  const other=searchCapabilities('control','平移镜头')
  expect(other.results).toEqual([])
  expect(inspectNext(other.next).refs).toEqual(['orbit@1'])
  for(const term of ['旋钮','rotate@1']){
    const hit=searchCapabilities('control',term)
    expect(hit.results[0]).not.toHaveProperty('features')
    expect(inspectNext(hit.next).refs).toEqual(['rotate@1'])
  }
  expect(inspectNext(searchCapabilities('*',' LATCH ').next).features).toHaveProperty('latch',1)
  expect(inspectNext(searchCapabilities('*','平移').next).features).toHaveProperty('pan',1)
})

it('restricts grouped press events to latched and unlatched while the slide latch is unavailable',()=>{
  for(const version of [undefined,2]){
    bundle.versions={pressGroups:1,mechanicalEvents:1,stops:1}
    if(version!==undefined)bundle.versions.latch=version
    for(const term of ['机械回位','回位事件','returned','returning','controls[].latch','两段压杆']){
      const missing=searchCapabilities('*',term)
      expect(missing).toMatchObject({status:'缺失',results:[],reason:expect.stringContaining('latch')})
    }
    const inspect=inspectCombination(['link@1','state@1','press@1','slide@1'])
    expect(inspect.features).toEqual({pressGroups:1,mechanicalEvents:1,stops:1})
    expect(inspect.constraints.join()).not.toMatch(/\blatch\b|returning|returned/)
    for(const term of ['latched','unlatched']){
      const hit=searchCapabilities('link',term)
      expect(hit.results.find(r=>r.ref==='link@1')).toMatchObject({features:{mechanicalEvents:1}})
      expect(hit.fieldHints.join()).not.toMatch(/returning|returned/)
    }
  }
})

it('keeps the 38 descriptors and existing searches independent of option readiness',()=>{
  expect(findCapabilities()).toEqual(registry)
  expect(registry).toHaveLength(38)
  expect(new Set(registry.map(c=>c.category)).size).toBe(9)
  for(const row of registry){
    const ref=row.id+'@'+row.version
    const exact=searchCapabilities(row.category,ref)
    expect(exact.results).toMatchObject([{...row,via:['id@version']}])
    expect(exact.results[0]).not.toHaveProperty('features')
    expect(exact.related).toEqual([])
  }
  for(const term of ['latch','face','back','reset','恢复','绕轴旋转']){
    const old=findCapabilities('*',term)
    expect(old.length).toBeGreaterThan(0)
    expect(searchCapabilities('*',term).results.map(r=>r.id)).toEqual(old.map(r=>r.id))
  }
  expect(searchCapabilities('*','平移').fieldHints.join()).toContain('physics.translations')
  expect(searchCapabilities('control','拧旋钮').results).toMatchObject([{ref:'rotate@1'}])
  for(const ref of ['strict@2','Strict@1','rotate@2'])expect(()=>searchCapabilities('*',ref)).toThrow('E_CAPABILITY')
})

it('reports only options of explicitly selected owners and keeps old descriptor filters',()=>{
  bundle.versions=Object.fromEntries(queries.map(([name])=>[name,1]))
  expect(inspectCombination(['rotate@1'])).toMatchObject({closure:['rotate@1','pointer@1']})
  expect(inspectCombination(['rotate@1']).features).toEqual({partProfile:1,strict:1,stops:1})
  expect(inspectCombination(['hinge@1']).features).toEqual({partProfile:1,strict:1})
  expect(inspectCombination(['press@1']).features).toEqual({partProfile:1,pressGroups:1})
  expect(inspectCombination(['toggle@1']).features).toEqual({partProfile:1})
  expect(inspectCombination(['slide@1']).features).toEqual({partProfile:1,strict:1,stops:1,latch:1})
  expect(inspectCombination(['drag@1'])).not.toHaveProperty('features')
  expect(inspectCombination(['orbit@1']).features).toEqual({pan:1,views:1,viewClick:1})
  expect(inspectCombination(['pointer@1']).features).toEqual({viewClick:1})
  expect(findCapabilities()).toEqual(registry)
  expect(findCapabilities('control','互锁')).toEqual([])
  expect(searchCapabilities('control','外缘').results.map(r=>r.ref)).toEqual(['rotate@1'])
  expect(searchCapabilities('control','平移镜头').results).toEqual([])
  expect(searchCapabilities('*','平移').results.map(r=>r.ref)).toEqual(expect.arrayContaining(['orbit@1','box@1']))
})
