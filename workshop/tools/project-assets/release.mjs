// Only the standard author distribution includes project GLB identities.
// The licence validator, the player schema and the production build are
// unchanged. Supply the SAME fixed data to Vite and the Node author tools.
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
import {attribution,promoted} from '../../../art-review/author/edition.mjs'

export const provenancePath=resolve(import.meta.dirname,'../../contracts/parts/provenance.json')
const originals=JSON.parse(readFileSync(provenancePath))
assert.deepEqual(originals,attribution,'E_PROJECT_PIN approved attribution differs from installed assets')
const registered=new Set(originals.map(r=>r.sha256))
const aliases=new Map(promoted.map(r=>[r.code,r.model]))
const {entries}=JSON.parse(readFileSync(new URL('./pins.json',import.meta.url)))
// The verified licence selects the player treatment, never a library code.
export function provenanceFor(entries){
  const hashes=new Set(),additional=[]
  for(const [key,pin] of Object.entries(entries)){
    assert(/^[A-Z][A-Z0-9]{1,7}-\d{4,5}$/.test(key)&&!hashes.has(pin.sha256)&&
      [pin.sha256,pin.record].every(v=>/^[a-f0-9]{64}$/.test(v))&&
      ['cozy','realistic','unclassified'].includes(pin.style)&&
      Number.isSafeInteger(pin.bytes)&&pin.bytes>0&&pin.bytes<=12_000_000,'E_PROJECT_PIN '+key)
    // A promoted model may retain only its exact original project ID.
    const alias=aliases.get(key)
    if(alias||registered.has(pin.sha256))
      assert(alias&&alias.sha256===pin.sha256&&alias.bytes===pin.bytes&&alias.license===pin.license,'E_PROJECT_PIN '+key)
    hashes.add(pin.sha256)
    if(pin.license==='CC0-1.0')continue
    assert.equal(pin.license,'CC-BY-4.0','E_PROJECT_LICENSE '+key)
    additional.push({id:'project/'+key.toLowerCase()+'@1',sha256:pin.sha256,bytes:pin.bytes,license:pin.license})
  }
  return JSON.stringify([...originals,...additional])
}
export const authorProvenance=provenanceFor(entries)
export const authorData={
  name:'author-asset-identities',
  setup(build){
    build.onLoad({filter:/[/\\]parts[/\\]provenance\.json$/},({path})=>{
      if(resolve(path)===provenancePath)return {contents:authorProvenance,loader:'json'}
    })
  }
}
export const playerData={
  name:'author-asset-identities',enforce:'pre',
  load(id){
    if(resolve(id)===provenancePath)return authorProvenance
  }
}
