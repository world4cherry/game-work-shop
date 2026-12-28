import {readFileSync} from 'node:fs'
import {Box3,Vector3} from 'three'
import {it,expect} from 'vitest'
import {glbBounds,primitiveIndices,type Primitive} from './layout-geometry'

it.each([[5121,1],[5123,2],[5125,4]])('collects unique indices at view, accessor and stride offsets (%i)',(type,width)=>{
  const b=Buffer.alloc(32,255)
  for(const [i,id] of [2,0,2,4].entries())b.writeUIntLE(id,8+i*4,width)
  const a={bufferView:0,byteOffset:4,count:4,type:'SCALAR',componentType:type}
  const v={buffer:0,byteOffset:4,byteLength:20,byteStride:4}
  const {mask,count}=primitiveIndices(b,a,v,5)
  expect([...mask]).toEqual([1,0,1,0,1])
  expect(count).toBe(3)
  expect(()=>primitiveIndices(b,a,v,4)).toThrow('E_MODEL')
  for(const invalid of [{count:0},{count:5},{type:'VEC3'},{componentType:5126},{normalized:true},{sparse:{}},{byteOffset:-4}])
    expect(()=>primitiveIndices(b,{...a,...invalid},v,5)).toThrow('E_MODEL')
  for(const invalid of [{buffer:1},{byteLength:16},{byteStride:0},{byteStride:5},{byteOffset:20}])
    expect(()=>primitiveIndices(b,a,{...v,...invalid},5)).toThrow('E_MODEL')
})

it('measures the radio trim separately from the housing despite sharing a POSITION accessor',()=>{
  const sha='32dc75e40b9ff90eff0e482da1fdd2c4c32ac9e9bdababed066b300195bcaa89'
  const bytes=readFileSync('../art-review/catalog/objects/'+sha+'.glb')
  const rows:Primitive[]=[]
  const box=glbBounds(bytes,sha,p=>rows.push(p))
  const plain=glbBounds(bytes,sha)
  expect(box.equals(plain)).toBe(true)
  const mm=(b:Box3)=>b.getSize(new Vector3()).toArray().map(v=>Number((v*1000).toFixed(3)))
  expect(mm(box)).toEqual([531.15,263.71,136.201])
  const body=rows.filter(p=>p.path.startsWith('/nodes/12/'))
  expect(body.map(p=>p.points.length/3)).toEqual([77173,1122])
  expect(mm(new Box3().setFromArray(body[1].points))).toEqual([39.651,8.138,2.597])
})
