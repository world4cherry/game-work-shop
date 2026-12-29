import {afterEach,expect,it,vi} from 'vitest'
import * as T from 'three'
import type {CameraView,Level} from '../engine/types'
import {viewCamera} from './camera-projection'
import {orbitInput} from './orbit'

const cleanups:(()=>void)[]=[]
afterEach(()=>{for(const stop of cleanups.splice(0))stop()})
const modes=['perspective','orthographic','natural@1','parallel@1','mild@1'] as const
const views:CameraView[]=[
  {id:'whole',label:'机身',focus:{object:'a'},zoom:1.6},
  {id:'part',label:'部件',focus:{object:'b',part:'cap'},zoom:2.2},
  {id:'angled',label:'斜视',focus:{object:'b',part:'cap'},yaw:68,pitch:33,zoom:2.3},
  {id:'position',label:'预设',center:[1,2,.4],yaw:-78,pitch:46,zoom:2}
]

function rig(mode:typeof modes[number],limit=2.4,fixedZoom?:number){
  const camera=mode==='perspective'||mode==='mild@1'||mode==='natural@1'?'perspective':'orthographic'
  const profile=mode==='perspective'||mode==='orthographic'?undefined:mode
  const level:Level={id:'sample',revision:1,schemaVersion:1,seed:1,scene:{gravity:[0,0,0],template:'studio@1',
    camera,orbit:{center:[.3,.6,.1],pan:{limit},minZoom:fixedZoom??.5,maxZoom:fixedZoom??4,yawLimit:118,
      views:fixedZoom?undefined:views},
    ...(profile?{framing:{profile,min:[-4,-.5,-3.5],max:[4,3.5,3.5]}}:{})},
    objects:[],zones:[],winCondition:{type:'at',target:'a',position:[0,0,0],tolerance:.1},onWin:[{type:'showSuccess'}]}
  const view=viewCamera(level)
  const orbit=view.orbit!
  const rect={width:1280,height:720,left:0,top:0}
  function fit(width:number,height:number){
    rect.width=width;rect.height=height
    expect(view.fit(width,height,false)).toBe(true)
  }
  fit(1280,720)
  const pointers=new Set<number>(),session=new AbortController()
  const timeline={currentTime:0}
  const canvas=Object.assign(new EventTarget(),{ownerDocument:{timeline},
    getBoundingClientRect:()=>rect,setPointerCapture:(id:number)=>pointers.add(id),
    hasPointerCapture:(id:number)=>pointers.has(id),releasePointerCapture:(id:number)=>pointers.delete(id)
  }) as unknown as HTMLCanvasElement
  const input=orbitInput(canvas,session.signal,orbit,()=>false)
  cleanups.push(()=>session.abort())
  const point=(pointerId:number,clientX:number,clientY:number,button=0)=>({
    pointerId,clientX,clientY,button,pointerType:button===2?'mouse':'touch'
  } as PointerEvent)
  const a=new T.Vector3(-.8,.33,-.69),b=new T.Vector3(.68,.51,.37)
  const select=(id:string)=>orbit.select(id,focus=>focus.object==='a'?a:focus.part==='cap'?b:undefined)
  function pixel(world:T.Vector3){
    const v=world.clone().project(view.camera)
    return new T.Vector2(rect.width*(1+v.x)/2,rect.height*(1-v.y)/2)
  }
  const center=()=>new T.Vector3(...orbit.read().center!)
  const eye=()=>new T.Vector3(...orbit.read().eye!)
  return {view,orbit,select,center,eye,a,b,fit,rect,input,point,pointers,pixel,timeline}
}

it.each(modes)('pans in the screen plane, preserves the selected distance and turns around the new centre on %s',mode=>{
  const {orbit,center,eye,input,point,pixel,view}=rig(mode,8)
  orbit.rotate(-111,42);orbit.scale(1.8)
  const p=center(),camera=eye(),start=orbit.read()
  const right=new T.Vector3().setFromMatrixColumn(view.camera.matrixWorld,0)
  const up=new T.Vector3().setFromMatrixColumn(view.camera.matrixWorld,1)
  const marks=[p.clone().addScaledVector(right,.42),p.clone().addScaledVector(up,.25)]
  const pixels=marks.map(pixel)
  input.start(point(1,130,70,2))
  input.move(point(1,195,44,2))
  input.cancel()
  for(const [i,landmark] of marks.entries()){
    const delta=pixel(landmark).sub(pixels[i])
    expect(delta.x).toBeCloseTo(65,8)
    expect(delta.y).toBeCloseTo(-26,8)
  }
  expect(center().distanceTo(p)).toBeGreaterThan(.01)
  expect(eye().sub(camera).distanceTo(center().sub(p))).toBeLessThan(1e-10)
  expect(orbit.read()).toMatchObject({yaw:start.yaw,pitch:start.pitch,zoom:start.zoom})
  const next=center(),radius=eye().distanceTo(next)
  orbit.rotate(57,-42);orbit.scale(1.2)
  expect(center()).toEqual(next)
  expect(eye().distanceTo(next)).toBeCloseTo(radius,10)
  expect(pixel(next).distanceTo(new T.Vector2(640,360))).toBeLessThan(1e-8)
})

it.each(modes)('splits two-finger motion into midpoint travel and distance ratio on %s',mode=>{
  const {orbit,input,point,pixel,center,pointers}=rig(mode,6)
  orbit.rotate(25,-39);orbit.scale(1.4)
  const p=center(),zoom=orbit.read().zoom
  input.start(point(1,280,250));input.start(point(2,480,250))
  input.move(point(1,240,250));input.move(point(2,520,250))
  expect(orbit.read().zoom).toBeCloseTo(zoom*1.4,11)
  expect(center().distanceTo(p)).toBeLessThan(1e-10)
  input.move(point(2,555,266));input.move(point(1,275,266))
  const delta=pixel(p).sub(new T.Vector2(640,360))
  expect(delta.x).toBeCloseTo(35*1.4,8)
  expect(delta.y).toBeCloseTo(16*1.4,8)
  input.move(point(1,295,266));input.move(point(2,535,266))
  expect(orbit.read().zoom).toBeCloseTo(zoom*1.2,11)
  expect(pixel(p).x).toBeCloseTo(640+35*1.2,8)
  input.cancel()
  expect(pointers.size).toBe(0)
})

it.each(modes)('does not drift at the pan boundary when either half of a symmetric pinch arrives first on %s',mode=>{
  for(const order of [[2,1],[1,2]]){
    const {orbit,input,point,center}=rig(mode,.3)
    const base=center()
    orbit.plane(1280,720)(500,0)
    const p=center()
    expect(p.distanceTo(base)).toBeCloseTo(.3,11)
    input.start(point(1,220,260));input.start(point(2,420,260))
    for(const id of order)input.move(point(id,id===1?195:445,260))
    expect(orbit.read().zoom).toBeCloseTo(1.25,11)
    expect(center().distanceTo(p)).toBeLessThan(1e-10)
    for(const id of order)input.move(point(id,id===1?295:545,260))
    expect(center().distanceTo(base)).toBeCloseTo(.3,11)
    for(const id of order)input.move(point(id,id===1?293:543,260))
    expect(center().distanceTo(base)).toBeLessThan(.3)
  }
})

it('reverses two-finger pan immediately with one stationary finger at either limit',()=>{
  const {input,point,center,orbit}=rig('orthographic',.3,1)
  const x=center().x
  input.start(point(1,200,250));input.start(point(2,400,250))
  for(const [position,expected] of [[50,.3],[60,.3-5*13/720],[170,-.3],[160,-.3+5*13/720]]){
    input.move(point(1,position,250))
    expect(center().x-x).toBeCloseTo(expected,11)
    expect(orbit.read().zoom).toBe(1)
  }
})

it.each(modes)('reverses two-finger pan from the last accepted centre through the final up on %s',mode=>{
  for(const id of [31,7]){
    const {view,orbit,input,point,center,pixel,pointers}=rig(mode,.3)
    orbit.rotate(35,-19);orbit.scale(1.4)
    const base=center(),right=new T.Vector3().setFromMatrixColumn(view.camera.matrixWorld,0)
    const unit=1/pixel(base.clone().add(right)).distanceTo(pixel(base))
    const sign=id===31?-1:1,x=id===31?200:600
    input.start(point(31,200,250));input.start(point(7,600,250))
    input.move(point(id,x+sign*160,250))
    expect(center().distanceTo(base)).toBeCloseTo(.3,10)
    input.move(point(id,x+sign*180,250))
    // The final coordinates may be delivered only on pointerup. The caller
    // passes this last sample to move before releasing both captures.
    input.move(Object.assign(point(id,x+sign*170,250),{type:'pointerup'}))
    input.cancel()
    const expected=base.clone().addScaledVector(right,-sign*(.3-5*unit))
    expect(center().distanceTo(expected)).toBeLessThan(1e-10)
    expect(orbit.read().zoom).toBeCloseTo(1.4*570/400,11)
    expect(pointers.size).toBe(0)
    input.move(point(id,100,250))
    expect(center().distanceTo(expected)).toBeLessThan(1e-10)
  }
})

it('reverses two-finger pan when the other finger moves first in a later frame',()=>{
  const {input,point,center,timeline,orbit}=rig('orthographic',.3)
  const x=center().x
  input.start(point(8,200,250));input.start(point(3,400,250))
  input.move(point(8,50,250))
  expect(center().x-x).toBeCloseTo(.3,11)
  timeline.currentTime+=1000
  input.move(point(3,410,250))
  expect(center().x-x).toBeCloseTo(.3-5*13/720,11)
  expect(orbit.read().zoom).toBeCloseTo(360/200,11)
})

it('avoids two-finger pan when one side of a symmetric pinch reports twice in one frame',()=>{
  for(const order of [[1,1,2],[1,2,2],[2,2,1],[2,1,1]]){
    const {input,point,center,orbit}=rig('orthographic',.3)
    orbit.plane(1280,720)(500,0)
    const base=center()
    input.start(point(1,220,250));input.start(point(2,420,250))
    for(const [i,id] of order.entries()){
      const dx=order[i+1]===id?20:40
      input.move(point(id,id===1?220+dx:420-dx,250))
    }
    expect(orbit.read().zoom).toBeCloseTo(.6,11)
    expect(center().distanceTo(base),order.join()).toBeLessThan(1e-10)
  }
})

it('reverses two-finger pan on a final up from the other finger',()=>{
  const {input,point,center}=rig('orthographic',.3)
  const x=center().x
  input.start(point(8,200,250));input.start(point(3,400,250))
  input.move(point(8,50,250))
  input.move(Object.assign(point(3,410,250),{type:'pointerup'}))
  input.cancel()
  expect(center().x-x).toBeCloseTo(.3-5*13/720,11)
})

it.each(modes)('limits repeated diagonal pans at the same base and reverses without repaying overshoot on %s',mode=>{
  const {orbit,select,input,point,center,view}=rig(mode,.35)
  const p=center()
  expect(select('pan')).toBe(true)
  for(let i=0;i<3;i++){
    input.start(point(1,65,55));input.move(point(1,970,560));input.cancel()
    expect(center().distanceTo(p)).toBeCloseTo(.35,12)
  }
  input.start(point(1,65,55));input.move(point(1,55,50));input.cancel()
  expect(center().distanceTo(p)).toBeLessThan(.35)
  orbit.rotate(121,89)
  const old=center(),axis=view.camera.getWorldDirection(new T.Vector3())
  input.start(point(1,20,20));input.move(point(1,1000,30));input.cancel()
  expect(center().distanceTo(p)).toBeCloseTo(.35,12)
  expect(center().sub(old).dot(axis)).toBeCloseTo(0,11)
})

it.each(modes)('keeps one return pose across a moving focus, presets, resize and reset on %s',mode=>{
  const {orbit,select,center,view,a,b,fit,pixel}=rig(mode)
  const initial=orbit.read()
  expect(select('back')).toBe(false)
  expect(orbit.select('whole',()=>undefined)).toBe(false)
  expect(orbit.read()).toEqual(initial)
  orbit.rotate(80,-70);orbit.scale(1.25)
  select('pan');orbit.plane(1280,720)(40,-24)
  const p=orbit.read()
  expect(select('whole')).toBe(true)
  expect(center()).toEqual(a)
  expect(orbit.read()).toMatchObject({yaw:p.yaw,pitch:p.pitch,zoom:1.6,canBack:true,panMode:false})
  const first=orbit.read().saved
  b.y+=.68
  expect(select('part')).toBe(true)
  const acquired=b.clone()
  b.y+=.68
  expect(center()).toEqual(acquired)
  expect(orbit.read()).toMatchObject({yaw:p.yaw,pitch:p.pitch,zoom:2.2,saved:first})
  select('angled')
  expect(center()).toEqual(b)
  expect(orbit.read()).toMatchObject({yaw:68,pitch:33,zoom:2.3,saved:first})
  select('position');orbit.rotate(24,-13);orbit.plane(1280,720)(5,-10);orbit.scale(.89)
  fit(390,844)
  expect(select('back')).toBe(true)
  expect(orbit.read()).toEqual(p)
  expect(select('back')).toBe(false)
  const projection=view.camera.projectionMatrix.clone()
  for(let i=0;i<5;i++){
    select('position')
    expect(orbit.read()).toMatchObject({yaw:-78,pitch:46,zoom:2,center:[1,2,.4]})
    fit(844,390)
    expect(pixel(center()).distanceTo(new T.Vector2(422,195))).toBeLessThan(1e-8)
    select('back');fit(390,844)
    expect(orbit.read()).toEqual(p)
    expect(view.camera.projectionMatrix).toEqual(projection)
  }
  select('part');select('pan');select('reset')
  expect(orbit.read()).toEqual(initial)
  expect(select('back')).toBe(false)
  select('pan');orbit.plane(390,844)(24,33);select('reset')
  expect(orbit.read()).toEqual(initial)
})
