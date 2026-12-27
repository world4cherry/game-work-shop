// Q01. Test-only numeric inputs. No authored art, navigation, solutions or stored levels.
import type {Level,XYZ} from './world'
function scene(id:string,objects:unknown[],winCondition:unknown,zones:unknown[]=[]):Level{
  return {schemaVersion:1,id,revision:1,seed:42,scene:{
    title:'几何实验',task:'观察几何边界',template:'studio@1',gravity:[0,-9.81,0],camera:'orthographic'
  },objects,zones,winCondition,onWin:[{type:'showSuccess'}]} as Level
}
const fixed=(id:string,position:XYZ,size:XYZ)=>({id,position,size,prefab:'box@1',physics:{type:'fixed'}})
const floor=()=>fixed('support',[0,-.12,0],[8,.24,7])
function hold(tag:string,...checks:unknown[]){
  return {type:'hold',seconds:.5,child:{type:'all',children:[
    {type:'targetsValid',tag,requirePresent:true},{type:'allReleased',tag},...checks
  ]}}
}
export function movingPair(scale=1){
  return scene('motion',[-1,1].map(side=>({
    id:side<0?'fly-left':'fly-right',tags:['fly'],prefab:'box@1',size:[.32*scale,.23*scale,.22*scale],
    position:[side*1.65,side<0?.7:1.74,side*1.35],physics:{type:'kinematic'},
    behaviors:[{type:'wander',min:side<0?[-3.12,.55,-1.5]:[-.9,1.61,-1.9],
      max:side<0?[.7,.78,1.9]:[3.12,1.86,1.8],speed:side<0?3.35:4.1,lastSpeed:5.1},
      {type:'click',action:'eliminate'}]
  })),{type:'eliminated',tag:'fly',op:'==',value:2})
}
function clear(objects:unknown[],depth:number){
  return scene('clearance',objects,hold('obstacle',{type:'countInZone',tag:'obstacle',zone:'track',op:'==',value:0}),
    [{id:'track',shape:'box',center:[0,1,0],size:[8,4,depth]}])
}
export function lanes(){
  return clear([0,1,2,3].map(i=>({
    id:'lane-'+i,tags:[i===3?'cross':'obstacle'],prefab:'box@1',
    position:i===3?[0,.4,-1]:[(i-1)*2,.4,0],size:[.8,.4,i===3?.8:1],
    physics:{type:'kinematic',translations:[i===3,false,i!==3]},
    behaviors:[{type:'drag',plane:'XZ',rail:i===3?[-3,3,1]:[-2,2,1]}]
  })),1.2)
}
export function roll(){
  return clear([...[-2,0,2].map((x,i)=>({
    id:'body-'+i,tags:['obstacle'],prefab:'ball@1',position:[x,.575,0],size:[1.15,1.15,1.15],
    physics:{type:'dynamic',mass:1,damping:0,angularDamping:0,lockRotation:false},
    behaviors:[{type:'drag',plane:'XZ'}]
  })),floor()],2.2)
}
function piece(id:string,tag:string,position:XYZ,size:XYZ,mass:number,carryHeight:number,extra={},actions:unknown[]=[]){
  return {id,tags:['supplies',tag],prefab:'box@1',position,size,
    physics:{type:'dynamic',mass,material:'paper',pushable:true,restitution:.02,damping:3,friction:.55,
      lockRotation:false,angularDamping:4.5,...extra},
    behaviors:[{type:'drag',plane:'XZ',gesture:'pushLift',carryHeight,canPush:true,maxPushForce:mass*24,
      releaseSpeed:0,liftMode:'vertical'},...actions]}
}
const snap=(position:XYZ,options={})=>({type:'snap',position,rotation:[0,0,0],radius:.94,lock:true,heightTolerance:1,...options})
const angles=(target:string,axes=['x','y','z'])=>axes.map(axis=>({type:'angle',target,axis,value:0,tolerance:10}))
const at=(target:string,position:XYZ,tolerance=.06)=>({type:'at',target,position,tolerance})
export function anchor(dynamic=true){
  const end:XYZ=[-2.85,.11,-2]
  const o=piece('book-red','block',[0,.11,0],[1,.22,.8],.42,.65,{},[snap(end)])
  return scene('anchor',[dynamic?o:{...o,physics:{type:'kinematic'},behaviors:[{type:'drag',plane:'XZ'},snap(end)]}],
    hold('supplies',at(o.id,end),...angles(o.id)))
}
export function barrier(){
  return scene('barrier',[piece('log','bar',[2,.43,-1],[.86,1.3,.86],.5,.76,
    {collider:{shape:'cylinder',size:[.86,1.3,.86]}}),floor(),fixed('wall',[2,1,.55],[3,2,.25])],
    hold('supplies',at('log',[2,.43,2.5])))
}
export function gauges(wall=true){
  const blocks=['red','green','blue'].map((name,i)=>piece('book-'+name,'book',[-3+1.6*i,.11,.4*i],
    [1.35,.22,1.25],.42,.65))
  const checks:unknown[]=[{type:'still',tag:'supplies',linear:.05,angular:.1}]
  const rods=['gold','plum'].map((name,i)=>{
    const id='pen-'+name,size:XYZ=[.22,1.94,.22],end:XYZ=[2.5+i*.5,1.15,-2]
    checks.push(at(id,end),...angles(id))
    return {...piece(id,'pen',[.85+i*2.1,.11,2.5],size,.075,2.3,{collider:{shape:'cylinder',size}},
      [snap(end,{radius:1.32,viaTop:true,heightTolerance:1.55,aimHeight:.979})]),rotation:[90,0,60]}
  })
  const end:XYZ=[2.7,.55,.35]
  const cylinder=piece('mug','composite',[-1,.47,2.7],[1.28,.94,1.28],.58,1.1,{parts:[
    {shape:'cylinder',size:[1.28,.94,1.28],offset:[0,0,0]},
    ...[.2,0,-.2].map(y=>({shape:'box',size:[.2,.18,.19],offset:[.7,y,0]}))
  ]},[snap(end)])
  const result=scene(wall?'gauges':'gaugesFree',[...blocks,...rods,cylinder,floor(),...(wall?[fixed('wall',[2.7,.48,-1.55],[1.55,.96,.16])]:[])],
    hold('supplies',...checks,at('mug',end,.22),...angles('mug',['up']),
      {type:'row',tag:'book',centerY:.11,tolerance:.22,angle:10,maxGap:.76,assist:.48}))
  result.scene.task='对齐横排，插入两根圆杆，复合件直立到位，释放后保持稳定'
  return result
}
