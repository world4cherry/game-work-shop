import {beforeAll,expect,it} from 'vitest'
import R from '@dimforge/rapier3d-compat'
import {Vector3} from 'three'
import {simulate,type Level,type Sim} from '../engine/world'
import {movingTargets} from '../engine/motion.fixture'
import {validate} from '../contracts/validate'
import {createCamera} from '../player/camera-projection'

beforeAll(async()=>{await R.init()})

type Target=Sim['items'][number]
const position=(o:Target)=>new Vector3().copy(o.body.translation())
function run<T>(level:Level,check:(sim:Sim,targets:Target[])=>T){
  validate('Level',level)
  const sim=simulate(level)
  try{
    const targets=sim.items.filter(o=>o.s.tags?.includes('target'))
    expect(targets).toHaveLength(level.objects.length)
    return check(sim,targets)
  }finally{sim.dispose()}
}

// Compare measured displacements against the authored speeds at 60 Hz.
function speeds(sim:Sim,...targets:Target[]){
  const before=targets.map(position)
  sim.step()
  return targets.map((o,i)=>before[i].distanceTo(position(o))*60)
}

it.each([42,43,44])('Q01-motion separates projected targets for the first 180 steps at seed %i',seed=>{
  const level={...movingTargets(),seed}
  const {camera,fit}=createCamera(level)
  const width=390,height=844,scale=fit(width,height,true)
  camera.updateMatrixWorld()
  run(level,(sim,targets)=>{
    expect(targets).toHaveLength(2)
    const diameter=Math.max(...targets.map(o=>Math.hypot(...o.size)))
    let opening=Infinity,crossing=Infinity
    for(let tick=0;tick<=900;tick++){
      const [a,b]=targets.map(o=>position(o).project(camera))
      const gap=Math.hypot((a.x-b.x)*width/2,(a.y-b.y)*height/2)/scale
      if(tick<=180)opening=Math.min(opening,gap)
      else crossing=Math.min(crossing,gap)
      sim.step()
    }
    expect(opening).toBeGreaterThan(diameter)
    expect(crossing).toBeLessThan(.1)
    expect(sim.hold.events).toBe(0)
  })
})

it.each([42,43,44])('Q01-motion restores both speeds and counts only live hits for seed %i',seed=>{
  for(const first of [0,1])run({...movingTargets(),seed},(sim,targets)=>{
    expect(targets.every(o=>o.alive)).toBe(true)
    const [a,b]=speeds(sim,...targets)
    expect(a).toBeCloseTo(.8,4)
    expect(b).toBeCloseTo(.95,4)
    expect(sim.hold.detail?.actual).toBe(0)
    expect(sim.hold.events).toBe(0)
    const hit=targets[first],last=targets[1-first]
    expect(sim.click(hit)).toBe(true)
    expect(sim.click(hit)).toBe(false)
    expect(speeds(sim,last)[0]).toBeCloseTo(first===0?2.1:2.4,4)
    expect(sim.hold.detail?.actual).toBe(1)
    expect(sim.hold.events).toBe(0)
    expect(sim.click(last)).toBe(true)
    expect(sim.hold.events).toBe(0)
    sim.step()
    expect(sim.hold.detail?.actual).toBe(2)
    expect(sim.hold.events).toBe(1)
    expect(sim.click(last)).toBe(false)
  })
})

it('Q01-motion does not credit an escaped, resetting or disabled survivor',()=>{
  run(movingTargets(),(sim,[first,last])=>{
    expect(sim.click(first)).toBe(true)
    last.body.setTranslation({x:6,y:1,z:0},true)
    expect(sim.click(last)).toBe(false)
    sim.step()
    expect(last.resetting).toBe(true)
    expect(last.alive).toBe(true)
    expect(last.waypoint).toBeNull()
    expect(position(last).distanceTo(new Vector3(...last.s.position))).toBeLessThan(1e-6)
    expect(sim.click(last)).toBe(false)
    sim.step()
    expect(last.resetting).toBe(false)
    expect(sim.hold.detail?.actual).toBe(1)
    last.body.setEnabled(false)
    expect(sim.click(last)).toBe(false)
    for(let i=0;i<60;i++)sim.step()
    expect(sim.hold.events).toBe(0)
    expect(last.alive).toBe(true)
  })
})

it.each(['target-1','target-2'])('Q01-motion accelerates the remaining target after eliminating %s',id=>{
  run(movingTargets(),(sim,targets)=>{
    const first=targets.find(o=>o.s.id===id)!
    const survivor=targets.find(o=>o!==first)!
    expect(speeds(sim,survivor)[0]).toBeCloseTo(survivor.wander!.speed,4)
    expect(sim.click(first)).toBe(true)
    expect(sim.click(first)).toBe(false)
    for(let tick=0;tick<60;tick++){
      expect(speeds(sim,survivor)[0]).toBeCloseTo(survivor.wander!.lastSpeed!,4)
      expect(sim.hold.events).toBe(0)
    }
    expect(sim.click(survivor)).toBe(true)
    sim.step()
    expect(sim.hold.events).toBe(1)
  })
})

it('Q01-motion keeps a single initial target at base speed and credits it once',()=>{
  run(movingTargets(1),(sim,[only])=>{
    for(let i=0;i<60;i++)expect(speeds(sim,only)[0]).toBeCloseTo(.8,4)
    expect(sim.hold.events).toBe(0)
    expect(sim.click(only)).toBe(true)
    expect(sim.click(only)).toBe(false)
    sim.step()
    expect(sim.hold.detail?.actual).toBe(1)
    expect(sim.hold.events).toBe(1)
    for(let i=0;i<60;i++)sim.step()
    expect(sim.hold.events).toBe(1)
  })
})

it('Q01-motion accelerates only when three live targets have fallen to one',()=>{
  run(movingTargets(3),(sim,[a,b,c])=>{
    expect(speeds(sim,c)[0]).toBeCloseTo(1.2,4)
    expect(sim.click(a)).toBe(true)
    expect(sim.click(a)).toBe(false)
    const [second,third]=speeds(sim,b,c)
    expect(second).toBeCloseTo(.95,4)
    expect(third).toBeCloseTo(1.2,4)
    expect(sim.hold.detail?.actual).toBe(1)
    expect(sim.hold.events).toBe(0)
    expect(sim.click(b)).toBe(true)
    expect(speeds(sim,c)[0]).toBeCloseTo(2.7,4)
    expect(sim.hold.detail?.actual).toBe(2)
    expect(sim.hold.events).toBe(0)
    expect(sim.click(c)).toBe(true)
    sim.step()
    expect(sim.hold.detail?.actual).toBe(3)
    expect(sim.hold.events).toBe(1)
  })
})

it('Q01-motion reproduces seeded waypoints and changes direction independently across seeds',()=>{
  const path=(seed:number)=>run({...movingTargets(1),seed},(sim,[only])=>{
    const frames=[]
    for(let tick=1;tick<=600;tick++){
      sim.step()
      frames.push({position:position(only).toArray(),waypoint:only.waypoint})
    }
    return frames
  })
  const original=path(42),alternate=path(43)
  expect(path(42)).toStrictEqual(original)
  expect(original[0].waypoint).not.toEqual(alternate[0].waypoint)
  expect(original[179].position).not.toEqual(alternate[179].position)
  expect(original.some(frame=>frame.waypoint===null)).toBe(true)
})

it('Q01-motion clamps an accelerated step to the remaining distance and resumes at full speed',()=>{
  run({...movingTargets(),seed:43},(sim,[first,last])=>{
    expect(sim.click(first)).toBe(true)
    sim.step()
    const end=new Vector3(...last.waypoint!)
    // Follow the seeded trajectory to its final fractional step without teleporting.
    const stride=2.1/60
    for(let n=0;n<200&&position(last).distanceTo(end)>stride;n++)sim.step()
    const remaining=position(last).distanceTo(end)
    expect(remaining).toBeGreaterThan(0)
    expect(remaining).toBeLessThan(stride)
    expect(speeds(sim,last)[0]/60).toBeCloseTo(remaining,6)
    expect(position(last).distanceTo(end)).toBeLessThan(1e-6)
    expect(last.waypoint).toBeNull()
    // Seed 43 draws a second, shorter-than-stride segment. Its endpoint
    // follows from draws 4–6 scaled to the second target's authored bounds.
    const next=new Vector3(-2.59766552,1.28168506,.01093499)
    const short=position(last).distanceTo(next)
    expect(short).toBeGreaterThan(0)
    expect(short).toBeLessThan(stride)
    expect(speeds(sim,last)[0]/60).toBeCloseTo(short,6)
    expect(position(last).distanceTo(next)).toBeLessThan(1e-6)
    expect(last.waypoint).toBeNull()
    expect(speeds(sim,last)[0]).toBeCloseTo(2.1,4)
    expect(sim.hold.events).toBe(0)
  })
})
