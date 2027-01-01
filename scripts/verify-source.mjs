import {installed,legacy,modelBytes,proposal} from '../art-review/author/edition.mjs'
import assert from 'node:assert/strict'
import { readdirSync, existsSync, lstatSync, realpathSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { root, regular, sha, registry, models, inspectContent, combinedLevels } from './paths.mjs'

assert.equal(process.versions.node.split('.')[0], '24', 'Use Node.js 24')
// Check the development tree without consulting any parent repository.
for (const path of ['README.md', 'AGENTS.md', 'package.json', '.gitignore', '.gitattributes',
  'scripts/run.mjs', 'scripts/paths.mjs', 'scripts/preview.mjs', 'workshop/package.json',
  'workshop/index.html', 'workshop/workbench/start.ts', 'workshop/qa/build.mjs',
  'workshop/author/AGENTS.md.template', 'workshop/author/package.json',
  'workshop/tools/kit-pack.mjs', 'workshop/tools/release-author.mjs',
  'art-review/catalog/package.json', 'production/gallery.mjs', 'qa/content.test.mjs',
  'qa/workbench/desk.test.mjs', 'qa/workbench/channels.test.mjs', 'qa/workbench/handoff.mjs']) {
  assert(regular(resolve(root, path)).length, 'E_INPUT ' + path)
}
for (const path of ['.cache', '.cache/tmp', '.cache/workbench', 'workshop/.cache',
  'workshop/evidence', 'workshop/dist', 'workshop/dist-test', 'workshop/dist-desk']) {
  const dir = resolve(root, path)
  const info = lstatSync(dir, {throwIfNoEntry: false})
  if (info) assert(info.isDirectory() && realpathSync(dir) === dir, 'E_WRITE_ROOT ' + path)
}
if (existsSync(resolve(root, '.git'))) {
  const entries = execFileSync('git', ['ls-files', '--cached', '-z'], {cwd: root, encoding: 'utf8'}).split('\0')
  for (const path of entries) {
    assert(!/(^|\/)(?:node_modules|reports|evidence|\.cache|dist(?:-test|-desk|-portable)?|coverage|test-results|playwright-report|__pycache__)(?:\/|$)|\.(?:zip|tmp|log|pyc)$/i.test(path),
      'E_TRACKED_OUTPUT ' + path)
  }
}
const read = path => JSON.parse(regular(resolve(root, path)))
const policy = read('scripts/source-policy.json')
for (const [name, hash] of Object.entries(policy.locks)) {
  assert.equal(sha(regular(resolve(root, name))), hash, 'E_LOCK ' + name)
  assert.equal(read(name).lockfileVersion, 3)
}
const contract = read('workshop/contracts/registry.json')
assert.equal(contract.length, policy.capabilities)
assert.equal(new Set(contract.map(c => c.category)).size, policy.categories)
assert.deepEqual(proposal,read('workshop/tools/author-pins.json'),'E_AUTHOR_EDITION')
assert.deepEqual({models:installed.length,legacy:legacy.length,bytes:installed.reduce((n,row)=>n+modelBytes(row).length,0)},
  policy.author,'E_AUTHOR_EDITION')
const catalog = resolve(root, 'art-review/catalog')
const pins = read('workshop/tools/intake-pins.json')
assert.deepEqual(Object.keys(pins).sort(), ['CC-BY-4.0.txt','approved.json','assets.json','grab3d.json','simready.json'])
for (const [name, hash] of Object.entries(pins)) {
  assert.equal(sha(regular(join(catalog, name))), hash, 'E_PROOF ' + name)
}
const assets = read(join(catalog, 'assets.json')).assets
assert.equal(assets.length, policy.models)
assert.equal(new Set(assets.map(a => a.id)).size, policy.models)
const names = new Set()
let total = 0
const sim = read(join(catalog,'simready.json'))
const approved = read(join(catalog,'approved.json')).approved
assert.equal(pins['approved.json'], '83da46b9406061504a4710a30c1736fab1b505e62f1a81b04e896066e6139e2b')
assert.equal(pins['grab3d.json'], '52ef0ea12757e1c7b157371e1ac89648a49f1f170cd53fc1eaf09de99edfe226')
assert.equal(pins['CC-BY-4.0.txt'], '9ba9550ad48438d0836ddab3da480b3b69ffa0aac7b7878b5a0039e7ab429411')
assert.equal(approved.length, 499)
assert.equal(sim.schemaVersion, 1)
assert.equal(sim.license, 'CC-BY-4.0')
assert.equal(sim.terms, 'https://creativecommons.org/licenses/by/4.0/')
assert.equal(sim.records.length, policy.models - approved.length)
const simRecords = new Map(sim.records.map(row => [row.id, row]))
assert.equal(simRecords.size, sim.records.length)
const radio = simRecords.get('nvidia-simready/appliance-radio-old-a01@1')
assert.equal(radio?.sha256, '32dc75e40b9ff90eff0e482da1fdd2c4c32ac9e9bdababed066b300195bcaa89')
assert.equal(radio.inputHash, '583a4176d72f44c98f12b74800147540f5e3eacf263848622ec95bcf41954011')
assert.equal(radio.bytes, 11164148)
const revision = 'c87614185fef57102b9c9dc1d44b5fa7a2a5d844'
const source = 'https://huggingface.co/datasets/nvidia/simready-assets/'
const approvedHashes = new Map(approved.map(row => [row.id,row.sha256]))
for (const asset of assets) {
  const {id, sha256, bytes, license, proof, author} = asset
  assert(/^[a-f0-9]{64}$/.test(sha256) && !names.has(sha256 + '.glb'), 'E_ASSET ' + id)
  names.add(sha256 + '.glb')
  const b = regular(join(catalog, 'objects', sha256 + '.glb'))
  assert.equal(sha(b), sha256, 'E_GLB ' + id)
  assert.equal(b.length, bytes)
  assert.equal(b.toString('ascii', 0, 4), 'glTF')
  assert.equal(b.readUInt32LE(4), 2)
  assert.equal(b.readUInt32LE(8), bytes)
  assert(bytes > 0 && bytes <= 12000000, 'E_BUDGET ' + id)
  if (id.startsWith('nvidia-simready/')) {
    assert.equal(license, 'CC-BY-4.0')
    assert.equal(author, 'NVIDIA')
    assert.equal(proof, 'simready.json')
    const record = simRecords.get(id)
    assert(record && simRecords.delete(id), 'E_PROOF ' + id)
    for (const [key, value] of Object.entries(asset)) assert.deepEqual(record[key], value, 'E_PROOF ' + id + '/' + key)
    assert.equal(record.revision, revision)
    assert.equal(record.converter.version, record === radio ? 1 : 2)
    const slug = record === radio ? 'appliance_radio_old_a01' : record.slug
    assert.match(slug, /^[A-Za-z0-9]+(?:_[A-Za-z0-9]+)*$/)
    assert.equal(id, 'nvidia-simready/' + slug.toLowerCase().replaceAll('_', '-') + '@1')
    assert.equal(record.source, source + 'tree/' + revision + '/' + slug)
    assert(record.notice.includes('NVIDIA') && record.changes.trim(), 'E_NOTICE ' + id)
    const files = new Map(record.files.map(f => [f.path, f]))
    assert.equal(files.size, record.files.length)
    const usd = 'simready_usd/sm_' + slug + '_01.usd' + (record.original.endsWith('.usda') ? 'a' : '')
    assert.equal(record.original, source + 'resolve/' + revision + '/' + slug + '/' + usd)
    assert.equal(files.get(usd)?.sha256, asset.inputHash)
    assert.equal(files.get('.metadata/LICENSE.txt')?.sha256, pins['CC-BY-4.0.txt'])
    const gltf = JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12)))
    assert(gltf.asset.copyright?.includes('NVIDIA'), 'E_NOTICE ' + id)
    assert.deepEqual(gltf.nodes.map(n => n.name), record.converter.nodes.map(n => n.name))
  } else {
    assert.equal(license, 'CC0-1.0')
    assert.equal(author, 'Grab3D')
    assert.equal(proof, 'grab3d.json')
    assert.equal(approvedHashes.get(id), sha256)
    approvedHashes.delete(id)
  }
  total += b.length
}
assert.equal(simRecords.size, 0)
assert.equal(approvedHashes.size, 0)
assert.equal(total, policy.bytes)
assert.deepEqual(new Set(readdirSync(join(catalog, 'objects'))), names)
const data = inspectContent().index
assert.deepEqual(data, read(registry), 'E_REGISTRY')
assert.equal(data.models.length, policy.deployed)
for (const hash of data.models) {
  assert(names.has(hash + '.glb') && regular(join(models, hash + '.glb')).length > 0, 'E_MODEL ' + hash)
}
const scope = read('workshop/tools/review-scope.json')
const current = scope.entries.map(t => t.key)
assert.equal(data.revisions.length, policy.revisions)
assert.equal(data.revisions.filter(t => t.desk).length, policy.desk)
assert(!existsSync(join(root, 'reports')), 'E_SOURCE unexpected reports directory')
combinedLevels()
console.log(JSON.stringify({locks: Object.keys(policy.locks).length, capabilities: contract.length,
  assets: assets.length, bytes: total, deployed: data.models.length, revisions: data.revisions.length,
  dataRef: scope.dataRef, current, workbench: policy.desk}))
