import {requireProduction} from './paths.mjs'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {join, resolve} from 'node:path'
import {verifyCheckout, root} from './verify-clean.mjs'

requireProduction()
const [version, output, ...rest] = process.argv.slice(2)
assert(version && output && !rest.length, 'npm run release:author -- X.Y.Z[-rc.N] <new directory>')
const dest = resolve(output)
const before = verifyCheckout(root)
const opts = {cwd:join(root,'workshop'),stdio:'inherit',windowsHide:true}
execFileSync(process.execPath,['tools/release-author.mjs','--version',version,'--out',dest],opts)
execFileSync(process.env.WORKSHOP_PYTHON || 'python',
  ['-I','-B','-X','utf8','../qa/release/verify.py',before.commit,dest], opts)
const after = verifyCheckout(root)
assert.equal(after.commit,before.commit)
assert.equal(after.content,before.content)
console.log('Author ZIP verified at',dest)
