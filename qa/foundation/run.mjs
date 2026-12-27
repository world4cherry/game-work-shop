// Independent case register. No dynamic discovery may populate the expected side of a run.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {writeFileSync,readFileSync,mkdirSync,mkdtempSync} from 'node:fs'
import {resolve,relative} from 'node:path'
const root=resolve(import.meta.dirname,'../..'),ws=resolve(root,'workshop')
const load=p=>JSON.parse(readFileSync(p,'utf8'))
const suites=load(resolve(import.meta.dirname,'cases.json'))
const base=resolve(root,'.cache/foundation')
mkdirSync(base,{recursive:true})
const dir=mkdtempSync(resolve(base,'run-'))
console.log(dir)
const save=(name,data)=>writeFileSync(resolve(dir,name),JSON.stringify(data,null,2)+'\n',{flag:'wx'})
const groups=Object.keys(suites)
const expected=new Map()
const files=[]
for(const group of groups){
  const table=suites[group]
  assert(Object.keys(table).length>0,group)
  for(const [name,tests] of Object.entries(table)){
    assert(!files.includes(name)&&tests.length>0,name)
    files.push(name)
    for(const t of tests){
      const id=name+' / '+t
      assert(t&&!expected.has(id),'duplicate '+id)
      expected.set(id,group)
    }
  }
}
assert.deepEqual(groups.slice(0,2),['Q01','Q02'])
assert(expected.size>0)
save('registration.json',suites)
const results=new Set()
const summary={status:'incomplete',expected:expected.size,actual:0,groups:{},missing:[],failures:[],production:false}
function task(cwd,...args){
  const r=spawnSync(process.execPath,args,{cwd,encoding:'utf8',maxBuffer:16*1024*1024})
  const text=(r.stdout??'')+(r.stderr??'')
  writeFileSync(resolve(dir,'command-'+summary.commands.length+'.log'),text,{flag:'wx'})
  summary.commands.push({args,status:r.status})
  if(r.error)throw r.error
  if(r.status!==0)throw Error(text.slice(-1500)||'runner error')
}
summary.commands=[]
try{
  task(root,'scripts/verify-source.mjs')
  task(ws,'--import','tsx','--test','../qa/content.test.mjs')
  const report=resolve(dir,'report.json')
  task(ws,'node_modules/vitest/vitest.mjs','run','--exclude','**/.cache/**','--mode','observe','--maxWorkers=2',
    '--reporter=json','--outputFile='+report,...files)
  const raw=load(report)
  assert(raw.success&&raw.numTotalTests===expected.size&&raw.numPassedTests===expected.size&&
    raw.numPendingTests===0&&raw.numFailedTests===0&&raw.numTodoTests===0,'missing, failed or skipped')
  for(const suite of raw.testResults){
    const file=relative(ws,suite.name).replaceAll('\\','/')
    assert(files.includes(file)&&suite.status==='passed'&&suite.assertionResults.length>0,file)
    for(const a of suite.assertionResults){
      const id=file+' / '+a.fullName.trim()
      assert(expected.has(id)&&!results.has(id)&&a.status==='passed'&&!a.failureMessages.length,id)
      results.add(id)
    }
  }
  assert.equal(results.size,expected.size)
  summary.status='passed'
}catch(e){
  summary.status='failed'
  summary.failures.push(String(e))
  process.exitCode=1
}finally{
  for(const [id,group] of expected){
    const counts=summary.groups[group]??={required:0,passed:0}
    counts.required++
    if(results.has(id))counts.passed++
    else summary.missing.push(id)
  }
  summary.actual=results.size
  save('summary.json',summary)
  console.log(summary.status,summary.groups,summary.failures)
}
