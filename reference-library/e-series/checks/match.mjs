// Physics and application checks use real contact events, independent of browser replays.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import {test} from 'node:test'
import {compileFunction} from 'node:vm'

const workshop = resolve(import.meta.dirname, '../../../workshop')
const local = createRequire(resolve(workshop, 'package.json'))
const {require: useTS} = local('tsx/cjs/api')
const {roundLevel, observeMatch} = useTS(resolve(import.meta.dirname, '../match.ts'), import.meta.url)
const {validate} = useTS(resolve(workshop, 'contracts/validate.ts'), import.meta.url)
const source = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../e3-air-hockey/example/level.json'), 'utf8'))
assert.partialDeepStrictEqual(source, {id: 'e3-air-hockey', revision: 1, seed: 5503})
const {outputFiles} = local('esbuild').buildSync({
  absWorkingDir: workshop, entryPoints: ['engine/world.ts'], platform: 'node',
  bundle: true, external: ['@dimforge/rapier3d-compat'], write: false,
  define: {'import.meta.env.MODE': '"observe"', 'import.meta.env.CT_INTERNAL': 'false'}
})
const mod = {exports: {}}
compileFunction(outputFiles[0].text, ['module', 'exports', 'require'])(mod, mod.exports, local)
const {simulate, dt} = mod.exports
await local('@dimforge/rapier3d-compat').init()
assert.equal(dt, 1 / 60)

function game(t, round) {
  const level = roundLevel(source, round)
  validate('Level', level)
  const sim = simulate(level)
  t.after(() => sim.dispose())
  const match = observeMatch(sim)
  const item = id => sim.items.find(o => o.s.id === id)
  const hand = item('hand'), puck = item('puck')
  const contacts = []
  function advance(count = 1) {
    for (let i = 0; i < count && !sim.hold.events; i++) {
      sim.step()
      match.tick()
      const frame = sim.frames.at(-1)
      const disk = frame.objects.find(o => o.id === 'puck')
      const [x, y, z] = disk.position
      const inSlot = Math.abs(x) <= .66 && z >= -2.73 && z <= -2.09 && y >= -.345 && y <= -.28
      assert.equal(match.inTray, inSlot, '按完整球饼核对落槽')
      assert.equal(match.held, hand.dragging)
      if (Math.hypot(...disk.velocity) > .08 || Math.hypot(...disk.angularVelocity) > .4 ||
          hand.dragging || inSlot || y < 0 || frame.events) {
        assert.equal(match.canServe, false, '运动、抓持、下落或得分时误开重发，步号 ' + frame.tick)
      }
      for (const {from, to} of sim.impacts) {
        if (from === 'puck' || to === 'puck') contacts.push({tick: frame.tick, other: from === 'puck' ? to : from})
      }
    }
  }
  function hit(offset, speed, held = false) {
    assert(sim.grab(hand))
    for (let i = 1; i <= 12; i++) {
      sim.move(hand, [offset * i / 12, .155, 1.15])
      advance()
    }
    for (let i = 1; i <= 25; i++) {
      sim.move(hand, [offset, .155, 1.15 - speed * i])
      advance()
    }
    if (!held) sim.release(hand)
  }
  return {level, sim, match, hand, puck, advance, hit, contacts}
}

test('E3 · 球心已越线，球饼压在台沿停稳，未得分且可重发', t => {
  const {sim, match, puck, hit, advance} = game(t, 1)
  hit(.245, .04)
  advance(480)
  const {y, z} = puck.body.translation()
  assert(puck.body.isSleeping() && y > .02 && z < -1.95 && z > -2.09, '预期球饼仍受台沿承托')
  assert.equal(match.inTray, false)
  assert.equal(sim.hold.events, 0)
  // Sleeping proves the puck has stopped now. The preceding twenty steps
  // can still contain substantial travel, so wait a full quiet interval.
  const earlier = sim.frames.at(-21).objects.find(o => o.id === 'puck').position
  assert(Math.abs(earlier[0] - puck.body.translation().x) > .003)
  assert.equal(match.canServe, false)
  advance(21)
  assert.equal(match.canServe, true, '压线停球无法重发')
})

test('E3 · 换挡只改变本轮几何，不改原件、前局或单球判据', () => {
  const original = structuredClone(source)
  const games = [1, 2, 3].map(n => roundLevel(source, n))
  assert.deepEqual(games[0], original)
  for (const [index, level] of games.entries()) {
    const block = level.objects.find(o => o.id === 'block')
    assert.equal(level.objects.find(o => o.id === 'puck').position[2], index === 2 ? .59 : .47)
    if (!index) assert.equal(block, undefined)
    else assert.partialDeepStrictEqual(block, {
      position: [index === 1 ? -1.57 : 1.57, .15, -.48], size: [.88, .3, .25],
      physics: {type: 'fixed', friction: .025, restitution: .25}
    })
    assert.deepEqual(level.winCondition, original.winCondition)
  }
  assert.deepEqual(source, original)
  assert.throws(() => roundLevel(source, 4))
})

for (const [round, offset, wall, expected] of [
  [1, .31, 'wallA', 1], [1, -.31, 'wallB', 1],
  [2, .31, 'block', 0], [2, -.31, 'wallB', 1],
  [3, -.31, 'block', 0], [3, .31, 'wallA', 1]
]) {
  test('E3 · 第 ' + round + ' 轮' + (offset > 0 ? '左路' : '右路') + '触及 ' + wall, t => {
    const {sim, hit, match, contacts, advance} = game(t, round)
    hit(offset, .08)
    advance(353)
    assert.equal(contacts.find(c => c.other !== 'hand')?.other, wall)
    assert.equal(sim.hold.events, expected)
    assert.equal(match.shots, 1)
    if (expected) {
      assert.equal(match.inTray, true)
      assert.equal(sim.frames.at(-1).elapsed, 15)
      assert.equal(match.canServe, false)
    }
  })
}

test('E3 · 入槽不松槌不重发，松槌满十五步才得一分', t => {
  const {sim, hand, hit, match, advance} = game(t, 1)
  hit(.31, .08, true)
  advance(330)
  assert.equal(match.inTray, true)
  assert.equal(match.held, true)
  assert.equal(sim.hold.events, 0)
  assert.equal(sim.frames.at(-1).elapsed, 0)
  assert.equal(match.canServe, false)
  sim.release(hand)
  advance(14)
  assert.equal(sim.hold.events, 0)
  assert.equal(sim.frames.at(-1).elapsed, 14)
  advance()
  assert.equal(sim.hold.events, 1)
  assert.equal(match.shots, 1)
})

test('E3 · 空场不重发，连续冲量只算一击，反弹撞到静止槌不加击数', t => {
  const {match, hit, advance, sim, contacts} = game(t, 1)
  advance(90)
  assert.equal(match.canServe, false)
  assert.equal(match.shots, 0)
  hit(0, .08)
  const releasedAt = sim.tick
  assert.equal(match.shots, 1)
  assert.equal(match.moving, true)
  assert.equal(match.canServe, false)
  advance(340)
  const pushes = sim.frames.filter(f => f.pushes.some(p => p.to === 'puck' && p.from === 'hand'))
  assert(pushes.length >= 2 && pushes.every(f => f.tick <= releasedAt))
  assert(contacts.some(c => c.other === 'post'))
  assert(contacts.some(c => c.other === 'hand' && c.tick > releasedAt), '须有松手后的真实回弹接触')
  assert.equal(match.shots, 1)
  assert.equal(sim.hold.events, 0)
})

test('E3 · 静稳窗口被重抓和余旋打断，释放并停稳后重新计时', t => {
  const {sim, hand, match, hit, advance, puck} = game(t, 1)
  hit(0, .08)
  advance(450)
  assert.equal(match.canServe, true)
  assert(sim.grab(hand))
  assert.equal(match.canServe, false)
  advance(25)
  sim.release(hand)
  advance(20)
  assert.equal(match.canServe, false)
  puck.body.setAngvel({x: 0, y: 8, z: 0}, true)
  advance()
  assert(Math.abs(puck.body.angvel().y) > .4)
  assert.equal(match.canServe, false)
  puck.body.setAngvel({x: 0, y: 0, z: 0}, true)
  advance(20)
  assert.equal(match.canServe, false)
  advance()
  assert.equal(match.canServe, true)
})
