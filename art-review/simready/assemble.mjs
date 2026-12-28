// Assemble a candidate in a fresh folder. Never accepts or publishes catalog files in place.
// From workshop: node --import tsx ../art-review/simready/assemble.mjs <converted> <new-output>
import assert from 'node:assert/strict'
import {readFileSync, writeFileSync, mkdirSync, readdirSync} from 'node:fs'
import {resolve, join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {partModel} from '../../workshop/tools/part-glb.ts'

const directory = fileURLToPath(new URL('.', import.meta.url))
const read = f => JSON.parse(readFileSync(f))
const plan = read(join(directory, 'selection.json'))
const [from, to] = process.argv.slice(2)
assert(from && to, 'Expected conversion folder and new output directory')
const output = resolve(to)
const write = (name, data) => writeFileSync(join(output, name), JSON.stringify(data, null, 2) + '\n', {flag:'wx'})
assert.deepEqual(readdirSync(from).sort(), Object.keys(plan).sort())
const base = resolve(directory, '../catalog')
const catalog = read(join(base, 'assets.json'))
const sim = read(join(base, 'simready.json'))
const existing = new Set(Object.keys(plan).map(s => 'nvidia-simready/'+s.toLowerCase().replaceAll('_','-')+'@1'))
catalog.assets = catalog.assets.filter(r => !existing.has(r.id))
sim.records = sim.records.filter(r => !existing.has(r.id))
assert.equal(catalog.assets.length, 500)
assert.equal(sim.records.length, 1)
assert.equal(sim.records[0].id, 'nvidia-simready/appliance-radio-old-a01@1')

// Explicit review is necessary even for joints exported from USD. Probes are in
// each mesh's local coordinates. A ray from a given side must hit this node first.
const links = {
  cleaning_soapDispenser_d01: {
    sm_cleaning_soapDispenser_a01_push_obj_00: ['pump','泵头','press',[0,.012,.0072],[0,1,0]]},
  cleaning_soapDispenser_e01: {
    sm_cleaning_soapDispenser_e01_push_obj_00: ['pump','泵头','press',[0,0,0],[0,1,0]]},
  fixture_switch_old_a01: {
    switcher_01_obj_00: ['rocker','拨杆','toggle',[0,-.006,0],[1,0,0]]},
  kitchenware_kettle_x01: {
    sm_kitchenware_kettle_x01_lid_obj_00: ['lid','壶盖','hinge',[0,.006,.048],[0,1,0]],
    sm_kitchenware_kettle_x01_switch_obj_00: ['power','电源开关','toggle',[0,0,-.004],[0,1,-.35]]},
  appliance_toaster_a01: {
    lever_obj_01: ['lever','升降杆','slide',[.009,0,0],[1,.4,0]],
    dial_obj_01: ['dial','档位旋钮','rotate',[0,0,0],[1,0,0]],
    cancel_button_obj_01: ['cancel','取消按钮','press',[0,0,0],[1,0,0]]}
}
const identity = ({id,version,sha256,inputHash,license,source,proof,conversion,bytes}) =>
  ({id,version,sha256,inputHash,license,source,proof,conversion,bytes})
const records = []
const files = []
for (const slug of Object.keys(plan)) {
  const dir = join(from, slug)
  const proof = read(join(dir,'proof.json'))
  const a = read(join(dir,'asset.json'))
  for (const [k,v] of Object.entries(a)) assert.deepEqual(proof[k],v)
  assert.equal(proof.slug, slug)
  assert.equal(proof.converter.version, 2)
  assert(existing.has(a.id))
  const bytes = readFileSync(join(dir,'model.glb'))
  const mesh = partModel(bytes, a.sha256)
  assert.equal(a.bytes, bytes.length)
  assert.equal(mesh.nodes.length, proof.converter.nodes.length)
  files.push([a.sha256, bytes])
  sim.records.push(proof)
  catalog.assets.push(a)
  if (!links[slug]) continue
  const parts = []
  for (const [name, [partId, label, motion, local, eye]] of Object.entries(links[slug])) {
    const n = proof.converter.nodes.find(node=>node.name===name)
    const {path,offset} = mesh.nodes.find(node=>node.name===name)
    assert.equal(n.node, path)
    assert.deepEqual(n.translation, offset)
    const point = mesh.hit(path,local,eye)
    assert(point,'E_OCCLUDED '+name)
    const range = n.limits
    const joint = {kind:n.kind,axis:n.axis,unit:n.kind==='prismatic'?'m':'deg',range,
      initial:n.rest,parentPivot:offset,pivot:[0,0,0]}
    const endpoints = {rest:n.rest}
    if(motion==='press') endpoints.pressed=range[0]
    else if(Array.isArray(range)) Object.assign(endpoints,{min:range[0],max:range[1]})
    parts.push({partId,node:name,path,sourcePath:n.usdBody,parent:null,
      rest:offset,anchor:{point:point.map(x=>Number(x.toFixed(9))),eye},
      tags:[label,partId,name],joint,endpoints,supports:[motion+'@1'],access:'drive',status:'verified',
      evidence:{method:'imported',basis:'原件 '+n.joint+'，米制 Y 向上。沿原轴取限位并在可见三角面复核射线。'}})
  }
  records.push({...identity(a),schemaVersion:1,up:'Y',unit:'m',converterVersion:'simready@2',parts})
}
mkdirSync(output)
mkdirSync(join(output,'objects'))
for(const [id,bytes] of files) writeFileSync(join(output,'objects',id+'.glb'),bytes,{flag:'wx'})
write('assets.json',catalog)
write('simready.json',sim)
write('provenance.json',sim.records.map(identity))
write('imported.json',records)
console.log({files:files.length, bytes:files.reduce((sum,[,b])=>sum+b.length,0), parts:records.flatMap(r=>r.parts).length})
