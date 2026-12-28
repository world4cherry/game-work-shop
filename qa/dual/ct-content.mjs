// Unscored content-boundary checks. Run from workshop with node --import tsx.
// Every variant has its own directory. Originals are only read, never changed.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fixtureLevels,models,regular} from '../../scripts/paths.mjs'
import {publicContent} from '../../workshop/qa/ct-plan.mjs'
import {publicDigest} from './ct-review.mjs'
import {fixture} from './ct-probes.mjs'
import {sha} from './ct-expect.mjs'

const [destination,...rest]=process.argv.slice(2)
assert(destination&&!rest.length,'ct-content NEW_DIR')
const root=resolve(destination)
mkdirSync(root)
const save=(dir,name,bytes)=>writeFileSync(join(dir,name),bytes,{flag:'wx'})
const base=fixture({level:'motion',seed:42})
const data=join(fixtureLevels,'interaction','3')
const level=JSON.parse(regular(join(data,'level.json')))
assert.equal(level.id+'@'+level.revision,'interaction@3')
const art=JSON.parse(regular(join(data,'art.json')))
assert(level.scene.art&&art.assets.length)
const results=[]
for(const [name,source,reason] of [
  ['embedded',base],['registered',level],
  ['undeclared-art',base,/E_CT_UNDECLARED_ART/],['missing-art',level,/ENOENT.*art\.json/],
  ['missing-model',level,/ENOENT.*\.glb/],['wrong-size',level,/E_CT_MODEL/],['wrong-asset',level,/E_CT_MODEL/]
]){
  const dir=join(root,name),levels=join(dir,'levels')
  const key=source.id+'/'+source.revision,folder=join(levels,key)
  mkdirSync(folder,{recursive:true})
  const bytes=Buffer.from(JSON.stringify(source))
  save(folder,'level.json',bytes)
  if(name!=='embedded'&&name!=='missing-art'){
    const doc=structuredClone(art)
    if(name==='wrong-size')doc.assets[0].bytes++
    save(folder,'art.json',JSON.stringify(doc))
    if(!['undeclared-art','missing-model'].includes(name)){
      const dst=join(dir,'models')
      mkdirSync(dst)
      for(const digest of new Set(art.assets.map(a=>a.sha256))){
        const file=digest+'.glb',buf=regular(join(models,file))
        assert.equal(sha(buf),digest)
        if(name==='wrong-asset'&&digest===art.assets[0].sha256)buf[0]^=1
        save(dst,file,buf)
      }
    }
  }
  const product=()=>publicContent(source,levels)
  const check=()=>publicDigest(dir,source)
  if(reason){
    assert.throws(product,reason)
    assert.throws(check,reason)
    results.push({name,rejected:true})
  }else{
    const digest=product()
    assert.equal(digest,check())
    if(name==='embedded')assert.equal(digest,sha(sha(bytes)+'\t'+bytes.length+'\tlevels/'+key+'/level.json\n'))
    results.push({name,digest})
  }
}
save(root,'checks.json',JSON.stringify(results,null,2)+'\n')
console.log('CT content',results.map(r=>r.name))
