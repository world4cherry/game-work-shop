// Formal comparison only. Closed when no production batch has been registered.
import {requireProduction} from '../../scripts/paths.mjs'
import {writeFileSync,readFileSync,realpathSync} from 'node:fs'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
import {clockProof} from './ct-clock.mjs'
import {sha,hash} from './ct-expect.mjs'

requireProduction()
const {registration,bindCandidate}=await import('./rt-registration.mjs')
const reg=registration()
const [before,after,out,...extra]=process.argv.slice(2)
assert(before&&after&&out&&!extra.length,'clock-compare WORKSHOP_A WORKSHOP_B NEW_FILE.json')
const a=realpathSync.native(before),b=realpathSync.native(after)
assert.notEqual(a,b,'E_INDEPENDENT')
assert.equal(a,realpathSync.native(new URL('../../workshop',import.meta.url)),'E_SOURCE')
assert.notEqual(realpathSync.native(resolve(a,'node_modules')),realpathSync.native(resolve(b,'node_modules')),'E_INDEPENDENT')
const candidate=bindCandidate(reg,b)
const result=await clockProof(a,b)
assert.equal(bindCandidate(reg,b),candidate,'E_CANDIDATE')
const proof={...result,candidate,registration:reg.planHash,entry:sha(readFileSync(new URL(import.meta.url)))}
writeFileSync(out,JSON.stringify(proof,null,2)+'\n',{flag:'wx'})
console.log(proof.rows.length,proof.rows.reduce((sum,v)=>sum+v.ticks,0),hash(proof))
