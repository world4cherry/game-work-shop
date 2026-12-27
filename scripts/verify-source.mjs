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
const catalog = resolve(root, 'art-review/catalog')
const pins = read('workshop/tools/intake-pins.json')
assert.deepEqual(Object.keys(pins).sort(), ['approved.json','assets.json','grab3d.json'])
for (const [name, hash] of Object.entries(pins)) {
  assert.equal(sha(regular(join(catalog, name))), hash, 'E_PROOF ' + name)
}
const assets = read(join(catalog, 'assets.json')).assets
assert.equal(assets.length, policy.models)
assert.equal(new Set(assets.map(a => a.id)).size, policy.models)
const names = new Set()
let total = 0
for (const {id, sha256, bytes, license} of assets) {
  assert(/^[a-f0-9]{64}$/.test(sha256) && !names.has(sha256 + '.glb'), 'E_ASSET ' + id)
  names.add(sha256 + '.glb')
  const b = regular(join(catalog, 'objects', sha256 + '.glb'))
  assert.equal(sha(b), sha256, 'E_GLB ' + id)
  assert.equal(b.length, bytes)
  assert.equal(b.toString('ascii', 0, 4), 'glTF')
  assert.equal(b.readUInt32LE(4), 2)
  assert.equal(b.readUInt32LE(8), bytes)
  assert.equal(license, 'CC0-1.0')
  total += b.length
}
assert.equal(total, policy.bytes)
assert.deepEqual(new Set(readdirSync(join(catalog, 'objects'))), names)
const data = inspectContent().index
assert.deepEqual(data, read(registry), 'E_REGISTRY')
assert.equal(data.models.length, policy.deployed)
for (const hash of data.models) {
  assert(names.has(hash + '.glb') && regular(join(models, hash + '.glb')).length > 0, 'E_MODEL ' + hash)
}
const suites = read('workshop/tools/suites.json')
const scope = read('workshop/tools/review-scope.json')
const current = data.revisions.filter(t => t.location === 'production').map(t => t.key)
assert.deepEqual(current, suites.current)
assert.deepEqual(current, scope.entries.map(t => t.key))
assert.equal(scope.dataRef, 'content-v1-' + sha(regular(registry)), 'E_DATA_REF')
assert.equal(data.revisions.length, policy.revisions)
assert.equal(data.revisions.filter(t => t.art).length, 24)
assert.equal(data.revisions.filter(t => t.location === 'fixture').reduce((n, t) => n + t.files, 0), 140)
assert.equal(data.revisions.filter(t => t.desk).length, policy.desk)
assert.deepEqual(data.revisions.filter(t => t.desk).map(t => t.key).sort(),
  [...current, ...suites.history, ...suites.gallery, ...suites.lab, 'interaction@3'].sort())
for (const entry of scope.entries) {
  const [id, rev] = entry.key.split('@')
  assert(entry.parent === data.revisions.find(t => t.key === entry.key).parent && entry.parent === id + '@4' && Number(rev) === 6 && suites.history.includes(entry.parent), 'E_PARENT')
}
assert(!existsSync(join(root, 'reports')), 'E_SOURCE unexpected reports directory')
combinedLevels()
console.log(JSON.stringify({locks: Object.keys(policy.locks).length, capabilities: contract.length,
  assets: assets.length, bytes: total, deployed: data.models.length, revisions: data.revisions.length,
  dataRef: scope.dataRef, current, workbench: policy.desk}))
