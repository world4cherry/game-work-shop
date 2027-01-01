// Its distributed bytes are the processing identity. This module must never
// depend on the catalogue, the approved model list, or the author CLI.
import {reduceMap} from './texture'

export const modelLimit=12_000_000
export const inputLimit=64*1024*1024
export function checkModelSize(bytes:number,id:string){
  if(!Number.isSafeInteger(bytes)||bytes<1||bytes>modelLimit)throw Error('E_BUDGET '+id+' 成品超过 12,000,000 字节或大小无效')
}
const textureLimit=2048
export const recipe='png-data-2048-v1'

function need(value:unknown,key:string):asserts value {
  if(!value)throw Error('E_GLB /'+key)
}
type View={byteOffset?:number,byteLength:number}
type MapInput={width:number,height:number,uses:string[]}
type Document={
  images:{mimeType:string,bufferView:number}[],bufferViews:View[],
  buffers:{byteLength:number}[],accessors:{bufferView:number}[]
}
const slice=(bin:Buffer,v:View)=>bin.subarray(v.byteOffset??0,(v.byteOffset??0)+v.byteLength)
const align=(n:number)=>Math.ceil(n/4)*4

// Caller has already validated accessors, image ranges, geometry and input size.
export function reduce(b:Buffer,id:string,g:Document,bin:Buffer,maps:MapInput[]){
  const changes=new Map<number,Buffer>()
  for(const [i,m] of maps.entries()){
    if(Math.max(m.width,m.height)<=textureLimit)continue
    const img=g.images[i],index=img.bufferView
    need(img.mimeType==='image/png'&&m.uses.length===1&&
      ['normalTexture','metallicRoughnessTexture','anisotropyTexture'].includes(m.uses[0])&&
      !changes.has(index)&&!g.accessors.some(a=>a.bufferView===index),'unsupported reduction')
    const raw=slice(bin,g.bufferViews[index])
    changes.set(index,reduceMap(raw,m.uses[0]==='normalTexture',textureLimit))
  }
  need(changes.size,'no reducible data maps')
  // Keep every geometry, material and animation record. Repack with aligned
  // views and omit unreachable padding. Never send a partially reduced model.
  let length=0
  const chunks:Buffer[]=[]
  for(const [i,v] of g.bufferViews.entries()){
    const part=changes.get(i)??slice(bin,v)
    v.byteOffset=length;v.byteLength=part.length
    length+=align(part.length)
    checkModelSize(length,id)
    chunks.push(part,Buffer.alloc(align(part.length)-part.length))
  }
  g.buffers[0].byteLength=length
  const json=Buffer.from(JSON.stringify(g)),n=align(json.length)
  const head=Buffer.from(b.subarray(0,20)),block=Buffer.alloc(8)
  head.writeUInt32LE(28+n+length,8);head.writeUInt32LE(n,12)
  block.writeUInt32LE(length);block.write('BIN',4,'ascii')
  const result=Buffer.concat([head,json,Buffer.alloc(n-json.length,32),block,...chunks])
  checkModelSize(result.length,id)
  return result
}
