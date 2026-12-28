// Independent P0 inspection. Only built-in Node modules, the actual catalog,
// the GLB graphs and the produced sheets. No imports from the implementation.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {createHash} from 'node:crypto'
import {inflateSync,crc32} from 'node:zlib'

assert.equal(process.argv.length,3,'node qa/parts/verify.mjs <part-review-directory>')
const dir=resolve(process.argv[2])
const catalog=new URL('../../art-review/catalog/',import.meta.url)
const read=name=>readFileSync(new URL(name,catalog))
const images=readFileSync(resolve(dir,'poses.svg'),'utf8')
const input=JSON.parse(readFileSync(resolve(dir,'measurements.json'),'utf8'))
const digest=b=>createHash('sha256').update(b).digest('hex')
const index=JSON.parse(read('assets.json')).assets
const radio=JSON.parse(read('simready.json')).records.find(r=>r.id==='nvidia-simready/appliance-radio-old-a01@1')
const names={
  'cozy-home/spray-bottle@1':{trigger:'spray-bottle_trigger'},
  'cozy-home/doorbell@1':{upper:'doorbell_push_1',lower:'doorbell_push_2'},
  'cozy-bathroom/pump-bottle@1':{pumpHead:'pump-bottle_press'},
  'cozy-home/oven@1':{door:'oven_door'},
  'cozy-home/thermostat@1':{dial:'thermostat_dial'},
  'nvidia-simready/appliance-radio-old-a01@1':Object.fromEntries(
    'button1 button2 button3 button4 button5 button6 knob1 knob2 knob3 knob4 knob5 knob6 antenna switch1 switch2 switch3 handle door'.split(' ').map(s=>[s,s]))
}
const cozy={
  trigger:[[1,0,0],0,12,'deg'],upper:[[0,0,-1],0,.003,'m'],lower:[[0,0,-1],0,.003,'m'],
  pumpHead:[[0,-1,0],0,.007,'m'],door:[[1,0,0],0,90,'deg'],dial:[[0,0,1],-90,90,'deg']
}
function compare(actual,want){
  assert.equal(actual.length,want.length)
  actual.forEach((v,i)=>assert(Number.isFinite(v)&&Math.abs(v-want[i])<1e-8,'coordinate mismatch '+v+' / '+want[i]))
}
function canonical(value){
  if(!value||typeof value!=='object')return JSON.stringify(value)
  if(Array.isArray(value))return '['+value.map(canonical).join(',')+']'
  return '{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}'
}
function move(axis,unit,value,pivot,point){
  const sign=axis.find(v=>v!==0)
  const i=axis.indexOf(sign),j=(i+1)%3,k=(i+2)%3
  const out=point.slice()
  if(unit==='m')out[i]+=sign*value
  else {
    const t=value*sign*Math.PI/180,a=point[j]-pivot[j],b=point[k]-pivot[k]
    out[j]=pivot[j]+a*Math.cos(t)-b*Math.sin(t)
    out[k]=pivot[k]+a*Math.sin(t)+b*Math.cos(t)
  }
  return out
}
function raster(png){
  assert.equal(png.subarray(1,4).toString(),'PNG')
  const w=png.readUInt32BE(16),h=png.readUInt32BE(20)
  assert.deepEqual([w,h,png[24],png[25]],[340,235,8,2])
  let compressed
  for(let offset=8;offset<png.length;){
    const size=png.readUInt32BE(offset),end=offset+8+size
    assert.equal(crc32(png.subarray(offset+4,end)),png.readUInt32BE(end))
    if(png.toString('ascii',offset+4,offset+8)==='IDAT')compressed=png.subarray(offset+8,end)
    offset=end+4
  }
  const raw=inflateSync(compressed,{maxOutputLength:h*(3*w+1)})
  assert.equal(raw.length,h*(3*w+1))
  let active=0,follower=0
  for(let y=0;y<h;y++){
    const start=y*(3*w+1)
    assert.equal(raw[start],0)
    for(let j=start+1;j<start+3*w;j+=3){
      if(raw[j+2]-raw[j]>70)active++
      if(raw[j]-raw[j+2]>80)follower++
    }
  }
  return {active,follower}
}
const pngs=[...images.matchAll(/href="data:image\/png;base64,([^"]+)"/g)].map(m=>raster(Buffer.from(m[1],'base64')))
const axes=[...images.matchAll(/<line x1="([^"]+)" y1="([^"]+)" x2="([^"]+)" y2="([^"]+)"/g)]
const hits=[...images.matchAll(/<circle cx="([^"]+)" cy="([^"]+)" r="5"/g)]
assert.deepEqual(input.map(m=>m.asset).sort(),Object.keys(names).sort())
let poses=0,drivers=0,parts=0,followers=0
for(const {asset,sha256,descriptor,snapshot,rows} of input){
  const record=index.find(row=>row.id===asset)
  const glb=read('objects/'+record.sha256+'.glb')
  assert.equal(digest(glb),sha256)
  assert.equal(glb.length,record.bytes)
  assert.equal(sha256,record.sha256)
  const scene=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)))
  const isRadio=asset===radio.id
  assert.deepEqual(rows.map(r=>r.partId).sort(),Object.keys(names[asset]).sort())
  const {next,status,installed,suggestions,triangles,asset:identity,descriptor:stamp,...body}=snapshot
  assert.equal(status,'verified')
  assert.deepEqual(installed,['press@1','toggle@1','rotate@1','slide@1','hinge@1'])
  assert.equal(identity,asset)
  assert.equal(stamp.version,1)
  assert.equal(stamp.sha256,descriptor)
  assert.equal(digest(canonical(body)),descriptor)
  for(const key of ['id','sha256','inputHash','version','license','source','bytes','proof','conversion'])
    assert.equal(body[key],record[key])
  const ids=new Set()
  for(const p of body.parts){
    assert(!ids.has(p.partId))
    ids.add(p.partId)
    parts++
    const path=p.path.split('/nodes/').slice(1).map(Number)
    let children=scene.scenes[scene.scene??0].nodes
    for(const n of path){
      assert(children.includes(n),'broken GLB hierarchy')
      children=scene.nodes[n].children??[]
    }
    const node=scene.nodes[path.at(-1)]
    assert.equal(node.name,p.node)
    assert.deepEqual(node.translation??[0,0,0],p.rest)
    if(isRadio){
      const src=radio.converter.nodes.find(r=>r.node===p.path)
      assert.equal(src.usdBody,p.sourcePath)
      assert.equal(src.parent,p.partId==='screen'?'/RootNode/Geometry/door_01_obj_00':'/RootNode/Geometry/body_01_obj_00')
    }
    const unlimited=isRadio&&/^knob[1-6]$/.test(p.partId)
    if(unlimited){
      assert.equal(p.joint.range,'unbounded')
      assert.deepEqual(p.supports,['rotate@1'])
      assert(p.anchor)
    }
    const enabled=unlimited||Object.hasOwn(names[asset],p.partId)
    assert.equal(p.access==='drive'&&p.status==='verified',enabled)
    if(!enabled)assert.deepEqual(p.supports,[])
  }
  for(const {partId,affected,poses:samples} of rows){
    const p=body.parts.find(r=>r.partId===partId)
    const key=asset+' / '+partId
    assert.equal(p.node,names[asset][partId],key)
    const {extras:e}=scene.nodes[Number(p.path.split('/').at(-1))]
    const [axis,lo,hi,unit]=isRadio?
      ['xyz'.split('').map(a=>Number(a===e.axis)),e.lo,e.hi,e.type==='PhysicsRevoluteJoint'?'deg':'m']:cozy[partId]
    assert.deepEqual(p.joint.axis,axis)
    assert.equal(p.joint.unit,unit)
    const unlimited=isRadio&&partId.startsWith('knob')
    if(unlimited){
      assert.deepEqual([lo,hi],[null,null])
      assert.equal(p.joint.range,'unbounded')
    }else assert.deepEqual(p.joint.range,[lo,hi])
    assert.deepEqual(p.joint.parentPivot,p.rest)
    if(isRadio&&partId.startsWith('button')){
      assert.equal(p.endpoints.rest,hi)
      assert.equal(p.endpoints.pressed,lo)
      assert(Math.abs(hi-lo-.0087710023)<1e-9)
    }
    const child=partId==='door'?(isRadio?'screen':'glass'):null
    if(child){
      assert.equal(body.parts.find(v=>v.partId===child).parent,partId)
      followers++
    }
    assert.deepEqual(affected,child?[partId,child]:[partId])
    compare(samples.map(s=>s.value),unlimited?[-90,0,90]:[lo,(lo+hi)/2,hi])
    const start=p.anchor.point.map((v,i)=>v+p.rest[i])
    let blue=0,gold=0
    for(const sample of samples){
      compare(sample.point,move(axis,unit,sample.value,p.rest,start))
      const mat=sample.delta
      assert.equal(mat.length,16)
      for(const point of [start,[0,0,0],[1,0,0],[0,1,0],[0,0,1]]){
        const actual=[0,1,2].map(i=>mat[12+i]+point[0]*mat[i]+point[1]*mat[4+i]+point[2]*mat[8+i])
        compare(actual,move(axis,unit,sample.value,p.rest,point))
      }
      const [x,y,endX,endY]=axes[poses].slice(1).map(Number)
      const [hx,hy]=hits[poses].slice(1).map(Number)
      assert([x,endX,hx].every(n=>n>=0&&n<=340)&&[y,endY,hy].every(n=>n>=0&&n<=235),key+' projected outside panel')
      assert(Math.hypot(x-endX,y-endY)>8,key+' projected axis degenerated')
      blue+=pngs[poses].active
      gold+=pngs[poses].follower
      poses++
    }
    assert(blue>0,key+' no visible driven surface')
    if(child)assert(gold>0,key+' no visible follower')
    drivers++
  }
}
assert.deepEqual([parts,drivers,followers,poses,pngs.length,axes.length,hits.length],[29,24,2,72,72,72,72])
console.log(JSON.stringify({assets:input.length,parts,drivers,followers,poses,svg:digest(images)}))
