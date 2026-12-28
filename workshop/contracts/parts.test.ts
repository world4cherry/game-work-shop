import {it,expect} from 'vitest'
import {readFileSync} from 'node:fs'
import {validateArt} from './art'
import {queryParts,validatePartRecord,partRecord,withPartDigests,type PartsRecord} from './parts'
import {searchAssets} from './author-guide'
import {fitMaterials} from '../tools/visual-quality-plan'
import {extractObservations} from '../tools/part-observations'
import observations from './parts/observations.json'

const catalog='../art-review/catalog'
const rows=JSON.parse(readFileSync(catalog+'/assets.json','utf8')).assets
const door='cozy-home/doorbell@1',oven='cozy-home/oven@1',radio='nvidia-simready/appliance-radio-old-a01@1'
const sim=JSON.parse(readFileSync(catalog+'/simready.json','utf8')).records.find((r:{id:string})=>r.id===radio)
function art(id:string,partBindings:Record<string,string>,partRequirements?:Record<string,string>){
  const {sha256,license,bytes}=rows.find((r:{id:string})=>r.id===id)
  const p={asset:id,bind:'unit',extent:.3,position:[0,0,0],yaw:0,pivot:'center',partBindings,partRequirements}
  return {schemaVersion:1,title:'测试',task:'查看',credit:'测试',palette:{sky:'#ffffff',base:'#eeeeee',accent:'#000000'},
    navigation:[{label:'测试',revision:1}],placements:[p],assets:withPartDigests([p],[{id,sha256,license,bytes}])}
}
const level={objects:[{id:'unit'}]}

it('re-extracts every pinned GLB node, local transform, joint source and visible surface point',()=>{
  expect(extractObservations(catalog)).toEqual(observations)
  for(const {id} of observations){
    const data=partRecord(id)!
    validatePartRecord(data)
    expect(queryParts(rows,id)).toMatchObject({status:'verified',installed:['press@1','toggle@1','rotate@1','slide@1','hinge@1'],parts:data.parts})
    if(id===radio)for(const part of data.parts){
      const node=sim.converter.nodes.find((n:{node:string})=>n.node===part.path)
      expect(node.name).toBe(part.node)
      expect(node.usdBody).toBe(part.sourcePath)
      const parent=data.parts.find(p=>p.partId===part.parent)
      expect(node.parent).toBe(parent?.sourcePath??'/RootNode/Geometry/body_01_obj_00')
    }
  }
})
it('distinguishes uncalibrated, absent, wrong major and forbidden assets',()=>{
  expect(queryParts(rows,'cozy-home/table-lamp@1').status).toBe('pending')
  expect(queryParts(rows,'demo/absent@1').status).toBe('missing')
  expect(queryParts(rows,'cozy-home/doorbell@2')).toMatchObject({code:'E_PART_VERSION',suggestions:[door]})
  for(const patch of [{sha256:'a'.repeat(64)},{license:'CC0-1.0'},{proof:''},{source:''},{inputHash:'b'.repeat(64)}])
    expect(queryParts([{...sim,...patch}],radio).status).toBe('forbidden')
  expect(searchAssets(rows,radio).results[0]).toMatchObject({id:radio,license:'CC-BY-4.0'})
  const fit=fitMaterials([sim],{category:radio,size:sim.size,space:[1,1,1],maxBytes:12000000,tolerance:.001})
  expect(fit.candidates[0].id).toBe(radio)
})
it('separates signed endpoints, unlimited rotation and unknown stroke',()=>{
  const values=partRecord(radio)!.parts
  const buttons=values.filter(p=>p.tags.includes('按钮'))
  expect(buttons).toHaveLength(6)
  for(const p of buttons){
    expect(p.endpoints.rest-p.endpoints.pressed).toBeCloseTo(.0087710023,9)
    expect(p.joint?.axis).toEqual([0,1,0])
  }
  expect(buttons[1].endpoints.rest).toBeLessThan(0)
  expect(values.find(p=>p.partId==='knob1')!.joint?.range).toBe('unbounded')
  expect(partRecord(oven)!.parts.find(p=>p.partId==='drawer')!.joint?.range).toBe('unknown')
})
it.each<[string,(r:PartsRecord)=>void]>([
  ['E_PART_AXIS',r=>r.parts[0].joint!.axis=[0,0,0]],
  ['E_PART_RANGE',r=>r.parts[0].joint!.range='unknown'],
  ['E_PART_RANGE',r=>r.parts[0].joint!.range=[1,0]],
  ['E_PART_RANGE',r=>r.parts[0].joint!.initial=91],
  ['E_PART_SCHEMA',r=>r.parts[0].joint!.axis[0]=Infinity],
  ['E_PART_UNIT',r=>r.parts[0].joint!.unit='m'],
  ['E_PART_CYCLE',r=>r.parts[0].parent='glass'],
  ['E_PART_PARENT',r=>r.parts[0].parent='absent'],
  ['E_PART_AMBIGUOUS',r=>r.parts[1].path=r.parts[0].path],
  ['E_PART_NODE',r=>r.parts[0].path='/nodes/99'],
  ['E_PART_HASH',r=>r.sha256='1'.repeat(64)],
  ['E_PART_HASH',r=>r.parts[0].rest[1]+=.1],
  ['E_PART_VERSION',r=>r.version++],
  ['E_PART_MOTION',r=>r.parts[0].supports=['slide@1']]
])('rejects invalid asset descriptor #%# %s before use',(code,change)=>{
  const data=partRecord(oven)!
  change(data)
  expect(()=>validatePartRecord(data)).toThrow(code)
})
it('binds two same-label buttons independently, also across instances and providers',()=>{
  for(const [id,a,b] of [[door,'upper','lower'],[radio,'button1','button2']]){
    const data=art(id,{one:a,two:b},{one:'press@1',two:'press@1'})
    validateArt(data,level)
    data.placements.push({...data.placements[0],bind:'other'})
    validateArt(data,{objects:[...level.objects,{id:'other'}]})
    const [asset]=data.assets as {parts?:{sha256:string}}[]
    expect(asset.parts?.sha256).toMatch(/^[a-f0-9]{64}$/)
    asset.parts!.sha256='0'.repeat(64)
    expect(()=>validateArt(data,{objects:[...level.objects,{id:'other'}]})).toThrow('E_PART_HASH')
  }
})
it('names the failing object, role and recovery, without guessing a binding',()=>{
  expect(()=>art(door,{a:'button'})).toThrow('E_PART_AMBIGUOUS')
  expect(()=>art(door,{a:'upper',b:'upper'})).toThrow('E_PART_DUPLICATE')
  expect(()=>art(door,{a:'upper'},{other:'press@1'})).toThrow('E_PART_ROLE')
  expect(()=>art(oven,{a:'glass'})).toThrow('E_PART_READONLY')
  expect(()=>art(oven,{a:'drawer'})).toThrow('E_PART_PENDING')
  expect(()=>art(radio,{a:'manipulator'})).toThrow('E_PART_PENDING')
  expect(()=>art(radio,{a:'knob1'},{a:'rotate@1'})).not.toThrow()
  expect(()=>art(door,{a:'upper'},{a:'slide@1'})).toThrow(/\/placements\/0\/partRequirements\/a E_PART_MOTION.*"object":"unit","role":"a".*author parts cozy-home\/doorbell@1/)
})
it('requires a single, uniformly scaled body and its own sealed mesh',()=>{
  const data=art(door,{a:'upper'})
  const p=data.placements[0]
  const placed=(patch:object)=>({...data,placements:[{...p,...patch}]})
  expect(()=>validateArt(placed({bind:undefined}),level)).toThrow('E_PART_OWNER')
  expect(()=>validateArt(placed({stretch:[1,1,2]}),level)).toThrow('E_PART_SCALE')
  expect(()=>validateArt(placed({stretch:[1,1,1]}),level)).not.toThrow()
  expect(()=>validateArt(placed({partBindings:{a:'/nodes/3/nodes/1'}}),level)).toThrow('E_SCHEMA')
  expect(()=>validateArt(placed({partBindings:undefined}),level)).toThrow('E_PART_HASH')
  data.assets[0].sha256='0'.repeat(64)
  expect(()=>validateArt(data,level)).toThrow('E_PART_HASH')
})
