// Boundary tests at the simulation layer. These never count as browser runs.
import R from '@dimforge/rapier3d-compat'
import {beforeAll,afterEach,it,expect} from 'vitest'
import {mkdirSync,mkdtempSync,writeFileSync} from 'node:fs'
import {simulate,type Sim,type Level,type XYZ} from '../engine/world'
import {validate} from '../contracts/validate'
import {anchor,sensorBall} from '../engine/mechanisms.fixture'
import {movingTargets} from '../engine/motion.fixture'

let sim:Sim
beforeAll(async()=>{await R.init()})
afterEach(()=>sim?.dispose())
function run(level:Level){
  validate('Level',level)
  sim=simulate(level)
}
function steps(n:number){for(let i=0;i<n;i++)sim.step()}
let records:string
function record(name:string){
  if(import.meta.env.MODE!=='observe'||process.env.M1_BOUNDARY!=='1')return
  if(!records){
    mkdirSync('evidence',{recursive:true})
    records=mkdtempSync('evidence/boundaries-')
    console.log(records)
  }
  const raw=sim.frames.map(({tick,time,events,sensors,objects,contacts})=>({
    tick,time,events,sensors,contacts,objects:objects.map(({zones:_,...o})=>o)
  }))
  writeFileSync(records+'/'+name+'.json',JSON.stringify(raw),{flag:'wx'})
}

for(const mode of ['constrained','rolling']){
  it('sensor '+mode+' interrupts a hold on step 19',()=>{
    run(sensorBall(mode==='rolling'))
    const body=sim.items[0].body
    body.setLinvel({x:0,y:0,z:-1.8},true)
    body.setAngvel({x:-1.8/.575,y:0,z:0},true)
    for(let i=1;i<=18;i++){
      sim.step()
      expect(sim.count).toBe(0)
      expect(sim.hold.elapsed).toBe(i)
      expect(sim.hold.events).toBe(0)
    }
    // Centre is 2.23 - 1.8 * n / 60 without friction. A freely rolling
    // body can drift slightly, so check actual sphere clearance in both modes.
    expect(body.translation().z-.575).toBeGreaterThan(1.1)
    if(mode==='constrained')expect(body.translation().z).toBeCloseTo(1.69,4)
    sim.step()
    expect(body.translation().z-.575).toBeLessThan(1.1)
    if(mode==='constrained')expect(body.translation().z).toBeCloseTo(1.66,4)
    expect(sim.count).toBe(1)
    expect(sim.hold.elapsed).toBe(0)
    steps(50)
    expect(sim.hold.events).toBe(0)
    record(mode+'-reentry')
  })
  it.each(['disabled','removed','escaped'])('sensor '+mode+' rejects a %s body on step 30',fault=>{
    run(sensorBall(mode==='rolling'))
    steps(29)
    expect(sim.hold.elapsed).toBe(29)
    const {body}=sim.items[0]
    if(fault==='disabled')body.setEnabled(false)
    if(fault==='removed')sim.world.removeRigidBody(body)
    if(fault==='escaped')body.setTranslation({x:5,y:1,z:1},true)
    sim.step()
    expect(sim.hold.elapsed).toBe(0)
    expect(sim.hold.events).toBe(0)
    steps(29)
    expect(sim.hold.events).toBe(0)
    record(mode+'-'+fault)
  })
}
for(const mode of ['kinematic','dynamic']){
  it.each([[10,1],[10.1,0]])('anchor '+mode+' tests a %s degree yaw at step 30',(angle,won)=>{
    const level=anchor(mode==='dynamic')
    level.scene.gravity=[0,0,0]
    const item=level.objects[0]
    const snap=item.behaviors!.find(b=>b.type==='snap')!
    item.position=[...snap.position]
    item.rotation=[0,angle,0]
    run(level)
    expect(sim.items[0].body.isDynamic()).toBe(mode==='dynamic')
    steps(29)
    expect(sim.hold.events).toBe(0)
    sim.step()
    expect(sim.hold.events).toBe(won)
    sim.step()
    expect(sim.hold.events).toBe(won)
    record(mode+'-yaw-'+angle)
  })
}
it.each([1,1.3])('motion rejects an escaped and disabled target at scale %s',scale=>{
  const level=movingTargets()
  for(const item of level.objects)if(item.size&&item.behaviors?.some(b=>b.type==='wander')){
    item.size=item.size.map(x=>x*scale) as XYZ
  }
  run(level)
  expect(sim.click(sim.items[0])).toBe(true)
  const other=sim.items[1]
  other.body.setTranslation({x:6,y:1,z:0},true)
  expect(sim.click(other)).toBe(false)
  sim.step()
  expect(other.resetting).toBe(true)
  expect(sim.click(other)).toBe(false)
  other.body.setEnabled(false)
  expect(sim.click(other)).toBe(false)
  steps(60)
  expect(sim.hold.events).toBe(0)
  record('motion-escape-'+scale)
})
