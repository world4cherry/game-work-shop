import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {join} from 'node:path'
import {project,compileBatch,controlledOrder,sha,touchRows,windowArgs} from './matrix.mjs'
import {verifyCoverage} from './rt-registration.mjs'
import {emptyView} from '../empty-view.mjs'

const read=path=>JSON.parse(readFileSync(join(project,path)))
const fixtures=read('qa/fixtures/manifest.json')
const fixed=read('workshop/tools/suites.json')
const eq=assert.deepStrictEqual
function example(withParent=true){
  const index=structuredClone(fixtures),docs={},policy={},cases={}
  for(const {key,art} of index.revisions.filter(r=>fixed.lab.includes(r.key)||fixed.gallery.includes(r.key))){
    const folder='qa/fixtures/levels/'+key.replace('@','/')+'/'
    docs[key]=Object.fromEntries(['level','solution','acceptance',...(art?['art']:[])].map(k=>[k,read(folder+k+'.json')]))
  }
  const current=[],history=[],entries=[]
  function add(id,revision,seed,random,n,prior=false){
    const key=id+'@'+revision
    const d=docs[key]=structuredClone(docs['lab@1'])
    Object.assign(d.level,{id,revision,seed})
    for(const file of [d.acceptance,d.solution])Object.assign(file,{levelId:id,revision,seed})
    d.acceptance.cases.length=n
    index.revisions.push({key,location:prior?'fixture':'production',digest:sha(JSON.stringify(d)),art:false})
    if(prior){history.push(key);return}
    const negative=d.acceptance.cases.map(c=>c.id)
    current.push({key,seed,random,condition:structuredClone(d.level.winCondition),negative:[...negative]})
    entries.push({key,parent:history.find(k=>k.startsWith(id+'@'))??null})
    policy[key]={random,negative}
    cases[key]=[...negative]
  }
  if(withParent)add('index-probe',2,17,false,1,true)
  add('index-probe',13,19,false,2)
  if(withParent)add('probe-two',7,31,true,3)
  const content=sha(JSON.stringify(index)),dataRef='content-v1-'+content
  const batch={schema:'workshop-batch/2',dataRef,focus:current.at(-1).key,current,history,
    lab:[...fixed.lab],gallery:[...fixed.gallery]}
  const suites={...fixed,current:current.map(s=>s.key),history:[...history],lab:[...fixed.lab],gallery:[...fixed.gallery]}
  return {index,docs,batch,content,roster:{mode:'production',scope:{dataRef,entries},suites,policy,cases}}
}
const compile=x=>compileBatch(x.batch,{...x,readDocs:r=>x.docs[r.key]})

for(const parent of [false,true])test('ordered batches with '+(parent?'a parent and two seeds':'no history'),()=>{
  const x=example(parent),{expected,plans,counts,currentRTplans}=compile(x)
  const n=parent?24:11
  eq(counts,{current:n,history:parent?4:0,lab:18,gallery:24,pressure:18,independent:n,window:90})
  eq(Object.keys(plans),parent?['current','history','lab','gallery']:['current','lab','gallery'])
  eq(plans.current.jobs.length,parent?10:5)
  eq(plans.current.inputs.map(d=>[d.id,d.revision,d.seed]),parent?[['index-probe',13,19],['probe-two',7,31]]:[['index-probe',13,19]])
  for(const [k,v] of Object.entries(plans))eq(sha(JSON.stringify(v,null,2)+'\n'),currentRTplans[k])
  const ct=controlledOrder(expected)
  eq(ct.slice(0,4).map(v=>[v.mode,v.group,v.caseId]),['mouse','touch'].flatMap(mode=>
    x.batch.current[0].negative.map(c=>[mode,'negative',c])))
  eq(ct.slice(4,11).map(v=>[v.mode,v.seed,v.offset]),[
    ['mouse',19,0],['touch',19,0],['mouse',19,0],['touch',19,0],['mouse',19,0],['touch',19,0],['touch',19,4]])
  if(parent)eq(ct.slice(-7).map(v=>v.seed),[42,42,43,43,44,44,31])
  eq(expected.filter(r=>r.scope==='independent'),expected.filter(r=>r.scope==='current').map(r=>({...r,scope:'independent'})))
  eq(expected.filter(r=>r.scope==='window').map(v=>v.key),Array(90).fill(x.batch.focus))
  eq(touchRows('pressure',x.batch.focus).map(r=>[r.round,r.seed,r.offset]),
    [1,2,3].flatMap(n=>[42,43,44].flatMap(s=>[[n,s,0],[n,s,4]])))
  eq(windowArgs('index-probe@13',43,4),['--levels','../production/levels','--id','index-probe','--revision','13',
    '--case','solution','--seed','43','--mode','touch','--offset-x','4'])
})

test('independent schedules agree with the production scheduler in an isolated source copy',t=>{
  const {workshop}=emptyView(t)
  const x=example(),{plans}=compile(x)
  for(const [file,data] of [['suites',x.roster.suites],['candidate-cases',x.roster.cases],['review-policy',x.roster.policy]])
    writeFileSync(join(workshop,'tools',file+'.json'),JSON.stringify(data))
  const script="import {schedule} from './tools/runs.ts'; process.stdout.write(JSON.stringify(JSON.parse(process.argv[1]).map(a=>schedule(a,''))))"
  const expected=Object.values(plans).map(({scope,jobs})=>({scope,jobs}))
  const commands=Object.values(plans).map(p=>p.command.slice(1))
  const actual=JSON.parse(execFileSync(process.execPath,['--import','tsx','--input-type=module','-e',script,JSON.stringify(commands)],{cwd:workshop}))
  eq(actual,expected)
})

for(const [name,change,why] of [
  ['empty mode',x=>x.roster.mode='foundation','E_NO_PRODUCTION'],
  ['missing current',x=>x.batch.current.pop(),'E_REGISTERED_ORDER'],
  ['duplicate revision',x=>x.index.revisions.push(x.index.revisions[0]),'E_DUPLICATE'],
  ['ambiguous current',x=>x.batch.current.push(x.batch.current[0]),'E_CURRENT_DUPLICATE'],
  ['unknown field',x=>x.batch.pass=true,'E_BATCH_FIELDS'],
  ['unregistered focus',x=>x.batch.focus='probe-two@8','E_NO_TOUCH_TARGET'],
  ['reordered revisions',x=>x.batch.current.reverse(),'E_REGISTERED_ORDER'],
  ['quietly dropped history',x=>x.batch.history=[],'E_REGISTERED_ORDER'],
  ['missing fixture',x=>x.index.revisions=x.index.revisions.filter(r=>r.key!=='gallery@3'),'E_DUPLICATE_OR_MISSING'],
  ['stale manifest',x=>x.content=sha('wrong'),'E_REGISTERED_CONTENT'],
  ['obsolete seed',x=>x.batch.current[0].seed++,'E_SEED'],
  ['obsolete map',x=>x.roster.cases['index-probe@13'].reverse(),'E_CASES'],
  ['missing negative',x=>x.docs['index-probe@13'].acceptance.cases.pop(),'E_CASES'],
  ['misordered negative',x=>x.docs['index-probe@13'].acceptance.cases.reverse(),'E_CASES'],
  ['duplicate negative',x=>x.docs['index-probe@13'].acceptance.cases.push(x.docs['index-probe@13'].acceptance.cases[0]),'E_DUPLICATE_CASE'],
  ['negative scored as a win',x=>x.docs['index-probe@13'].acceptance.cases[0].expected.settlements=1,'E_NEGATIVE'],
  ['changed condition',x=>x.docs['index-probe@13'].level.winCondition.seconds=2,'E_CONDITION'],
  ['wrong solution revision',x=>x.docs['index-probe@13'].solution.revision++,'E_REF'],
  ['random switch',x=>x.batch.current[1].random=false,'E_RANDOM'],
  ['undeclared movement',x=>x.docs['index-probe@13'].level.objects[0].behaviors=[{type:'wander'}],'E_RANDOM'],
  ['no touch target',x=>x.docs['probe-two@7'].solution.steps=[{type:'wait'}],'E_OFFSET_TARGET'],
  ['camera before a non-focus offset',x=>x.docs['index-probe@13'].solution.steps.unshift(
    {type:'wait'},{type:'click',view:'near'}),'E_OFFSET_TARGET'],
  ['untargeted first drag on a non-focus level',x=>x.docs['index-probe@13'].solution.steps.unshift(
    {type:'down',world:[0,1,0]}),'E_OFFSET_TARGET'],
  ['missing declared art',x=>delete x.docs['gallery@1'].art,'E_ART'],
  ['missing source digest',x=>x.index.revisions.at(-1).digest=null,'E_DIGEST']
])test('batch rejects '+name,()=>{
  const x=example()
  change(x)
  assert.throws(()=>compile(x),new RegExp(why))
  assert.equal(compile(example()).counts.current,24)
})

test('a partial independent census or an exchanged negative blocks linking',()=>{
  const {expected}=compile(example())
  const variants=['A','B','C'],reg={expected,protocol:{CT:{variants}}}
  const rows=controlledOrder(expected).flatMap(v=>variants.map(variant=>({...v,variant})))
  const ct={rows,verified:72,independentEpochs:72,uniqueRecordings:72,negative:30,settlements:42,exactOffset:6}
  const rt={result:'通过',shots:expected.map(r=>({...r,actual:r.expectedSettlements,oracle:{}}))}
  verifyCoverage(reg,ct,rt)
  for(const [field,value] of [['negative',29],['verified',71],['independentEpochs',71],
    ['exactOffset',5],['settlements',41],['rows',rows.toReversed()]]){
    assert.throws(()=>verifyCoverage(reg,{...ct,[field]:value},rt),/E_CT_/)
  }
  for(const change of [r=>r.shots.pop(),r=>r.shots[1]=r.shots[0],
      r=>r.shots[0].actual=1,r=>delete r.shots[0].oracle,r=>r.result='阻塞']){
    const edited=structuredClone(rt)
    change(edited)
    assert.throws(()=>verifyCoverage(reg,ct,edited),/E_RT_/)
  }
  verifyCoverage(reg,ct,rt)
})
