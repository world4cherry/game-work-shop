import test from 'node:test'
import assert from 'node:assert/strict'
import {inputPlan,receiptPoint} from './input-contract.mjs'
import {readRegistration} from './rt-registration.mjs'

const wait={type:'wait'},view={type:'click',view:'detail'}
const object={type:'click',target:'block'}
const part={target:'panel',part:'knob'}
const down={type:'down',...part,anchor:'rim'}
const move={type:'move',...part,deltaView:[.1,-.1]}
const up={...move,type:'up'}
const repeat={type:'click',repeat:true}

test('the declared first press gets the sole offset, independent of timing or later views',()=>{
  const {offset}=readRegistration().protocol.input
  assert.deepEqual([offset.mode,offset.x,offset.y,offset.precision],['touch',4,0,'Float32'])
  const plan=inputPlan([wait,down,move,up,view,object],offset.mode,offset.x)
  assert.deepEqual(plan.map(i=>i.kind),['wait','surface','delta','delta','view','target'])
  assert.deepEqual(plan.map(i=>i.shift),[0,4,0,0,0,0])
  assert.deepEqual(inputPlan([view,object],'mouse',0).map(i=>i.shift),[0,0])
})
test('offset never migrates across a camera or unbound press',()=>{
  for(const first of [view,repeat,{type:'down',world:[0,1,2]},{type:'click',x:50,y:60}])
    assert.throws(()=>inputPlan([wait,first,object],'touch',4),/E_OFFSET_TARGET/)
  for(const [mode,dx] of [['mouse',4],['touch',-4],['touch',3]])
    assert.throws(()=>inputPlan([object],mode,dx),/E_OFFSET/)
})
test('an aim has exactly one source, independent of object or view names',()=>{
  for(const first of [{...down,x:10,y:50},{...object,view:'panel'},{...down,anchor:'unknown'},
    {...wait,view:'detail'},{...down,deltaView:[0,1]},{type:'click',part:'a'}])
    assert.throws(()=>inputPlan([first],'mouse',0),/INPUT_/)
})
test('a drag may change coordinate space while retaining its owner',()=>{
  const seq=[down,wait,{type:'move',world:[0,.5,1]},{type:'up',x:301,y:302},repeat]
  assert.deepEqual(inputPlan(seq,'touch',4).map(i=>i.kind),['surface','wait','world','screen','repeat'])
  for(const invalid of [view,down,{...move,part:'other'},{...up,target:'neighbour'}])
    assert.throws(()=>inputPlan([down,invalid],'mouse',0),/INPUT_CAPTURE/)
  assert.throws(()=>inputPlan([object,view,repeat],'mouse',0),/REPEAT/)
})
test('receipt must match both the requested role and its independently visible surface',()=>{
  const point=[23,31]
  const e={hitId:'panel',hitPart:'knob',partVisible:false,partCenter:[13,27],
    partAnchors:{rim:point},partSurfaces:{rim:{visible:true,reason:null,point}}}
  assert.deepEqual(receiptPoint(down,e),point)
  for(const step of [part,{...down,anchor:'face'},{...down,part:'other'},{...down,target:'other'}])
    assert.throws(()=>receiptPoint(step,e))
  assert.throws(()=>receiptPoint(down,{...e,partAnchors:{rim:e.partCenter}}),/surface point/)
  assert.throws(()=>receiptPoint(down,{...e,partVisible:true,partSurfaces:{}}),/visible surface/)
})
