import {Box3,BufferGeometry,Matrix4,Mesh,Ray,StaticDrawUsage,Vector3,type Object3D} from 'three'

// Contiguous faces keep their original index and traversal order, including
// exact ties on an edge. Cloned instances can share these local bounds.
type Chunk={bounds:Box3,start:number,count:number}
const batches=new WeakMap<BufferGeometry,{chunks:Chunk[],valid:()=>boolean}>()
const batchSize=64*3
function split(geometry:BufferGeometry,valid:()=>boolean){
  const known=batches.get(geometry)
  if(known?.valid())return known.chunks
  const chunks:Chunk[]=[],p=new Vector3()
  const index=geometry.index!,position=geometry.attributes.position
  for(let start=0;start<index.count;start+=batchSize){
    const bounds=new Box3(),count=Math.min(batchSize,index.count-start)
    for(let i=start;i<start+count;i++)bounds.expandByPoint(p.fromBufferAttribute(position,index.getX(i)))
    chunks.push({bounds:bounds.expandByScalar(1e-9),start,count})
  }
  batches.set(geometry,{chunks,valid})
  return chunks
}

// A dense enclosure can dominate each part-visibility sample. Skip only
// disjoint local boxes and let Three test the remaining *original* faces.
// The probe shares vertex buffers, never touches the rendered draw range
// and is never attached to the scene or uploaded to WebGL.
export function preparePartPicking(model:Object3D){
  model.traverse(node=>{
    if(!(node instanceof Mesh)||Object.getPrototypeOf(node)!==Mesh.prototype||
        node.raycast!==Mesh.prototype.raycast||Array.isArray(node.material))return
    const geometry:BufferGeometry=node.geometry
    const {index,attributes:{position}}=geometry
    if(!index||index.count<4096*3||!position||geometry.morphAttributes.position||
        geometry.drawRange.start!==0||geometry.drawRange.count<index.count)return
    const buffer='data' in position?position.data:position
    if(buffer.usage!==StaticDrawUsage||index.usage!==StaticDrawUsage)return
    const indices=index.version,vertices=buffer.version
    const valid=()=>geometry.index===index&&geometry.attributes.position===position&&
      index.version===indices&&buffer.version===vertices&&!geometry.morphAttributes.position
    const chunks=split(geometry,valid),local=new Ray(),inverse=new Matrix4()
    const subset=new BufferGeometry()
    subset.attributes=geometry.attributes
    subset.setIndex(index)
    if(!geometry.boundingSphere)geometry.computeBoundingSphere()
    subset.boundingSphere=geometry.boundingSphere
    const probe=new Mesh(subset,node.material),original=node.raycast
    const cast:typeof original=(caster,hits)=>{
      if(node.geometry!==geometry||!valid()||Array.isArray(node.material)||
         geometry.drawRange.start!==0||geometry.drawRange.count<index.count){
        original.call(node,caster,hits)
        return
      }
      local.copy(caster.ray).applyMatrix4(inverse.copy(node.matrixWorld).invert())
      if(geometry.boundingBox&&!local.intersectsBox(geometry.boundingBox))return
      probe.matrixWorld.copy(node.matrixWorld)
      probe.material=node.material
      const first=hits.length
      for(const {bounds,start,count} of chunks)if(local.intersectsBox(bounds)){
        subset.setDrawRange(start,count)
        probe.raycast(caster,hits)
      }
      for(let i=first;i<hits.length;i++)hits[i].object=node
    }
    node.raycast=cast
    geometry.addEventListener('dispose',function release(){
      if(node.raycast===cast)node.raycast=original
      geometry.removeEventListener('dispose',release)
      batches.delete(geometry)
      subset.dispose()
    })
  })
}
