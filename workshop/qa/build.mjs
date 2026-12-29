// Private QA build. Never build into dist, dist-test or distribution directories.
import {build} from 'vite'
import {mkdtempSync,mkdirSync,realpathSync} from 'node:fs'
import {join,resolve,relative} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'

export async function buildControlled(args=[]){
  let parent='evidence'
  if(args.length){
    // Keep independent camera builds out of the downstream CT build inventory.
    assert(args.length===2&&args[0]==='--camera','expected --camera <existing run directory>')
    const base=fileURLToPath(new URL('../../.cache/camera/',import.meta.url))
    parent=realpathSync.native(args[1])
    assert.equal(parent,resolve(args[1]))
    assert.match(relative(base,parent),/^(?:scenarios|full|compat)-[\w-]+$/)
  }else mkdirSync(parent,{recursive:true})
  const outDir=mkdtempSync(join(parent,'controlled-').replaceAll('\\','/'))
  await build({mode:'observe',define:{'import.meta.env.CT_INTERNAL':'true'},build:{outDir,emptyOutDir:false}})
  return outDir
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
  console.log(await buildControlled(process.argv.slice(2)))
