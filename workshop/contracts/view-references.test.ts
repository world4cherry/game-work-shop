import {expect,it} from 'vitest'
import type {Level} from '../engine/types'
import sample from './examples/level.json'
import {authorReferences,capabilityReferences} from './author'
import {findCapabilities,inspectCombination,searchCapabilities} from './author-guide'

it('reports actual camera fields on orbit only and keeps click.view in the step protocol',()=>{
  const level=structuredClone(sample) as Level
  const orbit:NonNullable<Level['scene']['orbit']>={center:[0,.3,0]}
  level.scene.orbit=orbit
  expect(authorReferences(level)).toEqual(capabilityReferences(level))
  orbit.pan={limit:2}
  expect(authorReferences(level).find(r=>r.ref==='orbit@1')).toMatchObject({
    features:{pan:1},featurePaths:{pan:['/scene/orbit/pan']}})
  orbit.views=[{id:'near',label:'近景',focus:{object:level.objects[0].id},zoom:1.2}]
  const rows=authorReferences(level)
  expect(rows.map(r=>r.ref)).toEqual(capabilityReferences(level).map(r=>r.ref))
  expect(rows.filter(r=>'features' in r)).toMatchObject([{ref:'orbit@1',features:{pan:1,views:1},
    featurePaths:{pan:['/scene/orbit/pan'],views:['/scene/orbit/views']}}])
  expect(JSON.stringify(rows)).not.toContain('viewClick')
  delete orbit.pan
  expect(authorReferences(level).find(r=>r.ref==='orbit@1')).toMatchObject({
    features:{views:1},featurePaths:{views:['/scene/orbit/views']}})
})

it('distinguishes body translation from pan and names the four allowed view step fields',()=>{
  expect(findCapabilities()).toHaveLength(38)
  for(const ref of ['orbit@1','pointer@1'])
    expect(searchCapabilities('interaction',ref).results[0]).not.toHaveProperty('features')
  expect(inspectCombination(['orbit@1']).features).toEqual({pan:1,views:1,viewClick:1})
  expect(inspectCombination(['pointer@1']).features).toEqual({viewClick:1})
  expect(searchCapabilities('*','平移').results.map(r=>r.ref)).toEqual(
    expect.arrayContaining(['box@1','orbit@1']))
  const button=searchCapabilities('interaction','视角按钮')
  for(const text of ['steps[].view','type=click','durationMs','timeoutMs','正式首触偏移'])
    expect(button.fieldHints.join()).toContain(text)
  for(const term of ['聚焦','预设','返回','重置镜头']){
    const hints=searchCapabilities('interaction',term).fieldHints.join()
    for(const text of ['scene.orbit.views','focus','maxZoom','back','reset'])expect(hints).toContain(text)
  }
})
