// Run from the development checkout against a newly unpacked kit. All CLI
// calls are read-only. Only the external choose plans use a new .cache dir.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,realpathSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'

assert.equal(process.argv.length,3,'node qa/author/asset-discovery.mjs <unpacked-author-kit>')
const kit=realpathSync.native(process.argv[2]),repo=resolve(import.meta.dirname,'../..')
const workshop=join(repo,'workshop'),catalog=join(repo,'art-review','catalog')
const digest=file=>createHash('sha256').update(readFileSync(file)).digest('hex')
const eq=assert.deepStrictEqual
const counts={source:0,package:0}
function command(source,args,exit=0,reason){
  const cmd=source?['--import','tsx','contracts/author.ts',...args]:['tools/level.mjs',...args]
  const env={...process.env,NODE_OPTIONS:'',NODE_PATH:''}
  delete env.CATALOG
  delete env.LEVELS
  const run=spawnSync(process.execPath,cmd,{cwd:source?workshop:kit,env,encoding:'utf8',
    timeout:60000,maxBuffer:8*1024*1024,windowsHide:true})
  if(run.error)throw run.error
  const label=cmd.join(' ')
  eq(run.status,exit,label+'\n'+run.stderr.slice(0,500))
  counts[source?'source':'package']++
  if(reason){
    assert.match(run.stderr,reason,label)
    eq(run.stdout.trim(),'',label+' returned a substituted choice')
    return
  }
  return JSON.parse(run.stdout)
}

// Keep the expected model/action relationships independent of search and
// of the generated part list. A wrong surface on a correct model must fail.
const sim='nvidia-simready/',thermostat='cozy-home/thermostat@1',bell='cozy-home/doorbell@1'
const toaster=sim+'appliance-toaster-a01@1',radio=sim+'appliance-radio-old-a01@1'
const oven='cozy-home/oven@1',kettle=sim+'kitchenware-kettle-x01@1'
const numbered=(prefix,n)=>Array.from({length:n},(_,i)=>prefix+(i+1))
const actions={
  press:{[bell]:['upper','lower'],'cozy-home/spray-bottle@1':['trigger'],'cozy-bathroom/pump-bottle@1':['pumpHead'],
    [sim+'cleaning-soapdispenser-d01@1']:['pump'],[sim+'cleaning-soapdispenser-e01@1']:['pump'],
    [radio]:numbered('button',6),[toaster]:['cancel']},
  rotate:{[thermostat]:['dial'],[toaster]:['dial'],[radio]:[...numbered('knob',6),'antenna',...numbered('switch',3)]},
  slide:{[radio]:['door'],[toaster]:['lever']},
  toggle:{[bell]:['upper','lower'],[radio]:numbered('switch',3),[sim+'fixture-switch-old-a01@1']:['rocker'],[kettle]:['power']},
  hinge:{[oven]:['door'],[radio]:['handle'],[kettle]:['lid']}
}
const expected=new Map()
for(const [name,models] of Object.entries(actions))for(const [id,parts] of Object.entries(models)){
  for(const part of parts){
    const key=id+'/'+part
    if(!expected.has(key))expected.set(key,[])
    expected.get(key).push(name+'@1')
  }
}
const entries=result=>result.results.flatMap(r=>r.parts.map(p=>r.id+'/'+p.partId)).sort()
const names=result=>result.results.map(r=>r.id).sort()
const get=(result,id)=>result.results.find(r=>r.id===id)
const partIds=(result,id)=>get(result,id).parts.map(p=>p.partId).sort()
function assets(...args){
  const original=command(true,['assets',...args])
  const actual=command(false,['author','assets',...args])
  // The two CLI environments have different executable prefixes.
  const projection=(page,prefix)=>page.results.map(({partsCommand,...row})=>{
    eq(partsCommand,prefix+'author parts '+row.id)
    return row
  })
  eq(projection(actual,'node tools/level.mjs '),projection(original,''),'source/kit result mismatch '+args)
  for(const key of ['term','matched','restricted','status','code','action','drivable','partCount','drivableCount']){
    eq(actual[key],original[key],key+' '+args)
  }
  for(const row of actual.results){
    assert(Array.isArray(row.via)&&row.via.length&&row.via.every(v=>typeof v==='string'&&v))
    eq(row.choose,{keywords:[row.id],exact:true})
    for(const p of row.parts){
      if(p.state!=='drivable'){
        eq(p.actions,[],'non-drivable part suggests an action')
        continue
      }
      const allowed=expected.get(row.id+'/'+p.partId)
      assert(allowed&&p.actions.length&&p.actions.every(a=>allowed.includes(a)),'unapproved action '+row.id+'/'+p.partId)
      eq([p.status,p.access],['verified','drive'])
      if(actual.action)assert(p.actions.includes(actual.action))
    }
  }
  return actual
}

function checkParts(row){
  const id=row.id
  const full=command(false,['author','parts',id])
  eq(full,command(true,['parts',id]),'part data for '+id)
  eq([full.asset,full.status,full.bytes,full.sha256],[id,'verified',row.bytes,row.sha256])
  for(const p of row.parts){
    const part=full.parts.find(x=>x.partId===p.partId)
    eq([p.status,p.access,p.unit,p.range],[part.status,part.access,part.joint.unit,part.joint.range])
    eq(p.actions.slice().sort(),part.supports.filter(s=>full.installed.includes(s)).sort())
    const profiles=full.profiles?.filter(x=>x.partId===p.partId)??[]
    eq(p.profiles.map(x=>x.id).sort(),profiles.map(x=>x.id).sort())
    for(const detail of p.profiles){
      const profile=profiles.find(x=>x.id===detail.id)
      eq([detail.label,detail.range,detail.anchors.slice().sort(),detail.stops],
        [profile.label,profile.range,Object.keys(profile.anchors).sort(),profile.stops])
    }
  }
}

function choose(row){
  const cache=join(repo,'.cache')
  mkdirSync(cache,{recursive:true})
  const dir=mkdtempSync(join(cache,'asset-discovery-'))
  function plan(file,query,maxBytes){
    const path=join(dir,file+'.json')
    const data={maxBytes,slots:[{...query,position:[0,0,0],extent:1,bind:'device'}]}
    writeFileSync(path,JSON.stringify(data)+'\n',{flag:'wx'})
    return ['choose',path]
  }
  eq([row.id,row.bytes],[thermostat,320072])
  const picked=command(false,plan('exact',row.choose,row.bytes))
  eq(picked.bytes,row.bytes)
  eq(picked.placements.map(p=>[p.asset,p.bind]),[[row.id,'device']])
  eq(picked.items.map(p=>[p.id,p.sha256,p.license]),[[row.id,row.sha256,row.license]])
  eq(picked.matches.map(p=>[p.asset,p.partial]),[[row.id,[]]])
  command(false,plan('over-budget',row.choose,row.bytes-1),1,/Error: E_BUDGET cozy-home\/thermostat@1/)
  command(false,plan('wrong-version',{...row.choose,keywords:['cozy-home/thermostat@2']},row.bytes),1,
    /Error: E_NO_MATCH cozy-home\/thermostat@2/)
  return dir
}

// A pristine archive need not contain a projects folder. Calling list
// would create it, so inspect the actual directory before and after.
function identity(){
  const projects=join(kit,'projects')
  if(existsSync(projects))eq(readdirSync(projects),[],'expected an empty author kit')
  return {files:readdirSync(kit).sort(),manifest:digest(join(kit,'runtime-manifest.json'))}
}
const before=identity()
// The distribution is a reviewed subset with its own pinned additions.
// Compare the two byte identities separately, then compare every common row.
const read=file=>JSON.parse(readFileSync(file))
const shipped=join(kit,'runtime/catalog/assets.json'),sourceCatalog=join(catalog,'assets.json')
eq(digest(shipped),read(join(workshop,'tools/author-pins.json'))['assets.json'])
eq(digest(sourceCatalog),read(join(workshop,'tools/intake-pins.json'))['assets.json'])
const original=new Map(read(sourceCatalog).assets.map(r=>[r.id,r]))
const shared=read(shipped).assets.filter(r=>original.has(r.id))
eq([original.size,shared.length],[515,45])
for(const row of shared)eq(row,original.get(row.id),row.id)
for(const source of [true,false]){
  const controls=command(source,[...(source?[]:['author']),'search','control','rotate@1'])
  eq(controls.results.find(r=>r.id==='rotate'&&r.version===1)?.assetsCommand,
    (source?'':'node tools/level.mjs ')+'author assets --action rotate@1')
}
const all=assets('--drivable')
eq([all.drivable,all.matched,all.partCount,all.drivableCount],[true,11,32,32])
eq(entries(all),[...expected.keys()].sort())
for(const row of all.results){
  eq(row.state,'drivable')
  for(const p of row.parts)eq(p.actions.slice().sort(),expected.get(row.id+'/'+p.partId).slice().sort())
}
for(const [name,models] of Object.entries(actions)){
  const result=assets('--action',name+'@1')
  eq(result.action,name+'@1')
  eq(names(result),Object.keys(models).sort())
  for(const [id,parts] of Object.entries(models))eq(partIds(result,id),parts.slice().sort())
}
const press=assets('--action','press')
eq(press.action,'press@1')
eq(press.results,assets('--action','按压').results)
eq(press,command(false,['assets','--action','press']))
const buttons=assets('按钮'),knobs=assets('旋钮'),lever=assets('压杆')
eq([buttons,knobs,lever].map(r=>[r.matched,r.partCount,r.drivableCount]),[[3,9,9],[3,8,8],[1,1,1]])
eq(partIds(buttons,bell),['lower','upper'])
eq(partIds(buttons,radio),numbered('button',6))
eq(partIds(buttons,toaster),['cancel'])
eq(partIds(lever,toaster),['lever'])
eq(names(knobs),[radio,thermostat,toaster].sort())
eq(partIds(knobs,radio),numbered('knob',6))
eq(partIds(knobs,thermostat),['dial'])
eq(partIds(knobs,toaster),['dial'])
eq(knobs,command(false,['assets','旋钮']))
const model=assets('恒温器','--action','rotate','--drivable')
eq([model.drivable,model.action],[true,'rotate@1'])
eq(entries(model),[thermostat+'/dial'])
eq(entries(assets('收音机 旋钮')),numbered(radio+'/knob',6))
const banana=sim+'food-produce-banana-r01@1'
const bananas=assets(banana)
eq(names(command(true,['assets','香蕉'])),['cozy-home/banana@1',banana])
eq(names(command(false,['assets','香蕉'])),[banana])
assert(bananas.matched>0&&bananas.results.every(r=>r.state==='decorative'&&!r.parts.length))
for(const [id,blocked] of [[oven,{glass:'readOnly',drawer:'pending'}],[radio,{screen:'readOnly',monitor:'readOnly',manipulator:'pending'}]]){
  const row=get(assets(id),id)
  for(const [part,state] of Object.entries(blocked))eq(row.parts.find(p=>p.partId===part)?.state,state)
}
for(const [args,code] of [
  [['旋钮','--action','press'],'E_NO_MATCHING_PART'],
  [['托架','--action','rotate'],'E_NO_MATCHING_PART'],
  [['铰链','--action','toggle'],'E_NO_MATCHING_PART'],
  [[banana,'--drivable'],'E_NO_MATCHING_PART'],
  [['拆卸'],'E_ACTION_UNAVAILABLE'],
  [['--action','拆卸'],'E_ACTION_UNAVAILABLE'],
  [['--action','press@99'],'E_ACTION_UNAVAILABLE'],
  [['unknown-asset-for-independent-test'],'E_ASSET_MISSING']
]){
  const result=assets(...args)
  eq([result.code,result.results],[code,[]],args.join(' '))
}
for(const id of [thermostat,radio,toaster])checkParts(get(all,id))
const unavailable=command(false,['author','parts',sim+'food-produce-banana-r01@1'],1)
eq([unavailable.status,unavailable.code,unavailable.parts],['pending','E_PART_PENDING',[]])
const plans=choose(get(model,thermostat))
eq(identity(),before,'author directory changed')
console.log(JSON.stringify({ok:true,manifest:before.manifest,commands:counts,models:all.matched,
  drivable:all.drivableCount,actions:Object.keys(actions),projects:0,plans},null,2))
