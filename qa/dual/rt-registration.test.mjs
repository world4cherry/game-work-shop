import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {loadProtocol,verifyReceipt,verifyFiles,verifySeal,verifyOpening,original,checkCT,bindCT} from './rt-registration.mjs'
import {project,counts,sha,plans,derive,validateMatrix} from './matrix.mjs'

const reg={...loadProtocol(),commit:'1'.repeat(40),tree:'2'.repeat(40),dirty:false,node:process.version}
const {protocol,expected}=reg
const key='experiments/touch-environment.json'
const receipt={schemaVersion:1,kind:'engineering',commit:reg.commit,node:reg.node,status:'',dirty:false,
  environment:{system:'win32',arch:'x64',channel:'msedge',mask:4095,version:protocol.environment.version,ac:1,timerMs:1},
  files:{[key]:protocol.registration,'dist-test/index.html':sha('mock')}}
const seal={at:new Date(0).toISOString(),planHash:reg.planHash,candidate:sha('receipt'),commit:reg.commit,tree:reg.tree,
  node:reg.node,dirty:false,edge:protocol.environment.version,pin:sha('files'),ctPlan:sha('plan'),suites:protocol.currentRTplans}
const ct={scope:'current',browser:seal.edge,source:{commit:reg.commit,dirty:false,node:reg.node},
  jobs:expected.filter(r=>r.scope==='current').flatMap((row,i)=>['A','B','C'].map(variant=>({...row,variant,session:i+variant})))}
function temp(){
  const dir=join(project,'.cache/registration-tests')
  mkdirSync(dir,{recursive:true})
  return mkdtempSync(join(dir,'case-'))
}
test('registered counts and job cardinalities remain fixed',()=>{
  assert.equal(Object.values(counts).reduce((n,c)=>n+c),336)
  assert.deepEqual(['current','history','lab','gallery'].map(s=>derive(s,expected).jobs.length),[15,12,2,6])
  assert.equal(new Set(Object.values(plans(expected))).size,4)
  checkCT(reg,ct)
  verifySeal(reg,seal.candidate,seal)
  verifyReceipt(reg,receipt)
})
for(const target of ['plan.json','rt.json'])test('reject changed registration bytes '+target,()=>{
  const dir=temp()
  for(const name of ['plan.json','rt.json'])writeFileSync(join(dir,name),readFileSync(join(original,name),'utf8')+(name===target?' ':''))
  assert.throws(()=>loadProtocol(dir),/E_REGISTRATION|E_RT_MATRIX/)
})
for(const [field,value] of [['commit','3'.repeat(40)],['node','v1'],['kind','approved'],['dirty',true],['status','modified']])
  test('candidate drift '+field,()=>assert.throws(()=>verifyReceipt(reg,{...receipt,[field]:value})))
for(const [field,value] of [['version','159.0.4402.55'],['mask',1],['channel','other'],['timerMs',16],['ac',0]])
  test('profile drift '+field,()=>assert.throws(()=>verifyReceipt(reg,{...receipt,environment:{...receipt.environment,[field]:value}})))
test('candidate config and observation build are required',()=>{
  for(const files of [{[key]:protocol.registration},{...receipt.files,[key]:sha('stale')}])
    assert.throws(()=>verifyReceipt(reg,{...receipt,files}))
})
for(const field of ['commit','edge','planHash','candidate','tree','node','dirty','at','pin','ctPlan','suites'])
  test('sealed identity drift '+field,()=>assert.throws(()=>verifySeal(reg,seal.candidate,{...seal,[field]:'invalid'})))
test('refuse omissions, repeated paths, extra source or copy bytes and malformed pins',()=>{
  const a={name:'a/b',sha:sha('a')},b={name:'b',sha:sha('b')},valid=[a,b]
  verifyFiles(valid,valid,valid)
  for(const bad of [[a],[],[a,b,a],[b,a],[a,{...b,sha:sha('c')}]]){
    assert.throws(()=>verifyFiles(bad,valid,valid))
    assert.throws(()=>verifyFiles(valid,valid,bad))
    assert.throws(()=>verifyFiles(valid,bad,valid))
  }
  for(const bad of [[a,a],[{...a,name:'../b'}],[{...a,sha:'x'}]])assert.throws(()=>verifyFiles(bad,bad,bad))
})
test('a new valid digest does not authorize a substituted CT identity',()=>{
  const work=temp(),path='evidence/ct-identity'
  mkdirSync(join(work,path),{recursive:true})
  const bind=plan=>{
    const raw=JSON.stringify(plan)
    writeFileSync(join(work,path,'plan.json'),raw)
    return bindCT(reg,work,path+' '+sha(raw))
  }
  const first=bind(ct)
  for(const change of [{browser:'other'},{scope:'history'},
    ...[{dirty:true},{commit:'a'.repeat(40)},{node:'v1'}].map(drift=>({source:{...ct.source,...drift}}))]){
    assert.throws(()=>bind({...ct,...change}),/E_CT_SOURCE/)
  }
  assert.equal(bind(ct),first)
})
test('each invocation rechecks sealed bytes, source, CT, candidate and file pins',()=>{
  const raw=Buffer.from(JSON.stringify(seal))
  const opened={commit:reg.commit,tree:reg.tree,seal:sha(raw),pin:seal.ctPlan}
  const check=({entry=opened,bytes=raw,candidate=seal.candidate,plan=seal.ctPlan,pin=seal.pin}={})=>
    verifyOpening(reg,entry,bytes,candidate,plan,pin)
  assert.deepEqual(check(),seal)
  for(const key of ['commit','tree','seal','pin'])
    assert.throws(()=>check({entry:{...opened,[key]:'0'.repeat(opened[key].length)}}),/E_OPENING/)
  for(const stale of [raw+' ',JSON.stringify({...seal,at:new Date(1000).toISOString()})])
    assert.throws(()=>check({bytes:stale}),/E_OPENING/)
  const wrong=sha('different')
  assert.throws(()=>check({candidate:wrong}),/E_SEAL/)
  assert.throws(()=>check({pin:wrong}),/E_FILE_PIN/)
  assert.throws(()=>check({entry:{...opened,pin:wrong},plan:wrong}),/E_CT_PIN/)
  assert.deepEqual(check(),seal)
})
for(const [field,value] of [['key','L02@4'],['seed',-10],['mode','touch'],['offset',4],['viewport','480x300'],
  ['caseId','a'],['group','all'],['variant','C'],['session',ct.jobs[1].session]]){
  test('CT job drift '+field,()=>{
    const changed=structuredClone(ct)
    changed.jobs[0][field]=value
    assert.throws(()=>checkCT(reg,changed))
  })
}
test('reject wrong directory, replayed digest, changed CT build and missing job',()=>{
  const work=temp()
  const path='evidence/ct-test'
  mkdirSync(join(work,path),{recursive:true})
  const raw=JSON.stringify(ct),record=path+' '+sha(raw)
  writeFileSync(join(work,path,'plan.json'),raw)
  assert.equal(bindCT(reg,work,record),sha(raw))
  assert.throws(()=>bindCT(reg,work,'../'+record))
  assert.throws(()=>bindCT(reg,work,record+' extra'))
  writeFileSync(join(work,path,'plan.json'),JSON.stringify({...ct,source:{...ct.source,controlled:sha('other')}}))
  assert.throws(()=>bindCT(reg,work,record),/E_CT_PIN/)
  assert.throws(()=>checkCT(reg,{...ct,jobs:ct.jobs.slice(1)}))
})
test('matrix requires distinct scopes, original grouping, seed and order',()=>{
  for(const n of [0,40,41,145,163,187,277,318,335]){
    const rows=structuredClone(expected)
    rows[n].seed++
    assert.throws(()=>plans(rows))
  }
  assert.throws(()=>validateMatrix([...expected.slice(1),expected[1]]))
  const changed=structuredClone(expected)
  ;[changed[2],changed[1]]=[changed[1],changed[2]]
  assert.throws(()=>plans(changed))
})
