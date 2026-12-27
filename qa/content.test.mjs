import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, lstatSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import {
  levelDir, registry, combinedLevels, inspectContent, sourceLevels,
  fixtureLevels, regular, models, root, sha
} from '../scripts/paths.mjs'
import { startPreview } from '../scripts/preview.mjs'
import { validate } from '../workshop/contracts/validate.ts'
import { validateArt } from '../workshop/contracts/art.ts'
import { verifyDelivery, guardOutput } from '../workshop/tools/production.ts'
import { preview, browserReady } from '../workshop/tools/serve.mjs'

const manifest = JSON.parse(regular(registry))
const levels = combinedLevels()
const current = ['L01@6', 'L02@6', 'L03@6']
const json = file => JSON.parse(regular(file))

test('registered content has a unique location, complete union, exact bytes and no linked copies', () => {
  const {files,index} = inspectContent()
  assert.deepEqual(index, manifest)
  assert.equal(files.size, 161 + 47)
  assert.equal(manifest.revisions.length, 26)
  assert.equal(manifest.revisions.filter(r => r.desk).length, 24)
  assert.deepEqual(manifest.revisions.filter(r => r.location === 'production').map(r => r.key), current)
  for (const [name, bytes] of files) {
    const file = resolve(levels, '..', name)
    assert(regular(file).equals(bytes), name)
    assert.equal(lstatSync(file).nlink, 1)
  }
  for (const key of ['L01@5','L01@01','../@2','..@1','lab@-1','L01@6/..','lab@1.5','L01@999']) {
    assert.throws(() => levelDir(...key.split('@')), /E_KEY|E_SCOPE/)
  }
  for (const dir of [sourceLevels,models,fixtureLevels,levels,join(root,'scripts'),join(root,'art-review/catalog')]) {
    assert.throws(() => guardOutput(join(dir,'must-not-write.json')), /E_PATH/)
  }
})

test('26 level and 24 art contracts, 23 authored solution/acceptance pairs and 3 scene-only fixtures', () => {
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
    if (id === 'interaction') {
      assert.deepEqual(readdirSync(dir).sort(), ['art.json','layout.json','level.json','preview.webp'])
      interactions++
      continue
    }
    const doc = verifyDelivery(join(levels,id,v),{draft:id === 'gallery' || id === 'lab'})
    assert.equal(doc.info.hash, row.digest, row.key)
    assert.deepEqual(doc.level, level)
    authored++
  }
  assert.deepEqual([arts,authored,interactions,union.size],[24,23,3,47])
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

test('public preview selects exactly the current three levels, without unused models or fixture/answer access', async () => {
  await assert.rejects(startPreview('L01@4',0), /当前样例/)
  const server = await startPreview('L02@6',0)
  try {
    const url = 'http://127.0.0.1:'+server.address().port
    const nav = await (await fetch(url+'/navigation.json')).json()
    assert.equal(nav.defaultKey,'L02@6')
    assert.deepEqual(nav.entries.map(e=>e.id+'@'+e.revision),current)
    const allowed = new Set(manifest.revisions.filter(r => current.includes(r.key)).flatMap(r => r.models))
    for (const key of current) await checkLevel(url,...key.split('@'))
    for (const path of ['/levels/L01/4/level.json','/levels/lab/1/level.json','/levels/interaction/3/art.json',
      '/qa/fixtures/manifest.json','/tools/review-scope.json','/api/state',
      ...manifest.models.filter(h=>!allowed.has(h)).map(h=>'/models/'+h+'.glb')]) {
      assert.equal((await fetch(url+path)).status,404,path)
    }
  } finally { server.close() }
})

test('a developer-selected level root can serve previous revisions, lab and interaction scenes', async () => {
  const server = preview('dist',0,undefined,undefined,undefined,levels)
  try {
    await browserReady(server)
    const url = 'http://127.0.0.1:'+server.address().port
    for (const key of ['L02@4','lab@1','interaction@3','gallery@1']) await checkLevel(url,...key.split('@'))
  } finally { server.close() }
})
