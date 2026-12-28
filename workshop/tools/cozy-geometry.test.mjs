// Check the delivered meshes, including yaw and pivot. Transforming the raw
// bounding box instead of each vertex overestimates the rotated mug handle.
import {insertionFixture} from '../engine/placement.fixture.ts'
import {globSync,readFileSync} from 'node:fs'
import {it,expect} from 'vitest'
import {Box3,Matrix4,Vector3} from 'three'
import {bodyGeometry,visuals} from './layout-geometry.ts'
import {visualQuality} from './visual-quality.ts'

const read=file=>JSON.parse(readFileSync(file))
const layouts=globSync(['../production/levels/*/*/layout.json','../qa/fixtures/levels/*/*/layout.json']).sort()
const zero=[0,0,0]
const table='nvidia-simready/table-metal-stainless-a03@1'

// This GLB includes legs and casters. Its fixed box represents the playing
// surface. Require vertices at all four corners of the flat top itself,
// since the rails and wheels can give a misleading overall footprint.
function checkTop(top,{min,max}){
  if(!top.length||Math.abs(top[0].y-max[1])>1e-5)throw Error('table support height')
  for(const x of [min[0],max[0]])for(const z of [min[2],max[2]])
    if(!top.some(p=>Math.abs(p.x-x)<.05&&Math.abs(p.z-z)<.05))
      throw Error('table support corner '+x+' '+z)
}

it('checks insertion clearance against the seated neighbour in both orders',()=>{
  const level=insertionFixture(),data=new Map(),models=new Map()
  const rods=level.objects.filter(o=>o.tags?.includes('rod'))
  expect(rods.map(o=>o.id)).toEqual(['rod-a','rod-b'])
  for(const rod of rods){
    const anchor=rod.behaviors.find(b=>b.type==='snap')
    const target=level.winCondition.child.children.find(c=>c.type==='at'&&c.target===rod.id)
    expect(anchor.position).toEqual(target.position)
    expect(anchor.position[1]-rod.size[1]/2).toBeCloseTo(.18,4)
    expect(rod.behaviors.find(b=>b.type==='drag').carryHeight).toBe(2.3)
  }
  const horizontal=()=>visualQuality({level,data,models}).issues.filter(c=>
    c.code==='sweep'&&c.evidence.source==='carry-snap'&&c.evidence.segment===1&&c.evidence.snapped)
  expect(horizontal()).toEqual([])
  // Lowering the horizontal rod by 8 cm brings its underside below the seated tip.
  for(const rod of rods)rod.behaviors.find(b=>b.type==='drag').carryHeight=2.22
  const risks=horizontal()
  for(const [id,other] of [['rod-a','rod-b'],['rod-b','rod-a']])
    for(const mode of ['parts','proxies'])
      expect(risks).toContainEqual(expect.objectContaining({id,status:'review',evidence:expect.objectContaining({id:other,mode})}))
})

it.each(layouts)('Cozy mesh and physical envelope of %s',file=>{
  const dir=file.slice(0,-'layout.json'.length)
  const level=read(dir+'level.json'),layout=read(file)
  const data=new Map([['art.json',readFileSync(dir+'art.json')]])
  const {assets,...art}=read(dir+'art.json')
  expect(art).toEqual(layout)
  const models=new Map(assets.map(({sha256})=>[sha256+'.glb',readFileSync('../production/models/'+sha256+'.glb')]))
  const meshes=new Map()
  const views=visuals({level,data,models},0,(sha,p)=>{
    if(!meshes.has(sha))meshes.set(sha,[])
    meshes.get(sha).push(p)
  })
  const point=new Vector3()
  for(const {details,bind} of views){
    if(!details.sha)continue
    const {asset,sha,scale,toLocal}=details
    // Flat construction pieces, goal markers and fitted book covers have
    // intentional authored proportions. Figurines must keep their native ratio.
    if(/\/(locomotive|mug|teddy-bear|potted-cactus|marble|apple|burger)@/.test(asset))
      expect(Math.max(...scale)/Math.min(...scale),asset).toBeCloseTo(1,5)
    if(asset===table)expect(bind).toBeTruthy()
    if(!bind)continue
    const spec=level.objects.find(o=>o.id===bind)
    const {world,colliders}=bodyGeometry({...spec,position:zero,rotation:zero})
    const actual=new Box3(),top=[]
    for(const {points,matrix} of meshes.get(sha)){
      const pose=new Matrix4().fromArray(toLocal).multiply(matrix)
      for(let i=0;i<points.length;i+=3){
        point.fromArray(points,i).applyMatrix4(pose)
        if(asset===table&&point.y>=actual.max.y){
          if(point.y>actual.max.y)top.length=0
          top.push(point.clone())
        }
        actual.expandByPoint(point)
      }
    }
    let bottom=world.min[1]
    if(asset===table){
      const source=read('../art-review/catalog/assets.json').assets.find(a=>a.id===asset)
      expect(sha).toBe(source.sha256)
      expect(details.pivot).toBe('top')
      expect(Math.max(...scale)/Math.min(...scale)).toBeCloseTo(1,5)
      expect(spec.physics.type).toBe('fixed')
      expect(spec.rotation??zero).toEqual([0,expect.any(Number),0])
      expect(colliders).toMatchObject([{shape:'box',offset:zero,size:spec.size}])
      checkTop(top,world)
      // Measure caster bottoms from the support plane using catalog dimensions.
      bottom=world.max[1]-source.size[1]*details.extent/Math.max(...source.size)
      expect(bottom).toBeLessThan(world.min[1])
      // Both mutations leave the overall mesh bounds unchanged.
      const raised=structuredClone(world)
      raised.max[1]+=.06
      expect(()=>checkTop(top,raised)).toThrow('table support height')
      expect(()=>checkTop(top.filter(p=>p.x<0||p.z<0),world)).toThrow('table support corner')
    }
    for(const edge of ['min','max'])actual[edge].toArray().forEach((v,i)=>{
      const expected=edge==='min'&&i===1?bottom:world[edge][i]
      expect(Math.abs(v-expected),bind+' '+edge+' '+i).toBeLessThan(.05)
    })
    if(asset.includes('/block-'))expect(colliders[0].shape).toBe('box')
    if(asset.includes('/marble@'))expect(colliders[0].shape).toBe('ball')
    // Both slim parts in the interaction revisions lie horizontally on the support.
    if(/^cozy-parts\/crayon-[ab]@1$/.test(asset)){
      expect(colliders[0].shape).toBe('cylinder')
      expect(Math.abs(spec.rotation[2])).toBe(90)
      const pose=bodyGeometry(spec).world
      expect(pose.max[1]-pose.min[1]).toBeCloseTo(spec.size[0],5)
    }
  }
})
