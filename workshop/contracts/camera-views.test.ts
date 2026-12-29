import {expect,it} from 'vitest'
import {readFileSync} from 'node:fs'
import {validateArt} from './art'
import {withPartDigests} from './parts'
import type {Level} from '../engine/types'
import {capabilityReferences,validate} from './validate'

function scene():Level{
  return {
    schemaVersion:1,id:'inspection',revision:1,seed:5,
    scene:{template:'studio@1',gravity:[0,0,0],art:'art@1',orbit:{
      minPitch:15,maxPitch:78,yawLimit:135,minZoom:.8,maxZoom:4,pan:{limit:1.2},
      views:[
        {id:'detail',label:'看部件',zoom:4,focus:{object:'station',part:'lever'}},
        {id:'panel',label:'看面板',zoom:2,focus:{object:'station'},yaw:-135,pitch:15},
        {id:'overview',label:'看全桌',zoom:.8,center:[0,.4,0],yaw:135,pitch:78}
      ]
    }},
    objects:[{id:'station',prefab:'box@1',position:[0,0,0],physics:{type:'fixed'},
      controls:[{type:'rotate',id:'choice',part:'lever',min:-90,max:90,initial:0,partProfile:'selector@1'}]}],
    zones:[],winCondition:{type:'at',target:'station',position:[1,0,0],tolerance:.1},
    onWin:[{type:'showSuccess'}]
  }
}
type Orbit=NonNullable<Level['scene']['orbit']>
const step={durationMs:0,timeoutMs:1000}
const click={...step,type:'click'}
const view=(view:string)=>({...click,view})
const press={...step,type:'down',target:'station',part:'lever'}
const at=(type:string,x:number)=>({...step,type,x,y:30})
function documents(data:Level,steps:object[],error?:string){
  const id={schemaVersion:1,levelId:data.id,revision:data.revision,seed:data.seed}
  const both={
    Solution:{...id,steps,timeoutMs:20000},
    Acceptance:{...id,cases:[{id:'trial',source:'author',initial:'reset',observeMs:200,steps,
      expected:{raw:{'controls/station/choice/q':0},tolerance:0,settlements:0}}]}
  }
  for(const [protocol,input] of Object.entries(both)){
    const run=()=>validate(protocol,input,data)
    if(error)expect(run).toThrow(error)
    else run()
  }
}

it('accepts bounded pan, named focus, angled views and a single return with both projections',()=>{
  for(const camera of ['orthographic','perspective'] as const){
    const data=scene()
    data.scene.camera=camera
    const before=structuredClone(data)
    documents(data,[
      view('pan'),at('down',10),at('move',110),at('up',110),view('pan'),
      view('detail'),view('panel'),view('overview'),view('back'),view('detail'),view('reset'),
      {...press,anchor:'rim'},{...press,type:'move',deltaView:[.1,.2]},{...press,type:'up',deltaView:[.1,.2]},
      {...press,type:'click',anchor:'face'}
    ])
    expect(data).toEqual(before)
    expect(capabilityReferences(data).find(r=>r.ref==='orbit@1')?.paths).toEqual(['/scene/orbit'])
  }
})

it.each<[string,(o:Orbit)=>void,string]>([
  ['zero pan',o=>o.pan!.limit=0,'pan/limit'],
  ['unbounded pan',o=>o.pan!.limit=Infinity,'pan/limit'],
  ['too far',o=>o.pan!.limit=31,'pan/limit'],
  ['duplicate id',o=>o.views![1].id='detail','views/1/id E_DUPLICATE'],
  ['reserved name',o=>o.views![0].id='reset','views/0/id E_CONFLICT'],
  ['empty title',o=>o.views![0].label='   ','views/0/label E_REQUIRED'],
  ['missing object',o=>o.views![0].focus!.object='elsewhere','views/0/focus/object E_REF'],
  ['two targets',o=>o.views![1].center=[1,1,1],'views/1'],
  ['no target',o=>delete o.views![0].focus,'views/0'],
  ['missing pitch',o=>delete o.views![1].pitch,'views/1/pitch'],
  ['no fixed angles',o=>{delete o.views![2].yaw;delete o.views![2].pitch},'views/2'],
  ['outside play area',o=>o.views![2].center=[4.1,0,0],'views/2/center/0'],
  ['restricted zoom',o=>o.views![0].zoom=4.01,'views/0/zoom E_RANGE'],
  ['restricted pitch',o=>o.views![1].pitch=14.9,'views/1/pitch E_RANGE'],
  ['restricted yaw',o=>o.views![1].yaw=-135.1,'views/1/yaw E_RANGE'],
  ['default zoom',o=>delete o.maxZoom,'views/0/zoom E_RANGE']
])('validates the view domain: %s',(_,change,field)=>{
  const data=scene()
  change(data.scene.orbit!)
  expect(()=>validate('Level',data)).toThrow('/scene/orbit/'+field)
})

it('allows an object focus without art but a part requires an art owner',()=>{
  const data=scene()
  delete data.objects[0].controls
  delete data.scene.art
  expect(()=>validate('Level',data)).toThrow('/views/0/focus/part E_PART_OWNER')
  delete data.scene.orbit!.views![0].focus!.part
  validate('Level',data)
})

it.each<[string,object[],string]>([
  ['unknown id',[view('unlisted')],'0/view E_REF'],
  ['no saved view',[view('back')],'0/view E_SEQUENCE'],
  ['second back',[view('detail'),view('panel'),view('back'),view('back')],'3/view E_SEQUENCE'],
  ['expired return',[view('detail'),view('reset'),view('back')],'2/view E_SEQUENCE'],
  ['mid-grip',[press,view('detail'),at('up',200)],'1/view E_SEQUENCE'],
  ['repeat button',[view('detail'),{...click,repeat:true}],'1/repeat E_SEQUENCE'],
  ['stale click',[at('click',50),view('detail'),{...click,repeat:true}],'2/repeat E_SEQUENCE'],
  ['mixed target',[{...view('panel'),target:'station'}],'/steps/0'],
  ['button as down',[{...view('detail'),type:'down'},at('up',200)],'/steps/0'],
  ['button as wait',[{...view('detail'),type:'wait'}],'/steps/0'],
  ['direct pose',[{...view('detail'),yaw:40}],'/steps/0/yaw'],
  ['unknown point',[{...press,type:'click',anchor:'rear'}],'/steps/0/anchor'],
  ['control id as role',[{...press,type:'click',anchor:'rim',part:'choice'}],'0/anchor E_PART_ANCHOR']
])('rejects ambiguous solution and acceptance inputs: %s',(_,steps,error)=>{
  documents(scene(),steps,error)
})

it('distinguishes the old center, versioned surface points and camera actions in partial configurations',()=>{
  const data=scene()
  delete data.objects[0].controls![0].partProfile
  documents(data,[{...press,type:'click',anchor:'center'}])
  documents(data,[{...press,type:'click',anchor:'rim'}],'0/anchor E_PART_ANCHOR')
  delete data.scene.orbit!.pan
  documents(data,[view('pan')],'0/view E_REF')
  documents(data,[view('detail'),view('reset')])
  data.scene.orbit={pan:{limit:30}}
  documents(data,[view('pan'),view('reset')])
  documents(data,[view('back')],'0/view E_REF')
  data.scene.orbit={}
  documents(data,[view('reset')],'0/view E_REF')
  delete data.scene.orbit
  documents(data,[view('detail')],'0/view E_REF')
})

it('applies closed default orbit limits to presets without injecting them into the level',()=>{
  const data=scene()
  const views=[
    {id:'low',label:'低位',focus:{object:'station'},yaw:-180,pitch:25,zoom:.75},
    {id:'high',label:'高位',focus:{object:'station'},yaw:180,pitch:85,zoom:1.8}
  ]
  data.scene.orbit={views}
  documents(data,[view('low'),view('high'),view('back')])
  expect(Object.keys(data.scene.orbit)).toEqual(['views'])
  for(const [i,pitch] of [[0,24.99],[1,85.01]]){
    const old=views[i].pitch
    views[i].pitch=pitch
    expect(()=>validate('Level',data)).toThrow('/views/'+i+'/pitch E_RANGE')
    views[i].pitch=old
  }
  views[0].zoom=.749
  expect(()=>validate('Level',data)).toThrow('/views/0/zoom E_RANGE')
})

it('honours the full named view capacity and reserves all three button ids',()=>{
  const data=scene()
  const views=Array.from({length:128},(_,i)=>({id:'v'+i,label:'视图'+i,zoom:1,focus:{object:'station'}}))
  data.scene.orbit={views}
  documents(data,[view('v127'),view('back')])
  views.push({...views[0],id:'v128'})
  expect(()=>validate('Level',data)).toThrow('/scene/orbit/views E_MAXITEMS')
  views.pop()
  for(const id of ['back','pan','reset']){
    views[127].id=id
    expect(()=>validate('Level',data)).toThrow('/views/127/id E_CONFLICT')
  }
  data.scene.orbit.views=[]
  expect(()=>validate('Level',data)).toThrow('/scene/orbit/views E_MINITEMS')
})

it('validates initial framing independently of the named preset centre for each compatible lens',()=>{
  for(const profile of ['parallel@1','mild@1','natural@1'] as const){
    const data=scene()
    data.scene.camera=profile==='parallel@1'?'orthographic':'perspective'
    data.scene.framing={profile,min:[-1,0,-1],max:[1,1,1]}
    data.scene.orbit!.views![2].center=[-4,10,3.5]
    documents(data,[view('panel'),view('overview'),view('pan'),view('back')])
    data.scene.orbit!.center=[2,.4,0]
    expect(()=>validate('Level',data)).toThrow('/scene/framing/max/0 E_RANGE')
  }
})

it('rejects all target and offset fields on a camera button at the offending step',()=>{
  const mixed={target:'station',part:'lever',anchor:'rim',deltaView:[.1,.1],world:[0,0,0],x:3,y:4,repeat:true}
  for(const [key,value] of Object.entries(mixed))
    documents(scene(),[{...view('detail'),[key]:value}],'/steps/0/'+key+' E_ADDITIONALPROPERTIES')
})

it('leaves the saved pose intact across pan and invalidates a stale repeat on every camera command',()=>{
  const data=scene()
  documents(data,[view('pan'),view('back')],'1/view E_SEQUENCE')
  documents(data,[view('detail'),view('pan'),view('back'),at('click',40),{...click,repeat:true}])
  for(const id of ['pan','back','reset']){
    documents(data,[view('detail'),at('click',40),view(id),{...click,repeat:true}],'3/repeat E_SEQUENCE')
    documents(data,[view('detail'),at('down',40),{...step,type:'wait'},view(id),at('up',40)],'3/view E_SEQUENCE')
  }
})

it('starts each acceptance case with its own empty return slot',()=>{
  const data=scene()
  const row={source:'author',initial:'reset',observeMs:100,expected:{raw:{moves:0},tolerance:0,settlements:0}}
  const input={schemaVersion:1,levelId:data.id,revision:data.revision,seed:data.seed,cases:[
    {...row,id:'enter',steps:[view('panel')]},{...row,id:'fresh',steps:[view('back')]}
  ]}
  expect(()=>validate('Acceptance',input,data)).toThrow('/cases/1/steps/0/view E_SEQUENCE')
  input.cases[1].steps.unshift(view('detail'))
  validate('Acceptance',input,data)
})

it('keeps the legacy zoom ceiling without named views, including pan alone',()=>{
  const data=scene()
  for(const config of [{},{pan:{limit:1}}]){
    data.scene.orbit={...config,maxZoom:5}
    validate('Level',data)
    for(const maxZoom of [5.001,9]){
      data.scene.orbit.maxZoom=maxZoom
      expect(()=>validate('Level',data)).toThrow(/\/scene\/orbit\/maxZoom E_MAXIMUM: .*5$/)
    }
  }
  data.scene.orbit={views:[],maxZoom:8}
  expect(()=>validate('Level',data)).toThrow('/scene/orbit/views E_MINITEMS')
})

it('allows a higher explicit zoom ceiling for named views with or without pan and framing',()=>{
  const data=scene()
  const orbit=data.scene.orbit!
  orbit.maxZoom=8
  for(const v of orbit.views!)v.zoom=8
  documents(data,[view('detail'),view('panel'),view('overview'),view('back')])
  delete orbit.pan
  data.scene.camera='perspective'
  data.scene.framing={profile:'natural@1',min:[-1,0,-1],max:[1,1,1]}
  documents(data,[view('detail'),view('reset')])
  orbit.maxZoom=8.001
  expect(()=>validate('Level',data)).toThrow('/scene/orbit/maxZoom E_MAXIMUM')
  orbit.maxZoom=8
  orbit.views![2].zoom=8.001
  expect(()=>validate('Level',data)).toThrow('/scene/orbit/views/2/zoom E_MAXIMUM')
})

it('still enforces the configured or default zoom ceiling and the old minimum zoom bounds',()=>{
  const data=scene()
  const orbit=data.scene.orbit!
  for(const v of orbit.views!)v.zoom=6.5
  delete orbit.maxZoom
  expect(()=>validate('Level',data)).toThrow('/scene/orbit/views/0/zoom E_RANGE')
  orbit.maxZoom=6.5
  orbit.minZoom=5
  validate('Level',data)
  orbit.minZoom=5.001
  expect(()=>validate('Level',data)).toThrow('/scene/orbit/minZoom E_MAXIMUM')
  orbit.minZoom=5
  for(const zoom of [4.999,6.501]){
    orbit.views![1].zoom=zoom
    expect(()=>validate('Level',data)).toThrow('/scene/orbit/views/1/zoom E_RANGE')
  }
})

// Camera targets must resolve against the instance that owns the visual.
const radio='nvidia-simready/appliance-radio-old-a01@1'
function art(id:string,partBindings:Record<string,string>){
  const catalog=JSON.parse(readFileSync('../art-review/catalog/assets.json','utf8'))
  const {sha256,license,bytes}=catalog.assets.find((a:{id:string})=>a.id===id)
  const placements=[{asset:id,bind:'unit',extent:.3,position:[0,0,0],yaw:0,pivot:'center',partBindings}]
  return {schemaVersion:1,title:'测试',task:'查看',credit:'测试',palette:{sky:'#ffffff',base:'#eeeeee',accent:'#000000'},
    navigation:[{label:'测试',revision:1}],placements,assets:withPartDigests(placements,[{id,sha256,license,bytes}])}
}

it('requires an art focus to have a visual, allowing both bound placements and procedural models',()=>{
  const data=art(radio,{play:'button4'})
  const objects=[{id:'unit'},{id:'other'}]
  const views=objects.map(({id})=>({id,label:id,zoom:1,focus:{object:id}}))
  const scene={orbit:{views}}
  validateArt(data,{objects})
  const procedural={bind:'other',parts:[{shape:'box',at:[0,0,0],size:[1,1,1],color:'#e9e9e9'}]}
  validateArt({...data,models:[procedural]},{objects,scene})
  validateArt({...data,placements:[...data.placements,{...data.placements[0],bind:'other'}]},{objects,scene})
  expect(()=>validateArt(data,{objects,scene})).toThrow('/scene/orbit/views/1/focus/object E_REF other')
})
it('resolves a view role on its exact instance without requiring a control or borrowing a sibling role',()=>{
  const data=art(radio,{play:'button4'})
  data.placements.push({...data.placements[0],bind:'other',partBindings:{pause:'button1'}})
  const objects=[{id:'unit'},{id:'other'}]
  const focus={object:'other',part:'pause'}
  const scene={orbit:{views:[{id:'detail',label:'观察',zoom:1.2,focus}]}}
  validateArt(data,{objects,scene})
  focus.part='play'
  expect(()=>validateArt(data,{objects,scene})).toThrow('/scene/orbit/views/0/focus/part E_PART_ROLE other/play')
})
