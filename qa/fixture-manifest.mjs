// Only the fixed camera regressions belong to this pin. Production history
// also lives under qa/fixtures, but must be a registered, complete edition.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {inspectContent,readRoster} from '../scripts/paths.mjs'

const fixturePin = 'fa9867b32865d6dbe55cce2d8e06f34913e37fe2c580992c6e5e7ce72774ebeb'
const hash = b => createHash('sha256').update(b).digest('hex')

// A manifest alone can prove only the original 11. Excluding any other
// revision requires a real roster and its byte-verified tree.
export function foundationBytes(bytes, repo) {
  const index = JSON.parse(bytes)
  assert.equal(index.schemaVersion, 1, 'E_FIXTURES schema')
  const roster = repo === undefined ? null : readRoster(repo)
  const {current,history} = roster?.suites ?? {current:[],history:[]}
  const keys = new Set(index.revisions.map(r => r.key))
  assert.equal(keys.size, index.revisions.length, 'E_FIXTURES duplicate')
  assert([...current,...history].every(key => keys.has(key)), 'E_FIXTURES missing')
  const revisions = index.revisions.filter(({key,location}) => {
    const active = current.includes(key)
    assert.equal(location, active ? 'production' : 'fixture', 'E_FIXTURES location ' + key)
    return !active && !history.includes(key)
  })
  const models = [...new Set(revisions.flatMap(r => r.models))].sort()
  const subset = Buffer.from(JSON.stringify({schemaVersion: index.schemaVersion, revisions, models}, null, 2) + '\n')
  assert.equal(hash(subset), fixturePin, 'E_FIXTURES changed baseline')
  if (revisions.length === index.revisions.length) assert.equal(hash(bytes), fixturePin, 'E_FIXTURES changed bytes')
  if (roster) {
    assert.equal(roster.scope.dataRef, 'content-v1-' + hash(bytes), 'E_FIXTURES dataRef')
    const checked = inspectContent(repo)
    assert.deepEqual(index, checked.index, 'E_FIXTURES inventory')
    for (const key of history) {
      const prefix = 'levels/' + key.replace('@','/') + '/'
      const required = ['solution.json','acceptance.json','resources.json','preview.webp']
      if (checked.files.has(prefix + 'art.json')) required.push('layout.json')
      for (const name of required)
        assert(checked.files.has(prefix + name), 'E_FIXTURES missing ' + key + '/' + name)
    }
  }
  return subset
}
