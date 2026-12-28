import R from '@dimforge/rapier3d-compat'
import {beforeAll, expect, it} from 'vitest'
import {sensorProbe} from '../engine/guides.fixture.ts'
import {simulate} from '../engine/world.ts'
import {validate} from '../contracts/validate.ts'

beforeAll(async () => { await R.init() })

function withClearSensor(check) {
  const level = sensorProbe()
  validate('Level', level)
  const sim = simulate(level)
  const [probe] = sim.targets
  const advance = n => { for (let i = 0; i < n; i++) sim.step() }
  function slide(z) {
    expect(sim.grab(probe)).toBe(true)
    sim.move(probe, [0, .25, z])
    sim.step()
    sim.release(probe)
  }
  try {
    expect(sim.count).toBe(1)
    slide(2)
    // Measure physical faces independently from the occupancy counter.
    const {objects, sensors: [sensor]} = sim.snapshot()
    const part = objects.find(o => o.id === probe.s.id).colliders[0]
    const gap = part.position[2] - part.size[2] / 2 - (sensor.center[2] + sensor.size[2] / 2)
    expect(gap).toBeCloseTo(.625, 6)
    expect(sim.moves).toBe(1)
    expect(sim.count).toBe(0)
    expect(sim.hold.elapsed).toBe(0)
    check({sim, probe, slide, advance})
  } finally { sim.dispose() }
}

it('sensor re-entry at 18 ticks requires a fresh 30 ticks after release', () => {
  withClearSensor(({sim, probe, slide, advance}) => {
    for (let i = 1; i <= 18; i++) {
      sim.step()
      expect(sim.count).toBe(0)
      expect(sim.hold.elapsed).toBe(i)
      expect(sim.hold.events).toBe(0)
    }
    slide(0)
    expect(sim.count).toBe(1)
    expect(sim.hold.elapsed).toBe(0)
    advance(30)
    expect(sim.hold.events).toBe(0)
    slide(2)
    advance(29)
    expect(sim.hold.elapsed).toBe(29)
    expect(sim.hold.events).toBe(0)
    sim.step()
    expect(sim.hold.events).toBe(1)
    expect(sim.grab(probe)).toBe(false)
    expect(sim.undoRail()).toBe(false)
  })
})

it.each(['removal', 'disable', 'escape', 'exact contact', '0.0001 m overlap'])(
  'sensor interrupts a 29 tick hold on %s', fault => {
    withClearSensor(({sim, probe, advance}) => {
      advance(29)
      expect(sim.hold.elapsed).toBe(29)
      expect(sim.hold.events).toBe(0)
      const body = probe.body
      if (fault === 'removal') sim.world.removeRigidBody(body)
      else if (fault === 'disable') body.setEnabled(false)
      else {
        // Fault injection only. The sensor ends at z = 1 and the half width is .375 m.
        const z = fault === 'escape' ? 7 : fault === 'exact contact' ? 1.375 : 1.375 - .0001
        const at = {...body.translation(), z}
        body.setTranslation(at, true)
        body.setNextKinematicTranslation(at)
      }
      sim.step()
      const sample = sim.snapshot().objects.find(o => o.id === probe.s.id)
      if (fault === 'removal' || fault === 'disable') {
        expect(sample.present).toBe(fault !== 'removal')
        expect(sample.enabled).toBe(false)
        expect(sim.count).toBe(0)
      } else if (fault === 'escape') {
        expect(sample.resetting).toBe(true)
        expect(sample.escapePosition[2]).toBe(7)
        expect(sample.position).toEqual(probe.s.position)
      } else {
        expect(sample.position[2]).toBeCloseTo(fault === 'exact contact' ? 1.375 : 1.3749, 6)
        expect(sample.zones).toEqual(['sensor'])
        expect(sim.count).toBe(1)
      }
      expect(sim.hold.elapsed).toBe(0)
      expect(sim.hold.events).toBe(0)
      advance(30)
      expect(sim.hold.events).toBe(0)
    })
  }
)
