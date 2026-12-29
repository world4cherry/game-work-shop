// 独立输入与判据。工坊用 60 Hz、原生坐标，吊装应用显示的米数为原生值 × 2.5。
// 车板中心 5.60，高 1.25，横向各留 10.5 cm，其中 9 cm 给偏移，余量留给箱角。
import assert from 'node:assert/strict'
import {test} from 'node:test'

const scale = 2.5, deck = 5.6, seat = 1.25 + 2.59 / 2, tolerance = .09
const ticks = 21 // 0.35 s
const angle = .16 * Math.PI / 180
const match = assert.partialDeepStrictEqual
const near = (a, b, eps = 1e-5) => assert(Math.abs(a - b) <= eps, '实测 ' + a + '，预期 ' + b + ' ± ' + eps)

// 由姿态四元数分别核对箱顶朝上和前轴朝向。角度按工坊 XYZ 顺序。
function straight({x, y, z, w}) {
  const upright = 1 - 2 * (x*x + z*z) >= Math.cos(angle)
  const forward = 1 - 2 * (x*x + y*y) > 0 && Math.abs(2 * (x*z + y*w)) <= Math.sin(angle)
  return upright && forward
}

// 箱体局部三个半轴在水平面的投影之和即最远角点，独立于界面瞄准标和引擎信号。
function fits(x, z, {x: a, y: b, z: c, w}) {
  const rx = 1.22 * Math.abs(1 - 2*(b*b+c*c)) + 2.59 * Math.abs(a*b-c*w) + 6.06 * Math.abs(a*c+b*w)
  const rz = 2.44 * Math.abs(a*c-b*w) + 2.59 * Math.abs(b*c+a*w) + 3.03 * Math.abs(1 - 2*(a*a+b*b))
  return Math.abs(x - deck) + rx <= 2.65 / 2 && Math.abs(z) + rz <= 6.55 / 2
}

export function harbor(check, level, Shift) {
  check('几何 · 货箱、辊台及负 Z 方向的出线尾端', ({sim}) => {
    const get = id => sim.frames[0].objects.find(o => o.id === id).collider
    const bed = get('bed')
    for (const [item, size] of [[get('cargo'), [2.44, 2.59, 6.06]], [bed, [2.65, 1.25, 6.55]]])
      size.forEach((n, i) => near(item.size[i] * scale, n))
    near(bed.position[0] * scale, deck)
    near(bed.position[2], 0)
    near(bed.position[1] + bed.size[1] / 2 + get('cargo').size[1] / 2, 1.018)
    const {motion} = level.onWin[0]
    match(motion, {target: 'cargo', finish: {axis: 'z', direction: -1, line: -1.75}})
    near(motion.to[0], 2.24)
    near(motion.to[1], 1.018)
    assert(motion.to[2] + 3.03 / scale < -1.75, '只越过中心，箱尾未越线')
  })

  // 手设观测帧，重算输入信号与整个判胜树。保持位置不变以排除重力和接触校正。
  function fixture(sim) {
    const objects = structuredClone(sim.frames[0].objects)
    const body = objects.find(o => o.id === 'cargo')
    return (changes = {}, win = false) => {
      Object.assign(body, {
        position: [2.24, 1.018, 0], rotation: [0, 0, 0], velocity: [0, 0, 0], angularVelocity: [0, 0, 0],
        dragging: false, enabled: true, alive: true, resetting: false
      }, changes)
      sim.signals.refresh(objects)
      assert.equal(sim.hold.step(objects), Number(win), JSON.stringify(changes))
    }
  }
  check('构造 · 左右边界各内外 1 mm、前后边界、悬空与未松手', ({sim, values}) => {
    const observe = fixture(sim)
    for (const sign of [-1, 1]) for (const [axis, limit, signal] of [[0, .036, 'across'], [2, .08, 'depth']]) {
      for (const delta of [-.001, .001]) {
        const position = [2.24, 1.018, 0]
        position[axis] += sign * (limit + delta)
        observe({position})
        match(values, {[signal]: delta < 0, seated: delta < 0})
        assert.equal(sim.hold.elapsed, Number(delta < 0))
      }
    }
    for (let i = 0; i <= ticks; i++) observe({position: [2.24, 1.04, 0]})
    match(values, {across: true, depth: true, onDeck: false, seated: false})
    for (let i = 0; i <= ticks; i++) observe({dragging: true})
    match(values, {across: true, onDeck: true, released: false, seated: false})
    assert.equal(sim.hold.elapsed, 0)
  })

  check('构造 · 倾斜、偏航、失效及两种速度须各自中断第 21 步', ({sim}) => {
    const observe = fixture(sim)
    const inside = {rotation: [.159, -.159, 0], velocity: [.025, 0, 0], angularVelocity: [0, .035, 0]}
    for (const failure of [
      {rotation: [.161, 0, 0]}, {rotation: [0, -.161, 0]}, {rotation: [0, 0, -.161]},
      {velocity: [0, -.0251, 0]}, {angularVelocity: [.0351, 0, 0]},
      {enabled: false}, {alive: false}, {resetting: true}
    ]) {
      for (let i = 1; i < ticks; i++) observe(inside)
      assert.equal(sim.hold.elapsed, ticks - 1)
      observe(failure)
      assert.equal(sim.hold.elapsed, 0, JSON.stringify(failure))
    }
    for (let i = 1; i <= ticks; i++) observe(inside, i === ticks)
  })

  function carry(sim, advance, cargo, target) {
    assert(sim.grab(cargo))
    sim.move(cargo, [cargo.body.translation().x, .518, -1])
    advance()
    assert(cargo.body.translation().y > 1.018)
    sim.move(cargo, [target, .518, 1])
  }
  // 高处放箱时接触可引起小幅横移。逐帧从真实物态复算，不能拿松手坐标预判结算。
  for (const offset of [-.037, -.035, .035, .037]) check('实吊 · 高处松手偏移 ' + offset + '，按落点判稳', ({sim, advance}) => {
    const cargo = sim.items.find(o => o.s.id === 'cargo')
    carry(sim, advance, cargo, 2.24 + offset)
    advance(15)
    sim.release(cargo)
    near(cargo.body.translation().x, 2.24 + offset)
    near(cargo.body.linvel().x, 0)
    let count = 0
    for (let i = 0; i < 90 && count < ticks; i++) {
      sim.step()
      const frame = sim.frames.at(-1)
      const item = frame.objects.find(o => o.id === 'cargo')
      const [x, y, z] = item.position
      const [a, b, c, w] = item.orientation
      const facing = straight({x: a, y: b, z: c, w})
      const seated = Math.abs(x - 2.24) <= .036 && y >= 1.009 && y <= 1.022 && Math.abs(z) <= .08
      const still = Math.hypot(...item.velocity) <= .025 && Math.hypot(...item.angularVelocity) <= .035
      const valid = item.alive && item.enabled && !item.resetting && !item.dragging
      count = valid && seated && facing && Math.abs(item.rotation[1]) <= .16 && still ? count + 1 : 0
      assert.equal(frame.elapsed, count, '判稳步数异常，步号 ' + frame.tick)
      assert.equal(frame.events, Number(count === ticks))
    }
    near(cargo.body.translation().y * scale, seat, .023)
  })
  for (const side of [-1, 1]) check('实吊 · ' + (side < 0 ? '左' : '右') + '偏，整箱在板内仍须重新对准', ({sim, advance, values}) => {
    const cargo = sim.items.find(o => o.s.id === 'cargo')
    // 几何净空为 .042，定位线更严。两次均停足再放，隔离松手惯性。
    for (const offset of [.037, .035]) {
      const target = 2.24 + side * offset
      carry(sim, advance, cargo, target)
      advance(15)
      // 与吊车相同，箱底距承托面 4.5 cm 再放，减小碰撞引起的横移。
      sim.move(cargo, [target, .518, 0], undefined, (seat + .045) / scale)
      advance()
      near(cargo.body.translation().y * scale, seat + .045)
      sim.release(cargo)
      if (offset > .036) advance(90)
      else {
        for (let i = 0; i < 90 && !sim.hold.events; i++) sim.step()
        assert.equal(sim.hold.events, 1)
      }
      const {x, y, z} = cargo.body.translation()
      near(x, target, .001)
      near(y * scale, seat, .023)
      assert(fits(x * scale, z * scale, cargo.body.rotation()))
      match(values, {onDeck: true, across: offset < .036})
    }
  })

  for (const coast of [true, false]) check('实吊 · 斜拖锁深度，' + (coast ? '移到正中立即松手会滑过' : '停稳松手后第 20 步重抓'), ctx => {
    const {sim, advance, values} = ctx
    const cargo = sim.items.find(o => o.s.id === 'cargo')
    assert(cargo.body.isDynamic())
    for (const o of sim.items) if (o !== cargo) assert.equal(sim.grab(o), false)
    carry(sim, advance, cargo, 2.24)
    advance(coast ? 1 : 30)
    const start = cargo.body.translation()
    near(start.x, 2.24)
    near(start.z, 0)
    match(values, {across: true, held: true, seated: false})
    sim.release(cargo)
    assert(cargo.body.isDynamic())
    near(cargo.body.linvel().x, coast ? .22 : 0)
    advance(5)
    assert(cargo.body.translation().y < start.y)
    match(values, {released: true, onDeck: false})
    if (coast) {
      advance(120)
      assert(cargo.body.translation().x > 2.276)
      match(values, {across: false, onDeck: true})
      return
    }
    for (let i = 0; i < 120 && sim.hold.elapsed < ticks - 1; i++) advance()
    assert.equal(sim.hold.elapsed, ticks - 1)
    assert(sim.grab(cargo))
    sim.release(cargo) // 两次步进之间的重抓也要清零
    assert.equal(sim.hold.elapsed, 0)
    const frame = advance(ticks, 1)
    const {x, y, z} = cargo.body.translation()
    near(y * scale, seat, .023)
    assert(fits(x * scale, z * scale, cargo.body.rotation()))
    assert(frame.contacts.some(c => c.from === 'bed' && c.to === 'cargo' && c.normal[1] > .99))
    assert.equal(sim.grab(cargo), false)
    sim.step()
    assert.equal(sim.tick, frame.tick)
    assert.equal(sim.hold.events, 1)
  })
  application(level, Shift)
}

// 下面只通过 Shift 公开操作试玩。瞄准标用于决定何时松手，验收读取箱体实际姿态。
function application(level, Shift) {
  const codes = ['27', '58', '04']
  function play(name, run) {
    test('d3-harbor · 应用 · ' + name, t => {
      function start(source = level) {
        const q = new Shift(source)
        t.after(() => q.dispose())
        return q
      }
      run(start(), start, t)
    })
  }
  function wait(q, predicate, max = 600) {
    for (let i = 0; i < max && !predicate(); i++) q.step()
    assert(predicate(), q.order.code + ' 号等待超时，阶段 ' + q.phase + '，X=' + q.x)
  }
  function step(q, n) {
    for (let i = 0; i < n; i++) q.step()
  }
  function lift(q, i) {
    assert(q.pick(i))
    q.aim(deck)
    wait(q, () => q.phase === 'carry' && Math.abs(q.rail - deck) < .001 && q.speed === 0)
    assert(q.hovering)
    assert(q.y > seat)
  }
  function land(q, win) {
    const i = q.index
    q.drop()
    wait(q, () => q.phase === 'settle', 60)
    assert(!q.hovering)
    let aligned = 0, elapsed = 0
    while (q.phase === 'settle' && elapsed < 120) {
      assert.equal(q.receipts.length, i)
      near(q.truckZ(i), 0)
      q.step()
      elapsed++
      const centered = Math.abs(q.x - deck) <= tolerance && q.y >= 1.009 * scale && q.y <= 1.022 * scale
      aligned = centered && straight(q.rotation) && fits(q.x, 0, q.rotation) && !q.hovering ? aligned + 1 : 0
    }
    assert.equal(q.phase, win ? 'depart' : 'idle', q.order.code + ' 号实落偏差 ' + (q.x - deck))
    assert.equal(q.receipts.length, i + Number(win))
    if (win) {
      assert(aligned >= ticks, '入座不足 0.35 秒')
      const receipt = q.receipts[i]
      match(receipt, {code: codes[i], tries: q.tries})
      near(receipt.offset, q.x - deck)
    }
    return elapsed
  }
  function leave(q, i) {
    near(q.truckZ(i), 0)
    assert.equal(q.pick(i), false)
    let z = 0, minDistance = Infinity
    for (let n = 0; n < 240 && q.phase === 'depart'; n++) {
      q.step()
      assert(q.truckZ(i) <= z)
      z = q.truckZ(i)
      for (let j = 0; j < 2; j++) {
        // 前车车尾 +3.33 m，后车车鼻 -6.30 m，两车间另留至少 7 cm。
        const front = q.truckZ(j), rear = q.truckZ(j + 1)
        minDistance = Math.min(minDistance, rear - front)
        assert(rear - front >= 9.70,
          '交班第 ' + (n + 1) + ' 步，前车尾 Z=' + (front + 3.33) + '，后车鼻 Z=' + (rear - 6.30))
      }
      assert.equal(q.receipts.length, i + 1)
    }
    assert(z + 3.03 < -1.75 * scale, '箱尾未过线就换单')
    assert.equal(q.phase, i === 2 ? 'done' : 'idle')
    return minDistance
  }

  play('空等、错箱、取消预放和远离车板放钩均不能接单', q => {
    step(q, 300)
    for (const other of [1, 2]) {
      assert.equal(q.pick(other), false)
      assert(q.message.includes('27'))
    }
    q.aim(deck)
    q.drop()
    step(q, 60)
    match(q, {phase: 'idle', index: 0})
    assert.equal(q.tries, 0)
    assert(q.pick(0))
    q.aim(deck)
    q.drop()
    assert(q.queued)
    q.cancelDrop()
    step(q, 300)
    assert.equal(q.phase, 'carry')
    assert.equal(q.tries, 0)
    q.aim(1)
    q.drop()
    wait(q, () => q.tries === 1 && q.phase === 'carry')
    assert(q.hovering)
    assert.equal(q.receipts.length, 0)
  })

  play('吊车同停中线，余摆中放钩与等稳有不同实落点，失手就地重吊', (q, start, t) => {
    lift(q, 0)
    wait(q, () => Math.abs(q.releaseOffset) >= .25 && Math.abs(q.releaseOffset) <= .45)
    land(q, false)
    const miss = q.x
    assert(Math.abs(miss - deck) > tolerance)
    near(q.y, seat, .023)
    assert.equal(q.tries, 1)
    const calm = start()
    lift(calm, 0)
    step(calm, 240)
    land(calm, true)
    t.diagnostic('27 号同目标两次实落 X（米） ' + [miss, calm.x].join(' / '))
    assert(Math.abs(calm.x - miss) > tolerance)
    near(q.x, miss)
    assert(q.pick(0))
    wait(q, () => q.phase === 'carry')
    near(q.x, miss, .01)
    q.aim(deck)
    wait(q, () => Math.abs(q.rail - deck) < .001 && Math.abs(q.releaseOffset) < .02)
    land(q, true)
    assert.equal(q.receipts[0].tries, 2)
  })

  play('下拉缓降 · 实箱下降、横移限速，全伸越过两只邻箱并发车', (q, start, t) => {
    const high = start()
    for (const run of [q, high]) {
      assert(run.pick(0))
      wait(run, () => run.phase === 'carry')
    }
    const raised = high.y
    near(q.y, raised)
    q.winch(1)
    q.step()
    assert(q.y < raised && q.y > raised - 1.45, '应逐步放绳')
    step(q, 59)
    step(high, 60)
    near(high.y, raised)
    near(high.y - q.y, 1.45)
    // 直接量轨道每步位移、箱底与邻箱顶间隙，不用吊绳贴图或速度表作证。
    function traverse(run) {
      run.aim(-6)
      let peak = 0, clearance = Infinity
      const unseen = new Set([-2.5, -6])
      for (let i = 0; i < 300 && unseen.size; i++) {
        const before = run.rail
        run.step()
        peak = Math.max(peak, Math.abs(run.rail - before) * 60)
        assert(run.hovering && straight(run.rotation))
        for (const x of unseen) if (Math.abs(run.x - x) < .1) unseen.delete(x)
        clearance = Math.min(clearance, run.y - 2.59 / 2 - 2.59)
      }
      assert.equal(unseen.size, 0, '箱体没有真正横越两只邻箱')
      assert(clearance >= .36 - 1e-5, '最小净空 ' + clearance + ' 米')
      return {peak, clearance}
    }
    const slow = traverse(q), normal = traverse(high)
    assert(slow.peak > 0 && slow.peak <= 2.65 + 1e-5 && slow.peak < normal.peak)
    t.diagnostic('收绳和全伸峰值速度（米/秒） ' + normal.peak + ' / ' + slow.peak + '，净空 ' + slow.clearance)
    q.aim(deck)
    wait(q, () => q.releaseWindow)
    step(q, 12)
    near(raised - q.y, 1.45)
    land(q, true)
    leave(q, 0)
  })

  play('侧风 · 从到车连续计时，等候、抓起、失手重吊均不重置', (q, start) => {
    const idle = start()
    step(idle, 60) // 两班次的全局时钟错开一秒，下一辆车各从抵达时刻起算。
    for (const run of [q, idle]) {
      lift(run, 0)
      step(run, 240)
      land(run, true)
      leave(run, 0)
    }
    const arrival = q.time, reference = idle.time, initial = idle.wind
    function compareWind() {
      const elapsed = Math.round((q.time - arrival) * 60)
      step(idle, elapsed - Math.round((idle.time - reference) * 60))
      near(idle.time - reference, q.time - arrival)
      near(q.wind, idle.wind)
    }
    compareWind()
    step(q, 45)
    compareWind()
    assert(Math.abs(q.wind - initial) > .1, '车已到位，未抓取时侧风也应变化')
    assert(q.pick(1))
    compareWind()
    q.aim(deck + .36)
    wait(q, () => q.phase === 'carry' && q.speed === 0 && Math.abs(q.rail - deck - .36) < .001 &&
      q.releaseOffset > .25 && q.releaseOffset < .48)
    compareWind()
    land(q, false)
    assert(q.x > deck + tolerance)
    compareWind()
    assert(q.pick(1))
    compareWind()
    q.aim(deck)
    wait(q, () => q.releaseWindow)
    step(q, 12)
    compareWind()
    land(q, true)
    match(q.receipts[1], {code: '58', tries: 2})
    leave(q, 1)
  })

  play('构造 · 只把原生 hold 延长 8 步，每单发车都必须推迟 8 步', (q, start) => {
    const copy = structuredClone(level)
    copy.winCondition.seconds = (ticks + 8) / 60
    const delayed = start(copy)
    for (let i = 0; i < codes.length; i++) {
      const times = [q, delayed].map(instance => {
        lift(instance, i)
        if (i === 0) step(instance, 240)
        else wait(instance, () => Math.abs(instance.releaseOffset) < .02)
        return land(instance, true)
      })
      assert.equal(times[1] - times[0], 8, codes[i] + ' 号发车时机')
      leave(q, i)
      leave(delayed, i)
    }
  })

  for (const cue of [false, true]) play((cue ? '初次亮绿后 0.2 秒松手' : '逐单按瞄准标松手') +
    '，27、58、04 各装稳一次，尾端出线再结束', (q, start, t) => {
    let minDistance = Infinity
    assert.deepEqual(codes.map((_, i) => q.truckZ(i)), [0, 20, 40])
    for (let i = 0; i < codes.length; i++) {
      assert.equal(q.order.code, codes[i])
      assert.equal(q.index, i)
      near(q.x, [1, -2.5, -6][i])
      assert.equal(q.pick((i+1)%3), false)
      assert.equal(q.tries, 0)
      if (cue) {
        assert(q.pick(i))
        q.aim(deck)
        wait(q, () => q.releaseWindow)
        step(q, 12) // 看到首次提示后才开始计反应时间，不再重新挑时机。
      } else {
        lift(q, i)
        wait(q, () => Math.abs(q.releaseOffset) < .02)
      }
      land(q, true)
      minDistance = Math.min(minDistance, leave(q, i))
    }
    q.drop()
    step(q, 240)
    assert.equal(q.phase, 'done')
    assert.equal(q.pick(2), false)
    assert.deepEqual(q.receipts.map(r => r.code), codes)
    t.diagnostic('三次实落偏差（米） ' + q.receipts.map(r => r.offset).join(' / ') + '，最小车距 ' + minDistance)
  })

  for (const fast of [true, false]) play('投机 · 每单只瞄中线' + (fast ? '立刻放' : '固定等 4 秒再放') + '不能包过', (q, start, t) => {
    for (let i = 0; i < codes.length; i++) {
      if (fast) {
        assert(q.pick(i))
        q.aim(deck)
      } else {
        lift(q, i)
        step(q, 240)
      }
      q.drop()
      step(q, 540)
      t.diagnostic(codes[i] + ' 号单后 ' + q.phase + '，累计发车 ' + q.receipts.length)
      if (q.receipts.length === i) break
    }
    assert(q.receipts.length < codes.length, '无视余摆与风力也能逐单通关')
  })
}
