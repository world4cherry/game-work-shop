// Pure fixed-step elapsed time under Node, isolated from rendering and input delivery.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {dirname,join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import os from 'node:os'

assert.equal(process.argv.length,5,'node qa/foundation/bench/steps.mjs <dial-run> <whole-run> <new-directory>')
const [dialDir,wholeDir,out]=process.argv.slice(2).map(p=>resolve(p))
const root=resolve(import.meta.dirname,'../../../workshop')
const require=createRequire(join(root,'package.json'))
const {createServer}=await import(pathToFileURL(require.resolve('vite')))
const rapier=dirname(require.resolve('@dimforge/rapier3d-compat'))
const {default:R}=await import(pathToFileURL(join(rapier,'rapier.mjs')))
await R.init()
const hash=path=>createHash('sha256').update(fs.readFileSync(path)).digest('hex')
const fixtures=[dialDir,wholeDir].map((dir,i)=>{
  const path=join(dir,'data/levels/bench/1/level.json')
  const plan=JSON.parse(fs.readFileSync(join(dir,'plan.json'),'utf8'))
  const dial=i===0
  assert.equal(plan.group??'whole',dial?'dial':'whole')
  const level=JSON.parse(fs.readFileSync(path,'utf8'))
  const levelDigest=hash(path)
  assert.equal(levelDigest,plan.files.find(f=>f.file==='levels/bench/1/level.json').sha256)
  const {matrix,width,height}=JSON.parse(fs.readFileSync(join(dir,'idle-1.json'),'utf8')).report.initial.projection
  const amplitude=plan.pointer.amplitudePx/(dial?Math.min(width,height)*level.objects[0].controls[0].travel:matrix[0]*width/2)
  return {dial,level,levelDigest,amplitude}
})
fs.mkdirSync(out)
const hashes=()=>Object.fromEntries(['engine/world.ts','engine/signals.ts','engine/controls.ts','engine/interaction.ts',
  'capabilities/rules.ts','contracts/signals.ts','package-lock.json'].map(f=>[f,hash(join(root,f))]))
const warmup=1200,count=3600,rounds=3
const report={node:process.version,cpu:os.cpus()[0].model,timestamp:new Date().toISOString(),
  script:hash(import.meta.filename),source:hashes(),rapier:R.version(),warmup,count,rounds,
  definition:'Node Vite SSR production, process.hrtime.bigint around sim.step only. Inputs, rendering, scene creation and delivery excluded. Simulated time runs unpaced.',trials:[]}
const server=await createServer({root,mode:'production',configFile:false,
  server:{middlewareMode:true,watch:null,hmr:false},optimizeDeps:{noDiscovery:true}})
try{
  const {simulate,dt}=await server.ssrLoadModule('/engine/world.ts')
  assert.equal(dt,1/60)
  function trial({dial,level,levelDigest,amplitude},drag,round){
    const name=[dial?'dial':'whole',drag?'drag':'idle',round].join('-')
    const game=simulate(level)
    const obj=game.items[0]
    assert.equal(game.frames.length,0)
    const ns=new Array(count)
    let last=0,min=0,max=0
    try{
      if(drag)assert(dial?game.controls.down('target','actuator'):game.grab(obj))
      for(let i=0;i<warmup+count;i++){
        if(drag){
          const phase=Math.sin(2*Math.PI*i*dt/4)
          if(dial)game.controls.drag('target','actuator',(phase-last)*amplitude)
          else game.move(obj,[phase*amplitude,1,0])
          last=phase
        }
        const t=process.hrtime.bigint()
        game.step()
        const elapsed=Number(process.hrtime.bigint()-t)
        if(i<warmup)continue
        ns[i-warmup]=elapsed
        const at=dial?game.controls.get('target','actuator').q:obj.body.translation().x
        min=Math.min(min,at)
        max=Math.max(max,at)
      }
      assert.equal(game.tick,warmup+count)
      assert.equal(game.frames.length,0)
      if(drag)assert(min<-(dial?50:1)&&max>(dial?50:1))
      else assert(min===0&&max===0)
      const sorted=ns.toSorted((a,b)=>a-b)
      const at=p=>sorted[Math.ceil(p*count)-1]/1e6
      const result={name,levelDigest,min,max,p50ms:at(.5),p95ms:at(.95),maxMs:at(1)}
      fs.writeFileSync(join(out,name+'.json'),JSON.stringify({result,ns})+'\n',{flag:'wx'})
      report.trials.push(result)
      console.log(name,'P95',result.p95ms,'ms')
    }finally{game.dispose()}
  }
  for(let i=1;i<=rounds;i++)for(const scene of fixtures)for(const drag of [false,true])trial(scene,drag,i)
  assert.deepEqual(hashes(),report.source)
  fs.writeFileSync(join(out,'summary.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'})
}finally{await server.close()}
