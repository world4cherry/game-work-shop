// Probe actual GLB surfaces in CSS coordinates. Discrete points do not
// certify a continuous 44 px touch target.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {point,sample,hash} from './browser.mjs'
import {angle,elapsed,screen,state} from './actions.mjs'

const dist=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]))
const middle=(a,b)=>a.map((x,i)=>(x+b[i])/2)
const add=(a,b)=>a.map((x,i)=>x+b[i])
function rotate([a,b,c],[x,y,z,w]){
  const i=2*(y*c-z*b),j=2*(z*a-x*c),k=2*(x*b-y*a)
  return [a+w*i+y*k-z*j,b+w*j+z*i-x*k,c+w*k+x*j-y*i]
}

// Include the supports and every occluder, not just draggable bodies.
function meshes(){
  const art=sample('interaction','art')
  const ids=sample('interaction').objects.map(o=>o.id)
  assert.deepEqual(art.placements.map(p=>p.bind).sort(),[...ids].sort())
  return ids.map(name=>{
    const placement=art.placements.filter(p=>p.bind===name)
    assert.equal(placement.length,1)
    const [p]=placement
    assert.equal(p.pivot,'center')
    const sha=art.assets.find(a=>a.id===p.asset).sha256
    const buf=readFileSync(new URL('../../production/models/'+sha+'.glb',import.meta.url))
    assert.equal(hash(buf),sha)
    const end=20+buf.readUInt32LE(12),data=JSON.parse(buf.subarray(20,end).toString())
    assert.equal(data.nodes.length,1)
    assert.equal(data.nodes[0].mesh,0)
    for(const key of ['matrix','rotation','scale','translation','children','skin'])assert(!(key in data.nodes[0]))
    function values(index,xyz){
      const a=data.accessors[index],v=data.bufferViews[a.bufferView]
      assert.equal(a.componentType,xyz?5126:5125)
      assert.equal(a.type,xyz?'VEC3':'SCALAR')
      assert(!a.sparse&&v.buffer===0)
      const first=end+8+(v.byteOffset??0)+(a.byteOffset??0),stride=v.byteStride??(xyz?12:4)
      return Array.from({length:a.count},(_,i)=>{
        const offset=first+i*stride
        return xyz?[0,4,8].map(d=>buf.readFloatLE(offset+d)):buf.readUInt32LE(offset)
      })
    }
    const parts=data.meshes[0].primitives.map(g=>{
      assert.equal(g.mode??4,4)
      const mat=data.materials[g.material]
      assert.equal(mat.alphaMode??'OPAQUE','OPAQUE')
      return {vertices:values(g.attributes.POSITION,true),indices:values(g.indices,false),both:!!mat.doubleSided}
    })
    const vertices=parts.flatMap(g=>g.vertices)
    const axes=[0,1,2].map(i=>vertices.map(v=>v[i]))
    const center=axes.map(a=>(Math.max(...a)+Math.min(...a))/2)
    const size=p.extent/Math.max(...axes.map(a=>Math.max(...a)-Math.min(...a)))
    const yaw=p.yaw*Math.PI/180,c=Math.cos(yaw),s=Math.sin(yaw)
    for(const part of parts)part.vertices=part.vertices.map(v=>{
      const [x,y,z]=v.map((n,i)=>(n-center[i])*size*(p.stretch?.[i]??1))
      return add(p.position,[c*x+s*z,y,-s*x+c*z])
    })
    return {name,sha,parts}
  })
}

const area=([a,b],[x,y],[u,v])=>(x-a)*(v-b)-(y-b)*(u-a)
// Barycentric Z in screen space, using the recorded draw and rigid poses.
// No product picker or collider enlargement is used in this independent check.
function surfaces(models,poses,projection){
  const m=projection.matrix
  const projected=models.map(({name,parts})=>{
    const {position,orientation}=poses[name]
    const triangles=[]
    for(const {vertices,indices,both} of parts){
      const screen=vertices.map(v=>{
        const world=add(position,rotate(v,orientation)),[x,y,z]=world
        const axis=i=>m[i]*x+m[i+4]*y+m[i+8]*z+m[i+12]
        return [...point(projection,world),axis(2)/axis(3)]
      })
      for(let i=0;i<indices.length;i+=3){
        const a=screen[indices[i]],b=screen[indices[i+1]],c=screen[indices[i+2]],d=area(a,b,c)
        if(Math.abs(d)>1e-10&&(both||d<0))triangles.push({a,b,c,d})
      }
    }
    return {name,triangles}
  })
  return xy=>{
    const hits=[]
    for(const {name,triangles} of projected){
      let depth=Infinity
      for(const {a,b,c,d} of triangles){
        const u=area(b,c,xy)/d,v=area(c,a,xy)/d,w=1-u-v
        if(Math.min(u,v,w)>=-1e-9)depth=Math.min(depth,u*a[2]+v*b[2]+w*c[2])
      }
      if(Number.isFinite(depth))hits.push({name,depth})
    }
    return hits.sort((a,b)=>a.depth-b.depth)
  }
}

const cubes=['cube-0','cube-1','cube-2']
const neighbors=[[0,0],[-1,0],[1,0],[0,-1],[0,1]]
const draggables=sample('interaction').objects.filter(o=>o.behaviors?.some(b=>b.type==='drag')).map(o=>o.id)
let models
async function view(page,record,label){
  const s=await screen(page,record.code)
  const poses=await page.evaluate(()=>Object.fromEntries(
    window.observe(-2).frames[0].objects.map(({id,position,orientation})=>[id,{position,orientation}])))
  const hits=surfaces(models,poses,s.projection)
  const at=id=>point(s.projection,poses[id].position)
  const log={label,projection:s.projection,orbit:s.orbit,poses,samples:[]}
  record.views.push(log)
  return {s,at,hits,log}
}

// Choose the overlap optically, before issuing any pointer event. Avoid a
// one-pixel silhouette where floating-point rounding could change the owner.
function overlap({at,hits}){
  for(const other of [cubes[0],cubes[2]]){
    const a=at(cubes[1]),b=at(other)
    for(const fraction of [.5,.45,.55,.4,.6,.35,.65,.3,.7]){
      const xy=a.map((v,i)=>v+fraction*(b[i]-v))
      const rows=neighbors.map(offset=>hits(add(xy,offset)).slice(0,2).map(o=>o.name))
      if(rows[0].length===2&&rows[0].every(id=>cubes.includes(id))&&
        rows.every(pair=>pair.join()===rows[0].join()))return {xy,rear:rows[0][1]}
    }
  }
  assert.fail('No unambiguous overlap between adjacent cubes')
}

export async function reach({page,control,record,shot}){
  models??=meshes()
  record.meshes=models.map(({name,sha})=>({name,sha}))
  record.views=[]
  const {event,button,swipe}=control
  await elapsed(page,75)
  const front=await view(page,record,'front')
  assert.deepEqual([front.s.raw,front.s.revision],['interaction',3])
  const probe=async({s,log,hits},label,xy,expected)=>{
    const surfaces=hits(xy)
    const owner=surfaces[0]?.name
    const sample={label,xy,expected,surfaces}
    log.samples.push(sample)
    assert.equal(owner,expected,'planned foreground '+label)
    await event('down',xy)
    await event('up')
    const receipt=sample.receipt=await page.evaluate(()=>window.observe(-1,-1).input.slice(-2))
    const [down,up]=receipt
    assert.deepEqual(receipt.map(e=>e.type),['pointerdown','pointerup'])
    assert.equal(down.pointerType,record.touch?'touch':'mouse')
    assert.equal(up.pointerType,down.pointerType)
    assert.equal(down.pointerId,up.pointerId)
    assert.equal(up.seq,down.seq+1)
    assert(up.time>=down.time&&up.time-down.time<500)
    assert(dist([down.x,down.y],xy)<.001)
    assert(dist([up.x,up.y],xy)<.001)
    assert.deepEqual(down.ray.projection,s.projection)
    assert.equal(down.hitId,owner)
    assert.equal(down.ray.hits[0].id,owner)
    assert(dist(point(s.projection,down.ray.hits[0].point),xy)<.5)
    assert.equal(down.gesture,owner==='mat'?'camera':'pending')
    assert.equal(up.capturedId,owner==='mat'?null:owner)
    assert.equal(up.hitId,owner)
    const after=await state(page)
    assert(!after.grab&&!after.show)
    assert.deepEqual(after.orbit,s.orbit)
    for(const id of draggables)assert(dist(after.pos[id],s.pos[id])<.01,'tap displaced '+id)
  }
  const {at,hits}=front
  const visible=draggables.map(id=>({id,xy:at(id),first:hits(at(id))[0]}))
    .filter(p=>p.first?.name===p.id).sort((a,b)=>a.first.depth-b.first.depth)
  const near=visible[0],far=visible.at(-1)
  assert(near.first.depth<far.first.depth&&front.log.poses[near.id].position[2]-front.log.poses[far.id].position[2]>3)
  await probe(front,'near',near.xy,near.id)
  await probe(front,'far',far.xy,far.id)
  await probe(front,'offset',add(at(cubes[1]),[5,2]),cubes[1])
  await probe(front,'gap',middle(at(cubes[0]),at(cubes[1])),'mat')
  await button(angle(-90))
  // Portrait hides the pitch slider. Tilt by swiping on the empty canvas
  // margin in both modes. A 125 px stroke reaches the 30° lower limit.
  const {top,height}=front.s.projection
  const from=[12,top+height/2]
  await event('down',from)
  await swipe(from,[12,from[1]-125],10,190)
  await event('up')
  const side=await view(page,record,'side')
  assert.equal(side.s.orbit.pitch,30)
  assert.equal(side.s.orbit.yaw,-90)
  const {xy,rear}=overlap(side)
  await shot('overlap')
  const owner=side.hits(xy)[0].name
  await probe(side,'overlap',xy,owner)
  assert.notEqual(owner,rear)
  await button(angle(0))
  const back=await view(page,record,'recovered')
  assert.equal(back.s.readyAt,front.s.readyAt)
  assert.deepEqual(back.s.orbit,{...side.s.orbit,yaw:0})
  await probe(back,'formerly obscured',back.at(rear),rear)
}
