import {afterEach,beforeAll,expect,it,vi} from 'vitest'
import R from '@dimforge/rapier3d-compat'
import * as T from 'three'
import {validate} from '../contracts/validate'
import type {Level,Motion} from '../engine/types'
import {simulate} from '../engine/world'
import {viewCamera} from './camera-projection'
import {bindView,disposeTrees} from './stage'

beforeAll(async()=>{await R.init()})
const cleanups:(()=>void)[]=[]
afterEach(()=>{
  for(const stop of cleanups.splice(0))stop()
  vi.unstubAllGlobals()
})

function fixture(options:{advanced?:boolean,height?:number,wall?:'mesh'|'solid'}={}){
  const motion:Motion={target:'top',to:[.3,2.1,0],seconds:1}
  const level:Level={schemaVersion:1,id:'victory',revision:1,seed:0,zones:[],
    scene:{template:'studio@1',gravity:[0,0,0],camera:'perspective',
      framing:{profile:'natural@1',min:[-.5,0,-.5],max:[.5,2.2,.5]},
      orbit:{center:[0,1.1,0],...options.advanced===false?{}:{pan:{limit:.25},views:[
        {id:'detail',label:'Detail',zoom:1,focus:{object:'bottom'},yaw:0,pitch:85},
        {id:'side',label:'Side',zoom:1.8,focus:{object:'bottom'},yaw:0,pitch:35}]}}},
    objects:[
      {id:'bottom',prefab:'box@1',position:[0,.1,0],size:[.18,.1,.18],physics:{type:'fixed'},
        behaviors:[{type:'click',action:'toggle'}]},
      {id:'top',prefab:'box@1',position:[0,options.height??2.1,0],size:[.1,.1,.1],physics:{type:'fixed'}}],
    winCondition:{type:'compare',target:'bottom',property:'on',op:'==',value:true},
    onWin:[{type:'showSuccess',motion}]}
  // The wall is 10 cm beyond the side view's orbit, on its retreat ray.
  // It lies inside the initial orbit sphere, clear of that eye and its ray.
  const obstruction=new T.Vector3().setFromSphericalCoords(1.4375+.1,T.MathUtils.degToRad(55),0)
  obstruction.y+=.1
  if(options.wall==='solid')level.objects.push({id:'stop',prefab:'box@1',position:obstruction.toArray(),
    size:[.05,.05,.05],physics:{type:'fixed'}})
  validate('Level',level)
  const sim=simulate(level),rig=viewCamera(level),orbit=rig.orbit!,scene=new T.Scene()
  cleanups.push(()=>{sim.dispose();disposeTrees([scene])})
  const rect={left:0,top:0,width:1280,height:720}
  function fit(width:number,height:number){
    Object.assign(rect,{width,height})
    vi.stubGlobal('innerWidth',width)
    vi.stubGlobal('innerHeight',height)
    expect(rig.fit(width,height,false)).toBe(true)
  }
  fit(1280,720)
  const initial=orbit.read()
  const bodies=sim.items.map(o=>new T.Mesh(new T.BoxGeometry(...o.size),new T.MeshStandardMaterial()))
  const wall=new T.Mesh(new T.BoxGeometry(.05,.05,.05),new T.MeshBasicMaterial())
  wall.position.copy(obstruction)
  wall.visible=options.wall==='mesh'
  scene.add(...bodies,wall)
  const stage={...rig,scene,gl:{domElement:{getBoundingClientRect:()=>rect},
    render:()=>scene.updateMatrixWorld(true),info:{memory:{}}}}
  const ui=bindView(stage as unknown as Parameters<typeof bindView>[0],sim,bodies,[...bodies,wall])
  const select=(view:string)=>{
    expect(orbit.select(view,ui.resolveFocus)).toBe(true)
    ui.render()
  }
  ui.render()
  function win(){
    const point=bodies[0].position.clone().project(rig.camera)
    const hit=ui.pick({clientX:(point.x+1)*rect.width/2,clientY:(1-point.y)*rect.height/2})
    expect(hit?.s.id).toBe('bottom')
    expect(sim.click(hit!)).toBe(true)
    sim.step()
    expect(sim.hold.events).toBe(1)
  }
  function frame(t:number,pose=initial){
    ui.render(motion,t)
    expect(ui.viewReady()).toBe(true)
    // A valid presentation may retreat along its own viewing axis.
    expect(orbit.read()).toEqual({...pose,eye:expect.any(Array)})
    const {safe}=rig.framing!.read(),body=bodies[1],point=new T.Vector3()
    for(let i=0;i<body.geometry.attributes.position.count;i++){
      body.getVertexPosition(i,point)
      body.localToWorld(point).project(rig.camera)
      expect(Math.abs(point.z)).toBeLessThan(1)
      expect(Math.abs(point.x)*rect.width/2).toBeLessThanOrEqual(safe.halfWidth+1e-7)
      expect(Math.abs(point.y)*rect.height/2).toBeLessThanOrEqual(safe.halfHeight+1e-7)
    }
    if(ui.observe){
      const draw=ui.observe()
      expect(draw.framing?.matrix).toEqual(draw.projection.matrix)
      expect(draw.orbit).toEqual(orbit.read())
    }
    expect(sim.hold.events).toBe(1)
  }
  return {sim,rig,ui,orbit,initial,motion,select,fit,frame,wall,win}
}

it('recovers a victory behind the close-up eye, refits on resize and restores the return pose',()=>{
  const {ui,orbit,initial,select,fit,frame,win}=fixture()
  select('detail')
  const detail=orbit.read()
  win()
  frame(0)
  frame(.25)
  fit(390,844)
  frame(.5)
  frame(1)
  ui.render()
  expect(orbit.read()).toEqual(detail)
  select('back')
  expect(orbit.read()).toEqual(initial)
})

it('keeps an already safe initial view',()=>{
  const {win,frame}=fixture()
  win()
  for(const t of [0,.5,1])frame(t)
})

it('preserves a usable named view and its own unobstructed retreat',()=>{
  const {ui,orbit,select,win,frame}=fixture()
  select('side')
  const side=orbit.read()
  win()
  for(const t of [0,.5,1])frame(t,side)
  expect(new T.Vector3(...side.eye!).distanceTo(new T.Vector3(...orbit.read().eye!))).toBeGreaterThan(.13)
  ui.render()
  expect(orbit.read()).toEqual(side)
})

it('keeps the panned and rotated pose reached through Back',()=>{
  const {ui,orbit,select,win,frame}=fixture()
  orbit.plane(1280,720)(4,0,1.1)
  orbit.rotate(20,-8)
  ui.render()
  const panned=orbit.read()
  select('detail')
  select('back')
  expect(orbit.read()).toEqual(panned)
  win()
  for(const t of [0,.5,1])frame(t,panned)
})

it('detects a crossing at the destination before drawing the starting frame',()=>{
  const {select,win,frame}=fixture({height:1.2})
  select('detail')
  win()
  for(const t of [0,.5,1])frame(t)
})

it.each(['mesh','solid'] as const)('avoids a retreat through a %s when the initial view is safe',wall=>{
  const {select,win,frame}=fixture({wall})
  select('side')
  win()
  for(const t of [0,.5,1])frame(t)
})

it('rechecks clearance at the initial eye even when this camera has already painted',()=>{
  const {ui,orbit,initial,select,win,motion,wall}=fixture()
  select('detail')
  const detail=orbit.read()
  win()
  wall.position.fromArray(initial.eye!)
  wall.visible=true
  expect(()=>ui.render(motion)).toThrow(/E_FRAMING.*网格/)
  expect(orbit.read()).toEqual(detail)
})

it('still rejects an impossible path and retains the original view after failure',()=>{
  const {ui,orbit,select,motion,win}=fixture()
  select('detail')
  const detail=orbit.read()
  win()
  expect(()=>ui.render({...motion,to:[0,4,0]})).toThrow(/E_FRAMING \/onWin\/0\/motion top .*越过相机/)
  expect(orbit.read()).toEqual(detail)
})

it('keeps the existing camera-plane failure for ordinary orbits',()=>{
  const {ui,orbit,motion,win}=fixture({advanced:false})
  orbit.pose({yaw:0,pitch:85,zoom:1})
  ui.render()
  win()
  expect(()=>ui.render({...motion,to:[0,2.7,0]})).toThrow(/E_FRAMING .*越过相机/)
})

it('does not hide missing geometry or failed finish checks behind a camera change',()=>{
  const {ui,orbit,select,sim,motion,win}=fixture()
  select('detail')
  win()
  const revision=orbit.revision
  sim.items[1].alive=false
  expect(()=>ui.render(motion)).toThrow('演出对象无可见顶点')
  expect(orbit.revision).toBe(revision)
  sim.items[1].alive=true
  motion.finish={axis:'x',line:.28,direction:1}
  ui.render(motion,0)
  expect(()=>ui.render(motion,1)).toThrow('模型尾端未越过终点')
})
