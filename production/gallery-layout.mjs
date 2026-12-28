// Rebuild the asset table from approved models, never from a supplied layout table.
import { createRequire } from 'node:module'
import { composeLayoutBytes } from '../workshop/tools/layout-bytes.mjs'

const require = createRequire(new URL('../workshop/package.json', import.meta.url))
const { tsImport } = require('tsx/esm/api')
const { withPartDigests } = await tsImport('../workshop/contracts/parts.ts', import.meta.url)

export function registeredLayout(text, location, id, lookup) {
  if (location !== 'fixture' && location !== 'production') throw Error('E_LAYOUT location')
  const legacy = location === 'fixture'
  // Author compose reads UTF-8 with optional BOM and JSON.stringify serializes -0 as 0.
  const layout = legacy ? JSON.parse(text) :
    JSON.parse(text.replace(/^\uFEFF/, ''), (_, v) => Object.is(v, -0) ? 0 : v)
  if (!Array.isArray(layout?.placements)) throw Error('Art /placements E_SCHEMA')
  if (Object.hasOwn(layout, 'assets')) throw Error('E_LAYOUT unexpected assets in layout')
  const ids = new Set(layout.placements.map(p => p.asset))
  const assets = withPartDigests(layout.placements, [...ids].map(asset => lookup(asset)))
  const art = {...layout, assets}
  if (!legacy) return {art, encoded:Buffer.from(JSON.stringify(art, null, 2) + '\n')}

  // Frozen recipes retain their number tokens and the original insertion position.
  const position = Object.keys(layout).indexOf('placements') + (id === 'interaction' ? 0 : 1)
  return {art, encoded:composeLayoutBytes(text, assets, position)}
}
