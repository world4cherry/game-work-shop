import {expect,it} from 'vitest'
import {readFileSync} from 'node:fs'
import type {Control,Level,XYZ} from '../engine/types'
import {partModel} from '../tools/part-glb'
import {checkControlBindings,checkViewBindings,partProfile,partRecord,partsDigest,queryParts,withPartDigests} from './parts'
import {checkProfile,type PartProfile} from './part-profiles'
import {installedMechanicalFeatures} from './mechanical-features'
import {validate} from './validate'
import {validateArt} from './art'
import {validatePartSteps} from './step-parts'
import data from './parts/profiles.json'

const catalog='../art-review/catalog'
const assets=JSON.parse(readFileSync(catalog+'/assets.json','utf8')).assets
const approved=data as unknown as PartProfile[]
const toaster='nvidia-simready/appliance-toaster-a01@1'
const dial='toaster-dial@1'

it('pins every profile to the signed source and a real surface of its own zero-pose node',()=>{
  const ids=new Set(approved.map(row=>row.id))
  expect(ids.size).toBe(approved.length)
  expect(ids).toContain(dial)
  for(const asset of new Set(approved.map(row=>row.asset))){
    const record=partRecord(asset)!,hash=partsDigest(record)
    const {hit}=partModel(readFileSync(catalog+'/objects/'+record.sha256+'.glb'),record.sha256)
    const query=queryParts(assets,asset)
    const entries=approved.filter(row=>row.asset===asset)
    if(installedMechanicalFeatures.partProfile===1)
      expect(query).toMatchObject({status:'verified',profiles:entries})
    else expect(query).not.toHaveProperty('profiles')
    for(const profile of entries){
      checkProfile(profile,record,hash)
      expect(partProfile(asset,profile.partId,profile.id)).toMatchObject({...profile,sha256:expect.stringMatching(/^[0-9a-f]{64}$/)})
      const part=record.parts.find(p=>p.partId===profile.partId)!
      const eyes:XYZ[]=[part.anchor!.eye as XYZ,[1,0,0],[0,0,1],[0,1,0],[0,1,1],[1,1,0],[-1,0,0],[0,0,-1]]
      for(const point of Object.values(profile.anchors)){
        const seen=eyes.some(eye=>{
          const nearest=hit(part.path,point as XYZ,eye)
          return nearest&&Math.hypot(...nearest.map((v,i)=>v-point[i]))<1e-6
        })
        expect(seen,profile.id+' /anchors').toBe(true)
      }
    }
  }
})

it('rejects a stale version, altered seal, axis substitution and on-axis points',()=>{
  const record=partRecord(toaster)!,hash=partsDigest(record)
  const source=approved.find(row=>row.id===dial)!
  const check=(patch:object)=>checkProfile({...source,...patch},record,hash)
  for(const patch of [{axis:[1,0,0]},{id:'toaster-dial@2'},{anchors:{center:[0,0,0]}},{range:[NaN,0]}])
    expect(()=>check(patch)).toThrow('E_PROFILE_SCHEMA')
  for(const patch of [{modelHash:'0'.repeat(64)},{asset:toaster+'0'},{partsHash:'0'.repeat(64)}])
    expect(()=>check(patch)).toThrow('E_PROFILE_HASH')
  expect(()=>check({partId:'absent'})).toThrow('E_PROFILE_PART')
  expect(()=>check({anchors:{rim:[1,0,0]}})).toThrow('E_PROFILE_ANCHOR')
  expect(()=>check({range:[-200,0]})).toThrow('E_PROFILE_RANGE')
  const copy=partProfile(toaster,'dial',dial)!
  copy.anchors.rim![0]=42
  expect(partProfile(toaster,'dial',dial)!.anchors).toEqual(source.anchors)
})

it('binds a calibrated scale and its replay surface per instance and per role',()=>{
  const p=partProfile(toaster,'dial',dial)!,stops=p.stops!
  expect(stops.map(s=>s.value)).toEqual([5,4,3,2,1])
  const [min,max]=p.range
  const control:Control={id:'heat',type:'rotate',part:'set',min,max,initial:stops[2].q,stops,partProfile:dial}
  const placements=['a','b'].map(bind=>({bind,asset:toaster,partBindings:{set:'dial',button:'cancel'}}))
  const bodies=[{id:'a',controls:[control]},{id:'b',controls:[{...control,partProfile:undefined}]}]
  const check=(patch:Partial<Control>)=>checkControlBindings(placements,[{id:'a',controls:[{...control,...patch}]}])
  checkControlBindings(placements,bodies)
  for(const partProfile of ['toaster-dial@2','toaster-lever@1','radio-volume@1'])
    expect(()=>check({partProfile})).toThrow('/objects/0/controls/0/partProfile E_PART_PROFILE')
  expect(()=>check({max:0})).toThrow('max E_PROFILE_RANGE')
  expect(()=>check({stops:undefined})).toThrow('stops E_PROFILE_STOPS')
  expect(()=>check({stops:stops.map(({q,value})=>({q,value:6-value}))})).toThrow('stops E_PROFILE_STOPS')
  const step=(target:string,anchor:string)=>validatePartSteps({placements},[{target,part:'set',anchor}],'/steps',bodies)
  step('a','rim')
  step('b','center')
  expect(()=>step('b','rim')).toThrow('E_PART_ANCHOR /steps/0/anchor b/set')
  expect(()=>step('a','face')).toThrow('E_PART_ANCHOR')
  const view=(part:string)=>checkViewBindings(placements,[{id:'detail',label:'特写',zoom:1,focus:{object:'a',part}}])
  view('button')
  expect(()=>view('dial')).toThrow('/scene/orbit/views/0/focus/part E_PART_ROLE')
})

it.each([false,true])('offers working binary and calibrated repairs for a toggle with a scale, pinned action %s',pinned=>{
  const profile=approved.find(p=>p.stops&&p.anchors.face&&partRecord(p.asset)!.parts.some(part=>
    part.partId===p.partId&&part.supports.includes('toggle@1')&&part.supports.includes('rotate@1')))!
  const {asset,partId,range:[min,max]}=profile,stops=profile.stops!
  const {sha256,license,bytes,parts}=partRecord(asset)!
  const part=parts.find(p=>p.partId===partId)!
  const binary:Control={id:'mode',part:'source',type:'toggle',min,max,initial:min}
  const selected:Control={...binary,partProfile:profile.id}
  const requirement=pinned?'toggle@1':undefined
  function check(control:Control,anchor:string,action?:string){
    const level:Level={schemaVersion:1,id:'selector',revision:1,seed:5,
      scene:{template:'studio@1',gravity:[0,0,0],art:'art@1'},
      objects:[{id:'panel',prefab:'box@1',position:[0,0,0],physics:{type:'fixed'},controls:[control]}],
      zones:[],winCondition:{type:'at',target:'panel',position:[1,0,0],tolerance:0},onWin:[{type:'showSuccess'}]}
    const placements=[{asset,bind:'panel',position:[0,0,0],extent:1,yaw:0,pivot:'base',partBindings:{source:partId},
      ...(action?{partRequirements:{source:action}}:{})}]
    const art={schemaVersion:1,title:'档位',task:'选择',credit:'test',palette:{sky:'#abcdef',base:'#abcdef',accent:'#abcdef'},
      navigation:[{label:'A',revision:1}],placements,assets:withPartDigests(placements,[{id:asset,sha256,license,bytes}])}
    const point={target:'panel',part:'source',durationMs:0,timeoutMs:5000}
    const steps=control.type==='toggle'?[{...point,type:'click',anchor}]:
      [{...point,type:'down',anchor},{...point,type:'move',deltaView:[0,.1]},{...point,type:'up',deltaView:[0,.1]}]
    validate('Level',level)
    validateArt(art,level)
    validate('Solution',{schemaVersion:1,levelId:level.id,revision:1,seed:5,timeoutMs:10000,steps},level)
    validatePartSteps(art,steps,'/steps',level.objects)
  }
  const invalid:Control=pinned?{...selected,max:stops[1].q,map:[0,1],reverse:false}:selected
  let message=''
  try{check(invalid,'face',requirement)}catch(error){message=(error as Error).message}
  const path='Level /objects/0/controls/0/stops '
  expect(message).toContain(path+'E_PROFILE_STOPS ')
  const detail=JSON.parse(message.slice(message.indexOf('{')))
  expect(detail).toMatchObject({object:'panel',control:'mode',role:'source',asset,requested:'toggle@1',
    available:part.supports,range:part.joint!.range,next:'node tools/level.mjs author parts '+asset})
  for(const token of ['type=toggle','删除 partProfile 和 stops','anchor=center','type=rotate','gesture=axisDrag',
    'strict=true','min='+min,'max='+max,'initial','q','value','anchor=face'])expect(detail.reason).toContain(token)
  if(pinned){
    for(const token of ['partRequirements','source','rotate@1','map','reverse'])expect(detail.reason).toContain(token)
  }
  expect(()=>check({...selected,stops},'face',requirement)).toThrow(path+'E_CONFLICT')
  expect(()=>check({...selected,stops},'face',requirement)).toThrow(/toggle.*删除 partProfile 和 stops.*anchor=center.*author parts/)
  check(binary,'center',requirement)
  expect(()=>check(binary,'face',requirement)).toThrow('E_PART_ANCHOR')
  const calibrated:Control={...selected,type:'rotate',initial:stops[1].q,gesture:'axisDrag',strict:true,stops}
  check(calibrated,'face',pinned?'rotate@1':undefined)
  expect(()=>check(calibrated,'rim')).toThrow('E_PART_ANCHOR')
  expect(()=>check(calibrated,'face','toggle@1')).toThrow('type E_PART_MOTION')
})

it('keeps calibrated press and latch endpoints in signed metres',()=>{
  const check=(id:'lever'|'cancel',patch:Partial<Control>)=>{
    const partProfile='toaster-'+id+'@1'
    const [min,max]=approved.find(row=>row.id===partProfile)!.range
    const control:Control=id==='lever'
      ?{type:'slide',part:id,id,partProfile,min,max,initial:max,strict:true,gesture:'axisDrag',latch:{catchAt:.8,tripAt:.98,returnSteps:10}}
      :{type:'press',part:id,id,partProfile,min,max,initial:max,pressed:min}
    checkControlBindings([{bind:'a',asset:toaster,partBindings:{[id]:id}}],[{id:'a',controls:[{...control,...patch}]}])
  }
  check('lever',{})
  check('lever',{partProfile:undefined})
  check('cancel',{})
  expect(()=>check('lever',{initial:-.05949397385120392})).toThrow('initial E_PROFILE_REST')
  expect(()=>check('lever',{partProfile:undefined,initial:-.05949397385120392})).toThrow('initial E_PROFILE_REST')
  expect(()=>check('lever',{partProfile:undefined,initial:-.004,max:-.004})).toThrow('initial E_PROFILE_REST')
  expect(()=>check('lever',{min:-59.49})).toThrow('min E_PART_RANGE')
  expect(()=>check('cancel',{pressed:-.003})).toThrow('pressed E_PROFILE_PRESS')
  expect(()=>check('cancel',{initial:0})).toThrow('initial E_PROFILE_REST')
})

it('uses the approved key stroke for held and cancel keys even without an optional surface profile',()=>{
  const [min,max]=approved.find(row=>row.id==='toaster-cancel@1')!.range
  const [start,end]=approved.find(row=>row.id==='toaster-lever@1')!.range
  const button:Control={id:'b',part:'button',type:'press',min,max,initial:max,pressed:min}
  const lever:Control={id:'s',part:'lever',type:'slide',min:start,max:end,initial:end,gesture:'axisDrag',strict:true,
    latch:{catchAt:.8,tripAt:.98,returnSteps:6,cancelControl:'b'}}
  const placement={bind:'a',asset:toaster,partBindings:{button:'cancel',lever:'lever'}}
  for(const group of [true,false]){
    const verify=(c:Control)=>checkControlBindings([placement],[group?
      {id:'a',controls:[c],pressGroups:[{id:'hold',modes:[{key:'b',repeat:'release'}]}]}:
      {id:'a',controls:[c,lever]}])
    verify(button)
    expect(()=>verify({...button,initial:min,pressed:max})).toThrow('initial E_PROFILE_REST')
    expect(()=>verify({...button,pressed:min/2})).toThrow('pressed E_PROFILE_PRESS')
  }
  // Existing ungrouped, unprofiled momentary controls retain their interval.
  checkControlBindings([placement],[{id:'a',controls:[{...button,pressed:min/2}]}])
})
