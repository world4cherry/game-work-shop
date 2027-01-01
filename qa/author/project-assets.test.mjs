// Deterministic, offline controls for the author extension. Run from workshop/
// with node --import tsx --test ../qa/author/project-assets.test.mjs.
import assert from 'node:assert/strict'
import {installed,legacy,additions,promoted,proposal,documents,modelBytes} from '../../art-review/author/edition.mjs'
import {records} from '../../workshop/contracts/parts/records.ts'
import test from 'node:test'
import {mkdirSync,mkdtempDisposableSync,readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {permittedAsset,permittedSource} from '../../workshop/contracts/parts.ts'
import {approvedCatalog,auditCatalog} from '../../workshop/tools/intake-assets.ts'
import {provenanceFor} from '../../workshop/tools/project-assets/release.mjs'
import {createHash} from 'node:crypto'
import {crc32,deflateSync,inflateSync} from 'node:zlib'
import {checkDestination,verifyBytes,acquire} from '../../workshop/tools/project-assets/acquire.ts'
import {checkModelSize,inspectGlb,optimize} from '../../workshop/tools/project-assets/glb.ts'
import {reduceMap,textureInfo} from '../../workshop/tools/project-assets/texture.ts'
import {allowSize,pin,checkRow} from '../../workshop/tools/project-assets/project.ts'
import {objectProof,projectIdentity} from '../../workshop/tools/project-assets/identity.ts'
import {catalogBytes} from '../../reference-library/delivery/resources.mjs'
import {verifyPins} from '../../reference-library/delivery/intake.mjs'
import {workshopOrder} from '../../workshop/tools/project-assets/ranking.ts'
const sha=data=>createHash('sha256').update(data).digest('hex')
const read=name=>JSON.parse(readFileSync(new URL('../../'+name,import.meta.url)))
const align=n=>Math.ceil(n/4)*4

test('The default Cozy set is exactly the lessons, retained variants and registered mechanisms',()=>{
  const index=read('reference-library/case-index.json'),parts=records()
  const required=new Set([...Object.keys(index.byAsset),...Object.keys(index.byVariantAsset),...parts.map(r=>r.id)])
  const cozy=installed.filter(r=>r.proof==='grab3d.json')
  assert.deepEqual(cozy.map(r=>r.id).sort(),[...required].filter(id=>id.startsWith('cozy-')).sort())
  for(const id of required)assert(installed.some(r=>r.id===id),id)
  for(const part of parts)assert.equal(installed.find(r=>r.id===part.id).sha256,part.sha256)
  assert.deepEqual([cozy.length,legacy.length,installed.length,additions.length],[29,470,65,20])
  assert.equal(installed.filter(r=>r.style==='realistic').length,36)
  assert.deepEqual(proposal,read('workshop/tools/author-pins.json'))
  const before=read('art-review/catalog/assets.json').assets
  const restored=installed.filter(r=>!additions.includes(r)).concat(legacy)
  assert.deepEqual(new Map(restored.map(r=>[r.id,r])),new Map(before.map(r=>[r.id,r])))
  assert(legacy.some(a=>a.id==='cozy-home/apple@1')&&legacy.some(a=>a.id==='cozy-parts/saucer@1'))
  assert(legacy.every(a=>a.proof==='grab3d.json'&&!required.has(a.id)))
})

test('Workbench recognises only pinned author deliveries and retains the baseline audit',()=>{
  const cache=fileURLToPath(new URL('../../.cache/',import.meta.url))
  mkdirSync(cache,{recursive:true})
  const temp=mkdtempDisposableSync(join(cache,'author-receipt-'))
  try{
    const root=join(temp.path,'runtime/catalog'),models=join(temp.path,'project/data/models')
    const base=fileURLToPath(new URL('../../art-review/catalog',import.meta.url))
    mkdirSync(join(root,'objects'),{recursive:true})
    mkdirSync(models,{recursive:true})
    for(const [name,bytes] of documents)writeFileSync(join(root,name),bytes)
    const archived=legacy.find(a=>a.id==='cozy-home/apple@1')
    writeFileSync(join(models,archived.sha256+'.glb'),modelBytes(archived))
    const project=approvedCatalog(root,models)
    assert.deepEqual(project.entries,[...installed,archived])
    assert.equal(project.verify(archived).id,archived.id)
    assert.equal(approvedCatalog(base,models).entries.length,515)
    assert.throws(()=>approvedCatalog(base,models,true),/E_CATALOG/)
    assert.throws(()=>approvedCatalog(root,models,false),/E_CATALOG/)
    assert.throws(()=>auditCatalog(root),/E_CATALOG/)
    for(const row of additions){
      writeFileSync(join(root,'objects',row.sha256+'.glb'),modelBytes(row))
      assert.equal(project.verify(row).id,row.id)
      assert(permittedSource(row))
      assert(!permittedSource({...row,inputHash:'0'.repeat(64)}))
      assert(!permittedAsset({...row,license:'CC0-1.0'}))
      assert(!permittedAsset({...row,id:'other/test@1'}))
    }
    const altered=Buffer.concat([documents.get('assets.json'),Buffer.from(' ')])
    writeFileSync(join(root,'assets.json'),altered)
    writeFileSync(join(root,'pins.json'),JSON.stringify({...proposal,'assets.json':sha(altered)}))
    assert.throws(()=>approvedCatalog(root,models),/E_CATALOG/)
  }finally{temp.remove()}
})

test('Preinstalling a reviewed GLB preserves its earlier exact project identity only',()=>{
  const {items}=JSON.parse(catalogBytes(installed))
  assert.equal(promoted.length,12)
  const {entries}=read('workshop/tools/project-assets/pins.json')
  const key=promoted[0].code,pin=entries[key]
  assert.throws(()=>provenanceFor({'XX-9999':pin}),/E_PROJECT_PIN/)
  for(const change of [{license:'CC0-1.0'},{bytes:1},{sha256:'0'.repeat(64)}])
    assert.throws(()=>provenanceFor({[key]:{...pin,...change}}),/E_PROJECT_PIN/)
  for(const {code,model} of promoted){
    const row=items.find(r=>r.id===code)
    assert.equal(row.builtIn.id,model.id)
    assert.equal(row.status,'installed')
    assert.deepEqual(row.builtIn.parts,[])
    const old=projectIdentity(row,promoted)
    assert.equal(old.status,'external-glb')
    assert.equal(old.builtIn,null)
    assert.equal(checkRow(objectProof(old)).sha256,model.sha256)
    for(const [field,value] of [['id','unknown/other@1'],['sha256','a'.repeat(64)],['bytes',1]]){
      const bad=structuredClone(row)
      bad.builtIn[field]=value
      assert.throws(()=>projectIdentity(bad,promoted),/E_PROMOTION/)
    }
  }
})

test('Cross-source matches precede repeated variants and retain every row across pages',()=>{
  const make=(source,i)=>({id:source+'-'+String(i).padStart(4,'0'),name:'杯子 '+i,source,category:'餐具'})
  const local=Array.from({length:27},(_,i)=>({...make('AA',i),builtIn:{id:'cups/'+i+'@1',tags:[]}}))
  const external=make('BB',2),other=make('CC',1),blocked={...make('DD',0),name:'杯'}
  const rows=[blocked,...local,external,other]
  const order=(rows,q)=>workshopOrder(rows,q,r=>r!==blocked)
  const ranked=order(rows,'杯')
  assert.deepEqual(new Set(ranked.slice(0,3).map(r=>r.source)),new Set(['AA','BB','CC']))
  assert.deepEqual(ranked,order([...rows].reverse(),'杯'))
  assert.deepEqual(new Set(ranked),new Set(rows))
  assert.equal(ranked.length,rows.length)
  assert.equal(ranked.at(-1),blocked)
  assert.equal(order(rows,'dd-0000')[0],blocked)
  assert.equal(order(rows,'cups/23@1')[0],local[23])
  assert.equal(order(rows,'杯子 22')[0],local[22])
})

test('A matching fine category outranks a shorter accidental substring without vendor exceptions',()=>{
  const objects=[
    {id:'X-001',source:'x',name:'干手机',category:'卫浴',subcategory:'卫浴电器'},
    {id:'Y-001',source:'y',name:'手机支架',category:'数码',subcategory:'配件'},
    {id:'X-002',source:'x',name:'翻盖手机 00002',category:'数码',subcategory:'手机'},
    {id:'Y-002',source:'y',name:'直板手机 00011',category:'数码',subcategory:'手机'}
  ]
  for(const items of [objects,[...objects].reverse()]){
    const ranked=workshopOrder(items,'手机',()=>true)
    assert.deepEqual(ranked.map(r=>r.id),['X-002','Y-002','X-001','Y-001'])
    assert.equal(workshopOrder(items,'X-001',()=>true)[0].id,'X-001')
  }
})

test('The player file limit and the independent author budgets are inclusive',()=>{
  assert.doesNotThrow(()=>checkModelSize(12_000_000,'model'))
  for(const n of [12_000_001,0,-1,1.5,NaN])assert.throws(()=>checkModelSize(n,'model'),/E_BUDGET/)
  const used={bytes:384*1024*1024-1,pixels:128*1024*1024-1}
  assert.deepEqual(allowSize(used,1,1),{bytes:402653184,pixels:134217728})
  assert.throws(()=>allowSize(used,1,2),/E_LIMIT/)
  assert.throws(()=>allowSize(used,2,1),/E_LIMIT/)
})

test('Only the two fixed origins and their approved HTTPS destinations are valid',async()=>{
  const origin='huggingface.co'
  for(const url of ['https://huggingface.co/datasets/a','https://us.aws.cdn.hf.co/test?signature=x'])
    assert.doesNotThrow(()=>checkDestination(new URL(url),origin))
  for(const url of ['http://huggingface.co','https://huggingface.co.invalid','https://user@huggingface.co',
    'https://localhost','file:///tmp/a','https://127.0.0.1','https://[::1]/a','https://huggingface.co:8443',
    'https://huggingface.co/test#fragment','https://grab3d.com/test','https://huggingface.co/?'+('u'.repeat(16385))])
    assert.throws(()=>checkDestination(new URL(url),origin),/E_ORIGIN/)
  assert.throws(()=>checkDestination(new URL('https://huggingface.co/'),'grab3d.com'),/E_ORIGIN/)
  await assert.rejects(acquire('https://invalid.example/x',67108865,'a'.repeat(64)),/E_BUDGET/)
  await assert.rejects(acquire('https://invalid.example/x',1024,'a'.repeat(64)),/E_ORIGIN/)
})

test('Length, digest, returned HTML and LFS pointer errors are distinct from approval',()=>{
  for(const s of ['<html>unavailable</html>','version https://git-lfs.github.com/spec/v1']){
    const b=Buffer.from(s)
    assert.throws(()=>verifyBytes(b,b.length,sha(b)),/E_GLB/)
    assert.throws(()=>verifyBytes(b,b.length,'0'.repeat(64)),/E_HASH/)
    assert.throws(()=>verifyBytes(b,b.length+1,sha(b)),/E_HASH/)
  }
})

function pngBlock(label,b){
  const result=Buffer.alloc(b.length+12)
  result.writeUInt32BE(b.length)
  result.write(label,4);b.copy(result,8)
  result.writeUInt32BE(crc32(result.subarray(4,-4)),b.length+8)
  return result
}
function png(w,h,raw){
  const header=Buffer.alloc(13)
  header.writeUInt32BE(w);header.writeUInt32BE(h,4)
  header[8]=8;header[9]=2
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),pngBlock('IHDR',header),
    pngBlock('IDAT',deflateSync(Buffer.from(raw))),pngBlock('IEND',Buffer.alloc(0))])
}
test('PNG bounds, integrity, inflated length and actual averaged channels',()=>{
  const data=png(2,2,[0,0,100,255,4,100,255,0,8,100,255,12,100,255])
  const output=reduceMap(data,false,1)
  assert.deepEqual(textureInfo(output,'image/png'),{width:1,height:1})
  assert.deepEqual([...inflateSync(output.subarray(41,41+output.readUInt32BE(33)))],[1,6,100,255])
  assert.deepEqual(reduceMap(data,false,1),output)
  assert.throws(()=>textureInfo(png(8192,8192,[0]),'image/png'),/dimensions/)
  assert.throws(()=>textureInfo(Buffer.from('broken'),'image/jpeg'),/E_TEXTURE/)
  assert.throws(()=>reduceMap(png(2,2,Buffer.alloc(128)),false,1))
  const damaged=Buffer.from(data)
  damaged[42]^=1
  assert.throws(()=>reduceMap(damaged,true,1),/CRC/)
})
function glb(edit=()=>{}){
  const bin=Buffer.alloc(36)
  for(const [i,n] of [0,0,0,1,1,0,0,1,1].entries())bin.writeFloatLE(n,i*4)
  const doc={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],
    buffers:[{byteLength:bin.length}],bufferViews:[{buffer:0,byteLength:bin.length}],
    accessors:[{bufferView:0,type:'VEC3',componentType:5126,count:3,min:[0,0,0],max:[1,1,1]}],
    meshes:[{primitives:[{attributes:{POSITION:0},material:0}]}],materials:[{}]}
  edit(doc,bin)
  const text=Buffer.from(JSON.stringify(doc)),n=align(text.length)
  const head=Buffer.alloc(20),tail=Buffer.alloc(8)
  head.write('glTF');head.writeUInt32LE(2,4);head.writeUInt32LE(n+64,8)
  head.writeUInt32LE(n,12);head.write('JSON',16);tail.writeUInt32LE(bin.length);tail.write('BIN',4)
  return Buffer.concat([head,text,Buffer.alloc(n-text.length,32),tail,bin])
}
test('Static GLB checks reject external data, unsupported geometry and invalid bounds',()=>{
  const good=glb()
  assert.equal(inspectGlb(good,'example').metrics.triangles,1)
  assert.throws(()=>optimize(good,'example'),/no reducible/)
  for(const edit of [
    g=>g.images=[{uri:'https://example.org/texture.png'}],
    g=>g.buffers[0].uri='elsewhere.bin',
    g=>g.extensionsRequired=['KHR_draco_mesh_compression'],
    g=>g.meshes[0].primitives[0].material=5,
    g=>g.meshes[0].primitives[0].indices=999,
    g=>g.accessors[0].count=3000000,
    g=>g.nodes[0].children=[0],
    g=>g.nodes[0].scale=[1,0,1],
    g=>g.nodes[0].rotation=[0,0,0],
    g=>g.materials[0].normalTexture={index:9},
    (g,b)=>b.writeFloatLE(Infinity,0)
  ])assert.throws(()=>inspectGlb(glb(edit),'bad'),/E_GLB/)
})

test('A workshop row cannot upgrade its own licence, href, conversion or runtime digest',()=>{
  const b=catalogBytes(installed)
  verifyPins(b)
  const {items}=JSON.parse(b)
  const find=id=>items.find(r=>r.id===id)
  const source=objectProof(find('NW-1193'))
  assert.equal(source.intake.bytes,27801776)
  assert.equal(source.intake.reduced.bytes,8015660)
  assert.equal(checkRow(source).bytes,8015660)
  for(const id of ['NW-1194','RC-1515','CZ-0500','AV-0001','SR-0039','constructor','__proto__'])assert.throws(()=>pin(id),/E_APPROVAL/)
  for(const change of [
    v=>v.intake.reduced.recipe='my-own',
    v=>v.downloadUrl='file:///copy.glb',
    v=>v.intake.license='CC0-1.0',
    v=>v.intake.bytes-=1,
    v=>v.intake.reduced.sha256='b'.repeat(64),
    v=>v.jointCount=100
  ]){
    const r=structuredClone(source)
    change(r)
    assert.throws(()=>checkRow(r),/E_PROOF/)
  }
  assert.throws(()=>verifyPins(Buffer.concat([b,Buffer.from(' ')])),/E_PROJECT_PINS/)
})
