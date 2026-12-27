// node qa/foundation/kinematics.mjs <new-directory>
// V09/V10: only the observed side uses the runtime and Three. Expected
// transforms below use independent component arithmetic and fixed test data.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import {createRequire} from 'node:module'
import {dirname,join,resolve} from 'node:path'

const require=createRequire(new URL('../../workshop/package.json',import.meta.url))
const {Group}=require('three')
const {tsImport}=require('tsx/esm/api')
const {createControls}=await tsImport('../../workshop/engine/controls.ts',import.meta.url)
const {jointMotion}=await tsImport('../../workshop/player/joint-motion.ts',import.meta.url)
const {partRecord}=await tsImport('../../workshop/contracts/parts.ts',import.meta.url)
assert.equal(process.argv.length,3,'node qa/foundation/kinematics.mjs <new-directory>')
const root=resolve(import.meta.dirname,'../..'),out=resolve(process.argv[2])
fs.mkdirSync(dirname(out),{recursive:true})
fs.mkdirSync(out)
const put=(name,data)=>fs.writeFileSync(join(out,name),JSON.stringify(data,null,2)+'\n',{flag:'wx'})
const hash=b=>createHash('sha256').update(b).digest('hex')
const sources=Object.fromEntries(['qa/foundation/kinematics.mjs','workshop/engine/controls.ts',
  'workshop/player/joint-motion.ts','workshop/contracts/parts/records.ts','workshop/contracts/parts/observations.json']
  .map(path=>[path,hash(fs.readFileSync(join(root,path)))]))
const scales=[.5,2],origin=[1.25,-.75,2.5],steps=6
const tolerance={positionMm:.001,pivotMm:.001,angleDeg:.001,ratio:1e-9,value:1e-9}
const probes=[
  {asset:'nvidia-simready/appliance-radio-old-a01@1',partId:'button4',node:11,name:'button4',
    sha256:'32dc75e40b9ff90eff0e482da1fdd2c4c32ac9e9bdababed066b300195bcaa89',
    rest:.00045572221279144287,down:-.008315280079841614,
    xyz:[.008764009922742844,.19131527841091156,.04426182806491852],point:[0,.002111,.002111]},
  {asset:'cozy-home/spray-bottle@1',partId:'trigger',node:2,name:'spray-bottle_trigger',
    sha256:'0797e877b464cafc3fa5ba068e31b164e52e62d762307c568ce51989680d709d',
    rest:0,down:12,xyz:[0,.23600000143051147,.02735000289976597],point:[0,-.042,.013974141]}
]
// A numerical rig with a translated X hinge, its Z rail and a displaced
// Y pivot on that rail. These dimensions do not describe a shipped asset.
const rig=[
  {id:'hinge',xyz:[.23,.31,-.12],pivot:[.06,-.08,.11],axis:[1,0,0],range:[0,90]},
  {id:'slide',xyz:[-.12,.245,.3],pivot:[0,0,0],axis:[0,0,1],range:[0,.018]},
  {id:'rotate',xyz:[0,.04,.1],pivot:[.03,.05,0],axis:[0,1,0],range:[-90,90]}
]
const path=[
  // [phase, physical travel fraction for this sample, expected clamped ratio]
  ['initial',0,0],['midpoint',.5,.5],['maximum',.5,1],['over-high',2,1],
  ['reverse-high',-.125,.875],['minimum',-.875,0],['over-low',-1,0],
  ['reverse-low',.125,.125],['commit',.625,.75],['preview',-.5,.25],
  ['cancel',0,.75],['reset',0,0]
]
const plan={checks:['V09','V10'],sources,node:process.version,scales,origin,parentYDegrees:90,rig,path,probes,
  tolerance,returnSteps:steps,cyclesPerKindPerScale:100,
  note:'V09 is a numerical hierarchy. V10 uses the pinned GLB node and approved runtime joint. No gameplay level, browser or existing run is read.'}
put('plan.json',plan)
const traces={V09:[],V10:[]}
const summary={ok:false,checks:[],tolerance,max:{positionMm:0,pivotMm:0,angleDeg:0,ratio:0,value:0}}

// Independent expected side: body local X becomes world -Z, +Z becomes +X.
const add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i])
const radians=n=>n*Math.PI/180
function rx([x,y,z],degrees){
  const c=Math.cos(radians(degrees)),s=Math.sin(radians(degrees))
  return [x,y*c-z*s,y*s+z*c]
}
function ry([x,y,z],degrees){
  const c=Math.cos(radians(degrees)),s=Math.sin(radians(degrees))
  return [x*c+z*s,y,z*c-x*s]
}
const rootAt=([x,y,z],s)=>add(origin,[s*z,s*y,-s*x])
const basis=[[1,0,0],[0,1,0],[0,0,1]]
function deviation(a,b){
  const [x,y,z]=a,[u,v,w]=b
  return Math.atan2(Math.hypot(y*w-z*v,z*u-x*w,x*v-y*u),x*u+y*v+z*w)*180/Math.PI
}
function fixture(scale){
  const group=new Group()
  group.rotation.y=Math.PI/2;group.scale.setScalar(scale);group.position.fromArray(origin)
  return group
}
const pointAt=(matrix,[x,y,z])=>[0,1,2].map(i=>matrix[12+i]+matrix[i]*x+matrix[4+i]*y+matrix[8+i]*z)
function measure(data,node,reference,pivot,point,ratio,value){
  const matrix=node.matrixWorld.toArray(),actual=pointAt(matrix,point),expected=reference(point)
  const actualPivot=pointAt(matrix,pivot),expectedPivot=reference(pivot)
  const zero=reference([0,0,0])
  const error={
    positionMm:1000*Math.hypot(...sub(actual,expected)),
    pivotMm:1000*Math.hypot(...sub(actualPivot,expectedPivot)),
    angleDeg:Math.max(...basis.map((axis,i)=>deviation(matrix.slice(4*i,4*i+3),sub(reference(axis),zero)))),
    ratio:Math.abs(data.state.ratio-ratio),value:Math.abs(data.state.value-value)}
  const row={...data,expected:{ratio,value,point:expected,pivot:expectedPivot},actual:{point:actual,pivot:actualPivot,
    local:node.matrix.toArray(),matrix},error}
  traces[data.check].push(row)
  for(const [key,limit] of Object.entries(tolerance)){
    summary.max[key]=Math.max(summary.max[key],error[key])
    assert(Number.isFinite(error[key])&&error[key]<=limit,data.check+' '+data.phase+' '+key+' '+error[key])
  }
}

function nested(scale){
  const root=fixture(scale)
  let parent=root
  const parts=rig.map(({id,range,xyz,pivot,axis})=>{
    const node=new Group();parent.add(node);parent=node;node.position.fromArray(xyz)
    const joint={kind:id==='slide'?'prismatic':'revolute',unit:id==='slide'?'m':'deg',initial:0,pivot,axis,range}
    return {node,motion:jointMotion(node,joint)}
  })
  const setup=()=>createControls({objects:[{id:'frame',controls:rig.map(({id,range:[min,max]})=>({
    id,part:id,type:id,min,max,initial:min,map:[10,110]}))}]})
  let controls=setup()
  for(const [phase,delta,t] of path){
    if(phase==='reset'){controls.dispose();controls=setup()}
    for(const {id} of rig){
      if(phase==='midpoint'||phase==='preview')assert(controls.down('frame',id))
      if(delta)controls.drag('frame',id,delta)
      if(phase==='commit')controls.up('frame',id,true)
      if(phase==='cancel')controls.cancel('frame',id)
    }
    const events=controls.step()
    const state=controls.snapshot().frame
    for(const [i,part] of parts.entries())part.motion.apply(state[rig[i].id].q)
    root.updateMatrixWorld(true)
    const [h,s,d]=rig
    const hinge=p=>add(h.xyz,add(h.pivot,rx(sub(p,h.pivot),90*t)))
    const slide=p=>hinge(add(s.xyz,add(p,[0,0,.018*t])))
    const dial=p=>slide(add(d.xyz,add(d.pivot,ry(sub(p,d.pivot),180*t-90))))
    const expected=[hinge,slide,dial]
    for(const [i,{id,pivot,range}] of rig.entries()){
      const q=range[0]+(range[1]-range[0])*t
      measure({check:'V09',id,scale,phase,delta,events,state:state[id],q},
        parts[i].node,p=>rootAt(expected[i](p),scale),pivot,[.09,-.11,.07],t,10+t*100)
      assert(Math.abs(state[id].q-q)<1e-10)
      if(phase==='reset')assert.equal(state[id].activations,0)
    }
    assert.equal(events.length,phase==='commit'?6:0)
  }
  controls.dispose()
  summary.checks.push({check:'V09',scale,stages:path.length,poses:path.length*parts.length})
}

function strokes(probe,scale){
  const {asset,partId:id,sha256,xyz,point,rest,down}=probe
  const glb=fs.readFileSync(join(root,'art-review/catalog/objects',sha256+'.glb'))
  assert.equal(hash(glb),sha256)
  const model=JSON.parse(glb.toString('utf8',20,20+glb.readUInt32LE(12)))
  const source=model.nodes[probe.node]
  assert.equal(source.name,probe.name)
  assert.deepEqual(source.translation,xyz)
  const approved=partRecord(asset).parts.find(p=>p.partId===id)
  assert.equal(approved.joint.initial,rest)
  assert.equal(approved.endpoints.pressed,down)
  const node=new Group(),body=fixture(scale)
  body.add(node);node.position.fromArray(source.translation)
  const motion=jointMotion(node,approved.joint)
  const set=()=>createControls({objects:[{id:'device',controls:[{
    id:'button',part:id,type:'press',min:Math.min(rest,down),max:Math.max(rest,down),
    initial:rest,pressed:down,returnSteps:steps}]}]})
  let controls=set(),total=0,cycle=0
  const begin=traces.V10.length
  function sample(phase,q,active,actions=[],advance=true){
    const events=advance?controls.step():[]
    const state=controls.snapshot().device.button
    motion.apply(state.q)
    body.updateMatrixWorld(true)
    const expected=p=>rootAt(add(xyz,id==='button4'?add(p,[0,q,0]):rx(p,q)),scale)
    const ratio=id==='button4'?(q-down)/(rest-down):q/12
    measure({check:'V10',id,scale,cycle,phase,q,state,events},node,expected,[0,0,0],point,ratio,q)
    assert.equal(state.active,active)
    assert.equal(state.activations,total)
    assert.equal(state.committed,rest)
    assert.deepEqual(events,actions.map(kind=>({object:'device',control:'button',kind})))
    if(q===rest||q===down)assert.equal(state.q,q)
  }
  sample('initial',rest,false)
  function press(mode,held,early=false){
    cycle++
    assert(controls.down('device',id))
    assert.equal(controls.down('device',id),false)
    sample(mode+'/down',down,true,[],false)
    for(let j=1;j<=held;j++)sample(mode+'/held-'+j,down,true)
    const valid=mode==='valid'
    if(mode==='cancel')controls.cancel('device',id)
    else controls.up('device',id,valid)
    // The second release belongs to no live grip.
    controls.up('device',id,true)
    if(valid)total++
    sample(mode+'/release',down,false,[],false)
    for(let j=1;j<=(early?1:steps);j++){
      const q=j===steps?rest:down+(rest-down)*j/steps
      sample(mode+'/return-'+j,q,false,j===1&&valid?['activate','released']:[])
    }
  }
  // Start a new press one step into the previous return on every tenth
  // pair. All other returns must land exactly on their initial coordinates.
  for(let i=1;i<=100;i++)press('valid',i%25===0?60:i%3,i%10===9)
  for(const negative of ['outside','cancel'])for(const count of [0,2,60])press(negative,count)
  assert.equal(total,100)
  controls.dispose()
  controls=set();total=0
  sample('reset',rest,false)
  controls.dispose()
  summary.checks.push({check:'V10',id,scale,cycles:cycle,valid:100,rapidRepress:10,activated:100,
    outside:3,cancel:3,poses:traces.V10.length-begin})
}

try{
  for(const scale of scales){
    nested(scale)
    for(const probe of probes)strokes(probe,scale)
  }
  summary.ok=true
}catch(e){
  summary.failure=e.stack
  throw e
}finally{
  summary.traces={}
  for(const [check,rows] of Object.entries(traces)){
    const buffer=Buffer.from(rows.map(row=>JSON.stringify(row)+'\n').join(''))
    const name=check+'.jsonl'
    fs.writeFileSync(join(out,name),buffer,{flag:'wx'})
    summary.traces[check]={name,count:rows.length,bytes:buffer.length,sha256:hash(buffer)}
  }
  put('summary.json',summary)
  console.log(JSON.stringify(summary,null,2))
}
