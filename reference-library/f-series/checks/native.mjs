// Read only the three native levels. Puzzles, board and recipe below are the
// design inputs, independent of solution.json, acceptance.json and the app.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import {test} from 'node:test'
import {compileFunction} from 'node:vm'

const suites = {f2: beads, f3: pizza, f1: dispatch}
const keys = process.argv.slice(2)
assert(!keys.length || keys.length === 1 && Object.hasOwn(suites, keys[0]),
  'node reference-library/f-series/checks/native.mjs [f2|f3|f1]')
const workshop = resolve(import.meta.dirname, '../../../workshop')
const local = createRequire(resolve(workshop, 'package.json'))
const {require: useTS} = local('tsx/cjs/api')
const {validate} = useTS(resolve(workshop, 'contracts/validate.ts'), import.meta.url)
// Use the player clock without retaining a full history of all 90 physical runs.
const {outputFiles} = local('esbuild').buildSync({
  absWorkingDir: workshop, entryPoints: ['engine/world.ts'], platform: 'node',
  bundle: true, external: ['@dimforge/rapier3d-compat'], write: false,
  define: {'import.meta.env.MODE': '"production"', 'import.meta.env.CT_INTERNAL': 'false'}
})
const mod = {exports: {}}
compileFunction(outputFiles[0].text, ['module', 'exports', 'require'])(mod, mod.exports, local)
const {simulate, dt} = mod.exports
await local('@dimforge/rapier3d-compat').init()
assert.equal(dt, 1 / 60)
const match = assert.partialDeepStrictEqual
for (const key of keys.length ? keys : Object.keys(suites)) suites[key]()

function read(id, seed) {
  const file = resolve(import.meta.dirname, '../..', id, 'example/level.json')
  const level = JSON.parse(readFileSync(file, 'utf8'))
  match(level, {id, revision: 1, seed, scene: {camera: 'perspective'}})
  assert(level.scene.orbit?.views?.length)
  validate('Level', level)
  return level
}

function play(level, run) {
  const sim = simulate(level)
  try { return run(sim) } finally { sim.dispose() }
}

function checks(level) {
  return (name, run) => test(level.id + ' · ' + name, () => play(level, run))
}

function advance(sim, count = 1, win = false) {
  const start = sim.tick
  for (let i = 1; i <= count; i++) {
    sim.step()
    assert.equal(sim.hold.events, Number(win && i === count), '结算异常，步号 ' + sim.tick)
  }
  assert.equal(sim.tick, start + count)
}

function locked(sim) {
  const {tick} = sim
  for (let i = 0; i < 60; i++) sim.step()
  assert.equal(sim.hold.events, 1)
  assert.equal(sim.tick, tick)
}

function near(actual, expected, label) {
  assert(Math.abs(actual - expected) < 1e-6, label + ' 应为 ' + expected + '，得到 ' + actual)
}

function item(sim, id) {
  const row = sim.items.find(o => o.s.id === id)
  assert(row, '缺少对象 ' + id)
  return row
}

function beads() {
  const level = read('f2-beads', 5602), check = checks(level)
  const trays = ['left', 'mid', 'right']
  const byGate = {left1: 'blueL', left2: 'red', mid1: 'blueM', mid2: 'white', right1: 'gold1', right2: 'gold2'}
  const ids = Object.values(byGate)
  const color = {blueL: '蓝', blueM: '蓝', red: '红', white: '白', gold1: '金', gold2: '金'}
  const pattern = order => order.map(id => color[id]).join('')
  const target = '蓝金红蓝金白', height = i => .18 + .36 * i
  const point = (objects, id) => objects.find(o => o.id === id)
  const seated = (objects, order) => order.every((id, i) => {
    const o = point(objects, id), [x, y, z] = o.position
    return o.alive && o.enabled && !o.resetting && Math.hypot(x, y - height(i), z) <= .07 &&
      Math.hypot(...o.velocity) <= .06 && Math.hypot(...o.angularVelocity) <= .45
  })

  function pull(sim, gate) {
    const plate = item(sim, gate)
    assert.equal(sim.signals.values[gate + 'In'], true)
    assert(sim.click(plate))
    assert.equal(sim.signals.values[gate + 'In'], false)
    assert(!plate.alive && !plate.body.isEnabled())
    assert.equal(sim.click(plate), false, '同一托片只可抽走一次')
    for (const tray of trays) {
      const stock = [1, 2].some(i => item(sim, tray + i).alive)
      assert.equal(sim.signals.values[tray + 'Stock'], stock)
      assert.equal(sim.signals.values[tray + 'Empty'], !stock)
    }
    assert.equal(sim.signals.values.allSpent, Object.keys(byGate).every(id => !item(sim, id).alive))
  }

  // A legal draw takes the bottom remaining bead from one column. Wait for
  // the entire prefix to rest before the next draw, independent of the HUD.
  function draw(sim, path) {
    const draws = [0, 0, 0], order = []
    for (const digit of path) {
      const k = Number(digit) - 1
      const gate = trays[k] + (++draws[k]), id = byGate[gate]
      pull(sim, gate)
      order.push(id)
      const correct = pattern(order) === target
      let steps = 0, falling = false, rolling = false
      for (let i = 0; i < 360 && steps < 18; i++) {
        sim.step()
        const {objects} = sim.readFeedback()
        const bead = point(objects, id)
        falling ||= bead.velocity[1] < -.1
        rolling ||= Math.abs(bead.angularVelocity[2]) > .45
        near(bead.position[2], 0, id + ' 离开槽面')
        assert(!bead.resetting)
        steps = seated(objects, order) ? steps + 1 : 0
        assert.equal(sim.hold.elapsed, correct ? steps : 0, path + ' 判稳步号 ' + sim.tick)
        assert.equal(sim.hold.events, Number(correct && steps === 18))
      }
      assert(falling, path + ' 未观测到真实下落 ' + id)
      if (k !== 1) assert(rolling, path + ' 侧匣未观测到绕 Z 轴滚动 ' + id)
      assert.equal(steps, 18, path + ' 未按出料次序落稳 ' + order)
    }
    if (sim.hold.events) locked(sim)
    else advance(sim, 60)
    return sim.hold.events
  }

  function* paths(prefix = '', left = [2, 2, 2]) {
    if (prefix.length === 6) yield prefix
    else for (let i = 0; i < 3; i++) if (left[i]) {
      const next = left.slice()
      next[i]--
      yield* paths(prefix + (i + 1), next)
    }
  }

  test(level.id + ' · 实投全部 90 种逐珠落稳的取料顺序，仅 131232 通过', () => {
    const all = new Set(paths())
    assert.equal(all.size, 90)
    const wins = [...all].filter(path => play(level, sim => draw(sim, path)))
    assert.deepEqual(wins, ['131232'])
  })
  check('实投 · 久置一分钟，休眠珠仍会随撤托掉落，整珠不可直接拖走', sim => {
    advance(sim, 3600)
    for (const [gate, id] of Object.entries(byGate)) {
      const bead = item(sim, id)
      match(bead.s.physics, {type: 'dynamic', translations: [true, true, false], rotations: [false, false, true]})
      assert.equal(sim.grab(bead), false)
      assert.equal(sim.click(bead), false)
      assert.equal(bead.body.isSleeping(), true, id)
      assert.equal(sim.signals.values[gate + 'In'], true)
    }
    assert.equal(draw(sim, '131232'), 1)
  })
  check('实投 · 先拆上片，双珠同落，底两层缺金，余片全抽完也不能通关', sim => {
    // Simultaneous draws can overtake one another at the funnel. Either
    // physical order must fail because the second layer must be gold.
    const wrongPair = () => {
      const {objects} = sim.readFeedback()
      assert(seated(objects, ['blueL', 'red']) || seated(objects, ['red', 'blueL']))
    }
    pull(sim, 'left2')
    advance(sim, 240)
    assert(item(sim, 'red').body.translation().y > item(sim, 'blueL').body.translation().y)
    pull(sim, 'left1')
    advance(sim, 360)
    wrongPair()
    for (const gate of ['mid2', 'right2', 'mid1', 'right1']) pull(sim, gate)
    advance(sim, 480)
    assert.equal(sim.hold.elapsed, 0)
    wrongPair()
  })

  // Synthetic snapshots isolate the colour rule, including physically
  // unreachable swaps of two indistinguishable beads. No input is implied.
  function fixture(sim) {
    const {objects} = sim.snapshot()
    for (const gate of Object.keys(byGate)) Object.assign(point(objects, gate), {alive: false, enabled: false})
    return (order, change = () => {}) => {
      const sample = structuredClone(objects)
      order.forEach((id, i) => { point(sample, id).position = [0, height(i), 0] })
      change(sample)
      sim.signals.refresh(sample)
      return sim.hold.step(sample)
    }
  }
  check('构造 · 720 种珠号排列仅 4 种同色交换合格', sim => {
    const step = fixture(sim)
    let count = 0, valid = 0
    function visit(order) {
      if (order.length < 6) {
        for (const id of ids) if (!order.includes(id)) visit([...order, id])
        return
      }
      sim.hold.interrupt()
      assert.equal(step(order), 0)
      assert.equal(sim.hold.elapsed, Number(pattern(order) === target), order.join())
      valid += sim.hold.elapsed
      count++
    }
    visit([])
    assert.deepEqual([count, valid], [720, 4])
  })
  check('构造 · 第 17 步受扰清零，区分托片余留、擦边、余速、余旋和失效', sim => {
    const step = fixture(sim), order = ['blueM', 'gold2', 'red', 'blueL', 'gold1', 'white']
    for (const [id, fields] of [
      ['left2', {alive: true, enabled: true}], ['gold2', {position: [.071, height(1), 0]}],
      ['blueM', {velocity: [.061, 0, 0]}], ['red', {angularVelocity: [0, .451, 0]}],
      ['white', {alive: false}], ['blueL', {resetting: true}]
    ]) {
      for (let i = 0; i < 17; i++) assert.equal(step(order), 0)
      assert.equal(sim.hold.elapsed, 17)
      assert.equal(step(order, objects => Object.assign(point(objects, id), fields)), 0, id)
      assert.equal(sim.hold.elapsed, 0)
    }
    for (let i = 1; i <= 18; i++) assert.equal(step(order), Number(i === 18))
  })
}

function pizza() {
  const level = read('f3-pizza', 5603), check = checks(level)
  const part = {power: 'dial', share: 'dial', top: 'dial', bottom: 'dial', switch: 'rocker', oven: 'door'}
  const state = (sim, id) => sim.controls.get(id, part[id])
  const down = (sim, id) => sim.controls.down(id, part[id])
  const up = (sim, id, inside = true) => sim.controls.up(id, part[id], inside)
  const turn = (sim, id, ratio) => sim.controls.drag(id, part[id], ratio - state(sim, id).ratio)

  // The face gets hotter clockwise. The mechanical index increases in
  // the other direction, from -26 to +82 degrees.
  function dial(sim, id, percent) {
    assert(down(sim, id))
    advance(sim)
    turn(sim, id, 1 - percent / 100)
    advance(sim)
    up(sim, id)
    const input = state(sim, id)
    near(input.committed, 82 - 1.08 * percent, id)
    assert.equal(input.index, (100 - percent) / (id === 'power' ? 20 : 25))
  }
  function meters(sim, power, share, off = false) {
    const v = sim.signals.values
    assert.equal(v.powerIndex, (100 - power) / 20)
    assert.equal(v.shareIndex, (100 - share) / 25)
    near(v.powerLevel, power, '总火力')
    near(v.shareLevel, share, '上火占比')
    for (const [id, fraction] of [['top', share], ['bottom', 100 - share]]) {
      const heat = off ? 0 : power * fraction / 100
      near(v[id + 'Heat'], heat, id)
      near(v[id + 'Ratio'], heat / 100, id)
      const meter = state(sim, id)
      near(meter.q, 82 - 1.08 * heat, id)
      near(meter.committed, meter.q, id)
      assert.equal(meter.active, false)
    }
  }
  function set(sim, power, share) {
    dial(sim, 'power', power)
    dial(sim, 'share', share)
    meters(sim, power, share)
  }
  function confirm(sim, flag) {
    assert(down(sim, 'switch'))
    advance(sim, 5)
    assert.equal(sim.signals.values[flag], false)
    up(sim, 'switch')
    advance(sim)
    const {writes, signals} = sim.snapshot()
    assert.deepEqual(writes.filter(row => row.accepted).map(row => row.write), [flag])
    assert.equal(signals[flag], true)
  }
  function crust(sim) {
    set(sim, 80, 25)
    advance(sim, 36)
    confirm(sim, 'crust')
  }
  function finish(sim) {
    crust(sim)
    set(sim, 60, 75)
    advance(sim, 36)
    confirm(sim, 'off')
  }
  for (const second of [false, true]) {
    const stage = second ? '上色' : '脆底'
    const ready = second ? 'finishReady' : 'crustReady'
    const flag = second ? 'off' : 'crust'
    const [p, s] = second ? [60, 75] : [80, 25]
    check(stage + ' · 遍历 30 组双旋钮，核对双表、许可和唯一区间', sim => {
      if (second) crust(sim)
      const allowed = []
      for (let power = 0; power <= 100; power += 20) for (let share = 0; share <= 100; share += 25) {
        set(sim, power, share)
        advance(sim, 36)
        const ok = power === p && share === s
        assert.equal(sim.signals.values.crustReady, !second && ok)
        assert.equal(sim.signals.values.finishReady, second && ok)
        if (state(sim, 'switch').enabled) allowed.push([power, share])
        assert.equal(down(sim, 'oven'), false)
      }
      assert.deepEqual(allowed, [[p, s]])
    })
    check(stage + ' · 第 35 步提前按住不补记，第 36 步之后须重新按，移出与取消可恢复', sim => {
      if (second) crust(sim)
      set(sim, p, s)
      advance(sim, 35)
      assert.equal(sim.signals.values[ready], false)
      assert.equal(down(sim, 'switch'), false)
      advance(sim)
      assert.equal(sim.signals.values[ready], true)
      up(sim, 'switch')
      advance(sim)
      for (const cancel of [true, false]) {
        assert(down(sim, 'switch'))
        if (cancel) sim.controls.cancel()
        else up(sim, 'switch', false)
        advance(sim)
        assert.equal(sim.signals.values[flag], false)
        assert.equal(state(sim, 'switch').activations, Number(second))
      }
      confirm(sim, flag)
      assert.equal(state(sim, 'switch').activations, 1 + Number(second))
      assert.equal(down(sim, 'switch'), false)
    })
  }
  check('从动盘不可手调，不发人工事件。主盘预览可带动双表，但不能计时，取消后回到原读数', sim => {
    dial(sim, 'share', 25)
    for (const id of ['top', 'bottom']) assert.equal(down(sim, id), false)
    assert(down(sim, 'power'))
    turn(sim, 'power', .2)
    meters(sim, 80, 25)
    advance(sim, 60)
    assert.equal(sim.signals.values.crustReady, false)
    assert.equal(down(sim, 'switch'), false)
    sim.controls.cancel()
    advance(sim)
    meters(sim, 40, 25)
    assert.equal(sim.signals.values.released, 0)
    dial(sim, 'power', 80)
    advance(sim)
    assert.deepEqual(sim.snapshot().controlEvents.map(e => [e.object, e.kind]),
      [['power', 'changed'], ['power', 'released']])
  })
  check('原档松手、跨档再折返、跨三档提交分别核对 changed 与 released', sim => {
    dial(sim, 'power', 40)
    advance(sim)
    match(sim.signals.values, {changed: 0, released: 1})
    assert(down(sim, 'power'))
    turn(sim, 'power', 0)
    turn(sim, 'power', .6)
    up(sim, 'power')
    advance(sim)
    match(sim.signals.values, {changed: 0, released: 2})
    dial(sim, 'power', 100)
    advance(sim)
    match(sim.signals.values, {changed: 1, released: 3})
  })
  check('第 35 步重抓任一主盘，即使不换档也要重新松手满 36 步', sim => {
    set(sim, 80, 25)
    for (const id of ['power', 'share']) {
      advance(sim, 35)
      assert.equal(sim.signals.values.crustReady, false)
      assert(down(sim, id))
      advance(sim, 3)
      assert.equal(sim.signals.values.crustReady, false)
      up(sim, id)
    }
    advance(sim, 35)
    assert.equal(sim.signals.values.crustReady, false)
    advance(sim)
    assert.equal(sim.signals.values.crustReady, true)
  })
  check('两段顺序确认，断火后锁定双盘。开门未放、角度不足或中断不结算，重新开到 80° 保持 15 步', sim => {
    finish(sim)
    meters(sim, 60, 75, true)
    for (const id of ['share', 'power', 'switch']) assert.equal(down(sim, id), false)
    assert(down(sim, 'oven'))
    turn(sim, 'oven', 1)
    advance(sim, 60)
    assert.equal(sim.hold.elapsed, 0)
    sim.controls.cancel()
    advance(sim, 20)
    near(state(sim, 'oven').q, 0, '取消后炉门')
    for (const angle of [79, 79.9, 80]) {
      assert(down(sim, 'oven'))
      turn(sim, 'oven', angle / 90)
      up(sim, 'oven')
      near(state(sim, 'oven').committed, angle, '炉门')
      advance(sim, 14)
      assert.equal(sim.hold.elapsed, angle < 80 ? 0 : 14)
    }
    assert(down(sim, 'oven'))
    advance(sim)
    assert.equal(sim.hold.elapsed, 0)
    up(sim, 'oven')
    advance(sim, 15, true)
    locked(sim)
  })
}

function dispatch() {
  const level = read('f1-dispatch', 5601), check = checks(level)
  // Positions are the leftmost / backmost occupied square. One drag can
  // cross any number of consecutive free squares, never another vehicle.
  const rows = ['...B...', 'AAABGE.', '.HH.GEI', 'DF....I', 'DFCCC.I']
  const board = rows.join('')
  const cars = [...'ABCDEFGHI'].map(id => {
    const cell = board.indexOf(id), horizontal = board[cell + 1] === id
    const [x, z] = [cell % 7, Math.floor(cell / 7)]
    return {id, horizontal, size: board.split(id).length - 1,
      start: horizontal ? x : z, lane: horizontal ? z : x, length: horizontal ? 7 : 5}
  })
  const start = cars.map(car => car.start).join('')
  const cell = (car, position) => car.horizontal ? car.lane * 7 + position : position * 7 + car.lane
  const change = (key, i, to) => key.slice(0, i) + to + key.slice(i + 1)
  const ready = key => key.startsWith('43')

  function* moves(key) {
    const used = new Set()
    for (const [i, car] of cars.entries()) {
      for (let j = 0; j < car.size; j++) used.add(cell(car, Number(key[i]) + j))
    }
    for (const [i, car] of cars.entries()) for (const sign of [-1, 1]) {
      for (let p = Number(key[i]) + sign; p >= 0 && p + car.size <= car.length; p += sign) {
        if (used.has(cell(car, sign < 0 ? p : p + car.size - 1))) break
        yield [i, p]
      }
    }
  }

  // Store all shortest incoming edges, including paths that merge before
  // the exit. Stop at the first successful breadth, not the first route.
  function shortest() {
    let frontier = [start]
    const parents = new Map([[start, []]])
    for (let step = 0; step < 9 && !frontier.some(ready); step++) {
      const next = new Map()
      for (const key of frontier) for (const [i, p] of moves(key)) {
        const child = change(key, i, p)
        if (parents.has(child)) continue
        if (!next.has(child)) next.set(child, [])
        next.get(child).push([key, i, p])
      }
      for (const [key, edges] of next) parents.set(key, edges)
      frontier = [...next.keys()]
    }
    function paths(key) {
      if (key === start) return [[]]
      return parents.get(key).flatMap(([prev, i, p]) => paths(prev).map(path => [...path, [i, p]]))
    }
    const routes = frontier.filter(ready).flatMap(paths)
    assert.equal(new Set(routes.map(path => JSON.stringify(path))).size, 18)
    assert.equal(routes.length, 18)
    assert(routes.every(path => path.length === 9))
    return routes
  }

  const center = (car, p) => .8 * (p + (car.size - car.length) / 2)
  function boardAt(sim, key) {
    for (const [i, car] of cars.entries()) {
      const {x, y, z} = item(sim, car.id).body.translation()
      near(y, .27, car.id + ' 离开路面')
      near(car.horizontal ? x : z, center(car, Number(key[i])), car.id + ' 站位 ' + key)
      near(car.horizontal ? z : x, .8 * (car.lane - (car.horizontal ? 2 : 3)), car.id + ' 车道')
    }
  }
  function drag(sim, i, p, cancel = false, hold = 1) {
    const car = cars[i], piece = item(sim, car.id)
    const {x, y, z} = piece.body.translation()
    assert(sim.grab(piece))
    const dest = center(car, p)
    sim.move(piece, car.horizontal ? [dest, y, z] : [x, y, dest])
    advance(sim, hold)
    sim.release(piece, cancel)
  }
  check('几何 · 核对九辆车的实际碰撞体，双车先停在线内，终局只让消防车越过右线', sim => {
    const {objects} = sim.snapshot()
    for (const car of cars) {
      const body = objects.find(o => o.id === car.id)
      assert.equal(body.colliders.length, 1)
      assert.equal(body.collider.shape, 'box')
      const [x, y, z] = body.collider.size
      near(car.horizontal ? x : z, .8 * car.size - .04, car.id + ' 长度')
      near(car.horizontal ? z : x, .752, car.id + ' 宽度')
      near(y, .54, car.id + ' 高度')
    }
    const {motion} = level.onWin[0]
    match(motion, {target: 'A', finish: {axis: 'x', direction: 1, line: 2.8}})
    const half = id => Math.max(...objects.find(o => o.id === id).collider.size) / 2
    assert(1.6 + half('A') < 2.8 && 1.2 + half('B') < 2)
    assert(motion.to[0] - half('A') > 2.8)
    near(motion.to[1], .27, '消防车出线高度')
    near(motion.to[2], -.8, '消防车出线车道')
  })
  check('实拖 · 9 辆车向两端长拖，核对最远可达站、被挡和原地撤销', sim => {
    boardAt(sim, start)
    const available = [...moves(start)]
    assert.equal(available.length, 13)
    for (const [i, car] of cars.entries()) {
      const piece = item(sim, car.id)
      match(piece.s.physics, {type: 'kinematic', translations: [car.horizontal, false, !car.horizontal]})
      const hi = car.length - car.size
      const [lo, max, pitch] = piece.drag.rail
      near(lo, center(car, 0), car.id)
      near(max, center(car, hi), car.id)
      near(pitch, .8, car.id)
      const reachable = [car.start, ...available.filter(([n]) => n === i).map(([, p]) => p)]
      for (const end of [0, hi]) {
        const to = end ? Math.max(...reachable) : Math.min(...reachable)
        drag(sim, i, end)
        boardAt(sim, change(start, i, to))
        assert.equal(sim.moves, Number(to !== car.start))
        assert.equal(sim.undoRail(), to !== car.start)
        boardAt(sim, start)
      }
    }
  })
  check('实拖 · 半格两侧、取消与跨车逆序撤销，被前车截停后按实际位置取整', sim => {
    drag(sim, 3, 2.51)
    boardAt(sim, start)
    drag(sim, 3, 2.49, true)
    boardAt(sim, start)
    assert.equal(sim.moves, 0)
    drag(sim, 3, 2.49)
    boardAt(sim, change(start, 3, 2))
    assert(sim.undoRail())
    drag(sim, 1, 3)
    const cleared = change(start, 1, 2)
    boardAt(sim, cleared)
    drag(sim, 0, 4)
    boardAt(sim, change(cleared, 0, 1))
    assert.equal(sim.moves, 2)
    assert(sim.undoRail())
    boardAt(sim, cleared)
    assert(sim.undoRail())
    boardAt(sim, start)
    assert.equal(sim.undoRail(), false)
  })
  test(level.id + ' · 独立搜索最短 9 步，18 条最短解逐步实拖，单车到站及抓持均不结算', () => {
    for (const path of shortest()) play(level, sim => {
      let key = start
      for (const [n, [i, p]] of path.entries()) {
        drag(sim, i, p, false, n === 8 ? 30 : 1)
        key = change(key, i, p)
        boardAt(sim, key)
        assert.equal(sim.moves, n + 1)
        if (n < 8) advance(sim, 18)
      }
      advance(sim, 15, true)
      assert.equal(sim.undoRail(), false)
      locked(sim)
    })
  })
  check('实拖 · 双车到站第 14 步撤销、重到站再抓旁车，松手后须重新满 15 步', sim => {
    const path = shortest()[0]
    for (const [i, p] of path) drag(sim, i, p)
    advance(sim, 14)
    assert.equal(sim.hold.elapsed, 14)
    assert(sim.undoRail())
    advance(sim, 30)
    assert.equal(sim.hold.elapsed, 0)
    drag(sim, ...path.at(-1))
    advance(sim, 14)
    assert.equal(sim.hold.elapsed, 14)
    const other = item(sim, 'D')
    assert(sim.grab(other))
    advance(sim, 20)
    assert.equal(sim.hold.elapsed, 0)
    sim.release(other)
    advance(sim, 15, true)
    locked(sim)
  })
  check('实拖 · 任何一辆出勤车在判稳期间倒退一格均须撤销资格，复位后可过', sim => {
    for (const [i, p] of shortest()[0]) drag(sim, i, p)
    for (const [i, target] of [[0, 4], [1, 3]]) {
      advance(sim, 14)
      assert.equal(sim.hold.elapsed, 14)
      drag(sim, i, target - 1)
      advance(sim, 30)
      assert.equal(sim.hold.elapsed, 0)
      drag(sim, i, target)
    }
    advance(sim, 15, true)
    locked(sim)
  })
  check('构造 · 两车到站 40 毫米含边界，超 1 毫米或其他车失效则清零', sim => {
    for (const [i, p] of shortest()[0]) drag(sim, i, p)
    const {objects} = sim.snapshot()
    for (const [id, axis, target] of [['A', 0, 1.6], ['B', 2, 1.2]]) {
      const position = objects.find(o => o.id === id).position
      for (const delta of [-.04, .04]) {
        position[axis] = target + delta
        assert.equal(sim.hold.step(objects), 0)
        assert.equal(sim.hold.elapsed, 1)
        position[axis] += Math.sign(delta) * .001
        assert.equal(sim.hold.step(objects), 0)
        assert.equal(sim.hold.elapsed, 0)
      }
      position[axis] = target
    }
    for (let i = 0; i < 14; i++) assert.equal(sim.hold.step(objects), 0)
    objects.find(o => o.id === 'I').alive = false
    assert.equal(sim.hold.step(objects), 0)
    assert.equal(sim.hold.elapsed, 0)
  })
}
