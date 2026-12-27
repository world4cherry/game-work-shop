// Recreate registered layouts without modifying their sources.
import { writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
import { root, registry, models, levelDir, regular, sha, inspectContent } from '../scripts/paths.mjs'
import { composeLayoutBytes } from '../workshop/tools/layout-bytes.mjs'

const read = path => JSON.parse(regular(path))
const catalog = join(root, 'art-review/catalog')
const index = read(registry)
assert.deepEqual(inspectContent().index, index, 'E_CONTENT')
for (const [name, digest] of Object.entries(read(join(root, 'workshop/tools/intake-pins.json')))) {
  assert.equal(sha(regular(join(catalog, name))), digest, name)
}
const byID = new Map(read(join(catalog,'assets.json')).assets.map(a => [a.id,a]))
const used = new Set()
const out = process.argv[2] && resolve(process.argv[2])
if (out) {
  assert(!existsSync(out), 'use a new output directory')
  mkdirSync(join(out, 'models'), {recursive: true})
}
let count = 0
for (const {key, art} of index.revisions) {
  if (!art) continue
  const [id, rev] = key.split('@')
  const dir = levelDir(id, rev)
  const text = regular(join(dir, 'layout.json')).toString('utf8')
  const layout = JSON.parse(text)
  const assets = [...new Set(layout.placements.map(p => p.asset))].map(asset => {
    assert(byID.has(asset), 'Unapproved model ' + asset)
    const {id, sha256, bytes, license} = byID.get(asset)
    const file = sha256 + '.glb'
    const b = regular(join(catalog, 'objects', file))
    assert.equal(sha(b), sha256)
    assert.equal(b.length, bytes)
    assert(regular(join(models, file)).equals(b), file)
    if (out && !used.has(file)) writeFileSync(join(out, 'models', file), b, {flag:'wx'})
    used.add(file)
    return {id,sha256,bytes,license}
  })
  // The interaction recipes list assets before placements. All other recipes
  // place the table immediately after placements, before optional model data.
  const position = Object.keys(layout).indexOf('placements') + (id === 'interaction' ? 0 : 1)
  const encoded = composeLayoutBytes(text, assets, position)
  const original = regular(join(dir,'art.json'))
  assert.deepEqual({...layout,assets}, JSON.parse(original), 'E_ART value ' + key)
  assert(encoded.equals(original), 'E_ART bytes ' + key)
  if (out) {
    const dest = join(out, 'levels', id, rev)
    mkdirSync(dest, {recursive:true})
    writeFileSync(join(dest, 'art.json'), encoded, {flag:'wx'})
  }
  count++
}
assert.deepEqual(new Set(readdirSync(models)), used)
console.log(count, 'layouts verified by value and bytes,', used.size, 'deployed models')
