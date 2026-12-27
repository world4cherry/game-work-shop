import {expect,it} from 'vitest'
import type {Control,Level} from '../engine/types'
import {validate,capabilityReferences} from './validate'
import {checkControlBindings} from './parts'

const a:Control={id:'a',type:'rotate',part:'left',min:-720,max:720,initial:0}
const b:Control={...a,id:'b',part:'right',steps:10,map:[0,100],unit:'%'}
const bell:Control={id:'a',type:'press',part:'top',min:0,max:.003,initial:0,pressed:.003}
const shell=(...controls:Control[]):Level=>({
  schemaVersion:1,id:'matrix',seed:54,revision:1,scene:{template:'studio@1',gravity:[0,0,0],art:'art@1'},
  objects:['one','two'].map(id=>({id,prefab:'box@1',position:[0,0,0],physics:{type:'dynamic'},controls,
    behaviors:[{type:'drag',plane:'XZ'}]})),
  zones:[],winCondition:{type:'at',target:'one',position:[1,0,0],tolerance:.1},
  onWin:[{type:'showSuccess',message:'完成'}]
})
it('indexes two independent instances, two dials on each and a draggable body',()=>{
  const level=shell(a,b)
  validate('Level',level)
  const refs=capabilityReferences(level)
  expect(refs.find(r=>r.ref==='rotate@1')?.paths).toEqual([0,1].flatMap(i=>[0,1].map(j=>'/objects/'+i+'/controls/'+j+'/type')))
  checkControlBindings(level.objects.map(o=>({bind:o.id,asset:'nvidia-simready/appliance-radio-old-a01@1',
    partBindings:{left:'knob1',right:'knob2'}})),level.objects)
})
for(const [key,patch] of Object.entries({
  'max >= min':{max:-720},'initial bounds':{initial:721},'finite range':{min:-Infinity},
  'version':{version:2},'positive travel':{travel:0},'positive detents':{steps:0},
  'misaligned initial':{steps:3},'driver gestures':{driver:'link',gesture:'axisDrag'},
  'press endpoint':{type:'press'},'coincident endpoints':{type:'press',pressed:0},
  'outside endpoint':{type:'press',pressed:900},'unknown key':{function:'x'},
  'hinge snap':{snap:.2},'fallback':{fallback:'horizontalDrag'},'linear arc':{type:'slide',gesture:'arcDrag'},
  'toggle initial':{type:'toggle'},'unknown type':{type:'custom'},'unsafe map':{map:[0,null]},
  'zero duration':{type:'press',pressed:40,returnSteps:0}
})){
  it('rejects '+key+' at its control',()=>{
    expect(()=>validate('Level',shell({...a,...patch} as Control))).toThrow('/objects/0/controls/0')
  })
}
it('prevents duplicate ids, competing gestures, absent art and whole-body clicks',()=>{
  expect(()=>validate('Level',shell(a,{...b,id:a.id}))).toThrow('/objects/0/controls/1/id')
  expect(()=>validate('Level',shell(a,{...b,part:a.part}))).toThrow('/objects/0/controls/1/part')
  const level=shell(bell)
  level.objects[0].behaviors=[{type:'click',action:'toggle'}]
  expect(()=>validate('Level',level)).toThrow('E_CONFLICT')
  delete level.scene.art
  expect(()=>validate('Level',level)).toThrow('E_DEPENDENCY')
})
it('verifies physical ranges, requested actions and role ownership with diagnostic paths',()=>{
  const p={asset:'cozy-home/doorbell@1',bind:'panel',partBindings:{top:'upper'}}
  const check=(c:Partial<Control>,roles?:Record<string,string>)=>checkControlBindings(
    [{...p,partRequirements:roles}],[{id:'panel',controls:[{...bell,...c}]}])
  check({})
  expect(()=>check({part:'wrong'})).toThrow('/objects/0/controls/0/part E_PART_ROLE')
  expect(()=>check({min:-.00001})).toThrow('/min E_PART_RANGE')
  expect(()=>check({max:.004})).toThrow('/max E_PART_RANGE')
  expect(()=>check({type:'rotate'})).toThrow('/type E_PART_MOTION')
  expect(()=>check({},{top:'toggle@1'})).toThrow('/type E_PART_MOTION')
})
