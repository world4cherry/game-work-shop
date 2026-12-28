// Independent reconstruction. This file uses only the calibration registration,
// measurement files and Node built-ins. No player, geometry engine or browser.
import assert from 'node:assert/strict'
import {readFileSync as read} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {plan,foundation,registration,foundationPin,calibration,sha,sub,dot,lens,cameraSpec} from './geometry.mjs'

const pressure=read(new URL('expectations/pressure.v2.json',import.meta.url))
assert.equal(sha(pressure),'660f9bb9fec9360d1df7fbb01cb3ca191b78f8e01ca058ab055a0bfa9ad650ad','E_PRESSURE_PLAN')
const {parent,trial}=JSON.parse(pressure)
assert.equal(parent,registration)
const label='标尺已越线'
export const matrix=plan.profiles.flatMap(({key})=>[
  {key,name:'oblique',yaw:-45,zoom:1,windows:[[1280,720]]},
  {key,name:'depart',yaw:-90,zoom:1.8,windows:[[1280,720]]},
  {key,name:'approach',yaw:90,zoom:1.8,windows:[[1280,720]]},
  {key,name:'rotate',yaw:-45,zoom:1.8,windows:[[390,844],[844,390],[390,844]],touch:true}
])
export const group=r=>r.key+'-'+r.name
export const json=value=>JSON.stringify(value)+'\n'
const box=(at,size,color)=>({shape:'box',at,size,color})

// Both ends of the asymmetric two-piece marker are registered. The extended
// start tests a clipped initial pose in addition to the standard crossing.
export function documents(run){
  const id='calibration-'+group(run),revision=1,title='运动标尺',task='点击蓝色按钮，观察标尺是否完整越线'
  const original=calibration(trial.scene,run.key),{size,from,to,line}=foundation.motion
  const position=run.name==='depart'?[-to[0],from[1],from[2]]:from.slice()
  const level={id,revision,schemaVersion:1,seed:71,
    scene:{...original.scene,title,task,template:'studio@1',gravity:[0,0,0]},
    objects:[
      {id:'marker',prefab:'box@1',position,size,physics:{type:'kinematic'}},
      {id:'start',prefab:'box@1',position:[0,.2,1.5],size:[1.12,.32,.94],
        physics:{type:'fixed'},behaviors:[{type:'click',action:'toggle'}]}
    ],zones:[],winCondition:{type:'compare',target:'start',property:'on',op:'==',value:true},
    onWin:[{type:'showSuccess',message:label,motion:original.onWin[0].motion}]}
  const [w,h,d]=size
  const art={schemaVersion:1,title,task,credit:'标尺校准',
    palette:{sky:'#F3EFE4',base:'#CADBD4',accent:'#1C6D74'},navigation:[],placements:[],assets:[],
    models:[
      {bind:'marker',parts:[box([-.15,0,0],[w-.3,h,d],'#E06432'),box([(w-.3)/2,.07,0],[.3,h-.14,d-.32],'#73392B')]},
      {bind:'start',parts:[box([0,0,0],level.objects[1].size,'#2969C8')]},
      {parts:[box([0,-.07,0],[9.2,.14,2.1],'#BADAD4'),box([line,.008,0],[.045,.016,2.1],'#06382E'),
        ...Array.from({length:17},(_,i)=>box([(i-8)/2,.01,.86],[.024,.02,i%2?.17:.32],'#34635E'))]}
    ]}
  const navigation={schemaVersion:1,entries:[{id,revision,label:title}],defaultKey:id+'@'+revision}
  return {level,art,navigation}
}

const {min,max,abs,hypot}=Math
const close=(a,b,e,label)=>assert(abs(a-b)<=e,label+' '+a+' vs '+b)
const same=(a,b,e,label)=>{
  assert.equal(a.length,b.length,label)
  a.forEach((x,i)=>close(x,b[i],e,label+'['+i+']'))
}
const row=(m,i)=>[m[i],m[i+4],m[i+8]]
const size=v=>hypot(...v)
const angle=(v,u)=>Math.acos(min(1,max(-1,dot(v,u)/size(v)/size(u))))*180/Math.PI

export function witness(run,actual){
  assert.deepEqual(actual,documents(run),'wrong calibration documents')
  const {level,art}=actual
  const motion=level.onWin[0].motion
  assert.equal(motion.target,trial.target)
  const from=level.objects.find(o=>o.id===trial.target).position.map(Math.fround)
  const points=[]
  for(const part of art.models.find(m=>m.bind===trial.target).parts){
    assert.equal(part.shape,'box')
    for(let bits=0;bits<8;bits++)points.push(part.at.map((x,i)=>
      Math.fround(x+(bits&(1<<i)?1:-1)*Math.fround(part.size[i]/2))))
  }
  const extents=op=>[0,1,2].map(k=>op(...points.map(p=>p[k])))
  const low=extents(min),high=extents(max)
  same(sub(high,low),foundation.motion.size,1e-6,'marker size')
  return {level,motion,from,points,low,high}
}

// Required axial displacement in metres (perspective) or fractional increase
// in the orthographic frustum. Evaluate both endpoints of each layout segment.
function demand(points,position,spec,l){
  let need=0
  for(const point of points){
    const v=point.map((x,k)=>x+position[k]-spec.eye[k])
    const d=-dot(v,spec.back)
    const fit=spec.focus*max(abs(dot(v,spec.right))/l.a,abs(dot(v,spec.up))/l.b)
    need=max(need,l.type==='perspective'?max(fit-d,spec.near+plan.projection.margin-d):fit-1)
  }
  return need
}

function segment(model,run,pose,frame,previous){
  const {level,points,motion}=model
  const {width,height}=frame.rect,viewport=[width,height]
  const l=lens(level,viewport,true)
  const spec=cameraSpec(l,pose,viewport)
  const required=demand(points,frame.position,spec,l)
  const start=max(previous,required)
  const end=max(start,demand(points,motion.to,spec,l))
  return {revision:frame.framing.revision,l,spec,start,end,required,elapsed:frame.elapsed}
}

function checkCamera(frame,view,seconds){
  const {l,spec,start,end,elapsed}=view
  const {framing:f,rect}=frame
  assert.equal(f.profile,l.profile)
  assert.equal(f.uniform,false)
  assert.equal(f.insets.left,0)
  assert.equal(f.insets.right,0)
  close(max(f.insets.top,f.insets.bottom),rect.height/2-plan.projection.bufferPx-l.b,1e-7,'HUD reservation')
  close(f.scale,l.scale,l.scale*plan.thresholds.scaleRelative,'centre scale')
  same([f.safe.halfWidth,f.safe.halfHeight],[l.a,l.b],1e-7,'safe limits')
  same([rect.width,rect.height],spec.viewport,1e-7,'viewport')
  assert.deepEqual(f.viewport,rect)
  assert.equal(f.zoom,spec.pose.zoom)
  const proportion=elapsed===seconds?1:(frame.elapsed-elapsed)/(seconds-elapsed)
  const expected=start+(end-start)*proportion
  const delta=sub(f.eye,spec.eye),retreat=dot(delta,spec.back)
  const axialError=hypot(...delta.map((x,i)=>x-retreat*spec.back[i]))
  const m=f.matrix,u=row(m,0),v=row(m,1)
  const angleDeg=max(angle(u,spec.right),angle(v,spec.up))
  assert(angleDeg<=trial.angleDeg,'orientation changed')
  const focal=size(u)*rect.width/2
  const perspective=l.type==='perspective'
  const extra=perspective?retreat:spec.focus/focal-1
  assert(axialError<=plan.thresholds.eyeM,'non-axial retreat')
  if(perspective)close(focal,spec.focus,spec.focus*1e-6,'focal length')
  else close(retreat,0,plan.thresholds.eyeM,'orthographic displacement')
  close(extra,expected,1e-6,'presentation adjustment')
  close(f.displayFactor,perspective?l.R/(l.R+extra):1/(1+extra),1e-6,'display factor')
  const expectedMatrix=spec.matrix.slice()
  for(let i=0;i<4;i++){
    if(perspective)expectedMatrix[12+i]-=expected*dot(row(spec.matrix,i),spec.back)
    else for(const r of [0,1])expectedMatrix[4*i+r]/=1+expected
  }
  same(m,expectedMatrix,plan.thresholds.matrixRelative,'projection')
  return {extra,expected,angleDeg,axialError,retreat}
}

function checkMesh(points,position,m,rect,safe,screen){
  let overflow=-Infinity,minDepth=Infinity,maxDepth=-Infinity
  const [x0,y0,z0]=position
  const col=i=>x0*m[i]+y0*m[i+4]+z0*m[i+8]+m[i+12]
  const x=col(0),y=col(1),z=col(2),w=col(3)
  same(screen,[rect.left+rect.width*(1+x/w)/2,rect.top+rect.height*(1-y/w)/2],
    plan.thresholds.endpointPx,'projected marker centre')
  for(const [a,b,c] of points){
    const cw=w+a*m[3]+b*m[7]+c*m[11],cz=z+a*m[2]+b*m[6]+c*m[10]
    if(!(cw>0&&abs(cz)<cw))throw Error('marker clipped at depth')
    minDepth=min(minDepth,cz/cw)
    maxDepth=max(maxDepth,cz/cw)
    const dx=abs((x+a*m[0]+b*m[4]+c*m[8])/cw)*rect.width/2
    const dy=abs((y+a*m[1]+b*m[5]+c*m[9])/cw)*rect.height/2
    overflow=max(overflow,dx-safe.a,dy-safe.b)
  }
  assert(overflow<=trial.cropPx,'marker cropped by '+overflow+' CSS pixels')
  return {overflow,minDepth,maxDepth}
}

export function verify(model,run,data){
  const {motion,from,points,low,high}=model
  const {history,draws,events,samples,before}=data
  const {seconds,to}=motion
  checkSession(model,run,data)
  assert.deepEqual(before.orbit,run.orbit)
  assert.equal(before.framing.displayFactor,1)
  assert(!before.dialog&&!before.active)
  assert.equal(events.length,1,'multiple or absent success events')
  assert.deepEqual(events[0],{events:1,tick:history[0].tick})
  assert.equal(history.filter(f=>f.pageShown).length,1,'duplicate success page')
  assert(history.at(-1).pageShown&&history.at(-1).elapsed===seconds)
  assert(history.length>3&&history.length===samples.length+1,'missing presentation draw')
  assert.equal(history[0].elapsed,0)
  assert.equal(history.at(-2).elapsed,seconds)
  assert.equal(draws.length,samples.length)
  const windows=[],checks=[]
  let view,previous=0
  for(const [i,f] of samples.entries()){
    const d=draws[i],h=history[i]
    assert(f.ready&&f.active,'stale camera during animation')
    assert.equal(f.dialog,i===samples.length-1,'early or missing success page')
    assert.equal(f.rendered,before.rendered+i+1,'observer missed a draw')
    assert.equal(f.framing.generation,before.framing.generation)
    assert.equal(f.framing.draw,before.framing.draw+i+1,'unexpected extra render')
    assert.equal(f.framing.uniform,false)
    assert.deepEqual(f.orbit,run.orbit)
    assert.equal(d.seq,f.rendered)
    assert.equal(d.tick,events[0].tick)
    assert.equal(h.tick,d.tick)
    assert.equal(f.framing.tick,d.tick)
    assert.deepEqual(d.projection,{...f.rect,matrix:f.framing.matrix})
    assert.equal(f.elapsed,h.elapsed)
    if(i){
      assert(f.elapsed>=samples[i-1].elapsed,'elapsed reversal')
      assert(f.now>samples[i-1].now,'duplicate frame')
    }
    const expected=from.map((x,k)=>x+(to[k]-x)*f.elapsed/seconds)
    same(f.position,expected,1e-6,'marker motion')
    same(h.position,expected,1e-6,'recorded movement')
    same(h.bounds.min,low.map((x,k)=>x+expected[k]),1e-6,'near bounds')
    same(h.bounds.max,high.map((x,k)=>x+expected[k]),1e-6,'far bounds')
    const {left,top,width,height}=f.rect
    assert(left>=0&&top>=0&&left+width<=f.size[0]+.01&&top+height<=f.size[1]+.01,'canvas outside window')
    if(!windows.length||windows.at(-1).join()!==f.size.join())windows.push(f.size)
    if(!view||view.revision!==f.framing.revision){
      view=segment(model,run,run.orbit,f,previous)
      if(!i&&run.yaw===-90)assert(view.required>0,'expected an initially clipped marker')
    }
    const camera=checkCamera(f,view,seconds)
    assert(camera.extra>=previous-1e-7,'zoom-in during presentation')
    previous=camera.extra
    const mesh=checkMesh(points,f.position,f.framing.matrix,f.rect,view.l,d.screen.marker)
    checks.push({...camera,...mesh,tail:h.bounds.min[0],elapsed:f.elapsed})
  }
  assert.deepEqual(windows,run.windows,'missed a viewport change')
  const line=motion.finish.line
  assert(checks[0].tail<=line&&checks.at(-1).tail>line,'marker tail did not pass the line')
  if(run.zoom===1)assert(previous<1e-7,'unnecessary camera adjustment')
  if(abs(run.yaw)===90)assert(previous>1e-5,'expected additional framing')
  return {
    checks,
    summary:{
      frames:samples.length,verticesPerFrame:points.length,windows,
      firstExtra:checks[0].extra,lastExtra:previous,tail:checks.at(-1).tail,
      maxAngleDeg:max(...checks.map(c=>c.angleDeg)),maxOffAxisM:max(...checks.map(c=>c.axialError)),
      maxCropPx:max(0,...checks.map(c=>c.overflow)),events:events.length
    }
  }
}

function checkSession(model,run,data){
  const {initial,final,fresh,orbit}=run
  const key=group(run),expected=matrix.find(m=>group(m)===key)
  assert(expected,'unknown scenario')
  for(const [field,value] of Object.entries(expected))assert.deepEqual(run[field],value)
  assert.deepEqual(run.errors,[])
  assert.match(run.dialog,/挑战成功/)
  assert(run.dialog.includes(label))
  assert.deepEqual(initial.orbit,{yaw:0,pitch:68,zoom:1})
  close(orbit.yaw,run.yaw,.32,'requested yaw')
  assert.equal(orbit.pitch,68)
  assert.equal(orbit.zoom,run.zoom)
  for(const state of [initial,final,fresh]){
    assert(state.ready&&!state.controlled)
    assert.equal(state.level,model.level.id)
    assert.equal(state.framing.profile,model.level.scene.framing.profile)
  }
  assert(!initial.active&&!fresh.active&&final.active)
  assert.deepEqual(final.orbit,orbit)
  assert.deepEqual(fresh.orbit,initial.orbit,'restart orbit')
  assert.deepEqual(fresh.screen,initial.screen,'restart projection')
  assert.deepEqual(fresh.framing.eye,initial.framing.eye)
  assert.deepEqual(fresh.framing.matrix,initial.framing.matrix)
  assert.equal(fresh.framing.displayFactor,1)
  assert(fresh.framing.generation>initial.framing.generation)
  assert.equal(fresh.status,initial.status)
  assert.equal(fresh.received,0)
  assert.equal(fresh.events,0)
  assert(!fresh.dialog&&final.dialog)
  same(fresh.position,model.from,1e-6,'restart position')
  const type=run.touch?'touch':'mouse'
  const down=data.input.filter(e=>e.type==='pointerdown'&&e.hitId==='start')
  const up=data.input.filter(e=>e.type==='pointerup'&&e.capturedId==='start')
  assert(down.length===1&&up.length===1,'unpaired trigger')
  const a=down[0],b=up[0]
  assert(a.visible&&a.pointerType===type&&b.pointerType===type&&a.pointerId===b.pointerId&&b.hitId==='start','wrong trigger')
  assert(a.seq<b.seq&&a.tick<=b.tick&&b.tick+1===data.events[0]?.tick,'trigger ordering')
  assert(data.input.some(e=>e.gesture==='camera'&&e.type==='pointermove'),'missing camera gesture')
}

export function controls(model,run,data){
  const rejected=[]
  for(const [name,mutate,reason] of [
    ['missing-draw',(_,d)=>d.samples.splice(1,1),/missing presentation draw/],
    ['motion',(_,d)=>d.samples[1].position[0]+=.1,/marker motion/],
    ['boundary',(_,d)=>d.history[1].bounds.min[0]-=.5,/near bounds/],
    ['camera',(_,d)=>d.samples[1].framing.eye[0]+=.5,/non-axial retreat|presentation adjustment|orthographic displacement/],
    ['screen',(_,d)=>d.draws[1].screen.marker[0]+=3,/projected marker centre/],
    ['repeated-success',(_,d)=>d.history[1].pageShown=true,/duplicate success page/],
    ['restart',r=>r.fresh.orbit.zoom=1.3,/restart orbit/],
    ['wrong-hit',(_,d)=>d.input.find(e=>e.capturedId==='start'&&e.type==='pointerup').hitId=null,/wrong trigger/]
  ]){
    const r=structuredClone(run),d=structuredClone(data)
    mutate(r,d)
    assert.throws(()=>verify(model,r,d),reason,name)
    rejected.push(name)
  }
  verify(model,run,data)
  return rejected
}

export function audit(directory,report=JSON.parse(read(join(directory,'report.json')))){
  const load=(file,digest)=>{
    const bytes=read(join(directory,file))
    assert.equal(sha(bytes),digest,'changed evidence '+file)
    return bytes
  }
  const opening=JSON.parse(load('start.json',report.opening))
  assert.deepEqual(opening.matrix,matrix)
  assert.equal(opening.registration,registration)
  assert.equal(opening.foundationPin,foundationPin)
  assert.equal(opening.pressure,sha(pressure))
  assert.equal(report.rows.length,matrix.length)
  let frames=0,rejections=0
  for(const [i,recipe] of matrix.entries()){
    const name=group(recipe),row=report.rows[i]
    assert.equal(row.file,name+'.json')
    const {run,data}=JSON.parse(load(row.file,row.sha256))
    assert(run.pass&&row.pass)
    assert.equal(group(run),name)
    const expected=documents(recipe)
    for(const [part,doc] of Object.entries(expected)){
      const file='levels/'+expected.level.id+'/1/'+part+'.json'
      assert.deepEqual(JSON.parse(load(file,opening.inputs[file])),doc)
    }
    const phases=['before','start',recipe.touch?'landscape':'middle','end','won','restart']
    assert.deepEqual(Object.keys(run.images).sort(),phases.map(p=>name+'-'+p+'.png').sort())
    for(const [file,digest] of Object.entries(run.images)){
      const png=load(file,digest)
      assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
      assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],file.endsWith('-landscape.png')?recipe.windows[1]:recipe.windows[0])
    }
    const model=witness(recipe,expected),result=verify(model,run,data)
    assert.deepEqual(row.result,result.summary)
    assert.deepEqual(run.result,result.summary)
    assert.deepEqual(data.checks,result.checks)
    assert.deepEqual(run.rejected,controls(model,run,data))
    frames+=result.summary.frames
    rejections+=run.rejected.length
  }
  assert.equal(frames,report.frames)
  assert.equal(report.passed,matrix.length)
  assert.equal(report.sourceStable,true)
  return {cases:matrix.length,frames,rejections}
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  assert.equal(process.argv.length,3,'ride-proof.mjs EVIDENCE_DIRECTORY')
  const dir=resolve(process.argv[2]),report=JSON.parse(read(join(dir,'report.json')))
  assert.equal(report.pass,true)
  const result=audit(dir,report)
  assert.deepEqual(result,report.audit)
  console.log(JSON.stringify(result))
}
