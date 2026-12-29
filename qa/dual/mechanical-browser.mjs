// From workshop: node --import tsx ../qa/dual/mechanical-browser.mjs <ct-build>
// Engineering-only controlled sessions. No production batch or prior run is loaded.
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync,readdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {createRequire} from 'node:module'
import {gzipSync,gunzipSync} from 'node:zlib'
import {preview,browserReady} from '../../workshop/tools/serve.mjs'
import {options,plan} from '../../workshop/tools/replay-core.ts'
import {execute,viewport} from '../../workshop/qa/ct-drive.mjs'
import {validate} from '../../workshop/qa/ct-check.mjs'
import {hash,publicContent} from '../../workshop/qa/ct-plan.mjs'
import {install,sha} from '../foundation/q04-q05-scene.mjs'
import {verify} from './ct-review.mjs'
import {mechanicalScenes} from './mechanical-scenes.mjs'
import {panScene} from './pan-scene.mjs'

const {chromium}=createRequire(new URL('../../workshop/package.json',import.meta.url))('playwright')
const write=(path,bytes)=>writeFileSync(path,bytes,{flag:'wx'})
const save=(path,data)=>write(path,JSON.stringify(data,null,2)+'\n')
const detail=e=>String(e.stack??e).slice(0,2000)

function register(root,scene){
  const {level,solution,acceptance}=scene
  const levels=install(root,scene)
  const dir=join(levels,level.id,'1')
  save(join(dir,'solution.json'),solution)
  save(join(dir,'acceptance.json'),acceptance)
  const opts=options(['--id',level.id,'--revision','1','--mode','both','--levels',levels])
  const {trials}=plan(opts.selections[0],opts,level,solution,acceptance)
  const content=publicContent(level,levels)
  const jobs=[]
  for(const mode of opts.modes)for(const test of trials){
    const size=viewport(mode),solve=test.kind==='solution'
    const shifts=solve&&mode==='touch'&&scene.offset?[0,4]:[0]
    for(const offset of shifts){
      const session=[level.id,mode,test.id].join('-')+(offset?'-4':'')
      jobs.push({session,key:level.id+'@1',mode,test,seed:level.seed,content,offset,
        group:offset?'offset':solve?'normal-1':'negative',variant:'A',viewport:size.width+'x'+size.height})
    }
  }
  return jobs
}

async function attempt(browser,url,root,scene,job){
  const {mode,session}=job,touch=mode==='touch'
  const result={session,status:'failed',errors:[]}
  const trace={schema:'ct-browser/1',session,job:hash(job),frames:[],draws:[],input:[],
    dispatch:[],commands:[],errors:[],waits:[]}
  let page,png
  try{
    page=await browser.newPage({viewport:viewport(mode),isMobile:touch,hasTouch:touch,serviceWorkers:'block'})
    page.on('pageerror',e=>trace.errors.push(String(e)))
    await page.goto(url+'/?id='+scene.level.id+'&v=1')
    await page.waitForSelector('canvas[data-ready]',{timeout:30000})
    await execute(page,job,trace)
    result.captured=true
  }catch(e){result.errors.push({stage:'capture',error:detail(e)})}
  finally{
    if(page){
      try{
        png=await page.screenshot()
        write(join(root,session+'.png'),png)
        result.png=sha(png)
      }catch(e){result.errors.push({stage:'screenshot',error:detail(e)})}
      await page.close()
    }
  }
  // Both checks get pristine copies of the evidence, including on a first failure.
  const path=join(root,session+'.json.gz'),bytes=gzipSync(JSON.stringify({job,trace}))
  write(path,bytes)
  result.trace=sha(bytes)
  if(result.captured){
    const levels=join(root,'levels')
    const checks={
      engineering:(j,t)=>validate(j,t,png,levels),
      independent:(j,t)=>verify(t,j,scene.level),
      ...(scene.check?{mechanism:scene.check}:{})
    }
    for(const [stage,check] of Object.entries(checks)){
      try{
        const sample=JSON.parse(gunzipSync(readFileSync(path)))
        assert.deepEqual(sample.job,job)
        result[stage]=check(sample.job,sample.trace)??true
      }catch(e){result.errors.push({stage,error:detail(e)})}
    }
  }
  if(!result.errors.length)result.status='passed'
  console.log(session,result.status,...result.errors.map(e=>e.stage+': '+e.error.split('\n')[0]))
  return result
}

export async function runMechanical(ctBuild,scenes=[...mechanicalScenes(),panScene()]){
  const build=resolve(ctBuild)
  mkdirSync('evidence',{recursive:true})
  const root=mkdtempSync(resolve('evidence/mechanical-'))
  console.log(root)
  const summary={production:false,status:'failed',build,node:process.version,results:[]}
  let browser,server
  try{
    const files=['index.html',...readdirSync(join(build,'assets')).sort().map(f=>'assets/'+f)]
    summary.player=Object.fromEntries(files.map(f=>[f,sha(readFileSync(join(build,f)))]))
    const jobs=scenes.flatMap(scene=>register(root,scene))
    assert(jobs.length&&new Set(jobs.map(j=>j.session)).size===jobs.length)
    summary.expected=jobs.length
    save(join(root,'plan.json'),jobs)
    server=preview(build,0,undefined,undefined,undefined,join(root,'levels'))
    await browserReady(server)
    const url='http://127.0.0.1:'+server.address().port
    browser=await chromium.launch({channel:'msedge',headless:true})
    summary.browser=browser.version()
    for(const job of jobs){
      const scene=scenes.find(s=>s.level.id+'@1'===job.key)
      summary.results.push(await attempt(browser,url,root,scene,job))
    }
    if(summary.results.every(r=>r.status==='passed'))summary.status='passed'
  }catch(e){summary.error=detail(e);console.error(summary.error)}
  finally{
    save(join(root,'summary.json'),summary)
    await browser?.close()
    server?.close()
  }
  return {root,summary}
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  assert.equal(process.argv.length,3,'node --import tsx ../qa/dual/mechanical-browser.mjs <ct-build>')
  const {summary}=await runMechanical(process.argv[2])
  if(summary.status!=='passed')process.exitCode=1
}
