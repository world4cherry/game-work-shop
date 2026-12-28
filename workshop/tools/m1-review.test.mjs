import assert from 'node:assert/strict'
import {beforeAll,it} from 'vitest'
import {Vector3} from 'three'
import R from '@dimforge/rapier3d-compat'
import {barrierFixture,compoundFixture,insertionFixture,rowFixture} from '../engine/placement.fixture.ts'
import {simulate} from '../engine/world.ts'
import {placementGoals} from '../player/placement.ts'
import {RuleEngine} from '../capabilities/rules.ts'
import {validate} from '../contracts/validate.ts'

beforeAll(async()=>{await R.init()})
const step=(sim,n)=>{for(let i=0;i<n;i++)sim.step()}
const find=(sim,id)=>sim.items.find(o=>o.s.id===id)
function check(level,fn){
  validate('Level',level)
  const sim=simulate(level)
  try{fn(sim,placementGoals(level))}finally{sim.dispose()}
}

// Decimal limits are evaluated without a float32 round trip through Rapier.
function boundary(level,objects,total,pass){
  const rule=new RuleEngine(level),goals=placementGoals(level)
  assert.equal(goals.total,total)
  for(let i=1;i<=31;i++)assert.equal(rule.step(objects),Number(pass&&i===30))
  assert.equal(goals.count(rule.detail)===total,pass)
  assert.equal(rule.events,Number(pass))
}

it.each([['without a wall',false],['against a wall',true]])('low push on a horizontal rod %s',(_,wall)=>{
  const level=insertionFixture(wall)
  const rod=level.objects.find(o=>o.id==='rod-a')
  rod.position=[0,.12,-.5]
  rod.rotation=[0,0,90]
  check(level,sim=>{
    step(sim,35)
    const item=find(sim,rod.id)
    const point=new Vector3().copy(item.body.translation())
    assert(sim.beginPush(item,point))
    let min=Infinity
    for(let i=1;i<=115;i++){
      sim.push(item,point.clone().add(new Vector3(0,0,-Math.min(1.66,i*.022))))
      sim.step()
      min=Math.min(min,item.body.translation().z)
    }
    sim.release(item)
    assert(!item.locked)
    assert(wall?min > -1.51:min < -1.8)
    assert.equal(sim.hold.events,0)
  })
})

function approach(sim,z){
  const rod=find(sim,'rod-a')
  step(sim,30)
  assert(sim.grab(rod))
  sim.move(rod,rod.start)
  step(sim,3)
  sim.move(rod,[-.25,1.06,z],undefined,1.06)
  step(sim,4)
  assert(!sim.canPlace(rod))
  return rod
}
it('rejects a lateral approach below the insertion height',()=>check(insertionFixture(),sim=>{
  const rod=approach(sim,-1)
  sim.release(rod)
  assert(!rod.locked)
  assert.equal(sim.hold.events,0)
}))

it.each([
  [[45,90,-45],1], // Same local up as [0,90,0] with XYZ Euler angles.
  [[9,90,9],0],    // Individually small components combine to 18 degrees.
  [[0,179,0],1],[[180,0,0],0],[[10,0,0],1],[[10.00001,0,0],0]
])('measures compound tilt from local up at %j',(rotation,count)=>{
  const level=compoundFixture()
  check(level,(sim,goals)=>{
    const objects=sim.snapshot().objects
    const body=objects.find(o=>o.id==='eccentric')
    body.position=[.75,.55,-.3]
    body.rotation=rotation
    const rule=new RuleEngine(level)
    assert.equal(rule.step(objects),0)
    assert.equal(goals.count(rule.detail),count)
  })
})

it('rejects conflicting row assists and non-vertical movers',()=>{
  const data=rowFixture()
  const all=data.winCondition.child.children
  all.push(structuredClone(all.find(c=>c.type==='row')))
  assert.throws(()=>validate('Level',data),/E_CONFLICT/)
  all.pop()
  data.objects.find(o=>o.id==='block-0').behaviors=[{type:'drag',plane:'XZ'}]
  assert.throws(()=>validate('Level',data),/E_DEPENDENCY/)
})

it.each(['rod-a','rod-b'])('seats two rods from above starting with %s',first=>check(insertionFixture(),(sim,goals)=>{
  step(sim,30)
  const order=[first,first==='rod-a'?'rod-b':'rod-a']
  for(const [i,id] of order.entries()){
    const rod=find(sim,id)
    const pos=[id==='rod-a'?-.25:.25,1.16,-2]
    assert(sim.grab(rod))
    sim.move(rod,rod.start)
    step(sim,4)
    sim.move(rod,pos)
    step(sim,4)
    assert(sim.canPlace(rod))
    sim.release(rod)
    step(sim,4)
    assert(rod.locked)
    assert(new Vector3(...pos).distanceTo(rod.body.translation())<.001)
    assert.equal(goals.count(sim.hold.detail),i+1)
    assert.equal(sim.hold.events,0)
  }
  assert(order.every(id=>find(sim,id).locked))
  step(sim,30)
  assert.equal(sim.hold.events,1)
}))

// Keep a one-second observation window so a second push can revoke progress.
// All settlement boundary tests below use the normal half-second hold.
function pushAcross(level,id,deltas,steps,ramp,rest,full){
  level.winCondition.seconds=1
  check(level,(sim,goals)=>{
    const item=find(sim,id)
    step(sim,30)
    assert.equal(goals.total,full)
    assert.equal(goals.count(sim.hold.detail),0)
    for(const [dz,count] of [[deltas[0],full],[deltas[1],0]]){
      const point=new Vector3().copy(item.body.translation())
      assert(sim.beginPush(item,point))
      for(let i=1;i<=steps;i++){
        sim.push(item,point.clone().add(new Vector3(0,0,dz*Math.min(i/ramp,1))))
        sim.step()
      }
      assert.equal(goals.count(sim.hold.detail),count)
      assert.equal(sim.hold.elapsed,0)
      sim.release(item)
      step(sim,rest)
      assert(!item.locked)
      assert.equal(goals.count(sim.hold.detail),count)
      assert.equal(sim.hold.events,0)
    }
  })
}
it('pushing the middle block into and out of a row updates progress without locking',()=>{
  pushAcross(rowFixture(),'block-1',[-1.33,1.38],125,70,35,3)
})
it('pushing an eccentric body across its target grants and retracts credit without locking',()=>{
  pushAcross(compoundFixture(),'eccentric',[-.87,.83],105,55,45,1)
})

it.each([
  ['minimum gap',{pitch:1.335},true],
  ['below minimum gap',{pitch:1.335-1e-10},false],
  ['maximum gap',{pitch:2.11,shift:-.6},true],
  ['above maximum gap',{pitch:2.11+1e-10},false],
  ['depth limit',{end:.92},true],
  ['excess depth',{end:.92+1e-10},false],
  ['height limit',{y:.15},true],
  ['excess height',{y:.15+1e-10},false],
  ['angle limit',{angle:10},true],
  ['excess angle',{angle:10.1},false]
])('checks row progress and settlement at %s',(_,config,pass)=>{
  const level=rowFixture()
  check(level,sim=>{
    const {pitch=1.5,shift=0,end=.85,y=.11,angle=0}=config
    const objects=sim.snapshot().objects
    const blocks=objects.filter(o=>o.id.startsWith('block-')).reverse()
    assert.equal(blocks.length,3)
    blocks.forEach((o,i)=>{
      o.position=[shift+(i-1)*pitch,y,[.7,.8,end][i]]
      o.rotation=[0,angle,0]
    })
    boundary(level,objects,3,pass)
  })
})
it.each([
  ['radius limit',-.19,true],['excess radius',-.19+1e-10,false]
])('checks rod progress and settlement at %s',(_,x,pass)=>{
  const level=insertionFixture()
  check(level,sim=>{
    const objects=sim.snapshot().objects
    for(const [id,center] of [['rod-a',x],['rod-b',.25]]){
      const rod=objects.find(o=>o.id===id)
      rod.position=[center,1.16,-2]
      rod.rotation=[0,0,0]
    }
    boundary(level,objects,2,pass)
  })
})
it.each([
  ['radius limit',.53,0,true],['excess radius',.53-1e-10,0,false],
  ['tilt limit',.75,10,true],['excess tilt',.75,10.1,false]
])('checks compound progress and settlement at %s',(_,x,tilt,pass)=>{
  const level=compoundFixture()
  check(level,sim=>{
    const objects=sim.snapshot().objects
    const body=objects.find(o=>o.id==='eccentric')
    body.position=[x,.55,-.3]
    body.rotation=[tilt,0,0]
    boundary(level,objects,1,pass)
  })
})

it('accepts all six row permutations and rejects eight independent faults',()=>{
  const level=rowFixture()
  check(level,(sim,goals)=>{
    const snapshot=sim.snapshot().objects
    const blocks=snapshot.filter(o=>o.id.startsWith('block-'))
    assert.equal(blocks.length,3)
    for(const order of [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]]){
      const rule=new RuleEngine(level)
      blocks.forEach((o,i)=>{o.position=[order[i]*1.6-2.1,.11,.73];o.rotation=[0,0,0]})
      for(let i=0;i<29;i++)assert.equal(rule.step(snapshot),0)
      assert.equal(goals.count(rule.detail),3)
      assert.equal(rule.step(snapshot),1)
      assert.equal(rule.step(snapshot),0)
    }
    const invalidate=[
      o=>o.position[2]+=.24,o=>o.position[1]+=.22,o=>o.rotation[1]=11,
      o=>o.position[0]+=1,o=>o.dragging=true,o=>o.enabled=false,o=>o.alive=false,
      o=>o.velocity[0]=.06
    ]
    for(const mutate of invalidate){
      const invalid=structuredClone(snapshot)
      mutate(invalid.find(o=>o.id===blocks[0].id))
      const rule=new RuleEngine(level)
      for(let i=0;i<36;i++)assert.equal(rule.step(invalid),0)
    }
  })
})

function lowCarry(sim){
  step(sim,30)
  const pin=find(sim,'pin')
  assert(sim.grab(pin))
  sim.move(pin,pin.start,undefined,.76)
  step(sim,3)
  sim.move(pin,[.15,.76,2.5],undefined,.76)
  step(sim,4)
  assert(pin.body.translation().z<1)
  assert(sim.carryBlocked(pin))
  return pin
}
it('stops a low carry at the wall before the destination',()=>check(barrierFixture(),sim=>{
  sim.release(lowCarry(sim))
  step(sim,40)
  assert.equal(sim.hold.events,0)
}))

it('still requires top entry without a wall and recovers after lifting',()=>check(insertionFixture(false),sim=>{
  const rod=approach(sim,-1.7)
  assert(Math.abs(rod.body.translation().z+1.7)<.001)
  sim.move(rod,[-.25,2.3,-1.7],undefined,2.3)
  step(sim,4)
  assert(sim.canPlace(rod))
  sim.release(rod)
  step(sim,4)
  assert(rod.locked)
  assert.equal(sim.hold.events,0)
}))

it('uses actual widths and the longest connected run for partial progress',()=>{
  const level=rowFixture()
  const blocks=level.objects.filter(o=>o.tags?.includes('block'))
  const extra={...structuredClone(blocks[0]),id:'block-3'}
  blocks.push(extra)
  level.objects.push(extra)
  blocks.forEach((o,i)=>{
    o.size[0]=[1,.8,1.6,1][i]
    o.position=[[-2.75,-1.58,1.1,2.5][i],.11,0]
  })
  check(level,(sim,goals)=>{
    const objects=sim.snapshot().objects
    const rule=new RuleEngine(level)
    // Gaps of .27, 1.48 and .10 m form two disconnected pairs.
    assert.equal(rule.step(objects),0)
    assert.equal(goals.count(rule.detail),2)
    objects.find(o=>o.id==='block-2').position[0]=.15
    objects.find(o=>o.id==='block-3').position[0]=1.55
    boundary(level,objects,4,true)
  })
})

it('counts six identities once across overlapping checks and restarts an interrupted hold',()=>{
  const level=rowFixture()
  const checks=level.winCondition.child.children
  const blocks=level.objects.filter(o=>o.tags?.includes('block'))
  for(const block of blocks){
    block.position[2]=-1
    const other=structuredClone(block)
    other.id='back-'+block.id
    other.tags=['back']
    other.position[2]=1
    level.objects.push(other)
  }
  checks.push(...checks.map(c=>({...c,tag:'back'})))
  // A stricter angle on one member can fail while both complete rows still qualify.
  checks.push({type:'angle',target:'block-0',axis:'y',value:0,tolerance:2})
  check(level,(sim,goals)=>{
    const objects=sim.snapshot().objects
    const member=objects.find(o=>o.id==='block-0')
    const rule=new RuleEngine(level)
    assert.equal(goals.total,6)
    for(let i=0;i<29;i++)assert.equal(rule.step(objects),0)
    assert.equal(goals.count(rule.detail),6)
    assert.equal(rule.elapsed,29)
    member.rotation=[0,4,0]
    assert.equal(rule.step(objects),0)
    assert.equal(goals.count(rule.detail),5)
    assert.equal(rule.elapsed,0)
    member.rotation=[0,0,0]
    for(let i=1;i<=31;i++)assert.equal(rule.step(objects),Number(i===30))
    assert.equal(goals.count(rule.detail),6)
  })
})

it('clears the wall after raising the same payload and settles on the support',()=>check(barrierFixture(),sim=>{
  const pin=lowCarry(sim)
  // The cylinder's lower face must clear the two-metre wall before crossing.
  sim.move(pin,[0,2.85,-1],undefined,2.85)
  step(sim,4)
  assert(pin.body.translation().y-.65>2)
  sim.move(pin,[0,2.85,2.5],undefined,2.85)
  step(sim,4)
  assert(Math.abs(pin.body.translation().z-2.5)<.001)
  assert(!sim.carryBlocked(pin))
  assert.equal(sim.hold.events,0)
  sim.move(pin,[0,.7,2.5],undefined,.7)
  step(sim,4)
  sim.release(pin)
  step(sim,90)
  assert(Math.abs(pin.body.translation().y-.65)<.01)
  assert.equal(sim.hold.events,1)
}))
