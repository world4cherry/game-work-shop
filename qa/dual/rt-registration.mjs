// The protocol is committed before measurement. A separate, one-use seal binds
// this checkout to a second clean checkout, the builds and their CT sessions.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync,realpathSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {counts,contentHash,plans,project,sha} from './matrix.mjs'

export const original=fileURLToPath(new URL('./registration/',import.meta.url))
const protocolDigest='d9abb66892df9671c710d9d02cc75f9f0fa1c9c9ad115c36695ebf621e6f48ee'
const config='experiments/touch-environment.json'
const eq=assert.deepStrictEqual
const read=readFileSync
const git=(cwd,...args)=>execFileSync('git',['--no-optional-locks',...args],{cwd,encoding:'utf8'}).trim()

export function loadProtocol(directory=original){
  const raw=read(join(directory,'plan.json'))
  eq(sha(raw),protocolDigest,'E_REGISTRATION')
  const protocol=JSON.parse(raw)
  const matrix=read(join(directory,'rt.json'))
  eq(sha(matrix),protocol.RT,'E_RT_MATRIX')
  eq(protocol.content,contentHash,'E_REGISTERED_CONTENT')
  eq(protocol.counts,counts)
  eq(protocol.CT,{rows:41,variants:['A','B','C'],total:123})
  const configBytes=read(join(project,'workshop',config))
  eq(sha(configBytes),protocol.registration,'E_PROFILE')
  const policy=JSON.parse(configBytes)
  eq(policy.engineering,protocol.environment.version)
  assert.notEqual(policy.engineering,policy.approved)
  for(const [path,hash] of Object.entries(protocol.inputs))eq(sha(read(join(project,path))),hash,path)
  const expected=JSON.parse(matrix)
  protocol.currentRTplans=plans(expected)
  return {planHash:protocolDigest,protocol,expected}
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
  const expected=reg.expected.filter(x=>x.scope==='current')
  const rows=plan.jobs.filter((_,i)=>i%3===0)
  const keys=x=>JSON.stringify([x.key,x.mode,x.group,x.seed,x.caseId,x.offset,x.viewport])
  eq(rows.map(keys).sort(),expected.map(keys).sort(),'E_CT_KEYS')
  for(let i=0;i<plan.jobs.length;i++){
    const job=plan.jobs[i]
    eq(job.variant,reg.protocol.CT.variants[i%3])
    eq(keys(job),keys(plan.jobs[i-i%3]))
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
