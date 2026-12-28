// Verify the historical subset independently of the current production inventory.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'

const fixturePin = 'fa9867b32865d6dbe55cce2d8e06f34913e37fe2c580992c6e5e7ce72774ebeb'
const hash = b => createHash('sha256').update(b).digest('hex')

// The historical registration covers only these 11 editions. Preserve their exact
// order, descriptors, dependency set and canonical bytes when the union grows.
export function foundationBytes(bytes) {
  const index = JSON.parse(bytes)
  assert.equal(index.schemaVersion, 1, 'E_FIXTURES schema')
  assert(index.revisions.every(r => ['fixture','production'].includes(r.location)), 'E_FIXTURES location')
  const revisions = index.revisions.filter(r => r.location === 'fixture')
  const models = [...new Set(revisions.flatMap(r => r.models))].sort()
  const subset = Buffer.from(JSON.stringify({schemaVersion: index.schemaVersion, revisions, models}, null, 2) + '\n')
  assert.equal(hash(subset), fixturePin, 'E_FIXTURES changed baseline')
  if (revisions.length === index.revisions.length) assert.equal(hash(bytes), fixturePin)
  return subset
}
