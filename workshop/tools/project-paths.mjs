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

export function levelDir(id, revision, base = root) {
  assert(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}$/.test(id) && /^[1-9]\d*$/.test(String(revision)), 'E_KEY')
  const dirs = ['production/levels', 'qa/fixtures/levels'].map(name => join(base, name, id, String(revision))).filter(existsSync)
  assert.equal(dirs.length, 1, 'E_SCOPE missing or ambiguous ' + id + '@' + revision)
  folder(dirs[0])
  return dirs[0]
}

// The index attests the original bytes, including negative zero, cover images
// and the order of JSON keys. Do not rewrite it from a validation command.
export function readRoster(base = root) {
  const read = name => JSON.parse(regular(join(base, name)))
  const mode = read('scripts/source-policy.json').mode
  const suites = read('workshop/tools/suites.json')
  const scope = read('workshop/tools/review-scope.json')
  const cases = read('workshop/tools/candidate-cases.json')
  const policy = read('workshop/tools/review-policy.json')
  assert(['production','foundation'].includes(mode), 'E_MODE')
  assert.equal(scope.schemaVersion, 1, 'E_SCOPE')
  const desk = [...suites.current, ...suites.history, ...suites.lab, ...suites.gallery, ...suites.interaction]
  assert.equal(new Set(desk).size, desk.length, 'E_DUPLICATE desk')
  assert(desk.every(key => /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}@[1-9]\d*$/.test(key)), 'E_KEY')
  assert.equal(new Set(suites.current.map(key => key.split('@')[0])).size, suites.current.length, 'E_DUPLICATE production')
  assert.deepEqual(scope.entries.map(row => row.key), suites.current, 'E_SCOPE current')
  assert.deepEqual(Object.keys(cases).sort(), [...suites.current].sort(), 'E_CASES')
  assert.deepEqual(Object.keys(policy).sort(), [...suites.current].sort(), 'E_POLICY')
  assert.equal(suites.current.length === 0, mode === 'foundation', 'E_MODE production')
  assert(mode === 'foundation' ? scope.defaultKey === null && !suites.history.length : suites.current.includes(scope.defaultKey), 'E_DEFAULT')
  for (const {key, parent} of scope.entries) {
    const [id, rev] = key.split('@')
    assert(parent === null || suites.history.includes(parent) && parent.split('@')[0] === id &&
      Number(parent.split('@')[1]) < Number(rev), 'E_PARENT ' + key)
    assert(Array.isArray(cases[key]) && cases[key].length && cases[key].every(x => typeof x === 'string' && x.length) &&
      cases[key].length === new Set(cases[key]).size && typeof policy[key].random === 'boolean', 'E_CASES ' + key)
    assert.deepEqual(policy[key].negative, cases[key], 'E_POLICY ' + key)
  }
  return {mode, suites, scope, policy, cases, desk}
}

export function requireProduction(base = root) {
  const roster = readRoster(base)
  if (roster.mode === 'foundation') throw Error('E_NO_PRODUCTION 仅研发模式，暂无生产关卡。请先登记生产关卡和独立验收计划。')
  inspectContent(base)
  return roster
}

export function inspectContent(repo = root) {
  const {mode, suites, scope, policy, cases, desk} = readRoster(repo)
  const models = join(repo, 'production/models')
  const sourceLevels = join(repo, 'production/levels')
  const fixtureLevels = join(repo, 'qa/fixtures/levels')
  const parents = new Map(scope.entries.map(row => [row.key, row.parent]))
  const files = new Map(), revisions = [], used = new Set()
  for (const [location, base] of [['production', sourceLevels], ['fixture', fixtureLevels]]) {
    if (location === 'production' && mode === 'foundation') {
      // Git does not track empty directories. Never adopt a stale production tree.
      if (lstatSync(base, {throwIfNoEntry:false})) assert.deepEqual(folder(base), [], 'E_RESIDUAL production')
      continue
    }
    for (const id of children(base, /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}$/)) {
      for (const v of children(join(base, id), /^[1-9]\d*$/)) {
        const path = levelDir(id, v, repo)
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
        const parent = parents.get(key) ?? null
        if (location === 'production') {
          assert(parents.has(key), 'E_SCOPE unregistered ' + key)
          const acceptance = JSON.parse(files.get(prefix + 'acceptance.json'))
          assert.deepEqual(acceptance.cases.map(c => c.id).sort(), [...cases[key]].sort(), 'E_CASES ' + key)
          assert(acceptance.cases.every(c => c.expected.settlements === 0), 'E_NEGATIVE ' + key)
          assert(policy[key].random || !item.objects.some(o => o.behaviors?.some(b => b.type === 'wander')), 'E_RANDOM ' + key)
          assert(names.includes('solution.json') && names.includes('preview.webp') && names.includes('resources.json'), 'E_MISSING ' + key)
          if (item.scene.art) for (const link of JSON.parse(files.get(prefix + 'art.json')).navigation)
            assert(parents.has((link.id ?? id) + '@' + link.revision), 'E_NAVIGATION ' + key)
        }
        revisions.push({key, location, parent, desk: desk.includes(key),
          files: names.length, art: names.includes('art.json'), models: assets.map(a => a.sha256),
          digest: sha(lines.join(''))})
      }
    }
  }
  const keys = new Set(revisions.map(row => row.key))
  assert([...desk, ...suites.sample].every(key => keys.has(key)), 'E_MISSING registered revision')
  assert.deepEqual(revisions.filter(r => r.location === 'production').map(r => r.key).sort(), [...suites.current].sort(), 'E_SCOPE production')
  assert.deepEqual(folder(models), [...used].sort(), 'E_MODELS reference set')
  for (const name of [...used].sort()) {
    const b = regular(join(models, name))
    assert.equal(sha(b) + '.glb', name, 'E_MODEL ' + name)
    files.set('models/' + name, b)
  }
  const index = {schemaVersion: 1, revisions, models: [...used].sort().map(n => n.slice(0, -4))}
  const bytes = regular(join(repo, 'qa/fixtures/manifest.json'))
  assert.deepEqual(index, JSON.parse(bytes), 'E_CONTENT unregistered revision or model change')
  assert.equal(scope.dataRef, 'content-v1-' + sha(bytes), 'E_DATA_REF')
  return {files, index}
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
