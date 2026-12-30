// 核对参考库检索和 D、E 系列教材的实际路径。只读仓库源文件，不解析试玩产物。
import { createRequire } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import assert from 'node:assert/strict'

const library=resolve(import.meta.dirname,'../..')
const workshop=resolve(library,'../workshop')
const local=createRequire(join(workshop,'package.json'))
const { require: load }=local('tsx/cjs/api')
const { authorReferences }=load(join(workshop,'contracts/author.ts'),import.meta.url)
const { compileSignals }=load(join(workshop,'contracts/signals.ts'),import.meta.url)
const read=path=>readFileSync(resolve(library,path),'utf8')
const data=path=>JSON.parse(read(path))
const index=data('case-index.json')
const assets=new Map(data('../art-review/catalog/assets.json').assets.map(o=>[o.id,o]))
const byCapability={},byUsage={},byReplayUsage={},byAsset={},byPart={}
const oldUses=new Set(),oldReplayUses=new Set()
const beforeE=new Set(),beforeReplayE=new Set()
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
    add('physics.pushable.noDrag',o.physics?.type==='dynamic'&&o.physics.pushable&&
      !o.behaviors?.some(b=>b.type==='drag'))
    add('physics.rotations=Y',o.physics?.rotations?.join(',')==='false,true,false')
    add('physics.translations=XZ',o.physics?.translations?.join(',')==='true,false,true')
    add('wander+input.x',o.behaviors?.some(b=>b.type==='wander')&&
      signals.some(s=>s.kind==='input'&&s.object===o.id&&s.property==='x'))
    for(const b of o.behaviors??[]){
      if(b.type!=='drag')continue
      add('drag.canPush',b.canPush)
      add('drag.canPush.kinematic',b.canPush&&b.gesture!=='pushLift'&&o.physics.type==='kinematic')
      add('drag+press',o.controls?.some(c=>c.type==='press'))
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
  const info=signals.some(s=>s.kind==='select')&&compileSignals(level).info
  for(const s of signals){
    if(s.kind==='select'){
      add('select.boolean',info.get(s.id)?.unit===null)
      add('select.shared',signals.filter(t=>t.sources?.includes(s.id)).length>1)
    }
    add('stable.released',s.kind==='stable'&&s.released?.length)
    if(['stable','clamp','or'].includes(s.kind))used.add(s.kind)
    if(s.kind==='input'&&['x','y','z','dragging','latched','returning','activations'].includes(s.property))used.add('input.'+s.property)
  }
  for(const out of outputs)if(out.type==='indicator'&&['lamp','progress'].includes(out.mode))used.add('indicator.mode='+out.mode)
  for(const l of links){
    if(['latched','unlatched','returned'].includes(l.on?.event))used.add('link.on.'+l.on.event)
    add('link.set.when',l.op==='set'&&l.when)
    if(l.on?.event==='activate'&&l.when){
      add('link.activate.when=stable',signals.some(s=>s.id===l.when&&s.kind==='stable'))
      add('link.activate.multiWhen',links.some(k=>k.on?.event==='activate'&&
        k.on.object===l.on.object&&k.on.control===l.on.control&&k.when&&k.when!==l.when&&k.write!==l.write))
    }
  }
  add('showSuccess.motion.finish',onWin.some(a=>a.type==='showSuccess'&&a.motion?.finish))
  add('motion.finish.-z',onWin.some(a=>a.motion?.finish?.axis==='z'&&a.motion.finish.direction===-1))
  return used
}

// Count explicit instructions, not default pick points or part names.
function replayOptions(code,solution,inputs){
  const rows=new Map()
  function scan(steps,id){
    steps.forEach(({type,anchor,view,repeat},i)=>{
      const label=type==='click'&&repeat===true?'click.repeat':
        type==='click'&&view==='back'?'click.view=back':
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
  if(code.startsWith('E')){
    // A lesson may split one circuit across several goals. Every indexed
    // signal must still lead to all of its sources in that lesson's paths.
    for(const s of level.signals)if(taught.has(s)){
      for(const id of s.sources??[])signal(id)
    }
    for(const out of level.outputs)signal(out.source)
    for(const link of level.links??[]){
      if(link.when)signal(link.when)
      signal(link.write)
    }
  }
  const tests={
    D1:['rules','views'],D2:['rules','browser'],D3:['port-physics','browser'],
    E1:['native','browser'],E2:['native','browser'],E3:['native','match','browser']
  }
  const series=code[0].toLowerCase()+'-series'
  assert.deepEqual(engineering.map(r=>r.source),tests[code].map(name=>series+'/checks/'+name+'.mjs'))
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
  }else if(code==='D3'){
    for(const id of ['loadX','loadY','loadZ','held','released'])signal(id)
    assert.deepEqual(signal('seated').sources,['across','onDeck','depth','released'])
    assert.equal(requirePath('/winCondition/seconds'),.35)
    assert.equal(requirePath('/winCondition/child/children/3').type,'still')
    assert.deepEqual([4,5].map(i=>requirePath('/winCondition/child/children/'+i).axis),['up','y'])
    assert.equal(requirePath('/onWin/0/motion').target,'cargo')
    assert.equal(requirePath('/onWin/0/motion/finish').direction,-1)
  }else if(code==='E1'){
    for(const i of [1,5,6]){
      assert.equal(requirePath('/objects/'+i+'/controls/0').type,'toggle')
      assert.equal(signal('switch'+i).object,'s'+i)
      assert.equal(signal('active'+i).property,'active')
    }
    assert.deepEqual(signal('cross').sources,['switch1','off5','switch5'])
    assert.deepEqual(signal('lamp5').sources,['switch5','off6','switch6'])
    assert.deepEqual(signal('lamp6').sources,['switch6','off7','switch7'])
    for(const i of [4,8]){
      assert.deepEqual(signal('lamp'+i).sources,['cross','off'+i,'switch'+i])
      assert.equal(requirePath('/outputs/'+(i-1)).source,'lamp'+i)
    }
    assert.deepEqual(signal('allTargets').sources,['lamp1','lamp2','lamp3','lamp7'])
    assert.deepEqual(signal('noExtras').sources,['dark4','dark5','dark6','dark8'])
    assert.deepEqual(signal('matched').sources,['allTargets','noExtras'])
    assert.equal(requirePath('/winCondition').source,'matched')
  }else if(code==='E2'){
    assert.deepEqual(requirePath('/objects/0/physics/translations'),[true,false,false])
    assert.equal(requirePath('/objects/0/behaviors/0').type,'drag')
    assert.equal(requirePath('/objects/0/controls/0').type,'press')
    assert.equal(requirePath('/objects/1/behaviors/0').type,'wander')
    const bee=signal('beeX')
    assert.deepEqual([bee.kind,bee.object,bee.property],['input',level.objects[1].id,'x'])
    assert.deepEqual(signal('ready').sources,['ready1','ready2','ready3'])
    assert.equal(requirePath('/outputs/0').source,'ready')
    assert.equal(signal('activations').property,'activations')
    for(const i of [1,2,3]){
      assert.deepEqual(signal('aligned'+i).sources,['bottleX'])
      assert.deepEqual(signal('blocked'+i).sources,['beeX'])
      assert.deepEqual(signal('safe'+i).sources,['free','aligned'+i,'clear'+i])
      const w=signal('ready'+i),l=requirePath('/links/'+(i-1))
      assert.deepEqual([w.kind,w.sources,w.seconds],['stable',['safe'+i],.2])
      assert.deepEqual([l.on,l.when,l.op,l.write],[{object:'bottle',control:'trigger',event:'activate'},w.id,'set','wet'+i])
      assert.equal(signal(l.write).kind,'flag')
    }
    assert.deepEqual(signal('allWet').sources,['wet1','wet2','wet3'])
    assert.equal(requirePath('/winCondition').source,'allWet')
  }else if(code==='E3'){
    assert.equal(requirePath('/objects/0/physics').type,'kinematic')
    assert.deepEqual(requirePath('/objects/0/physics/translations'),[true,false,true])
    assert.equal(requirePath('/objects/0/behaviors/0').canPush,true)
    assert.equal(requirePath('/objects/1/physics').type,'dynamic')
    assert.equal(level.objects[1].physics.translations?.[1]??true,true)
    assert.equal(requirePath('/objects/1/physics/pushable'),true)
    assert.deepEqual(requirePath('/objects/1/physics/rotations'),[false,true,false])
    for(const [i,id] of ['across','onTray','through'].entries()){
      const coordinate=signal('puck'+'XYZ'[i])
      assert.deepEqual([coordinate.object,coordinate.property],['puck','xyz'[i]])
      assert.deepEqual(signal(id).sources,[coordinate.id])
    }
    assert.deepEqual(signal('inSlot').sources,['across','onTray','through'])
    assert.equal(requirePath('/winCondition/seconds'),.25)
    assert.deepEqual([0,1,2,3].map(i=>requirePath('/winCondition/child/children/'+i).type),
      ['state','targetsValid','allReleased','still'])
  }
}

const codes=['A1','A2','A3','B1','B2','B3','C1','C2','C3','D1','D2','D3','E1','E2','E3']
assert.deepEqual(index.examples.map(e=>e.code),codes)
assert.equal(index.series,'A+B+C+D+E')
assert.equal(index.baselines.E,'d93faec0c075d2f3a9ddc81960967a240e6f8d6d')
assert.equal(index.baseline,index.baselines.E)
const partCount=()=>Object.values(byPart).reduce((n,row)=>n+Object.keys(row).length,0)
let bindings=0,variants=0
let firstInD,firstReplayInD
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
  if(code==='D3'){
    // Preserve the original ABCD totals and comparison to nine active examples plus seven revisions.
    firstInD=Object.keys(byUsage).filter(k=>!oldUses.has(k))
    firstReplayInD=Object.keys(byReplayUsage).filter(k=>!oldReplayUses.has(k))
    assert.deepEqual([variants,Object.keys(byAsset).length,partCount(),bindings],[7,15,19,23])
    assert.deepEqual([Object.keys(byUsage).length,firstInD.length],[31,24])
    assert.deepEqual(firstReplayInD.sort(),['click.view=back','down.anchor=center','down.anchor=rim'])
    for(const key of [...oldUses,...Object.keys(byUsage)])beforeE.add(key)
    for(const key of [...oldReplayUses,...Object.keys(byReplayUsage)])beforeReplayE.add(key)
  }
  if(['A','B','C'].includes(code[0])){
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
  if(code.startsWith('E'))assert.deepEqual([level.scene.title,level.scene.task],[entry.title,entry.task])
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
assert.deepEqual(apps.bySeries.E,{guide:'e-series/README.md',checks:'e-series/TESTING.md'})
for(const pair of Object.values(apps.bySeries)){
  read(pair.guide)
  read(pair.checks)
}
const modules={
  D1:{source:'d-series/radio.ts'},
  D2:{source:'d2-toaster/app/toast.ts',sample:'d-series/scene.ts',panel:'d-series/panel.ts'},
  D3:{source:'d-series/dispatch.ts',input:'d-series/port/pilot.ts',simulation:'d-series/port/shift.ts',
    camera:'d-series/port/view.ts',result:'d-series/port/hud.ts'},
  E1:{source:'e-series/plates.ts',scene:'e-series/scene.ts',art:'e-series/art/lights.ts',result:'e-series/app.ts'},
  E2:{source:'e-series/trigger.ts',scene:'e-series/scene.ts',art:'e-series/art/garden.ts',result:'e-series/app.ts'},
  E3:{source:'e-series/match.ts',scene:'e-series/scene.ts',art:'e-series/art/hockey.ts',result:'e-series/app.ts'}
}
for(const app of apps.examples){
  if(app.code.startsWith('D')||app.code.startsWith('E')){
    assert.deepEqual({guide:app.guide,checks:app.checks},apps.bySeries[app.code[0]])
    assert.deepEqual({source:app.source,...app.sources},modules[app.code])
    assert(app.scope.trim())
  }
  for(const path of [app.source,app.guide,app.checks,...Object.values(app.sources??{})].filter(Boolean))read(path)
}
const docs=['../README.md','README.md','CAPABILITIES.md','d-series/README.md','d-series/TESTING.md',
  'e-series/README.md','e-series/TESTING.md',...index.examples.filter(e=>/^[DE]/.test(e.code)).map(e=>e.guide)]
for(const path of docs){
  for(const [,target] of read(path).matchAll(/\[[^\]]*\]\(([^)]+)\)/g)){
    if(/^(https?:|#)/.test(target))continue
    assert(existsSync(resolve(library,dirname(path),target.split('#')[0])),path+' 引用缺失 '+target)
  }
}
const parts=partCount()
const firstInE=Object.keys(byUsage).filter(k=>!beforeE.has(k))
const firstReplayInE=Object.keys(byReplayUsage).filter(k=>!beforeReplayE.has(k))
assert.deepEqual([Object.keys(byCapability).length,Object.keys(byAsset).length,parts,bindings],[38,18,21,32])
assert.deepEqual(byAsset['cozy-animals/cute-bee@1'].examples,['A3','E2'])
assert.deepEqual([Object.keys(byUsage).length,Object.keys(byReplayUsage).length],[42,6])
assert.deepEqual(firstInE.sort(),['select.boolean','select.shared','drag+press','input.activations',
  'wander+input.x','link.activate.when=stable','link.activate.multiWhen','drag.canPush.kinematic',
  'physics.pushable.noDrag','physics.rotations=Y','physics.translations=XZ'].sort())
assert.deepEqual(firstReplayInE,['click.repeat'])
console.log({examples:codes.length,variants,capabilities:Object.keys(byCapability).length,models:Object.keys(byAsset).length,
  parts,bindings,selectedUses:Object.keys(byUsage).length,firstInD,firstInE,
  replayUses:Object.keys(byReplayUsage).length,firstReplayInD,firstReplayInE})
