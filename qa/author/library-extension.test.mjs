// No network or checkout edits. A seventh source is just additional registration
// and file data. Use two different identities with the same display name.
import {installed} from '../../art-review/author/edition.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {register,books,profiles,registry} from '../../reference-library/delivery/sources.mjs'
import {connect,catalogBytes} from '../../reference-library/delivery/resources.mjs'
import {attachFiles,pinProposal} from '../../reference-library/delivery/intake.mjs'
import {provenanceFor} from '../../workshop/tools/project-assets/release.mjs'
import {objectProof} from '../../workshop/tools/project-assets/identity.ts'
import {checkRow,reference} from '../../workshop/tools/project-assets/project.ts'

const sha=data=>createHash('sha256').update(data).digest('hex')
const read=name=>JSON.parse(readFileSync(new URL('../../'+name,import.meta.url)))
const rev='a'.repeat(40),source='fixture-lab',id='ZZ-0001'
const upstream='https://huggingface.co/datasets/Example/Props/tree/'+rev
const book={id:source,prefix:'ZZ',count:1,sha256:sha('fixture'),file:source+'/catalog.xls',upstream}
const policy={intake:'manifest',path:'objects/{directory}/object.glb',license:'CC-BY-4.0',
  declaration:'LICENSE',style:'realistic',author:'Example maker'}
const path='objects/tripod/object.glb'
const row={id,source,row:2,name:'摄影三脚架',category:'摄影',format:'GLB',license:'CC BY 4.0',directory:'tripod',
  sourceBytes:8000,sourceUrl:upstream+'/objects/tripod',downloadUrl:upstream.replace('/tree/','/resolve/')+'/'+path+'?download=true'}
const empty={schemaVersion:1,origins:{},conflicts:{},reduced:{},files:{}}
const data={...empty,origins:{ZZ:'Example/Props/resolve/'+rev},files:{[id]:[path,4000,sha('model')]}}
const registerExtra=(profile=policy)=>register([...books,book],{...profiles,[source]:profile})
const join=(registered,record=row,inventory=data)=>attachFiles(connect([record],[],registered),registered,inventory)
const pins=(registered,entries)=>pinProposal(Buffer.from(JSON.stringify({items:entries})),registered).entries

test('A new source starts searchable only, then uses the same manifest, provenance and licence handlers',()=>{
  const known=register([...books,book],profiles)
  const indexed=join(known,row,empty)
  assert.equal(indexed[0].status,'external-glb')
  assert.equal(indexed[0].intake.route,'catalog-only')
  assert.deepEqual(pins(known,indexed),{})
  const configured=registerExtra()
  const approved=join(configured)
  assert.equal(approved[0].intake.route,'original')
  assert.equal(approved[0].intake.author,policy.author)
  const permitted=pins(configured,approved)
  assert.equal(permitted[id].style,'realistic')
  const meta=JSON.parse(provenanceFor(permitted)).at(-1)
  assert.deepEqual(meta,{id:'project/zz-0001@1',sha256:sha('model'),bytes:4000,license:'CC-BY-4.0'})
  const zero=registerExtra({...policy,license:'CC0-1.0'})
  assert.equal(provenanceFor(pins(zero,join(zero,{...row,license:'CC0-1.0'}))),provenanceFor({}))
  assert.throws(()=>provenanceFor({[id]:{...permitted[id],license:'unknown'}}),/E_PROJECT_LICENSE/)
  assert.throws(()=>provenanceFor({...permitted,'AB-0010':permitted[id]}),/E_PROJECT_PIN/)
  assert.throws(()=>checkRow(approved[0]),/E_APPROVAL/) // not registered in the real author distribution
})

test('No duplicate prefixes, cross-source claims, implicit approvals, unreviewed routes or digest upgrades',()=>{
  for(const change of [{prefix:'NW'},{id:books[0].id},{prefix:'../'},{file:'../catalog.xls'},
    {upstream:upstream.replace('huggingface.co','other.example')},{upstream:upstream.replace(rev,'main')}]){
    assert.throws(()=>register([...books,{...book,...change}],profiles),/E_ART_/)
  }
  for(const change of [{template:'unknown'},{intake:'download'},{path:'../file.glb'},{author:''},{license:'application'}]){
    assert.throws(()=>registerExtra({...policy,...change}),/E_ART_/)
  }
  const r=registerExtra()
  assert.throws(()=>join(r,{...row,license:'CC0-1.0'}),/E_LICENSE/)
  assert.throws(()=>join(r,{...row,downloadUrl:row.downloadUrl.replace(rev,'main')}),/E_FILE/)
  assert.throws(()=>join(r,{...row,directory:'elsewhere'}),/E_FILE_PATH/)
  assert.throws(()=>join(r,row,empty),/E_UPSTREAM/)
  assert.throws(()=>join(r,row,{...data,reduced:{[id]:{recipe:'unverified'}}}),/E_RECIPE/)
  assert.equal(join(r,row,{...data,files:{[id]:[path,4000,null]}})[0].intake.route,'digest-review')
  assert.equal(join(r,row,{...data,files:{[id]:[path,12_000_001,sha('other')]}})[0].intake.route,'needs-optimization')
  assert.throws(()=>attachFiles([...join(r),...join(r)],r,data),/E_ART_DUPLICATE/)
})

test('A book-only change or an additional source leaves existing approvals and legacy lock identities intact',()=>{
  const raw=catalogBytes(installed)
  const prior=pinProposal(raw)
  const original=JSON.parse(raw)
  const model=original.items.find(v=>v.id==='NW-1193')
  const originalBook=read('workshop/tools/project-assets/compatibility.json').workbooks[model.source]
  const old=structuredClone(model)
  old.intake.workbook=originalBook
  const legacy=reference(old)
  assert.equal(legacy.record,'36970c087de1da22e0cc1bdc8646c7f21bbdae5c407644faab63fb8137b632f6')
  assert.equal(legacy.reduction.processorSha256,'78903ba1f59b9505a1d2dd90e92107ec1b951565bdfaa709138e284d0356eee3')
  const revised=structuredClone(original),digest=sha('resaved workbook')
  for(const r of revised.items)if(r.source===model.source&&r.intake)r.intake.workbook=digest
  revised.sources.find(s=>s.id===model.source).sha256=digest
  const next=pinProposal(Buffer.from(JSON.stringify(revised)),register(revised.sources,profiles))
  assert.notEqual(prior.catalog,next.catalog)
  assert.deepEqual(prior.entries,next.entries)
  const r=registerExtra()
  const extra=pins(r,[...original.items,...join(r)])
  assert.equal(Object.keys(extra).length,Object.keys(prior.entries).length+1)
  delete extra[id]
  assert.deepEqual(extra,prior.entries)
  assert.deepEqual(checkRow(objectProof(model)),prior.entries[model.id])
  assert.throws(()=>reference(revised.items.find(v=>v.id===model.id)),/E_PROOF/)
  for(const change of [p=>p.intake.author='different',p=>p.intake.sha256=sha('tamper'),
    p=>p.intake.reduced.recipe='other',p=>p.intake.reduced.sha256=sha('output'),
    p=>p.intake.declaration='https://example.org/license',p=>p.sourceUrl+='?changes']){
    const fake=structuredClone(old)
    change(fake)
    assert.throws(()=>reference(fake),/E_PROOF/)
  }
  assert.equal(registry.size,books.length)
})
