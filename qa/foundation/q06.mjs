// Run from workshop after npm run build:
// node --import tsx ../qa/foundation/q06.mjs evidence/controlled-XXXX [dist-test]
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {resolve,join} from 'node:path'
import {readFileSync,readdirSync,mkdtempSync,mkdirSync,writeFileSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {preview,browserReady} from '../../workshop/tools/serve.mjs'
import {installQ06,negativeConfigs,sha} from './q06-scene.mjs'
import {expectedTicks,order} from './q06-oracle.mjs'
import {controlled,ctPlan} from './q06-ct.mjs'
import {realtime,rtPlan} from './q06-rt.mjs'

const ws=resolve(import.meta.dirname,'../../workshop')
const {chromium}=createRequire(join(ws,'package.json'))('playwright')
assert(process.argv.length===3||process.argv.length===4,'supply a controlled build directory')
const builds={ct:resolve(ws,process.argv[2]),rt:resolve(ws,process.argv[3]??'dist-test')}
const fingerprints=()=>{
  const files=['','-scene','-oracle','-rt','-ct'].map(name=>'../qa/foundation/q06'+name+'.mjs')
    .concat(['qa/ct-drive.mjs','qa/ct-check.mjs','tools/trace-audit.ts','tools/replay-parts.ts','../qa/foundation/q04-q05-scene.mjs'])
  const digest=(dir,paths)=>Object.fromEntries(paths.map(p=>[p,sha(readFileSync(resolve(dir,p)))]))
  const build=path=>digest(path,['index.html',...readdirSync(join(path,'assets')).sort().map(s=>'assets/'+s)])
  return {ct:build(builds.ct),rt:build(builds.rt),qa:digest(ws,files)}
}
mkdirSync(join(ws,'evidence'),{recursive:true})
const out=mkdtempSync(join(ws,'evidence/q06-'))
console.log(out)
const write=(name,b)=>writeFileSync(join(out,name),b,{flag:'wx'})
const save=(name,obj)=>write(name,JSON.stringify(obj,null,2)+'\n')
const plan=[...ctPlan,...rtPlan]
const result={status:'incomplete',production:false,builds,inputs:fingerprints(),expected:plan.length,
  browser:'',device:'Edge mouse and CDP touch',audio:'WebAudio CDP graph',negative:[],faults:[],
  completed:[],errors:[],images:[]}
assert.notDeepEqual(result.inputs.rt,result.inputs.ct)
const hosts={}
let browser
async function run(job){
  const {id,width,height,mode}=job
  const touch=mode==='touch',source=job.controlled?'ct':'rt'
  const trace={job,errors:[]}
  const page=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch,serviceWorkers:'block'})
  page.setDefaultTimeout(14000)
  page.on('pageerror',e=>trace.errors.push(String(e)))
  page.on('response',r=>{if(!r.ok())trace.errors.push(r.status()+' '+r.url())})
  const shot=async tag=>{
    const name=id+'-'+tag+'.png'
    const bytes=await page.screenshot({animations:'disabled'})
    assert.deepEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20)],[width,height])
    write(name,bytes)
    result.images.push({name,sha256:sha(bytes)})
  }
  try{
    await page.goto('http://127.0.0.1:'+hosts[source].address().port+'/?id=q06&v=1')
    await page.waitForSelector('canvas[data-ready]')
    assert.equal(await page.evaluate(()=>!!window.ct),job.controlled)
    const report=await (job.controlled?controlled:realtime)(page,job,trace,shot)
    assert.deepEqual(trace.errors,[])
    assert.equal(trace.input.length,job.solve?18:12)
    const file=id+'.json.gz'
    const raw=gzipSync(JSON.stringify(trace),{level:1})
    write(file,raw)
    save(id+'-proof.json',report)
    const {proof,mutations,...statistics}=report
    if(mutations?.length)result.faults.push(...mutations)
    result.completed.push({id,source,solved:job.solve,tick:proof.tick,file,sha256:sha(raw),...statistics})
    console.log('passed',id,proof.tick)
  }catch(e){
    result.errors.push({id,error:String(e.stack??e)})
    write(id+'-failure.json.gz',gzipSync(JSON.stringify(trace)))
    await shot('failed').catch(()=>{})
    console.error('failed',id,e)
  }finally{await page.close()}
}
try{
  const levels=installQ06(out)
  const sheets={}
  for(const id of ['q06','idle'])for(const name of ['level','art']){
    const path=id+'/1/'+name+'.json'
    sheets[path]=sha(readFileSync(join(levels,path)))
  }
  save('plan.json',{plan,builds,inputs:result.inputs,sheets,expectedTicks,order})
  result.negative=negativeConfigs()
  browser=await chromium.launch({channel:'msedge'})
  result.browser=browser.version()
  for(const [key,dir] of Object.entries(builds)){
    hosts[key]=preview(dir,0,undefined,undefined,undefined,levels)
    await browserReady(hosts[key])
  }
  async function worker(queue){
    for(const job of queue){
      if(result.errors.length)break
      await run(job)
    }
  }
  await Promise.all([worker(ctPlan),worker(rtPlan.filter(j=>j.mode==='mouse')),
    worker(rtPlan.filter(j=>j.mode==='touch'))])
  assert.deepEqual(result.errors,[])
  assert.deepEqual(result.completed.map(j=>j.id).sort(),plan.map(j=>j.id).sort())
  assert.equal(result.completed.length,34)
  assert.equal(result.images.length,98)
  assert.equal(result.faults.length,7)
  assert.equal(result.negative.length,6)
  for(const solve of [true,false]){
    const jobs=result.completed.filter(j=>j.source==='ct'&&j.solved===solve)
    assert.equal(jobs.length,solve?12:6)
    assert.equal(new Set(jobs.map(j=>j.logicalHash)).size,1,'V15 controlled schedules diverged')
  }
  const normal=result.completed.filter(j=>j.source==='rt')
  assert.equal(new Set(normal.map(j=>j.releaseHash)).size,1,'V15 real-time release states diverged')
  for(const j of normal)assert.equal(j.livePeak,Number(j.id.endsWith('-sound')))
  assert.deepEqual(result.inputs,fingerprints())
  for(const item of [...result.images,...result.completed])
    assert.equal(sha(readFileSync(join(out,item.name??item.file))),item.sha256)
  result.status='passed'
}catch(e){
  if(!result.errors.length)result.errors.push({error:String(e.stack??e)})
  result.status='failed'
  process.exitCode=1
  console.error(result.errors[0])
}finally{
  save('result.json',result)
  await browser?.close()
  for(const host of Object.values(hosts)){host.close();host.closeAllConnections()}
}
