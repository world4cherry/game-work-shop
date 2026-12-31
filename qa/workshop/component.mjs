// Issuer-only processes. Never import code from a distribution under review.
import assert from 'node:assert/strict'
import {resolve,join,relative,isAbsolute,sep} from 'node:path'
import {realpathSync} from 'node:fs'
import {root,verifyCheckout} from '../../scripts/verify-clean.mjs'
import {readRoster,inspectContent} from '../../scripts/paths.mjs'

const [job,...args]=process.argv.slice(2)
function inspect(directory,pristine=false){
  const {entries,writes,...source}=verifyCheckout(directory,{pristine})
  const {mode,scope}=readRoster(directory)
  inspectContent(directory)
  return {...source,mode,dataRef:scope.dataRef}
}

if(job==='inspect'){
  assert(args.length===1||args.length===2&&args[1]==='pristine')
  console.log(JSON.stringify(inspect(resolve(args[0]),args.length===2)))
}else if(job==='derive'){
  // Recompute all transformed public files from this trusted checkout. Read the
  // verified component only as data, including licenses and model bytes.
  assert.equal(args.length,1)
  const author=resolve(args[0])
  const {library}=await import('../../reference-library/delivery/library.mjs')
  const {resources}=await import('../../reference-library/delivery/resources.mjs')
  const {file,sha}=await import('../../reference-library/delivery/files.mjs')
  const assets='runtime/catalog/assets.json'
  const files=new Map([['author/'+assets,file(author,assets)]])
  for(const [path,bytes] of await library(author))files.set('reference-library/'+path,bytes)
  resources(files)
  files.delete('author/'+assets)
  console.log(JSON.stringify(Object.fromEntries([...files].map(([p,b])=>[p,sha(b)]))))
}else{
  const [version,dest]=args
  assert(['standard','complete'].includes(job)&&args.length===2&&isAbsolute(dest)&&resolve(dest)===dest)
  const rel=relative(root,dest)
  assert(isAbsolute(rel)||rel.startsWith('..'+sep),'E_EXTERNAL')
  const before=inspect(root)
  if(job==='standard'){
    assert.equal(process.cwd(),realpathSync.native(join(root,'workshop')))
    const {workshopStandard}=await import('../../workshop/tools/release-author.mjs')
    await workshopStandard(version,dest)
  }else{
    const {assembleWorkshop}=await import('../../reference-library/delivery/build.mjs')
    const report=await assembleWorkshop(dest,version)
    assert.equal(report.origin.commit,before.commit)
  }
  assert.deepEqual(inspect(root),before,'E_CHANGED workshop source')
}
