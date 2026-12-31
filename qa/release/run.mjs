// A paired candidate always starts with two empty directories. No git worktrees,
// shared object stores, installed dependencies or pre-existing staging folders.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync} from 'node:fs'
import {dirname, isAbsolute, join, relative, resolve} from 'node:path'
import {verifyCheckout, root} from '../../scripts/verify-clean.mjs'
import {requireProduction} from '../../scripts/paths.mjs'
import {recorder} from '../dual/record.mjs'
import {sha} from '../dual/digest.mjs'

const [version, destination, ...extra] = process.argv.slice(2)
assert(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-rc\.[1-9]\d*)?$/.test(version)
  && destination && !extra.length, 'npm run qa:release -- X.Y.Z[-rc.N] <new external directory>')
requireProduction()
const source = realpathSync.native(root)
const run = resolve(destination)
const rel = relative(source,run).replaceAll('\\','/')
assert(isAbsolute(rel) || rel.startsWith('../'), 'E_EXTERNAL use a directory outside the checkout')
assert(!existsSync(run) && realpathSync.native(dirname(run))===dirname(run),'E_DESTINATION')
assert(process.env.npm_execpath, 'run from npm')
const {entries, ...start} = verifyCheckout(source)
const save = (name,value) => writeFileSync(join(run,name),JSON.stringify(value,null,2)+'\n',{flag:'wx'})
const {step,ledger} = recorder(run)
const python = process.env.WORKSHOP_PYTHON || 'python'
const cache = process.env.WORKSHOP_NPM_CACHE || join(source,'.cache/npm')
mkdirSync(run)
mkdirSync(join(run,'logs/steps'),{recursive:true})
mkdirSync(join(run,'empty'))
save('opening.json',{...start,version})
const kits = []
const env = {WORKSHOP_NPM_CACHE:cache, GIT_ALTERNATE_OBJECT_DIRECTORIES:''}
try {
  for(const side of ['a','b']) {
    const checkout = join(run,'source-'+side)
    const dest = join(run,'build-'+side)
    await step('checkout-'+side,source,['git','clone','--quiet','--no-local','--no-hardlinks',
      '--single-branch','--branch','main','--template='+join(run,'empty'),
      '-c','core.autocrlf=false','-c','core.longpaths=true','--',source,checkout])
    await step('detach-'+side,checkout,['git','remote','remove','origin'])
    assert.equal(execFileSync('git',['remote'],{cwd:checkout,encoding:'utf8'}),'')
    const before = verifyCheckout(checkout,{pristine:true})
    assert.equal(before.commit,start.commit)
    assert.deepEqual(before.entries,entries)
    const npm = (name,...rest) => step(name+'-'+side,checkout,
      [process.execPath,process.env.npm_execpath,'run',name,...rest],{env})
    await npm('setup','--','--prefer-offline')
    if(side==='a') await npm('build')
    await step('author-'+side,join(checkout,'workshop'),[process.execPath,'tools/release-author.mjs',
      '--version',version,'--out',dest],{env})
    const meta = JSON.parse(readFileSync(join(dest,'build.json')))
    assert.deepEqual([meta.origin.commit,meta.version,meta.origin.dirty],[start.commit,version,false])
    kits.push(meta)
    const {entries:files, ...after} = verifyCheckout(checkout)
    assert.deepEqual(files,entries)
    assert.equal(after.commit,start.commit)
    save('verified-'+side+'.json',after)
  }
  assert.deepEqual(kits[0],kits[1])
  await step('readback',source,[python,'-I','-B','-X','utf8','qa/release/verify.py',start.commit,
    join(run,'build-a'),join(run,'build-b')])
  const {entries:files,...end} = verifyCheckout(source)
  assert.deepEqual(files,entries)
  assert.equal(end.commit,start.commit)
  const steps = ledger()
  assert(steps.every(r=>r.status===0))
  const result = {commit:start.commit,content:start.content,version,sha256:kits[0].sha256,
    contents:kits[0].contents,scope:'engineering',files:kits[0].files,bytes:kits[0].bytes,
    steps:sha(readFileSync(join(run,'logs/steps.jsonl')))}
  save('result.json',result)
  console.log(JSON.stringify(result))
} catch(error) {
  save('failure.json',{error:String(error)})
  throw error
}
