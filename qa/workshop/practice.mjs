// Independently specified manipulator test. Reuse only a public rig and
// layout. Neither its gameplay, solution nor acceptance cases are consulted.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {resolve,join,sep} from 'node:path'

const kit=resolve(process.argv[2]),author=join(kit,'author')
const id='ws-switch-check',seed=9311,project=join(author,'projects',id)
const read=p=>JSON.parse(readFileSync(p))
const library=join(kit,'reference-library')
const matches=read(join(library,'case-index.json')).examples.filter(e=>e.code==='C3')
assert.equal(matches.length,1,'practice requires C3')
const [entry]=matches
assert.deepEqual([entry.id,entry.revision,entry.seed],['c3-radio',1,4303])
function input(name){
  const file=resolve(library,entry[name])
  assert(file.startsWith(library+sep),'practice input outside library')
  return read(file)
}
const rig=input('level'),layout=input('layout')
assert.deepEqual([rig.id,rig.revision,rig.seed],[entry.id,entry.revision,entry.seed])
const sha=p=>createHash('sha256').update(readFileSync(p)).digest('hex')
function run(...args){
  const ret=spawnSync(process.execPath,['tools/level.mjs',...args.map(String)],{
    cwd:author,env:{...process.env,Path:'',PATH:'',NODE_OPTIONS:'',NODE_PATH:'',npm_execpath:'',npm_config_offline:'true'},
    encoding:'utf8',maxBuffer:32*1024*1024,timeout:480000})
  if(ret.status!==0)throw ret.error??Error(args+' '+ret.stderr+ret.stdout.slice(-800))
  console.log('OK',...args)
  return JSON.parse(ret.stdout)
}
assert(!existsSync(project))
run('create',id,seed)
const {scene,objects}=rig
const inputs=['level','layout','solution','acceptance']
const dir=r=>join(project,'data','levels',id,String(r))
const hashes=()=>inputs.map(n=>sha(join(dir(1),n+'.json')))
function setup(revision){
  const base={schemaVersion:1,levelId:id,revision,seed}
  const level={schemaVersion:1,id,revision,seed,scene,objects,zones:[],
    signals:[{id:'held',kind:'input',object:'radio',control:'pause',property:'latched'}],
    winCondition:{type:'state',source:'held',op:'==',value:true},onWin:[{type:'showSuccess'}]}
  const press=part=>[{type:'wait',durationMs:420,timeoutMs:6000},
    {type:'click',view:'keys',durationMs:0,timeoutMs:7000},
    {type:'wait',durationMs:320,timeoutMs:6000},
    {type:'click',target:'radio',part,anchor:'face',durationMs:130,timeoutMs:6000}]
  const solution={...base,timeoutMs:20000,steps:press('pause')}
  const acceptance={...base,cases:[{id:'wrong-key',initial:'reset',source:'author',steps:press('play'),
    observeMs:700,expected:{raw:{'signals/held':false},tolerance:0.000001,settlements:0}}]}
  layout.title='按键检查'
  layout.task=revision===1?'按下暂停。':'切到按键视角，按下暂停键。'
  layout.navigation=[{label:layout.title,revision}]
  for(const [name,data] of Object.entries({level,layout,solution,acceptance})){
    writeFileSync(join(dir(revision),name+'.json'),JSON.stringify(data,null,2)+'\n')
  }
  for(const op of ['compose','draft','layout','inputs'])run(op,id+'@'+revision)
}
setup(1)
const before=hashes()
assert.equal(run('revise',id+'@1').key,id+'@2')
setup(2)
assert.deepEqual(hashes(),before)
for(const op of ['cover','check'])run(op,id+'@2')
const {key,selfcheck}=run('verified',id+'@2')
assert.equal(key,id+'@2')
const report=read(join(project,selfcheck.path))
assert.deepEqual(report.errors,[])
for(const mode of ['mouse','touch']){
  const cases=report.cases.filter(c=>c.mode===mode)
  assert.deepEqual(cases.map(c=>c.caseId).sort(),['solve','wrong-key'])
  for(const c of cases){
    assert.equal(c.result,'通过')
    assert.equal(read(join(project,c.path)).actual.settlements,c.caseId==='solve'?1:0)
  }
}
const {hash}=run('export',key)
assert.equal(hash,sha(join(author,'output',id,'2','manifest.json')))
assert.deepEqual(hashes(),before)
console.log('PASS practice',key,hash,selfcheck.path)
