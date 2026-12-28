// One predeclared touch group, including every failed attempt. The same
// order is used for concurrent pressure and each independent quiet group.
import {loadProtocol} from '../../qa/dual/rt-registration.mjs'
import {touchRows,windowArgs} from '../../qa/dual/matrix.mjs'
import {touchProof} from '../../qa/dual/rt-touch.mjs'
import {oracle} from '../../qa/dual/rt-oracle.mjs'
import {checkContent,mark} from '../../qa/dual/rt-observe.mjs'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs'

const {protocol}=loadProtocol()
const key=protocol.focus
const seen=new Set()
const read=path=>JSON.parse(readFileSync(path,'utf8'))
mkdirSync('evidence',{recursive:true})
const root=mkdtempSync('evidence/m1-touch-')
console.log(root)
const results=[]
let reference
function verify(path,seed,offset){
  const summary=read(path+'/summary.json')
  assert.deepEqual(summary.errors,[])
  assert.equal(summary.cases.length,1)
  assert.deepEqual(summary.command,windowArgs(key,seed,offset))
  assert.equal(summary.cases[0].path,path+'/case-1.json')
  const identity=[summary.commit,summary.dirty,summary.buildHash]
  reference??=identity
  assert.deepEqual(identity,reference)
  const r=read(summary.cases[0].path)
  assert.equal(r.result,'通过',r.failures.join(' '))
  assert.deepEqual([r.levelId+'@'+r.revision,r.seed,r.actual.observedSeed,r.caseId],[key,seed,seed,'solve'])
  assert.equal(checkContent(path,'../production',key,seed,'solution'),r.actual.contentHash)
  const dir=path+'/levels/'+key.replace('@','/')+'/'
  const solution=read(dir+'solution.json'),level=read(dir+'level.json')
  assert.equal(r.expected.timeoutMs,solution.timeoutMs)
  assert.match(r.device,/390x844 touch$/)
  assert.equal(r.actual.settlements,1)
  const trace=read(r.evidence.find(p=>p.endsWith('.frames.json')))
  assert.deepEqual(trace.pauses,[])
  assert.deepEqual(trace.errors,[])
  assert.deepEqual(trace.input,r.actual.samples)
  assert.deepEqual(trace.dispatch,r.input)
  assert.equal(trace.seed,seed)
  mark(seen,trace)
  touchProof(trace,solution,offset,level)
  oracle(level,trace,1)
  return trace.input.map(e=>e.tick)
}

for(const {round,seed,offset} of touchRows('pressure',key)){
  const args=['--import','tsx','tools/replay.ts',...windowArgs(key,seed,offset)]
  const job=spawnSync(process.execPath,args,{encoding:'utf8',timeout:90000})
  const path=job.stdout?.split(/\r?\n/)[0]
  const row={round,seed,offset,path,exit:job.status}
  try{
    if(job.error)throw job.error
    assert.match(path,/^evidence\/replay-[\w-]+$/)
    row.ticks=verify(path,seed,offset)
    assert.equal(job.status,0)
  }catch(error){
    row.error=String(error)
    process.exitCode=1
  }
  results.push(row)
  writeFileSync(root+'/'+results.length+'.log',String(job.stdout)+job.stderr)
  writeFileSync(root+'/index.json',JSON.stringify({identity:reference,results},null,2)+'\n')
  console.log(round,seed,offset,path,row.error??'OK')
}
