// Local rehearsal only. Do not use the author fixture as independent evidence.
// No release ZIP, formal decision, external approval database or WSL is needed.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync,existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,writeFileSync } from 'node:fs'
import { dirname,join,resolve } from 'node:path'
import { root,sha } from '../../scripts/paths.mjs'

const workshop = resolve(root,'workshop')
const scratch = join(workshop,'.cache')
mkdirSync(scratch,{recursive:true})
const output = mkdtempSync(join(scratch,'handoff-'))
const journal = {purpose:'rehearsal',independent:false,commands:[],checks:{}}
console.log('Rehearsal',output)
const read = file => JSON.parse(readFileSync(file,'utf8'))
const save = (file,value) => writeFileSync(file,JSON.stringify(value,null,2)+'\n',{flag:'wx'})
const copy = (src,dest) => cpSync(src,dest,{recursive:true,force:false,errorOnExist:true})
function run(cwd,args,{negative,hash}={}){
  const env={...process.env, NODE_PATH:'',NODE_OPTIONS:'',SHOWCASE:'0'}
  for(const key of ['WORKSHOP_APPROVED_ORIGIN','WORKSHOP_KIT_HASH','CATALOG','LEVELS','KIT_HASH','OPERATOR_TRIAL'])delete env[key]
  if(hash)env.WORKSHOP_KIT_HASH=hash
  const index=String(journal.commands.length+1).padStart(2,'0')
  const result=spawnSync(process.execPath,args,{cwd,env,encoding:'utf8',stdio:['ignore','pipe','pipe'],
    windowsHide:true,maxBuffer:32*1024*1024,timeout:600000})
  if(result.error)throw result.error
  const {status,stdout,stderr}=result
  const log=index+'.json'
  save(join(output,log),{cwd,args,status,stdout,stderr})
  journal.commands.push({index,entry:args[0],log,status,negative:negative?.source})
  console.log(index,args.slice(0,3).join(' '),status)
  const why=(stdout+'\n'+stderr).slice(-2200)
  if(negative){
    assert.equal(status,1,why)
    assert.match(why,negative)
  }else assert.equal(status,0,why)
  return stdout.trim()
}
const call=(...args)=>run(workshop,args)
function empty(dir){mkdirSync(dir,{recursive:true});assert.deepEqual(readdirSync(dir),[]);return dir}
function author(kit,work,hash){
  const command=join(kit,'author-run.mjs')
  const step=(...args)=>run(work,[command,...args],{hash})
  const wrong=empty(work+'-wrong-pin')
  run(wrong,[command,'preflight','--static'],{hash:'0'.repeat(64),negative:/E_HASH/})
  const check=JSON.parse(step('preflight'))
  assert.match(check.browserVersion,/^\d+\.\d+\./,'no graphical preflight')
  assert.equal(check.kitHash,hash)
  return step
}

function operator(){
  const base=call('tools/operator-kit.mjs').split(/\r?\n/)[0]
  const op=(...args)=>JSON.parse(run(base,['tools/workshop.mjs',...args]))
  const input='public/levels/lab/1',dest='data/levels/lab/1',archive='selfcheck/levels/lab/1'
  assert(op('list','object','书本').some(r=>r.id==='book'))
  const init=op('init','--from',input,'--out',dest)
  assert.equal(op('validate','--dir',dest).hash,init.hash)
  assert.equal(op('restore','--from',dest,'--out',archive).hash,init.hash)
  assert(op('diff','--from',input,'--to',archive).equal)
  run(base,['tools/workshop.mjs','init','--from',input,'--out',dest],{negative:/E_EXISTS/})
  assert(!existsSync(join(base,'public/levels/gallery')))
  const legacy=call('tools/handoff.mjs').split(/\r?\n/)[0]
  const receipt=read(join(legacy,'receipt.json'))
  assert(receipt.readOnly&&receipt.positive.includes('byte comparison')&&receipt.denied.length===4)
  journal.checks.A07={base,hash:init.hash,legacy,receipt}
}

function e03(){
  const kit=join(output,'e03'),work=empty(join(output,'e03-out'))
  const meta=JSON.parse(call('tools/kit-pack.mjs',kit))
  assert.equal(read(join(kit,'kit.json')).scope,'E03')
  assert.deepEqual(readdirSync(join(kit,'sources')).sort(),['gallery','lab'])
  const guide=readFileSync(join(kit,'DELIVERY.md'),'utf8')
  for(const heading of ['## 操作员','## 每次提交'])assert(guide.includes(heading))
  assert(!guide.includes('## 兼容旧版'))
  const step=author(kit,work,meta.digest)
  const results=[]
  for(const [key,count] of [['lab@1',8],['gallery@1',4]]){
    const {dir}=JSON.parse(step('source',key))
    if(key==='gallery@1'){
      step('compose','data/levels/gallery/1')
      step('compose','data/levels/gallery/1','--check')
    }
    const draft=JSON.parse(step('draft',key))
    assert.equal(draft.info.id,key.split('@')[0])
    step('cover',key)
    const proposal=JSON.parse(step('check',key,'E03'))
    assert.equal(proposal.selfcheck.cases.length,count)
    results.push({key,dir,checks:count})
  }
  step('usage','lab@1','gallery@1')
  assert.equal(sha(readFileSync(join(kit,'public.tsv'))),meta.digest)
  journal.checks.E03={kit,work,digest:meta.digest,results}
}

// The approval command writes to evidence/approved. Give it its own disposable
// developer tree. The caller's real registry, deliveries and decisions stay out.
function privateWorkshop(){
  const dev=join(output,'dev'),pkg=join(dev,'workshop')
  mkdirSync(join(dev,'production/models'),{recursive:true})
  for(const path of ['art-review/catalog','qa/fixtures/manifest.json','qa/fixtures/levels/lab/1']){
    cpSync(join(root,path),join(dev,path),{recursive:true,filter:path=>
      !['node_modules','.cache','evidence','dist','dist-test'].includes(path.split(/[\\/]/).at(-1))})
  }
  for(const path of ['engine','player','capabilities','contracts','tools','workbench','dist','dist-test',
    'package.json','package-lock.json','index.html','tsconfig.json','experiments/h10-flow.mjs',
    'node_modules/playwright','node_modules/playwright-core'])copy(join(workshop,path),join(pkg,path))
  return pkg
}

function h10(){
  const dev=privateWorkshop()
  const invoke=(...args)=>run(dev,['--import','tsx',...args])
  // Install a single synthetic production registration in the disposable
  // checkout. The real checkout remains in foundation mode. No receipt or
  // production decision leaves the rehearsal tree.
  const base=JSON.parse(invoke('--input-type=module','-e',`
    import {makeProbe} from './tools/testing/roster.ts'
    import {verifyDelivery} from './tools/production.ts'
    import {approve} from './tools/release.ts'
    import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
    import {sha} from './tools/project-paths.mjs'
    const levels='../production/levels',dir=makeProbe(levels,'probe',1)
    const doc=verifyDelivery(dir)
    const key='probe@1',negative=['edge','held','idle']
    const write=(path,data)=>writeFileSync(path,JSON.stringify(data))
    const source=JSON.parse(readFileSync('../qa/fixtures/manifest.json'))
    const lab=source.revisions.find(e=>e.key==='lab@1')
    const manifest={schemaVersion:1,revisions:[{key,location:'production',parent:null,desk:true,
      files:doc.info.files.length,art:false,models:[],digest:doc.info.hash},lab],models:[]}
    const policy={[key]:{negative,random:false}}
    const scope={schemaVersion:1,dataRef:'content-v1-'+sha(JSON.stringify(manifest)),defaultKey:key,entries:[{key,parent:null}]}
    mkdirSync('../scripts',{recursive:true})
    write('../scripts/source-policy.json',{mode:'production'})
    write('../qa/fixtures/manifest.json',manifest)
    write('tools/suites.json',{current:[key],history:[],gallery:[],lab:['lab@1'],interaction:[],sample:['lab@1']})
    write('tools/review-scope.json',scope)
    write('tools/review-policy.json',policy)
    write('tools/candidate-cases.json',{[key]:negative})
    console.log(JSON.stringify(approve(scope,policy,levels)))
  `))
  const trial=join(output,'trial')
  const flow=(action)=>invoke('experiments/h10-flow.mjs',action,trial,'lab','new',base.id)
  flow('issue')
  const issue=join(trial,'lab-new'),kit=join(issue,'kit'),work=empty(join(issue,'author'))
  const {digest}=read(join(issue,'pack.json'))
  const task=read(join(kit,'task.json'))
  assert.equal(task.purpose,'rehearsal')
  assert.equal(task.key,'lab@101')
  assert.equal(task.base.approval,base.id)
  for(const name of ['sources','parent','catalog/plan.json','production','qa','evidence'])assert(!existsSync(join(kit,name)),name)
  for(const [name,file] of [['DELIVERY','TASK-DELIVERY'],['INPUT','INPUT'],['LAYOUT','LAYOUT']]){
    assert(readFileSync(join(kit,name+'.md')).equals(readFileSync(join(dev,'tools',file+'.md'))))
  }
  const step=author(kit,work,digest)
  run(empty(join(trial,'wrong-scope')),[join(kit,'author-run.mjs'),'source','lab@1'],{hash:digest,negative:/E_SCOPE/})
  step('init')
  const dir='data/levels/lab/101'
  const taskFiles=read(join(issue,'fixture.json'))
  assert.deepEqual(Object.keys(taskFiles).sort(),['acceptance','level','solution'])
  for(const [name,doc] of Object.entries(taskFiles))save(join(work,dir,name+'.json'),doc)
  save(join(work,'data/changes.json'),{changes:'本轮工程演练，复用已登记的几何样例并核对视口坐标。',cost:'未知'})
  step('author','refs',dir+'/level.json')
  step('validate','Level',dir+'/level.json')
  step('draft',task.key)
  step('layout',task.key)
  step('cover',task.key)
  const proposal=JSON.parse(step('check',task.key,task.task))
  assert.equal(proposal.selfcheck.cases.length,8)
  step('usage',task.key)
  flow('receive')
  const {first,again}=read(join(issue,'intake.json'))
  assert.deepEqual(first,again)
  assert.equal(first.status,'待集成')
  assert.equal(sha(readFileSync(join(kit,'public.tsv'))),digest)
  journal.checks.H10={base:base.id,kit,work,digest,key:task.key,checks:8,status:first.status,repeat:true}
}

const actions={A07:operator,E03:e03,H10:h10}
const selection=process.argv.slice(2)
try{
  for(const name of selection.length?selection:Object.keys(actions)){
    assert(Object.hasOwn(actions,name)&&!journal.checks[name],'expected A07, E03 or H10')
    actions[name]()
    console.log(name,'OK')
  }
}finally{save(join(output,'results.json'),journal)}
