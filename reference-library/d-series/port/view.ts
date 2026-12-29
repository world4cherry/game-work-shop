import * as T from 'three'
import { disposeTrees } from '../../../workshop/player/stage'
import { quay } from './quay'
import { crane, container, windsock } from './rig'
import { lorry } from './lorry'
import { orders, deck, height, width, length, bedTop, limit, type Shift } from './shift'

const overview={pitch:19,yaw:15,zoom:1,x:0,y:4.07}
const presets={
  whole:overview,
  front:{pitch:12,yaw:0,zoom:1.08,x:0,y:3.75},
  top:{pitch:73,yaw:0,zoom:1.12,x:0,y:1.86},
  bed:{pitch:27,yaw:17,zoom:1.57,x:4.45,y:3.36}
}
type Pose=typeof overview
const radians=T.MathUtils.degToRad
const fittedHeight=15.4, fittedWidth=21.65

function groundShadow() {
  const shade=document.createElement('canvas')
  shade.width=128;shade.height=256
  const ctx=shade.getContext('2d')!
  ctx.filter='blur(5px)'
  ctx.fillRect(11,12,106,232)
  return new T.CanvasTexture(shade)
}

function outline(scene:T.Scene) {
  // A broken corner at each casting reads from ground level and overhead.
  const mat=new T.MeshBasicMaterial({color:0xffef85,transparent:true,depthWrite:false,toneMapped:false})
  const mesh=new T.InstancedMesh(new T.BoxGeometry(),mat,8)
  const node=new T.Object3D()
  let index=0
  for(const s of [-1,1])for(const t of [-1,1]){
    for(const side of [false,true]){
      const a=side?.065:.51,b=side?.64:.065
      node.scale.set(a,.045,b)
      node.position.set(s*(width-a+.09)/2,0,t*(length-b+.09)/2)
      node.updateMatrix()
      mesh.setMatrixAt(index++,node.matrix)
    }
  }
  scene.add(mesh)
  return mesh
}

function artwork(gl:T.WebGLRenderer,cover=false) {
  const scene=new T.Scene()
  const water=quay(scene,gl)
  const lift=crane(scene)
  const trucks=Array.from({length:cover?1:orders.length},()=>lorry(scene))
  const tex=groundShadow()
  const boxes=orders.map(o=>{
    const root=container(o.code,o.color)
    const stain=new T.Mesh(new T.PlaneGeometry(2.93,6.64),new T.MeshBasicMaterial({
      color:0x121925,transparent:true,depthWrite:false,opacity:.52,map:tex
    }))
    stain.rotation.x=-Math.PI/2
    scene.add(root,stain)
    root.position.set(o.x,height/2,0)
    stain.position.set(o.x,.021,0)
    return {root,stain}
  })
  return {scene,water,lift,trucks,boxes}
}

function dispose(scene:T.Scene){
  scene.traverse(node=>{if(node instanceof T.InstancedMesh)node.dispose()})
  disposeTrees([scene])
}

export function portCover(gl:T.WebGLRenderer) {
  const {scene,water,lift,boxes}=artwork(gl,true)
  const camera=new T.PerspectiveCamera(32,860/574,.15,260)
  try {
    boxes[0].root.position.set(3.03,4.6,0)
    boxes[0].stain.visible=false
    lift(3.72,3.03,4.6+height/2,true,0)
    water(3)
    camera.position.set(6.4,8,18.5)
    camera.lookAt(.4,3.35,0)
    gl.render(scene,camera)
    return gl.domElement.toDataURL('image/webp',.94)
  } finally {dispose(scene)}
}

export function portView(canvas:HTMLCanvasElement,signal:AbortSignal,shift:Shift) {
  const gl=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'})
  const {scene,water,lift,trucks,boxes}=artwork(gl)
  const breeze=windsock(scene)
  const shadow=outline(scene)
  const camera=new T.PerspectiveCamera(32,1,.18,260)
  const direction=new T.Vector3(),point=new T.Vector3()
  const ray=new T.Raycaster()
  const vector=new T.Vector2(),bounds=new T.Box3(),half=new T.Vector3(width/2,height/2,length/2)
  let pose={...overview},saved:{pose:Pose;pan:boolean;slide:number}|undefined
  let slide=0
  let view='whole',pan=false,w=0,h=0,seenOrder=-1
  function lens(){
    // Keep the full rail in frame on a phone. Changing the aspect ratio
    // adjusts the lens only, not the user's pan, saved shot or the physics.
    camera.aspect=w/h
    const vertical=Math.max(fittedHeight,fittedWidth/camera.aspect)
    const distance=31.7+(vertical-fittedHeight)*.55
    camera.fov=2*T.MathUtils.radToDeg(Math.atan(vertical/(2*distance)))
    camera.zoom=pose.zoom
    camera.updateProjectionMatrix()
    direction.setFromSphericalCoords(distance,radians(90-pose.pitch),radians(pose.yaw))
    const yaw=radians(pose.yaw)
    point.set(pose.x+slide*Math.cos(yaw),pose.y,-slide*Math.sin(yaw))
    camera.position.copy(point).add(direction)
    camera.lookAt(point)
    camera.updateMatrixWorld()
  }
  function resize(){
    if(w===canvas.clientWidth&&h===canvas.clientHeight)return
    w=canvas.clientWidth;h=canvas.clientHeight
    if(!w||!h)return
    gl.setPixelRatio(Math.min(1.8,devicePixelRatio,Math.sqrt(2150000/(w*h))))
    gl.setSize(w,h,false)
    lens()
  }
  function project(x:number,y:number,z=0){
    point.set(x,y,z).project(camera)
    return {x:(point.x+1)*w/2,y:(1-point.y)*h/2,visible:point.z>=-1&&point.z<=1}
  }
  function inFrame(x:number,y:number){
    const p=project(x,y)
    return p.visible&&p.x>=12&&p.y>=12&&p.x<w-12&&p.y<h-42
  }
  function pick(x:number,y:number){
    ray.setFromCamera(vector.set(2*x/w-1,1-y*2/h),camera)
    let hit=-1,near=Infinity
    for(let i=shift.index;i<boxes.length;i++){
      const {root}=boxes[i]
      bounds.min.copy(root.position).sub(half)
      bounds.max.copy(root.position).add(half)
      if(ray.ray.intersectBox(bounds,point)){
        const d=point.distanceToSquared(camera.position)
        if(d<near){hit=i;near=d}
      }
    }
    return hit
  }
  // Project against the carrier's single horizontal axis. In particular a
  // long vertical thumb drift must not move the trolley sideways.
  function railAt(x:number){
    let low=-12,high=12
    for(let i=0;i<16;i++){
      const mid=(low+high)/2
      if(project(mid,bedTop).x<x)low=mid
      else high=mid
    }
    return (low+high)/2
  }
  function select(id:string){
    if(id==='pan'){pan=!pan;return}
    if(id==='back'){
      if(!saved)return
      pose=saved.pose
      pan=saved.pan
      slide=saved.slide
      saved=undefined
      view=''
    }else if(Object.hasOwn(presets,id)){
      saved=id==='whole'?undefined:saved??{pose:{...pose},pan,slide}
      pose={...presets[id as keyof typeof presets]}
      view=id
      slide=0
      pan=false
    }
    lens()
  }
  function adjust(dx:number,dy:number,zoom=1){
    if(pan){
      const ratio=Math.min(w/fittedWidth,h/fittedHeight)*pose.zoom
      slide=limit(slide-dx/ratio,-7,7)
      pose.y=limit(pose.y+dy/ratio,.5,7)
    }else{
      pose.yaw=limit(pose.yaw-dx*.22,-35,35)
      pose.pitch=limit(pose.pitch+dy*.21,7,81)
    }
    pose.zoom=limit(pose.zoom*zoom,.78,2.45)
    view=''
    lens()
  }
  function draw(){
    resize()
    if(!w||!h)return
    const {time,index,phase}=shift
    if(index!==seenOrder){
      seenOrder=index
      if(!inFrame(shift.x,shift.y)||!inFrame(deck,bedTop))select('whole')
    }
    const departing=phase==='depart'||phase==='done'
    water(time)
    breeze(shift.wind,time)
    lift(shift.rail,shift.hook,shift.top,shift.hovering||phase==='lock'&&shift.age>=.26,time,pose.pitch)
    for(let i=0;i<trucks.length;i++){
      const truck=trucks[i]
      const z=shift.truckZ(i)
      truck.root.visible=z<28&&z> -85
      if(truck.root.visible)truck.update(z,z>=0&&z<4,time)
    }
    for(let i=0;i<orders.length;i++){
      const {root,stain}=boxes[i]
      const loaded=i<index||i===index&&departing
      if(i===index){
        root.position.set(shift.x,shift.y,0)
        root.quaternion.copy(shift.rotation)
      }
      if(loaded)root.position.z=shift.truckZ(i)
      root.visible=root.position.z> -85
      const over=root.position.x>deck-1
      const base=over?bedTop:0
      stain.position.set(root.position.x,base+.024,root.position.z)
      stain.material.opacity=.56*limit(1-(root.position.y-height/2-base)/1.6,0,1)
      stain.visible=root.visible&&!over&&stain.material.opacity>.01
    }
    shadow.visible=!departing&&phase!=='settle'
    const guiding=phase==='carry'||phase==='lower'
    const x=guiding?shift.x:deck
    let floor=x>deck-width?bedTop:0
    if(guiding&&orders.some((o,i)=>i>index&&Math.abs(o.x-x)<width))floor=height
    shadow.position.set(x,floor+.054,0)
    shadow.material.color.setHex(!guiding?0xfff2af:canLand()?0x57ff95:0xffb533)
    shadow.material.opacity=guiding?.96:.74+.24*Math.sin(time*4)
    gl.render(scene,camera)
  }
  function canLand(){
    return shift.releaseWindow
  }
  signal.addEventListener('abort',()=>{
    dispose(scene)
    gl.dispose()
    gl.forceContextLoss()
  },{once:true})
  draw()
  return {draw,project,pick,railAt,adjust,select,canLand,inFrame,
    get pan(){return pan},get id(){return view},get canBack(){return !!saved},
    get scale(){return Math.min(w/fittedWidth,h/fittedHeight)*pose.zoom}}
}
export type PortView=ReturnType<typeof portView>
