// Mutations live only in memory. Rebuild clean before and after each fault.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {gzipSync} from 'node:zlib'
import {sha} from './digest.mjs'
import {oracle} from './rt-oracle.mjs'

const eq=assert.deepStrictEqual
const from='return compare(targets.filter(o => !o.alive).length, node)'
const to='return compare(2 * targets.filter(o => !o.alive).length, node)'
export const faults=[
  {id:'alignment',change:'Replace the whole group with one valid anchor'},
  {id:'occupancy',change:'Allow one body inside a required empty zone'},
  {id:'elimination',change:{file:'capabilities/rules.ts',from,to}}
]
export async function runFaults(work,out,results=[]){
  const build=createRequire(work+'/package.json')('esbuild').build
  const data=p=>readFileSync(p,'utf8')
  const source=data(work+'/capabilities/rules.ts')
  eq(source.split(from).length,2)
  async function load(id,stage){
    const mutate=stage==='fault'&&id==='elimination'
    let touched=0
    const {outputFiles:[{contents}]}=await build({
      stdin:{contents:[
        "export {simulate} from './engine/world'",
        "export {default as R} from '@dimforge/rapier3d-compat'",
        "export {rowFixture} from './engine/placement.fixture'",
        "export {sensorBall} from './engine/mechanisms.fixture'",
        "export {movingTargets} from './engine/motion.fixture'"
      ].join('\n'),resolveDir:work,loader:'ts'},
      bundle:true,platform:'browser',format:'esm',write:false,
      define:{'import.meta.env.MODE':'"observe"','import.meta.env.CT_INTERNAL':'false'},
      plugins:[{name:'in-memory-copy',setup(b){
        b.onLoad({filter:/capabilities[\\/]rules\.ts$/},args=>{
          eq(data(args.path),source)
          touched++
          return {contents:mutate?source.replace(from,to):source,loader:'ts'}
        })
      }}]
    })
    eq(touched,1)
    const instance=await import('data:text/javascript;base64,'+Buffer.from(contents).toString('base64')+'#'+id+'-'+stage)
    await instance.R.init()
    return {...instance,bundle:sha(contents)}
  }
  function test(id,stage,unit,valid=false){
    const seed=id==='alignment'?unit.rowFixture():id==='occupancy'?unit.sensorBall(false):unit.movingTargets(2)
    if(id==='alignment'){
      for(const s of seed.objects.slice(0,3)){
        s.physics={type:'kinematic'}
        s.behaviors=[]
        if(valid)s.position[2]=seed.objects[0].position[2]
      }
    }
    if(id==='occupancy'&&!valid)seed.objects[0].position[2]=0
    const level=structuredClone(seed),cfg=level.winCondition
    if(stage==='fault'&&id==='alignment'){
      const s=level.objects[0]
      cfg.child={type:'at',target:s.id,position:[...s.position],tolerance:.06}
    }
    if(stage==='fault'&&id==='occupancy')
      Object.assign(cfg.child.children.find(c=>c.type==='countInZone'),{op:'<=',value:1})
    const sim=unit.simulate(level)
    try{
      if(id==='elimination'){assert(sim.click(sim.items[0]));sim.step();if(valid)assert(sim.click(sim.items[1]))}
      for(let i=0;i<90;i++)sim.step()
      const raw={frames:sim.frames}
      const bytes=gzipSync(JSON.stringify(raw)),file=id+'-'+(valid?'positive':stage)+'.json.gz'
      writeFileSync(out+'/'+file,bytes,{flag:'wx'})
      let verdict
      if(stage==='fault'){
        assert.throws(()=>oracle(seed,raw,0,{logic:true}),e=>{
          verdict=e.message
          return e.code==='ERR_ASSERTION'&&e.message.startsWith('T01 early settlement')
        })
      }else verdict=oracle(seed,raw,+valid,{logic:true})
      results.push({id,stage,valid,bundle:unit.bundle,seed:level.seed,expected:seed.winCondition,config:cfg,file,hash:sha(bytes),verdict})
    }finally{sim.dispose()}
  }
  for(const {id} of faults){
    const clean=await load(id,'before')
    test(id,'before',clean)
    const broken=await load(id,'fault')
    eq(clean.bundle!==broken.bundle,id==='elimination')
    test(id,'fault',broken)
    const restored=await load(id,'restored')
    eq(restored.bundle,clean.bundle)
    test(id,'restored',restored)
    test(id,'restored',restored,true)
  }
  return results
}
