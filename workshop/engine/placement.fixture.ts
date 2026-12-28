// Independent physical inputs. The tests derive thresholds and outcomes separately.
import type {Condition,Level,Spec,XYZ} from './types'

function fixed(id:string,position:XYZ,size:XYZ):Spec{
  return {id,prefab:'box@1',position,size,physics:{type:'fixed'}}
}
function movable(id:string,tag:string,position:XYZ,size:XYZ,mass:number,carryHeight:number):Spec{
  return {id,prefab:'box@1',tags:[tag],position,size,
    physics:{type:'dynamic',mass,pushable:true,restitution:.02,friction:.55,damping:3,
      lockRotation:false,angularDamping:4.5},
    behaviors:[{type:'drag',plane:'XZ',gesture:'pushLift',liftMode:'vertical',carryHeight,
      canPush:true,maxPushForce:mass*24,releaseSpeed:0}]}
}
function bench(id:string,task:string,tag:string,objects:Spec[],checks:Condition[]):Level{
  return {schemaVersion:1,id,revision:1,seed:42,
    scene:{template:'studio@1',gravity:[0,-9.81,0],camera:'orthographic',task:task+'，释放后保持稳定'},
    objects:[...objects,fixed('support',[0,-.12,0],[8,.24,7])],zones:[],
    winCondition:{type:'hold',seconds:.5,child:{type:'all',children:[
      {type:'targetsValid',tag,requirePresent:true},{type:'allReleased',tag},
      {type:'still',tag,linear:.05,angular:.1},...checks
    ]}},onWin:[{type:'showSuccess'}]}
}

export function rowFixture():Level{
  const blocks=[-1,0,1].map((x,i)=>movable('block-'+i,'block',
    [x*1.6,.11,x===0?-.45:-1.78],[1.35,.22,1.25],.42,.65))
  return bench('row','将方块排成一行','block',blocks,[
    {type:'row',tag:'block',centerY:.11,tolerance:.22,angle:10,maxGap:.76,assist:.48}
  ])
}

export function insertionFixture(wall=true):Level{
  const checks:Condition[]=[]
  const rods=['rod-a','rod-b'].map((id,i)=>{
    // Two receivers centred on the bench. The seated tip is at 2.14 m.
    const size:XYZ=[.24,1.96,.24],end:XYZ=[i*.5-.25,1.16,-2]
    const rod=movable(id,'rod',[i*2.1-1.05,.12,2.5],size,.075,2.3)
    rod.physics.collider={shape:'cylinder',size}
    rod.rotation=[90,0,60]
    rod.behaviors!.push({type:'snap',position:end,rotation:[0,0,0],radius:1.32,viaTop:true,
      heightTolerance:1.55,aimHeight:.979,lock:true})
    checks.push({type:'at',target:id,position:[...end],tolerance:.06})
    for(const axis of ['x','y','z'] as const)
      checks.push({type:'angle',target:id,axis,value:0,tolerance:10})
    return rod
  })
  if(wall)rods.push(fixed('lip',[0,.48,-1.55],[1.55,.96,.16]))
  return bench(wall?'insertion':'open-insertion','从上方放入两根圆杆','rod',rods,checks)
}

export function compoundFixture():Level{
  const body=movable('eccentric','compound',[.75,.5,.57],[1.2,1,1.2],.58,1.1)
  body.physics.parts=[{shape:'cylinder',size:[1.2,1,1.2],offset:[0,0,0]}]
  for(const y of [-.2,0,.2])
    body.physics.parts.push({shape:'box',size:[.2,.18,.19],offset:[.63,y,0]})
  body.behaviors!.push({type:'snap',position:[.75,.55,-.3],rotation:[0,0,0],radius:.94,
    heightTolerance:1,lock:true})
  return bench('compound','将偏心件直立放到目标点','compound',[body],[
    {type:'at',target:body.id,position:[.75,.55,-.3],tolerance:.22},
    {type:'angle',target:body.id,axis:'up',value:0,tolerance:10}
  ])
}

export function barrierFixture():Level{
  // A vertical cylinder rests on its base. The wall top is 2 m above the support.
  const pin=movable('pin','payload',[0,.65,-1],[.86,1.3,.86],.5,.76)
  pin.physics.collider={shape:'cylinder',size:[.86,1.3,.86]}
  return bench('barrier','越过挡墙后放下圆柱','payload',[pin,fixed('wall',[0,1,.55],[3,2,.25])],
    [{type:'at',target:pin.id,position:[0,.65,2.5],tolerance:.06}])
}
