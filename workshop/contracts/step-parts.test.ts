import {it,expect} from 'vitest'
import {validate} from './validate'
import {validatePartSteps} from './step-parts'
import level from '../../qa/fixtures/levels/gallery/1/level.json'
import solution from '../../qa/fixtures/levels/gallery/1/solution.json'
import acceptance from '../../qa/fixtures/levels/gallery/1/acceptance.json'
import {diagnoseInput,inputPreflight} from '../tools/input-diagnosis'
import type {Level} from '../engine/types'

const common={durationMs:0,timeoutMs:1500}
const target={target:'payload',part:'left'}
const down={...target,type:'down',...common} as const
const shift={...target,deltaView:[.15,0] as [number,number],type:'move',...common,durationMs:360} as const
const up={...shift,type:'up',durationMs:0} as const
const click={...target,type:'click',...common} as const
const wait={type:'wait',...common,durationMs:50}
const art={placements:[{asset:'cozy-home/doorbell@1',bind:'payload',partBindings:{left:'upper',right:'lower'}}]}
function document(steps:unknown[],body:unknown=level){
  validate('Solution',{...solution,steps},body)
  validate('Acceptance',{...acceptance,cases:[{...acceptance.cases[0],steps}]},body)
}
it('V08 accepts relative, live, world, absolute and repeat steps in both protocols',()=>{
  const sequence=[{...click,anchor:'center'},wait,down,shift,up,down,
    {type:'move',world:[0,1,2],...common},{type:'up',x:301,y:302,...common},{type:'click',repeat:true,...common},
    down,{...down,type:'move'},{...down,type:'up'}]
  document(sequence)
  validatePartSteps(art,sequence,'/steps')
})
it.each([
  ['missing body',[{type:'click',part:'left',...common}]],
  ['two locators',[{...click,x:12,y:82}]],
  ['world and part',[{...click,world:[1,2,3]}]],
  ['wait target',[{...wait,...target}]],
  ['unsupported anchor',[{...click,anchor:'rear'}]],
  ['anchor without part',[{...click,part:undefined,anchor:'center'}]],
  ['anchor with delta',[down,{...shift,anchor:'center'},up]],
  ['delta without part',[down,{...shift,part:undefined},up]],
  ['delta before press',[{...down,deltaView:[0,0]},up]],
  ['overflow',[down,{...shift,deltaView:[2.01,0]},up]],
  ['non-finite',[down,{...shift,deltaView:[0,Infinity]},up]],
  ['wrong part',[down,{...shift,part:'right'},up]],
  ['wrong instance',[down,shift,{...up,target:'floor'}]],
  ['body to part',[{type:'down',target:'payload',...common},shift,up]]
] as const)('V08 refuses %s',(_,steps)=>{
  const seq=steps.map(s=>Object.fromEntries(Object.entries(s).filter(([,v])=>v!==undefined)))
  expect(()=>validate('Solution',{...solution,steps:seq},level)).toThrow()
  expect(()=>validate('Acceptance',{...acceptance,cases:[{...acceptance.cases[0],steps:seq}]},level)).toThrow()
})
it('V08 reports an unbound role at its exact negative step',()=>{
  expect(()=>validatePartSteps(art,[wait,{...click,part:'missing'}],'/cases/7/steps')).toThrow(/E_PART_ROLE .*7\/steps\/1\/part .*payload.*missing/)
  expect(()=>document([click],{...level,scene:{...level.scene,art:undefined}})).toThrow('E_PART_OWNER')
})
it('V07 preflight keeps a live part pending without predicting the body centre',()=>{
  const input=inputPreflight(level as unknown as Level,{steps:[down,shift,up]},{cases:[]})
  expect(input.issues).toEqual([])
  expect(input.pending).toHaveLength(6)
  expect(input.checks.every((c:any)=>c.live&&c.point===null)).toBe(true)
})
function trace(role:string,captured='left'){
  const identity={hitId:'payload',capturedId:'payload',hitPart:role,hitPartId:role==='left'?'upper':'lower',
    capturedPart:captured,capturedPartId:'upper',gesture:'part',pointerId:71,x:130,y:140,tick:0}
  return {dispatch:['down','up'].map((type,i)=>({type,step:0,x:130,y:140,ms:10+i})),
    input:['pointerdown','pointerup'].map((type,i)=>({...identity,type,time:10+i,receivedAt:10+i,seq:i+1})),
    draws:[{received:0,parts:{payload:{left:{partId:'upper',visible:true,center:[130,140]}}}},
      {received:2,seq:2,time:13,tick:1}],
    frames:[{tick:0,events:0},{tick:1,events:0,inputs:[]}],timeline:[{start:0,end:12},{start:12,end:22,tick:1}]}
}
it('V07 diagnoses a wrong same-body hit before the final task error',()=>{
  const test={kind:'solution',id:'solve',steps:[click],observeMs:0}
  const run=(data:unknown)=>diagnoseInput(data,test,{width:390,height:844})
  expect(run(trace('left')).firstError).toBeNull()
  expect(run(trace('right')).firstError).toMatchObject({step:0,reason:'wrong-part',
    detail:{expectedPart:'left',hitPart:'right',partId:'upper',hitPartId:'lower'}})
  const mismatch=trace('right')
  mismatch.input[0].y+=25
  expect(run(mismatch).firstError).toMatchObject({reason:'wrong-part',detail:{receivedPoint:[130,165],matched:false}})
  expect(run(mismatch).issues.some(i=>i.reason==='receipt-missing')).toBe(true)
  expect(run(trace('left','right')).firstError?.reason).toBe('part-capture-lost')
})
