// Minimal rule probes. Each test gets fresh data and an independent expected boundary.
import type {Condition, Level, Spec, XYZ} from './types'

function hold(...checks:Condition[]):Condition {
  return {type:'hold',seconds:.5,child:{type:'all',children:[
    {type:'targetsValid',tag:'sample',requirePresent:true},
    {type:'allReleased',tag:'sample'},...checks
  ]}}
}

export function anchor(dynamic=true):Level {
  const end:XYZ=[-2.75,.11,0]
  const sample:Spec={
    id:'plate',prefab:'box@1',tags:['sample'],size:[1,.22,.8],position:[0,.11,0],
    physics:dynamic?{type:'dynamic',mass:.42,lockRotation:false,pushable:true}:{type:'kinematic'},
    behaviors:[
      dynamic?{type:'drag',plane:'XZ',gesture:'pushLift',carryHeight:.65,liftMode:'vertical',canPush:true,
        maxPushForce:10.08,releaseSpeed:0}:{type:'drag',plane:'XZ'},
      {type:'snap',position:end,rotation:[0,0,0],radius:.94,lock:true,heightTolerance:1}
    ]
  }
  const axes=['x','y','z'] as const
  return {
    schemaVersion:1,id:'single-anchor',revision:1,seed:42,
    scene:{template:'studio@1',gravity:[0,-9.81,0]},objects:[sample],zones:[],
    winCondition:hold({type:'at',target:sample.id,position:[...end],tolerance:.06},
      ...axes.map((axis):Condition=>({type:'angle',target:sample.id,axis,value:0,tolerance:10}))),
    onWin:[{type:'showSuccess'}]
  }
}

export function sensorBall(rolling:boolean):Level {
  // Constrained mode locks height above the floor. The second mode rolls on the real support.
  const probe:Spec={
    id:'probe',tags:['sample'],prefab:'ball@1',size:[1.15,1.15,1.15],
    position:[0,rolling?.575:.6,2.23],
    physics:rolling?{type:'dynamic',mass:1,damping:0,angularDamping:0,lockRotation:false}:
      {type:'dynamic',translations:[false,false,true],rotations:[true,false,false],damping:0},
    behaviors:[{type:'drag',plane:'XZ'}]
  }
  return {
    schemaVersion:1,id:'sensor-crossing',revision:1,seed:42,
    scene:{template:'studio@1',gravity:[0,-9.81,0]},objects:[probe],
    zones:[{id:'field',shape:'box',center:[0,1,0],size:[3,4,2.2]}],
    winCondition:hold({type:'countInZone',tag:'sample',zone:'field',op:'==',value:0}),
    onWin:[{type:'showSuccess'}]
  }
}
