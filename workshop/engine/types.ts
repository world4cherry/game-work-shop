/** Runtime view of validated Level data. Field constraints live in contracts/Level.schema.json. */
export type XYZ = [number, number, number]
export type Axis = 'x' | 'y' | 'z'
type Axes = [boolean, boolean, boolean]
type Versioned = {version?: number}
export type Behavior = Versioned & (
  | {type:'drag', plane:'XZ', lift?:number, canPush?:boolean, maxPushForce?:number, liftMode?:'fixed'|'adaptive'|'vertical',
     gesture?:'pushLift', carryHeight?:number, releaseSpeed?:number, rail?:XYZ}
  | {type:'snap', position:XYZ, radius:number, heightTolerance?:number, aimHeight?:number, viaTop?:boolean, rotation?:XYZ, lock?:boolean}
  | {type:'click', action:'toggle'|'eliminate', initial?:boolean}
  | {type:'wander', min:XYZ, max:XYZ, speed:number, lastSpeed?:number}
)
export type PressMode = {
  key:string, also?:string[], from?:(string|null)[], repeat?:'ignore'|'release'
}
export type PressGroup = {id:string,release?:string,modes:PressMode[]}
export type SlideLatch = {
  catchAt:number, tripAt:number, returnSteps:number, cancelControl?:string, completeSignal?:string
}
export type Control = {
  type:'press'|'toggle'|'rotate'|'slide'|'hinge', id:string, part:string, version?:1,
  min:number, max:number, initial:number, pressed?:number, returnSteps?:number, requireReturn?:boolean,
  gesture?:'horizontalDrag'|'axisDrag'|'arcDrag', fallback?:'horizontalDrag',
  partProfile?:string, strict?:boolean, stops?:{q:number,value:number}[], latch?:SlideLatch,
  travel?:number, reverse?:boolean, steps?:number, map?:[number,number], unit?:string,
  snap?:number, driver?:'input'|'link'
}
export type Port = {object:string,control:string}
export type Signal = {
  id:string,kind:'counter'|'flag'|'constant'|'input'|'map'|'clamp'|'difference'|'product'|'between'|'select'|'and'|'or'|'not'|'stable',
  unit?:string,initial?:boolean|number,min?:number,max?:number,object?:string,control?:string,
  property?:'x'|'y'|'z'|'on'|'alive'|'dragging'|'q'|'committed'|'ratio'|'value'|'active'|'index'|'activations'|'latched'|'returning',
  sources?:string[],range?:[number,number],map?:[number,number],seconds?:number,released?:Port[]
}
export type Link = Versioned & {type:'link'} & (
  | {op:'increment'|'set'|'clear'|'toggle',on:Port & {event:'activate'|'changed'|'released'|'latched'|'unlatched'|'returned'},write:string,by?:number,when?:string}
  | {op:'drive'|'enable',source:string,target:Port})
export type Output = Versioned & {source:string,range?:[number,number]} & (
  | {type:'indicator',mode:'lamp'|'progress'|'text',object?:string,control?:string,label?:string,color?:string}
  | {type:'signalAudio',mode:'gain'|'noise',label:string})
export type Spec = {
  id:string, prefab:string, color?:string, size?:XYZ, position:XYZ, rotation?:XYZ,
  tags?:string[], behaviors?:Behavior[], controls?:Control[], pressGroups?:PressGroup[],
  physics:{
    type:'dynamic'|'kinematic'|'fixed', mass?:number, friction?:number,
    pushable?:boolean, stackSurface?:boolean, material?:'wood'|'paper'|'ceramic'|'metal'|'plastic'|'stone'|'rubber',
    restitution?:number, damping?:number, angularDamping?:number, lockRotation?:boolean,
    translations?:Axes, rotations?:Axes, collider?:{shape:'ball'|'box'|'cylinder', size:XYZ}
    parts?:{shape:'ball'|'box'|'cylinder',size:XYZ,offset:XYZ}[]
  }
}
export type Zone = {id:string, shape:'box', center:XYZ, size:XYZ}
export type Comparison = {
  op:'=='|'!='|'<'|'<='|'>'|'>='|'between'|'approx',
  value:number|boolean|[number, number], tolerance?:number
}
export type Condition = Versioned & (
  | ({type:'state',source:string,unit?:string} & Comparison)
  | {type:'predicate', id:string, version:number, target:string, params:Record<string,number|boolean>}
  | {type:'hold', seconds:number, child:Condition}
  | {type:'all'|'any', children:Condition[]}
  | {type:'not', child:Condition}
  | {type:'targetsValid', tag:string, requirePresent:true}
  | {type:'allReleased', tag:string}
  | {type:'stack', tag:string, floor:string}
  | {type:'row', tag:string, centerY:number, tolerance:number, angle:number, maxGap:number, assist?:number}
  | {type:'still', tag:string, linear?:number, angular?:number}
  | {type:'at', target:string, position:XYZ, tolerance:number}
  | {type:'angle', target:string, axis:Axis|'up', value:number, tolerance:number}
  | ({type:'compare', target:string, property:Axis|'speed'|'angularSpeed'|'on'|'alive'|'locked'|'dragging'} & Comparison)
  | ({type:'eliminated', tag:string} & Comparison)
  | ({type:'countInZone', tag:string, zone:string} & Comparison)
)
export type Motion = {
  target:string, to:XYZ, seconds:number,
  finish?:{axis:'x'|'y'|'z',direction:1|-1,line:number}
}
export type Framing = {
  profile:'parallel@1'|'mild@1'|'natural@1'
  min:XYZ
  max:XYZ
}
export type CameraView = {
  id:string, label:string, zoom:number, focus?:{object:string,part?:string}, center?:XYZ, yaw?:number, pitch?:number
}
export type Level = {
  schemaVersion:number, id:string, revision:number, seed:number,
  scene:{template:string, gravity:XYZ, art?:string, title?:string, task?:string, camera?:'perspective'|'orthographic',framing?:Framing,
    orbit?:{center?:XYZ,minPitch?:number,maxPitch?:number,minZoom?:number,maxZoom?:number,yawLimit?:number,
      pan?:{limit:number},views?:CameraView[]}},
  signals?:Signal[],links?:Link[],outputs?:Output[],
  objects:Spec[], zones:Zone[], winCondition:Condition,
  onWin:(Versioned & {type:'showSuccess', message?:string, motion?:Motion})[]
}
export type RuleObject = {
  id:string, position:XYZ, rotation:XYZ, velocity:XYZ, angularVelocity:XYZ,
  enabled:boolean, dragging:boolean, resetting:boolean, alive:boolean,
  on:boolean, locked:boolean, zones:string[]
  mass?:number|null,worldCom?:XYZ|null
  colliders?:{shape:string,size:XYZ,position:XYZ|null,orientation:number[]|null,enabled:boolean,present:boolean}[]
}
export type SupportContact = {from:string,to:string,fromPart:number,toPart:number,normal:XYZ,gap:number}
