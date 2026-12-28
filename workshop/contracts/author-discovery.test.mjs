import {expect,it,vi} from 'vitest'
import {readFileSync} from 'node:fs'
import {assessDesign,findCapabilities,inspectCombination,searchCapabilities} from './author-guide.ts'
import {capabilities,capabilityReferences,validate} from './validate.ts'
import {permitted} from '../tools/author-channel.mjs'
import sample from './examples/level.json'
import registry from './registry.json'

const scenes=['studio@1','railway@1']
const controls=[...scenes,'orbit@1']
const refs=rows=>rows.map(row=>row.ref)
const search=(category,term)=>searchCapabilities(category,term)

it('keeps the package entry links and every published gameplay keyword searchable',()=>{
  const read=name=>readFileSync(new URL('../author/'+name,import.meta.url),'utf8')
  for(const name of ['AGENTS.md.template','README.md'])
    expect(read(name)).toContain('docs/CAPABILITIES.md#按玩法查能力')
  const index=read('docs/CAPABILITIES.md').split('## 按玩法查能力')[1].split('\n## ')[0]
  const terms=index.split('\n').filter(row=>row.startsWith('| ')).slice(1).flatMap(row=>row.split('|')[1].trim().split('、'))
  expect(terms).toEqual(expect.arrayContaining(['受力','掉落','整物旋转','叠加','重力','摩擦','弹性','缩放']))
  for(const term of terms)expect(search('*',term).results.length,term).toBeGreaterThan(0)
})

it.each([
  ['受力','drag@1','maxPushForce'],['偏心推动','drag@1','pushLift'],
  ['抛出','drag@1','releaseSpeed'],['物体掉落','box@1','scene.gravity'],
  ['下落','studio@1','physics.type'],['自由落体','ball@1','translations'],
  ['重力','railway@1','scene.gravity'],['整物旋转','rock@1','physics.rotations'],
  ['自由转动','book@1','lockRotation'],['碰撞','box@1','physics.collider'],
  ['复合碰撞体','box@1','physics.parts'],['叠加','stack@1','allReleased'],
  ['排成一行','row@1','maxGap'],['重心','stack@1','pushLift'],
  ['摩擦力','ball@1','physics.friction'],['弹性','book@1','physics.restitution'],
  ['质量','box@1','physics.mass'],['角阻尼','rock@1','angularDamping'],
  ['physics.friction','box@1','physics.friction'],['释放速度','drag@1','releaseSpeed'],
  ['physics.type','box@1','dynamic'],['physics.translations','rock@1','translations'],
  ['physics.stackSurface','book@1','adaptive'],['physics.material','ball@1','impact'],
  ['提起','drag@1','carryHeight'],['受力旋转','box@1','physics.rotations'],
  ['自由掉落','studio@1','scene.gravity'],['弹性碰撞','ball@1','restitution'],
  ['镜头缩放','orbit@1','scene.orbit'],['鼠标滚轮','orbit@1','滚轮'],
])('finds the installed owner and configuration of %s',(term,ref,field)=>{
  const result=search('*',term)
  expect(refs(result.results)).toContain(ref)
  expect(result.fieldHints.join()).toContain(field)
  const all=[...result.results,...result.related]
  expect(new Set(refs(all)).size).toBe(all.length)
  for(const row of all){
    expect(row.via.length).toBeGreaterThan(0)
    expect(registry.some(c=>c.id+'@'+c.version===row.ref&&c.category===row.category)).toBe(true)
  }
})

it('separates physical rotation, part control, camera movement and fixed model scale',()=>{
  const body=search('*','整物旋转')
  expect(refs(body.related)).toEqual(expect.arrayContaining(['drag@1','angle@1']))
  expect(refs([...body.results,...body.related])).not.toContain('orbit@1')
  expect(body.fieldHints.join()).toMatch(/偏心|偏离重心/)
  expect(refs(search('control','旋钮').results)).toContain('rotate@1')
  expect(refs(search('interaction','双指缩放').results)).toEqual(['orbit@1'])
  const model=search('*','模型缩放')
  expect(model.fieldHints.join()).toContain('extent')
  expect(refs(model.results)).not.toContain('orbit@1')
  expect(search('rule','摩擦')).toMatchObject({status:'缺失',results:[]})
  expect(refs(search('rule','摩擦').related)).toContain('box@1')
  expect(search('*','掉落').reason).toContain('组合')
  expect(search('*','摩擦').reason).toContain('字段')
  const constraints=inspectCombination(['studio@1','box@1','drag@1','stack@1','orbit@1']).constraints.join()
  for(const field of ['gravity','lockRotation','maxPushForce','releaseSpeed','allReleased','orbit'])
    expect(constraints).toContain(field)
})

it('does not promote unsupported gestures, forces, collision counts or field names to references',()=>{
  for(const term of ['双指旋转物体','任意施力','设置初速度','碰撞次数判胜','实时缩放物体']){
    const query=search('*',term)
    expect(query).toMatchObject({status:'缺失',results:[]})
    expect(query.reason).toContain('未开放')
    expect(query.related.length).toBeGreaterThan(0)
    expect(query.next).toContain('缺口')
  }
  for(const ref of ['gravity@1','friction@1','pushLift@1','releaseSpeed@1']){
    expect(inspectCombination([ref])).toMatchObject({closure:[],status:'受限'})
    expect(()=>search('*',ref)).toThrow(/E_CAPABILITY.*字段/)
  }
  expect(()=>search('*','gravity@2')).toThrow(/未装配/)
  expect(findCapabilities('*','整物旋转')).toEqual([])
  expect(search('*','受力分析仪').results).toEqual([])
})
it('maps single press terms to object clicks without claiming double taps or new versions',()=>{
  for(const term of ['轻触','单击','点一下','点按','用鼠标点击物体','手指轻点目标','tap']){
    expect(search('behavior',term).results.map(c=>c.ref)).toContain('click@1')
    expect(search('scene',term).results.map(c=>c.ref)).not.toContain('click@1')
  }
  expect(()=>search('behavior','点按@2')).toThrow('E_CAPABILITY')
  for(const term of ['双击','手指长按','double tap'])
    expect(search('behavior',term).results.map(c=>c.ref)).not.toContain('click@1')
})
const goal={id:'a',scope:'data',refs:['studio@1'],requirement:'观察目标',basis:'场景模板',positive:'可见',
  negative:'完全遮挡',measure:'可见范围',feedback:'确认提示'}
const design={task:'核对视野',key:'demo@1',catalog:'本地',budget:'within',permission:'verified',
  challenge:'辨认',controls:'固定视角',recovery:'重置',observation:'四屏边缘',questions:[],goals:[goal]}

it('preserves ordered lists, existing keyword filters and the original empty search semantics',()=>{
  expect(capabilities()).toEqual(registry)
  expect(registry).toHaveLength(38)
  for(const category of ['*',...new Set(registry.map(row=>row.category))]){
    const listed=registry.filter(row=>category==='*'||category===row.category)
    expect(findCapabilities(category)).toEqual(listed)
    for(const term of [undefined,'   ']){
      const report=search(category,term)
      expect(report.results).toMatchObject(listed)
      expect(report.results.every(r=>r.via.join()==='category')).toBe(true)
      expect(report.reason).toContain('未提供有效关键词')
      expect(report.next).toContain('author search scene 取景')
    }
    for(const row of listed){
      const ref=row.id+'@'+row.version
      const exact=search(category,ref)
      expect(exact.results).toMatchObject([{...row,ref,via:['id@version']}])
      expect(exact.related).toEqual([])
    }
  }
  expect(findCapabilities('scene','视角')).toEqual([])
  expect(findCapabilities('*','近大远小')).toEqual([])
  expect(findCapabilities('unknown')).toEqual([])
})

it.each([
  ...['取景','镜头','视角','相机','正交','透视','自然透视','弱透视','framing','camera',
    '平行','旋转视角','zoom','orbit'].map(term=>['scene',term,scenes]),
  ...['视角','旋转视角','相机旋转','转动视角','缩放','转镜'].map(term=>['*',term,controls]),
  ...['透视','相机','镜头','自然透视','近大远小','弱透视','弱透视镜头','正交','平行投影'].map(term=>['*',term,scenes])
])('uses installed entries and traceable sources for %s %s',(category,term,expected)=>{
  const {results,related,fieldHints,next}=search(category,term)
  expect(refs(results).sort()).toEqual([...expected].sort())
  expect(new Set(refs([...results,...related])).size).toBe(results.length+related.length)
  for(const row of [...results,...related]){
    expect(row.via.length).toBeGreaterThan(0)
    expect(registry.some(c=>c.id+'@'+c.version===row.ref&&c.category===row.category)).toBe(true)
    expect(permitted(row.inspect.split(' '))).toBe(true)
  }
  if(category==='scene'&&['视角','旋转视角','zoom','orbit'].includes(term))expect(refs(related)).toContain('orbit@1')
  expect(fieldHints.join()).toMatch(/scene\.camera.*scene\.framing\.profile.*parallel@1.*orthographic.*mild@1.*natural@1.*perspective/)
  expect(next).toContain('author inspect')
})

it('keeps ambiguity and symptom guidance separate from direct recommendations',()=>{
  const desktop=search('scene','桌面')
  expect(desktop.results).toMatchObject([{ref:'studio@1',via:['description']}])
  const turn=search('scene','旋转')
  expect(turn.reason).toMatch(/物体.*相机/)
  expect([...turn.related,...turn.results].map(c=>c.ref)).toContain('orbit@1')
  const physical=search('*','物体旋转')
  expect(physical.fieldHints.join()).toMatch(/physics\.rotations.*physics\.lockRotation/)
  expect(refs(physical.related)).toContain('angle@1')
  expect(refs([...physical.results,...physical.related])).not.toContain('orbit@1')
  for(const term of ['变形','桌面变形','广角','俯视']){
    const report=search('*',term)
    expect(report.results).toEqual([])
    expect(refs(report.related)).toEqual(expect.arrayContaining(scenes))
    expect(report.reason).toMatch(term==='广角'?/没有开放.*fov/:term==='俯视'?/5°–89°/:/模型.*三轴.*画布.*投影.*裁剪/)
  }
})

it('distinguishes empty hits, unknown or omitted category, category names, and other matches',()=>{
  expect(search('*','月面重力井')).toMatchObject({status:'缺失',results:[],related:[],
    reason:expect.stringContaining('未命中'),next:expect.stringMatching(/类别.*关键词.*反馈/)})
  expect(search('view','转镜')).toMatchObject({results:[],reason:expect.stringContaining('未知类别'),
    next:expect.stringContaining('author search "*" 转镜')})
  expect(search('视角').next).toContain('author search "*" 视角')
  expect(search('not-a-category','"; echo BAD').next).not.toContain('echo')
  expect(search('*','scene').next).toContain('author list scene')
  expect(search('rule','点击').next).toContain('author search behavior click@1')
  expect(search('rule','物品分拣').results.map(c=>c.ref)).toContain('countInZone@1')
})

it('suggests only supported commands in each author channel',()=>{
  for(const publicKit of [true,false]){
    vi.stubGlobal('__AUTHOR_KIT__',publicKit)
    try{
      const suggestions=[
        search('scene','视角').next,search('object','搬运').next,search('视角').next,
        search('*','物体旋转').next,search('*','变焦').next,search('*','月面重力井').next,
        inspectCombination(['natural@1','art@1','drag@2','unknown@1']).issues.join('。')
      ]
      for(const text of suggestions){
        const commands=[...text.matchAll(/(node tools\/level\.mjs )?(author (?:inspect|list|search)[^，。]*)/g)]
        expect(commands.length,text).toBeGreaterThan(0)
        for(const [,prefix,command] of commands){
          expect(Boolean(prefix)).toBe(publicKit)
          const args=command.replaceAll('"','').split(' ')
          expect(permitted(args)).toBe(true)
          if(args[1]==='inspect')expect(inspectCombination(args.slice(2)).issues).toEqual([])
          if(args[1]==='search')expect(search(...args.slice(2)).results.length).toBeGreaterThan(0)
        }
      }
    }finally{vi.unstubAllGlobals()}
  }
})

it.each([
  ['parallel@1','scene.framing.profile','orthographic'],['mild@1','scene.framing.profile','perspective'],
  ['natural@1','scene.framing.profile','perspective'],['art@1','scene.art','layout.json']
])('rejects %s as a reference and points to its installed parents, field and constraint',(ref,path,constraint)=>{
  let error
  try{search('scene',ref)}catch(e){error=e}
  const inspect=inspectCombination([ref])
  const plan={...design,goals:[goal,{...goal,id:'b',refs:['studio@1',ref]}]}
  const before=structuredClone(plan)
  const assessed=assessDesign(plan)
  expect(plan).toEqual(before)
  expect(inspect).toMatchObject({closure:[],status:'受限'})
  expect(assessed.proposal).toBe('待核定')
  expect(assessed.issues[0]).toMatch(/\/goals\/1\/refs\/1.*basis/)
  for(const message of [error.message,inspect.issues[0],assessed.issues[0]]){
    for(const part of ['E_CAPABILITY',ref,path,constraint,'字段值',...scenes,'author search scene'])expect(message).toContain(part)
  }
})

it.each(['natural@2','Natural@1','drag@1.0','Drag@1','undefined@1'])('does not fall back for %s',ref=>{
  expect(()=>search('*',ref)).toThrow('E_CAPABILITY')
  expect(inspectCombination([ref])).toMatchObject({closure:[],status:'受限'})
  expect(inspectCombination([ref]).issues.join()).not.toContain('字段值')
  expect(assessDesign({...design,goals:[{...goal,refs:[ref]}]}).proposal).toBe('待核定')
})

it('separates real references, field values and same-object conflicts',()=>{
  expect(()=>search('scene','orbit@1')).toThrow(/类别不匹配.*author search interaction orbit@1/)
  expect(()=>search('interaction','orbit@2')).toThrow(/主版本不匹配.*interaction orbit@1/)
  expect(inspectCombination(['orbit@1']).constraints.join()).toMatch(/scene\.orbit.*对象/)
  expect(inspectCombination(['impact@1']).constraints.join()).toMatch(/physics\.material.*不能填入 onWin/)
  expect(inspectCombination(['snap@1']).closure).toEqual(['snap@1','drag@1','pointer@1'])
  expect(inspectCombination(['click@1','drag@1']).issues.join()).toContain('E_CONFLICT')
  const level=structuredClone(sample)
  level.scene.template='railway@1'
  level.scene.orbit={}
  level.objects[0].physics.material='wood'
  level.objects.push({...structuredClone(level.objects[0]),id:'test',behaviors:[{type:'click',action:'toggle'}]})
  const actual=capabilityReferences(level)
  for(const [ref,path] of [['studio@1','/scene/template'],['railway@1','/scene/template'],['orbit@1','/scene/orbit'],
    ['impact@1','/objects/0/physics/material'],['click@1','/objects/1/behaviors/0/type']])
    expect(actual.find(r=>r.ref===ref).paths).toContain(path)
  for(const profile of ['parallel@1','mild@1','natural@1']){
    level.scene.camera=profile==='parallel@1'?'orthographic':'perspective'
    level.scene.framing={profile,min:[-2,-2,-2],max:[2,2,2]}
    validate('Level',level)
    expect(capabilityReferences(level)).toEqual(actual)
  }
  level.objects[0].behaviors.push(level.objects[1].behaviors[0])
  expect(()=>validate('Level',level)).toThrow('/objects/0/behaviors/1/type E_CONFLICT')
})

it('preserves proposal precedence, checks declarations and points to the invalid list item',()=>{
  expect(assessDesign({...design,goals:[{...goal,refs:['click@1','drag@1']}]})).toMatchObject({proposal:'A',issues:[]})
  const unresolved={...design,questions:['待确认'],budget:'unknown'}
  const extension={...goal,id:'b',scope:'extension'}
  const core={...goal,id:'c',scope:'core'}
  expect(assessDesign({...unresolved,goals:[extension]}).proposal).toBe('B')
  expect(assessDesign({...unresolved,goals:[core,extension]}).proposal).toBe('C')
  for(const patch of [{budget:undefined},{permission:undefined},{goals:[{...goal,refs:[]}]}])
    expect(assessDesign({...design,...patch}).proposal).toBe('待核定')
  expect(()=>assessDesign({...design,goals:[{...goal,refs:['studio@1',null]}]})).toThrow('/goals/0/refs/1 E_DESIGN')
  expect(()=>assessDesign({...design,questions:[false]})).toThrow('/questions/0 E_DESIGN')
  expect(()=>assessDesign({...design,permission:true})).toThrow('/permission E_DESIGN')
})
