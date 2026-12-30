// Read the actual reference inputs. --write only refreshes derived lookup tables.
import { createRequire } from 'node:module'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import assert from 'node:assert/strict'

import {checkInventory,index,root as library,lesson,roster,selectSeries} from '../catalog.mjs'
import {makeVariant} from '../variant.mjs'

const entries=roster(index)
const workshop=resolve(library,'../workshop')
const local=createRequire(join(workshop,'package.json'))
const { require: load }=local('tsx/cjs/api')
const { authorReferences }=load(join(workshop,'contracts/author.ts'),import.meta.url)
const { compileSignals }=load(join(workshop,'contracts/signals.ts'),import.meta.url)
const read=path=>readFileSync(resolve(library,path),'utf8')
const data=path=>JSON.parse(read(path))
const contract=name=>load(join(workshop,'contracts',name+'.ts'),import.meta.url)
const {validate}=contract('validate'),{validateArt}=contract('art'),{withPartDigests}=contract('parts')
const assets=new Map(data('../art-review/catalog/assets.json').assets.map(o=>[o.id,o]))
const byCapability={},byUsage={},byReplayUsage={},byAsset={},byPart={}
const usesBySeries=new Map(),replaysBySeries=new Map()
const append=(map,k,v)=>(map[k]??=[]).push(v)

// Two possible assignments of two objects to the same two distinct seats.
function swapPair(c){
  if(c.type!=='any'||c.children.length!==2||!c.children.every(branch=>
    branch.type==='all'&&branch.children.length===2&&branch.children.every(x=>x.type==='at')))return false
  const [[a,b],other]=c.children.map(branch=>branch.children)
  return a.target!==b.target&&a.position.join()!==b.position.join()&&
    [[a,b],[b,a]].every(([seat,otherSeat])=>other.some(x=>x.target===otherSeat.target&&
      x.position.join()===seat.position.join()&&x.tolerance===seat.tolerance))
}

// These labels describe source constructs. None are additional registry IDs.
function options(level){
  const used=new Set()
  const add=(label,yes)=>{if(yes)used.add(label)}
  const {scene,objects,signals=[],links=[],outputs=[],onWin=[]}=level
  add('orbit.pan',scene.orbit?.pan)
  add('views.focus.part',scene.orbit?.views?.some(v=>v.focus?.part))
  add('views.focus.object.keepAngles',scene.orbit?.views?.some(v=>
    v.focus?.object&&!v.focus.part&&v.yaw===undefined&&v.pitch===undefined))
  const rails=new Set()
  for(const o of objects){
    add('physics.pushable',o.physics?.pushable)
    add('physics.pushable.noDrag',o.physics?.type==='dynamic'&&o.physics.pushable&&
      !o.behaviors?.some(b=>b.type==='drag'))
    add('physics.rotations=Y',o.physics?.rotations?.join(',')==='false,true,false')
    add('physics.rotations=Z',o.physics?.rotations?.join(',')==='false,false,true')
    add('physics.translations=XZ',o.physics?.translations?.join(',')==='true,false,true')
    add('physics.translations=Z',o.physics?.translations?.join(',')==='false,false,true')
    add('wander+input.x',o.behaviors?.some(b=>b.type==='wander')&&
      signals.some(s=>s.kind==='input'&&s.object===o.id&&s.property==='x'))
    for(const b of o.behaviors??[]){
      add('click.eliminate.fixed',b.type==='click'&&b.action==='eliminate'&&o.physics?.type==='fixed')
      if(b.type!=='drag')continue
      if(b.rail)rails.add(o.physics?.translations?.join(','))
      add('drag.canPush',b.canPush)
      add('drag.canPush.kinematic',b.canPush&&b.gesture!=='pushLift'&&o.physics.type==='kinematic')
      add('drag+press',o.controls?.some(c=>c.type==='press'))
      add('drag.releaseSpeed>0',b.releaseSpeed>0)
      add('drag.liftMode=vertical',b.liftMode==='vertical')
      add('pushLift.lockZ',b.gesture==='pushLift'&&b.liftMode==='vertical'&&o.physics?.translations?.[2]===false)
    }
    for(const c of o.controls??[]){
      const {stops,latch}=c
      add('rotate.steps',c.type==='rotate'&&c.steps>0)
      add('rotate.driver=link',c.type==='rotate'&&c.driver==='link')
      add('rotate.stops.descending',c.type==='rotate'&&stops?.length>1&&
        stops.slice(1).every((p,i)=>p.q>stops[i].q&&p.value<stops[i].value))
      add('slide.latch',c.type==='slide'&&latch)
      add('latch.completeSignal',latch?.completeSignal)
      add('latch.cancelControl',latch?.cancelControl)
    }
  }
  add('drag.rail.X+Z',rails.has('true,false,false')&&rails.has('false,false,true'))
  const {info}=compileSignals(level)
  function condition(c){
    if(!c)return
    add('any.all.at.swap',swapPair(c))
    add('state.gte.deg',c.type==='state'&&c.op==='>='&&typeof c.value==='number'&&
      c.unit==='deg'&&info.get(c.source)?.unit===c.unit)
    if(c.type==='angle'&&['up','y'].includes(c.axis))used.add('angle.axis='+c.axis)
    condition(c.child)
    for(const child of c.children??[])condition(child)
  }
  condition(level.winCondition)
  for(const s of signals){
    if(s.kind==='select'){
      add('select.boolean',info.get(s.id)?.unit===null)
      add('select.shared',signals.filter(t=>t.sources?.includes(s.id)).length>1)
    }
    if(s.kind==='stable'&&s.released?.length){
      used.add('stable.released')
      add('stable.released.multiObject',new Set(s.released.map(ref=>ref.object)).size>1)
    }
    if(['stable','clamp','or'].includes(s.kind))used.add(s.kind)
    if(s.kind==='input'&&['x','y','z','dragging','latched','returning','activations','index','alive'].includes(s.property))used.add('input.'+s.property)
  }
  for(const out of outputs)if(out.type==='indicator'&&['lamp','progress'].includes(out.mode))used.add('indicator.mode='+out.mode)
  for(const l of links){
    const event=l.on?.event
    if(['latched','unlatched','returned','changed','released'].includes(event))used.add('link.on.'+event)
    add('link.drive',l.op==='drive')
    add('link.set.when',l.op==='set'&&l.when)
    if(['activate','changed'].includes(event)&&l.when){
      add('link.'+event+'.when=stable',signals.some(s=>s.id===l.when&&s.kind==='stable'))
      add('link.'+event+'.multiWhen',links.some(k=>k.on?.event===event&&
        k.on.object===l.on.object&&k.on.control===l.on.control&&k.when&&k.when!==l.when&&k.write!==l.write))
    }
  }
  add('showSuccess.motion.finish',onWin.some(a=>a.type==='showSuccess'&&a.motion?.finish))
  add('motion.finish.-z',onWin.some(a=>a.motion?.finish?.axis==='z'&&a.motion.finish.direction===-1))
  add('motion.finish.+x',onWin.some(a=>a.motion?.finish?.axis==='x'&&a.motion.finish.direction===1))
  return used
}

// Count explicit instructions, not default pick points or part names.
function replayOptions(code,solution,inputs){
  const rows=new Map()
  function scan(steps,id){
    steps.forEach(({type,anchor,view,repeat},i)=>{
      const label=type==='click'&&repeat===true?'click.repeat':
        type==='click'&&['back','pan'].includes(view)?'click.view='+view:
        type==='click'&&['face','center'].includes(anchor)?'click.anchor='+anchor:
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
  validate('Solution',solution,level)
  validate('Acceptance',inputs,level)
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
  if(code.startsWith('F')){
    for(const section of ['signals','outputs','links']){
      for(const i of (level[section]??[]).keys())requirePath('/'+section+'/'+i)
    }
  }
  if(/^[EF]/.test(code)){
    // A lesson may split one circuit across several goals. Every indexed
    // signal must still lead to all of its sources in that lesson's paths.
    for(const s of level.signals??[])if(taught.has(s)){
      for(const id of s.sources??[])signal(id)
    }
    for(const out of level.outputs??[])signal(out.source)
    for(const link of level.links??[]){
      if(link.when)signal(link.when)
      if(link.on)signal(link.write)
      else signal(link.source)
    }
  }
  const tests={
    D1:['rules','views'],D2:['rules','browser'],D3:['port-physics','browser'],
    E1:['native','browser'],E2:['native','browser'],E3:['native','match','browser'],
    F1:['native','browser'],F2:['native','browser'],F3:['native','browser']
  }
  const series=code[0].toLowerCase()+'-series'
  if(tests[code])assert.deepEqual(engineering.map(r=>r.source),tests[code].map(name=>series+'/checks/'+name+'.mjs'))
  for(const row of engineering??[]){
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
  }else if(code==='F1'){
    for(const [i,id] of ['A','B'].entries()){
      const base='/objects/'+i
      assert.equal(level.objects[i].id,id)
      assert.deepEqual(requirePath(base+'/physics/translations'),i?[false,false,true]:[true,false,false])
      assert.deepEqual(requirePath(base+'/behaviors/0/rail'),i?[-1.2,1.2,.8]:[-1.6,1.6,.8])
      const v=requirePath('/scene/orbit/views/'+(2+i))
      assert.deepEqual([v.focus,v.yaw,v.pitch],[{object:id},undefined,undefined])
      const seat=requirePath('/winCondition/child/children/'+i)
      assert.deepEqual([seat.type,seat.target,seat.position,seat.tolerance],['at',id,i?[0,.27,1.2]:[1.6,.27,-.8],.04])
    }
    assert.deepEqual(requirePath('/winCondition/child/children/2'),{type:'targetsValid',tag:'cars',requirePresent:true})
    assert.deepEqual(requirePath('/winCondition/child/children/3'),{type:'allReleased',tag:'cars'})
    assert.equal(requirePath('/winCondition/seconds'),.25)
    assert.equal(requirePath('/onWin/0/motion').target,'A')
    assert.deepEqual(requirePath('/onWin/0/motion/finish'),{axis:'x',direction:1,line:2.8})
  }else if(code==='F2'){
    assert.deepEqual(requirePath('/objects/0/physics/translations'),[true,true,false])
    assert.deepEqual(requirePath('/objects/0/physics/rotations'),[false,false,true])
    for(const [i,name] of ['left','mid','right'].entries()){
      for(const n of [1,2]){
        const id=name+n,gate=requirePath('/objects/'+(5+2*i+n)),alive=signal(id+'In')
        assert.deepEqual([gate.id,gate.physics.type,gate.behaviors],[id,'fixed',[{type:'click',action:'eliminate'}]])
        assert.deepEqual([alive.kind,alive.object,alive.property],['input',id,'alive'])
      }
      assert.deepEqual(signal(name+'Stock').sources,[name+'1In',name+'2In'])
      assert.deepEqual(signal(name+'Empty').sources,[name+'Stock'])
      assert.equal(requirePath('/outputs/'+i).source,name+'Empty')
    }
    assert.deepEqual(signal('allSpent').sources,['leftEmpty','midEmpty','rightEmpty'])
    const rows=Array.from({length:7},(_,i)=>requirePath('/winCondition/child/children/'+i))
    assert.deepEqual([rows[0].tag,rows[1].source,rows[6].tag],['beads','allSpent','beads'])
    assert.deepEqual(rows.map(c=>c.type),['targetsValid','state','any','any','at','at','still'])
    assert(swapPair(rows[2])&&swapPair(rows[3]))
    const seats=rows.slice(2,4).flatMap(c=>c.children[0].children).concat(rows[4],rows[5])
      .sort((a,b)=>a.position[1]-b.position[1])
    assert.deepEqual([seats[0].target,seats[3].target].sort(),['blueL','blueM'])
    assert.deepEqual([seats[1].target,seats[4].target].sort(),['gold1','gold2'])
    assert.deepEqual([seats[2].target,seats[5].target],['red','white'])
    for(const [i,seat] of seats.entries()){
      assert.deepEqual([seat.position,seat.tolerance],[[0,(18+36*i)/100,0],.07])
    }
    assert.equal(requirePath('/winCondition/seconds'),.3)
  }else if(code==='F3'){
    const dial=i=>requirePath('/objects/'+i+'/controls/0')
    const link=i=>requirePath('/links/'+i)
    for(const [i,id] of ['power','share'].entries()){
      const index=signal(id+'Index'),ratio=signal(id+'Ratio')
      assert.deepEqual([dial(i).type,dial(i).steps,index.object,index.property],['rotate',5-i,id,'index'])
      assert.deepEqual([ratio.sources,ratio.range,ratio.map],[[index.id],[0,5-i],[1,0]])
    }
    assert.deepEqual(signal('activePower').sources,['live','powerRatio','zero'])
    assert.deepEqual(signal('remaining').sources,['one','shareRatio'])
    for(const [i,id] of ['top','bottom'].entries()){
      assert.equal(dial(2+i).driver,'link')
      assert.deepEqual(signal(id+'Ratio').sources,['activePower',i?'remaining':'shareRatio'])
      const drive=signal(id+'Drive')
      assert.deepEqual([drive.sources,drive.map],[[id+'Ratio'],[1,0]])
      assert.deepEqual([link(i).op,link(i).source,link(i).target],['drive',drive.id,{object:id,control:'dial'}])
    }
    for(const [i,id] of ['crust','finish'].entries()){
      const ready=signal(id+'Ready'),w=link(i+2)
      assert.deepEqual([ready.kind,ready.sources,ready.seconds],['stable',[id+'Match'],.6])
      assert.equal(requirePath('/signals/'+(i?33:29)+'/released'),ready.released)
      assert.deepEqual(ready.released.map(x=>x.object+'.'+x.control),['power.dial','share.dial','oven.door'])
      assert.deepEqual([w.on,w.op,w.when,w.write],[{object:'switch',control:'rocker',event:'changed'},'set',ready.id,i?'off':'crust'])
    }
    assert.deepEqual(signal('canConfirm').sources,['crustReady','finishReady'])
    assert.deepEqual([4,5,6,7].map(i=>[link(i).op,link(i).source,link(i).target.object]),[
      ['enable','canConfirm','switch'],['enable','off','oven'],['enable','live','power'],['enable','live','share']])
    for(const [i,event] of ['changed','released'].entries()){
      const l=link(8+i)
      assert.deepEqual([l.on,l.op,l.write],[{object:'power',control:'dial',event},'increment',event])
    }
    assert.equal(requirePath('/objects/4/controls/0').type,'toggle')
    assert.equal(requirePath('/objects/5/controls/0').type,'hinge')
    for(const [i,id] of ['doorAngle','doorActive'].entries()){
      const input=signal(id)
      assert.equal(requirePath('/signals/'+(21+i)),input)
      assert.deepEqual([input.kind,input.object,input.control,input.property],['input','oven','door',i?'active':'committed'])
    }
    assert.equal(signal('doorAngle').unit,'deg')
    assert.equal(requirePath('/winCondition/child/children/3/op'),'>=')
    assert.equal(requirePath('/winCondition/child/children/3/unit'),'deg')
    assert.equal(requirePath('/winCondition/seconds'),.25)
    assert.deepEqual([0,1,2,3].map(i=>{
      const c=requirePath('/winCondition/child/children/'+i)
      assert.equal(c.type,'state')
      signal(c.source)
      return [c.source,c.op,c.value]
    }),[['crust','==',true],['off','==',true],['doorActive','==',false],['doorAngle','>=',80]])
  }
}

const write=process.argv[2]==='--write'
assert(process.argv.length===(write?3:2),'node reference-library/checks/library.mjs [--write]')
const codes=index.examples.map(e=>e.code)
const groups=[...new Set(codes.map(code=>code[0]))]
assert.equal(index.series,groups.join('+'))
assert.equal(index.baselines.E,'d93faec0c075d2f3a9ddc81960967a240e6f8d6d')
assert.equal(index.baselines.F,'f80911831f53735b18d1039a07f448e3e1729acc')
assert.equal(index.baseline,index.baselines.F)
checkInventory()
const registry=data('../workshop/contracts/registry.json').map(e=>e.id+'@'+e.version)
const references=new Map()
let bindings=0,parents=0,cases=0
const history=new Map(),byVariantAsset={}
function record(map,group,labels){
  if(!map.has(group))map.set(group,new Set())
  for(const key of labels)map.get(group).add(key)
}
function checkArt(level,layout){
  validate('Level',level)
  const models=[...new Set(layout.placements.map(p=>p.asset))].map(id=>{
    const {sha256,bytes,license}=assets.get(id)
    return {id,sha256,bytes,license}
  })
  validateArt({...layout,assets:withPartDigests(layout.placements,models)},level)
}
for(const entry of index.examples){
  const {code,id,seed,revision,verification}=entry
  const {level,layout}=lesson(entry)
  checkArt(level,layout)
  const {solution,inputs}=replay(verification,level)
  const uses=options(level),steps=replayOptions(code,solution,inputs)
  record(usesBySeries,code[0],uses)
  record(replaysBySeries,code[0],steps.keys())
  for(const label of uses)append(byUsage,label,code)
  for(const [label,row] of steps)append(byReplayUsage,label,row)
  references.set(code,authorReferences(level))
  const refs=references.get(code).map(r=>r.ref)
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
  const parentDir=join(library,id,'revisions')
  const revisions=existsSync(parentDir)?readdirSync(parentDir):[]
  assert.deepEqual(revisions.sort(),Array.from({length:revision-1},(_,i)=>String(i+1)).sort(),code+' 历史修订')
  if(revision>1)assert.deepEqual([entry.parentRevision,entry.parentDirectory],
    [revision-1,id+'/revisions/'+(revision-1)+'/'])
  for(let r=1;r<revision;r++){
    const dir=id+'/revisions/'+r+'/'
    const files={id,revision:r,seed,code,level:dir+'example/level.json',layout:dir+'example/layout.json',
      verification:{solution:dir+'verification/solution.json',cases:dir+'verification/acceptance.json'}}
    const parent=lesson(files)
    checkArt(parent.level,parent.layout)
    const previous=replay(files.verification,parent.level)
    history.set(code+'@'+r,{files,...parent})
    record(usesBySeries,code[0],options(parent.level))
    record(replaysBySeries,code[0],replayOptions(code,previous.solution,previous.inputs).keys())
    parents++
  }
  if(/^[DEF]/.test(code)){
    assert.deepEqual(entry.dependencyOnly,['pointer@1','solid@1'])
    assert.deepEqual([layout.navigation[0].id,layout.navigation[0].revision],[id,revision])
  }
  assert.deepEqual([layout.title,layout.task],[entry.title,entry.task])
  if(/^[EF]/.test(code))assert.deepEqual([level.scene.title,level.scene.task],[entry.title,entry.task])
  checkTeaching(entry,level)
  const expected=Object.fromEntries(inputs.cases.map(c=>[c.id,c.expected.settlements]))
  assert.equal(Object.keys(expected).length,inputs.cases.length)
  assert.deepEqual(expected,verification.expectedSettlements,code+' 结算次数')
  cases+=inputs.cases.length
  const guide=read(entry.guide)
  const covered=new Set()
  for(const row of [...entry.teaching,...verification.manual??[]]){
    assert(row.goal.trim()&&row.paths.length)
    for(const path of row.paths)follow(level,path)
    for(const name of row.cases??[])covered.add(name)
  }
  assert.deepEqual(covered,new Set(Object.keys(expected)),code+' 验收索引')
  for(const id of covered)assert(guide.includes('`'+id+'`'),code+' 教材缺少 '+id)
}

// Prior editions and supplemental copies must not inflate the playable roster.
const seen=new Set()
for(const e of index.variants){
  const key=e.code+'@'+e.revision,old=history.get(key)
  assert(old&&!seen.has(key),'旧版登记无效 '+key)
  seen.add(key)
  for(const [k,v] of Object.entries(old.files))assert.deepEqual(e[k],v,key+' '+k)
  assert.equal(e.title,old.layout.title)
  assert.deepEqual(e.capabilities.toSorted(),authorReferences(old.level).map(r=>r.ref).sort())
  const ids=[...new Set(old.layout.placements.map(p=>p.asset))]
  assert.deepEqual(e.models.toSorted(),ids.toSorted())
  for(const id of ids){
    const {source,license}=assets.get(id)
    const row=byVariantAsset[id]??={source,license,examples:[]}
    row.examples.push(key)
  }
}
const primary=Object.keys(byCapability).length
for(const s of index.supplements){
  const v=makeVariant(s.code)
  checkArt(v.level,v.layout)
  validate('Solution',v.solution,v.level)
  validate('Acceptance',v.acceptance,v.level)
  const parent=entries.get(s.base)
  references.set(s.code,authorReferences(v.level))
  const extra=references.get(s.code).map(e=>e.ref).filter(ref=>!parent.capabilities.includes(ref))
  assert.deepEqual(extra,[s.to],s.code+' 兼容能力')
  assert(read(s.guide).includes(s.code)&&read(s.guide).includes(s.to))
  append(byCapability,s.to,s.code)
}
assert.deepEqual(Object.keys(byCapability).sort(),registry.sort(),'缺少与注册表相符的实际案例')
const derived={byCapability,byUsage,byReplayUsage,byAsset,byPart,byVariantAsset}
if(!write)for(const [k,v] of Object.entries(derived))assert.deepEqual(index[k],v,k+' 与原生文件不匹配')

const apps=index.applications
for(const [key,pair] of Object.entries(apps.bySeries)){
  selectSeries(key)
  const dir=key.toLowerCase()+'-series/'
  assert.deepEqual(pair,{guide:dir+'README.md',checks:dir+'TESTING.md'})
  read(pair.guide);read(pair.checks);read(dir+'play.mjs')
}
assert.deepEqual(apps.bySeries.C,{guide:apps.guide,checks:apps.checks})
const modules={
  D1:{source:'d-series/radio.ts'},
  D2:{source:'d2-toaster/app/toast.ts',sample:'d-series/scene.ts',panel:'d-series/panel.ts'},
  D3:{source:'d-series/dispatch.ts',input:'d-series/port/pilot.ts',simulation:'d-series/port/shift.ts',
    camera:'d-series/port/view.ts',result:'d-series/port/hud.ts'},
  E1:{source:'e-series/plates.ts',scene:'e-series/scene.ts',art:'e-series/art/lights.ts',result:'e-series/app.ts'},
  E2:{source:'e-series/trigger.ts',scene:'e-series/scene.ts',art:'e-series/art/garden.ts',result:'e-series/app.ts'},
  E3:{source:'e-series/match.ts',scene:'e-series/scene.ts',art:'e-series/art/hockey.ts',result:'e-series/app.ts'},
  F1:{source:'f-series/panel.ts',scene:'f-series/scene.ts',art:'f-series/art/dispatch.ts',result:'f-series/app.ts'},
  F2:{source:'f-series/beads.ts',scene:'f-series/scene.ts',art:'f-series/art/beads.ts',panel:'f-series/panel.ts',result:'f-series/app.ts'},
  F3:{source:'f-series/panel.ts',scene:'f-series/scene.ts',art:'f-series/art/pizza.ts',result:'f-series/app.ts'}
}
for(const app of apps.examples){
  if(modules[app.code]){
    assert.deepEqual({guide:app.guide,checks:app.checks},apps.bySeries[app.code[0]])
    assert.deepEqual({source:app.source,...app.sources},modules[app.code])
    assert(app.scope.trim())
  }
  for(const path of [app.source,app.guide,app.checks,...Object.values(app.sources??{})].filter(Boolean))read(path)
}

const docs=['../README.md',...readdirSync(library,{recursive:true}).filter(path=>path.endsWith('.md'))]
const slug=s=>s.trim().toLowerCase().replace(/[^\p{L}\p{N} _-]/gu,'').replaceAll(' ','-')
for(const path of docs){
  for(const [,target] of read(path).matchAll(/\[[^\]]*\]\(([^)]+)\)/g)){
    if(/^https?:/.test(target))continue
    const [file,anchor]=target.split('#')
    const location=file?resolve(library,dirname(path),file):resolve(library,path)
    assert(existsSync(location),path+' 引用缺失 '+target)
    if(anchor&&location.endsWith('.md')){
      const headings=[...read(location).matchAll(/^#+ +(.+)$/gm)]
      assert(headings.some(([,title])=>slug(title)===anchor),path+' 标题缺失 '+target)
    }
  }
}
// Compare against earlier series and their parents, independently of item order or numbering gaps.
function first(map,series){
  const prior=new Set([...map].filter(([key])=>key<series).flatMap(([,v])=>[...v]))
  return [...map.get(series)].filter(label=>!prior.has(label)).sort()
}
const firstInD=first(usesBySeries,'D'),firstInE=first(usesBySeries,'E'),firstInF=first(usesBySeries,'F')
const firstReplayInD=first(replaysBySeries,'D'),firstReplayInE=first(replaysBySeries,'E'),firstReplayInF=first(replaysBySeries,'F')
assert.equal(firstInD.length,24)
assert.deepEqual(firstReplayInD,['click.view=back','down.anchor=center','down.anchor=rim'])
assert.deepEqual(firstInE,['select.boolean','select.shared','drag+press','input.activations',
  'wander+input.x','link.activate.when=stable','link.activate.multiWhen','drag.canPush.kinematic',
  'physics.pushable.noDrag','physics.rotations=Y','physics.translations=XZ'].sort())
assert.deepEqual(firstReplayInE,['click.repeat'])
const parts=Object.values(byPart).reduce((n,row)=>n+Object.keys(row).length,0)
assert.deepEqual(byAsset['cozy-animals/cute-bee@1'].examples,['A3','E2'])
assert.deepEqual(byAsset['nvidia-simready/fixture-switch-old-a01@1'].examples,['E1','F3'])
assert.deepEqual(byPart['cozy-home/thermostat@1'].dial.map(b=>b.object),['power','share','top','bottom'])
assert.deepEqual(byUsage['stable.released'],['D1','F3'])
assert.deepEqual(byUsage['stable.released.multiObject'],['F3'])
assert.deepEqual(byUsage['state.gte.deg'],['F3'])
assert.deepEqual([Object.keys(byUsage).length,Object.keys(byReplayUsage).length],[60,8])
assert.deepEqual(firstInF.sort(),['physics.translations=Z','drag.rail.X+Z','views.focus.object.keepAngles',
  'motion.finish.+x','physics.rotations=Z','click.eliminate.fixed','input.alive','any.all.at.swap',
  'rotate.steps','input.index','rotate.driver=link','link.drive','link.on.changed','link.on.released',
  'link.changed.when=stable','link.changed.multiWhen','stable.released.multiObject','state.gte.deg'].sort())
assert.deepEqual(firstReplayInF.sort(),['click.anchor=center','click.view=pan'])
const guide=read(index.capabilityGuide)
// Each capability row must point to a real use, including implied dependencies.
const rows=[...guide.matchAll(/^\| `([\w-]+@\d+)` \| ([^|]+)\|/gm)]
assert.deepEqual(rows.map(m=>m[1]).sort(),registry,'能力表须逐项对应注册表')
for(const [,id,cell] of rows){
  const code=cell.match(/^\[?([A-Z]\d+(?:-[a-z0-9]+)?)/)?.[1]
  const paths=[...cell.matchAll(/`(\/[^`]+)`/g)].map(m=>m[1])
  const actual=references.get(code)?.find(r=>r.ref===id)
  assert(paths.length&&paths.every(p=>actual?.paths.includes(p)),'能力表引用不匹配 '+id+' '+cell)
}
for(const label of [...firstInF,...firstReplayInF]){
  assert(guide.includes('`'+label+'`'),'能力对照表缺少 '+label)
}
const summary={examples:codes.length,parents,cases,primary,coverage:registry.length,models:Object.keys(byAsset).length,
  parts,bindings,uses:Object.keys(byUsage).length,replay:Object.keys(byReplayUsage).length}
const line=Object.values(summary).join(' | ')
assert(read('README.md').includes('| '+line+' |'),'总览的范围统计不符，期望 '+line)
if(write){
  writeFileSync(join(library,'case-index.json'),JSON.stringify({...index,...derived},null,2)+'\n')
}
console.log(summary)
