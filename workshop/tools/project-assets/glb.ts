import {checkGlb,digest} from '../intake-assets'
import {glbBounds,primitiveIndices} from '../layout-geometry'
import {Vector3} from 'three'
import {textureInfo} from './texture'
import {inputLimit,recipe,reduce} from './reducer'
export {checkModelSize,inputLimit,modelLimit} from './reducer'

const allowedExtensions=new Set([
  'KHR_materials_clearcoat','KHR_materials_specular','KHR_materials_ior','KHR_materials_anisotropy',
  'KHR_materials_transmission','KHR_materials_sheen','KHR_materials_unlit','KHR_materials_volume',
  'KHR_materials_emissive_strength','KHR_texture_transform'
])
function need(value:unknown,key:string):asserts value {
  if(!value)throw Error('E_GLB /'+key)
}
function ref<T>(list:T[],i:number,path:string):T{
  need(Number.isSafeInteger(i)&&i>=0&&i<list?.length,path)
  return list[i]
}
type View={byteOffset?:number,byteLength:number}
const slice=(bin:Buffer,v:View)=>bin.subarray(v.byteOffset??0,(v.byteOffset??0)+v.byteLength)

// Only the hash-pinned static scene is displayed. Do not play embedded
// animation clips or infer joints, controls or collider shapes from them.
export function inspectGlb(b:Buffer,id:string){
  need(b.length<=inputLimit,'sourceBytes')
  checkGlb(b,id)
  const end=20+b.readUInt32LE(12)
  need(end<=4*1024*1024,'jsonBytes')
  const g=JSON.parse(b.toString('utf8',20,end))
  const bin=b.subarray(end+8,end+8+g.buffers[0].byteLength)
  need(!g.extensionsRequired?.length&&!g.skins?.length,'unsupported required extension or skin')
  need(g.scenes?.length===1&&(g.scene??0)===0&&g.nodes?.length<=2048&&g.meshes?.length<=2048,'scene')
  const views=g.bufferViews
  need(views.length<=8192&&g.accessors?.length<=8192,'array bounds')
  const view=(i:number)=>ref<any>(views,i,'bufferView')
  const accessor=(i:number)=>ref<any>(g.accessors,i,'accessor')
  const images=g.images??[],materials=g.materials??[],textures=g.textures??[]
  need(images.length<=128&&textures.length<=2048&&materials.length<=1024,'material count')
  for(const name of g.extensionsUsed??[])need(allowedExtensions.has(name),'extensionsUsed/'+name)
  const channels=images.map(()=>new Set<string>()) as Set<string>[]
  function inspect(value:any,depth=0){
    need(depth<64,'depth')
    if(typeof value==='number')need(Number.isFinite(value),'finite')
    if(!value||typeof value!=='object')return
    for(const [key,entry] of Object.entries<any>(value)){
      if(key==='extensions')for(const name of Object.keys(entry))
        need(allowedExtensions.has(name),'extension/'+name)
      if(key.endsWith('Texture')&&entry&&typeof entry==='object'&&'index' in entry){
        const source=ref<any>(textures,entry.index,'texture').source
        ref(channels,source,'image').add(key)
      }
      inspect(entry,depth+1)
    }
  }
  inspect(g)
  for(const tex of textures){
    ref(images,tex.source,'image')
    if(tex.sampler!==undefined)ref(g.samplers,tex.sampler,'sampler')
  }
  let pixels=0,textureBytes=0
  const maps=images.map((v:any,i:number)=>{
    const data=slice(bin,view(v.bufferView)),{width,height}=textureInfo(data,v.mimeType)
    textureBytes+=data.length
    pixels+=width*height
    need(pixels<=64*1024*1024,'decoded texture budget')
    return {width,height,bytes:data.length,uses:[...channels[i]]}
  }) as {width:number,height:number,bytes:number,uses:string[]}[]
  let elements=0
  const widths:Record<number,number>={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4}
  const dims:Record<string,number>={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}
  for(const a of g.accessors){
    const v=view(a.bufferView),width=widths[a.componentType],n=dims[a.type],start=a.byteOffset??0,step=v.byteStride??width*n
    need(!a.sparse&&width&&n&&Number.isSafeInteger(a.count)&&a.count>0&&Number.isSafeInteger(start)&&start>=0&&
      Number.isSafeInteger(step)&&step>=width*n&&step<=252&&step%width===0&&
      ((v.byteOffset??0)+start)%width===0&&start+(a.count-1)*step+width*n<=v.byteLength,'accessor bounds')
    elements+=a.count*n
    need(elements<=16_777_216,'decoded geometry budget')
    if(a.componentType===5126)for(let i=0,j=(v.byteOffset??0)+start;i<a.count;i++,j+=step)
      for(let k=0;k<n;k++)need(Number.isFinite(bin.readFloatLE(j+k*4)),'non-finite coordinate')
  }
  let triangles=0,vertices=0
  const seen=new Set<number>()
  function visit(i:number,depth:number){
    need(!seen.has(i)&&depth<64,'node hierarchy')
    seen.add(i)
    const node=ref<any>(g.nodes,i,'node')
    need(node.skin===undefined,'skin')
    for(const [key,length] of Object.entries({matrix:16,rotation:4,scale:3,translation:3})){
      const v=node[key]
      if(v!==undefined)need(Array.isArray(v)&&v.length===length&&v.every(Number.isFinite),'transform')
    }
    if(node.mesh!==undefined){
      const mesh=ref<any>(g.meshes,node.mesh,'mesh')
      for(const p of mesh.primitives){
        need(!p.targets&&(p.mode??4)===4,'expected static triangles')
        if(p.material!==undefined)ref(materials,p.material,'material')
        const pos=accessor(p.attributes.POSITION)
        vertices+=pos.count
        need(vertices<=2_000_000&&pos.type==='VEC3'&&pos.componentType===5126,'POSITION')
        for(const index of Object.values<number>(p.attributes))need(accessor(index).count===pos.count,'attribute count')
        const indices=p.indices!==undefined?accessor(p.indices):null
        const count=indices?.count??pos.count
        triangles+=count/3
        need(count%3===0&&triangles<=1_000_000,'triangles')
        if(indices)primitiveIndices(bin,indices,view(indices.bufferView),pos.count)
      }
    }
    for(const child of node.children??[])visit(child,depth+1)
  }
  for(const child of g.scenes[0].nodes)visit(child,0)
  for(const clip of g.animations??[])for(const c of clip.channels){
    const track=ref<any>(clip.samplers,c.sampler,'animation sampler')
    ref(g.nodes,c.target.node,'animation target')
    need(['translation','rotation','scale'].includes(c.target.path),'animation path')
    accessor(track.input);accessor(track.output)
  }
  const box=glbBounds(b,digest(b)),size=box.getSize(new Vector3()).toArray(),center=box.getCenter(new Vector3()).toArray()
  need(size.every(n=>Number.isFinite(n)&&n>0)&&center.every(Number.isFinite),'bounds')
  return {g,bin,metrics:{size,center,triangles,vertices,textureBytes,maps,clipsIgnored:g.animations?.length??0}}
}

export function optimize(b:Buffer,id:string,method=recipe){
  if(method!==recipe)throw Error('E_RECIPE 未实现的减量方法 '+method)
  const {g,bin,metrics}=inspectGlb(b,id)
  const result=reduce(b,id,g,bin,metrics.maps)
  const out=inspectGlb(result,id).metrics
  for(const key of ['size','center','triangles','vertices'] as const)
    need(JSON.stringify(out[key])===JSON.stringify(metrics[key]),'changed geometry')
  return result
}
