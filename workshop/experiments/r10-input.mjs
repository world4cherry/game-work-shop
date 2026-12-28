// Supplementary touch checks for every registered revision. Keep separate
// from the controlled/real-time scores and from human device acceptance.
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {mkdirSync,mkdtempSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {gzipSync} from 'node:zlib'
import {chromium} from 'playwright'
import {tsImport} from 'tsx/esm/api'
import {preview,browserReady} from '../tools/serve.mjs'
import {requireProduction,sourceLevels,regular,sha} from '../tools/project-paths.mjs'

const read=p=>JSON.parse(regular(p))
const save=(path,value)=>writeFileSync(path,JSON.stringify(value,null,2)+'\n',{flag:'wx'})
const viewport={width:390,height:844}
const eq=assert.deepStrictEqual

export function touchSource(key,levels,original){
  const [id,v]=key.split('@')
  assert(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}@[1-9]\d*$/.test(key),'E_KEY')
  const revision=Number(v),dir=join(levels,id,v)
  const level=read(join(dir,'level.json'))
  eq([level.id,level.revision],[id,revision],'E_KEY')
  const digests={}
  for(const doc of ['level','solution','acceptance',...(level.scene.art?['art']:[])]){
    const path=join(dir,doc+'.json')
    digests[doc]=sha(regular(path))
    assert.equal(digests[doc],sha(regular(join(original,id,v,doc+'.json'))),'E_CHANGED '+doc)
  }
  if(level.scene.art)for(const {sha256} of read(join(dir,'art.json')).assets){
    assert.match(sha256,/^[a-f0-9]{64}$/)
    assert.equal(sha(regular(join(levels,'../models',sha256+'.glb'))),sha256,'E_MODEL')
  }
  return {id,revision,level,digests,solution:read(join(dir,'solution.json')),acceptance:read(join(dir,'acceptance.json'))}
}

// The caller supplies explicit roots. No default level, source fallback or
// automatic choice based on a successful trace is available on this path.
export async function touchRevision({key,levels,original,build,browser,out,cases}){
  const {id,revision,level,solution,acceptance,digests}=touchSource(key,levels,original)
  const {options,plan,assess,requireInteraction}=await tsImport('../tools/replay-core.ts',import.meta.url)
  const {drive,recorder}=await tsImport('../tools/replay-browser.ts',import.meta.url)
  const {checkInput}=await tsImport('../tools/input-proof.ts',import.meta.url)
  const opts=options(['--levels',levels,'--id',id,'--revision',String(revision),'--mode','touch'])
  const {trials}=plan(opts.selections[0],opts,level,solution,acceptance)
  assert(cases.length&&new Set(cases).size===cases.length)
  eq(acceptance.cases.map(c=>c.id),cases,'E_CASE_ORDER')
  eq(trials.map(t=>[t.id,t.expected.settlements]),[...cases.map(c=>[c,0]),['solve',1]])
  const evidence={key,digests,tests:[]}
  const nav={schemaVersion:1,defaultKey:key,entries:[{id,revision,label:id}]}
  const server=preview(build,0,undefined,undefined,nav,levels)
  try{
    await browserReady(server)
    const origin='http://127.0.0.1:'+server.address().port
    for(const [i,test] of trials.entries()){
      const page=await browser.newPage({viewport,hasTouch:true,isMobile:true,serviceWorkers:'block'})
      const row={id:test.id,kind:test.kind,errors:[]}
      evidence.tests.push(row)
      const stem=join(out,key+'-'+i)
      page.setDefaultTimeout(15000)
      page.on('pageerror',e=>row.errors.push(String(e)))
      page.on('response',r=>{if(!r.ok())row.errors.push([r.status(),r.url()])})
      const log=recorder(page,level)
      try{
        await page.goto(origin+'/?id='+id+'&v='+revision)
        await page.waitForSelector('canvas[data-ready]')
        const before=await page.evaluate(()=>window.observe(-2).readyAt)
        await drive(page,true,test,0,log)
        const actionMs=log.actionMs
        const state=await log.capture()
        eq([state.raw.id,state.raw.revision,state.seed],[id,revision,level.seed])
        const trace={...state,dispatch:log.input,timing:log.timing,timeline:log.timeline}
        const bytes=gzipSync(JSON.stringify({test,actionMs,trace}))
        writeFileSync(stem+'.json.gz',bytes,{flag:'wx'})
        row.sha256=sha(bytes)
        checkInput(trace,'touch',0,test,actionMs,viewport)
        const {actual,failures}=assess(state.frames,test.expected)
        eq(failures,[])
        row.actual=actual
        row.received=state.input.length
        row.sent=log.input.length
        const solved=test.kind==='solution'
        if(solved)requireInteraction(state.frames,state.input,actual.firstSettlementTick,level)
        assert.equal(await page.locator('dialog[open]').count(),Number(solved))
        await page.screenshot({path:stem+'.png'})
        // A deliberate held negative can still own a live touch. Close that
        // page after inspection. Verify the real replay button on each solve.
        if(solved){
          await page.locator('#action').tap()
          await page.waitForFunction(t=>window.observe?.(-2)?.readyAt>t&&document.querySelector('canvas[data-ready]'),before)
          const reset=await page.evaluate(()=>{
            const s=window.observe(-2)
            return [s.raw.id,s.raw.revision,s.raw.received,s.frames[0].events,!!s.grab]
          })
          eq(reset,[id,revision,0,0,false])
          row.reset=true
        }
        eq(row.errors,[])
      }catch(error){
        row.failure=String(error)
        await page.screenshot({path:stem+'-failure.png',timeout:2500}).catch(()=>{})
      }finally{await page.close()}
    }
  }finally{
    server.close()
    save(join(out,key+'.json'),evidence)
  }
  assert(evidence.tests.length===trials.length&&evidence.tests.every(r=>!r.failure),'E_TOUCH '+key)
  eq(touchSource(key,levels,original).digests,digests)
  return evidence
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const roster=requireProduction()
  const {loadProtocol}=await import('../../qa/dual/rt-registration.mjs')
  const {planHash}=loadProtocol()
  const args=process.argv.slice(2),[flag,kit,location]=args
  assert(!args.length||args.length===3&&flag==='--kit'&&kit&&location,'r10-input.mjs [--kit <root> <new-output>]')
  if(!kit)mkdirSync('evidence',{recursive:true})
  const out=kit?resolve(location):mkdtempSync('evidence/r10-input-')
  if(kit)mkdirSync(out)
  console.log(out)
  const keys=roster.suites.current
  const report={planHash,dataRef:roster.scope.dataRef,keys,checked:[],failures:[],ok:false}
  save(join(out,'plan.json'),{planHash,scope:roster.scope,cases:roster.cases})
  const browser=await chromium.launch({channel:'msedge'})
  try{
    for(const key of keys){
      const id=key.split('@')[0]
      const levels=kit?resolve(kit,'projects',id,'data/levels'):sourceLevels
      const build=kit?resolve(kit,'runtime/dist-test'):resolve('dist-test')
      try{
        await touchRevision({key,levels,original:sourceLevels,build,browser,out,cases:roster.cases[key]})
        report.checked.push(key)
      }catch(error){
        report.failures.push({key,error:error.stack})
      }
    }
    eq(report.failures,[])
    eq(report.checked,keys)
    assert.equal(loadProtocol().planHash,planHash,'E_CHANGED_BATCH')
    report.ok=true
  }finally{
    save(join(out,'summary.json'),report)
    await browser.close()
  }
}
