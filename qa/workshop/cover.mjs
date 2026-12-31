// Exercise the same two fixed gallery checks from a verified tool installation.
// Do not consume or produce a production camera registration or CT/RT result.
import assert from 'node:assert/strict'
import {readFileSync,realpathSync,mkdirSync} from 'node:fs'
import {dirname,join} from 'node:path'
import {root,inspectContent,registry} from '../../scripts/paths.mjs'
import {recorder} from '../dual/record.mjs'
import {foundationBytes} from '../fixture-manifest.mjs'
import {plan,sha} from '../camera/geometry.mjs'
import {checkCameraSteps} from '../camera/scope.mjs'

assert.equal(process.argv.length,3)
const input=realpathSync.native(process.argv[2])
const out=join(dirname(input),'tool-camera')
inspectContent()
assert.equal(sha(foundationBytes(readFileSync(registry),root)),plan.content)
mkdirSync(out)
mkdirSync(join(out,'logs/steps'),{recursive:true})
const {step,ledger}=recorder(out)
const args=[process.execPath,'--import','tsx',join(root,'qa/camera/cover-cross.mjs'),input,join(out,'cross')]
for(const [key,tail] of [['cover-cross',[]],['cover-audit',['--audit']]]){
  await step(key,join(root,'workshop'),[...args,...tail],{collect:true})
}
const rows=ledger()
assert.deepEqual(checkCameraSteps('cover',rows),[])
console.log(JSON.stringify({scope:'workshop',rows}))
