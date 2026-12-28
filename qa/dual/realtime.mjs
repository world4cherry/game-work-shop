import assert from 'node:assert/strict'
import {resolve,join} from 'node:path'
import {readFileSync} from 'node:fs'
import {recorder} from './record.mjs'
import {parameters,sha} from './matrix.mjs'
import {loadProtocol} from './rt-registration.mjs'

const [phase,run]=process.argv.slice(2)
const {step,lines}=recorder(run)
const work=resolve(run,'src/workshop')
const {protocol}=loadProtocol()
assert.equal(resolve(process.cwd()),work)
assert(process.env.TOUCH_TIMER_LOG && process.platform==='win32')
const runNode=(label,...args)=>step(label,work,[process.execPath,...args],{collect:true})
async function suite(scope,independent=false){
  const label=independent?'independent':scope
  const task=['--import','tsx','tools/workshop.ts']
  const code=await runNode(label,...task,...parameters(scope,protocol.content))
  const [where]=lines(label)
  assert.match(where,/^evidence\/suite-[\w-]+$/)
  assert.equal(sha(readFileSync(join(work,where,'plan.json'))),protocol.currentRTplans[scope],'E_SUITE '+scope)
  const audit=await runNode(independent?'review-independent':'audit-'+label,...task,'report','--run',where)
  if(code||audit)process.exitCode=1
}
if(phase==='suites'){
  for(const scope of Object.keys(protocol.currentRTplans))await suite(scope)
}else if(phase==='independent')await suite('current',true)
else if(phase==='pressure')process.exitCode=await runNode('pressure','tools/m1-touch-series.mjs')
else if(phase==='delay')process.exitCode=await runNode('delay','--import','tsx','experiments/dispatch-delay.mjs')
else throw Error('E_PHASE')
