// Repository-only contract for the delivered author guides. Never execute shell text from a guide.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,readdirSync,lstatSync,existsSync} from 'node:fs'
import {posix,resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {authorFiles} from '../tools/release-catalog.mjs'
import {auditPublicFile} from '../tools/author-archive.mjs'
import {parsePlan} from '../tools/batch.mjs'
import {visualPlan,fitMaterials} from '../tools/visual-quality-plan.ts'
import {solveLayout} from '../tools/layout-solver.ts'
import {validate} from '../contracts/validate.ts'
import {validateArt} from '../contracts/art.ts'
import {partRecord,withPartDigests} from '../contracts/parts.ts'
import {selectModels} from '../../art-review/catalog/choose.mjs'
import {authorProvenance} from '../tools/project-assets/release.mjs'

const docs=['README.md','AGENTS.md',...('ASSETS CAPABILITIES EXPORT INTERACTION LAYOUT LEVEL-DESIGN '+
  'LEVEL-FORMAT LIMITATIONS PARTS QUICKSTART TESTING TRANSFER TROUBLESHOOTING VISUAL-QUALITY')
  .split(' ').map(n=>'docs/'+n+'.md')]
const localGuide=n=>!n.startsWith('node_modules/')&&!n.startsWith('licenses/')&&n.endsWith('.md')
const digest=b=>createHash('sha256').update(b).digest('hex')
const read=p=>readFileSync(p,'utf8').replaceAll('\r','')
const json=p=>JSON.parse(read(p))
const direct=new Set(['doctor','doctor --static','environment','environment --static',
  'list','capabilities','capabilities scene','capabilities rule','author search scene 取景',
  'author search "*" 受力','author search "*" 掉落','author search "*" 整物旋转',
  'author search object 摩擦','author inspect drag@1 stack@1 orbit@1',
  'assets doorbell','author parts cozy-home/doorbell@1','author parts nvidia-simready/appliance-radio-old-a01@1',
  'author assets 按钮 --action press@1','assets 旋钮 --action rotate','assets --drivable',
  'author list control','author search control 按压','author search control knob','author inspect drag@1 press@1',
  'author inspect press@1 slide@1 orbit@1','author inspect rotate@1 slide@1 press@1 link@1 state@1',
  'author search control 非等距','author search control 按键组','author search control 二次下压','author search control 再压一次弹起',
  'author search interaction 平移','author search interaction 聚焦','author search interaction 预设视角','author search interaction 恢复视角',
  'author search link 联动','author inspect press@1 toggle@1','author inspect link@1 state@1 indicator@1 signalAudio@1',
  'author search "*" 旋转视角','author inspect studio@1 orbit@1','author search "*" 开关',
  'author list behavior drag@1','author inspect drag@1 snap@1','assets 量勺','assets keyboard','assets 马克杯',
  'assets nvidia-simready','assets 给皂器','assets 按钮 --action press'])
// A standalone package has no outer inventory. Check the explicit error in
// that case. Never turn a guide example into a network-dependent test.
const searches=['assets 摄影三脚架 --workshop ..','assets 背景布支架 --workshop ..','assets 手机 --workshop ..','assets 闹钟 --workshop ..']
const intake=['asset add my-game@1 NW-1060 --workshop ..','asset add my-game@1 NW-1193 --workshop .. --optimize']
const scoped=['assets 支架 --project my-game@1','choose projects/my-game/selfcheck/choose.json --project my-game@1']
const rejects=new Set(['author search scene natural@1','author inspect art@1'])
// Deliberately explicit. Unknown examples have to acquire an owner and a check.
function classify(line){
  if(line==='node tools/level.mjs')return 'command-prefix'
  if(line==='node start.mjs')return 'player-site'
  if(line==='node tools/level.mjs help')return 'help'
  if(/^node (--version|-p "require\('\.\/package\.json'\)\.version")$/.test(line))return 'runtime'
  if(/^(?:export WORKSHOP_BROWSER_PATH=|\$env:WORKSHOP_BROWSER_PATH = )/.test(line))return 'local-path'
  assert(line.startsWith('node tools/level.mjs '),'unreviewed example '+line)
  const args=line.slice('node tools/level.mjs '.length)
  if(rejects.has(args))return 'expected-rejection'
  if(direct.has(args))return 'direct'
  if(searches.includes(args)||intake.includes(args)||scoped.includes(args))return 'project-assets'
  if(/^(?:diagnose my-game@1(?: --review)?|create my-game 42|(?:compose|draft|layout|inputs|cover|check|usage|verified|visual|views|review-art|export|revise|fit|preview) my-game@1)$/.test(args))return 'project'
  if(/^(?:author refs|validate Level) projects\/my-game\/data\/levels\/my-game\/1\/level\.json$/.test(args)||
    /^(?:choose projects\/my-game\/selfcheck\/choose|author assess projects\/my-game\/selfcheck\/design)\.json$/.test(args))return 'project-file'
  if(/^transfer (?:create GAME@1 \.\.\/inbox\/a\.json|(?:verify|receive) \.\.\/inbox\/a\.json HASH)$/.test(args)||
    /^batch (?:plan \.\.\/inbox\/plan\.json|(?:run|resume|status|feedback) \.\.\/inbox\/plan\.json PLANHASH \.\.\/results(?: 1)?)$/.test(args))return 'handoff'
  throw Error('unknown example '+line)
}

export function inspectGuides(get,names){
  const delivery=names.filter(localGuide).sort()
  assert.deepEqual(delivery,[...docs].sort(),'E_GUIDE_LIST')
  const graph={},examples=[],links=[],samples={},slugs={}
  for(const file of docs){
    const body=get(file)
    auditPublicFile(file,Buffer.from(body))
    graph[file]=[]
    slugs[file]=[...body.matchAll(/^#+ (.+)$/gm)].map(m=>m[1].trim().toLowerCase().replaceAll(' ','-'))
    for(const [,url] of body.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)){
      const [path,anchor]=url.split('#')
      const target=path?posix.join(posix.dirname(file),path):file
      assert(!target.startsWith('../')&&!posix.isAbsolute(target)&&names.includes(target),'E_GUIDE_LINK '+file+' '+url)
      graph[file].push(target)
      links.push({file,target,anchor})
    }
    for(const [,line] of body.matchAll(/\x60([^\x60\n]+)\x60/g)){
      if(line.startsWith('node '))examples.push({file,line,kind:classify(line),inline:true})
      if(line.startsWith('{'))(samples[file+'#inline']??=[]).push(JSON.parse(line))
    }
    for(const [,kind,block] of body.matchAll(/^\x60{3}([-\w]*)\n([\s\S]*?)^\x60{3}$/gm)){
      if(kind==='json')(samples[file]??=[]).push(JSON.parse(block))
      else {
        assert(['sh','powershell'].includes(kind),'untested language '+kind)
        for(const line of block.split('\n').map(v=>v.trim()).filter(Boolean))
          examples.push({file,line,kind:classify(line)})
      }
    }
    assert.equal((body.match(/^\x60{3}/gm)??[]).length,2*[...body.matchAll(/^\x60{3}([-\w]*)\n([\s\S]*?)^\x60{3}$/gm)].length,'E_GUIDE_FENCE '+file)
  }
  for(const {file,target,anchor} of links)if(anchor)
    assert(slugs[target]?.includes(anchor),'E_GUIDE_ANCHOR '+file+' '+anchor)
  const routes=[]
  for(const start of ['README.md','AGENTS.md']){
    const initial=get(start)
    for(const term of ['list','environment','projects/','--static','capabilities scene','修订'])
      assert(initial.includes(term),start+' missing '+term)
    for(const [to,terms] of [
      ['QUICKSTART',['doctor','environment','graphicsReady','create','inputs','cover','verified','export']],
      ['TRANSFER',['--static','transfer create','transfer verify','transfer receive','同名','待验']],
      ['QUICKSTART',['revise','layout-plan','budget.json','父版','重做']]
    ]){
      const end='docs/'+to+'.md'
      const via=graph[start].find(f=>graph[f]?.includes(end))
      const route=graph[start].includes(end)?[start,end]:[start,via,end]
      assert(route.every(Boolean),'E_GUIDE_ROUTE '+start+' '+end)
      for(const term of terms)assert(get(end).includes(term),end+' missing '+term)
      routes.push({route,terms})
    }
  }
  const refs=get('docs/CAPABILITIES.md').split('\n').filter(l=>/^\| [a-z]+ \|/.test(l))
    .flatMap(l=>l.split('|')[2].trim().split('、').map(id=>l.split('|')[1].trim()+'/'+id+'@1'))
  const registry=JSON.parse(get('runtime/contracts/registry.json'))
  assert.equal(registry.length,38)
  assert.deepEqual(refs.sort(),registry.map(c=>c.category+'/'+c.id+'@'+c.version).sort(),'E_GUIDE_CAPABILITIES')
  assert.equal(examples.filter(x=>x.kind==='expected-rejection').length,2)
  assert.deepEqual(Object.fromEntries(Object.entries(samples).map(([k,v])=>[k,v.length])),{
    'docs/ASSETS.md':2,'docs/LAYOUT.md#inline':6,'docs/LEVEL-FORMAT.md':4,'docs/LEVEL-FORMAT.md#inline':1,
    'docs/PARTS.md':8,'docs/TRANSFER.md':1,'docs/VISUAL-QUALITY.md':3,'docs/VISUAL-QUALITY.md#inline':4
  },'unreviewed JSON example')
  return {routes,links,examples,samples,documents:delivery,capabilities:refs}
}

// The guide specifies the roles in prose. Keep this layout independent of
// the JSON fragments so a typo in a control or view cannot bind itself.
function verifyArt(level,catalogue,bindings){
  const placements=bindings.map(p=>({...p,position:[0,0,0],extent:1,yaw:0,pivot:'base'}))
  const assets=catalogue.assets.filter(a=>placements.some(p=>p.asset===a.id))
    .map(({id,sha256,bytes,license})=>({id,sha256,bytes,license}))
  validateArt({schemaVersion:1,title:'Guide',task:'Check controls',credit:'Guide',
    palette:{sky:'#ffffff',base:'#eeeeee',accent:'#000000'},navigation:[{label:'Guide',revision:1}],
    placements,assets:withPartDigests(placements,assets)},level)
}

export function verifySnippets(samples,assets){
  const level=json('../qa/fixtures/levels/lab/1/level.json')
  const [scene,orbit,drag,rule]=samples['docs/LEVEL-FORMAT.md']
  level.scene=scene
  const item=level.objects.find(o=>o.id==='orb')
  item.physics.lockRotation=false
  item.behaviors=[drag]
  level.winCondition={...rule,target:item.id}
  validate('Level',level)
  const probe=structuredClone(level)
  probe.scene.art='art@1'
  const [button,dial,transport,slider,timer,choice,graph,state]=samples['docs/PARTS.md']
  probe.objects.find(o=>o.id==='orb').controls=button.controls
  validate('Level',probe)
  probe.objects.find(o=>o.id==='orb').id='panel'
  Object.assign(probe,graph,{winCondition:state})
  validate('Level',probe)
  const bell='cozy-home/doorbell@1'
  verifyArt(probe,assets,[{bind:'panel',asset:bell,partBindings:{actuator:'upper'}}])
  const body={id:'device',prefab:'box@1',physics:{type:'fixed'},position:[0,0,0],controls:[dial,...slider.controls]}
  const bench={...level,scene:{...level.scene,art:'art@1',orbit},objects:[body],...timer,
    winCondition:{...rule,target:body.id}}
  const bindings=[{bind:body.id,asset:'nvidia-simready/appliance-toaster-a01@1',
    partBindings:{browning:'dial',handle:'lever',abort:'cancel'}}]
  validate('Level',bench)
  const steps=samples['docs/LEVEL-FORMAT.md#inline']
  assert.equal(steps[0].view,'detail')
  validate('Solution',{schemaVersion:1,levelId:bench.id,revision:bench.revision,seed:bench.seed,
    timeoutMs:5000,steps},bench)
  assert.deepEqual(dial.stops.map(s=>s.value),[5,4,3,2,1])
  assert.equal(slider.controls[0].latch.completeSignal,timer.signals.find(s=>s.kind==='stable').id)
  // The press-group examples omit the controls. Each key needs its own
  // calibrated stroke, including the radio's nonzero rest positions.
  for(const [bind,group,asset,partBindings] of [
    ['deck',transport,'nvidia-simready/appliance-radio-old-a01@1',
      {play:'button4',rec:'button2',stop:'button5',pause:'button1'}],
    ['panel',choice,bell,{a:'upper',b:'lower'}]
  ]){
    const {parts}=partRecord(asset)
    const controls=Object.entries(partBindings).map(([id,partId])=>{
      const {rest,pressed}=parts.find(p=>p.partId===partId).endpoints
      return {id,part:id,type:'press',min:Math.min(rest,pressed),max:Math.max(rest,pressed),initial:rest,pressed}
    })
    bindings.push({bind,asset,partBindings})
    bench.objects.push({...body,id:bind,controls,...group})
    validate('Level',bench)
  }
  verifyArt(bench,assets,bindings)
  assert.deepEqual(transport.pressGroups[0].modes.find(mode=>mode.key==='rec').also,['play'])
  assert.deepEqual(choice.pressGroups[0].modes.map(m=>[m.key,m.repeat]),[['a','release'],['b','release']])
  const [fit,tripod,plan]=samples['docs/VISUAL-QUALITY.md']
  assert(fitMaterials(assets,fit).candidates.length)
  // Keep examples executable offline, including the two distinct reasons a
  // quoted plan can fail. Live package QA verifies these figures separately.
  const [ordinary,project]=samples['docs/ASSETS.md']
  const example=(id,bytes,size,triangles)=>{
    const row=JSON.parse(authorProvenance).find(p=>p.id==='project/'+id+'@1')
    assert(row&&row.license==='CC-BY-4.0'&&row.bytes===bytes)
    return {...row,tags:[id],roles:['prop'],size,style:'unclassified',triangles}
  }
  const models=[example('nw-1060',2104220,[3.75,2.76,1.49],1000),
    example('nw-1193',8015660,[.3182564,.3237045,.2803544],31572)]
  assert(project.slots.every(s=>s.exact===true)&&!('style' in project)&&!('pack' in project))
  const selection=selectModels(project,models)
  assert.equal(selection.bytes,10119880)
  assert.deepEqual(selection.placements.map(p=>[p.asset,p.bind]),[[models[0].id,undefined],[models[1].id,'tripod']])
  assert.throws(()=>selectModels({...project,maxBytes:ordinary.maxBytes},models),/E_BUDGET/)
  assert.throws(()=>selectModels({...project,style:'realistic'},models),/E_NO_MATCH/)
  // The source player intentionally lacks author-only identities. Check the
  // released identity above and the three-axis fit independently here.
  assert(tripod.exact===true&&!tripod.style&&tripod.category===models[1].id&&
    tripod.maxBytes>=models[1].bytes&&tripod.tolerance>0&&tripod.tolerance<=.06&&!tripod.yaw)
  const scale=selection.placements[1].extent/Math.max(...models[1].size)
  for(const [i,axis] of models[1].size.entries()){
    const size=axis*scale
    assert(size<=tripod.space[i]&&Math.abs(size/tripod.size[i]-1)<=tripod.tolerance,'E_GUIDE_FIT')
  }
  assert.equal(visualPlan({id:'my-game',revision:1},plan).stage,'sample')
  const [part,spacing,joint,exception]=samples['docs/VISUAL-QUALITY.md#inline']
  const extended=structuredClone(plan)
  Object.assign(extended.samples[0],{parts:[part],spacing:[spacing],joints:[joint],exceptions:[exception]})
  visualPlan({id:'my-game',revision:1},extended)
  const layout=structuredClone(level)
  for(const id of ['a','b','c','d']){
    layout.objects.push({...structuredClone(layout.objects[0]),id,size:id==='d'?[7,1,1]:[1,1,1]})
  }
  layout.zones.push({...layout.zones[0],id:'inner'})
  const rules=samples['docs/LAYOUT.md#inline']
  assert.deepEqual(rules.map(c=>c.type),['ground','rest','align','relative','distribute','inside'])
  for(const constraint of rules)solveLayout(layout,{constraints:[constraint]})
  const batch=samples['docs/TRANSFER.md'][0]
  assert.equal(batch.items[0].sha256,'HASH')
  parsePlan(Buffer.from(JSON.stringify(batch).replace('"HASH"','"'+('b'.repeat(64))+'"')))
  return level
}

export function publicSource(p){
  if(p==='runtime/contracts/registry.json')return read('contracts/registry.json')
  return read(authorFiles[p])
}
export const publicNames=[...Object.keys(authorFiles),'runtime/contracts/registry.json','runtime/catalog/assets.json',
  ...readdirSync('contracts').filter(n=>n.endsWith('.schema.json')).map(n=>'runtime/contracts/'+n)]

function inventory(root){
  const names=[]
  const dive=rel=>{
    for(const name of readdirSync(join(root,rel))){
      const p=rel?rel+'/'+name:name
      const stat=lstatSync(join(root,p))
      if(stat.isDirectory())dive(p)
      else{
        assert(stat.isFile()&&stat.nlink===1,'E_PATH '+p)
        names.push(p)
      }
    }
  }
  dive('')
  return names.sort()
}

// Run only on a **fresh**, already authenticated extraction. The fixed command
// list is maintained here. Markdown supplies data, never executable input.
export function exercise(root,out,fingerprint){
  assert(/^[\da-f]{64}$/.test(fingerprint))
  assert(!existsSync(out))
  const bytes=n=>readFileSync(join(root,n))
  const list=bytes('CONTENTS.sha256')
  assert.equal(digest(list),fingerprint)
  const files=list.toString().trimEnd().split('\n').map(line=>line.slice(66))
  const original=inventory(root)
  assert.deepEqual(original,[...files,'CONTENTS.sha256'].sort())
  assert.equal(list.toString(),files.map(f=>digest(bytes(f))+'  '+f+'\n').join(''))
  const get=n=>read(join(root,n))
  const report=inspectGuides(get,files)
  const calls=report.calls=[]
  report.contents=fingerprint
  function run(args,code=0,pattern=null,tool='level'){
    const child=spawnSync(process.execPath,['tools/'+tool+'.mjs',...args],{cwd:root,timeout:180000,
      maxBuffer:32*1024*1024,encoding:'utf8',env:{...process.env,NODE_OPTIONS:'',NODE_PATH:''}})
    if(child.error)throw child.error
    const {status,stdout,stderr}=child
    calls.push({tool,args,code,status,stdout,stderr})
    console.log(calls.length,tool,args.slice(0,2).join(' '),status)
    assert.equal(status,code,(stderr+stdout).slice(-600))
    if(pattern)assert.match(stderr+stdout,pattern)
    if(args[0]==='help'||args[0]==='validate')return stdout
    return stdout.trim()?JSON.parse(stdout):null
  }
  try{
    for(const f of docs)assert.deepEqual(bytes(f),readFileSync(authorFiles[f]),'wrong document '+f)
    const level=verifySnippets(report.samples,JSON.parse(get('runtime/catalog/assets.json')))
    assert.match(run(['help']),/diagnose/)
    assert.deepEqual(run(['list']),[])
    assert.equal(run(['environment','--static']).graphics,'pending')
    run(['doctor','--static'])
    for(const args of direct){
      if(/^(doctor|list|environment)\b/.test(args))continue
      const data=run(args.replace('"*"','*').split(' '))
      if(args.startsWith('author parts ')){
        assert.equal(data.status,'verified')
        assert.deepEqual(data.installed,['press@1','toggle@1','rotate@1','slide@1','hinge@1'])
        assert.equal(data.asset,args.split(' ')[2])
        assert(data.parts.some(p=>p.status==='verified'&&p.supports.includes('press@1')))
      }
      if(data?.results)assert(data.results.length,args)
      else if(Array.isArray(data))assert(data.length,args)
    }
    for(const args of rejects)run(args.split(' '),1,/E_CAPABILITY/)
    const first=run(['create','my-game','42'])
    const project=join(root,'projects/my-game'),self=join(project,'selfcheck')
    assert.equal(first.key,'my-game@1')
    const save=(n,v)=>writeFileSync(n,JSON.stringify(v)+'\n',{flag:'wx'})
    save(join(self,'choose.json'),report.samples['docs/ASSETS.md'][0])
    save(join(self,'my-game@1.fit.json'),report.samples['docs/VISUAL-QUALITY.md'][0])
    const choice=run(['choose','projects/my-game/selfcheck/choose.json'])
    assert(choice.bytes>0)
    const full=existsSync(join(root,'../art-resources/catalog.json'))
    for(const [index,args] of searches.entries()){
      if(!full)run(args.split(' '),1,/E_WORKSHOP/)
      else {
        const query=args.split(' '),rows=[]
        let page=run(query)
        const total=page.matched
        for(;;){
          rows.push(...page.results)
          if(!page.nextPage)break
          assert(page.nextPage>page.page&&rows.length<total)
          page=run([...query,'--page',String(page.nextPage)])
        }
        assert.equal(rows.length,total)
        if(query[1]==='闹钟'){
          assert.equal(rows.find(r=>r.id==='NW-1098')?.asset,'neoworld-10k/nw-1098@1')
          continue
        }
        if(query[1]==='手机'){
          const phone=rows.find(r=>r.id==='NW-0365'),flip=rows.find(r=>r.id==='NW-0351')
          assert.equal(phone.asset,'neoworld-10k/nw-0365@1')
          assert(!phone.add&&!phone.drivable.length)
          assert(flip.add&&flip.route==='original'&&!flip.asset&&!flip.drivable.length)
          continue
        }
        for(const [id,route] of (index?[['NW-1060','original']]:[['NW-1193','optimize'],['NW-1194','needs-optimization']])){
          const item=rows.find(r=>r.id===id)
          assert(item&&item.route===route&&item.asset===null&&item.drivable.length===0)
          assert.equal(!!item.add,route!=='needs-optimization')
        }
      }
    }
    for(const args of intake)run([...args.split(' '),'--offline'],1,full?/E_OFFLINE/:/E_WORKSHOP/)
    assert.equal(run(scoped[0].split(' ')).projectMatches,0)
    assert.deepEqual(run(scoped[1].split(' ')),choice)
    const invalid=['assets','--action','unsupported@77']
    assert.equal(run(invalid).code,'E_ACTION_UNAVAILABLE')
    for(const flags of [['--project',first.key],...(full?[['--workshop','..']]:[])]){
      run([...invalid,...flags],1,/E_ACTION_UNAVAILABLE/)
      const empty=run(['assets','__absent_workshop_example__',...flags])
      assert.equal(empty.matched,0)
      assert.deepEqual(empty.results,[])
      assert(!('code' in empty)&&!('status' in empty))
    }
    save(join(self,'external.json'),report.samples['docs/ASSETS.md'][1])
    run(['choose','projects/my-game/selfcheck/external.json','--project',first.key],1,/E_NO_MATCH/)
    assert(run(['fit',first.key]).candidates.length)
    save(join(self,'fragment.json'),level)
    assert.equal(run(['validate','Level','projects/my-game/selfcheck/fragment.json']).trim(),
      'Level OK projects/my-game/selfcheck/fragment.json')
    const before=digest(bytes(first.path.replaceAll('\\','/')+'/level.json'))
    for(const number of [2,3])assert.equal(run(['revise',first.key]).key,'my-game@'+number)
    assert.equal(digest(bytes(first.path.replaceAll('\\','/')+'/level.json')),before)
    assert.deepEqual(json(join(self,'my-game@3.fit.json')),json(join(self,'my-game@1.fit.json')))
    const packed=run(['contract'],0,null,'pack')
    assert.deepEqual(inventory(packed.directory),original,'E_REPACK_CONTENTS')
    for(const f of original)assert(readFileSync(join(packed.directory,f)).equals(bytes(f)),f)
    report.repacked=original.length
    const doc=join(root,'docs','LEVEL-FORMAT.md'),prior=readFileSync(doc)
    try{
      writeFileSync(doc,Buffer.concat([prior,Buffer.from('changed')]))
      run(['invalid'],1,/E_INTEGRITY/,'pack')
      assert(!existsSync(join(root,'bundles','invalid')))
    }finally{writeFileSync(doc,prior)}
    assert.deepEqual(readFileSync(doc),prior)
    report.ok=true
  }finally{writeFileSync(out,JSON.stringify(report,null,2)+'\n',{flag:'wx'})}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  assert.equal(process.argv.length,5,'node --import tsx experiments/author-docs.mjs <fresh-kit> <new.json> <trusted CONTENTS.sha256 digest>')
  exercise(resolve(process.argv[2]),resolve(process.argv[3]),process.argv[4])
}
