// P4 only. Run from the repository root with Node 24.
// node qa/parts/simready.mjs [--source <directory containing the 15 NVIDIA folders>]
// The six P0 models and their sealed review are independent of this check.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'

const args=process.argv.slice(2)
assert(!args.length||args.length===2&&args[0]==='--source'&&args[1],'expected --source <path>')
const source=args[1]&&resolve(args[1])
const read=name=>readFileSync(new URL('../../'+name,import.meta.url))
const catalog=name=>read('art-review/catalog/'+name)
const contracts=name=>JSON.parse(read('workshop/contracts/parts/'+name+'.json'))
const hash=b=>createHash('sha256').update(b).digest('hex')
const root='https://huggingface.co/datasets/nvidia/simready-assets/'
const revision='c87614185fef57102b9c9dc1d44b5fa7a2a5d844'
const license='CC-BY-4.0',licenseHash='9ba9550ad48438d0836ddab3da480b3b69ffa0aac7b7878b5a0039e7ab429411'
const packaging='com.nvidia.simready.packaging.json',bom='.metadata/com.nvidia.simready.packaging.bom.json'
const physics='simready_usd/payloads/Physics/physics.usda'

// Measured on the pinned NVIDIA packages, without the workshop converter.
// SHA-256 of JSON [package_id, package_hash.sha256, sorted [path, bytes, SHA-256] rows].
// Include the package, BOM, license and all non-thumbnail simready_usd files.
// Default/render USD meshes at physical rest, in source XYZ millimetres, Z up.
// Each entry gives the source digest, size, centre and sum of (face degree - 2) per mesh.
const expected={
  cleaning_soapDispenser_d01:['5eede9188bbc7319b60f743c8b69f6c982b59bd5afa5b94d0ecdfff5e7cda8d4',
    [77.75657,77.75657,182.2819],[-0.49539,-0.38201,91.15937],[5682,3714,3036]],
  cleaning_soapDispenser_e01:['10670b0d3b934a8cb14b796cc048953d1b3942e0fca3f9329ac883861e699788',
    [73.04261,74.6202,138.9432],[-7e-05,-0.78872,69.5284],[4296,5341,4120]],
  food_produce_orange_j01:['55ee6aa3fb7ec01ef689eba40d602f1dad29030bc2b61fcfe7def3a4e1f91177',
    [71.28668,70.90421,65.99546],[-0.631,0.24613,33.25557],[5998]],
  food_produce_banana_r01:['dfec49d8d0ffabd54d2c17b0ad788f6e79a1147018580420ba93fa84b27f230a',
    [93.73447,192.06748,38.59644],[13.64736,3.98304,19.3012],[7708]],
  utensil_servingTray_plastic_a01:['e2f18eb7b11b61788dc675ecbcae5338b1d04ef107890b60d7fc61b13c95e402',
    [234.72187,354.72184,30.0],[0.0,0.0,15.59219],[1676]],
  kitchenware_kettle_x01:['7a5e4188f7195fb0dbc572bb14428ff2f47f49ec11b71a924ae2565ba3dbf0ef',
    [131.80946,192.21034,210.18018],[0.00061,27.05137,105.40543],[61378,26198,1936]],
  decor_book_taiwanese_c10:['dce679714b72c1bd749f582c57e16a5baabffe5f24766d4f4371dc2c34135b0d',
    [168.78571,117.9063,25.92624],[0.03446,0.09658,12.97811],[2028]],
  decor_book_taiwanese_c12:['8c640e723f83b5d4fb8f7accc19686cbe41955ed7e153eb3edf644909d0a822a',
    [246.51574,161.91828,30.56761],[-0.01933,-0.05874,15.28788],[1720]],
  stationery_magnet_red_a01:['8b17e71361a776b4549dee2b1b67f120eb608e10cecfc80d57f983891fa6a49e',
    [13.19496,13.19496,7.11912],[0.0,0.0,3.57375],[1784]],
  appliance_toaster_a01:['9412102694e1ff62f8231f76494d22f7fbf44d588a0bf91a63ab000d41cf9103',
    [306.56918,154.88644,179.03913],[13.30924,-0.00999,89.53058],[34592,940,92,958,2012]],
  misc_golfBall_a03:['bcc7e3f514df3ca4f04b52f1c7a0137ab407f5a27f0aca0be114f0b2c304dcf8',
    [42.62836,42.62325,42.7],[0.0,0.0,21.35],[12288]],
  box_cube_a07:['3b6bbd7d74859514bb63fa23610cb927653a7e5c3b076eb8746128c3c2607ab6',
    [514.2653,507.66379,522.34471],[0.02378,0.0006,261.17235],[2862]],
  pallet_rackable_solid_top_blue_a02:['fcd6784b35d7df45645c138545379f121628a350fb1e5d6551be256b49543e79',
    [1009.35441,1208.25386,153.48918],[3e-05,0.0,78.08046],[24078]],
  fixture_switch_old_a01:['c0e579f727db3369d110f6e8f72bd2138e6c2ca2dce69505c042dae6063b8a0b',
    [22.0,89.9877,90.0],[11.0,0.0,45.08511],[8208,432]],
  table_metal_stainless_a03:['3b8c1292fe5c670addbb78f6fe8d897ad8ebaf2c7b6027355d5e9ca6ef575b4f',
    [1799.94828,698.8765,850.00533],[-0.56502,-0.99826,-369.76549],[13912]],
}

// Active joints in the source Physics layers. Source mesh origins at rest (mm)
// were obtained from composed world transforms. The two pumps really use
// different names in USD, including a01 in the d01 package.
const joints={
  cleaning_soapDispenser_d01:{
    pump:['sm_cleaning_soapDispenser_a01_push_obj_00','press','Z',[-.011435986,-.00043599308],[-.092315,7.234403,169]]},
  cleaning_soapDispenser_e01:{
    pump:['sm_cleaning_soapDispenser_e01_push_obj_00','press','Z',[-.004986882,-.000986889],[-.000233,0,139]]},
  fixture_switch_old_a01:{
    rocker:['switcher_01_obj_00','toggle','Y',[-15,0],[11.381604,0,45.435719]]},
  kitchenware_kettle_x01:{
    lid:['sm_kitchenware_kettle_x01_lid_obj_00','hinge','X',[-70,0],[0,49.333792,197.060093]],
    power:['sm_kitchenware_kettle_x01_switch_obj_00','toggle','X',[-21,0],[0,80.434456,192.820013]]},
  appliance_toaster_a01:{
    lever:['lever_obj_01','slide','Z',[-.059493974,-.0004939735],[148.900598,.022762,146]],
    dial:['dial_obj_01','rotate','X','unbounded',[138.011009,.030814,48.170328]],
    cancel:['cancel_button_obj_01','press','X',[-.00321424,-.000214234],[136.000007,31.023189,41.916788]]}
}
const stats={assets:0,meshes:0,triangles:0,textures:0,parts:0,poses:0,occlusions:0,
  sourceFiles:source?0:null,bomEntries:source?0:null}
const slugId=s=>'nvidia-simready/'+s.toLowerCase().replaceAll('_','-')+'@1'
const sameSet=(a,b)=>assert.deepEqual([...a].sort(),[...b].sort())
const zero=[0,0,0]
const add=(a,b)=>a.map((v,i)=>v+b[i])
const sub=(a,b)=>a.map((v,i)=>v-b[i])
const mul=(a,s)=>a.map(v=>v*s)
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const yUp=([x,y,z])=>[x,z,-y]
function near(a,b,eps=1e-8){
  assert.equal(a.length,b.length)
  assert(a.every((n,i)=>Number.isFinite(n)&&Math.abs(n-b[i])<=eps),'mismatch '+a+' vs '+b)
}
function range(a,b){
  if(b==='unbounded')assert.equal(a,b)
  else near(a,b,1e-9)
}

function checkSource(slug,r,pin){
  const rows=r.files.map(f=>[f.path,f.bytes,f.sha256]).sort(([a],[b])=>a<b?-1:a>b?1:0)
  assert.equal(hash(JSON.stringify([r.packageId,r.packageHash,rows])),pin,'source inventory')
  const files=new Map(r.files.map(f=>[f.path,f]))
  const usd=[...files.keys()].filter(s=>s==='simready_usd/sm_'+slug+'_01.usd'||s==='simready_usd/sm_'+slug+'_01.usda')
  assert.equal(usd.length,1)
  assert.equal(r.inputHash,files.get(usd[0]).sha256)
  assert.equal(r.original,root+'resolve/'+revision+'/'+slug+'/'+usd[0])
  assert.equal(files.get('.metadata/LICENSE.txt').sha256,licenseHash)
  assert.equal(r.slug,slug)
  assert.equal(r.source,root+'tree/'+revision+'/'+slug)
  assert.equal(r.revision,revision)
  assert.equal(r.author,'NVIDIA')
  assert.equal(r.license,license)
  assert.equal(r.proof,'simready.json')
  assert(r.notice.includes('NVIDIA')&&r.notice.includes(slug)&&r.notice.includes('CC BY 4.0')&&r.changes.trim())
  if(!source)return
  // Paths are pinned before reading any local files.
  const raw=s=>readFileSync(resolve(source,slug,s))
  for(const [name,n,h] of rows){
    const b=raw(name)
    assert.equal(b.length,n,name)
    assert.equal(hash(b),h,name)
    stats.sourceFiles++
  }
  const pkg=JSON.parse(raw(packaging))
  assert.equal(pkg.package_id,r.packageId)
  assert.equal(pkg.package_hash.sha256,r.packageHash)
  assert.equal(pkg.license,license)
  assert.equal(pkg.metadata.find(m=>'.metadata/'+m.name===bom).hash.sha256,files.get(bom).sha256)
  const names=[]
  for(const item of JSON.parse(raw(bom)).items){
    const path=item.relative_path
    if(path.includes('/.thumbs/'))continue
    names.push(path)
    assert.deepEqual(files.get(path),{path,bytes:item.size,sha256:item.hash.sha256})
    stats.bomEntries++
  }
  sameSet(names,[...files.keys()].filter(s=>s.startsWith('simready_usd/')))
  const text=raw(physics).toString()
  const actual=[...text.matchAll(/def Physics(Prismatic|Revolute)Joint "([^"]+)"([^}]+)}/g)]
  assert.equal(actual.length,Object.keys(joints[slug]??{}).length)
  for(const [node,control,axis,limits] of Object.values(joints[slug]??{})){
    const info=r.converter.nodes.find(n=>n.name===node)
    const [,kind,joint,body]=actual.find(([, , ,s])=>s.includes('physics:body1 = <'+info.usdBody+'/'))
    assert.equal('/RootNode/Joints/'+joint,info.joint)
    assert(body.includes('physics:body0 = <'+info.parent+'/'))
    assert.equal(kind,['press','slide'].includes(control)?'Prismatic':'Revolute')
    assert(body.includes('physics:axis = "'+axis+'"'))
    const ends=[...body.matchAll(/physics:(lower|upper)Limit = (\S+)/g)].map(m=>m[2])
    if(limits==='unbounded')assert.deepEqual(ends,['-inf','inf'])
    else near(ends.map(Number),limits,1e-9)
  }
}

// The P4 files have flat, translation-only nodes and packed attributes.
function decode(r,counts){
  const b=catalog('objects/'+r.sha256+'.glb')
  assert.equal(hash(b),r.sha256)
  assert.equal(b.length,r.bytes)
  assert.equal(b.toString('ascii',0,4),'glTF')
  assert.equal(b.readUInt32LE(4),2)
  assert.equal(b.readUInt32LE(8),b.length)
  const end=20+b.readUInt32LE(12),bin=end+8
  assert.equal(b.toString('ascii',16,20),'JSON')
  assert.equal(b.toString('ascii',end+4,bin),'BIN\0')
  assert.equal(b.readUInt32LE(end)+bin,b.length)
  const g=JSON.parse(b.subarray(20,end))
  assert.equal(g.buffers.length,1)
  assert(!('uri' in g.buffers[0]))
  const length=g.buffers[0].byteLength
  assert(length<=b.length-bin&&b.length-bin-length<4)
  function view(i){
    const v=g.bufferViews[i],start=v.byteOffset??0
    assert(v.buffer===0&&start>=0&&v.byteLength>0&&start+v.byteLength<=length&&!v.byteStride)
    return b.subarray(bin+start,bin+start+v.byteLength)
  }
  function attribute(i,type,code,width,ArrayType){
    const a=g.accessors[i],bytes=view(a.bufferView)
    assert.equal(a.type,type)
    assert.equal(a.componentType,code)
    assert(!a.sparse&&!a.normalized&&!a.byteOffset&&a.count>0)
    assert.equal(a.count*width*ArrayType.BYTES_PER_ELEMENT,bytes.length)
    return new ArrayType(bytes.buffer,bytes.byteOffset,a.count*width)
  }
  assert(g.images.length>0)
  for(const img of g.images){
    const data=view(img.bufferView)
    assert(!('uri' in img))
    assert.equal(img.mimeType,data.subarray(0,8).toString('hex')==='89504e470d0a1a0a'?'image/png':'image/jpeg')
    if(img.mimeType==='image/jpeg')assert.equal(data.readUInt16BE(0),0xffd8)
    stats.textures++
  }
  const indices=counts.map((_,i)=>i)
  assert.deepEqual(g.scenes[g.scene??0].nodes,indices)
  assert.deepEqual(g.nodes.map(n=>n.mesh),indices)
  assert.equal(g.meshes.length,indices.length)
  assert.equal(r.converter.nodes.length,indices.length)
  const result=g.nodes.map((node,i)=>{
    assert(!node.children&&!node.matrix&&!node.scale&&!node.rotation&&!node.skin)
    const info=r.converter.nodes[i]
    assert.equal(info.node,'/nodes/'+i)
    assert.equal(info.name,node.name)
    assert.equal(info.usdBody,'/RootNode/Geometry/'+node.name)
    near(node.translation,info.translation)
    const triangles=[]
    for(const prim of g.meshes[i].primitives){
      assert.equal(prim.mode??4,4)
      const mat=g.materials[prim.material]
      assert(mat.doubleSided)
      const tex=mat.pbrMetallicRoughness.baseColorTexture
      assert(g.images[g.textures[tex.index].source])
      const a=prim.attributes,v=attribute(a.POSITION,'VEC3',5126,3,Float32Array)
      const uv=attribute(a.TEXCOORD_0,'VEC2',5126,2,Float32Array)
      const normals=attribute(a.NORMAL,'VEC3',5126,3,Float32Array)
      assert(uv.length*3===v.length*2&&normals.length===v.length)
      for(const array of [v,uv,normals])assert(array.every(Number.isFinite))
      const faces=attribute(prim.indices,'SCALAR',5125,1,Uint32Array)
      assert.equal(faces.length%3,0)
      const points=Array.from({length:v.length/3},(_,j)=>[v[3*j],v[3*j+1],v[3*j+2]])
      assert(faces.every(j=>j<points.length))
      for(let j=0;j<faces.length;j+=3)triangles.push([points[faces[j]],points[faces[j+1]],points[faces[j+2]]])
    }
    assert.equal(triangles.length,counts[i],node.name)
    stats.meshes++
    stats.triangles+=triangles.length
    return {name:node.name,triangles,offset:node.translation,info}
  })
  assert.equal(new Set(result.map(m=>m.name)).size,result.length)
  assert.equal(r.triangles,counts.reduce((a,b)=>a+b,0))
  return result
}
function bounds(meshes,rest){
  const lo=[Infinity,Infinity,Infinity],hi=lo.map(x=>-x)
  for(const m of meshes){
    const d=rest&&m.info.kind==='prismatic'?add(m.offset,mul(m.info.axis,m.info.rest)):m.offset
    for(const triangle of m.triangles)for(const p of triangle)for(let i=0;i<3;i++){
      lo[i]=Math.min(lo[i],p[i]+d[i])
      hi[i]=Math.max(hi[i],p[i]+d[i])
    }
  }
  return {size:sub(hi,lo),center:mul(add(hi,lo),.5)}
}

function control(part,m,spec){
  const [name,action,direction,limits,origin]=spec
  const kind=['press','slide'].includes(action)?'prismatic':'revolute'
  const axis={X:[1,0,0],Y:[0,0,-1],Z:[0,1,0]}[direction]
  const initial=kind==='prismatic'?limits[1]:0
  const {joint,anchor}=part
  assert.equal(part.access,'drive')
  assert.equal(part.status,'verified')
  assert.equal(part.parent,null)
  assert.deepEqual(part.supports,[action+'@1'])
  assert.equal(part.node,name)
  assert.equal(m.name,name)
  assert.equal(part.sourcePath,m.info.usdBody)
  assert.equal(part.evidence.method,'imported')
  assert(m.info.joint.startsWith('/RootNode/Joints/')&&m.info.parent.startsWith('/RootNode/Geometry/'))
  near(part.rest,m.offset)
  near(joint.parentPivot,m.offset)
  near(joint.pivot,zero)
  for(const [k,v] of [[joint,joint.initial],[m.info,m.info.rest]]){
    assert.equal(k.kind,kind)
    near(k.axis,axis)
    range(k.range??k.limits,limits)
    near([v],[initial],1e-9)
  }
  assert.equal(joint.unit,kind==='prismatic'?'m':'deg')
  near(mul(add(m.offset,mul(axis,initial)),1000),yUp(origin),.001)
  const endpoints={rest:initial}
  if(action==='press')endpoints.pressed=limits[0]
  else if(limits!=='unbounded')Object.assign(endpoints,{min:limits[0],max:limits[1]})
  sameSet(Object.keys(part.endpoints),Object.keys(endpoints))
  for(const [key,value] of Object.entries(endpoints))near([part.endpoints[key]],[value],1e-9)
  for(const v of [anchor.point,anchor.eye])assert(v.length===3&&v.every(Number.isFinite))
  assert(Math.hypot(...anchor.eye)>.1)
  stats.parts++
}

// Orthographic first-hit test. Work in each node's own coordinates. A
// farther triangle on the right object cannot hide a nearer occluder.
function rotate(v,axis,degrees){
  const t=degrees*Math.PI/180,c=Math.cos(t)
  return add(add(mul(v,c),mul(cross(axis,v),Math.sin(t))),mul(axis,dot(v,axis)*(1-c)))
}
function project(m,v,q,vector=false,inverse=false){
  const {kind,axis}=m.info
  const d=kind==='prismatic'?add(m.offset,mul(axis,q)):m.offset
  if(inverse&&!vector)v=sub(v,d)
  if(kind==='revolute')v=rotate(v,axis,inverse?-q:q)
  return inverse||vector?v:add(v,d)
}
function first(meshes,values,anchor,eye){
  let front=-Infinity,owner
  for(const m of meshes){
    const q=values.get(m.name)??m.info.rest
    const origin=project(m,anchor,q,false,true),ray=project(m,eye,q,true,true)
    for(const [a,b,c] of m.triangles){
      const ab=sub(b,a),ac=sub(c,a),h=cross(ray,ac),det=dot(ab,h)
      if(Math.abs(det)<1e-15)continue
      const s=sub(origin,a),u=dot(s,h)/det
      if(u< -1e-7||u>1+1e-7)continue
      const k=cross(s,ab),v=dot(ray,k)/det
      if(v< -1e-7||u+v>1+1e-7)continue
      const t=dot(ac,k)/det
      if(t>front){front=t;owner=m.name}
    }
  }
  return {owner,front}
}
function sight(yaw,pitch){
  const y=yaw*Math.PI/180,p=pitch*Math.PI/180
  return [-Math.sin(y)*Math.cos(p),Math.sin(p),Math.cos(y)*Math.cos(p)]
}
function checkPicking(meshes,parts){
  const byId=new Map(parts.map(p=>[p.partId,p]))
  const lid=byId.get('lid')
  const eye=lid?sight(125,50):sight(-90,byId.has('pump')?50:30)
  for(const p of parts){
    const m=meshes.find(m=>m.name===p.node)
    // A free dial has no finite stops. These angles are samples, not limits.
    const [lo,hi]=p.joint.range==='unbounded'?[-90,90]:p.joint.range
    for(const q of [lo,(lo+hi)/2,hi]){
      const values=new Map([[p.node,q]])
      const anchor=project(m,p.anchor.point,q)
      const localEye=project(m,p.anchor.eye,q,true)
      const hit=first(meshes,values,anchor,localEye)
      assert.equal(hit.owner,p.node)
      near([hit.front],[0],1e-6)
      const visible=first(meshes,values,anchor,eye)
      assert.equal(visible.owner,p.node)
      if(p.partId==='power'){
        values.set(lid.node,-70)
        assert.equal(first(meshes,values,anchor,eye).owner,p.node)
        // From straight ahead the open lid blocks the switch.
        assert.equal(first(meshes,values,anchor,sight(0,50)).owner,lid.node)
        stats.occlusions++
      }
      stats.poses++
    }
  }
}

const proof=JSON.parse(catalog('simready.json'))
const index=JSON.parse(catalog('assets.json')).assets
const imported=contracts('imported'),origins=contracts('provenance')
const ids=Object.keys(expected).map(slugId)
assert.equal(proof.terms,'https://creativecommons.org/licenses/by/4.0/')
assert.equal(proof.license,license)
assert.equal(hash(catalog('CC-BY-4.0.txt')),licenseHash)
sameSet(imported.map(r=>r.id),Object.keys(joints).map(slugId))
sameSet(proof.records.filter(r=>r.converter.version===2).map(r=>r.id),ids)
for(const rows of [index,origins])sameSet(rows.filter(r=>ids.includes(r.id)).map(r=>r.id),ids)
for(const [slug,[pin,xyz,center,counts]] of Object.entries(expected)){
  try{
    const id=slugId(slug),r=proof.records.find(r=>r.id===id)
    const row=index.find(r=>r.id===id),origin=origins.find(r=>r.id===id)
    const descriptor=imported.find(r=>r.id===id)
    assert.equal(row.pack,'nvidia-simready')
    assert.equal(row.version,1)
    assert.match(row.sha256,/^[0-9a-f]{64}$/)
    for(const [k,v] of Object.entries(row))assert.deepEqual(r[k],v,k)
    for(const k of ['id','version','sha256','inputHash','license','source','proof','conversion','bytes']){
      assert.deepEqual(origin[k],r[k],k)
      if(descriptor)assert.deepEqual(descriptor[k],r[k],k)
    }
    checkSource(slug,r,pin)
    const c=r.converter
    assert.deepEqual([c.version,c.sourceUp,c.targetUp,c.metersPerUnit,c.angleUnit],[2,'Z','Y',1,'deg'])
    const meshes=decode(r,counts)
    const parts=descriptor?.parts??[],specs=joints[slug]??{}
    if(descriptor)assert.deepEqual([descriptor.schemaVersion,descriptor.converterVersion,descriptor.unit,descriptor.up],[1,'simready@2','m','Y'])
    sameSet(parts.map(p=>p.partId),Object.keys(specs))
    sameSet(meshes.filter(m=>m.info.kind).map(m=>m.name),Object.values(specs).map(([name])=>name))
    for(const p of parts)control(p,meshes.find(m=>m.info.node===p.path),specs[p.partId])
    // The catalogue frames the bare GLB. The source USD is at physical rest.
    const bare=bounds(meshes,false),rest=bounds(meshes,true)
    near(row.size,bare.size,1e-7)
    near(row.center,bare.center,1e-7)
    near(mul(rest.size,1000),yUp(xyz).map(Math.abs),.001)
    near(mul(rest.center,1000),yUp(center),.001)
    checkPicking(meshes,parts)
    stats.assets++
  }catch(e){
    throw new Error(slug+' '+e.message,{cause:e})
  }
}
assert.deepEqual([stats.assets,stats.parts,stats.poses,stats.occlusions],[15,8,24,3])
if(source)assert.equal(stats.sourceFiles,444)
console.log(JSON.stringify(stats))
