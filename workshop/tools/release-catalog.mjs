import assert from 'node:assert/strict'
import {lstatSync,mkdirSync,readFileSync,realpathSync,writeFileSync} from 'node:fs'
import {dirname,resolve} from 'node:path'
import {tsImport} from 'tsx/esm/api'
import {documents as catalogFiles,installed,modelBytes,proposal} from '../../art-review/author/edition.mjs'

// A change to the internal catalogue or a new file in author/ does not grant
// permission to distribute it. Only these named files enter the author kit.
const documents=['ASSETS','CAPABILITIES','EXPORT','INTERACTION','LAYOUT','LEVEL-DESIGN',
  'LEVEL-FORMAT','LIMITATIONS','PARTS','QUICKSTART','TESTING','TRANSFER','TROUBLESHOOTING','VISUAL-QUALITY']
const notices=['ajv','esbuild','fast-deep-equal','fast-uri','json-schema-traverse',
  'noble-hashes','rapier3d-compat','require-from-string','three','vite']
const templates=['AGENTS.md','tests/author.test.mjs']
const files=['.gitattributes','.gitignore','package.json','package-lock.json','README.md',...templates,
  ...documents.map(n=>'docs/'+n+'.md'),'licenses/ASSETS.md','licenses/LIBRARIES.md',
  ...notices.map(n=>'licenses/'+n+'.txt'),
  ...['files','level','pack','play','site'].map(n=>'tools/'+n+'.mjs')]
export const authorFiles=Object.freeze(Object.fromEntries([
  ...files.map(name=>[name,'author/'+name+(templates.includes(name)?'.template':'')]),
  ...['environment','transfer','batch'].map(n=>['tools/'+n+'.mjs','tools/'+n+'.mjs'])
]))

const {auditCatalog}=await tsImport('./intake-assets.ts',import.meta.url)

function file(path){
  const stat=lstatSync(path)
  assert(stat.isFile()&&stat.nlink===1&&realpathSync.native(path)===path,'E_PATH '+path)
  return readFileSync(path)
}

// Build only the public subset. No catalogue plan, selected examples or
// source archives. Audit the staged bytes using the same rules as intake.
export function buildCatalog(out){
  const source=resolve('../art-review/catalog'),dest=resolve(out,'catalog')
  const index=file(resolve('tools/author-pins.json'))
  const pins=JSON.parse(index)
  assert.deepEqual(pins,proposal,'E_PROOF review the author edition and compatibility index')
  function put(name,bytes){
    const path=resolve(dest,name)
    mkdirSync(dirname(path),{recursive:true})
    assert.equal(realpathSync.native(dirname(path)),dirname(path),'E_PATH '+path)
    writeFileSync(path,bytes,{flag:'wx'})
  }
  put('pins.json',index)
  put('choose.mjs',file(resolve(source,'choose.mjs')))
  for(const [name,bytes] of catalogFiles)put(name,bytes)
  for(const row of installed)put('objects/'+row.sha256+'.glb',modelBytes(row))
  const audit=auditCatalog(dest,true)
  assert.deepEqual(audit,{assets:65,models:65,bytes:85771544},'E_CATALOG approved release scope')
  return audit
}
