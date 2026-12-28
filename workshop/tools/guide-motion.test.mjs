import {beforeAll, expect, it} from 'vitest'
import R from '@dimforge/rapier3d-compat'
import {lanes} from '../engine/guides.fixture.ts'
import {simulate} from '../engine/world.ts'
import {validate} from '../contracts/validate.ts'

beforeAll(async () => { await R.init() })

function run(level, check) {
  validate('Level', level)
  const sim = simulate(level)
  const step = n => { for (let i = 0; i < n; i++) sim.step() }
  // Deliberately request travel on all three axes. Only one is permitted.
  function drag(index, station) {
    const item = sim.items.find(o => o.s.id === level.objects[index].id)
    expect(sim.grab(item)).toBe(true)
    sim.move(item, index === 0 ? [station, 3, -3] : [3, 3, station])
    sim.step()
    return item
  }
  function slide(index, station) {
    sim.release(drag(index, station))
  }
  function pose() {
    // The physics world also supplies a fixed support outside the two probes.
    const {objects} = sim.snapshot()
    return level.objects.map(probe => objects.find(o => o.id === probe.id).position)
  }
  try { check({sim, step, drag, slide, pose}) } finally { sim.dispose() }
}

// Independent geometry: fixed unit pitch and two 0.75 m wide boxes.
// Scan every intervening station, even when the requested endpoint is free.
function reachable(start, axis, target) {
  const end = [...start]
  const direction = Math.sign(target - start[axis])
  while (end[axis] !== target) {
    const next = end[axis] + direction
    if (Math.abs(next) < .75 && Math.abs(start[1 - axis]) < .75) break
    end[axis] = next
  }
  return end
}
const positions = ([x, z]) => [[x, .25, 0], [0, .25, z]]

it('crossed guides match independent swept intervals and require a detour past an occupied crossing', () => {
  const stations = [-2, -1, 0, 1, 2]
  const queue = [[-1, 0]]
  const distance = new Map([['-1,0', 0]])
  for (const start of queue) {
    const level = lanes()
    const initial = positions(start)
    level.objects.forEach((o, i) => { o.position = initial[i] })
    run(level, ({sim, slide, pose}) => {
      for (const axis of [0, 1]) for (const target of stations) {
        const end = reachable(start, axis, target)
        const moved = start[axis] !== end[axis]
        slide(axis, target)
        expect(pose()).toEqual(positions(end))
        expect(sim.moves).toBe(Number(moved))
        expect(sim.undoRail()).toBe(moved)
        expect(pose()).toEqual(initial)
        if (!distance.has(end.join(','))) {
          distance.set(end.join(','), distance.get(start.join(',')) + 1)
          queue.push(end)
        }
      }
    })
  }
  // Every pair of stations except the shared origin must be reachable.
  expect(distance.has('0,0')).toBe(false)
  expect(distance.size).toBe(stations.length ** 2 - 1)
  // Crossing and restoring the perpendicular probe costs two extra drags.
  expect(distance.get('2,0')).toBe(distance.get('-2,0') + 2)
})

it('partial clearance and held targets delay settlement until 30 released ticks', () => {
  run(lanes(), ({sim, slide, step, drag, pose}) => {
    expect(sim.count).toBe(2)
    step(210)
    expect(sim.hold.events).toBe(0)
    slide(0, -2)
    step(30)
    expect(sim.count).toBe(1)
    expect(sim.hold.elapsed).toBe(0)
    expect(sim.hold.events).toBe(0)
    const held = drag(1, 2)
    step(30)
    expect(pose()).toEqual(positions([-2, 2]))
    expect(sim.count).toBe(0)
    expect(held.dragging).toBe(true)
    expect(sim.hold.elapsed).toBe(0)
    expect(sim.hold.events).toBe(0)
    sim.release(held)
    step(29)
    expect(sim.hold.elapsed).toBe(29)
    expect(sim.hold.events).toBe(0)
    sim.step()
    expect(sim.hold.events).toBe(1)
    expect(sim.undoRail()).toBe(false)
  })
})

it('guide travel clamps to both limits and cancellation restores the prior station', () => {
  run(lanes(), ({sim, drag, slide, pose}) => {
    expect(sim.undoRail()).toBe(false)
    const blocked = drag(0, 100)
    expect(blocked.body.translation().x).toBeLessThanOrEqual(-.75)
    sim.release(blocked)
    expect(pose()).toEqual(positions([-1, 0]))
    const free = drag(1, 100)
    expect(pose()).toEqual(positions([-1, 2]))
    sim.release(free, true)
    expect(pose()).toEqual(positions([-1, 0]))
    expect(sim.moves).toBe(0)
    expect(sim.count).toBe(2)
    slide(0, -100)
    expect(pose()).toEqual(positions([-2, 0]))
    expect(sim.count).toBe(1)
    expect(sim.undoRail()).toBe(true)
    sim.step()
    expect(sim.moves).toBe(0)
    expect(sim.count).toBe(2)
    expect(pose()).toEqual(positions([-1, 0]))
  })
})

it('both guides reject off-grid stations and unlocked secondary axes', () => {
  for (const i of [0, 1]) {
    const level = lanes()
    const probe = level.objects[i]
    const axis = i === 0 ? 0 : 2
    const initial = probe.position[axis]
    probe.position[axis] += .1
    expect(() => validate('Level', level)).toThrow(/E_RANGE/)
    probe.position[axis] = initial
    probe.behaviors[0].rail[1] = 2.25
    expect(() => validate('Level', level)).toThrow(/E_RANGE/)
    probe.behaviors[0].rail[1] = 2
    probe.physics.translations = [true, false, true]
    expect(() => validate('Level', level)).toThrow(/E_CONFLICT/)
  }
})

it('undo at tick 29 refreshes the sensor immediately and restarts the full hold', () => {
  run(lanes(), ({sim, step, slide}) => {
    slide(1, -2)
    slide(0, 2)
    step(29)
    expect(sim.hold.elapsed).toBe(29)
    expect(sim.hold.events).toBe(0)
    expect(sim.undoRail()).toBe(true)
    expect(sim.hold.elapsed).toBe(0)
    expect(sim.count).toBe(1)
    expect(sim.snapshot().inZone).toBe(1)
    sim.step()
    slide(0, 2)
    sim.step()
    expect(sim.hold.elapsed).toBe(1)
    step(28)
    expect(sim.hold.events).toBe(0)
    sim.step()
    expect(sim.hold.events).toBe(1)
  })
})

it('station history skips zero travel and unwinds mixed axes in reverse order', () => {
  run(lanes(), ({sim, slide, pose}) => {
    const before = []
    slide(0, -1)
    slide(1, .4)
    expect(sim.moves).toBe(0)
    for (const [axis, station] of [[1, 1], [0, 2], [1, -2], [0, -1]]) {
      before.push(pose())
      slide(axis, station)
      expect(sim.moves).toBe(before.length)
    }
    while (before.length) {
      expect(sim.undoRail()).toBe(true)
      sim.step()
      expect(pose()).toEqual(before.pop())
      expect(sim.moves).toBe(before.length)
    }
    expect(sim.undoRail()).toBe(false)
  })
})
