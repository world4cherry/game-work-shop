// Package-external checks. Use an already verified kit and this run's two
// exported revisions. The real projects are read only. Fault injection runs
// solely on a new test project outside the kit and cannot download anything.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {copyFileSync,existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,realpathSync,
  renameSync,rmdirSync,writeFileSync} from 'node:fs'
import {basename,dirname,join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

const [dir,key,...rest]=process.argv.slice(2)
const match=/^([a-zA-Z0-9][\w.-]*)@([2-9]\d*|1\d+)$/.exec(key)
assert(dir&&match&&!rest.length,'node qa/author/project-assets.mjs <unpacked author> <id>@<revision>')
const [,id,n]=match,revision=Number(n),root=realpathSync.native(dir)
const project=join(root,'projects',id),outer=dirname(root),parent=id+'@1'
assert.equal(basename(root),'author')
const scratch=resolve(import.meta.dirname,'../../.cache')
mkdirSync(scratch,{recursive:true})
const temp=mkdtempSync(join(scratch,'project-assets-'))
console.log('Controlled tests in',temp)
const sha=b=>createHash('sha256').update(b).digest('hex')
const json=path=>JSON.parse(readFileSync(path))
const original=join(root,'runtime/catalog/assets.json')
const inventoryHash=sha(readFileSync(original))
const catalogue=json(join(outer,'art-resources/catalog.json')).items
const scope=json(join(import.meta.dirname,'../workshop/plan.json')).inventory.art
const books=json(join(import.meta.dirname,'../../reference-library/checks/art-inventory.json')).sources
assert.equal(catalogue.length,scope.items)
assert.equal(json(original).assets.length,scope.installed)

let commands=0
function cli(args,expected){
  const proxy='http://127.0.0.1:1'
  const env={...process.env,https_proxy:proxy,HTTPS_PROXY:proxy,NODE_PATH:'',NODE_OPTIONS:''}
  const {status,stdout,stderr,error}=spawnSync(process.execPath,['tools/level.mjs',...args],{
    cwd:root,env,windowsHide:true,encoding:'utf8',timeout:120000,maxBuffer:8*1024*1024})
  if(error)throw error
  commands++
  if(expected){
    assert.notEqual(status,0,args.join(' '))
    assert.match(stderr+stdout,expected,args.join(' ')+' '+stderr.slice(0,380))
    return
  }
  assert.equal(status,0,stderr.slice(0,380))
  return JSON.parse(stdout)
}
const search=(term,...args)=>cli(['assets',term,'--workshop','..',...args])
const query=(code,rev=key)=>cli(['assets',code,'--project',rev])
const leg=cli(['assets','摄影三脚架'])
assert.equal(leg.matched,0)
assert.deepEqual(cli(['author','assets','摄影三脚架']),leg)
const tripods=search('摄影三脚架')
const tripodMatches=[...tripods.results]
for(let page=tripods.nextPage;page;){
  const more=search('摄影三脚架','--page',String(page))
  tripodMatches.push(...more.results)
  assert(!more.nextPage||more.nextPage>page)
  page=more.nextPage
}
assert.equal(tripodMatches.length,tripods.matched)
assert.deepEqual(tripodMatches.filter(r=>r.source==='neoworld-10k').map(r=>[r.id,r.fileBytes,r.upstreamJointHints,r.asset,r.drivable,r.route]),
  [['NW-1193',27801776,9,null,[],'optimize'],['NW-1194',37734312,5,null,[],'needs-optimization']])
assert.equal(tripods.counts.installed,0)
assert.equal(tripods.sources['neoworld-10k'],2)
assert.equal(search('摄影三脚架','--drivable').matched,0)
const row=search('NW-1060').results[0]
assert.equal(row.fileBytes,2104220)
assert.equal(row.listedBytes,8995049)
const toaster=search('SR-0039','--action','press@1').results
assert.equal(toaster.length,1)
assert.deepEqual(toaster[0].drivable.map(p=>p.actions),[['press@1']])
const models=search('neoworld-10k'),page=search('neoworld-10k','--page','2')
assert.equal(models.sources['neoworld-10k'],Object.values(books['neoworld-10k'].statuses).reduce((a,b)=>a+b,0))
assert.equal(models.nextPage,2)
assert.equal(new Set([...models.results,...page.results].map(r=>r.id)).size,24)
const many=query('prop'),next=cli(['assets','prop','--project',key,'--page','2'])
assert(many.matched>12&&many.nextPage===2&&next.results.length)
assert.equal(many.matched,many.builtInMatches+many.projectMatches)
assert.equal(new Set([...many.results,...next.results].map(r=>r.id)).size,12+next.results.length)
assert.equal(query('NW-1199',parent).projectMatches,0)
assert.equal(query('NW-1060',parent).projectMatches,1)
assert.equal(query('NW-1199').projectMatches,1)
cli(['assets','NW-1193','--project',id],/项目素材必须指定/)
cli(['assets','支架','--workshop','.'],/E_WORKSHOP/)
cli(['assets','支架','--workshop','..','--project',key],/E_ARGS/)
const addArgs=(target,code,...args)=>['asset','add',target,code,'--workshop','..','--offline',...args]
for(const [code,expected] of [
  ['AV-0001',/E_APPROVAL .*review/],['SR-0001',/E_APPROVAL .*convert/],['SR-0039',/E_INSTALLED/],
  ['CZ-0500',/E_APPROVAL .*source-changed/],['RC-1515',/E_APPROVAL .*license-review/],
  ['NW-1194',/E_APPROVAL .*needs-optimization/],['NW-1193',/E_BUDGET/],
  ['https://invalid.example/x.glb',/E_UNKNOWN_ASSET/]
])cli(addArgs(key,code),expected)
cli(addArgs(key,'NW-1060','--optimize'),/E_RECIPE/)
cli(addArgs(parent,'NW-1199','--optimize'),/E_IMMUTABLE/)
const packet=join(temp,'v1.json')
cli(['transfer','create',key,packet],/E_TRANSFER_ASSET/)
assert(!existsSync(packet))
const unchanged=cli(addArgs(key,'NW-1193','--optimize'))
assert(unchanged.reused&&unchanged.downloadedBytes===0)
console.log('Public commands OK',commands)

const tool=join(root,'runtime/tools/project-assets.mjs')
const lib=await import(pathToFileURL(tool).href)
const reducer=readFileSync(join(root,'runtime/tools/project-reducer.mjs'))
assert(!reducer.includes(sha(readFileSync(join(outer,'art-resources/catalog.json')))))
const target=join(temp,'projects','probe')
mkdirSync(target,{recursive:true})
const read=()=>lib.projectAssets(target,'probe',1)
const lock=lib.lockFor(target,1)
const add=(code,...flags)=>lib.add({root,work:target,id:'probe',revision:1},
  [code,'--workshop',outer,'--offline',...flags])
await assert.rejects(add('NW-1060'),/E_OFFLINE/)
assert(!existsSync(join(target,'assets')))
const objs=join(target,'assets','objects')
mkdirSync(objs,{recursive:true})
const sourceLock=lib.lockFor(project,revision)
const facts=json(sourceLock).assets
assert.deepEqual(facts.map(r=>r.id).sort(),['NW-1060','NW-1193','NW-1199'])
const expected=new Map([
  ['NW-1060',[2104220,2104220,'5ddef3ca28484f557223a18abab6c487d177bddb1060db187cd6e260265655c9']],
  ['NW-1193',[27801776,8015660,'5a35fffe49b2e19718be98a2647b100811b3eaff67b3bbfa750c107b83639715']],
  ['NW-1199',[28992328,9117188,'970bfd82b614cef37ed8064c7e6a37bce03bdf3e985971f65244bb703fce2f3a']]
])
function glb(bytes){
  assert.equal(bytes.toString('ascii',0,4),'glTF')
  assert.equal(bytes.readUInt32LE(8),bytes.length)
  const end=20+bytes.readUInt32LE(12)
  const doc=JSON.parse(bytes.toString('utf8',20,end))
  assert(![...doc.images,...doc.buffers].some(x=>Object.hasOwn(x,'uri')))
  const views=doc.bufferViews.map(v=>bytes.subarray(end+8+(v.byteOffset??0),end+8+(v.byteOffset??0)+v.byteLength))
  delete doc.buffers
  delete doc.bufferViews
  return {doc,views}
}
for(const ref of facts){
  const src=lib.fileFor(project,ref.original),a=readFileSync(src)
  const b=readFileSync(lib.fileFor(project,ref.sha256))
  assert.equal(sha(a),ref.original)
  assert.deepEqual([a.length,b.length,sha(b)],expected.get(ref.id))
  assert.equal(ref.use,'whole-object')
  const optimized=ref.original!==ref.sha256
  if(optimized){
    assert.deepEqual(ref.reduction,{recipe:'png-data-2048-v1',processorSha256:sha(reducer)})
    const before=glb(a),after=glb(b)
    assert.deepEqual(before.doc,after.doc)
    const images=before.doc.images.map(i=>i.bufferView)
    const changed=[]
    assert.equal(before.views.length,after.views.length)
    for(const [i,v] of before.views.entries()){
      const out=after.views[i]
      if(v.equals(out))continue
      assert(images.includes(i),'non-image GLB data changed')
      assert.deepEqual([v.readUInt32BE(16),v.readUInt32BE(20),out.readUInt32BE(16),out.readUInt32BE(20)],
        [4096,4096,2048,2048])
      changed.push(i)
    }
    assert.equal(changed.length,3)
    console.log('Identical geometry, materials, nodes and non-texture data',ref.id,'changed maps',changed)
  }
  copyFileSync(src,lib.fileFor(target,ref.original))
  if(ref.id==='NW-1060'){
    const guard=join(target,'assets/.write')
    mkdirSync(guard)
    await assert.rejects(add(ref.id),/E_BUSY/)
    assert(!existsSync(lock))
    assert(!readdirSync(join(target,'assets')).some(item=>item.startsWith('.staging-')))
    rmdirSync(guard)
  }
  const receipt=await add(ref.id,...(optimized?['--optimize']:[]))
  assert.equal(receipt.downloadedBytes,0)
  assert.equal(receipt.asset,ref.asset)
  assert.equal(sha(readFileSync(lib.fileFor(target,ref.sha256))),ref.sha256)
}
assert.deepEqual(read().assets,facts)
const row0=read().entries[0],verify=read().verify
assert.throws(()=>verify({...row0,parts:[]}),/E_ASSET/)
assert.throws(()=>verify({...row0,license:'CC0-1.0'}),/E_ASSET/)
const last=facts.find(f=>f.id==='NW-1199')
function alter(file,change,fail){
  const saved=readFileSync(file)
  try{writeFileSync(file,change(Buffer.from(saved)));assert.throws(read,fail)}
  finally{writeFileSync(file,saved)}
}
for(const path of [lib.fileFor(target,last.original),lib.fileFor(target,last.sha256),
  join(target,'assets/proofs',last.record+'.json')]){
  alter(path,b=>{b[44]^=1;return b},/E_HASH/)
}
for(const edit of [
  d=>d.revision++,d=>d.assets.push(d.assets[0]),d=>d.assets[0].id='RC-1515',
  d=>d.assets[0].asset='project/nw-1193@1',d=>d.assets[1].reduction.recipe='other',
  d=>d.assets[1].reduction.processorSha256='a'.repeat(64)
])alter(lock,b=>{const obj=JSON.parse(b);edit(obj);return JSON.stringify(obj,null,2)+'\n'},/E_LOCK|E_APPROVAL/)
const miss=lib.fileFor(target,last.sha256)
renameSync(miss,miss+'.missing')
assert.throws(read,/E_MISSING/)
renameSync(miss+'.missing',miss)
assert.deepEqual(read().assets,facts)

const output=join(root,'output',id,n),manifest=json(join(output,'manifest.json'))
assert.equal(manifest.key,key)
assert.equal(json(join(project,'data','levels',id,n,'resources.json')).projectLock,sha(readFileSync(sourceLock)))
const listed=manifest.files.map(f=>f.path)
const all=readdirSync(output,{recursive:true,withFileTypes:true}).filter(d=>d.isFile())
const actual=all.map(d=>join(d.parentPath,d.name).slice(output.length+1).replaceAll('\\','/'))
assert.deepEqual(actual.sort(),[...listed,'manifest.json'].sort())
assert.equal(listed.filter(p=>p.endsWith('.glb')).length,5)
for(const {path,bytes,sha256} of manifest.files){
  assert(!/(?:answer|solution|acceptance|resources|proofs|locks|projects|catalog|selfcheck|evidence|\.cache)/.test(path))
  const data=readFileSync(join(output,path))
  assert.equal(sha(data),sha256)
  assert.equal(data.length,bytes)
  assert(!data.includes(Buffer.from(root))&&!data.includes(Buffer.from(process.cwd())))
}
for(const f of facts){
  assert(listed.includes('site/models/'+f.sha256+'.glb'))
  if(f.original!==f.sha256)assert(!listed.includes('site/models/'+f.original+'.glb'))
}
const html=readFileSync(join(output,'game.html'),'utf8')
for(const t of ['NW-1060','NW-1193','NW-1199','Doxi-AI','2048','creativecommons.org/licenses/by/4.0/'])
  assert(html.includes(t),t)
assert.equal(sha(readFileSync(original)),inventoryHash)
console.log('Offline rebuild, fault controls, attribution and output inventory OK',listed.length,'files plus manifest')
