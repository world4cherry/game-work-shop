import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, lstatSync, readdirSync, mkdirSync, writeFileSync, mkdtempSync } from 'node:fs'
import { join, resolve } from 'node:path'
import {
  requireProduction, readRoster, levelDir, registry, combinedLevels, inspectContent, sourceLevels,
  fixtureLevels, regular, models, root, sha
} from '../scripts/paths.mjs'
import { startPreview } from '../scripts/preview.mjs'
import { validate } from '../workshop/contracts/validate.ts'
import { validateArt } from '../workshop/contracts/art.ts'
import { partRecord, partsDigest } from '../workshop/contracts/parts.ts'
import { registeredLayout } from '../production/gallery-layout.mjs'
import { verifyDelivery, guardOutput } from '../workshop/tools/production.ts'
import { preview, browserReady } from '../workshop/tools/serve.mjs'
import {foundationBytes} from './fixture-manifest.mjs'
import {emptyView} from './empty-view.mjs'

const manifest = JSON.parse(regular(registry))
const levels = combinedLevels()
const {suites,scope:productionScope} = readRoster()
const current = suites.current
const json = file => JSON.parse(regular(file))

test('registered art reproduces author bytes, seals bound parts and rejects supplied assets', () => {
  const asset = 'cozy-home/doorbell@1'
  const {id,sha256,bytes,license} = json(join(root,'art-review/catalog/assets.json')).assets.find(a => a.id === asset)
  const model = {id,sha256,bytes,license}
  const part = partRecord(id)
  const placement = {asset, bind:'panel', partBindings:{button:'upper'}}
  const placements = [placement, {asset}]
  const text = '\uFEFF{"placements":' + JSON.stringify(placements) + ',"scale":-0.0}'
  const calls = []
  const {art,encoded} = registeredLayout(text, 'production', 'probe', key => {
    calls.push(key)
    return model
  })
  const expected = {placements, scale:0, assets:[{...model,parts:{version:part.schemaVersion,sha256:partsDigest(part)}}]}
  assert.deepEqual(calls, [asset])
  assert.deepEqual(art, expected)
  assert.deepEqual(encoded, Buffer.from(JSON.stringify(expected,null,2) + '\n'))
  const plain = JSON.stringify({placements:[{asset}]})
  assert.deepEqual(registeredLayout(plain,'production','probe',()=>model).art.assets, [model])
  assert.throws(() => registeredLayout(text,'production','probe',()=>({...model,bytes:bytes+1})), /E_PART_HASH/)
  for (const location of ['production','fixture']) {
    assert.throws(() => registeredLayout('{"placements":[],"assets":[]}',location,'probe',()=>assert.fail()), /E_LAYOUT/)
  }
})

test('a production registration never absorbs a changed historical fixture', () => {
  const pinned = foundationBytes(regular(registry))
  const changed = JSON.parse(pinned)
  const extra = 'f'.repeat(64)
  changed.revisions.unshift({key:'probe@1', location:'production', models:[extra]})
  changed.models.push(extra)
  assert.deepEqual(foundationBytes(Buffer.from(JSON.stringify(changed))), pinned)
  changed.revisions[0].location = 'unknown'
  assert.throws(() => foundationBytes(Buffer.from(JSON.stringify(changed))), /E_FIXTURES location/)
  changed.revisions[0].location = 'production'
  changed.revisions.find(r => r.location === 'fixture').digest = '0'.repeat(64)
  assert.throws(() => foundationBytes(Buffer.from(JSON.stringify(changed))), /E_FIXTURES/)
})

test('registered content has a unique location, complete union, exact bytes and no linked copies', () => {
  const {files,index} = inspectContent()
  assert.deepEqual(index, manifest)
  const base = JSON.parse(foundationBytes(regular(registry)))
  assert.deepEqual([base.revisions.length, base.models.length], [11,40])
  const deployed = manifest.revisions.filter(r => r.location === 'production')
  assert.equal(files.size, 56 + deployed.reduce((n,r)=>n+(r.art?7:5),0) + manifest.models.length)
  assert.equal(manifest.revisions.length, 11 + current.length)
  assert.equal(manifest.revisions.filter(r => r.desk).length, 9 + current.length)
  assert.deepEqual(deployed.map(r => r.key).sort(), [...current].sort())
  for (const [name, bytes] of files) {
    const file = resolve(levels, '..', name)
    assert(regular(file).equals(bytes), name)
    assert.equal(lstatSync(file).nlink, 1)
  }
  for (const key of ['retired@5','lab@01','../@2','..@1','lab@-1','other@6/..','lab@1.5','lab@999']) {
    assert.throws(() => levelDir(...key.split('@')), /E_KEY|E_SCOPE/)
  }
  for (const dir of [sourceLevels,models,fixtureLevels,levels,join(root,'scripts'),join(root,'art-review/catalog')]) {
    assert.throws(() => guardOutput(join(dir,'must-not-write.json')), /E_PATH/)
  }
})

test('all production contracts plus 11 fixtures, including 9 art and 8 authored editions', () => {
  let arts = 0, authored = 0, interactions = 0
  const union = new Set()
  for (const row of manifest.revisions) {
    const [id,v] = row.key.split('@')
    const dir = levelDir(id,v)
    assert.equal(dir, join(current.includes(row.key) ? sourceLevels : fixtureLevels,id,v))
    const level = json(join(dir,'level.json'))
    validate('Level',level)
    if (row.art) {
      const art = json(join(dir,'art.json'))
      validateArt(art,level)
      arts++
      for (const asset of art.assets) {
        union.add(asset.sha256)
        const file = regular(join(models,asset.sha256+'.glb'))
        assert.equal(file.length, asset.bytes)
        assert.equal(sha(file),asset.sha256)
      }
    }
    if (row.location === 'fixture' && id === 'interaction') {
      assert.deepEqual(readdirSync(dir).sort(), ['art.json','layout.json','level.json','preview.webp'])
      interactions++
      continue
    }
    const doc = verifyDelivery(join(levels,id,v),{draft:row.location === 'fixture'})
    assert.equal(doc.info.hash, row.digest, row.key)
    assert.deepEqual(doc.level, level)
    authored++
  }
  const newArt = manifest.revisions.filter(r => r.location==='production' && r.art).length
  assert.deepEqual([arts,authored,interactions],[9+newArt,8+current.length,3])
  assert.deepEqual([...union].sort(),manifest.models)
})

async function checkLevel(url,id,v) {
  const base = '/levels/'+id+'/'+v+'/'
  for (const name of ['level.json','art.json']) {
    const path = join(levels,id,v,name)
    if (!readdirSync(join(levels,id,v)).includes(name)) continue
    const r = await fetch(url + base + name)
    assert.equal(r.status,200,name)
    assert(Buffer.from(await r.arrayBuffer()).equals(readFileSync(path)))
    if (name === 'art.json') {
      for (const asset of json(path).assets) {
        const res = await fetch(url + '/models/'+asset.sha256+'.glb')
        assert.equal(res.status,200,asset.id)
        assert.equal(sha(Buffer.from(await res.arrayBuffer())),asset.sha256)
      }
    }
  }
  for (const name of ['layout.json','solution.json','acceptance.json','resources.json','preview.webp'])
    assert.equal((await fetch(url+base+name)).status,404,name)
}

test('foundation refuses production entry points even when a fixture is requested', async t => {
  const {load} = emptyView(t)
  const {requireProduction} = await load('scripts/paths.mjs')
  const {startPreview} = await load('scripts/preview.mjs')
  assert.throws(()=>requireProduction(), /E_NO_PRODUCTION/)
  for(const key of [undefined,'lab@1','unregistered@1'])
    await assert.rejects(startPreview(key,0), /E_NO_PRODUCTION/)
  // Direct QA entry points must reject before they read archived levels or start a browser.
  for (const path of ['camera/browser','camera/cover-cross','camera/play-audit','camera/ride','camera/scene-proof',
    'dual/run','dual/clock-compare']) {
    await assert.rejects(load('qa/'+path+'.mjs'), /E_NO_PRODUCTION/, path)
  }
  const {restore} = await load('workshop/tools/release.ts')
  assert.throws(()=>restore('0'.repeat(64),'unused',true), /E_NO_PRODUCTION/)
  const {schedule} = await load('workshop/tools/runs.ts')
  assert.throws(()=>schedule(['--all'],levels), /E_NO_PRODUCTION/)
})

test('live preview exposes exactly the selected roster or fails closed on an empty list', async () => {
  if(!current.length) {
    assert.throws(()=>requireProduction(), /E_NO_PRODUCTION/)
    await assert.rejects(startPreview(undefined,0), /E_NO_PRODUCTION/)
    return
  }
  const {scope} = requireProduction()
  assert.deepEqual(scope,productionScope)
  for(const key of ['lab@1','unregistered@1']) await assert.rejects(startPreview(key,0), /当前样例/)
  const server = await startPreview(undefined,0)
  try {
    const url = 'http://127.0.0.1:'+server.address().port
    const nav = await (await fetch(url+'/navigation.json')).json()
    assert.equal(nav.defaultKey,scope.defaultKey)
    assert.deepEqual(nav.entries.map(e=>e.id+'@'+e.revision),current)
    for(const key of current) await checkLevel(url,...key.split('@'))
    assert.equal((await fetch(url+'/levels/lab/1/level.json')).status,404)
  } finally { server.close() }
})

// A self-contained independent inventory with two unrelated initial editions
// or exactly one replacement. Digests are computed over these temporary bytes.
function roster(first=false) {
  const rootDir=mkdtempSync(join(root,'.cache','roster-'))
  const put=(p,obj)=>{
    const path=join(rootDir,p)
    mkdirSync(resolve(path,'..'),{recursive:true})
    const bytes=Buffer.from(JSON.stringify(obj)+'\n')
    writeFileSync(path,bytes)
    return bytes
  }
  mkdirSync(join(rootDir,'production/models'),{recursive:true})
  const current=[first?'a@1':'a@7','b@1']
  const history=first?[]:['a@2']
  const parent=first?null:'a@2'
  const entries=[{key:current[0],parent},{key:'b@1',parent:null}]
  const revisions=[]
  for(const key of [...current,...history,'lab@1']){
    const [id,v]=key.split('@'),production=current.includes(key)
    const folder=(production?'production':'qa/fixtures')+'/levels/'+id+'/'+v+'/'
    const docs={'level.json':{id,revision:Number(v),scene:{},objects:[]}}
    if(production)Object.assign(docs,{'acceptance.json':{cases:[{id:'blocked',expected:{settlements:0}}]},
      'preview.webp':'synthetic metadata','resources.json':{},'solution.json':{}})
    const rows=Object.keys(docs).sort().map(name=>{
      const bytes=put(folder+name,docs[name])
      return [sha(bytes),bytes.length,name].join('\t')+'\n'
    })
    revisions.push({key,location:production?'production':'fixture',parent:key===current[0]?parent:null,
      desk:true,files:rows.length,art:false,models:[],digest:sha(rows.join(''))})
  }
  const hash=sha(put('qa/fixtures/manifest.json',{schemaVersion:1,revisions,models:[]}))
  put('scripts/source-policy.json',{mode:'production'})
  const tool=(name,data)=>put('workshop/tools/'+name+'.json',data)
  tool('suites',{current,history,lab:['lab@1'],gallery:[],interaction:[],sample:[]})
  const scope={schemaVersion:1,dataRef:'content-v1-'+hash,entries,defaultKey:'b@1'}
  tool('review-scope',scope)
  tool('review-policy',Object.fromEntries(current.map(k=>[k,{negative:['blocked'],random:false}])))
  tool('candidate-cases',Object.fromEntries(current.map(k=>[k,['blocked']])))
  return {rootDir,put,scope,tool}
}
test('first editions and one repaired revision use exact parents and a non-first default',()=>{
  const initial=requireProduction(roster(true).rootDir)
  assert.deepEqual(initial.scope.entries,[{key:'a@1',parent:null},{key:'b@1',parent:null}])
  const {rootDir}=roster()
  const result=requireProduction(rootDir)
  assert.equal(result.scope.defaultKey,'b@1')
  assert.deepEqual(result.scope.entries,[{key:'a@7',parent:'a@2'},{key:'b@1',parent:null}])
})
test('rejects stale directories, absent production files, duplicate keys and unregistered changes',()=>{
  const {rootDir,tool,put,scope}=roster()
  for(const parent of ['b@1','a@3','a@7',undefined]){
    tool('review-scope',{...scope,entries:[{key:'a@7',parent},scope.entries[1]]})
    assert.throws(()=>inspectContent(rootDir), /E_PARENT/)
  }
  tool('review-scope',scope)
  put('production/levels/a/7/solution.json',{unexpected:1})
  assert.throws(()=>inspectContent(rootDir),/E_CONTENT/)
  const second=roster()
  second.tool('suites',{current:['a@7','a@7'],history:[],gallery:[],lab:[],sample:[],interaction:[]})
  assert.throws(()=>inspectContent(second.rootDir),/E_DUPLICATE/)
  const third=roster()
  third.put('qa/fixtures/levels/a/7/level.json',{})
  assert.throws(()=>inspectContent(third.rootDir),/E_SCOPE/)
  const missing=roster()
  missing.tool('suites',{current:['a@7','b@1'],history:['a@2','absent@1'],gallery:[],lab:[],sample:[],interaction:[]})
  assert.throws(()=>inspectContent(missing.rootDir),/E_MISSING/)
  const empty=roster()
  empty.put('scripts/source-policy.json',{mode:'foundation'})
  empty.tool('suites',{current:[],history:[],gallery:[],lab:[],sample:[],interaction:[]})
  empty.tool('review-scope',{schemaVersion:1,entries:[],defaultKey:null})
  empty.tool('review-policy',{})
  empty.tool('candidate-cases',{})
  assert.throws(()=>inspectContent(empty.rootDir),/E_RESIDUAL/)
})

test('a developer-selected level root can serve explicit lab, gallery and interaction scenes', async () => {
  const server = preview('dist',0,undefined,undefined,undefined,levels)
  try {
    await browserReady(server)
    const url = 'http://127.0.0.1:'+server.address().port
    for (const key of ['lab@1','interaction@3','gallery@1']) await checkLevel(url,...key.split('@'))
  } finally { server.close() }
})
