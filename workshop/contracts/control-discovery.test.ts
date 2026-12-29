import {expect,it} from 'vitest'
import {capabilityReferences,findCapabilities,inspectCombination,searchCapabilities} from './author'
import {installedControls} from './assembly'
import sample from './examples/level.json'
import schema from './Level.schema.json'
import type {Level} from '../engine/types'

const controls=[
  ['press','按压','pushbutton'],['toggle','拨杆','switch'],['rotate','旋钮','knob'],
  ['slide','滑块','slider'],['hinge','铰链','hinge']
]
it.each(controls)('discovers %s by language, exact major and installed dependency',(type,cn,en)=>{
  const ref=type+'@1'
  const [row]=findCapabilities('control',ref)
  expect(row).toMatchObject({id:type,version:1,requires:['pointer@1'],conflicts:['click@1']})
  for(const term of [cn,en]){
    const match=searchCapabilities('control',term).results.find(c=>c.ref===ref)
    expect(match).toMatchObject({installation:'已装配',constraints:expect.stringContaining('partBindings')})
  }
  expect(inspectCombination([ref,'drag@1']).issues).toEqual([])
  expect(inspectCombination([ref,'click@1']).issues.join()).toContain('E_CONFLICT')
  expect(()=>findCapabilities('control',type+'@2')).toThrow('E_CAPABILITY')
})

it('keeps the level schema in sync with the installed control parameters and events',()=>{
  const names=schema.definitions.control.properties.type.enum
  expect(installedControls).toEqual(names.map(type=>type+'@1'))
  // The extension fields are opt-in. Their syntax exists before the author
  // tools may advertise each installed version. Keep the base list exact.
  const keys=new Set(['type','version','strict','partProfile','stops','latch'])
  for(const row of findCapabilities('control')){
    const drag=['rotate','slide','hinge'].includes(row.id)
    const expected=['id','part','min','max','initial','map','reverse','unit']
    if(drag)expected.push('gesture','travel','fallback','driver','steps')
    if(row.id==='hinge')expected.push('snap')
    if(row.id==='press')expected.push('pressed','returnSteps','requireReturn')
    expect(Object.keys(row.parameters).sort()).toEqual(expected.sort())
    expected.forEach(k=>keys.add(k))
    expect(row.events).toEqual(drag?['changed','released']:row.id==='press'?['activate','released']:['activate','changed','released'])
  }
  expect([...keys].sort()).toEqual(Object.keys(schema.definitions.control.properties).sort())
})

it('tracks each role, including repeated types, pointer dependencies and conflicts on the same body',()=>{
  const level=structuredClone(sample) as Level
  level.scene.art='art@1'
  const body=level.objects[0]
  const dial={type:'rotate' as const,min:-90,max:90,initial:0}
  body.controls=[{...dial,id:'n1',part:'dialA'},{...dial,id:'n2',part:'dialB',version:1}]
  const traced=capabilityReferences(level)
  const paths=['/objects/0/controls/0/type','/objects/0/controls/1/type']
  expect(traced).toContainEqual({ref:'rotate@1',category:'control',paths})
  expect(traced).toContainEqual({ref:'pointer@1',category:'interaction',paths:[...paths,'/objects/0/behaviors/0/type']})
  body.behaviors=[{type:'click',action:'eliminate'}]
  expect(()=>capabilityReferences(level)).toThrow('/objects/0/behaviors/0/type E_CONFLICT')
  delete body.behaviors
  body.controls[1].part='dialA'
  expect(()=>capabilityReferences(level)).toThrow('/objects/0/controls/1/part E_CONFLICT')
})
