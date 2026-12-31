// Exercise the existing entry points before touching an output directory.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {existsSync, mkdtempSync, mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {readRoster, inspectContent, root} from '../../scripts/paths.mjs'

const roster=readRoster()
inspectContent()
if(roster.mode==='foundation'){
  const cache=join(root,'.cache')
  mkdirSync(cache,{recursive:true})
  const dest=join(mkdtempSync(join(cache,'workshop-guards-')),'must-not-exist')
  const node=process.execPath, python=process.env.WORKSHOP_PYTHON||'python'
  function rejected(name,cwd,program,...args){
    const r=spawnSync(program,args,{cwd,encoding:'utf8',windowsHide:true,timeout:30000})
    assert.ifError(r.error)
    assert(r.status!==0&&r.status!==null&&r.stderr.includes('E_NO_PRODUCTION'),name+' '+r.stderr)
    assert(!existsSync(dest),name)
    console.log('REJECT',name,'E_NO_PRODUCTION')
  }
  for(const [name,script,...args] of [
    ['preview','scripts/run.mjs','preview'],['play','scripts/run.mjs','test:play'],
    ['dual','qa/dual/run.mjs','all',dest],['acceptance','scripts/acceptance.mjs','1.0.0',dest],
    ['game-cover','qa/camera/run.mjs','cover',dest],
    ['author','scripts/release.mjs','1.0.0',dest],['paired','qa/release/run.mjs','1.0.0',dest]
  ])rejected(name,root,node,script,...args)
  rejected('assembler',join(root,'workshop'),node,'tools/release-author.mjs','--version','1.0.0','--out',dest)
  for(const suite of ['all','author','docs'])rejected('delivery-'+suite,root,python,'-I','-B','-X','utf8',
    'qa/release/exercise.py',dest,'0'.repeat(64),'guard','--suite',suite)
}else{
  assert(roster.scope.entries.length&&roster.suites.current.includes(roster.scope.defaultKey))
  console.log('Production registered. No game acceptance or approval requested.')
}
