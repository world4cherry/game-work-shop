import {readFileSync} from 'node:fs'
import {afterEach,expect,it,vi} from 'vitest'
import {searchAssets,searchCapabilities} from './author-guide'
import {queryParts} from './parts'

const bundle=vi.hoisted(()=>({omit:''}))
vi.mock('./assembly',async importOriginal=>{
  const real=await importOriginal<typeof import('./assembly')>()
  return {...real,get installedControls(){return real.installedControls.filter(ref=>ref!==bundle.omit)}}
})
afterEach(()=>{bundle.omit=''})

const rows:Parameters<typeof searchAssets>[0]=JSON.parse(readFileSync('../art-review/catalog/assets.json','utf8')).assets
const bell='cozy-home/doorbell@1',thermostat='cozy-home/thermostat@1',oven='cozy-home/oven@1'
const radio='nvidia-simready/appliance-radio-old-a01@1',toaster='nvidia-simready/appliance-toaster-a01@1'
const find=(term:string,action?:string)=>searchAssets(rows,term,{action})
const asset=(id:string)=>rows.find(r=>r.id===id)!
const keys=(term:string)=>find(term).results.flatMap(r=>r.parts.map(p=>r.id+'/'+p.partId)).sort()

it('links every installed action to the same versioned parts in both directions',()=>{
  const all=searchAssets(rows,'',{drivable:true})
  expect(all).toMatchObject({matched:11,partCount:32,drivableCount:32})
  expect(all.results.flatMap(r=>r.parts.flatMap(p=>p.profiles))).toHaveLength(14)
  expect(keys('可动')).toHaveLength(32)
  for(const [ref,count] of Object.entries({'press@1':13,'toggle@1':7,'rotate@1':12,'slide@1':2,'hinge@1':3})){
    const hit=searchCapabilities('control',ref).results[0]
    expect(hit.assetsCommand).toBe('author assets --action '+ref)
    const selected=find('',ref)
    expect(selected.partCount).toBe(count)
    for(const row of selected.results){
      const record=queryParts(rows,row.id)
      expect(record.status).toBe('verified')
      expect(row.choose).toEqual({keywords:[row.id],exact:true})
      const allowed=record.parts.filter(p=>p.status==='verified'&&p.access==='drive'&&p.supports.includes(ref))
      expect(row.parts.map(p=>p.partId)).toEqual(allowed.map(p=>p.partId))
    }
  }
  expect(searchCapabilities('rule','state@1').results[0]).not.toHaveProperty('assetsCommand')
})

it('distinguishes nouns from actions and intersects the filters on one part',()=>{
  expect(find('按钮')).toMatchObject({matched:3,partCount:9})
  expect(find('旋钮')).toMatchObject({matched:3,partCount:8})
  expect(keys('knob')).toEqual(keys('旋钮'))
  expect(keys('按压')).toHaveLength(13)
  expect(keys('收音机 旋钮')).toHaveLength(6)
  expect(keys('旋钮 收音机')).toEqual(keys('收音机 旋钮'))
  expect(keys('压杆')).toEqual([toaster+'/lever'])
  for(const q of [find('旋钮','press'),find('收音机 旋钮 按钮'),find('旋钮 按压'),find('抽屉','slide')])
    expect(q).toMatchObject({code:'E_NO_MATCHING_PART',results:[]})
  expect(find('门铃','toggle')).toMatchObject({results:[{id:bell,parts:[{partId:'upper'},{partId:'lower'}]}]})
})

it('exposes the calibrated range, units, anchor names and stops without borrowing a sibling profile',()=>{
  expect(find('恒温器','旋转').results[0]).toMatchObject({id:thermostat,via:['tags.alias','action'],
    parts:[{partId:'dial',unit:'deg',range:[-90,90],profiles:[{id:'thermostat-dial@1',anchors:['rim']}]}]})
  expect(keys('radio-volume@1')).toEqual([radio+'/knob2'])
  expect(keys('音量')).toEqual(keys('radio-volume@1'))
  expect(find('radio-volume@2').results).toEqual([])
  expect(find('toaster-dial@1').results[0].parts[0].profiles[0].stops).toHaveLength(5)
  expect(find('压杆').results[0].parts[0].profiles[0].anchors).toEqual(['face'])
})

it('never uses a model-only component tag to enable a sibling control',()=>{
  expect(find('托架').results).toMatchObject([{id:toaster,state:'unavailable',parts:[],via:['tags','unbound']}])
  for(const result of [find('托架','rotate'),find('铰链','toggle'),find('拨动','hinge'),
    searchAssets(rows,'托架',{drivable:true})]){
    expect(result).toMatchObject({code:'E_NO_MATCHING_PART',results:[]})
  }
  // No model-specific exception: even a catalogue tag for a real part on
  // another device cannot authorize the thermostat's dial as a button.
  const row={...asset(thermostat),tags:['按钮']}
  expect(searchAssets([row],'按钮',{action:'rotate'}).results).toEqual([])
  expect(find('铰链').results.find(r=>r.id.includes('kettle'))?.parts.map(p=>p.partId)).toEqual(['lid'])
})

it('preserves legacy literal model hits without treating an English name as an installed action',()=>{
  for(const [word,query,id] of [
    ['press','stamping press','cozy-factory-automation/factory-stamping-press@1'],
    ['hinge','door hinge','cozy-mechanical-parts/door-hinge@1']
  ]){
    for(const term of [word,query])expect(find(term).results.find(r=>r.id===id)).toMatchObject({parts:[]})
    expect(find('',word).results.some(r=>r.id===id)).toBe(false)
  }
  expect(find('按压 切换').results).toMatchObject([{id:bell,via:['action.press@1','action.toggle@1']}])
})

it('preserves whole-model, pending and read-only states without promising an action',()=>{
  const model=find('烤箱').results.find(r=>r.id===oven)!
  expect(model.parts.map(p=>p.state)).toEqual(['drivable','readOnly','pending'])
  expect(model.parts.filter(p=>p.state!=='drivable').every(p=>!p.actions.length)).toBe(true)
  expect(find('抽屉').results[0]).toMatchObject({id:oven,state:'pending',parts:[{range:'unknown'}]})
  expect(find('玻璃').results.find(r=>r.id===oven)).toMatchObject({state:'readOnly',parts:[{unit:null}]})
  expect(find('cozy-home/banana@1').results[0]).toMatchObject({state:'decorative',parts:[]})
  expect(searchAssets(rows,'香蕉',{drivable:true})).toMatchObject({code:'E_NO_MATCHING_PART',matched:0})
})

it('does not turn a descriptor, word or available profile into an installed action',()=>{
  bundle.omit='rotate@1'
  expect(find('恒温器').results[0]).toMatchObject({state:'unavailable',
    parts:[{supports:['rotate@1'],actions:[],state:'unavailable'}]})
  expect(searchAssets(rows,thermostat,{drivable:true}).results).toEqual([])
  expect(find('','rotate@1')).toMatchObject({code:'E_ACTION_UNAVAILABLE',results:[]})
  expect(find('switch2').results[0].parts[0].actions).toEqual(['toggle@1'])
})

it('rejects a changed identity before indexing any part, including a duplicate row',()=>{
  const row=asset(thermostat)
  const forged=[{...row,sha256:'a'.repeat(64)},{...row,version:2},{...row,proof:''}]
  expect(searchAssets([...forged,row],thermostat)).toMatchObject({restricted:3,partCount:1,results:[{id:thermostat}]})
  expect(searchAssets(forged,'旋钮').results).toEqual([])
  expect(searchAssets(forged,thermostat)).toMatchObject({status:'受限',code:'E_PART_SOURCE',results:[]})
})

it('keeps complete IDs exact, reports gaps, and ranks before truncating model results',()=>{
  expect(find('  COZY-HOME/THERMOSTAT@1  ')).toMatchObject({matched:1,results:[{id:thermostat,via:['id']}]})
  expect(find('cozy-home/thermostat@2')).toMatchObject({code:'E_ASSET_MISSING',results:[]})
  for(const q of [find('拆卸'),find('','detach'),find('','rotate@2'),find('press@99')])
    expect(q).toMatchObject({code:'E_ACTION_UNAVAILABLE',results:[]})
  const examples=[...rows.filter(a=>!a.id.includes('thermostat')).slice(0,18),asset(thermostat)]
    .map(a=>({...a,roles:['装饰展示']}))
  const list=searchAssets(examples,'装饰')
  expect(list.results).toHaveLength(12)
  expect(list.matched).toBe(19)
  expect(list.results.some(r=>r.id===thermostat)).toBe(true)
  expect(find('家居').matched).toBeGreaterThan(12)
})
