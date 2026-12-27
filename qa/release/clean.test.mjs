import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdirSync,mkdtempSync,writeFileSync,unlinkSync,linkSync} from 'node:fs'
import {join} from 'node:path'
import test from 'node:test'
import {root,verifyCheckout} from '../../scripts/verify-clean.mjs'

const output=join(root,'.cache','boundary-tests')
mkdirSync(output,{recursive:true})
const repo=mkdtempSync(join(output,'checkout-'))
const git=(...args)=>execFileSync('git',['-c','user.name=Engineering QA','-c','user.email=qa@localhost',
  '-c','commit.gpgsign=false','-c','core.autocrlf=false',...args],{cwd:repo,windowsHide:true})
const path=file=>join(repo,file)
const put=(file,data)=>writeFileSync(path(file),data)
const check=()=>verifyCheckout(repo)
git('init','-q','-b','main','--template=')
mkdirSync(path('.git/objects/info'),{recursive:true})
put('source.txt','test\n')
put('.gitignore','.cache/\n*.log\n')
git('add','--','source.txt','.gitignore')
git('commit','-qm','Clean boundary fixture')
const initial=check()
test('a .git file pointing into another checkout is not independent',()=>{
  const other=mkdtempSync(join(output,'linked-'))
  writeFileSync(join(other,'.git'),'gitdir: '+path('.git')+'\n')
  assert.throws(()=>verifyCheckout(other),/E_METADATA/)
  assert.equal(check().content,initial.content)
})
test('reject a common metadata directory before asking Git to read it',()=>{
  put('.git/commondir','.\n')
  try {assert.throws(check,/E_COMMON_DIR/)}
  finally {unlinkSync(path('.git/commondir'))}
  assert.equal(check().content,initial.content)
})
test('empty installation and ordinary cache are distinct',()=>{
  assert.equal(verifyCheckout(repo,{pristine:true}).tracked,2)
  mkdirSync(path('.cache'))
  put('.cache/current.log','local')
  assert.equal(check().content,initial.content)
  assert.throws(()=>verifyCheckout(repo,{pristine:true}),/E_EXTRA_DIR/)
})
test('ignored output outside a write area is rejected even if Git is clean',()=>{
  put('foreign.log','untracked')
  assert.equal(git('status','--porcelain').length,0)
  assert.throws(check,/E_EXTRA/)
  unlinkSync(path('foreign.log'))
  assert.equal(check().content,initial.content)
})
test('tracked bytes are read even if the index ignores modifications',()=>{
  git('update-index','--assume-unchanged','source.txt')
  put('source.txt','other\n')
  assert.throws(check,/E_CHANGED/)
  put('source.txt','test\n')
  git('update-index','--no-assume-unchanged','source.txt')
  assert.equal(check().content,initial.content)
})
test('a staged-only change invalidates a candidate',()=>{
  put('source.txt','different\n')
  git('add','--','source.txt')
  put('source.txt','test\n')
  assert.throws(check,/E_DIRTY/)
  git('add','--','source.txt')
  assert.equal(check().content,initial.content)
})
test('missing source and shared file identity are detected',()=>{
  unlinkSync(path('source.txt'))
  assert.throws(check,/E_MISSING/)
  put('source.txt','test\n')
  linkSync(path('source.txt'),path('.cache/shared'))
  assert.throws(check,/E_SHARED/)
  unlinkSync(path('.cache/shared'))
  assert.equal(check().content,initial.content)
})
test('an alternate object store is refused',()=>{
  put('.git/objects/info/alternates','')
  assert.throws(check,/E_ALTERNATES/)
  unlinkSync(path('.git/objects/info/alternates'))
  assert.equal(check().content,initial.content)
})
test('wrong branch is not a release candidate',()=>{
  git('switch','-qc','feature')
  assert.throws(check,/E_BRANCH/)
  git('switch','-q','main')
  assert.equal(check().content,initial.content)
})
test('tracked evidence cannot be disguised as a clean release',()=>{
  put('attempt.log','generated')
  git('add','-f','--','attempt.log')
  git('commit','-qm','Out-of-scope fixture')
  assert.throws(check,/E_OUTPUT/)
})
