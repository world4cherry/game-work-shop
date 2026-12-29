import {Box3,Frustum,MathUtils,Matrix4,Vector3,type OrthographicCamera,type PerspectiveCamera} from 'three'
import type {CameraView,Level,XYZ} from '../engine/types'

type Point={clientX:number,clientY:number}
const distance=(a:Point,b:Point)=>Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)
const {clamp,degToRad,radToDeg}=MathUtils
type OrbitOptions=NonNullable<Level['scene']['orbit']>
type Pose={yaw:number,pitch:number,zoom:number}
type StoredPose=Pose&{center:XYZ,base:XYZ,panMode:boolean}
export type OrbitReading=Pose&Partial<StoredPose>&{
  eye?:XYZ,view?:string|null,canBack?:boolean,saved?:StoredPose|null
}
export type ResolveFocus=(focus:NonNullable<CameraView['focus']>)=>Vector3|undefined
export type CheckCenter=(point:Vector3,eye:Vector3,translation:boolean)=>boolean
const playArea=new Box3(new Vector3(-4,-3,-3.5),new Vector3(4,10,3.5))
const copyPose=(p:StoredPose):StoredPose=>({...p,center:[...p.center],base:[...p.base]})

export function orbitLimits({minPitch=25,maxPitch=85,minZoom=.75,maxZoom=1.8,yawLimit=180}:OrbitOptions){
  return {minPitch,maxPitch,minZoom,maxZoom,yawLimit}
}

export function orbitCamera(camera:OrthographicCamera|PerspectiveCamera,origin:Vector3,
                            options:OrbitOptions){
  const {minPitch,maxPitch,minZoom,maxZoom,yawLimit}=orbitLimits(options)
  const advanced=!!(options.pan||options.views?.length)
  const center=origin.clone(),base=center.clone()
  const initial=camera.position.clone().sub(center)
  const radius=initial.length()
  const defaultPitch=clamp(radToDeg(Math.asin(initial.y/radius)),minPitch,maxPitch)
  const defaultZoom=clamp(1,minZoom,maxZoom)
  let yaw=0,pitch=defaultPitch,panMode=false,view:string|null=null,revision=0
  let saved:StoredPose|null=null
  let checkCenter:CheckCenter|undefined
  function available(point:Vector3,angle:number,tilt:number,translation:boolean){
    if(!checkCenter||point.equals(center))return true
    const eye=new Vector3().setFromSphericalCoords(radius,degToRad(90-tilt),degToRad(angle)).add(point)
    return checkCenter(point,eye,translation)
  }
  function snapshot():StoredPose{
    return {yaw,pitch,zoom:camera.zoom,center:center.toArray(),base:base.toArray(),panMode}
  }
  function read():OrbitReading{
    if(!advanced)return {yaw,pitch,zoom:camera.zoom}
    return {...snapshot(),eye:camera.position.toArray(),view,canBack:!!saved,saved:saved&&copyPose(saved)}
  }
  function update(){
    camera.position.setFromSphericalCoords(radius,degToRad(90-pitch),degToRad(yaw)).add(center)
    camera.lookAt(center)
    // Another pointer can arrive before the next render.
    camera.updateMatrixWorld()
    camera.updateProjectionMatrix()
    if(advanced)revision++
  }
  function rotate(dx:number,dy:number){
    yaw-=dx*.32
    yaw=yawLimit<180?clamp(yaw,-yawLimit,yawLimit):MathUtils.euclideanModulo(yaw+180,360)-180
    pitch=clamp(pitch+dy*.24,minPitch,maxPitch)
    update()
  }
  function scale(factor:number){
    camera.zoom=clamp(camera.zoom*factor,minZoom,maxZoom)
    update()
  }
  // A saved pose is geometry, not a replay of a pointer gesture.
  function pose(value:OrbitReading){
    if(![value.yaw,value.pitch,value.zoom].every(Number.isFinite))
      throw Error('E_FRAMING /scene/orbit 无效镜头姿态')
    yaw=yawLimit<180?clamp(value.yaw,-yawLimit,yawLimit):MathUtils.euclideanModulo(value.yaw+180,360)-180
    pitch=clamp(value.pitch,minPitch,maxPitch)
    camera.zoom=clamp(value.zoom,minZoom,maxZoom)
    if(advanced&&value.center&&value.base){
      center.fromArray(value.center)
      base.fromArray(value.base)
      panMode=!!value.panMode
      view=value.view??null
      saved=value.saved?copyPose(value.saved):null
    }
    update()
  }
  function select(id:string,resolve:ResolveFocus){
    if(!advanced)return false
    if(id==='pan'){
      if(!options.pan)return false
      panMode=!panMode
      revision++
    }else if(id==='reset'){
      pose({yaw:0,pitch:defaultPitch,zoom:defaultZoom,center:origin.toArray(),base:origin.toArray()})
    }else if(id==='back'){
      if(!saved)return false
      pose(saved)
    }else{
      const v=options.views?.find(row=>row.id===id)
      if(!v)return false
      const point=v.focus?resolve(v.focus):v.center&&new Vector3(...v.center)
      if(!point||!point.toArray().every(Number.isFinite))return false
      const angle=v.yaw??yaw,tilt=v.pitch??pitch
      if(![angle,tilt,v.zoom].every(Number.isFinite)||Math.abs(angle)>yawLimit||
        tilt<minPitch||tilt>maxPitch||v.zoom<minZoom||v.zoom>maxZoom||!available(point,angle,tilt,false))return false
      // Save only the first ordinary view. Switching between close-ups must
      // not replace the original centre or the user's previous pan tool.
      pose({yaw:angle,pitch:tilt,zoom:v.zoom,center:point.toArray(),base:point.toArray(),
        saved:saved??snapshot(),view:id,panMode:false})
    }
    return true
  }
  // Establish a fixed screen basis and metres per CSS pixel at the centre.
  // Two different pointer events can describe one symmetric pinch. Scaling
  // the second displacement by the interim zoom would move the centre.
  function plane(width:number,height:number){
    const zoom=camera.zoom,projection=camera.projectionMatrix.elements
    const depth='isPerspectiveCamera' in camera?radius:1
    const right=new Vector3().setFromMatrixColumn(camera.matrixWorld,0)
    const up=new Vector3().setFromMatrixColumn(camera.matrixWorld,1)
    const back=new Vector3().setFromMatrixColumn(camera.matrixWorld,2)
    const unitX=2*depth/(width*projection[0]),unitY=2*depth/(height*projection[5])
    return (dx:number,dy:number,magnification=1,anchor?:Vector3)=>{
      if(!(width>0&&height>0)||![dx,dy,magnification].every(Number.isFinite))return
      camera.zoom=clamp(zoom*magnification,minZoom,maxZoom)
      if(options.pan&&(dx||dy||anchor)){
        const limit=options.pan.limit
        // After orbiting a panned view the old offset may have a depth
        // component. Limit only the circle cut out by this screen plane.
        const offset=(anchor??center).clone().sub(base)
        const axial=offset.dot(back)
        offset.addScaledVector(back,-axial).addScaledVector(right,-dx*unitX).addScaledVector(up,dy*unitY)
        offset.clampLength(0,Math.sqrt(Math.max(0,limit*limit-axial*axial)))
        const next=offset.addScaledVector(back,axial).add(base)
        const delta=next.clone().sub(center)
        // Keep the playable volume in reach even with a very large pan
        // budget. A named view may focus a fixed model outside that volume.
        camera.updateProjectionMatrix()
        const vp=new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
        const frustum=new Frustum()
        function visible(t:number){
          const shift=new Matrix4().makeTranslation(-t*delta.x,-t*delta.y,-t*delta.z)
          frustum.setFromProjectionMatrix(shift.premultiply(vp))
          return frustum.containsPoint(base)||frustum.intersectsBox(playArea)
        }
        if(!visible(1)){
          let a=0,b=1
          for(let i=0;i<32;i++){
            const t=(a+b)/2
            if(visible(t))a=t
            else b=t
          }
          next.copy(center).addScaledVector(delta,a)
        }
        if(!available(next,yaw,pitch,true)){update();return false}
        center.copy(next)
      }
      update()
    }
  }
  camera.zoom=defaultZoom
  update()
  return {rotate,scale,pose,read,select,plane,advanced,canPan:!!options.pan,get revision(){return revision},
    guard:(check:CheckCenter)=>{checkCenter=check}}
}

// Only a gesture that began on the background may rotate or pinch. A second
// finger may land over a movable object without transferring ownership.
export function orbitInput(canvas:HTMLCanvasElement,signal:AbortSignal,orbit:ReturnType<typeof orbitCamera>,
                           blocked:()=>boolean,obstructed?:()=>void){
  const points=new Map<number,PointerEvent>()
  let moving=false
  let shift:ReturnType<typeof orbit.plane>|undefined,pinch=0
  let pairBase:{x:number,y:number,center:Vector3,first:number,frame?:DocumentTimeline['currentTime']}|undefined
  function midpoint(a:Point,b:Point){
    return {x:(a.clientX+b.clientX)/2,y:(a.clientY+b.clientY)/2}
  }
  function cancel(){
    const ids=[...points.keys()]
    points.clear()
    moving=false
    shift=undefined
    pinch=0
    pairBase=undefined
    for(const id of ids) if(canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id)
  }
  function start(e:PointerEvent){
    if(points.has(e.pointerId)||points.size>=2) return
    if(points.size&&(e.pointerType!=='touch'||points.values().next().value?.pointerType!=='touch')) return
    points.set(e.pointerId,e)
    if(orbit.advanced){
      const pair=points.size===2
      const rect=canvas.getBoundingClientRect?.()??{width:innerWidth,height:innerHeight}
      if(pair)pinch=distance(points.values().next().value!,e)
      if(pair||e.button===2||orbit.read().panMode)shift=orbit.plane(rect.width,rect.height)
    }
    try{canvas.setPointerCapture(e.pointerId)}catch{cancel()}
  }
  function move(e:PointerEvent){
    const old=points.get(e.pointerId)
    if(!old) return
    if(blocked()) return cancel()
    if(points.size===2){
      const other=[...points.values()].find(p=>p.pointerId!==e.pointerId)!
      const from=distance(old,other),to=distance(e,other)
      if(shift){
        if(pinch<=4)pinch=to
        const before=midpoint(old,other),mid=midpoint(e,other)
        const dx=mid.x-before.x,dy=mid.y-before.y
        if(!dx&&!dy)return
        // Apply a single contact incrementally from the clipped centre. Keep
        // its starting pose for the other half of a pinch in the same frame.
        const frame=canvas.ownerDocument?.timeline?.currentTime
        if(!pairBase||pairBase.frame!==frame||e.type==='pointerup'||
          pairBase.first===e.pointerId&&(before.x-pairBase.x)*dx+(before.y-pairBase.y)*dy<0){
          pairBase={...before,center:new Vector3(...orbit.read().center!),first:e.pointerId,frame}
        }
        const paired=pairBase.first!==e.pointerId
        const x=paired?mid.x-pairBase.x:dx,y=paired?mid.y-pairBase.y:dy
        if(shift(x,y,pinch>4?Math.max(4,to)/pinch:1,paired?pairBase.center:undefined)===false)obstructed?.()
        // The second contact may also report in pieces. While its motion
        // still closes the midpoint gap, retain the common pose.
        if(paired&&x*dx+y*dy>=0)pairBase=undefined
      }else if(from>4&&to>4)orbit.scale(to/from)
    }else{
      if(!moving && distance(e,old)<=4) return
      moving=true
      if(shift){if(shift(e.clientX-old.clientX,e.clientY-old.clientY)===false)obstructed?.()}
      else orbit.rotate(e.clientX-old.clientX,e.clientY-old.clientY)
    }
    points.set(e.pointerId,e)
  }
  canvas.addEventListener('wheel',e=>{
    if(blocked()||points.size) return
    e.preventDefault()
    const px=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?innerHeight:1)
    orbit.scale(Math.exp(clamp(-px*.0015,-2,2)))
  },{passive:false,signal})
  signal.addEventListener('abort',cancel,{once:true})
  return {start,move,cancel,owns:(id:number)=>points.has(id),get active(){return points.size>0}}
}
