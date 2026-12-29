import {readFileSync} from 'node:fs'
import {afterEach,expect,it,vi} from 'vitest'
import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {partRecord} from '../contracts/parts'
import {preparePartPicking} from './part-picking'
import {disposeTrees} from './stage'

afterEach(()=>{vi.unstubAllGlobals()})

function meshes(root:T.Object3D){
  const nodes:T.Mesh[]=[]
  root.traverse(node=>{if(node instanceof T.Mesh)nodes.push(node)})
  return nodes
}

function cast(ray:T.Raycaster,model:T.Object3D,front:T.Mesh){
  const nodes=meshes(model)
  return ray.intersectObjects([model,front]).map(hit=>({
    index:hit.object===front?'foreground':nodes.indexOf(hit.object as T.Mesh),
    distance:hit.distance,point:hit.point.toArray(),face:hit.faceIndex,uv:hit.uv?.toArray(),
    normal:hit.normal?.toArray(),material:hit.face?.materialIndex
  }))
}

it('preserves the full Three hit list, original faces and depth order across cloned, rotated and scaled GLBs',async()=>{
  vi.stubGlobal('self',globalThis)
  vi.stubGlobal('createImageBitmap',async()=>({width:1,height:1}))
  const record=partRecord('nvidia-simready/appliance-radio-old-a01@1')!
  const bytes=readFileSync('../art-review/catalog/objects/'+record.sha256+'.glb')
  const {scene:reference}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'')
  const a=reference.clone(true),b=reference.clone(true)
  const cover=new T.Mesh(new T.BoxGeometry(.04,.04,.04),new T.MeshBasicMaterial())
  const owners=[a,b].flatMap(meshes)
  const original=owners.map(node=>node.raycast),indices=owners.map(node=>node.geometry.index)
  const ranges=owners.map(node=>({...node.geometry.drawRange}))
  const mats=owners.map(node=>node.material)
  try{
    preparePartPicking(a);preparePartPicking(b)
    expect(owners.some((node,i)=>node.raycast!==original[i])).toBe(true)
    for(const [i,subject] of [a,b].entries()){
      const rotation=new T.Euler(.11,i?.41:-.32,.13)
      for(const root of [reference,subject]){
        root.rotation.copy(rotation)
        root.position.set(-.4,i,.25)
        root.scale.setScalar(i?.73:2.1)
        root.updateMatrixWorld(true)
      }
      for(const side of [1,-1]){
        const from=new T.Vector3(.07,.65,side).applyEuler(rotation).normalize()
        for(const x of [-.4,-.215,-.12,0,.051,.13,.217,.42]){
          const point=subject.localToWorld(new T.Vector3(x,.15,0))
          const ray=new T.Raycaster(point.clone().addScaledVector(from,1.5),from.clone().negate())
          cover.position.copy(point).addScaledVector(from,x===0?.8:-.8)
          cover.updateMatrixWorld(true)
          const expected=cast(ray,reference,cover)
          if(x===0)expect(expected[0].index).toBe('foreground')
          if(Math.abs(x)<.13)expect(expected.some(h=>h.index!=='foreground')).toBe(true)
          if(Math.abs(x)>.3)expect(expected.every(h=>h.index==='foreground')).toBe(true)
          expect(cast(ray,subject,cover)).toEqual(expected)
        }
      }
    }
    owners.forEach((node,i)=>{
      expect(node.geometry.index).toBe(indices[i])
      expect(node.geometry.drawRange).toEqual(ranges[i])
      expect(node.material).toBe(mats[i])
    })
  }finally{disposeTrees([reference,a,b,cover])}
  owners.forEach((node,i)=>expect(node.raycast).toBe(original[i]))
})

it('leaves animated and multi-material meshes alone and honours a changed draw range',()=>{
  const geometry=new T.SphereGeometry(1,128,64),mat=new T.MeshBasicMaterial()
  const root=new T.Group(),mesh=new T.Mesh(geometry,mat)
  const grouped=new T.Mesh(geometry,[mat]),animated=new T.Mesh(geometry.clone(),mat)
  const position=animated.geometry.attributes.position as T.BufferAttribute
  position.setUsage(T.DynamicDrawUsage)
  root.add(mesh,grouped,animated)
  try{
    preparePartPicking(root)
    expect(grouped.raycast).toBe(T.Mesh.prototype.raycast)
    expect(animated.raycast).toBe(T.Mesh.prototype.raycast)
    expect(mesh.raycast).not.toBe(T.Mesh.prototype.raycast)
    const ray=new T.Raycaster(new T.Vector3(.01,.02,3),new T.Vector3(0,0,-1))
    expect(ray.intersectObject(mesh)).toHaveLength(1)
    geometry.setDrawRange(0,0)
    expect(ray.intersectObject(mesh)).toHaveLength(0)
  }finally{disposeTrees([root])}
})
