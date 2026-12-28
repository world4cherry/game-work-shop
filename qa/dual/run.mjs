// Orchestrate one independent assessment. Never silently resume, re-score,
// or reuse a run after an interrupted host or an incomplete phase.
import assert from 'node:assert/strict'
import {existsSync,mkdirSync,readFileSync,readdirSync,realpathSync,writeFileSync} from 'node:fs'
import {join,resolve,dirname,relative,isAbsolute} from 'node:path'
import {fileURLToPath} from 'node:url'
import {verifyCheckout} from '../../scripts/verify-clean.mjs'
import {registration,verifyFiles,verifyOpening,original} from './rt-registration.mjs'
import {project,sha} from './matrix.mjs'
import {recorder} from './record.mjs'

import {requireProduction} from '../../scripts/paths.mjs'
requireProduction()
const [stage,input,...extra]=process.argv.slice(2)
assert(['prepare','ct','rt','review','all'].includes(stage)&&input&&!extra.length,
  'npm run qa:dual -- prepare|ct|rt|review|all <fresh-run-directory>')
const root=realpathSync.native(project),qa=dirname(fileURLToPath(import.meta.url))
const run=resolve(input),src=join(run,'src'),work=join(src,'workshop'),review=join(run,'review')
const parent=realpathSync.native(dirname(run))
assert.equal(dirname(run),parent,'E_PARENT')
const rel=relative(root,run).replaceAll('\\','/')
assert(rel.startsWith('../')||isAbsolute(rel)||rel.startsWith('.cache/'),'E_RUN_LOCATION')
const file=(p,v)=>writeFileSync(p,JSON.stringify(v,null,2)+'\n',{flag:'wx'})
const read=p=>JSON.parse(readFileSync(p))
const {logs,lines,step,status,ledger}=recorder(run)
const registered=registration()
const {version}=registered.protocol.environment
const qaArgs=[run,logs,original,review]
const node=process.execPath
const host=(name,script,...args)=>step(name,root,[node,join(qa,script+'.mjs'),...args])
const verify=(label,script)=>host(label,script,...qaArgs)
const test=(label,...args)=>step(label,work,[node,...args])
const plan=()=>{
  const [dir,pin]=lines('planCT').at(-1).split(' ')
  assert.match(dir,/^evidence\/ct-[\w-]+$/)
  assert.match(pin,/^[a-f0-9]{64}$/)
  const raw=readFileSync(join(work,dir,'plan.json'))
  assert.equal(sha(raw),pin)
  return {dir,pin,build:JSON.parse(raw).source.build}
}
function crossCheck(){
  const reg=registration()
  assert.deepEqual(reg,registered)
  const main=verifyCheckout(root),copy=verifyCheckout(src)
  assert.deepEqual([main.commit,main.tree,main.content],[copy.commit,copy.tree,copy.content])
  verifyFiles(read(join(logs,'pin.json')),main.entries,copy.entries)
  const seal=verifyOpening(reg,read(join(run,'opened.json')),readFileSync(join(review,'seal.json')),
    sha(readFileSync(join(run,'candidate.json'))),plan().pin,sha(readFileSync(join(logs,'pin.json'))))
  assert.deepEqual(read(join(review,'exclusion.json')),[],'E_INITIAL_EXCLUSIONS')
  assert.equal(realpathSync.native(run),run)
  return seal
}
async function prepare(){
  assert(!existsSync(run),'E_EXISTS')
  assert(process.env.npm_execpath,'Run via npm')
  const source=verifyCheckout(root)
  mkdirSync(run)
  mkdirSync(logs)
  mkdirSync(join(logs,'steps'))
  mkdirSync(join(run,'empty'))
  file(join(logs,'pin.json'),source.entries)
  await step('checkout',root,['git','clone','--quiet','--no-local','--no-hardlinks','--single-branch','--branch','main',
    '--template='+join(run,'empty'),'-c','core.autocrlf=false','-c','core.longpaths=true','--',root,src])
  await step('detachRemote',root,['git','-C',src,'remote','remove','origin'])
  const copy=verifyCheckout(src,{pristine:true})
  assert.equal(source.commit,copy.commit)
  verifyFiles(source.entries,copy.entries,read(join(logs,'pin.json')))
  const npm=process.env.npm_execpath
  const cache=process.env.WORKSHOP_NPM_CACHE||join(root,'.cache','npm')
  await step('install',src,[node,npm,'run','setup','--','--prefer-offline'],{env:{WORKSHOP_NPM_CACHE:cache}})
  await step('build',src,[node,npm,'run','build'])
  const [out,...rest]=readdirSync(join(work,'evidence'))
  assert.match(out,/^controlled-[\w-]+$/)
  assert.equal(rest.length,0)
  await test('planCT','--import','tsx','qa/ct.mjs','plan','evidence/'+out,version)
  await test('candidate','experiments/touch-policy.mjs','seal',join(run,'candidate.json'))
  await verify('seal','rt-seal')
  file(join(review,'exclusion.json'),[])
  const {dir,pin}=plan()
  await host('preflight','ct-review','--registration',original,work,dir,pin)
  file(join(run,'opened.json'),{commit:source.commit,tree:source.tree,seal:sha(readFileSync(join(review,'seal.json'))),pin})
  console.log('Preflight complete',run,pin)
}
const failures=[]
async function collect(label,fn){
  try{await fn();return true}
  catch(error){failures.push({label,reason:String(error)});console.error(label,String(error));return false}
}
async function controlled(){
  crossCheck()
  file(join(run,'start-ct.json'),{at:new Date().toISOString()})
  const {dir,pin,build}=plan()
  const fixtures=['engine/world.test.ts','engine/productionPhysics.test.ts','player/controlled.test.ts',
    'experiments/physics.test.ts','experiments/m1-levels.test.ts']
  for(let i=1;i<=3;i++){
    const k='logic'+i
    await collect(k,()=>test(k,'node_modules/vitest/vitest.mjs','run','--exclude','**/.cache/**','--maxWorkers=1',
      '--mode','observe','--reporter=json','--outputFile='+join(logs,k+'.json'),...fixtures))
  }
  await collect('fault',()=>verify('fault','rt-fault'))
  await collect('runCT',()=>test('runCT','--import','tsx','qa/ct.mjs','run',dir,pin))
  await collect('reportCT',()=>test('reportCT','--import','tsx','qa/ct.mjs','report',dir,pin))
  await collect('extra',()=>test('extra','--import','tsx','experiments/ct-extra.mjs',build))
  await collect('extraProof',()=>host('extraProof','extra-proof',work,logs,dir,pin))
  await collect('clock',()=>host('clock','clock-compare',join(root,'workshop'),work,join(review,'clocks.json')))
  await collect('motion',()=>host('motion','motion-matrix',work,join(review,'motion.json')))
  await collect('viewGuard',()=>test('viewGuard','--import','tsx',join(qa,'view-guard.mjs'),dir))
  crossCheck()
  file(join(run,'ct.json'),{at:new Date().toISOString(),failures:[...failures]})
  console.log('Controlled result',failures)
}
async function realtime(){
  const seal=crossCheck()
  const ct=read(join(run,'ct.json'))
  // The persisted CT verdict is read again during review. Keep this
  // phase's list local when all stages run in one process.
  failures.length=0
  assert(!existsSync(join(run,'rt.json')))
  assert(process.platform==='win32'&&process.arch==='x64','E_HOST Windows x64')
  file(join(run,'start-rt.json'),{at:new Date().toISOString(),ctFailures:ct.failures})
  const timed=phase=>step('host-'+phase,work,['pwsh','-NoProfile','-NonInteractive','-File',
    join(qa,'timed.ps1'),'-Phase',phase,'-RunRoot',run,'-Pin',seal.candidate])
  const power=mode=>host('power-'+mode,'rt-power',mode,run,logs,join(review,'power-'+mode),
    ...(mode==='after'?[join(review,'power-before')]:[]))
  // Refuse to count results without the beginning of the continuity record.
  const armed=await collect('power-before',()=>power('before'))
  if(armed){
    await collect('delay',()=>timed('delay'))
    await collect('controls',()=>verify('controls','rt-controls'))
    // Pressure is the only registered overlap. Both hosts must finish before the quiet window.
    await Promise.all(['suites','pressure'].map(k=>collect(k,()=>timed(k))))
    const open=await collect('probe',()=>timed('probe'))
    if(open){
      await collect('independent',()=>timed('independent'))
      await collect('window',()=>timed('window'))
    }
    if(existsSync(join(logs,'current.log'))){
      await collect('ctReview',async()=>{
        const {dir,pin}=plan()
        const [suite]=lines('current')
        assert.match(suite,/^evidence\/suite-[\w-]+$/)
        const first=registered.expected.find(v=>v.scope==='current'&&v.group==='normal-1'&&v.mode==='mouse')
        const matches=read(join(work,suite,'index.json')).filter(g=>g.group===first.group&&g.id+'@'+g.rev===first.key)
        assert.equal(matches.length,1,'E_RT_CONTROL')
        const {path}=matches[0]
        assert.match(path,/^evidence\/replay-[\w-]+$/)
        const summary=read(join(work,path,'summary.json'))
        const firstCase=summary.cases[0]
        assert.deepEqual([firstCase.id+'@'+firstCase.revision,firstCase.mode,firstCase.seed,firstCase.caseId],
          [first.key,first.mode,first.seed,first.caseId],'E_RT_CONTROL')
        assert.deepEqual([summary.commit,summary.dirty,summary.buildHash],[seal.commit,false,seal.identities['dist-test']])
        assert(!seal.preexisting.includes(path.slice(9)))
        await host('ctReview','ct-review','--registration',original,work,dir,pin,join(work,path,'case-1.frames.json'))
      })
    }
    if(open)await collect('x26',()=>test('x26','--import','tsx','experiments/check-x26.mjs',lines('independent')[0],
      join(run,'touch-independent'),registered.protocol.currentRTplans.current))
  }
  ledger()
  if(armed)await collect('power-after',()=>power('after'))
  crossCheck()
  file(join(run,'rt.json'),{at:new Date().toISOString(),failures:[...failures]})
  console.log('Realtime result',failures)
}
async function reviewRun(){
  crossCheck()
  const previous=['ct','rt'].flatMap(k=>read(join(run,k+'.json')).failures)
  failures.length=0
  file(join(run,'start-review.json'),{at:new Date().toISOString()})
  await collect('review',()=>verify('review','rt-review'))
  if(existsSync(join(review,'review.json'))){
    await collect('unique',()=>host('unique','history',join(review,'exclusion.json'),join(review,'review.json')))
    await collect('challenge',()=>verify('challenge','rt-challenge'))
  }
  for(const k of ['logic1','logic2','logic3','fault','runCT','reportCT','extra','extraProof','delay','controls','suites',
    'pressure','probe','independent','window','ctReview','x26','power-before','power-after','review','challenge',
    'motion','clock','viewGuard','unique']){
    const id=['suites','pressure','probe','independent','window'].includes(k)?'host-'+k:k
    await collect('receipt-'+k,()=>{
      const row=status(id)
      assert.equal(row.status,0)
      assert.equal(row.stdout,sha(readFileSync(join(logs,id+'.log'))))
      assert.equal(row.stderr,sha(readFileSync(join(logs,id+'.stderr'))))
    })
  }
  if(!previous.length&&!failures.length)await collect('link',()=>verify('link','attach'))
  const seal=crossCheck()
  const linked=join(review,'linked.json')
  const passed=!previous.length&&!failures.length&&existsSync(linked)
  const result={commit:registered.commit,seal:seal.candidate,scope:'engineering',passed,
    failures:[...previous,...failures],linked:passed?sha(readFileSync(linked)):null}
  file(join(run,'result.json'),result)
  console.log(JSON.stringify(result))
  if(!passed)process.exitCode=1
}
if(stage==='all'||stage==='prepare')await prepare()
if(stage==='all'||stage==='ct')await controlled()
if(stage==='all'||stage==='rt')await realtime()
if(stage==='all'||stage==='review')await reviewRun()
if(failures.length)process.exitCode=1
