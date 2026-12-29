// 固定步逻辑验证。实操调用工坊控件与拖动接口，手设物态的边界用例另标“构造”。
// 不读解法或验收预期。D3 另测吊装应用的公开接口，仿真与浏览器回放分开。
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import {test} from 'node:test'
import {compileFunction} from 'node:vm'
import {harbor} from './port-physics.mjs'

const suites = {d2: toaster, d3: port, d1: radio}
const args = process.argv.slice(2)
assert(args.length === 0 || args.length === 1 && Object.hasOwn(suites, args[0]),
  'node reference-library/d-series/checks/rules.mjs [d2|d3|d1]')

const workshop = resolve(import.meta.dirname, '../../../workshop')
const local = createRequire(resolve(workshop, 'package.json'))
const {require: useTS} = local('tsx/cjs/api')
const {validate} = useTS(resolve(workshop, 'contracts/validate.ts'), import.meta.url)

// 同 qa/dual/ct-clock.mjs，在内存中为 world.ts 提供 import.meta.env。
// 观测帧用于核对每步的机械事件、周期和结算，不启动浏览器。
function bundle(entry) {
  const {outputFiles} = local('esbuild').buildSync({
    absWorkingDir: workshop, entryPoints: [entry], platform: 'node',
    bundle: true, external: ['@dimforge/rapier3d-compat'], write: false,
    define: {'import.meta.env.MODE': '"observe"', 'import.meta.env.CT_INTERNAL': 'false'}
  })
  const mod = {exports: {}}
  compileFunction(outputFiles[0].text, ['module', 'exports', 'require'])(mod, mod.exports, local)
  return mod.exports
}
const {simulate, dt} = bundle('engine/world.ts')
await local('@dimforge/rapier3d-compat').init()
assert.equal(dt, 1 / 60)
const match = assert.partialDeepStrictEqual
for (const key of args.length ? args : Object.keys(suites)) suites[key]()

function readLevel(id, seed) {
  const path = resolve(import.meta.dirname, '../..', id, 'example/level.json')
  const level = JSON.parse(readFileSync(path, 'utf8'))
  match(level, {id, revision: 1, seed})
  validate('Level', level)
  return level
}

function port() {
  const level = readLevel('d3-harbor', 4413)
  const {Shift} = bundle(resolve(import.meta.dirname, '../port/shift.ts'))
  harbor(fixedSteps(level), level, Shift)
}

function scenarios(id, seed) {
  return fixedSteps(readLevel(id, seed))
}

function fixedSteps(level) {
  return (name, run) => test(level.id + ' · ' + name, t => {
    const sim = simulate(level)
    t.after(() => sim.dispose())
    const c = sim.controls
    function advance(steps = 1, settlements = 0) {
      const start = sim.tick
      for (let i = 1; i <= steps; i++) {
        sim.step()
        assert.equal(sim.hold.events, i === steps ? settlements : 0, '结算异常，步号 ' + sim.tick)
      }
      assert.equal(sim.tick, start + steps)
      return sim.frames.at(-1)
    }
    function controls(body) {
      return {
        down: (part, accepted = true) => assert.equal(c.down(body, part), accepted, body + '.' + part),
        drag: (part, delta) => c.drag(body, part, delta),
        up: (part, inside = true) => c.up(body, part, inside),
        state: key => c.byId(body, key)
      }
    }
    run({level, sim, controls, advance, values: sim.signals.values})
  })
}

function toaster() {
  const check = scenarios('d2-toaster', 4402)
  // 数字中心及上端来自 contracts/parts/profiles.json。旋钮从 3 档起步。
  const angles = [null, -19.3291, -54.009, -91.7846, -127.9124, -165.2883]
  const top = -0.0004939734935760498
  function setup({sim, controls, advance, values}) {
    const {down, drag, up, state} = controls('toaster')
    const lever = state('lever')
    match(values, {grade: 3, cycles: 0, arrivals: 0, served: false})
    match(lever, {q: top, latched: false, returning: false})
    function select(grade) {
      down('dial')
      drag('dial', (angles[grade] - state('dial').q) / (angles[1] - angles[5]))
      up('dial')
      advance()
      assert.equal(state('dial').committed, angles[grade])
      assert.equal(values.grade, grade)
    }
    function press(depth) {
      down('lever')
      drag('lever', -depth)
    }
    function lock(depth = .7) {
      press(depth)
      const cycle = sim.controls.sequence('toaster', 'lever')
      assert(Number.isSafeInteger(cycle) && cycle > 0)
      up('lever')
      match(lever, {latched: true, returning: false, cycle})
      assert(Math.abs(lever.ratio - .3) < 1e-10)
      down('dial', false)
    }
    // 松手后的第一步计为 1。第 180 步满三秒，脱扣后另走 21 步。
    function finish(at, input, causes, win, round = 1) {
      const cycle = lever.cycle
      advance(at - 1)
      match(values, {cycles: round, arrivals: round - 1, latched: true, qualified: false})
      if (input.includes('cancel')) {
        down('cancel')
        up('cancel')
      }
      if (input.includes('manual')) {
        press(.24) // 从 70% 再压到 94%，不松手
        assert.equal(lever.active, false)
      }
      const events = (frame, kind) => frame.controlEvents.filter(e => e.kind === kind)
        .map(({object, control, cycle, cause, causes}) => ({object, control, cycle, cause, causes}))
      const expected = [{object: 'toaster', control: 'lever', cycle, cause: causes[0], causes}]
      assert.deepEqual(events(advance(), 'unlatched'), expected)
      for (let i = 1; i <= 21; i++) {
        match(values, {latched: false, returning: true, qualified: win, served: false, arrivals: round - 1})
        down('dial', false)
        down('lever', false)
        const before = lever.q
        const frame = advance(1, i === 21 ? Number(win) : 0)
        assert(lever.q > before && (i === 21 ? lever.q === top : lever.q < top))
        assert.deepEqual(events(frame, 'returned'), i === 21 ? expected : [])
      }
      match(values, {cycles: round, arrivals: round, returning: false, served: win})
      if (win) {
        const end = sim.tick
        for (let i = 0; i < 201; i++) sim.step()
        assert.equal(sim.tick, end)
        assert.equal(sim.hold.events, 1)
        assert.equal(values.arrivals, round)
      }
    }
    return {select, press, lock, finish, lever, up, down}
  }

  check('首压未松、退回线内或中断均不启动', ctx => {
    const {select, press, lever, up} = setup(ctx)
    select(4)
    press(1)
    ctx.advance(201)
    match(lever, {active: true, latched: false, committed: top})
    ctx.sim.controls.drag('toaster', 'lever', .301)
    up('lever')
    ctx.advance()
    assert.equal(lever.q, top)
    press(.699)
    up('lever')
    ctx.advance()
    assert.equal(lever.q, top)
    press(1)
    ctx.sim.controls.cancel()
    ctx.advance(201)
    match(lever, {active: false, latched: false, q: top})
    match(ctx.values, {cycles: 0, arrivals: 0})
  })
  check('首压到底只锁定，上拉和二次压至 93.9% 均保持，触到 94% 立即脱扣', ctx => {
    const {select, lock, press, up, lever, finish} = setup(ctx)
    select(4)
    lock(1)
    for (const delta of [-1, .239]) {
      press(delta)
      up('lever')
      match(lever, {latched: true, returning: false})
    }
    finish(2, ['manual'], ['manual'], false)
    ctx.advance(201)
  })
  for (const grade of [1, 2, 3, 5]) check(grade + ' 档回顶，改档后仍须重新烤满', ctx => {
    const {select, lock, finish} = setup(ctx)
    if (grade !== 3) select(grade)
    lock()
    finish(180, [], ['complete'], false)
    select(4)
    ctx.advance(201)
    lock()
    finish(180, [], ['complete'], true, 2)
  })
  for (const [step, input, causes, win] of [
    [179, ['cancel'], ['cancel'], false],
    [179, ['manual'], ['manual'], false],
    [179, ['cancel', 'manual'], ['cancel', 'manual'], false],
    [180, [], ['complete'], true],
    [180, ['cancel'], ['complete', 'cancel'], true],
    [180, ['manual'], ['complete', 'manual'], true],
    [180, ['cancel', 'manual'], ['complete', 'cancel', 'manual'], true]
  ]) check('4 档第 ' + step + ' 步 · ' + (input.join(' + ') || '自然完成'), ctx => {
    const {select, lock, finish} = setup(ctx)
    select(4)
    lock()
    finish(step, input, causes, win)
    if (!win) {
      // 回顶后不空等，在下一物理步开始同局第二轮。
      lock()
      finish(180, [], ['complete'], true, 2)
    }
  })
  check('取消键滑出无效', ctx => {
    const {select, lock, down, up, finish} = setup(ctx)
    select(4)
    lock()
    down('cancel')
    up('cancel', false)
    finish(180, [], ['complete'], true)
  })
}

function radio() {
  const check = scenarios('d1-radio', 4401)
  const {readOutputs, signalLevels} = useTS(resolve(workshop, 'player/signal-outputs.ts'), import.meta.url)
  function close(actual, expected) {
    for (const [key, value] of Object.entries(expected))
      assert(Math.abs(actual[key] - value) < 1e-8, key + ' 实测 ' + actual[key] + '，预期 ' + value)
  }
  function setup({level, sim, controls, values, advance}) {
    const {down, drag, up, state} = controls('radio')
    function sound(gain, noise) {
      close(values, {gain, noise})
      const output = signalLevels(readOutputs(level.outputs, values))
      close(output, {gain, noise})
      assert(output.gain >= 0 && output.gain <= .35 && output.noise >= 0 && output.noise <= 1)
    }
    match(values, {mode: 1, radioOn: true, matched: false, ready: false})
    close(values, {frequency: 82, volume: 60, q: -90, angle: 90, strength: 0})
    sound(.35, 1)
    function turn(part, ratio) {
      down(part)
      drag(part, ratio - state(part).ratio)
      up(part)
    }
    // 仅将输入换算成控件行程。强度、串扰和音频限幅用下方手算刻度核对。
    function tune(frequency = 84.5, volume = 25, angle = 45) {
      turn('tuning', (90 - frequency) / 14)
      turn('volume', (100 - volume) / 100)
      turn('antenna', (90 - angle) / 90)
      close(values, {frequency, volume, q: -angle, angle})
    }
    function settle() {
      advance(59)
      match(values, {matched: true, ready: false})
      const {tick} = advance(1, 1)
      assert.equal(values.ready, true)
      sim.step()
      assert.equal(sim.tick, tick)
      assert.equal(sim.hold.events, 1)
    }
    return {down, drag, up, state, turn, tune, sound, settle}
  }

  check('台频两侧、抬角、音量和播放器音频通道', ctx => {
    const {tune, sound, state} = setup(ctx)
    for (const [frequency, volume, angle, strength, noise, gain] of [
      [76, 0, 0, 0, 0, 0], [90, 100, 90, 0, 1, .35],
      [84.5, 15, 0, .4, 0, .15], [84.5, 25, 30, .6, 0, .25],
      [84.5, 35, 45, .7, .25, .35], [84.5, 60, 60, .8, .5, .35], [84.5, 100, 90, 1, 1, .35],
      [84.25, 25, 45, .6125, .25, .25], [84.75, 25, 45, .6125, .25, .25],
      [83.5, 25, 45, .35, .25, .25], [85.5, 25, 45, .35, .25, .25],
      [82.5, 25, 45, 0, .25, .25], [86.5, 25, 45, 0, .25, .25]
    ]) {
      tune(frequency, volume, angle)
      ctx.advance()
      close(ctx.values, {strength})
      sound(gain, noise)
      if (frequency === 76 || frequency === 90) {
        close(state('tuning'), {q: frequency === 76 ? 135 : -135})
        close(state('volume'), {q: volume === 0 ? 200.3241 : -100.301})
      }
    }
  })
  check('LINE IN 和 TAPE 不交单，切回 RADIO 恢复试听', ctx => {
    const {turn, tune, sound, state, settle} = setup(ctx)
    tune()
    for (const [mode, ratio, q] of [[0, 0, -24.5827], [2, 1, 25.9492]]) {
      turn('source', ratio)
      ctx.advance(65)
      assert.equal(state('source').committed, q)
      match(ctx.values, {mode, radioOn: false, matched: false})
      close(ctx.values, {strength: .7})
      sound(0, .25)
    }
    turn('source', .5)
    assert.equal(state('source').committed, 0)
    sound(.25, .25)
    settle()
  })
  for (const side of [0, 1]) for (const [freq, volume, angle, strength] of [
    [84.25, 15, 60, .7], [84.75, 35, 60, .7], [84.5, 25, 30, .6]
  ]) check('从行程' + (side ? '末端' : '起点') + '调至 ' + freq + ' MHz、' + volume + '%、' + angle + '°', ctx => {
    const {turn, tune, settle} = setup(ctx)
    for (const part of ['tuning', 'volume', 'antenna']) turn(part, side)
    ctx.advance()
    tune(freq, volume, angle)
    close(ctx.values, {strength})
    match(ctx.values, {inBand: true, quiet: true, strong: true, clear: true})
    settle()
  })
  check('差一个条件均不结算，包括带内弱信号', ctx => {
    const {tune} = setup(ctx)
    for (const [freq, volume, angle, missing] of [
      [84.249, 25, 45, 'inBand'], [84.751, 25, 45, 'inBand'],
      [84.5, 14.99, 45, 'quiet'], [84.5, 35.01, 45, 'quiet'],
      [84.5, 25, 29.99, 'strong'], [84.5, 25, 60.01, 'clear'], [84.25, 25, 30, 'strong']
    ]) {
      tune(freq, volume, angle)
      ctx.advance(65)
      const failed = ['radioOn', 'inBand', 'quiet', 'strong', 'clear'].filter(key => !ctx.values[key])
      assert.deepEqual(failed, [missing])
      match(ctx.values, {matched: false, ready: false})
    }
    close(ctx.values, {strength: .525})
  })
  for (const part of ['source', 'tuning', 'volume', 'antenna']) check('第 59 步再抓 ' + part + ' 需重新计满', ctx => {
    const {down, up, tune, settle} = setup(ctx)
    tune()
    ctx.advance(59)
    down(part)
    ctx.advance(60)
    match(ctx.values, {matched: true, ready: false})
    assert.equal(ctx.sim.signals.windows.ready.ticks, 0)
    up(part)
    settle()
  })
  check('调频扫过目标并中断后须重新调台', ctx => {
    const {down, drag, turn, tune, settle} = setup(ctx)
    tune(82)
    down('tuning')
    drag('tuning', -2.5 / 14)
    ctx.advance(65)
    match(ctx.values, {matched: true, ready: false})
    ctx.sim.controls.cancel()
    ctx.advance(65)
    close(ctx.values, {frequency: 82})
    assert.equal(ctx.values.matched, false)
    turn('tuning', 5.5 / 14)
    settle()
  })
}
