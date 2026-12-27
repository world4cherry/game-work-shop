// Read the exact static geometry used for P0 calibration. Never resolve paths from
// a mesh or read an external texture. Unsupported frames fail closed.
import {BufferAttribute,BufferGeometry,Mesh,MeshBasicMaterial,Raycaster,Vector3} from 'three'
import {createHash} from 'node:crypto'

type Point = [number,number,number]
export function partModel(bytes:Buffer,sha256:string){
  if(createHash('sha256').update(bytes).digest('hex')!==sha256)throw Error('E_PART_HASH /model')
  const end=20+bytes.readUInt32LE(12),doc=JSON.parse(bytes.toString('utf8',20,end))
  if(doc.asset.version!=='2.0'||doc.buffers.length!==1||doc.buffers[0].uri||doc.animations?.length||
    doc.extensionsRequired?.length||bytes.readUInt32LE(end+4)!==0x004e4942)throw Error('E_PART_MODEL /model')
  const surfaces:Mesh[]=[],seen=new Set<number>()
  function attribute(i:number,position:boolean){
    const a=doc.accessors[i],view=doc.bufferViews[a.bufferView],type=a.componentType
    if(view.buffer!==0||a.sparse||a.normalized||!Number.isSafeInteger(a.count)||a.count<=0||
      (position?type!==5126||a.type!=='VEC3':![5121,5123,5125].includes(type)||a.type!=='SCALAR'))
      throw Error('E_PART_MODEL /accessors/'+i)
    const width=type===5121?1:type===5123?2:4,size=position?3:1
    const array=position?new Float32Array(a.count*3):new Uint32Array(a.count)
    let cursor=end+8+(view.byteOffset??0)+(a.byteOffset??0)
    for(let j=0;j<a.count;j++,cursor+=view.byteStride??size*width){
      for(let k=0;k<size;k++)array[j*size+k]=position?bytes.readFloatLE(cursor+k*width):bytes.readUIntLE(cursor,width)
    }
    return new BufferAttribute(array,size)
  }
  const nodes:{path:string,name:string,offset:Point,world:Point,extras:any}[]=[]
  function visit(i:number,parent:Point,prefix:string){
    const n=doc.nodes[i],path=prefix+'/nodes/'+i
    if(!n||seen.has(i)||typeof n.name!=='string')throw Error('E_PART_NODE '+path)
    seen.add(i)
    if(n.matrix||n.skin!==undefined||n.extensions||n.rotation&&JSON.stringify(n.rotation)!=='[0,0,0,1]'||
      n.scale&&JSON.stringify(n.scale)!=='[1,1,1]')throw Error('E_PART_TRANSFORM '+path)
    const offset:Point=n.translation??[0,0,0],world=new Vector3(...offset).add(new Vector3(...parent)).toArray()
    nodes[i]={path,name:n.name,offset,world,extras:n.extras}
    if(n.mesh!==undefined)for(const p of doc.meshes[n.mesh].primitives){
      if(p.targets||p.mode!==undefined&&p.mode!==4)throw Error('E_PART_MODEL '+path)
      const geom=new BufferGeometry()
      geom.setAttribute('position',attribute(p.attributes.POSITION,true))
      if(p.indices!==undefined)geom.setIndex(attribute(p.indices,false))
      const mesh=new Mesh(geom,new MeshBasicMaterial())
      mesh.position.fromArray(world)
      mesh.updateMatrixWorld()
      mesh.userData.path=path
      mesh.name=n.name
      surfaces.push(mesh)
    }
    for(const child of n.children??[])visit(child,world,path)
  }
  for(const i of doc.scenes[doc.scene??0].nodes)visit(i,[0,0,0],'')
  function hit(path:string,local:Point,eye:Point){
    const mesh=surfaces.find(m=>m.userData.path===path)
    if(!mesh)throw Error('E_PART_NODE '+path)
    const direction=new Vector3(...eye).normalize()
    const origin=new Vector3(...local).add(mesh.position).addScaledVector(direction,3)
    const first=new Raycaster(origin,direction.negate()).intersectObjects(surfaces,false)[0]
    if(first?.object.userData.path===path)return first.point.sub(mesh.position).toArray()
  }
  return {nodes,surfaces,hit}
}
