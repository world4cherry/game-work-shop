// Independent CT and RT reconstruction. The local coordinates below come from the
// checked-in contract, never from the replay picker or its validator.
import assert from 'node:assert/strict'
import profiles from '../../workshop/contracts/parts/profiles.json' with {type:'json'}

const eq=assert.deepStrictEqual
const finite=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(Number.isFinite)
const close=(a,b,eps)=>finite(a,b.length)&&a.every((v,i)=>Math.abs(v-b[i])<eps)
const component=(m,[x,y,z],i)=>m[i]*x+m[4+i]*y+m[8+i]*z+m[12+i]

export function project(point,p,code='PROJECTION'){
  assert(finite(point,3)&&finite(p.matrix,16),code)
  const [x,y,z,w]=[0,1,2,3].map(i=>component(p.matrix,point,i))
  assert(w>0&&Math.abs(z)<=w,code)
  return [p.left+p.width*(1+x/w)/2,p.top+p.height*(1-y/w)/2]
}

// The centre may be occluded even when the calibrated surface is visible.
// The named point must agree in local, world and projected coordinates.
export function anchorPoint(level,step,item,p){
  const anchor=step.anchor??'center'
  if(anchor==='center'){
    assert(item.visible===true,'PART_HIDDEN')
    if(item.anchors?.center!==undefined)eq(item.anchors.center,item.center,'PART_ANCHOR')
    assert(close(item.center,project(item.world,p,'PART_ANCHOR'),1e-5),'PART_ANCHOR')
    return item.center
  }
  assert(anchor==='rim'||anchor==='face','PART_ANCHOR')
  const control=level.objects.find(x=>x.id===step.target)?.controls?.find(c=>c.part===step.part)
  const profile=profiles.find(x=>x.id===control?.partProfile&&x.partId===item.partId)
  const local=profile?.anchors[anchor],surface=item.surfaces?.[anchor]
  assert(local&&profile.id===item.partProfile&&control.id===item.controlId&&finite(item.matrix,16),'PART_ANCHOR')
  assert(surface?.visible===true&&surface.reason===null,'PART_HIDDEN')
  const world=[0,1,2].map(i=>component(item.matrix,local,i))
  assert(close(surface.world,world,1e-8)&&close(surface.point,project(world,p,'PART_ANCHOR'),1e-5),'PART_ANCHOR')
  eq(item.anchors?.[anchor],surface.point,'PART_ANCHOR')
  return surface.point
}

function pose(o){
  assert(finite(o?.center,3)&&finite(o.base,3)&&typeof o.panMode==='boolean'&&
    [o.yaw,o.pitch,o.zoom].every(Number.isFinite)&&o.zoom>0,'VIEW_POSE')
  const {yaw,pitch,zoom,center,base,panMode}=o
  return {yaw,pitch,zoom,center,base,panMode}
}

export function checkOrbit(o,radius){
  const saved=pose(o)
  assert(finite(o.eye,3)&&o.canBack===(o.saved!==null),'VIEW_POSE')
  if(o.saved===null)eq(o.view,null,'VIEW_POSE')
  else {
    assert(typeof o.view==='string','VIEW_POSE')
    pose(o.saved)
  }
  const yaw=o.yaw*Math.PI/180,pitch=o.pitch*Math.PI/180
  const xyz=[Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)]
  assert(radius>0&&close(o.eye,xyz.map((u,i)=>o.center[i]+u*radius),1e-5),'VIEW_POSE')
  return saved
}
export const radiusOf=o=>Math.hypot(...o.eye.map((x,i)=>x-o.center[i]))

export function transition(cfg,initial,draw,view,after){
  const before=draw.orbit,radius=radiusOf(initial)
  const previous=checkOrbit(before,radius),actual=checkOrbit(after,radius)
  if(view==='pan'){
    assert(cfg?.pan,'VIEW_POSE')
    eq(after,{...before,panMode:!before.panMode},'VIEW_POSE')
  }else if(view==='reset'){
    assert(cfg?.pan||cfg?.views?.length,'VIEW_POSE')
    eq(after,initial,'VIEW_POSE')
  }else{
    let expected=before.saved
    if(view==='back'){
      assert(expected&&after.saved===null,'VIEW_POSE')
    }else{
      const preset=cfg?.views?.find(v=>v.id===view)
      assert(preset&&preset.label===draw.viewButtons[view].label,'VIEW_POSE')
      const {focus}=preset
      const center=!focus?preset.center:focus.part?
        draw.parts?.[focus.object]?.[focus.part]?.world:draw.focusOrigins?.[focus.object]
      expected={center,base:center,yaw:preset.yaw??before.yaw,pitch:preset.pitch??before.pitch,
        zoom:preset.zoom,panMode:false}
      eq([after.view,after.saved],[view,before.saved??previous],'VIEW_POSE')
    }
    const angle=actual.yaw-expected.yaw
    assert(Math.abs(angle-360*Math.round(angle/360))<1e-10,'VIEW_POSE')
    eq({...actual,yaw:expected.yaw},expected,'VIEW_POSE')
  }
}

// A pan can reach its configured limit before the last move. The plane,
// optical settings, saved view and distance to the centre must stay fixed.
export function panGesture(events,initial,limit){
  const start=events[0],radius=radiusOf(initial)
  assert(start.hitId===null&&initial.panMode===true&&limit>0,'PAN')
  eq(start.orbit,initial,'PAN')
  const ref=checkOrbit(initial,radius)
  let moved=false
  for(const e of events){
    assert(e.isTrusted===true&&e.gesture==='camera'&&e.capturedId===null,'PAN')
    const o=e.orbit,current=checkOrbit(o,radius)
    eq([{...current,center:ref.center},o.view,o.saved],[ref,initial.view,initial.saved],'PAN')
    const delta=o.center.map((v,i)=>v-ref.center[i])
    const axial=delta.reduce((sum,x,i)=>sum+x*(initial.eye[i]-ref.center[i]),0)/radius
    assert(Math.abs(axial)<1e-6&&Math.hypot(...o.center.map((x,i)=>x-o.base[i]))<=limit+1e-6,'PAN')
    moved||=Math.hypot(...delta)>0
  }
  assert(moved||!events.some(e=>e.type==='pointermove'),'PAN')
}
