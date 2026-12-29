// 核对参考库检索和 D 系列教材的实际路径。只读仓库源文件，不解析试玩产物。
import { createRequire } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import assert from 'node:assert/strict'

const library=resolve(import.meta.dirname,'../..')
const workshop=resolve(library,'../workshop')
const local=createRequire(join(workshop,'package.json'))
const { require: load }=local('tsx/cjs/api')
const { authorReferences }=load(join(workshop,'contracts/author.ts'),import.meta.url)
const read=path=>readFileSync(resolve(library,path),'utf8')
const data=path=>JSON.parse(read(path))
const index=data('case-index.json')
const assets=new Map(data('../art-review/catalog/assets.json').assets.map(o=>[o.id,o]))
const byCapability={},byUsage={},byReplayUsage={},byAsset={},byPart={}
const oldUses=new Set(),oldReplayUses=new Set()
const append=(map,k,v)=>(map[k]??=[]).push(v)

// These labels describe source constructs. None are additional registry IDs.
function options(level){
  const used=new Set()
  const add=(label,yes)=>{if(yes)used.add(label)}
  const {scene,objects,signals=[],links=[],outputs=[],onWin=[]}=level
  add('orbit.pan',scene.orbit?.pan)
  add('views.focus.part',scene.orbit?.views?.some(v=>v.focus?.part))
  for(const o of objects){
    add('physics.pushable',o.physics?.pushable)
    for(const b of o.behaviors??[]){
      if(b.type!=='drag')continue
      add('drag.canPush',b.canPush)
      add('drag.releaseSpeed>0',b.releaseSpeed>0)
      add('drag.liftMode=vertical',b.liftMode==='vertical')
      add('pushLift.lockZ',b.gesture==='pushLift'&&b.liftMode==='vertical'&&o.physics?.translations?.[2]===false)
    }
    for(const c of o.controls??[]){
      const {stops,latch}=c
      add('rotate.stops.descending',c.type==='rotate'&&stops?.length>1&&
        stops.slice(1).every((p,i)=>p.q>stops[i].q&&p.value<stops[i].value))
      add('slide.latch',c.type==='slide'&&latch)
      add('latch.completeSignal',latch?.completeSignal)
      add('latch.cancelControl',latch?.cancelControl)
    }
  }
  function condition(c){
    if(!c)return
    if(c.type==='angle'&&['up','y'].includes(c.axis))used.add('angle.axis='+c.axis)
    condition(c.child)
    for(const child of c.children??[])condition(child)
  }
  condition(level.winCondition)
  for(const s of signals){
    add('stable.released',s.kind==='stable'&&s.released?.length)
    if(['stable','clamp','or'].includes(s.kind))used.add(s.kind)
    if(s.kind==='input'&&['x','y','z','dragging','latched','returning'].includes(s.property))used.add('input.'+s.property)
  }
  for(const out of outputs)if(out.type==='indicator'&&['lamp','progress'].includes(out.mode))used.add('indicator.mode='+out.mode)
  for(const l of links){
    if(['latched','unlatched','returned'].includes(l.on?.event))used.add('link.on.'+l.on.event)
    add('link.set.when',l.op==='set'&&l.when)
  }
  add('showSuccess.motion.finish',onWin.some(a=>a.type==='showSuccess'&&a.motion?.finish))
  add('motion.finish.-z',onWin.some(a=>a.motion?.finish?.axis==='z'&&a.motion.finish.direction===-1))
  return used
}

// Count explicit instructions, not default pick points or part names.
function replayOptions(code,solution,inputs){
  const rows=new Map()
  function scan(steps,id){
    steps.forEach(({type,anchor,view},i)=>{
      const label=type==='click'&&view==='back'?'click.view=back':
        type==='click'&&anchor==='face'?'click.anchor=face':
        type==='down'&&['face','rim','center'].includes(anchor)?'down.anchor='+anchor:null
      if(!label)return
      if(!rows.has(label))rows.set(label,{code,solutionSteps:[],cases:[]})
      const row=rows.get(label)
      if(id===undefined)row.solutionSteps.push(i)
      else if(!row.cases.includes(id))row.cases.push(id)
    })
  }
  scan(solution.steps)
  for(const row of inputs.cases)scan(row.steps,row.id)
  return rows
}

function replay(entry,level){
  const solution=data(entry.solution),inputs=data(entry.cases)
  for(const file of [inputs,solution]){
    assert.deepEqual([file.levelId,file.seed,file.revision],[level.id,level.seed,level.revision],entry.cases)
  }
  return {solution,inputs}
}

function follow(root,path) {
  assert(path.startsWith('/'),path)
  for(const segment of path.slice(1).split('/')){
    const k=segment.replaceAll('~1','/').replaceAll('~0','~')
    assert(Object.hasOwn(root,k),'无效教材路径 '+path)
    root=root[k]
  }
  return root
}

// A valid JSON pointer can still silently move to the wrong signal after a reorder.
function checkTeaching(entry,level){
  const {code,teaching,engineering}=entry
  const values=teaching.flatMap(row=>row.paths.map(p=>follow(level,p)))
  const taught=new Set(values)
  const signal=id=>{
    const item=level.signals.find(s=>s.id===id)
    assert(item&&taught.has(item),code+' 教学路径缺少信号 '+id)
    return item
  }
  const requirePath=(path)=>{
    assert(teaching.some(row=>row.paths.includes(path)),code+' 教学路径缺少 '+path)
    return follow(level,path)
  }
  const tests={
    D1:['rules','views'],D2:['rules','browser'],D3:['port-physics','browser']
  }
  assert.deepEqual(engineering.map(r=>r.source),tests[code].map(name=>'d-series/checks/'+name+'.mjs'))
  for(const row of engineering){
    assert(row.goal.trim())
    read(row.source)
  }
  if(code==='D1'){
    for(const id of ['q','angle','strong','clear','quiet','capped','gain'])signal(id)
    assert.deepEqual(signal('matched').sources,['radioOn','inBand','quiet','strong','clear'])
    const ready=signal('ready')
    assert.deepEqual([ready.kind,ready.sources,ready.seconds],['stable',['matched'],1])
    assert.deepEqual(requirePath('/signals/17/released'),level.objects[0].controls.map(c=>({object:'radio',control:c.id})))
  }else if(code==='D2'){
    for(const id of ['latched','returning','qualified','served','cycles','arrivals'])signal(id)
    assert.deepEqual(signal('busy').sources,['latched','returning'])
    assert.deepEqual(signal('baked').sources,['busy'])
    assert.deepEqual(signal('ready').sources,['baked','correct'])
    assert.equal(requirePath('/objects/0/controls/1/latch/cancelControl'),'cancel')
    assert.equal(requirePath('/objects/0/controls/1/latch/completeSignal'),'baked')
    assert.deepEqual(level.links.filter(l=>taught.has(l)&&l.op==='set').map(l=>[l.on.event,l.when,l.write]),
      [['unlatched','ready','qualified'],['returned','qualified','served']])
  }else{
    for(const id of ['loadX','loadY','loadZ','held','released'])signal(id)
    assert.deepEqual(signal('seated').sources,['across','onDeck','depth','released'])
    assert.equal(requirePath('/winCondition/seconds'),.35)
    assert.equal(requirePath('/winCondition/child/children/3').type,'still')
    assert.deepEqual([4,5].map(i=>requirePath('/winCondition/child/children/'+i).axis),['up','y'])
    assert.equal(requirePath('/onWin/0/motion').target,'cargo')
    assert.equal(requirePath('/onWin/0/motion/finish').direction,-1)
  }
}

const codes=['A1','A2','A3','B1','B2','B3','C1','C2','C3','D1','D2','D3']
assert.deepEqual(index.examples.map(e=>e.code),codes)
let bindings=0,variants=0
for(const entry of index.examples){
  const {code,id,seed,revision,verification}=entry
  const level=data(entry.level),layout=data(entry.layout)
  const {solution,inputs}=replay(verification,level)
  const uses=options(level),steps=replayOptions(code,solution,inputs)
  for(const label of uses)append(byUsage,label,code)
  for(const [label,row] of steps)append(byReplayUsage,label,row)
  assert.deepEqual([level.id,level.seed,level.revision],[id,seed,revision])
  const refs=authorReferences(level).map(r=>r.ref)
  assert.deepEqual([...refs].sort(),[...entry.capabilities].sort(),code+' 能力')
  for(const ref of refs)append(byCapability,ref,code)
  const paths=layout.placements??[]
  const models=[...new Set(paths.map(p=>p.asset))]
  assert.deepEqual([...models].sort(),[...entry.models].sort(),code+' 模型')
  for(const key of models){
    const {source,license}=assets.get(key)
    const row=byAsset[key]??={source,license,examples:[]}
    row.examples.push(code)
  }
  for(const p of paths)for(const [role,part] of Object.entries(p.partBindings??{})){
    const object=p.bind
    const i=level.objects.findIndex(o=>o.id===object)
    const j=level.objects[i].controls.findIndex(c=>c.part===role)
    const c=level.objects[i].controls[j]
    const capability=p.partRequirements[role]
    assert.equal(capability,c.type+'@1')
    append(byPart[p.asset]??={},part,{code,object,role,control:c.id,capability,path:'/objects/'+i+'/controls/'+j})
    bindings++
  }
  if(!code.startsWith('D')){
    for(const key of uses)oldUses.add(key)
    for(const key of steps.keys())oldReplayUses.add(key)
    for(let r=1;r<revision;r++){
      const dir=id+'/revisions/'+r+'/'
      const parent=data(dir+'example/level.json')
      assert.deepEqual([parent.id,parent.revision],[id,r])
      const previous=replay({solution:dir+'verification/solution.json',cases:dir+'verification/acceptance.json'},parent)
      for(const key of options(parent))oldUses.add(key)
      for(const key of replayOptions(code,previous.solution,previous.inputs).keys())oldReplayUses.add(key)
      variants++
    }
    continue
  }
  assert.deepEqual(entry.dependencyOnly,['pointer@1','solid@1'])
  assert.deepEqual([layout.title,layout.task],[entry.title,entry.task])
  assert.deepEqual([layout.navigation[0].id,layout.navigation[0].revision],[id,revision])
  checkTeaching(entry,level)
  const {manual,expectedSettlements}=verification
  const expected=Object.fromEntries(inputs.cases.map(c=>[c.id,c.expected.settlements]))
  assert.equal(Object.keys(expected).length,inputs.cases.length)
  assert.deepEqual(expected,expectedSettlements)
  const guide=read(entry.guide)
  const covered=new Set()
  for(const row of [...entry.teaching,...manual]){
    for(const path of row.paths)follow(level,path)
    for(const name of row.cases??[])covered.add(name)
  }
  assert.deepEqual(covered,new Set(Object.keys(expected)),code+' 验收索引')
  for(const id of covered)assert(guide.includes('`'+id+'`'),code+' 教材缺少 '+id)
}
assert.deepEqual(byCapability,index.byCapability)
assert.deepEqual(byUsage,index.byUsage)
assert.deepEqual(byReplayUsage,index.byReplayUsage)
assert.deepEqual(byAsset,index.byAsset)
assert.deepEqual(byPart,index.byPart)

const apps=index.applications
assert.deepEqual(apps.examples.map(e=>e.code),codes.slice(6))
assert.deepEqual(apps.bySeries.C,{guide:apps.guide,checks:apps.checks})
assert.deepEqual(apps.bySeries.D,{guide:'d-series/README.md',checks:'d-series/TESTING.md'})
for(const pair of Object.values(apps.bySeries)){
  read(pair.guide)
  read(pair.checks)
}
const modules={
  D1:{source:'d-series/radio.ts'},
  D2:{source:'d2-toaster/app/toast.ts',sample:'d-series/scene.ts',panel:'d-series/panel.ts'},
  D3:{source:'d-series/dispatch.ts',input:'d-series/port/pilot.ts',simulation:'d-series/port/shift.ts',
    camera:'d-series/port/view.ts',result:'d-series/port/hud.ts'}
}
for(const app of apps.examples){
  if(app.code.startsWith('D')){
    assert.deepEqual({guide:app.guide,checks:app.checks},apps.bySeries.D)
    assert.deepEqual({source:app.source,...app.sources},modules[app.code])
    assert(app.scope.trim())
  }
  for(const path of [app.source,app.guide,app.checks,...Object.values(app.sources??{})].filter(Boolean))read(path)
}
const docs=['../README.md','README.md','CAPABILITIES.md','d-series/README.md','d-series/TESTING.md',
  ...index.examples.filter(e=>e.code.startsWith('D')).map(e=>e.guide)]
for(const path of docs){
  for(const [,target] of read(path).matchAll(/\[[^\]]*\]\(([^)]+)\)/g)){
    if(/^(https?:|#)/.test(target))continue
    assert(existsSync(resolve(library,dirname(path),target.split('#')[0])),path+' 引用缺失 '+target)
  }
}
const parts=Object.values(byPart).reduce((n,row)=>n+Object.keys(row).length,0)
const firstInD=Object.keys(byUsage).filter(k=>!oldUses.has(k))
const firstReplayInD=Object.keys(byReplayUsage).filter(k=>!oldReplayUses.has(k))
assert.deepEqual([variants,parts,bindings],[7,19,23])
assert.deepEqual([Object.keys(byUsage).length,firstInD.length],[31,24])
assert.deepEqual(firstReplayInD.sort(),['click.view=back','down.anchor=center','down.anchor=rim'])
console.log({examples:codes.length,variants,capabilities:Object.keys(byCapability).length,models:Object.keys(byAsset).length,
  parts,bindings,selectedUses:Object.keys(byUsage).length,firstInD,replayUses:Object.keys(byReplayUsage).length,firstReplayInD})
