import {expect,it} from 'vitest'
import {mkdirSync,mkdtempDisposableSync,readFileSync,writeFileSync} from 'node:fs'
import {dirname,join,resolve} from 'node:path'
import {approvedCatalog,checkSimReady,digest} from './intake-assets.ts'
import {searchAssets} from '../contracts/author-guide.ts'
import {exportGame} from '../author/tools/play.mjs'

const catalog=resolve('../art-review/catalog')
const read=name=>readFileSync(join(catalog,name))
const evidence=()=>JSON.parse(read('simready.json'))
const rows=JSON.parse(read('assets.json')).assets.filter(row=>row.pack==='nvidia-simready')
const golf='nvidia-simready/misc-golfball-a03@1',pump='nvidia-simready/cleaning-soapdispenser-d01@1'
const radio='nvidia-simready/appliance-radio-old-a01@1'

it('checks every SimReady authorisation and keeps original path case, USD variant and version',()=>{
  const proof=evidence()
  const records=checkSimReady(rows.toReversed(),proof)
  expect(records.size).toBe(16)
  expect(records.get(radio).converter.version).toBe(1)
  expect(records.get(golf).original).toMatch(/misc_golfBall_a03\/simready_usd\/sm_misc_golfBall_a03_01\.usd$/)
  expect(records.get('nvidia-simready/decor-book-taiwanese-c10@1').original).toMatch(/_01\.usda$/)
  expect(proof.records.filter(row=>row.converter.version===2)).toHaveLength(15)
  const {verify}=approvedCatalog(catalog)
  for(const row of rows){
    const r=records.get(row.id)
    const result=searchAssets(rows,row.id)
    expect(result).toMatchObject({matched:1,restricted:0,results:[{id:row.id,sha256:row.sha256,license:'CC-BY-4.0'}]})
    for(const patch of [{inputHash:'0'.repeat(64)},{source:'https://example.org/'},{license:'CC0-1.0'},
      {id:'cozy-home/fake@1',proof:'grab3d.json',license:'CC0-1.0'}]){
      const altered={...row,...patch}
      expect(searchAssets([altered],altered.id)).toMatchObject({status:'受限',restricted:1,results:[]})
    }
    expect(verify(row)).toMatchObject({id:row.id,source:r.source,original:r.original,notice:r.notice,changes:r.changes,
      author:'NVIDIA',license:'CC-BY-4.0',terms:'https://creativecommons.org/licenses/by/4.0/',
      revision:'c87614185fef57102b9c9dc1d44b5fa7a2a5d844'})
  }
})

it('rejects broken v2 evidence independently of ordering and file-level pins',()=>{
  const remove=(record,name)=>{record.files=record.files.filter(f=>!f.path.endsWith(name))}
  for(const [name,change] of Object.entries({
    case:r=>{r.slug=r.slug.toLowerCase()},
    revision:r=>{r.revision='0'.repeat(40)},
    package:r=>{r.packageId='simready.hf.nvidia.simready-assets.foreign.1'},
    licence:r=>{r.files.find(f=>f.path==='.metadata/LICENSE.txt').sha256='0'.repeat(64)},
    bom:r=>remove(r,'packaging.bom.json'),
    materials:r=>remove(r,'.mdl'),
    physics:r=>remove(r,'physics.usda'),
    root:r=>remove(r,'sm_'+r.slug+'_01.usd'),
    redirected:r=>{r.files.push({...r.files[0],path:'../other'})},
    duplicate:r=>{r.files.push(r.files[0])},
    version:r=>{r.converter.version=1},
    linkage:r=>{delete r.converter.nodes.find(n=>n.joint).joint},
    geometry:r=>{r.converter.nodes[0].usdBody='/RootNode/Geometry/../another'},
    index:r=>{r.converter.nodes[0].node='/nodes/999'},
    attribution:r=>{r.notice='© NVIDIA · misc_golfBall_a03 · CC BY 4.0'}
  })){
    const proof=evidence()
    change(proof.records.find(r=>r.id===pump))
    expect(()=>checkSimReady(rows,proof),name).toThrow('E_PROOF')
  }
})

it('includes each selected asset and the full licence in both offline exports',()=>{
  mkdirSync('.cache',{recursive:true})
  const tmp=mkdtempDisposableSync(resolve('.cache/credits-'))
  try{
    const root=tmp.path
    const save=(name,bytes)=>{
      mkdirSync(dirname(join(root,name)),{recursive:true})
      writeFileSync(join(root,name),bytes,{flag:'wx'})
    }
    const by=read('CC-BY-4.0.txt')
    for(const name of ['assets.json','simready.json','CC-BY-4.0.txt'])save('runtime/catalog/'+name,read(name))
    save('runtime/catalog/pins.json',readFileSync('tools/intake-pins.json'))
    for(const name of ['ASSETS.md','LIBRARIES.md'])save('licenses/'+name,readFileSync('author/licenses/'+name))
    const player={'assets/test.css':'body{}','assets/test.js':'void 0',
      'index.html':'<html><head><link href="/assets/test.css"></head><body><script src="/assets/test.js"></script></body></html>'}
    const release=digest(Object.entries(player).map(([name,bytes])=>{
      save('runtime/dist/'+name,bytes)
      return digest(bytes)+'\t'+Buffer.byteLength(bytes)+'\t'+name+'\n'
    }).join(''))
    const id='credits',revision=1,base='projects/'+id+'/data/'
    const assets=[pump,golf].map(id=>rows.find(row=>row.id===id))
    for(const row of assets)save(base+'models/'+row.sha256+'.glb',read('objects/'+row.sha256+'.glb'))
    const layout={credit:'untrusted note'}
    const entries={'art.json':{...layout,assets},'layout.json':layout,'level.json':{id,revision,scene:{art:'art@1'}}}
    const files=Object.entries(entries).map(([name,data])=>{
      const raw=Buffer.from(JSON.stringify(data))
      save(base+'levels/'+id+'/1/'+name,raw)
      return {name,bytes:raw.length,sha256:digest(raw)}
    })
    const proposal={key:id+'@1',players:{release},files}
    const output=exportGame({root,id,revision,proposal})
    const proof=evidence()
    for(const path of [output.html,join(output.site,'index.html')]){
      const html=readFileSync(path,'utf8')
      const credits=html.slice(html.indexOf('<details id="model-credits"'))
      expect(credits).not.toContain(radio)
      expect(credits).not.toContain(layout.credit)
      const sections=credits.match(/<section>.*?<\/section>/gs)
      expect(sections).toHaveLength(2)
      for(const asset of assets){
        const r=proof.records.find(row=>row.id===asset.id)
        const section=sections.find(s=>s.includes(asset.id))
        for(const field of [r.notice,r.source,r.changes,r.revision,r.license,proof.terms])expect(section).toContain(field)
      }
      const full=credits.match(/<pre>(.*?)<\/pre>/s)[1].replaceAll('&lt;','<').replaceAll('&gt;','>')
        .replaceAll('&quot;','"').replaceAll('&#39;',"'").replaceAll('&amp;','&')
      expect(digest(full)).toBe(digest(by))
    }
  }finally{tmp.remove()}
})
