// Separate, data-only restoration media. Never included in either default ZIP.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {writeFileSync,readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {archive} from '../../workshop/tools/author-archive.mjs'
import {legacy,modelBytes,proposal} from './edition.mjs'

const [target,...extra]=process.argv.slice(2)
assert(target?.endsWith('.zip')&&!extra.length,'archive.mjs <new archive.zip>')
const trusted=JSON.parse(readFileSync(new URL('../../workshop/tools/author-pins.json',import.meta.url)))
assert.deepEqual(proposal,trusted)
const records=new Map(legacy.map(asset=>['optional-models/'+asset.sha256+'.glb',modelBytes(asset)]))
const bytes=archive(records)
writeFileSync(resolve(target),bytes,{flag:'wx'})
console.log({models:records.size,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')})
