// Run from workshop with node --import tsx ../qa/camera/check.mjs NEW_OUTPUT.
import {readFileSync,writeFileSync,mkdirSync,readdirSync} from 'node:fs'
import {regular} from '../../scripts/paths.mjs'
import {foundationBytes} from '../fixture-manifest.mjs'
import {join,resolve,dirname} from 'node:path'
import {pathToFileURL,fileURLToPath} from 'node:url'
import {gzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
import {registration,foundationPin,opticalFile,foundationFile,calibration,plan,sha,lens,initial,cameraSpec} from './geometry.mjs'
import {measure,review} from './inspect.mjs'

const qa=dirname(fileURLToPath(import.meta.url)),root=resolve(qa,'../..')
const [directory,...extra]=process.argv.slice(2)
assert(directory&&!extra.length,'check.mjs NEW_OUTPUT')
const out=resolve(directory),candidate=root
mkdirSync(out)
const save=(name,data)=>writeFileSync(join(out,name),data,{flag:'wx'})
const saveJSON=(name,data)=>save(name,JSON.stringify(data,null,2)+'\n')
const identity=dir=>name=>[name,sha(readFileSync(join(dir,name)))]
const candidateFiles=['package-lock.json','player/camera-projection.ts','player/camera-framing.ts','player/orbit.ts']
const manifest=()=>Object.fromEntries(candidateFiles.map(identity(join(candidate,'workshop'))))
const content=foundationBytes(regular(join(root,'qa/fixtures/manifest.json')),root)
assert.equal(sha(content),plan.content)
assert.equal(sha(regular(join(root,'workshop/package-lock.json'))),plan.lock)
const revisions=JSON.parse(content).revisions
assert.equal(revisions.length,plan.legacy.revisions)
assert.equal(new Set(revisions.map(r=>r.key)).size,revisions.length)
const editions=new Map(revisions.map(r=>[r.key,r]))
assert.deepEqual([...editions.keys()].sort(),[...plan.legacy.keys].sort(),'unexpected calibration revisions')
const levels=new Map(plan.legacy.keys.map(key=>{
  const {location,digest}=editions.get(key)
  assert.equal(location,'fixture')
  const [id,v]=key.split('@')
  const folder=join(root,'qa/fixtures/levels',id,v)
  const rows=readdirSync(folder).sort().map(name=>{
    const b=regular(join(folder,name))
    return [sha(b),b.length,name].join('\t')+'\n'
  })
  assert.equal(sha(rows.join('')),digest,'unregistered input '+key)
  const level=JSON.parse(regular(join(folder,'level.json')))
  assert.equal(level.id+'@'+level.revision,key)
  return [key,level]
}))
const qaFiles=()=>Object.fromEntries(['check.mjs','geometry.mjs','inspect.mjs',opticalFile,foundationFile].map(identity(qa)))
const frozen={
  registration,foundationPin,node:process.version,levels:levels.size,content:plan.content,
  qa:qaFiles(),
  candidate:manifest(),started:new Date().toISOString()
}
saveJSON('start.json',frozen)
const {createCamera}=await import(pathToFileURL(join(root,'workshop/player/camera-projection.ts')).href)
const keys=new Set(),records=[],failures=[],counts={},maxErrors={}
let alternatePlanes=0
function run(group,key,fn){
  const id=group+'/'+key
  assert(!keys.has(id),'duplicate case '+id)
  keys.add(id)
  counts[group]??={executed:0,passed:0}
  counts[group].executed++
  const record={id}
  try{
    fn(record)
    counts[group].passed++
  }catch(error){
    record.failure=error.message
    failures.push({id,reason:error.message})
  }
  records.push(JSON.stringify(record))
}
const oldFrames=plan.legacy.oldPerspective.map(key=>{
  assert(levels.has(key),'missing perspective fixture '+key)
  const l=structuredClone(levels.get(key))
  l.scene.camera='perspective'
  return l
})
const update=(row,spec,frame,hasOrbit,envelope)=>{
  const metrics=review(row,spec,frame,hasOrbit,envelope)
  alternatePlanes+=metrics.alternatePlanes
  for(const [k,v] of Object.entries(metrics))if(k!=='alternatePlanes')maxErrors[k]=Math.max(maxErrors[k]??0,v)
  return metrics
}
for(const l of [...levels.values(),...oldFrames]) {
  const legacyView=l.scene.camera==='perspective'?'legacy-perspective':'legacy'
  const frame={min:[-4,-.5,-3.5],max:[4,2,3.5]}
  for(const size of plan.viewports)for(const collection of plan.legacy.layouts){
    run(legacyView,[l.id,l.revision,collection,size].join('/'),record=>{
      const expected=lens(l,size,collection)
      const poses=[initial(l.scene)]
      if(l.scene.orbit)poses.push({yaw:-32,pitch:l.scene.orbit.maxPitch??85,zoom:1.25})
      const camera=createCamera(structuredClone(l))
      const fresh=camera.fit(...size,collection)
      record.pairs=[]
      for(const [index,pose] of poses.entries()){
        if(index){camera.orbit.rotate(100,500);camera.orbit.scale(1.25)}
        const spec=cameraSpec(expected,pose,size)
        const row=measure(camera,fresh,spec,frame)
        const reference=row.points.map(p=>spec.project(p.world).screen)
        record.pairs.push({pose,row,reference})
        update(row,spec,frame,!!l.scene.orbit,null)
        for(const [i,xy] of reference.entries()) {
          const delta=xy.map((n,k)=>n-row.points[i].screen[k])
          assert(Math.hypot(...delta)<=plan.thresholds.endpointPx,'compatibility pixels')
        }
      }
    })
  }
}

function verify(record,l,size,collection,options,pose,offset=[0,0]){
  const optics=lens(l,size,collection,options)
  const spec=cameraSpec(optics,pose,size,offset)
  record.expected={pose,viewport:size,collection,options,offset,optics}
  const original=JSON.stringify(l)
  const d=createCamera(l)
  const scale=d.fit(...size,collection,options)
  if(l.scene.orbit)d.orbit.pose(pose)
  else assert.equal(d.orbit,undefined)
  record.observed=measure(d,scale,spec,l.scene.framing)
  record.metrics=update(record.observed,spec,l.scene.framing,!!l.scene.orbit,optics)
  assert.equal(JSON.stringify(l),original,'modified level')
}
for(const level of plan.levels)for(const profile of plan.profiles){
  const l=calibration(level.id,profile.key)
  const start=initial(l.scene)
  for(const uniform of plan.primary.uniform)for(const size of plan.viewports){
    const group=level.id+(uniform?'-uniform':'-best')
    const angles=level.fixed?[0]:plan.yaw
    for(const yaw of angles)for(const p of level.pitch??['initial'])for(const zoom of level.zoom??[1]){
      const pitch=p==='initial'?start.pitch:p
      run(group,[profile.key,size,yaw,pitch,zoom].join('/'),record=>
        verify(record,structuredClone(l),size,plan.primary.collection,{uniform},{yaw,pitch,zoom}))
    }
  }
  for(const collection of plan.extra.layouts)for(const size of plan.extra.viewports)for(const uniform of plan.primary.uniform){
    for(const insets of [undefined,plan.extra.insets]){
      run('extra',[level.id,profile.key,size,collection,uniform,!!insets].join('/'),record=>
        verify(record,structuredClone(l),size,collection,{uniform,insets},start,plan.extra.offset))
    }
  }
}
const primary=plan.levels.reduce((sum,l)=>{
  const n=counts[l.id+'-best'].executed
  assert.equal(n,l.countPerMode)
  assert.equal(counts[l.id+'-uniform'].executed,n)
  return sum+n*2
},0)
assert.equal(primary,plan.primary.cases)
assert.equal(counts.legacy.executed,plan.legacy.cases)
assert.equal(counts['legacy-perspective'].executed,plan.legacy.perspectiveCases)
assert.equal(counts.extra.executed,plan.extra.cases)
assert.equal(keys.size,plan.total)
const data=gzipSync(records.join('\n')+'\n')
save('records.jsonl.gz',data)
const result={...frozen,finished:new Date().toISOString(),primary,counts,total:keys.size,failed:failures.length,
  maxErrors,alternatePlanes,records:sha(data),sourceStable:JSON.stringify(manifest())===JSON.stringify(frozen.candidate)
    &&JSON.stringify(qaFiles())===JSON.stringify(frozen.qa)}
saveJSON('failures.json',failures)
saveJSON('result.json',result)
console.log(JSON.stringify({primary,counts,total:keys.size,maxErrors,alternatePlanes,failed:failures.length,sourceStable:result.sourceStable,first:failures.slice(0,3)}))
if(failures.length||!result.sourceStable)process.exitCode=1
