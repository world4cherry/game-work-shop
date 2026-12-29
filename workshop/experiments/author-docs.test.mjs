import {expect,it} from 'vitest'
import {readFileSync} from 'node:fs'
import {inspectGuides,publicNames,publicSource,verifySnippets} from './author-docs.mjs'

const catalogue=()=>JSON.parse(readFileSync('../art-review/catalog/assets.json','utf8'))

it('checks both entry routes and the actual catalogue, protocol and geometry fragments',()=>{
  const r=inspectGuides(publicSource,publicNames)
  expect(r.routes).toHaveLength(6)
  expect(r.capabilities).toHaveLength(38)
  expect(r.examples.some(x=>x.inline&&x.kind==='player-site')).toBe(true)
  expect(r.samples['docs/LAYOUT.md#inline']).toHaveLength(6)
  const original=structuredClone(r.samples)
  expect(verifySnippets(r.samples,catalogue()).scene.framing.profile).toBe('mild@1')
  expect(r.samples).toEqual(original)
})
it('refuses missing guides, broken local links, anchors and unreviewed commands',()=>{
  expect(()=>inspectGuides(publicSource,publicNames.filter(n=>n!=='AGENTS.md'))).toThrow('E_GUIDE_LIST')
  for(const [extra,err] of [['[bad](docs/missing.md)','E_GUIDE_LINK'],
    ['[bad](docs/TESTING.md#unknown)','E_GUIDE_ANCHOR'],
    ['```sh\nnode tools/level.mjs unregistered\n```','unknown example'],
    ['`node tools/level.mjs unknown`','unknown example'],
    ['{"steps":[{"type":"click"}]}','E_EMBEDDED']]){
    expect(()=>inspectGuides(n=>publicSource(n)+(n==='README.md'?'\n'+extra+'\n':''),publicNames)).toThrow(err)
  }
})
it('checks the actual view, linked key, release and stop examples, not only fragment counts',()=>{
  const {samples}=inspectGuides(publicSource,publicNames)
  const assets=catalogue()
  for(const [change,where] of [
    [s=>{s['docs/LEVEL-FORMAT.md'][1].views[1].id='changed'},'/steps/0/view'],
    [s=>{s['docs/PARTS.md'][1].stops[2].value=6},'/stops'],
    [s=>{s['docs/PARTS.md'][2].pressGroups[0].modes[1].also=['absent']},'/pressGroups'],
    [s=>{s['docs/PARTS.md'][3].controls[0].latch.tripAt=0.5},'/latch'],
    [s=>{s['docs/PARTS.md'][4].links[0].on.control='absent'},'/links'],
    [s=>{s['docs/PARTS.md'][5].pressGroups[0].modes[1].key='absent'},'/pressGroups'],
  ]){
    const copy=structuredClone(samples)
    change(copy)
    expect(()=>verifySnippets(copy,assets)).toThrow(where)
  }
})

it.each([
  ['profile from another asset',s=>{s['docs/PARTS.md'][1].partProfile='radio-antenna@1'},
    'Level /objects/0/controls/0/partProfile E_PART_PROFILE'],
  ['unknown camera role',s=>{s['docs/LEVEL-FORMAT.md'][1].views[1].focus.part='missing'},
    'Level /scene/orbit/views/1/focus/part E_PART_ROLE'],
  ['wrong cancel depth',s=>{s['docs/PARTS.md'][3].controls[1].pressed=-.002},
    'Level /objects/0/controls/2/pressed E_PROFILE_PRESS'],
  ['miscalibrated ordered stop',s=>{s['docs/PARTS.md'][1].stops[1].q+=.01},
    'Level /objects/0/controls/0/stops E_PROFILE_STOPS'],
  ['unknown doorbell role',s=>{s['docs/PARTS.md'][0].controls[0].part='missing'},
    'Level /objects/1/controls/0/part E_PART_ROLE']
])('rejects a structurally valid guide example with %s',(_,change,diagnostic)=>{
  const {samples}=inspectGuides(publicSource,publicNames)
  change(samples)
  expect(()=>verifySnippets(samples,catalogue())).toThrow(diagnostic)
})

it('requires every bound guide asset in the catalogue supplied by the kit',()=>{
  const {samples}=inspectGuides(publicSource,publicNames)
  const source=catalogue()
  for(const id of ['cozy-home/doorbell@1','nvidia-simready/appliance-toaster-a01@1','nvidia-simready/appliance-radio-old-a01@1']){
    const assets=source.assets.filter(row=>row.id!==id)
    expect(()=>verifySnippets(samples,{...source,assets})).toThrow(/Art \/placements\/\d+\/partBindings\/\w+ E_PART_SOURCE/)
  }
})
