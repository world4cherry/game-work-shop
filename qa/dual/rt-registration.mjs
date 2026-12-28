// The protocol is committed before measurement. A separate, one-use seal binds
// this checkout to a second clean checkout, the builds and their CT sessions.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync,realpathSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {project,sha,compileBatch,controlledOrder} from './matrix.mjs'
import {requireProduction,registry,regular} from '../../scripts/paths.mjs'

export const original=fileURLToPath(new URL('./registration/',import.meta.url))
const protocolDigest='29788050f038818ad6a4aaeae4a2aa7e87287f8b002e1bbcbaeab74ecadf7a0f'
const config='experiments/touch-environment.json'
const eq=assert.deepStrictEqual
const read=readFileSync
const git=(cwd,...args)=>execFileSync('git',['--no-optional-locks',...args],{cwd,encoding:'utf8'}).trim()

// Rule changes require review of the verifier. A new batch only needs its
// independent declaration and byte pin. Neither can be generated from a run.
export function readRegistration(directory=original){
  const rules=regular(join(directory,'rules.v2.json'))
  eq(sha(rules),protocolDigest,'E_REGISTRATION')
  const protocol=JSON.parse(rules)
  eq(protocol.schema,'workshop-rules/2')
  const data=regular(join(directory,'batch.v2.json'))
  eq(regular(join(directory,'batch.v2.sha256')).toString(),sha(data)+'\n','E_BATCH_PIN')
  const batch=JSON.parse(data)
  eq(batch.schema,'workshop-batch/2','E_REGISTRATION')
  const planHash=sha(JSON.stringify([protocolDigest,sha(data)]))
  return {planHash,protocol,batch}
}

export function loadProtocol(directory=original){
  const roster=requireProduction()
  eq(realpathSync.native(directory),realpathSync.native(original),'E_REGISTRATION_DIRECTORY')
  const {planHash,protocol,batch}=readRegistration(directory)
  const configBytes=regular(join(project,'workshop',config))
  eq(sha(configBytes),protocol.registration,'E_PROFILE')
  const policy=JSON.parse(configBytes)
  eq(policy.engineering,protocol.environment.version)
  assert.notEqual(policy.engineering,policy.approved)
  const bytes=regular(registry),index=JSON.parse(bytes),content=sha(bytes)
  const inputs={}
  function readDocs(record){
    const prefix=(record.location==='production'?'production':'qa/fixtures')+'/levels/'+record.key.replace('@','/')+'/'
    const data={}
    for(const name of ['level','solution','acceptance',...(record.art?['art']:[])]){
      const path=prefix+name+'.json',raw=regular(join(project,path))
      if(record.location==='production'&&name!=='art')inputs[path]=sha(raw)
      data[name]=JSON.parse(raw)
    }
    return data
  }
  const {expected,counts,currentRTplans}=compileBatch(batch,{roster,index,content,readDocs})
  const {variants}=protocol
  Object.assign(protocol,{inputs,content,counts,currentRTplans,focus:batch.focus,
    CT:{rows:counts.current,variants,total:counts.current*variants.length}})
  return {planHash,protocol,expected}
}
export function registration(directory=original){
  const registered=loadProtocol(directory)
  eq(git(project,'branch','--show-current'),'main')
  eq(git(project,'status','--porcelain','--untracked-files=all'),'','E_DIRTY')
  return {...registered,commit:git(project,'rev-parse','HEAD'),tree:git(project,'rev-parse','HEAD^{tree}'),
    dirty:false,node:process.version}
}
export function verifyFiles(manifest,source,copy){
  eq(manifest,source,'E_SOURCE_FILES')
  eq(manifest,copy,'E_COPY_FILES')
  assert(manifest.length>0)
  const paths=new Set()
  for(const {name,sha:digest} of manifest){
    assert(!paths.has(name)&&name.split('/').every(n=>n&&n!=='.'&&n!=='..')&&!/[\\:\0]/.test(name),'E_PIN_PATH')
    paths.add(name)
    assert.match(digest,/^[a-f0-9]{64}$/)
  }
}
export function verifyReceipt(reg,receipt){
  const {version,mask,browser}=reg.protocol.environment
  eq([receipt.schemaVersion,receipt.kind,receipt.node,receipt.commit,receipt.dirty,receipt.status],
    [1,'engineering',reg.node,reg.commit,false,''],'E_RECEIPT')
  eq(receipt.environment,{system:'win32',arch:'x64',channel:browser,mask,ac:1,timerMs:1,version},'E_PROFILE')
  eq(receipt.files[config],reg.protocol.registration,'E_CONFIG')
  assert(receipt.files['dist-test/index.html'],'E_OBSERVE')
}
export function bindCandidate(reg,work){
  const bytes=read(resolve(work,'../../candidate.json'))
  const receipt=JSON.parse(bytes)
  verifyReceipt(reg,receipt)
  const dir=resolve(work,'..')
  assert.notEqual(realpathSync.native(dir),realpathSync.native(project),'E_INDEPENDENT')
  eq(git(dir,'branch','--show-current'),'main')
  eq(git(dir,'rev-parse','HEAD'),reg.commit)
  eq(git(dir,'rev-parse','HEAD^{tree}'),reg.tree)
  eq(git(dir,'status','--porcelain','--untracked-files=all'),'','E_DIRTY_COPY')
  execFileSync(process.execPath,['experiments/touch-policy.mjs','verify',resolve(work,'../../candidate.json'),sha(bytes)],{cwd:work})
  return sha(bytes)
}
export function checkCT(reg,plan){
  eq([plan.scope,plan.browser,plan.source.commit,plan.source.dirty,plan.source.node],
    ['current',reg.protocol.environment.version,reg.commit,false,reg.node],'E_CT_SOURCE')
  eq(plan.jobs.length,reg.protocol.CT.total)
  eq(new Set(plan.jobs.map(x=>x.session)).size,plan.jobs.length)
  const expected=controlledOrder(reg.expected)
  const variants=reg.protocol.CT.variants
  const identity=x=>[x.key,x.mode,x.group,x.seed,x.caseId,x.offset,x.viewport]
  eq(plan.jobs.length,expected.length*variants.length,'E_CT_COUNT')
  for(const [i,job] of plan.jobs.entries()){
    assert(typeof job.session==='string'&&job.session.length,'E_CT_SESSION')
    eq(job.variant,variants[i%variants.length],'E_CT_VARIANT')
    eq(identity(job),identity(expected[Math.floor(i/variants.length)]),'E_CT_KEYS')
  }
}
export function bindCT(reg,work,record){
  const [path,pin,...extra]=record.trim().split(' ')
  eq(extra.length,0)
  assert.match(path,/^evidence\/ct-[\w-]+$/)
  const raw=read(join(work,path,'plan.json'))
  eq(sha(raw),pin,'E_CT_PIN')
  checkCT(reg,JSON.parse(raw))
  return pin
}
export function verifySeal(reg,candidate,seal){
  eq([seal.planHash,seal.candidate,seal.edge,seal.commit,seal.tree,seal.node,seal.dirty],
    [reg.planHash,candidate,reg.protocol.environment.version,reg.commit,reg.tree,reg.node,false],'E_SEAL')
  assert(Number.isFinite(Date.parse(seal.at)) && Date.parse(seal.at)<=Date.now(),'E_SEAL_TIME')
  for(const field of ['pin','ctPlan','candidate'])assert.match(seal[field],/^[a-f0-9]{64}$/)
  eq(seal.suites,reg.protocol.currentRTplans,'E_SUITE')
}
// Keep the first registration bound to its own exact bytes, including the
// seal timestamp. Recomputing just a changed plan's digest cannot re-open it.
export function verifyOpening(reg,opened,raw,candidate,ctPlan,pin){
  eq(opened,{commit:reg.commit,tree:reg.tree,seal:sha(raw),pin:ctPlan},'E_OPENING')
  const seal=JSON.parse(raw)
  verifySeal(reg,candidate,seal)
  eq(seal.pin,pin,'E_FILE_PIN')
  eq(seal.ctPlan,ctPlan,'E_CT_PIN')
  return seal
}

// Link only an exact independent reconstruction. A matching grand total
// alone could hide a lost negative or substituted revision.
export function verifyCoverage(reg,controlled,realtime){
  const {expected,protocol}=reg
  const rows=controlledOrder(expected).flatMap(row=>protocol.CT.variants.map(variant=>({...row,variant})))
  const key=x=>[x.key,x.group,x.mode,x.caseId,x.seed,x.variant]
  eq([controlled.verified,controlled.independentEpochs,controlled.uniqueRecordings],
    [rows.length,rows.length,rows.length],'E_CT_TOTALS')
  eq(controlled.rows.map(key),rows.map(key),'E_CT_ORDER')
  eq(controlled.negative,rows.filter(r=>r.group==='negative').length,'E_CT_NEGATIVE')
  eq(controlled.settlements,rows.reduce((n,r)=>n+r.expectedSettlements,0),'E_CT_SETTLEMENT')
  eq(controlled.exactOffset,rows.filter(r=>r.offset).length,'E_CT_OFFSET')
  eq(realtime.result,'通过','E_RT_RESULT')
  eq(realtime.shots.length,expected.length,'E_RT_TOTALS')
  const signature=x=>JSON.stringify([x.scope,x.key,x.group,x.round,x.mode,x.caseId,x.seed,x.offset,x.expectedSettlements])
  eq(realtime.shots.map(signature).sort(),expected.map(signature).sort(),'E_RT_COVERAGE')
  assert(realtime.shots.every(r=>!r.issues&&r.oracle&&r.actual===r.expectedSettlements),'E_RT_SETTLEMENT')
}
