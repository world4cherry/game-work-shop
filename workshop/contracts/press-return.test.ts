import {expect,it} from 'vitest'
import type {Control,Level} from '../engine/types'
import {inspectCombination,searchCapabilities} from './author'
import {validate} from './validate'

const a:Control={id:'a',type:'rotate',part:'left',min:-720,max:720,initial:0}
const bell:Control={id:'a',type:'press',part:'top',min:0,max:.003,initial:0,pressed:.003}
const shell=(...controls:Control[]):Level=>({
  schemaVersion:1,id:'matrix',seed:54,revision:1,scene:{template:'studio@1',gravity:[0,0,0],art:'art@1'},
  objects:['one','two'].map(id=>({id,prefab:'box@1',position:[0,0,0],physics:{type:'dynamic'},controls,
    behaviors:[{type:'drag',plane:'XZ'}]})),
  zones:[],winCondition:{type:'at',target:'one',position:[1,0,0],tolerance:.1},
  onWin:[{type:'showSuccess',message:'完成'}]
})

it('accepts only a boolean requireReturn and only for press',()=>{
  for(const requireReturn of [true,false]){
    expect(()=>validate('Level',shell({...bell,requireReturn}))).not.toThrow()
    for(const type of ['toggle','rotate','slide','hinge'] as const){
      const nonPress={...a,type,initial:a.min,requireReturn}
      expect(()=>validate('Level',shell(nonPress))).toThrow('/objects/0/controls/0/requireReturn E_CONFLICT')
    }
  }
  for(const requireReturn of [0,'true',null]){
    const invalid={...bell,requireReturn} as unknown as Control
    expect(()=>validate('Level',shell(invalid))).toThrow('/objects/0/controls/0/requireReturn E_TYPE')
  }
})

it('finds the opt-in press return guard by field and author intent',()=>{
  for(const term of ['requireReturn','回弹后再按','完全回弹','防连按']){
    const hit=searchCapabilities('control',term)
    expect(hit.results.map(c=>c.ref)).toEqual(['press@1'])
    expect(hit.results[0].parameters.requireReturn).toMatchObject({type:'boolean',default:false})
    expect(hit.results[0].constraints).toContain('requireReturn')
  }
  expect(inspectCombination(['press@1']).constraints.join()).toMatch(/requireReturn.*returnSteps/)
})
