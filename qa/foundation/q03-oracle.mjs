// Project immutable source vertices independently of the player, loader,
// part bindings and Three's pick implementation. Depth comparisons use NDC.
import assert from 'node:assert/strict'
import {glb} from './q03-scene.mjs'

const end=20+glb.readUInt32LE(12),doc=JSON.parse(glb.subarray(20,end)),bin=glb.subarray(end+8)
const source=(index,kind,type)=>{
  const a=doc.accessors[index],v=doc.bufferViews[a.bufferView]
  assert.equal(a.componentType,kind)
  assert.equal(a.type,type)
  assert(!v.byteStride)
  const off=(v.byteOffset??0)+(a.byteOffset??0)
  return Array.from({length:a.count},(_,i)=>kind===5123?bin.readUInt16LE(off+i*2):
    [0,4,8].map(d=>bin.readFloatLE(off+i*12+d)))
}
const shapes=[['doorbell_body',null,null],['doorbell_push_1','top','upper'],['doorbell_push_2','bottom','lower']]
  .map(([name,role,id],index)=>{
    const node=doc.nodes[index]
    assert.equal(node.name,name)
    const p=doc.meshes[node.mesh].primitives[0]
    return {role,id,name,path:'/nodes/3/nodes/'+index,vertices:source(p.attributes.POSITION,5126,'VEC3'),
      indices:source(p.indices,5123,'SCALAR'),origin:node.translation}
  })
const center=[0,.1825,0],scale=1.48/.365
const xy=p=>p.slice(0,2)
const norm=p=>Math.hypot(...p)
const diff=(a,b)=>a.map((x,i)=>x-b[i])
const add=(a,b)=>a.map((x,i)=>x+b[i])
export const distance=(a,b)=>norm(diff(a,b))
export function project({matrix:m,left,top,width,height},[x,y,z]){
  const row=i=>m[i]*x+m[i+4]*y+m[i+8]*z+m[i+12]
  const w=row(3)
  assert(w>0)
  return [left+width*(1+row(0)/w)/2,top+height*(1-row(1)/w)/2,row(2)/w]
}
function depth([x,y],a,b,c){
  const dx=x-a[0],dy=y-a[1],ux=b[0]-a[0],uy=b[1]-a[1],vx=c[0]-a[0],vy=c[1]-a[1]
  const area=ux*vy-uy*vx
  if(Math.abs(area)<1e-9)return
  const u=(dx*vy-dy*vx)/area,v=(ux*dy-uy*dx)/area
  if(u<0||v<0||u+v>1)return
  return a[2]+u*(b[2]-a[2])+v*(c[2]-a[2])
}
export function geometry(snapshot,blocked=false){
  const {projection,objects}=snapshot
  const faces=[],anchors={}
  for(const [objectId,yaw] of [['left',0],['right',-14]]){
    const item=objects.find(o=>o.id===objectId)
    assert(distance(item.rotation,[0,yaw,0])<.001,'parent yaw')
    const r=yaw*Math.PI/180,c=Math.cos(r),s=Math.sin(r)
    const world=point=>{
      const [x,y,z]=diff(point,center)
      return add(item.position,[c*x+s*z,y,c*z-s*x].map(v=>v*scale))
    }
    for(const {role,id,name,path,vertices,indices,origin} of shapes){
      const pixels=vertices.map(v=>project(projection,world(add(origin,v))))
      faces.push({objectId,role,id,name,path,pixels,indices})
      if(!role)continue
      const key=objectId+'/'+role,w=world(add(origin,[0,0,.006500002]))
      const diameter=[0,1].map(i=>Math.max(...pixels.map(p=>p[i]))-Math.min(...pixels.map(p=>p[i])))
      anchors[key]={objectId,role,id,name,path,world:w,center:xy(project(projection,w)),diameter,
        risk:Math.min(...diameter)<44}
    }
  }
  if(blocked){
    // Independently specified opaque foreground box. Its center covers the
    // upper-left button even after projection from the initial 12-degree pitch.
    const pixels=Array.from({length:8},(_,i)=>project(projection,
      [-.493,.708,.405].map((x,k)=>x+((i>>k)&1?.5:-.5)*[.26,.202,.035][k])))
    const indices=[]
    for(const [a,b,c,d] of [[0,1,3,2],[4,5,7,6],[0,4,6,2],[1,5,7,3],[0,4,5,1],[2,6,7,3]])
      indices.push(a,b,c,a,c,d)
    faces.push({objectId:null,role:null,id:null,name:'opaque',pixels,indices})
  }
  function first(point){
    let hit
    for(const {objectId,role,id,name,path,pixels,indices} of faces){
      for(let i=0;i<indices.length;i+=3){
        const z=depth(point,pixels[indices[i]],pixels[indices[i+1]],pixels[indices[i+2]])
        if(z!==undefined&&z>=-1&&z<=1&&(!hit||z<hit.z))
          hit={objectId,role,id,path,name,z,faceIndex:i/3}
      }
    }
    return hit
  }
  return {anchors,first}
}

export function review(snapshot,blocked=false){
  const oracle=geometry(snapshot,blocked)
  const points={}
  for(const [key,expect] of Object.entries(oracle.anchors)){
    const {objectId,role,id,path,center}=expect
    const observed=snapshot.parts[objectId][role]
    assert.equal(observed.partId,id,key)
    assert.equal(observed.nodePath,path,key)
    assert(distance(center,observed.center)<.5,'projected anchor '+key)
    assert(distance(expect.world,observed.world)<.00001,'world anchor '+key)
    const hit=oracle.first(center),visible=!(blocked&&key==='left/top')
    assert.equal(hit?.name,visible?expect.name:'opaque',key)
    assert.equal(hit?.objectId,visible?objectId:null,key)
    assert.equal(observed.visible,visible,key)
    if(visible)assert.deepEqual(observed.anchors.center,observed.center)
    else{
      assert.deepEqual(observed.anchors,{})
      assert.equal(observed.reason,'occluded')
    }
    if(expect.risk)assert.equal(observed.touch44,false,key)
    points[key]={...expect,hit,visible}
  }
  return {points,first:oracle.first}
}
