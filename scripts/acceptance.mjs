// One invocation, one main commit. Never merge a repeat into a previous run.
import assert from 'node:assert/strict'
import {mkdirSync,readFileSync,writeFileSync,realpathSync,existsSync} from 'node:fs'
import {dirname,isAbsolute,join,relative,resolve} from 'node:path'
import {root,verifyCheckout} from './verify-clean.mjs'
import {recorder} from '../qa/dual/record.mjs'
import {sha} from '../qa/dual/matrix.mjs'

const [version,folder,...extra]=process.argv.slice(2)
assert(version&&folder&&!extra.length&&process.env.npm_execpath,
  'npm run test:acceptance -- X.Y.Z[-rc.N] <new external directory>')
const run=resolve(folder), original=realpathSync.native(root)
const rel=relative(original,run).replaceAll('\\','/')
assert((isAbsolute(rel)||rel.startsWith('../'))&&realpathSync.native(dirname(run))===dirname(run),'E_EXTERNAL')
const {commit,content}=verifyCheckout(original)
const pair=join(run,'pair'), tested=join(pair,'source-a'), dual=join(run,'dual')
const {step,ledger}=recorder(run)
const save=(name,obj)=>writeFileSync(join(run,name),JSON.stringify(obj,null,2)+'\n',{flag:'wx'})
mkdirSync(run)
mkdirSync(join(run,'logs/steps'),{recursive:true})
save('opening.json',{commit,content,version,started:new Date().toISOString()})
const npm=(name,cmd,args=[],cwd=tested)=>step(name,cwd,[process.execPath,process.env.npm_execpath,
  'run',cmd,...(args.length?['--',...args]:[])],{collect:true})
const results=[]
const check=(key,dir)=>{
  try {
    const {commit:id,content:hash,writes}=verifyCheckout(dir)
    assert.deepEqual([id,hash],[commit,content])
    results.push({key,writes})
  } catch(error) {
    results.push({key,error:String(error)})
    throw error
  }
}
try {
  const pairOK=await npm('paired','qa:release',[version,pair],original)===0
  if(pairOK){
    const release=JSON.parse(readFileSync(join(pair,'result.json')))
    assert.equal(release.commit,commit)
    check('installed',tested)
    for(const name of ['check','test','test:observe','test:desk','test:integration','test:dual',
      'test:author','test:release','test:clean','test:play','test:browser']){
      const label=name.replace(':','-')
      const args=['test','test:observe','test:desk'].includes(name)
        ?['--maxWorkers=1','--reporter=json','--outputFile='+join(run,label+'.json')]:[]
      await npm(label,name,args)
      if(name==='test:desk')await step('inventory',tested,[process.execPath,'qa/release/test-inventory.mjs',run],{collect:true})
    }
    const work=join(tested,'workshop')
    await step('synthetic',work,[process.env.WORKSHOP_PYTHON||'python','-I','-B','-m','unittest','discover',
      '-v','-s','experiments','-p','test_m0_performance.py'],{collect:true})
    await step('rail',work,[process.execPath,'experiments/mobile-rail.mjs','L02@6',join(run,'rail')],{collect:true})
    await step('inputs',work,[process.execPath,'experiments/r10-input.mjs'],{collect:true})
    for(const kind of ['A07','E03','H10'])await npm('handoff-'+kind,'test:handoff',[kind])
    await step('timers',tested,['pwsh','-NoProfile','-NonInteractive','-File','qa/dual/dispatch-timer.test.ps1',
      '-Workshop','workshop','-Output',join(run,'timers')],{collect:true})
    check('development',tested)
    const dualOK=await npm('dual','qa:dual',['all',dual])===0
    check('dual',tested)
    if(existsSync(join(dual,'opened.json')))await npm('camera','qa:camera',['full',dual])
    else {
      await npm('geometry','qa:camera')
      await npm('render','qa:camera',['browser'])
      results.push({key:'camera-compat',error:'no independent controlled build'})
    }
    check('camera',tested)
    // Never present a partial run as linked. Keep the remaining checks runnable.
    await npm('delivery','qa:delivery',[pair,release.sha256,'acceptance',...(dualOK?['--dual',dual]:[])],original)
    check('delivery',tested)
  }
} finally {
  try { check('original',original) }
  finally {
    const steps=ledger()
    const failed=steps.filter(r=>r.status!==0).map(r=>r.step)
    const summary={commit,content,version,finished:new Date().toISOString(),
      scope:'engineering; separate device, performance, human review and independent AI trials',
      steps:steps.length,ledger:sha(readFileSync(join(run,'logs/steps.jsonl'))),results,failed,
      complete:results.length===6&&results.every(r=>!r.error)&&failed.length===0}
    save('summary.json',summary)
    console.log(summary)
    if(!summary.complete)process.exitCode=1
  }
}
