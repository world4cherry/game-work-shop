// Rigid calibration box. Do not load historical layouts or gameplay assets.
import assert from 'node:assert/strict'
import {plan,foundation,scene,calibration,initial,lens,cameraSpec,sub,dot} from './geometry.mjs'

function marker(T) {
  const geometry=new T.BoxGeometry(...foundation.motion.size)
  return {body:new T.Mesh(geometry,new T.MeshBasicMaterial()),points:geometry.getAttribute('position').array}
}

function checkFrame(row,view,spec,points,start,safe,budget,seconds){
  const c=view.camera
  c.updateMatrixWorld(true)
  const m=c.projectionMatrix.clone().multiply(c.matrixWorldInverse).elements
  const [w,h]=spec.viewport
  let overflow=-Infinity,minD=Infinity,maxD=-Infinity,tail=Infinity
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity
  for(let i=0;i<points.length;i+=3){
    const x=start[0]+points[i],y=start[1]+points[i+1],z=start[2]+points[i+2]
    const cx=x*m[0]+y*m[4]+z*m[8]+m[12]
    const cy=x*m[1]+y*m[5]+z*m[9]+m[13]
    const cz=x*m[2]+y*m[6]+z*m[10]+m[14]
    const cw=x*m[3]+y*m[7]+z*m[11]+m[15]
    if(!(cw>0&&Math.abs(cz)<cw))throw Error('marker clipped at depth')
    tail=Math.min(tail,x)
    minD=Math.min(minD,cz/cw)
    maxD=Math.max(maxD,cz/cw)
    const px=(1+cx/cw)*w/2,py=(1-cy/cw)*h/2
    left=Math.min(left,px)
    top=Math.min(top,py)
    right=Math.max(right,px)
    bottom=Math.max(bottom,py)
    overflow=Math.max(overflow,Math.abs(cx/cw)*w/2-safe.a,Math.abs(cy/cw)*h/2-safe.b)
  }
  assert(overflow<=budget.cropPx,'marker outside safe area '+overflow)
  const eye=c.position.toArray()
  const back=c.matrixWorld.elements.slice(8,11)
  const angle=Math.acos(Math.min(1,Math.max(-1,dot(back,spec.back))))*180/Math.PI
  assert(angle<=budget.angleDeg,'victory rotation')
  const delta=sub(eye,spec.eye)
  const retreat=dot(delta,spec.back)
  const offAxis=Math.hypot(...delta.map((x,i)=>x-retreat*spec.back[i]))
  assert(offAxis<1e-7&&retreat>=-1e-7,'non-axial camera displacement')
  assert.equal(c.zoom,spec.pose.zoom)
  const projection=c.projectionMatrix.elements[0]
  const effective=projection*w/2
  const extra=spec.type==='perspective'?retreat:spec.focus/effective-1
  if(spec.type==='perspective')assert(Math.abs(effective-spec.focus)<1e-6,'changed focal length')
  else assert(Math.abs(retreat)<1e-7,'moved orthographic camera')
  assert(extra>=row.previous-1e-7,'zoom-in during victory')
  row.previous=extra
  // Retain the measured matrix and screen bounds. A separate reviewer can
  // project the registered box corners without loading the rendering stack.
  row.frames.push({seconds,position:start,viewport:spec.viewport,matrix:m,
    bounds:{left,top,right,bottom},eye,angle,tail,overflow,minD,maxD,extra})
}
export function motionCases({trial,stress,T,viewCamera,presentationLens}){
  const fixture=stress.trial,{body,points}=marker(T)
  assert.equal(fixture.shape,'box')
  assert.equal(points.length,fixture.vertexCount*3)
  assert.deepEqual(plan.profiles.map(p=>p.profile).sort(),[...fixture.profiles].sort())
  const base=scene(fixture.scene),motion=base.onWin[0].motion
  const from=base.objects.find(o=>o.id===motion.target).position
  assert.equal(motion.target,fixture.target)
  assert.equal(motion.finish.axis,'x')
  assert.equal(motion.finish.direction,1)
  for(const profile of plan.profiles)for(const angles of fixture.orientations){
    for(const sizes of fixture.layouts)trial(['motion',profile.key,angles,sizes.map(s=>s.join('x')).join('-')].join('/'),record=>{
      const l=calibration(fixture.scene,profile.key)
      if(angles==='fixed')delete l.scene.orbit
      const pose=angles==='fixed'?initial(l.scene):{yaw:angles[0],pitch:angles[1],zoom:angles[2]}
      const v=viewCamera(l)
      v.orbit?.pose(pose)
      Object.assign(record,{scene:fixture.scene,profile:profile.key,pose,fixed:!l.scene.orbit,
        size:foundation.motion.size,layouts:sizes})
      let active,safe,spec
      record.previous=0
      record.frames=[]
      for(let f=0;f<fixture.frames;f++){
        const t=f/(fixture.frames-1),seconds=t*motion.seconds
        const pos=from.map((x,k)=>x+t*(motion.to[k]-x))
        body.position.set(...pos)
        if(!f||(sizes.length>1&&fixture.layoutSwitches.includes(f))){
          const size=sizes[f?fixture.layoutSwitches.indexOf(f)+1:0]
          const before=active?.extra??0
          v.fit(...size,true)
          active?.restore(true)
          safe=lens(l,size,true)
          spec=cameraSpec(safe,pose,size)
          active=presentationLens(v.camera,v.framing.read(),body,motion,seconds,before)
        }
        active.apply(seconds)
        checkFrame(record,v,spec,points,pos,safe,fixture,seconds)
      }
      assert(record.frames[0].tail<=motion.finish.line&&record.frames.at(-1).tail>motion.finish.line,'tail did not pass')
      if(angles==='fixed')assert.equal(v.orbit,undefined)
      if(pose.zoom<=1&&sizes.length===1&&angles!=='fixed')assert(record.previous<1e-7,'unexpected retreat')
      active.restore()
      assert(Math.hypot(...sub(v.camera.position.toArray(),spec.eye))<1e-6)
      assert(Math.abs(v.camera.projectionMatrix.elements[0]*spec.viewport[0]/2-spec.focus)<1e-6)
      record.restored=true
    })
  }
  body.geometry.dispose()
  body.material.dispose()
}
