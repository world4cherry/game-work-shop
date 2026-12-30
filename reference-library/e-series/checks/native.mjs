// Independent of the author replays. This file reads only the three native level definitions.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import {test} from 'node:test'
import {compileFunction} from 'node:vm'

const workshop = resolve(import.meta.dirname, '../../../workshop')
const local = createRequire(resolve(workshop, 'package.json'))
const {require: useTS} = local('tsx/cjs/api')
const {validate} = useTS(resolve(workshop, 'contracts/validate.ts'), import.meta.url)
const match = assert.partialDeepStrictEqual
const suites = {e3: hockey, e2: garden, e1: lights}
const keys = process.argv.slice(2)
assert(keys.length === 0 || keys.length === 1 && Object.hasOwn(suites, keys[0]),
  'node reference-library/e-series/checks/native.mjs [e3|e2|e1]')

// Supply the observer build flags in memory so each fixed step exposes its physical witnesses.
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
for (const key of keys.length ? keys : Object.keys(suites)) suites[key]()

function read(id, seed) {
  const path = resolve(import.meta.dirname, '../..', id, 'example/level.json')
  const level = JSON.parse(readFileSync(path, 'utf8'))
  match(level, {id, revision: 1, seed, scene: {camera: 'perspective'}})
  assert(level.scene.orbit?.views?.length)
  validate('Level', level)
  return level
}

function checks(level) {
  return (name, run) => test(level.id + ' · ' + name, t => {
    const sim = simulate(level)
    t.after(() => sim.dispose())
    run(sim, t)
  })
}

function advance(sim, steps = 1, win = false) {
  const start = sim.tick
  for (let i = 1; i <= steps; i++) {
    sim.step()
    assert.equal(sim.hold.events, Number(win && i === steps), '结算异常，步号 ' + sim.tick)
  }
  assert.equal(sim.tick, start + steps)
  return sim.frames.at(-1)
}

function locked(sim) {
  const {tick} = sim
  for (let i = 0; i < 30; i++) sim.step()
  assert.equal(sim.tick, tick)
  assert.equal(sim.hold.events, 1)
}

function object(frame, id) {
  const entry = frame.objects.find(o => o.id === id)
  assert(entry, '缺少对象 ' + id)
  return entry
}

function hockey() {
  const level = read('e3-air-hockey', 5503)
  const check = checks(level)
  check('几何 · 只推击槌，低梁拦槌，允许薄球落槽', sim => {
    const collider = id => object(sim.frames[0], id).collider
    const beam = collider('beam'), bed = collider('floor'), tray = collider('tray')
    const top = c => c.position[1] + c.size[1] / 2
    const clearance = beam.position[1] - beam.size[1] / 2 - top(bed)
    assert(collider('puck').size[1] < clearance && collider('hand').size[1] > clearance)
    assert(Math.abs(top(bed) - top(tray) - .36) < 1e-6)
    assert(Math.abs(tray.size[0] / 2 - collider('puck').size[0] / 2 - .66) < 1e-6)
    const puck = sim.items.find(o => o.s.id === 'puck')
    match(puck.s.physics, {type: 'dynamic', pushable: true, rotations: [false, true, false]})
    const hand = sim.items.find(o => o.s.id === 'hand')
    match(hand.s.physics, {type: 'kinematic', translations: [true, false, true]})
    assert(hand.drag.canPush && hand.drag.gesture !== 'pushLift')
    for (const item of sim.items) if (item !== hand) assert.equal(sim.grab(item), false)
    advance(sim, 180)
  })

  // The full puck must clear the opening, not just the leading edge.
  function qualifies(frame) {
    const puck = object(frame, 'puck'), [x, y, z] = puck.position
    return Math.abs(x) <= .66 && z >= -2.73 && z <= -2.09 && y >= -.345 && y <= -.28 &&
      puck.alive && puck.enabled && !puck.resetting && !frame.objects.some(o => o.dragging) &&
      Math.hypot(...puck.velocity) <= .08 && Math.hypot(...puck.angularVelocity) <= .4
  }
  function audit(sim) {
    let ticks = 0
    for (const frame of sim.frames) {
      ticks = qualifies(frame) ? ticks + 1 : 0
      assert.equal(frame.elapsed, ticks, '判稳步数异常，步号 ' + frame.tick)
      assert.equal(frame.events, Number(ticks === 15))
    }
  }
  function strike(sim, offset, hold = false) {
    const hand = sim.items.find(item => item.s.id === 'hand')
    assert(sim.grab(hand))
    for (let i = 1; i <= 37; i++) {
      sim.move(hand, [offset * Math.min(i / 12, 1), .155, 1.15 - .08 * Math.max(0, i - 12)])
      advance(sim)
      assert(hand.body.translation().z >= .269, '击槌越过低梁')
    }
    if (!hold) sim.release(hand)
    while (sim.tick < 390 && !sim.hold.events) sim.step()
    const pushed = sim.frames.flatMap(frame => frame.pushes)
    assert(pushed.some(p => p.from === 'hand' && p.to === 'puck' && p.impulse[2] < 0))
    audit(sim)
    return hand
  }
  check('实打 · 正推触柱反弹，球未下沉', sim => {
    strike(sim, 0)
    assert(sim.frames.some(f => f.contacts.some(c => [c.from, c.to].includes('post') &&
      [c.from, c.to].includes('puck'))))
    assert(sim.frames.every(f => object(f, 'puck').position[1] > -.28))
    assert.equal(sim.hold.events, 0)
  })
  for (const side of [-1, 1]) check('实打 · 偏心推击借' + (side < 0 ? '左' : '右') + '边板，落槽后松稳一次', sim => {
    strike(sim, -.31 * side)
    assert(sim.frames.some(f => side * object(f, 'puck').position[0] > 1.84))
    assert.equal(sim.hold.elapsed, 15)
    locked(sim)
  })
  check('实打 · 入槽后握住不结算，松手第 14 步重抓再放需重新计时', sim => {
    const hand = strike(sim, .31, true)
    assert.equal(sim.hold.events, 0)
    assert.equal(sim.signals.values.inSlot, true)
    sim.release(hand)
    advance(sim, 14)
    assert.equal(sim.hold.elapsed, 14)
    assert(sim.grab(hand))
    sim.release(hand)
    assert.equal(sim.hold.elapsed, 0)
    advance(sim, 15, true)
    locked(sim)
  })
  // A five-millimetre physical inset keeps the resting puck inside its scoring zone,
  // including Rapier contact slop. The rule bounds stay strict in the snapshot tests below.
  for (const [wall, x, z, vx, vz] of [
    ['左侧', -.55, -2.48, -1, 0], ['右侧', .55, -2.48, 1, 0], ['槽底后侧', .53, -2.62, 0, -1]
  ]) check('构造 · 入槽后贴' + wall + '壁，实体接触后仍能计分', sim => {
    const puck = sim.items.find(o => o.s.id === 'puck')
    puck.body.setTranslation({x, y: -.32, z}, true)
    puck.body.setLinvel({x: vx, y: 0, z: vz}, true)
    while (sim.tick < 180 && !sim.hold.events) sim.step()
    audit(sim)
    const touched = sim.frames.some(frame => {
      const [px, , pz] = object(frame, 'puck').position
      return vx ? vx * px > .65 : pz < -2.72
    })
    assert(touched, '样本未到达槽壁')
    locked(sim)
  })

  // Manually controlled snapshots isolate individual gates from motion and collisions.
  function fixture(sim) {
    const frame = structuredClone(sim.frames[0])
    const puck = object(frame, 'puck'), hand = object(frame, 'hand')
    return (change = {}, held = false, win = false) => {
      Object.assign(puck, {
        position: [0, -.32, -2.4], velocity: [0, 0, 0], angularVelocity: [0, 0, 0],
        alive: true, enabled: true, resetting: false
      }, change)
      hand.dragging = held
      sim.signals.refresh(frame.objects)
      assert.equal(sim.hold.step(frame.objects), Number(win), JSON.stringify(change))
    }
  }
  check('构造 · 槽口三轴边界，擦边或越线悬空会清零', sim => {
    const step = fixture(sim)
    for (const [axis, lo, hi] of [[0, -.66, .66], [1, -.345, -.28], [2, -2.73, -2.09]]) {
      for (const [edge, delta] of [[lo, -.001], [hi, .001]]) {
        const position = [0, -.32, -2.4]
        position[axis] = edge
        step({position})
        assert.equal(sim.hold.elapsed, 1)
        position[axis] += delta
        step({position})
        assert.equal(sim.hold.elapsed, 0)
      }
    }
    for (let i = 0; i < 30; i++) step({position: [0, .04, -2.15]})
    assert.equal(sim.hold.elapsed, 0)
  })
  check('构造 · 余速、余旋、失效和重置均不累计，临界速度允许', sim => {
    const step = fixture(sim)
    for (const change of [{velocity: [.081, 0, 0]}, {angularVelocity: [0, .401, 0]},
      {enabled: false}, {alive: false}, {resetting: true}, {velocity: [.06, 0, .06]}]) {
      for (let i = 0; i < 14; i++) step()
      assert.equal(sim.hold.elapsed, 14)
      step(change)
      assert.equal(sim.hold.elapsed, 0)
    }
    for (let i = 0; i < 20; i++) step({}, true)
    assert.equal(sim.hold.elapsed, 0)
    for (let i = 1; i <= 15; i++) step({velocity: [.08, 0, 0], angularVelocity: [0, .4, 0]}, false, i === 15)
    step()
    assert.equal(sim.hold.events, 1)
  })
}

function garden() {
  const level = read('e2-garden', 5502)
  const check = checks(level)
  const pots = [1, 2, 3], center = i => (i - 2) * .4
  const flags = values => pots.filter(i => values['wet' + i])
  const down = sim => assert(sim.controls.down('bottle', 'trigger'))
  const up = (sim, inside = true) => sim.controls.up('bottle', 'trigger', inside)

  // Sample explicit positions to hit exact thresholds without a floating point physics transform
  // or dependence on the bee's current waypoint. The trigger and all three writes are real.
  function fixture(sim, i) {
    const items = structuredClone(sim.frames[0].objects)
    const bottle = items.find(o => o.id === 'bottle'), bee = items.find(o => o.id === 'bee')
    const {signals, controls} = sim, v = signals.values, ready = 'ready' + i
    function position(x = center(i), bx = .2, held = false) {
      bottle.position[0] = x
      bee.position[0] = bx
      bottle.dragging = held
      signals.refresh(items)
    }
    function steps(n) {
      for (let k = 0; k < n; k++) signals.advance(items, controls.step)
    }
    function fire(reason, count) {
      up(sim)
      steps(1)
      const {writes} = signals.snapshot()
      const row = writes.find(w => w.write === 'wet' + i)
      const ok = reason === 'committed'
      assert.equal(writes.length, 3)
      match(row, {accepted: ok, reason})
      assert.equal(writes.filter(w => w.accepted).length, Number(ok))
      assert.equal(v.activations, count)
      assert.deepEqual(flags(v), ok ? [i] : [])
    }
    position()
    return {position, steps, fire, ready, v}
  }
  for (const i of pots) {
    check('构造 · 盆 ' + i + ' 对位两端、蜂保护边界及瓶身抓持', sim => {
      const {position, steps, ready, v} = fixture(sim, i)
      const x = center(i), round = n => Number(n.toFixed(3))
      for (const sign of [-1, 1]) {
        position(round(x + sign * .091))
        steps(12)
        assert.equal(v['aligned' + i], false)
        assert.equal(v[ready], false)
        position(round(x + sign * .09))
        steps(12)
        assert.equal(v[ready], true)
        position(x, round(x + sign * .11))
        steps(12)
        assert.equal(v['blocked' + i], true)
        assert.equal(v[ready], false)
        position(x, round(x + sign * .111))
        steps(12)
        assert.equal(v[ready], true)
        position(x, .2, true)
        steps(12)
        assert.equal(v[ready], false)
      }
    })
    check('构造 · 盆 ' + i + ' 第 11 步按住跨门槛不补算，重新按放才记一次', sim => {
      const {steps, fire, ready, v} = fixture(sim, i)
      steps(11)
      assert.equal(v[ready], false)
      down(sim)
      steps(5)
      assert.equal(v[ready], true)
      fire('early', 1)
      steps(12)
      down(sim)
      steps(3)
      fire('committed', 2)
    })
    check('构造 · 盆 ' + i + ' 第 12 步按下，持续按住仍需松手', sim => {
      const {steps, fire, ready, v} = fixture(sim, i)
      steps(12)
      assert.equal(v[ready], true)
      down(sim)
      steps(60)
      assert.deepEqual(flags(v), [])
      assert.equal(v.activations, 0)
      fire('committed', 1)
    })
  }
  for (const [reason, x, bx] of [['蜂进入再离开', 0, 0], ['喷口移出又返回', .4, .2]]) {
    check('构造 · ' + reason + '，重新就绪也不能替代重新按下', sim => {
      const {position, steps, fire, ready, v} = fixture(sim, 2)
      steps(12)
      down(sim)
      position(x, bx)
      steps(1)
      assert.equal(v[ready], false)
      position()
      steps(12)
      assert.equal(v[ready], true)
      fire('interrupted', 1)
      steps(12)
      down(sim)
      fire('committed', 2)
    })
  }
  check('构造 · 移出扳机或取消时不激活，不写任何一盆', sim => {
    const {v, steps} = fixture(sim, 2)
    steps(12)
    for (const cancel of [false, true]) {
      down(sim)
      if (cancel) sim.controls.cancel()
      else up(sim, false)
      steps(1)
      assert.deepEqual(sim.signals.snapshot().writes, [])
      assert.equal(v.activations, 0)
      assert.deepEqual(flags(v), [])
      steps(12)
    }
  })

  // Drag the actual kinematic bottle with the seeded bee. Pick a press from observed
  // coordinates and independent elapsed steps, without consulting ready flags or replays.
  for (const order of [[1, 1, 3, 2], [3, 2, 2, 1]]) {
    check('实拖 · 按 ' + order.join('、') + ' 顺序喷水，重复喷不增加已完成盆数', sim => {
      const bottle = sim.items.find(o => o.s.id === 'bottle')
      match(bottle.s.physics, {type: 'kinematic', translations: [true, false, false]})
      assert.equal(bottle.drag.type, 'drag')
      const done = new Set()
      for (const [index, i] of order.entries()) {
        const {x, y, z} = bottle.body.translation()
        assert(sim.grab(bottle))
        for (let k = 1; k <= 24; k++) {
          sim.move(bottle, [x + (center(i) - x) * k / 24, y + 1, z - 1])
          advance(sim)
        }
        const at = bottle.body.translation()
        assert(Math.abs(at.x - center(i)) < .001 && at.y === y && at.z === z)
        advance(sim, 15)
        assert.equal(sim.signals.values['ready' + i], false)
        sim.release(bottle)
        let ticks = 0
        for (let n = 0; n < 600 && ticks < 12; n++) {
          const frame = advance(sim)
          ticks = Math.abs(object(frame, 'bee').position[0] - center(i)) > .11 ? ticks + 1 : 0
          assert.equal(frame.signals['ready' + i], ticks === 12)
        }
        assert.equal(ticks, 12)
        down(sim)
        up(sim)
        done.add(i)
        const frame = advance(sim, 1, done.size === 3)
        assert.deepEqual(flags(frame.signals), pots.filter(j => done.has(j)))
        assert.equal(frame.signals.activations, index + 1)
        assert.deepEqual(frame.writes.filter(w => w.accepted).map(w => w.write), ['wet' + i])
      }
      locked(sim)
    })
  }
}

function lights() {
  const level = read('e1-lights', 5501)
  const check = checks(level)
  const {readOutputs} = useTS(resolve(workshop, 'player/signal-outputs.ts'), import.meta.url)
  const wiring = [[8, 1, 4], [1, 2], [2, 3], [3, 4], [4, 5, 8], [5, 6], [6, 7], [7, 8]]
  const numbers = wiring.map((_, index) => index + 1)
  const solution = [1, 3, 5, 6, 7]
  const target = '11100010'

  // Independent physical wires: toggle each connected lamp. No parsing or evaluating
  // the level's select/not graph to obtain the expected states.
  function observe(sim, on) {
    const expected = Array(8).fill(false)
    for (const i of on) for (const j of wiring[i - 1]) expected[j - 1] = !expected[j - 1]
    const values = sim.signals.values
    const indicators = readOutputs(level.outputs, values).filter(r => r.mode === 'lamp')
    assert.equal(indicators.length, 8)
    for (const i of numbers) {
      const state = sim.controls.byId('s' + i, 'rocker')
      match(state, {on: on.includes(i), committed: on.includes(i) ? 0 : -15})
      assert.equal(values['switch' + i], on.includes(i))
      assert.equal(values['lamp' + i], expected[i - 1])
      const lamp = indicators.find(r => r.object === 's' + i)
      match(lamp, {source: 'lamp' + i, control: 'rocker', value: expected[i - 1]})
    }
    const pattern = expected.map(Number).join('')
    assert.equal(values.matched, pattern === target)
    return pattern
  }
  function click(sim, i) {
    assert(sim.controls.down('s' + i, 'rocker'))
    sim.controls.up('s' + i, 'rocker', true)
  }

  check('穷举 · 256 种开关状态逐灯核对，只有一种终态', sim => {
    const patterns = new Set(), winners = []
    let previous = 0
    // Gray code changes exactly one switch. Preview the rule without committing time
    // so the terminal combination does not lock the remaining enumeration.
    for (let k = 0; k < 256; k++) {
      const mask = k ^ (k >> 1)
      if (k) click(sim, 1 + Math.log2(mask ^ previous))
      const on = numbers.filter(i => mask & (1 << (i - 1)))
      const pattern = observe(sim, on)
      const valid = sim.hold.preview(sim.frames[0].objects).ok
      assert.equal(valid, pattern === target)
      patterns.add(pattern)
      if (valid) winners.push(on)
      previous = mask
    }
    assert.equal(patterns.size, 256)
    assert.deepEqual(winners, [solution])
  })
  function* permutations(items) {
    if (!items.length) yield []
    for (const first of items) {
      for (const rest of permutations(items.filter(i => i !== first))) yield [first, ...rest]
    }
  }
  test(level.id + ' · 五拨的 120 条最短顺序逐条真实提交，最后一次松手才结算', () => {
    const orders = new Set()
    for (const order of permutations(solution)) {
      const sim = simulate(level)
      try {
        advance(sim)
        for (const [k, i] of order.entries()) {
          assert(sim.controls.down('s' + i, 'rocker'))
          advance(sim)
          sim.controls.up('s' + i, 'rocker', true)
          advance(sim, 1, k === 4)
        }
        assert.equal(observe(sim, solution), target)
        locked(sim)
        orders.add(order.join())
      } finally {
        sim.dispose()
      }
    }
    assert.equal(orders.size, 120)
  })
  check('1、3、8 四个目标灯全亮，单圈灯 4 多亮不能开盒；拨回后可就地纠正', sim => {
    for (const i of [1, 3, 8]) {
      click(sim, i)
      advance(sim)
    }
    assert.equal(observe(sim, [1, 3, 8]), '11110010')
    advance(sim, 30)
    for (const i of [8, 5, 7]) {
      click(sim, i)
      advance(sim)
    }
    assert.equal(observe(sim, [1, 3, 5, 7]), '11101110')
    click(sim, 6)
    advance(sim, 1, true)
    locked(sim)
  })
  check('每枚开关均可拨回原状，按住、移出后释放或取消不改灯态', sim => {
    for (const i of numbers) {
      const name = 's' + i
      for (const cancel of [false, true]) {
        assert(sim.controls.down(name, 'rocker'))
        advance(sim, 8)
        observe(sim, [])
        if (cancel) sim.controls.cancel()
        else sim.controls.up(name, 'rocker', false)
        advance(sim)
        observe(sim, [])
        assert.equal(sim.controls.byId(name, 'rocker').activations, 0)
      }
      click(sim, i)
      advance(sim)
      observe(sim, [i])
      click(sim, i)
      advance(sim)
      observe(sim, [])
      assert.equal(sim.controls.byId(name, 'rocker').activations, 2)
    }
  })
}
