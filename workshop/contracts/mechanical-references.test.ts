import {it,expect} from 'vitest'
import {authorReferences,capabilityReferences,searchCapabilities} from './author'
import type {Level} from '../engine/types'
import sample from './examples/level.json'
import registry from './registry.json'

function panel(){
  const level=structuredClone(sample) as Level
  level.scene.art='art@1'
  level.objects[0].controls=[
    {id:'frequency',part:'dial',type:'rotate',min:-135,max:135,initial:0,gesture:'arcDrag',
      strict:true,partProfile:'radio-tuning@1'},
    {id:'source',part:'selector',type:'rotate',min:-24.5827,max:25.9492,initial:0,gesture:'axisDrag',
      strict:true,partProfile:'radio-function@1',stops:[{q:-24.5827,value:0},{q:0,value:1},{q:25.9492,value:2}]},
    {id:'lever',part:'slider',type:'slide',min:0,max:1,initial:0,gesture:'axisDrag',strict:true}
  ]
  return level
}

it('reports actual option paths once per owning capability without a signal graph',()=>{
  const level=panel(),before=structuredClone(level)
  const rows=authorReferences(level)
  expect(rows.map(({ref})=>ref)).toEqual(capabilityReferences(level).map(({ref})=>ref))
  expect(rows.find(r=>r.ref==='rotate@1')).toMatchObject({
    features:{partProfile:1,strict:1,stops:1},featurePaths:{
      partProfile:['/objects/0/controls/0/partProfile','/objects/0/controls/1/partProfile'],
      strict:['/objects/0/controls/0/strict','/objects/0/controls/1/strict'],
      stops:['/objects/0/controls/1/stops']
    }})
  const slider=rows.find(r=>r.ref==='slide@1')
  expect(slider).toMatchObject({features:{strict:1},featurePaths:{strict:['/objects/0/controls/2/strict']}})
  expect(slider).not.toHaveProperty('features.stops')
  expect(rows.find(r=>r.ref==='pointer@1')).not.toHaveProperty('features')
  expect(level).toEqual(before)
})

it('keeps legacy references unchanged and preserves the resolved graph alongside field paths',()=>{
  const legacy=structuredClone(sample) as Level
  expect(authorReferences(legacy)).toEqual(capabilityReferences(legacy))
  const level=panel()
  level.signals=[{kind:'input',id:'which',object:'parcel',control:'source',property:'index',unit:'1'}]
  level.winCondition={type:'state',source:'which',op:'==',value:1}
  const rows=authorReferences(level)
  expect(rows.find(r=>r.ref==='state@1')).toMatchObject({signalPlan:{signals:[{id:'which',path:'/signals/0'}]}})
  expect(rows.find(r=>r.ref==='rotate@1')).toHaveProperty('features.stops',1)
  expect(rows.filter(r=>'signalPlan' in r)).toHaveLength(1)
})

it('finds a rotate control with a face profile as well as the separately calibrated rim',()=>{
  for(const term of ['face','外缘','真实旋转','非等距']){
    const hit=searchCapabilities('control',term).results.find(row=>row.ref==='rotate@1')
    expect(hit).toMatchObject({features:{strict:1,stops:1,partProfile:1},status:'需验证'})
  }
})

it('keeps installed options out of legacy keywords, category listings and all exact results',()=>{
  expect(registry).toHaveLength(38)
  for(const row of registry){
    const exact=searchCapabilities(row.category,row.id+'@'+row.version)
    expect(exact.results).toMatchObject([{...row,via:['id@version']}])
    expect(exact.results[0]).not.toHaveProperty('features')
  }
  for(const term of ['','开关','toggle','旋钮','knob','铰链','requireReturn','完全回弹']){
    const rows=searchCapabilities('*',term).results
    expect(rows.some(r=>r.category==='control')).toBe(true)
    for(const row of rows)expect(row).not.toHaveProperty('features')
  }
})
