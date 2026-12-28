import {expect,it,vi} from 'vitest'
import {DataUtils,Scene,EquirectangularReflectionMapping,HalfFloatType} from 'three'
import {studioLight} from './studio-light'
import {disposeTrees} from './stage'

it('lights reflective surfaces without adding background or pickable geometry and releases its texture',()=>{
  const scene=new Scene()
  const env=scene.environment=studioLight()
  expect(scene.children).toHaveLength(0)
  expect(scene.background).toBeNull()
  expect(env.mapping).toBe(EquirectangularReflectionMapping)
  expect(env.type).toBe(HalfFloatType)
  const {data,width,height}=env.image
  expect(width).toBe(2*height)
  const red=Array.from(data as Uint16Array).filter((_,i)=>i%4===0).map(v=>DataUtils.fromHalfFloat(v))
  expect(red.every(v=>Number.isFinite(v)&&v>0)).toBe(true)
  expect(Math.min(...red)).toBeLessThan(.3)
  expect(Math.max(...red)).toBeGreaterThan(2)
  const release=vi.fn()
  env.addEventListener('dispose',release)
  disposeTrees([scene])
  expect(release).toHaveBeenCalledTimes(1)
})
