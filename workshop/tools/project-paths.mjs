// Developer-only adapter. Author runtimes and published sites supply their own
// explicit levels roots. Never route an external or approved root through here.
import { createHash } from 'node:crypto'
import {
  existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync,
  realpathSync, renameSync, rmSync, writeFileSync
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

export const root = fileURLToPath(new URL('../..', import.meta.url))
export const production = resolve(root, 'production')
export const fixtures = resolve(root, 'qa/fixtures')
export const sourceLevels = join(production, 'levels')
export const fixtureLevels = join(fixtures, 'levels')
export const models = join(production, 'models')
export const registry = join(fixtures, 'manifest.json')
export const sha = data => createHash('sha256').update(data).digest('hex')

export function regular(path) {
  const info = lstatSync(path)
  assert(info.isFile() && info.nlink === 1 && realpathSync(path) === resolve(path), 'E_FILE ' + path)
  return readFileSync(path)
}

function folder(path) {
  assert(lstatSync(path).isDirectory() && realpathSync(path) === resolve(path), 'E_ROOT ' + path)
  return readdirSync(path).sort()
}

function children(path, allowed) {
  const names = folder(path)
  assert(names.length > 0 && names.every(name => allowed.test(name)), 'E_DATA_PATH ' + path)
  return names
}

export function levelDir(id, revision) {
  assert(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}$/.test(id) && /^[1-9]\d*$/.test(String(revision)), 'E_KEY')
  const dirs = [sourceLevels, fixtureLevels].map(base => join(base, id, String(revision))).filter(existsSync)
  assert.equal(dirs.length, 1, 'E_SCOPE missing or ambiguous ' + id + '@' + revision)
  folder(dirs[0])
  return dirs[0]
}

// The index attests the original bytes, including negative zero, cover images
// and the order of JSON keys. Do not rewrite it from a validation command.
export function inspectContent() {
  const files = new Map(), revisions = [], used = new Set()
  for (const [location, base] of [['production', sourceLevels], ['fixture', fixtureLevels]]) {
    for (const id of children(base, /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}$/)) {
      for (const v of children(join(base, id), /^[1-9]\d*$/)) {
        const path = levelDir(id, v)
        const key = id + '@' + v
        const names = children(path, /^(?:(?:level|layout|art|resources|solution|acceptance)\.json|preview\.webp)$/)
        const prefix = 'levels/' + id + '/' + v + '/'
        const lines = []
        for (const name of names) {
          const b = regular(join(path, name))
          files.set(prefix + name, b)
          lines.push(sha(b) + '\t' + b.length + '\t' + name + '\n')
        }
        const item = JSON.parse(files.get(prefix + 'level.json'))
        assert(item.id === id && String(item.revision) === v, 'E_ID ' + key)
        const assets = names.includes('art.json') ? JSON.parse(files.get(prefix + 'art.json')).assets : []
        assert.equal(Boolean(item.scene.art), names.includes('art.json'), 'E_ART ' + key)
        for (const asset of assets) {
          assert(/^[a-f0-9]{64}$/.test(asset.sha256), 'E_MODEL ' + key)
          used.add(asset.sha256 + '.glb')
        }
        const parent = location === 'production' ? id + '@4' : null
        revisions.push({key, location, parent, desk: id !== 'interaction' || v === '3',
          files: names.length, art: names.includes('art.json'), models: assets.map(a => a.sha256),
          digest: sha(lines.join(''))})
      }
    }
  }
  assert.deepEqual(folder(models), [...used].sort(), 'E_MODELS reference set')
  for (const name of [...used].sort()) {
    const b = regular(join(models, name))
    assert.equal(sha(b) + '.glb', name, 'E_MODEL ' + name)
    files.set('models/' + name, b)
  }
  return {files, index: {schemaVersion: 1, revisions, models: [...used].sort().map(n => n.slice(0, -4))}}
}

function verifyView(dir, files) {
  const remaining = new Set(files.keys())
  function visit(prefix) {
    for (const name of folder(join(dir, prefix))) {
      const key = prefix + name
      const path = join(dir, key)
      if (lstatSync(path).isDirectory()) {
        assert([...remaining].some(k => k.startsWith(key + '/')), 'E_VIEW unexpected directory ' + key)
        visit(key + '/')
      } else {
        assert(remaining.delete(key) && regular(path).equals(files.get(key)), 'E_VIEW changed ' + key)
      }
    }
  }
  visit('')
  assert.equal(remaining.size, 0, 'E_VIEW missing ' + [...remaining].join(', '))
}

// A private, verified union for existing tools that expect sibling levels/ and
// models/. No symbolic links or shared inodes. Only publish complete trees.
export function combinedLevels() {
  const { files, index } = inspectContent()
  const raw = regular(registry)
  assert.deepEqual(index, JSON.parse(raw), 'E_CONTENT unregistered revision or model change')
  const cache = resolve(root, '.cache')
  mkdirSync(cache, { recursive: true })
  folder(cache)
  const dir = join(cache, 'content-' + sha(raw).slice(0, 24))
  if (!existsSync(dir)) {
    const staging = mkdtempSync(join(cache, '.content-'))
    try {
      for (const [path, bytes] of files) {
        const dest = join(staging, path)
        mkdirSync(dirname(dest), {recursive: true})
        writeFileSync(dest, bytes, {flag: 'wx'})
      }
      try { renameSync(staging, dir) }
      catch (error) {
        if (!existsSync(dir)) throw error // another worker may have published the same view
      }
    } finally {
      if (existsSync(staging)) rmSync(staging, { recursive: true })
    }
  }
  verifyView(dir, files)
  return join(dir, 'levels')
}
