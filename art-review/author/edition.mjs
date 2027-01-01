// The research catalogue, deployment fixtures and signed legacy conversions
// keep their original identities. Only the author distribution is projected.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {lstatSync,readFileSync,readdirSync,realpathSync} from 'node:fs'
import {resolve} from 'node:path'

const root=import.meta.dirname
const upstream=resolve(root,'../catalog')
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
function file(name,expected){
  const path=resolve(root,name),stat=lstatSync(path)
  assert(stat.isFile()&&stat.nlink===1&&realpathSync.native(path)===path,'E_PATH '+path)
  const bytes=readFileSync(path)
  if(expected)assert.equal(sha(bytes),expected,'E_PROOF '+name)
  return bytes
}
const plan=JSON.parse(file('selection.json'))
const original=JSON.parse(file('../../workshop/tools/intake-pins.json'))
const source=JSON.parse(file('../catalog/assets.json',original['assets.json'])).assets
const keep=new Set(plan.keep)
export const legacy=source.filter(a=>a.proof==='grab3d.json'&&!keep.has(a.id))
const standard=source.filter(a=>a.proof!=='grab3d.json'||keep.has(a.id))
assert.equal(keep.size,plan.keep.length)
assert.equal(standard.filter(a=>a.proof==='grab3d.json').length,keep.size,'Unknown default ID')
const usd=file('simready-extra.json'),glb=file('manifest.json')
const extra=JSON.parse(usd).records
export const promoted=JSON.parse(glb).records
assert.deepEqual(extra.map(a=>a.slug),Object.keys(plan.simready))
assert.deepEqual(promoted.map(a=>a.code),Object.keys(plan.glb))
export const additions=[
  ...extra.map(({slug,revision,notice,changes,packageId,packageHash,files,converter,...asset})=>asset),
  ...promoted.map(r=>r.model)
]
const objects=new Set(additions.map(a=>a.sha256))
assert.deepEqual(readdirSync(resolve(root,'objects')).sort(),[...objects].map(h=>h+'.glb').sort())
export const installed=[...standard,...additions]
// Both the workbench and the author tools verify the same CC BY identities.
// A licence record is independent of the part and interaction registries.
export const attribution=installed.filter(a=>a.license==='CC-BY-4.0')
  .map(({id,version,sha256,inputHash,license,source,proof,conversion,bytes})=>
    ({id,version,sha256,inputHash,license,source,proof,conversion,bytes}))
for(const key of ['id','sha256']){
  const all=[...installed,...legacy]
  assert.equal(new Set(all.map(a=>a[key])).size,all.length,'Duplicate '+key)
}
const index=assets=>Buffer.from(JSON.stringify({schemaVersion:1,assets},null,2)+'\n')
export const documents=new Map([
  ['assets.json',index(installed)],['legacy.json',index(legacy)],
  ['simready-extra.json',usd],['manifest.json',glb],
  ...Object.entries(original).filter(([key])=>key!=='assets.json')
    .map(([key,hash])=>[key,file(resolve(upstream,key),hash)])
])
export const proposal=Object.fromEntries([...documents].map(([k,v])=>[k,sha(v)]))
export function modelBytes({sha256,bytes}){
  assert.match(sha256,/^[a-f0-9]{64}$/)
  const data=file(resolve(objects.has(sha256)?root:upstream,'objects',sha256+'.glb'),sha256)
  assert.equal(data.length,bytes)
  return data
}
