// Offline reviewer utility. Write candidates outside the approved store.
// The issuer never downloads, converts, or approves new objects at build time.
import assert from 'node:assert/strict'
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {catalogBytes} from '../../reference-library/delivery/resources.mjs'
import {checkGlb,digest} from '../../workshop/tools/intake-assets.ts'
import {describe} from '../../workshop/tools/project-assets/project.ts'
import {optimize} from '../../workshop/tools/project-assets/glb.ts'

const [converted,originals,out,...extra]=process.argv.slice(2)
assert(out&&!extra.length,'prepare.mjs <converted USD dir> <raw GLB dir> <new review dir>')
const read=path=>JSON.parse(readFileSync(path))
const plan=read(join(import.meta.dirname,'selection.json'))
const base=read(resolve(import.meta.dirname,'../catalog/assets.json'))
const {items}=JSON.parse(catalogBytes(base.assets))
mkdirSync(out)
mkdirSync(join(out,'objects'))
function put(name,data){
  writeFileSync(join(out,name),data,{flag:'wx'})
}
function keep(asset,model){
  checkGlb(model,asset.id)
  assert.equal(model.length,asset.bytes)
  assert.equal(digest(model),asset.sha256)
  put('objects/'+asset.sha256+'.glb',model)
}
const sim={schemaVersion:1,terms:'https://creativecommons.org/licenses/by/4.0/',license:'CC-BY-4.0',records:[]}
for(const slug of Object.keys(plan.simready)){
  const folder=join(converted,slug)
  const proof=read(join(folder,'proof.json'))
  assert.equal(proof.slug,slug)
  keep(proof,readFileSync(join(folder,'model.glb')))
  sim.records.push({...proof,proof:'simready-extra.json'})
}
const records=[]
for(const [code,tags] of Object.entries(plan.glb)){
  const row=items.find(r=>r.id===code)
  const raw=readFileSync(join(originals,code+'.glb'))
  assert.equal(digest(raw),row.intake.sha256)
  const file=row.intake.reduced?optimize(raw,code,row.intake.reduced.recipe):raw
  const {entry}=describe(row,file)
  const {proofHash,suggestedPivot,...fields}=entry
  const model={...fields,id:row.source+'/'+code.toLowerCase()+'@1',proof:'manifest.json',
    tags:[...new Set([...entry.tags,...tags])],style:'realistic'}
  keep(model,file)
  records.push({code,model,intake:row.intake})
}
put('simready-extra.json',JSON.stringify(sim,null,2)+'\n')
put('manifest.json',JSON.stringify({schemaVersion:1,records},null,2)+'\n')
