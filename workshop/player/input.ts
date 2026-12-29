import {MathUtils,Plane,Vector3,type Ray} from 'three'
import {orbitInput,type OrbitReading} from './orbit'
import type {ViewButton} from './view-buttons'
import './lift.css'
import type {Sim} from '../engine/world'
import type {bindView,PickEvidence} from './stage'
import type {PartProjection,PartTarget,Surface} from './part-targets'
import {beginPartDrag} from './part-drag'
import type {DragIssue} from './strict-drag'
import type {buildEffects} from './effects'
import type {ControlledTime} from './controlled'

type Item=Sim['items'][number]
type RailGrip={x:number,y:number,dx:number,dy:number,along:number}
type Drag={offset:Vector3,plane:Plane,last:Vector3,lag:Vector3,moved:boolean,suspended?:boolean,rebased?:boolean,rail?:RailGrip}
type Action=
  | {mode:'pending',since:number,down:PointerEvent,at:PointerEvent,stop:()=>void,ring:HTMLElement}
  | {mode:'push',plane:Plane}
  | {mode:'carry',start:number,from:number,height:number,at:PointerEvent,raising:boolean,helper?:PointerEvent,stop?:()=>void}
type End='pointerup'|'pointercancel'|'lostpointercapture'|'blur'|'hidden'|'resize'|'orientation'|'stale'|
  'secondary'|'abort'|'pause'|'locked'|'blocked'|'degraded'
type MechanicalGrip={pressSequence:number,pressQ:number,wasLatched:boolean}
type KeyGrip=MechanicalGrip&{pressGroup?:string,cancelFor?:string}
type LatchGrip=MechanicalGrip&{detached:boolean}
type Grip={target:PartTarget,gestureId:number,at:PointerEvent,moved:boolean,pose:number[],
  key?:KeyGrip,latch?:LatchGrip,activated?:boolean,
  controlId?:string,strict?:boolean,drag?:ReturnType<typeof beginPartDrag>,delta?:number,inside?:boolean,restRelease?:boolean}
type Press={item:Item,id:number,x:number,y:number,drag?:Drag,action?:Action,part?:Grip}
type Feedback=ReturnType<typeof buildEffects>
const waitMs=500,riseMs=150
const touch=(e:PointerEvent)=>e.pointerType==='touch'
const tolerance=(e:PointerEvent)=>touch(e)?8:4
const up=new Vector3(0,1,0)
// Near the perspective horizon a pixel can produce metres of travel. Freeze
// planar input above the horizon and below a 1:20 downward slope.
const stableRay=(dy:number)=>dy<=-.05
const eventTime=(e:PointerEvent)=>e.timeStamp>0?Math.min(performance.now(),e.timeStamp):performance.now()
const planeAt=(v:Vector3)=>new Plane(new Vector3(0,1,0),-v.y)

// A raised opening projects to a different point on the pickup plane. Ease
// towards its actual height only near the visible opening and after travel.
// Leave a central dead band for precise drags. Sweep and snap remain physical.
function aimAtOpening(item:Item,ray:Ray,pos:Vector3){
  const snap=item.snap
  if(snap?.aimHeight===undefined)return
  const aim=ray.intersectPlane(new Plane(up,-snap.aimHeight),new Vector3())
  if(!aim)return
  const [x,,z]=snap.position,r=snap.radius
  const range=Math.hypot(aim.x-x,aim.z-z)
  const travel=Math.hypot(pos.x-item.start[0],pos.z-item.start[2])
  const delta=aim.sub(pos).setY(0)
  const shift=Math.max(0,delta.length()-.55*r)
  // At grazing angles a grip near the end of a long object can project
  // outside the table before the pointer reaches the opening.
  const reach=1.25*r+1.2*shift
  if(shift>0&&range<reach){
    const strength=(1-MathUtils.smoothstep(range,0,reach))*MathUtils.smoothstep(travel,0,r)
    pos.addScaledVector(delta.normalize(),strength*shift)
  }
}
function showProgress(e:PointerEvent){
  const ring=document.createElement('div')
  ring.id='lift-ring'
  ring.setAttribute('aria-label','长按拿起')
  const dy=touch(e)?63:39
  ring.style.left=Math.max(23,Math.min(innerWidth-23,e.clientX))+'px'
  ring.style.top=(e.clientY>dy+23?e.clientY-dy:e.clientY+dy)+'px'
  document.body.append(ring)
  return ring
}

export function controls(canvas:HTMLCanvasElement, signal:AbortSignal, sim:Sim,
                         ui:ReturnType<typeof bindView>, effects:Feedback, blocked:()=>boolean,time?:ControlledTime){
  const now=()=>time?time.now():performance.now()
  const elapsedSince=(start:number,e?:PointerEvent)=>time?time.elapsed(start):(e?eventTime(e):now())-start
  function defer(ms:number,run:()=>void){
    if(time)return time.defer(ms,run)
    const handle=setTimeout(run,ms)
    return ()=>clearTimeout(handle)
  }
  let press:Press|undefined
  let serial=0,noticeUntil=0,notice='',waitingFor:PartTarget|undefined
  function partNotice(message='部件已锁定，暂不可操作',returningPart?:PartTarget){
    notice=message
    waitingFor=returningPart
    noticeUntil=now()+1250
  }
  let gaugeUntil=0,gauge:Grip|undefined
  let returning:PartTarget|undefined,returnUntil=0
  let lastPartEnd:{objectId:string,part:string,partId:string,pointerId:number,gestureId:number,termination:End}|null=null
  const cancelledParts=new Set<number>()
  const ignored=new Set<number>()
  const advanced=!!ui.orbit?.advanced
  const camera=ui.orbit&&orbitInput(canvas,signal,ui.orbit,()=>blocked()||!!press,
    ()=>partNotice('镜头移动受阻，请换个方向或重置镜头'))
  const viewport=()=>canvas.getBoundingClientRect?.()??{
    left:0,top:0,width:globalThis.innerWidth,height:globalThis.innerHeight
  }
  let basis:Pick<DOMRect,'left'|'top'|'width'|'height'>
  let pose:ReturnType<NonNullable<typeof ui.orbit>['read']>|undefined
  let layout:number|undefined,ratio:number
  // Native input can precede the next resize callback. Also handle a canvas
  // translated inside a page, which does not trigger a ResizeObserver at all.
  function stale(){
    if(!press&&!camera?.active)return false
    // An orbit can legitimately receive many deltas before its next draw.
    // A held object must continue to use the view where it was acquired.
    if(press&&ui.viewReady?.()===false)return true
    if(press&&pose&&ui.orbit){
      const current=ui.orbit.read()
      if(pose.yaw!==current.yaw||pose.pitch!==current.pitch||pose.zoom!==current.zoom)return true
    }
    if(ui.framing&&layout!==ui.framing.read().revision||(ui.framing||ui.hasParts||advanced)&&ratio!==(globalThis.devicePixelRatio??1))return true
    const r=viewport()
    return r.left!==basis.left||r.top!==basis.top||r.width!==basis.width||r.height!==basis.height
  }
  let received=0,missUntil=0
  let railNotice:'end'|'blocked'|undefined,railUntil=0
  function clearRailNotice(){railNotice=undefined}
  const samples:{type:string,tick:number,time:number,x:number,y:number,hitId:string|null,capturedId:string|null,
    seq:number,receivedAt:number,units?:number,captured:ReturnType<NonNullable<typeof ui.center>>|null,
    gesture:'camera'|'view'|'drag'|'click'|'part'|Action['mode']|null,orbit:OrbitReading|null,
    view?:string,viewButton?:ViewButton,viewBefore?:OrbitReading,viewAccepted?:boolean,drawSeq?:number,
    center?:number[]|null,visible?:boolean,isTrusted?:boolean,button?:number,
    hitPart?:string|null,hitPartId?:string|null,capturedPart?:string|null,capturedPartId?:string|null,
    hitMesh?:string|null,nodePath?:string|null,partCenter?:number[]|null,partVisible?:boolean,capturedPartCenter?:number[]|null,
    partProfile?:string,partAnchors?:PartProjection['anchors'],partSurfaces?:PartProjection['surfaces'],dragIssue?:DragIssue,
    gestureId?:number|null,moved?:boolean,termination?:End|null,tap?:boolean,
    pressGroup?:string,pressSequence?:number,pressQ?:number,wasLatched?:boolean,latched?:boolean,activated?:boolean,
    cancelFor?:string,latchQ?:number,cycle?:number,detached?:boolean,returning?:boolean,returnSource?:PartProjection['returnSource'],
    controlId?:string,partGesture?:string,deltaRatio?:number,degraded?:boolean,fallback?:boolean,inside?:boolean,restRelease?:boolean,
    pointerId:number,pointerType:string,ray?:PickEvidence,actionIndex?:number}[]=[]
  const busy=()=>blocked()||!!press||!!camera?.active
  function selectView(id:string){
    if(!advanced||busy()||!ui.viewReady()||!ui.partsReady())return false
    if(!ui.orbit!.select(id,ui.resolveFocus)){
      partNotice('当前目标不可用，请返回或重置镜头')
      return false
    }
    gauge=undefined
    noticeUntil=0
    if(id==='pan')partNotice(ui.orbit!.read().panMode?'拖动空白处平移镜头':'拖动空白处转动视角')
    return true
  }
  function recordView(e:PointerEvent,view:string,viewButton:ViewButton,viewBefore:OrbitReading,drawSeq:number){
    if(import.meta.env.MODE!=='observe')return
    const sample:typeof samples[number]={type:e.type,view,viewButton,viewBefore,drawSeq,seq:++received,tick:sim.tick,
      time:e.timeStamp,receivedAt:performance.now(),pointerId:e.pointerId,pointerType:e.pointerType,
      isTrusted:e.isTrusted,button:e.button,x:e.clientX,y:e.clientY,gesture:'view',orbit:ui.orbit!.read(),
      hitId:null,capturedId:null,captured:null,center:null,visible:false,...(time?{units:time.units}:{}),
      ...(e.type==='pointerup'?{viewAccepted:false}:{})}
    samples.push(sample)
    if(samples.length>6000)samples.splice(0,1000)
    return (accepted:boolean)=>{
      sample.viewAccepted=accepted
      sample.orbit=ui.orbit!.read()
    }
  }
  function identity(grip:Grip){
    const {objectId,part,partId}=grip.target
    return {objectId,part,partId,pointerId:grip.at.pointerId,gestureId:grip.gestureId}
  }
  // Pointer capture outlives mechanical control. A return is autonomous
  // even if it finishes before this same finger is lifted.
  function detached(grip:Grip){
    if(!grip.latch)return false
    const {objectId,part}=grip.target
    return grip.latch.detached ||= sim.controls.detached(objectId,part,grip.latch.pressSequence)
  }
  function latchSample(grip:Grip){
    const state=sim.controls.get(grip.target.objectId,grip.target.part)
    return {...grip.latch,detached:detached(grip),latchQ:state?.q,cycle:state?.cycle,latched:!!state?.latched,
      returning:!!state?.returning,...(state?.returnSource?{returnSource:state.returnSource}:{})}
  }
  function record(e:PointerEvent,item?:Item,ray?:PickEvidence,actionIndex?:number,
                  termination:End|null=null,grip=press?.part,synthetic=false,
                  rejected?:{controlId:string,drag:NonNullable<Grip['drag']>}){
    if(termination&&grip)lastPartEnd={...identity(grip),termination}
    if(import.meta.env.MODE==='observe'){
      const type=synthetic?'pointercancel':e.type,down=type==='pointerdown'
      const hit=synthetic?undefined:down?item:ui.pick(e,undefined,value=>{ray=value})
      const head=ray?.hits[0],target=grip?.target
      const projected=synthetic?undefined:ui.partPoints?.(true)
      const point=head?.id&&head.part?projected?.[head.id]?.[head.part]:undefined
      const captured=target?projected?.[target.objectId]?.[target.part]:undefined
      const seq=++received
      const now=performance.now()
      if(grip&&target)sim.recordPart?.({seq,type,id:target.objectId,part:target.part,partId:target.partId,
        pointerId:e.pointerId,gestureId:grip.gestureId,moved:grip.moved,termination})
      samples.push({seq,type,tick:sim.tick,time:synthetic?now:e.timeStamp,receivedAt:now,x:e.clientX,y:e.clientY,ray,
        ...(advanced?{button:e.button,isTrusted:e.isTrusted}:{}),
        ...(time?{units:time.units}:{}),
        ...(actionIndex!==undefined?{actionIndex}:{}),
        ...(point?.partProfile?{partProfile:point.partProfile,partAnchors:point.anchors,partSurfaces:point.surfaces}:{}),
        ...(grip?.key&&target?{...grip.key,activated:!!grip.activated,
          latched:sim.controls.get(target.objectId,target.part)?.latched??grip.key.wasLatched}:{}),
        ...(grip?.latch?{...latchSample(grip),activated:false}:{}),
        ...(rejected?{controlId:rejected.controlId,partGesture:rejected.drag.gesture,deltaRatio:0,
          degraded:true,dragIssue:rejected.drag.issue,fallback:false}:{}),
        ...(grip?.controlId?{controlId:grip.controlId,partGesture:grip.drag?.gesture,deltaRatio:grip.delta??0,
          ...(grip.drag?.issue?{dragIssue:grip.drag.issue}:{}),
          degraded:!!grip.drag?.degraded,fallback:!!grip.drag?.fallback,inside:grip.inside,restRelease:grip.restRelease}:{}),
        ...(ui.hasParts?{hitPart:head?.part??null,hitPartId:head?.partId??null,
          hitMesh:head?.mesh??null,nodePath:head?.nodePath??null,partCenter:point?.center??null,partVisible:point?.visible??false,
          capturedPart:target?.part??null,capturedPartId:target?.partId??null,capturedPartCenter:captured?.center??null,
          gestureId:grip?.gestureId??null,moved:grip?.moved??false,termination,
          tap:!!grip&&!grip.latch&&termination==='pointerup'&&!grip.moved&&
            (grip.key?!!grip.inside:head?.id===target?.objectId&&head?.part===target?.part)}:{}),
        captured:item&&!down&&!synthetic&&ui.center?ui.center(item):null,
        gesture:grip?'part':camera?.owns(e.pointerId)?'camera':item?.locked||rejected?null:press?.action?.mode??(item?.drag?'drag':item?.click?'click':null),
        orbit:ui.orbit?.read()??null,
        ...(hit&&ui.center?ui.center(hit):{center:null,visible:false}),
        pointerId:e.pointerId,pointerType:e.pointerType,
        hitId:hit?.s.id??null,capturedId:target?.objectId??(down?null:item?.s.id??null)})
      if(samples.length>6000) samples.splice(0,1000)
    }
  }
  function stopProgress(a:Extract<Action,{mode:'pending'}>){
    a.stop()
    a.ring.remove()
  }
  function disconnect(id:number){
    if(canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id)
  }
  function clear(keepPointer=false){
    const current=press
    press=undefined
    ui.setAnchor?.()
    const a=current?.action
    if(a?.mode==='pending') stopProgress(a)
    if(a?.mode==='carry')a.stop?.()
    if(a?.mode==='carry'&&a.helper)disconnect(a.helper.pointerId)
    if(current&&!keepPointer)disconnect(current.id)
    return current
  }
  function cancel(e?:PointerEvent,reason:End='blocked',keepPointer=false){
    // A normal pointerup also generates lostpointercapture after clear().
    if(e&&ignored.delete(e.pointerId))return
    if(!e)missUntil=0
    if(!e||camera?.owns(e.pointerId)){
      if(e) record(e)
      camera?.cancel()
    }
    if(e&&endHelper(e))return
    if(e && e.pointerId!==press?.id) return
    clearRailNotice()
    const current=clear(keepPointer)
    if(current?.drag||current?.action?.mode==='push') sim.release(current.item,true)
    if(current?.part){
      if(current.part.controlId&&!signal.aborted&&!detached(current.part))
        sim.controls.cancel(current.item.s.id,current.part.target.part)
      gauge=undefined
      current.part.delta=0
      cancelledParts.add(current.id)
      record(e??current.part.at,current.item,undefined,undefined,
        e?.type==='lostpointercapture'?'lostpointercapture':e?.type==='pointercancel'?'pointercancel':reason,current.part,!e)
    }else if(e)record(e,current?.item)
  }
  function endHelper(e:PointerEvent){
    const a=press?.action
    if(a?.mode!=='carry'||a.helper?.pointerId!==e.pointerId)return false
    a.helper=undefined
    disconnect(e.pointerId)
    return true
  }
  function choose(p:Press,e?:PointerEvent){
    const a=p.action
    if(press!==p || a?.mode!=='pending')return
    if(blocked()||signal.aborted||stale()||!canvas.hasPointerCapture(p.id)){cancel();return}
    // A move or release queued during a slow frame still belongs to its
    // original time, even when dispatched after the long-press deadline.
    const elapsed=elapsedSince(a.since,e)
    const carry=elapsed>=waitMs
    if(!carry&&(!e||Math.hypot(p.x-e.clientX,p.y-e.clientY)<=tolerance(a.down))){
      // A timer can wake a fraction of one millisecond early.
      if(e)a.at=e
      else a.stop=defer(Math.ceil(waitMs-elapsed),()=>choose(p))
      return
    }
    const point=new Vector3()
    // A dynamic object may have rolled away during the hold. Do not grab air.
    if(ui.pick(a.down,point)!==p.item){cancel();return}
    if(carry){
      const center=new Vector3().copy(p.item.body.translation())
      if(!sim.grab(p.item)){cancel();return}
      p.drag={plane:planeAt(point),offset:center.clone().sub(point),last:center,lag:new Vector3(),moved:false}
      p.action={mode:'carry',start:now(),from:center.y,
        height:Math.max(center.y,p.item.drag?.carryHeight??center.y),at:a.at,raising:true}
      if(time&&time.units%50!==0)p.action.stop=time.defer(riseMs,()=>{
        if(press===p&&p.action?.mode==='carry'&&p.action.raising)sync()
      })
      effects.play('grab')
    }else{
      if(!sim.beginPush(p.item,point)){cancel();return}
      p.action={mode:'push',plane:planeAt(point)}
    }
    ui.setAnchor?.(p.item,point)
    stopProgress(a)
  }
  function start(e:PointerEvent){
    const right=e.button===2&&!!ui.orbit?.canPan
    if(blocked()||e.button!==0&&!right)return
    ignored.delete(e.pointerId)
    if(stale())return cancel(undefined,'stale')
    if(!press&&!camera?.active){
      if(ui.viewReady?.()===false||ui.partsReady?.()===false){
        if(ui.hasGuardedParts)partNotice('画面更新中，请稍后再按')
        return
      }
      const {left,top,width,height}=viewport()
      basis={left,top,width,height}
      pose=ui.framing||ui.hasParts?ui.orbit?.read():undefined
      layout=ui.framing?.read().revision
      ratio=globalThis.devicePixelRatio??1
    }
    if(press){
      if(advanced&&press.part&&e.pointerId!==press.id){
        ignored.add(e.pointerId)
        return
      }
      const a=press.action
      if(touch(e)&&!e.isPrimary){
        if(press.part&&touch(press.part.at)&&e.pointerId!==press.id){
          // End the first owner's session before starting a pinch. Neither
          // finger is eligible for a new one-finger action during this pair.
          const first=press.part.at
          cancel(undefined,'secondary',!!camera)
          if(camera){
            camera.start(first)
            camera.start(e)
            record(e)
          }
        }else if(a?.mode==='carry'&&touch(a.at)&&!a.helper){
          try{canvas.setPointerCapture(e.pointerId);a.helper=e}catch{cancel()}
        }else if(press.item.drag?.rail||(!a&&!press.drag))cancel()
      }
      return
    }
    if(!e.isPrimary&&!camera?.active){
      if(advanced)ignored.add(e.pointerId)
      return
    }
    if(e.isPrimary)cancelledParts.clear()
    noticeUntil=0
    gauge=undefined
    returnUntil=0
    missUntil=0
    clearRailNotice()
    const point=new Vector3()
    // Count accepted actions before grab() can append one. Two presses
    // can belong to the same next simulation step.
    const actionIndex=import.meta.env.MODE==='observe'?sim.pendingActionCount?.():undefined
    let ray:PickEvidence|undefined
    let surface:Surface|undefined
    let obscured=false
    const item=ui.pick(e,point,import.meta.env.MODE==='observe'?value=>{ray=value}:undefined,
      ui.hasParts||advanced?value=>{surface=value}:undefined,ui.hasGuardedParts?()=>{obscured=true}:undefined)
    if(advanced&&camera&&(camera.active||right)){
      camera.start(e)
      if(camera.owns(e.pointerId))record(e,item,ray,actionIndex)
      else ignored.add(e.pointerId)
      return
    }
    if(!camera?.active&&item&&surface?.target){
      const target=surface.target
      const state=sim.controls.get(item.s.id,target.part)
      if(item.locked||item.resetting||item.escaped||state&&(!state.enabled||state.returning||state.spec.driver==='link')){
        if(state?.returning)partNotice('正在回程，复位后再按',target)
        else partNotice()
        record(e,item,ray,actionIndex,'locked')
        return
      }
      // Validate a strict start before notifying controls or subscribers.
      const drag=state?.spec.strict?beginPartDrag(state.spec,[e.clientX,e.clientY],ui.partBasisAt(target,point)):undefined
      if(state&&drag?.degraded){
        partNotice(drag.issue==='center'?'请按住外缘，绕中心转动':'看不清运动方向，请调整视角')
        record(e,item,ray,actionIndex,'degraded',undefined,false,{controlId:state.spec.id,drag})
        return
      }
      const wasLatched=!!state?.latched
      if(state&&!sim.controls.down(item.s.id,target.part)){
        partNotice()
        record(e,item,ray,actionIndex,'locked')
        return
      }
      const grip:Grip={target,at:e,gestureId:++serial,moved:false,pose:target.node.matrixWorld.toArray()}
      if(state){
        if(target.pressGroup||target.cancelFor||state.spec.latch){
          const start={pressQ:target.paintedQ!,wasLatched,pressSequence:sim.controls.sequence(item.s.id,target.part)!}
          if(state.spec.latch)grip.latch={...start,detached:false}
          else grip.key=target.cancelFor?{...start,cancelFor:target.cancelFor}:{...start,pressGroup:target.pressGroup}
        }
        grip.controlId=state.spec.id
        grip.strict=state.spec.strict
        grip.drag=drag??beginPartDrag(state.spec,[e.clientX,e.clientY],ui.partBasisAt(target,point))
        gauge=grip
      }
      press={item,id:e.pointerId,x:e.clientX,y:e.clientY,part:grip}
      record(e,item,ray,actionIndex)
      try{canvas.setPointerCapture(e.pointerId)}catch{cancel(undefined,'lostpointercapture')}
      if(press?.part)invalidPart(press)
      return
    }
    if(camera?.active || !item || item.locked || !(item.drag||item.click)){
      if(obscured&&!camera?.active)partNotice(camera?'部件被挡住了，请转动视角再试':'部件被挡住了，请按可见面')
      if(camera?.active||!ui.hasParts&&!advanced||!surface||surface.background)camera?.start(e)
      record(e,item,ray,actionIndex)
      return
    }
    const next:Press={item,id:e.pointerId,x:e.clientX,y:e.clientY}
    if(ui.framing&&item.drag&&!stableRay(ui.aim(e).direction.y))return
    if(item.drag?.gesture==='pushLift'){
      const since=time?time.now():eventTime(e)
      next.action={mode:'pending',since,down:e,at:e,
        stop:defer(time?waitMs:Math.max(0,since+waitMs-now()),()=>choose(next)),ring:showProgress(e)}
    }else if(item.drag){
      const p=new Vector3().copy(item.body.translation())
      // For perspective, the plane through the centre changes the apparent
      // distance of an off-centre surface point as it moves across the screen.
      const plane=planeAt(point)
      if(!ui.aim(e).intersectPlane(plane,point))return
      let rail:RailGrip|undefined
      if(ui.framing&&item.drag.rail){
        const dir=ui.railDirection(point,item.s.physics.translations?.[0]?0:2)
        if(!dir)return
        rail={x:e.clientX,y:e.clientY,dx:dir.x,dy:dir.y,along:0}
      }
      if(!sim.grab(item))return
      ui.setAnchor?.(item,point)
      next.drag={plane,offset:p.clone().sub(point),last:p,lag:new Vector3(),moved:false,rail}
      if(item.drag.lift||item.drag.liftMode==='adaptive') dragTo(e,item,next.drag)
      effects.play('grab')
    }
    press=next
    record(e,item,ray,actionIndex)
    try{ canvas.setPointerCapture(e.pointerId) }catch{ cancel() }
  }
  function dragTo(e:PointerEvent,item:Item,drag:Drag,height?:number){
    const ray=ui.aim(e)
    const vertical=item.drag?.liftMode==='vertical'
    // Fixed-camera kinematic drags predate ray-compensated carrying. Their
    // waypoints refer to the original XZ plane, even for tall lifts.
    const planar=!ui.orbit&&item.s.physics.type==='kinematic'&&item.drag?.liftMode!=='adaptive'
    // A vertical carry uses the original surface plane for XZ and the world
    // up axis for height. Neither the lift animation nor the helper finger
    // should turn sub-threshold jitter into horizontal travel.
    let hit=(vertical||ui.framing)&&!stableRay(ray.direction.y)?null:ray.intersectPlane(drag.plane,new Vector3())
    if(hit&&drag.rail){
      // Keep the raw horizon check. Then remove perpendicular screen drift
      // BEFORE unprojecting: a vertical swipe can change world X in perspective.
      const r=drag.rail
      const along=(e.clientX-r.x)*r.dx+(e.clientY-r.y)*r.dy
      // A roundoff-only delta must not spend blocked travel or clear its cue.
      if(Math.abs(along-r.along)>1e-7)r.along=along
      const axisRay=ui.aim({clientX:r.x+r.dx*r.along,clientY:r.y+r.dy*r.along})
      hit=stableRay(axisRay.direction.y)?axisRay.intersectPlane(drag.plane,hit):null
    }
    if(ui.framing){
      if(!hit){drag.suspended=true;return}
      if(drag.suspended){
        // The 150 ms lift can finish while the original ray is unavailable.
        // Apply only its elapsed height through the normal collision sweep,
        // then rebase on the reachable pose (also for ray-aligned lifts).
        if(height!==undefined&&height!==item.destination[1]){
          const [x,,z]=item.destination
          sim.move(item,[x,item.start[1],z],up,height)
        }
        // Rebase the original contact plane at the last reachable pose.
        // Never charge travel through the horizon to the first valid ray.
        const axis=vertical||planar?up:ray.direction.clone().divideScalar(ray.direction.y)
        drag.last.fromArray(item.destination).addScaledVector(axis,item.start[1]-item.destination[1])
        drag.offset.subVectors(drag.last,hit)
        drag.lag.set(0,0,0)
        drag.suspended=false
        // The pointer may now be metres away from the held object. Until a
        // fresh pickup, keep motion relative and let only the physical pose
        // decide whether a release is close enough to snap.
        drag.rebased=true
        return
      }
    }
    if(!vertical&&(!hit||Math.abs(ray.direction.y)<1e-6)) return
    const travel=vertical&&!drag.moved?null:hit
    const pos=travel ? travel.add(drag.offset) : drag.last.clone()
    if(vertical&&travel&&!drag.rebased)aimAtOpening(item,ray,pos)
    if(ui.framing&&item.drag?.rail){
      // Sideways motion must not consume any blocked travel on the rail.
      const cross=item.s.physics.translations?.[0]?2:0
      pos.setComponent(cross,drag.last.getComponent(cross))
    }
    // Discard blocked travel, then close the gap gradually as the pointer moves.
    // A stationary pointer (including pointerup) cannot spend old motion in one jump.
    const correction=.45*pos.distanceTo(drag.last)
    drag.last.copy(pos)
    drag.lag.setLength(Math.max(0,drag.lag.length()-correction))
    const target=pos.sub(drag.lag).toArray()
    const actual=height!==undefined
      ? sim.move(item,target,vertical?up:ray.direction.clone().divideScalar(ray.direction.y),height)
      : item.drag?.lift||item.drag?.liftMode==='adaptive'
      ? sim.move(item,target,planar?up:ray.direction.clone().divideScalar(ray.direction.y))
      : sim.move(item,target)
    if(actual){
      drag.lag.subVectors(drag.last,actual)
      if(item.drag?.rail){
        const axis=item.s.physics.translations?.[0]?0:2
        drag.lag.setComponent(axis===0?2:0,0)
        // Compare only the legal axis. Orthogonal finger drift is not a collision.
        // Pointerup at the last coordinate spends no travel and must not erase the cue.
        if(correction>0){
          const [lo,hi,pitch]=item.drag.rail
          const requested=target[axis],bounded=MathUtils.clamp(requested,lo,hi)
          const tolerance=pitch*.04
          railNotice=Math.abs(bounded-actual.getComponent(axis))>tolerance?'blocked':
            Math.abs(requested-bounded)>tolerance?'end':undefined
          railUntil=now()+850
        }
      }
    }
  }
  function follow(p:Press,e:PointerEvent){
    const a=p.action
    if(a?.mode==='push'){
      const ray=ui.aim(e)
      const pos=(ui.framing||p.item.drag?.liftMode==='vertical')&&!stableRay(ray.direction.y)
        ?null:ray.intersectPlane(a.plane,new Vector3())
      // Keeping the previous constraint alive would keep applying force.
      if(!pos&&ui.framing)return cancel()
      if(pos)sim.push(p.item,pos)
    }else if(a?.mode==='carry'&&p.drag){
      a.at=e
      p.drag.moved ||= Math.hypot(p.x-e.clientX,p.y-e.clientY)>tolerance(e)
      const t=Math.min(1,elapsedSince(a.start)/riseMs)
      a.raising=t<1
      dragTo(e,p.item,p.drag,a.from+(a.height-a.from)*t*t*(3-2*t))
    }
  }
  function adjust(p:Press,dy:number){
    const a=p.action
    // A suspended ray has no usable contact plane. Never queue changes
    // for re-entry. The original timed lift continues on its own clock.
    if(a?.mode!=='carry'||p.drag?.suspended)return
    a.height=Math.min(Math.max(6,a.from),Math.max(0,a.height+dy))
    follow(p,a.at)
  }
  canvas.addEventListener('wheel',e=>{
    if(blocked()||press?.action?.mode!=='carry')return
    e.preventDefault()
    if(stale())return cancel()
    adjust(press,-e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?innerHeight:1)*.002)
  },{passive:false,signal})
  // A mouse menu can arrive after pointerup has released the pan capture.
  // Leave keyboard menus and the existing touch-lift policy independent.
  canvas.addEventListener('contextmenu',e=>{
    if(ui.orbit?.canPan&&e.button===2&&(!('pointerType' in e)||e.pointerType==='mouse'))e.preventDefault()
    const a=press?.action
    if(a?.mode==='pending'&&touch(a.down)||a?.mode==='carry'&&touch(a.at))e.preventDefault()
  },{signal})
  function move(e:PointerEvent){
    if(ignored.has(e.pointerId))return
    if(stale())return cancel(undefined,'stale')
    if(camera?.owns(e.pointerId)){
      camera.move(e)
      record(e)
      return
    }
    if(!press)return
    if(blocked())return cancel()
    const a=press.action
    if(a?.mode==='carry'&&a.helper?.pointerId===e.pointerId){
      adjust(press,(a.helper.clientY-e.clientY)*.01)
      // Advance the baseline even if this sample was discarded.
      a.helper=e
      return
    }
    if(e.pointerId!==press.id)return
    if(press.part){
      if(invalidPart(press))return
      updatePart(press,e)
      record(e,press.item)
      invalidPart(press)
      return
    }
    choose(press,e)
    if(!press)return
    const {item,drag,x,y}=press
    record(e,item)
    if(press.action)follow(press,e)
    else if(drag){
      drag.moved ||= Math.hypot(x-e.clientX,y-e.clientY)>3
      dragTo(e,item,drag)
    }else if(Math.hypot(x-e.clientX,y-e.clientY)>10){
      cancel()
    }
  }
  function invalidPart(p:Press){
    if(!p.part)return false
    if(!canvas.hasPointerCapture(p.id)){cancel(undefined,'lostpointercapture');return true}
    if(detached(p.part))return false
    const state=p.part.controlId?sim.controls.get(p.item.s.id,p.part.target.part):undefined
    // Disabling a control cancels its logical grip. An enable in the same
    // step may restore eligibility but cannot revive that old grip.
    if(!p.item.alive||p.item.locked||p.item.resetting||p.item.escaped||
      p.part.controlId&&(!state?.enabled||!state.active)){
      partNotice()
      cancel(undefined,'locked')
      return true
    }
    return false
  }
  function updatePart(p:Press,e:PointerEvent){
    const grip=p.part!
    grip.at=e
    grip.moved ||= Math.hypot(p.x-e.clientX,p.y-e.clientY)>(grip.strict?0:tolerance(e))
    if(detached(grip)){grip.delta=0;return}
    if(grip.drag&&grip.moved){
      const delta=grip.drag.move([e.clientX,e.clientY])
      grip.delta=Number.isFinite(delta)?delta:0
      if(grip.delta)sim.controls.drag(p.item.s.id,grip.target.part,grip.delta)
    }
  }
  function finish(e:PointerEvent){
    if(ignored.delete(e.pointerId))return
    if(stale())return cancel(undefined,'stale')
    if(camera?.owns(e.pointerId)){
      camera.move(e)
      record(e)
      camera.cancel()
      return
    }
    if(endHelper(e))return
    if(cancelledParts.delete(e.pointerId))return
    if(!press){if(!blocked())record(e);return}
    if(e.pointerId!==press.id)return
    if(blocked()) return cancel(e)
    if(press.part){
      if(invalidPart(press))return
      updatePart(press,e)
      if(invalidPart(press))return
      const grip=press.part
      if(grip.controlId&&!detached(grip)){
        const target=grip.target
        let hit:Surface|undefined
        const owner=ui.pick(e,undefined,undefined,surface=>{hit=surface})
        const state=sim.controls.get(target.objectId,target.part)!
        grip.restRelease=state.spec.type==='press'&&!grip.moved&&!hit?.target&&(!owner||owner===press.item)&&
          ui.releaseAtRest(target,e,grip.key?.pressQ??state.spec.initial,hit?.distance??Infinity,grip.key?grip.pose:undefined)
        const needsTap=!!grip.key||state.spec.type==='toggle'
        grip.inside=grip.restRelease||hit?.target===target&&(!needsTap||!grip.moved)
        const prior=state.activations
        sim.controls.up(target.objectId,target.part,grip.inside)
        grip.activated=state.activations>prior
        if(grip.activated){
          effects.play?.('hit')
          effects.burst?.(e.clientX,e.clientY)
        }
      }
      if(grip.controlId)gaugeUntil=now()+1050
      record(e,press.item,undefined,undefined,'pointerup')
      clear()
      return
    }
    choose(press,e)
    if(!press)return
    const {item,drag,x,y,action}=press
    record(e,item)
    if(action?.mode==='push'||action?.mode==='carry'){
      follow(press,e)
      if(!press)return
      if(drag?.suspended)return cancel()
      clear()
      sim.release(item)
      if(action.mode==='carry')effects.play('drop')
      if(item.locked)effects.burst(e.clientX,e.clientY)
      return
    }
    clear()
    if(drag){
      // A tap lifts along the camera ray. Dropping vertically from there
      // would move the object sideways even though the pointer did not move.
      if(!drag.moved && Math.hypot(x-e.clientX,y-e.clientY)<=3 && item.s.physics?.type==='dynamic'
          && (item.drag?.lift||item.drag?.liftMode==='adaptive')){
        sim.release(item,true)
        return
      }
      dragTo(e,item,drag)
      if(drag.suspended){sim.release(item,true);return}
      sim.release(item)
      effects.play('drop')
      if(item.locked) effects.burst(e.clientX,e.clientY)
    }else if(item.click&&Math.hypot(x-e.clientX,y-e.clientY)<=10){
      // Pointer capture can deliver a release just outside the canvas.
      // A projected triangle beyond the visible edge is not a tap target.
      const rect=canvas.getBoundingClientRect?.()
      const outside=rect&&(e.clientX<rect.left||e.clientX>=rect.right||e.clientY<rect.top||e.clientY>=rect.bottom)
      let onPart=false
      if(outside||ui.pick(e,undefined,undefined,surface=>{onPart=!!surface.target})!==item||onPart){
        if(item.alive&&item.wander&&item.click.action==='eliminate')missUntil=now()+800
      }else if(sim.click(item)){
        effects.play('hit')
        effects.burst(e.clientX,e.clientY)
      }
    }
  }
  canvas.addEventListener('pointerdown',start,{signal})
  canvas.addEventListener('pointermove',move,{signal})
  canvas.addEventListener('pointerup',finish,{signal})
  canvas.addEventListener('pointercancel',cancel,{signal})
  canvas.addEventListener('lostpointercapture',cancel,{signal})
  window.addEventListener('blur',()=>cancel(undefined,'blur'),{signal})
  if(ui.hasParts||advanced)document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel(undefined,'hidden')},{signal})
  // A pointerup from the old projection must never be interpreted with the
  // new camera. This clears pending timers, both captures and camera pinches.
  const resized=()=>cancel(undefined,'resize')
  const rotated=()=>cancel(undefined,'orientation')
  window.addEventListener('resize',resized,{signal})
  window.addEventListener('orientationchange',rotated,{signal})
  window.screen?.orientation?.addEventListener('change',rotated,{signal})
  window.visualViewport?.addEventListener('resize',resized,{signal})
  signal.addEventListener('abort',()=>cancel(undefined,'abort'),{once:true})
  // Reject a stale driver before the solver uses it, even when a CSS
  // translation produces neither a resize nor a new pointer event.
  function cancelStale(){
    if((ui.framing||ui.hasParts||advanced)&&stale())cancel(undefined,'stale')
    else if(press?.part)invalidPart(press)
  }
  function sync(){
    if(stale())return cancel(undefined,'stale')
    if(blocked()||sim.hold.events||(press&&(press.drag||press.action?.mode==='push')&&!press.item.dragging))return cancel()
    for(const target of ui.latches??[]){
      if(!sim.controls.get(target.objectId,target.part)?.returning)continue
      returning=target
      returnUntil=now()+950
      break
    }
    if(!press)return
    if(press.part){invalidPart(press);return}
    const a=press.action
    if(a?.mode==='pending'){
      a.ring.style.setProperty('--angle',liftProgress()*360+'deg')
    }else if(a?.mode==='carry'&&a.raising)follow(press,a.at)
  }
  function liftProgress(){
    const a=press?.action
    return a?.mode==='pending'?Math.min(1,elapsedSince(a.since)/waitMs):0
  }
  return {cancel,cancelStale,sync,samples,busy,selectView,recordView,get received(){return received},get pressed(){return press?.item},
    clearRailNotice,get railNotice(){return railUntil>now()?railNotice:undefined},
    get missed(){return missUntil>now()},
    get gesture(){return press?.part?'part':press?.action?.mode??'idle'},
    get activePart(){return press?.part?.target},
    get partNotice(){
      if(noticeUntil<=now()||waitingFor&&!sim.controls.get(waitingFor.objectId,waitingFor.part)?.returning)return ''
      return notice
    },
    get gauge(){
      // External completion can start after the last grip hint expired, or
      // a physical cancel button may be the last control that was touched.
      const automatic=!press&&returning&&now()<returnUntil?returning:undefined
      const current=automatic?undefined:gauge
      const target=automatic??current?.target
      if(!target||(!automatic&&!press?.part&&now()>gaugeUntil))return
      const {objectId,part,descriptor}=target
      const state=sim.controls.get(objectId,part)
      if(!state)return
      return {state,label:target.profile?.label??descriptor.tags[0],unit:descriptor.joint!.unit,gesture:current?.drag?.gesture,
        ...(current?.key?{key:current.key,inside:current.inside,activated:current.activated}:{}),
        ...(current?.latch?{detached:detached(current),held:press?.part===current}:{}),
        ...(current?.drag?.issue?{dragIssue:current.drag.issue}:{}),
        degraded:current?.drag?.degraded??false}
    },
    get lastPartEnd(){return lastPartEnd},
    get capture(){
      if(!press?.part)return null
      const p=press.part
      return {...identity(p),moved:p.moved,start:[press.x,press.y],current:[p.at.clientX,p.at.clientY],pose:p.pose,
        ...p.key,
        ...(p.latch?latchSample(p):{}),
        ...(p.controlId?{controlId:p.controlId,gesture:p.drag?.gesture,degraded:!!p.drag?.degraded,
          ...(p.drag?.issue?{dragIssue:p.drag.issue}:{}),
          fallback:!!p.drag?.fallback}:{})}
    },
    get carryPointer(){
      const a=press?.action
      if(a?.mode==='carry')return {clientX:a.at.clientX,clientY:a.at.clientY,
        ...(press?.drag?.suspended?{suspended:true}:{})}
    },
    get liftProgress(){return liftProgress()},
    get carryHeight(){return press?.action?.mode==='carry'?press.action.height:null}}
}
