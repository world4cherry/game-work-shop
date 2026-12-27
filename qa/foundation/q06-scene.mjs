// V13–V15. This fixture is built entirely from reviewed meshes on this checkout.
// The second page has no signal outputs and is used to check same-tab teardown.
import {install,sha} from './q04-q05-scene.mjs'
import {withPartDigests} from '../../workshop/contracts/parts.ts'
import {validate} from '../../workshop/contracts/validate.ts'
import {validateArt} from '../../workshop/contracts/art.ts'
import assert from 'node:assert/strict'
export {sha}

const bell={id:'cozy-home/doorbell@1',sha256:'d04429f29abb3d1a92d53770c2831d801ba33239912b6e0b432a4a035666bdff',license:'CC0-1.0',bytes:200660}
const oven={id:'cozy-home/oven@1',sha256:'aad9c7b382c3e3b583514ee232a1105f0024b4caa0180b611ff2276569c507bf',license:'CC0-1.0',bytes:758244}
const push=(id,part)=>({type:'press',id,part,version:1,min:0,max:.003,initial:0,pressed:.003,returnSteps:6})
const panel=(id,x,controls)=>({id,prefab:'box@1',position:[x,.766,0],size:[.86,1.46,.558],
  physics:{type:'fixed'},behaviors:[],controls})
const lamp='#1FDE88'
export function fixture(id='q06'){
  const title=id==='q06'?'双键调节台':'无输出对照'
  const task='左上开关，右上加两档，稳定一秒后按左下确认。'
  const level={schemaVersion:1,id,revision:1,seed:8639,
    scene:{template:'studio@1',art:'art@1',title,task,camera:'orthographic',gravity:[0,0,0],
      framing:{profile:'parallel@1',min:[-1.52,-.08,-.55],max:[1.52,1.61,1.34]},
      orbit:{minPitch:12,maxPitch:12,minZoom:.8,maxZoom:1.6,yawLimit:55}},
    objects:[
      panel('left',-1,[{id:'power',part:'top',type:'toggle',version:1,min:0,max:.003,initial:0},push('confirm','bottom')]),
      panel('right',1,[push('more','top'),push('spare','bottom')]),
      {id:'center',prefab:'box@1',position:[0,.78375,0],size:[.912,1.5675,1.038],
        physics:{type:'fixed'},behaviors:[],controls:[{id:'gate',part:'front',type:'hinge',
          version:1,min:0,max:90,initial:0,driver:'link'}]}],
    zones:[],
    signals:[
      {id:'powerOn',kind:'input',object:'left',control:'power',property:'on'},
      {id:'steps',kind:'counter',initial:0,min:0,max:2,unit:'count'},
      {id:'ratio',kind:'map',sources:['steps'],range:[0,2],map:[0,1],unit:'1'},
      {id:'zero',kind:'constant',initial:0,unit:'1'},
      {id:'level',kind:'select',sources:['powerOn','ratio','zero']},
      {id:'full',kind:'between',sources:['level'],range:[1,1]},
      {id:'ready',kind:'stable',sources:['full'],seconds:1,released:[{object:'right',control:'more'}]},
      {id:'confirmed',kind:'flag',initial:false}],
    links:[
      {type:'link',version:1,on:{object:'right',control:'more',event:'activate'},op:'increment',by:1,write:'steps'},
      {type:'link',version:1,on:{object:'left',control:'confirm',event:'activate'},op:'set',write:'confirmed',when:'ready'},
      {type:'link',version:1,source:'level',target:{object:'center',control:'gate'},op:'drive'}],
    outputs:[
      {type:'indicator',mode:'lamp',source:'level',object:'left',control:'power',color:lamp,range:[0,1]},
      {type:'indicator',mode:'progress',source:'level',label:'开度',range:[0,1]},
      {type:'indicator',mode:'text',source:'ready',label:'就绪'},
      {type:'signalAudio',mode:'gain',source:'level',label:'音量',range:[0,1]},
      {type:'signalAudio',mode:'noise',source:'powerOn',label:'底噪'}],
    winCondition:{type:'state',source:'confirmed',op:'==',value:true},
    onWin:[{type:'showSuccess',message:'确认完成'}]}
  if(id!=='q06')delete level.outputs
  const art={schemaVersion:1,title,task,credit:'Grab3D · CC0',
    palette:{sky:'#F7F1E7',base:'#BFDFDE',accent:'#205E6E'},
    navigation:[{id:'q06',revision:1,label:'调节台'},{id:'idle',revision:1,label:'对照台'}],
    placements:level.objects.map(o=>({
      asset:o.id==='center'?oven.id:bell.id,bind:o.id,position:[0,0,0],pivot:'center',
      extent:o.id==='center'?1.0449999570846558*1.5:1.46,yaw:0,
      partBindings:o.id==='center'?{front:'door'}:{top:'upper',bottom:'lower'},
      partRequirements:Object.fromEntries(o.controls.map(c=>[c.part,c.type+'@1']))})),
    assets:[bell,oven]}
  art.assets=withPartDigests(art.placements,art.assets)
  return {level,art}
}
export function installQ06(out){
  const path=install(out,fixture())
  assert.equal(install(out,fixture('idle')),path)
  return path
}
export function negativeConfigs(){
  const cases=[
    ['unit',l=>l.signals[3].unit='m',/signals\/4.*E_UNIT/],
    ['cycle',l=>l.signals[2].sources=['level'],/signals\/.*E_CYCLE/],
    ['writer',l=>l.links.push({...l.links[2],source:'ratio'}),/links\/3.*E_CONFLICT/],
    ['role',(l,a)=>delete a.placements[0].partBindings.top,/placements\/0\/partRequirements\/top E_PART_ROLE/],
    ['unknown-version',l=>l.objects[0].controls[0].version=99,/objects\/0\/controls\/0\/version E_CONST/],
    ['not-installed',l=>{l.winCondition={type:'predicate',id:'missingLamp',version:1,target:'left',params:{}}},
      /winCondition\/id E_CAPABILITY.*missingLamp@1/]]
  return cases.map(([name,inject,pattern])=>{
    const {level,art}=fixture()
    inject(level,art)
    let error
    try{validate('Level',level);validateArt(art,level)}catch(e){error=e.message}
    assert.match(error,pattern,name+' '+error)
    return {name,error}
  })
}

const act=(target,part,durationMs=100)=>({type:'click',target,part,durationMs,timeoutMs:1600})
const power=()=>act('left','top'),add=()=>act('right','top'),confirm=(ms)=>act('left','bottom',ms)
const wait=durationMs=>({type:'wait',durationMs,timeoutMs:2000})
// 3 CT units/ms, 50 units/tick. At 984 ms only 59 complete ticks have occurred.
// The 400 ms press spans readiness. It must not acquire eligibility retroactively.
export function scenario(solve){
  const steps=[power(),wait(150),add(),wait(150),add(),wait(500),power(),wait(150),power(),wait(984),
    confirm(400),wait(166)]
  if(solve)steps.push(power(),wait(150),power(),wait(1000),confirm(100))
  return {id:solve?'on-time':'held-early',kind:solve?'solution':'author',observeMs:300,timeoutMs:9000,steps}
}
