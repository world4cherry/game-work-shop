// Independent control fixtures. Every input is assembled from the catalog in
// this checkout. No authored production content or saved state is required.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {validate} from '../../workshop/contracts/validate.ts'
import {validateArt} from '../../workshop/contracts/art.ts'
import {withPartDigests} from '../../workshop/contracts/parts.ts'

export const sha=b=>createHash('sha256').update(b).digest('hex')
const props={
  bell:['cozy-home/doorbell@1','d04429f29abb3d1a92d53770c2831d801ba33239912b6e0b432a4a035666bdff',200660,.365],
  spray:['cozy-home/spray-bottle@1','0797e877b464cafc3fa5ba068e31b164e52e62d762307c568ce51989680d709d',229960,.2707812488079071],
  oven:['cozy-home/oven@1','aad9c7b382c3e3b583514ee232a1105f0024b4caa0180b611ff2276569c507bf',758244,1.0449999570846558],
  radio:['nvidia-simready/appliance-radio-old-a01@1','32dc75e40b9ff90eff0e482da1fdd2c4c32ac9e9bdababed066b300195bcaa89',11164148,.5311499834060669]
}
const press=(part,min,max,initial,pressed)=>({
  type:'press',id:'push',part,version:1,min,max,initial,pressed,returnSteps:6})
const latch={type:'toggle',id:'latch',part:'bottom',version:1,min:0,max:.003,initial:0}
const base=(id,position,size,rotation,controls,move=false)=>({
  id,prefab:'box@1',position,size,rotation,controls,
  physics:move?{type:'dynamic',mass:1,lockRotation:true,translations:[true,false,true],damping:8}:{type:'fixed'},
  behaviors:move?[{type:'drag',plane:'XZ',version:1}]:[]})
export function fixture(id){
  const setups={
    q04:['按压与保持','测试门铃与扳机',[-1.14,-.10,-.56],[1.14,1.60,.56],12],
    oven:['铰链与玻璃','拖动烤箱把手',[ -1.15,-.10,-.8],[1.15,2.25,1.96],28],
    radio:['同机多控件','转动两侧旋钮，拖动前盖',[-.67,-.05,-.22],[.67,.62,.22],38]
  }
  const [title,task,min,max,pitch]=setups[id]
  const level={schemaVersion:1,id,revision:1,seed:7429,
    scene:{template:'studio@1',art:'art@1',gravity:[0,0,0],title,task,camera:'orthographic',
      framing:{profile:'parallel@1',min,max},
      orbit:{minPitch:pitch,maxPitch:pitch,minZoom:.8,maxZoom:1.6,yawLimit:55}},
    objects:[],zones:[],winCondition:{type:'compare',target:'win',property:'on',op:'==',value:true},
    onWin:[{type:'showSuccess',message:'试验结束'}]}
  const art={schemaVersion:1,title,task,credit:id==='radio'?'NVIDIA · CC BY 4.0':'Grab3D · CC0',
    palette:{sky:'#F7F1E7',base:'#BFDFDE',accent:'#205E6E'},navigation:[{revision:1,label:title}],
    placements:[],assets:[],models:[]}
  function add(name,object,scale,bindings){
    const [asset,sha256,bytes,size]=props[name]
    const partRequirements=Object.fromEntries(object.controls.map(c=>[c.part,c.type+'@1']))
    level.objects.push(object)
    art.placements.push({bind:object.id,asset,position:[0,0,0],pivot:'center',extent:size*scale,yaw:0,
      partBindings:bindings,partRequirements})
    if(!art.assets.some(e=>e.id===asset))art.assets.push({id:asset,sha256,bytes,
      license:name==='radio'?'CC-BY-4.0':'CC0-1.0'})
  }
  if(id==='q04'){
    const bindings={top:'upper',bottom:'lower'}
    const controls=()=>[press('top',0,.003,0,.003),{...latch}]
    add('bell',base('left',[-.63,.743,0],[.86,1.46,.558],[0,0,0],controls(),true),4,bindings)
    add('bell',base('right',[.14,.78,0],[.215,.365,.14],[0,0,90],controls()),1,bindings)
    add('spray',base('spray',[.7,.8,0],[.395,1.3,.575],[0,15,0],[press('trigger',0,12,0,12)]),4.8,{trigger:'trigger'})
  }
  if(id==='oven')add('oven',base('case',[0,1.045,0],[1.216,2.09,1.384],[0,-14,0],
    [{type:'hinge',version:1,id:'swing',part:'front',min:0,max:90,initial:0,travel:.24,gesture:'horizontalDrag'}]),
    2,{front:'door'})
  if(id==='radio'){
    const low=-.008315280079841614,high=.00045572221279144287
    add('radio',base('set',[0,.265,0],[1.0623,.52742,.2724],[0,0,0],[
      press('key',low,high,high,low),
      {type:'rotate',id:'coarse',part:'a',version:1,min:-120,max:120,initial:0,
        gesture:'horizontalDrag',travel:.24,steps:8,map:[0,100],reverse:true},
      {type:'rotate',id:'fine',part:'b',version:1,min:-360,max:360,initial:0,
        gesture:'arcDrag',map:[-360,360]},
      {type:'slide',id:'tray',part:'panel',version:1,min:0,max:.018670998513698578,
        initial:0,gesture:'axisDrag',travel:.16,map:[0,1]}
    ]),2,{key:'button4',a:'knob2',b:'knob6',panel:'door'})
  }
  const p=id==='q04'?[.12,.16,.01]:id==='radio'?[.60,.10,.12]:[.96,.26,.6]
  const win={id:'win',prefab:'box@1',color:'#2577BF',position:p,size:[.09,.09,.09],
    physics:{type:'fixed'},behaviors:[{type:'click',action:'toggle'}]}
  level.objects.push(win)
  art.models.push({bind:'win',parts:[{shape:'box',at:[0,0,0],size:win.size,color:win.color}]})
  return {art,level}
}

export function install(root,{level,art}){
  validate('Level',level)
  art.assets=withPartDigests(art.placements,art.assets)
  validateArt(art,level)
  const levels=resolve(root,'levels'),dir=join(levels,level.id,'1'),models=resolve(root,'models')
  mkdirSync(dir,{recursive:true})
  mkdirSync(models,{recursive:true})
  for(const {sha256,bytes} of art.assets){
    const data=readFileSync(resolve(import.meta.dirname,'../../art-review/catalog/objects',sha256+'.glb'))
    assert.equal(sha(data),sha256)
    assert.equal(data.length,bytes)
    const target=join(models,sha256+'.glb')
    if(!existsSync(target))writeFileSync(target,data,{flag:'wx'})
    assert.equal(sha(readFileSync(target)),sha256)
  }
  for(const [name,item] of Object.entries({level,art}))
    writeFileSync(join(dir,name+'.json'),JSON.stringify(item,null,2)+'\n',{flag:'wx'})
  return levels
}
