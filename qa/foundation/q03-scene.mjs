// Q03 is an isolated, non-deployable input fixture. No cached delivery is read.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {validate} from '../../workshop/contracts/validate.ts'
import {validateArt} from '../../workshop/contracts/art.ts'
import {withPartDigests} from '../../workshop/contracts/parts.ts'

export const bell={id:'cozy-home/doorbell@1',sha256:'d04429f29abb3d1a92d53770c2831d801ba33239912b6e0b432a4a035666bdff',
  license:'CC0-1.0',bytes:200660}
export const roles={top:'upper',bottom:'lower'}
export const shield={shape:'box',at:[-.493,.708,.405],size:[.26,.202,.035],color:'#B33C2D'}
export const glb=readFileSync(resolve(import.meta.dirname,'../../art-review/catalog/objects',bell.sha256+'.glb'))
export const sha=b=>createHash('sha256').update(b).digest('hex')
assert.equal(sha(glb),bell.sha256)
assert.equal(glb.length,bell.bytes)

export function installQ03(root,{id='q03',revision=1,blocked=false,perspective=false}={}){
  const title='双门铃输入校验',task='拖动外框或按两个按钮，蓝色方块结束测试。'
  const panel=(id,x,yaw)=>({id,prefab:'box@1',position:[x,.74,0],size:[.872,1.48,.566],rotation:[0,yaw,0],
    physics:{type:'dynamic',lockRotation:true,translations:[true,false,true],mass:1,damping:8},
    behaviors:[{type:'drag',plane:'XZ',version:1}]})
  const win={id:'win',prefab:'box@1',position:[0,.29,.18],size:[.173,.173,.173],color:'#357BDF',
    physics:{type:'fixed'},behaviors:[{type:'click',action:'toggle'}]}
  const level={schemaVersion:1,id,revision,seed:7371,
    scene:{template:'studio@1',title,task,art:'art@1',gravity:[0,0,0],
      camera:perspective?'perspective':'orthographic',
      framing:{profile:perspective?'mild@1':'parallel@1',min:[-1.22,-.08,-.55],max:[1.22,1.57,.55]},
      orbit:{minPitch:6,maxPitch:12,minZoom:.8,maxZoom:1.6,yawLimit:55}},
    objects:[panel('left',-.59,0),panel('right',.59,-14),win],zones:[],
    winCondition:{type:'compare',target:'win',property:'on',op:'==',value:true},
    onWin:[{type:'showSuccess',message:'目标已命中'}]}
  const placements=['left','right'].map(bind=>({bind,asset:bell.id,position:[0,0,0],pivot:'center',extent:1.48,yaw:0,
    partBindings:{...roles},partRequirements:{top:'press@1',bottom:'press@1'}}))
  const art={schemaVersion:1,title,task,credit:'Grab3D · Cozy Home',
    palette:{sky:'#F6EFE7',base:'#BFDFDE',accent:'#205E6E'},navigation:[{revision,label:title}],
    placements,assets:withPartDigests(placements,[bell]),
    models:[{bind:win.id,parts:[{shape:'box',at:[0,0,0],size:win.size,color:win.color}]},
      ...(blocked?[{parts:[structuredClone(shield)]}]:[])]}
  validate('Level',level)
  validateArt(art,level)
  const levels=resolve(root,'levels'),dir=join(levels,id,String(revision))
  const models=resolve(root,'models'),model=join(models,bell.sha256+'.glb')
  mkdirSync(dir,{recursive:true})
  mkdirSync(models,{recursive:true})
  if(!existsSync(model))writeFileSync(model,glb,{flag:'wx'})
  assert.equal(sha(readFileSync(model)),bell.sha256)
  for(const [name,doc] of Object.entries({level,art}))
    writeFileSync(join(dir,name+'.json'),JSON.stringify(doc,null,2)+'\n',{flag:'wx'})
  return {level,art,levels,dir}
}
