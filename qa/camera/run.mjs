// The numerical oracle has no browser requirement. Timed measurements have
// their own explicit entry so they cannot overlap CT or the real-time window.
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync,realpathSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join,resolve,dirname} from 'node:path'
import {recorder} from '../dual/record.mjs'
import {cameraScope,checkCameraSteps} from './scope.mjs'
import {foundationBytes} from '../fixture-manifest.mjs'
import {registration,foundationPin,plan,sha} from './geometry.mjs'

const qa=dirname(fileURLToPath(import.meta.url))
const project=resolve(qa,'../..'),work=join(project,'workshop')
const [suite='geometry',source,...args]=process.argv.slice(2)
cameraScope(suite)
assert(!args.length,'unexpected camera arguments')
const needsSource=['compat','full','cover'].includes(suite)
assert.equal(Boolean(source),needsSource,'compat/full require the prepared dual run. cover requires the kit unpack directory')
const input=source&&realpathSync.native(source)
const parent=suite==='cover'?join(dirname(input),'camera'):join(project,'.cache','camera')
mkdirSync(parent,{recursive:true})
assert.equal(realpathSync.native(parent),parent)
const out=mkdtempSync(join(parent,suite+'-'))
console.log(out)
const dir=name=>join(out,name)
mkdirSync(dir('logs/steps'),{recursive:true})
const {step,ledger}=recorder(out)
const run=(name,task,...rest)=>step(name,work,[process.execPath,'--import','tsx',join(qa,task+'.mjs'),...rest],{collect:true})
const union=readFileSync(join(project,'qa/fixtures/manifest.json'))
const tree=sha(foundationBytes(union,project))
assert.equal(tree,plan.content)
const timed=suite==='budget'
const runControlled=suite==='compat'||suite==='full'
const scenarios=suite==='scenarios'||suite==='full'
async function controlledBuild(name){
  await step(name,work,[process.execPath,'qa/build.mjs','--camera',out])
  const path=realpathSync.native(readFileSync(join(out,'logs',name+'.log'),'utf8').trim().split(/\r?\n/).at(-1))
  assert.equal(dirname(path),out)
  return path
}
const {cameraReference}=runControlled?await import('./reference.mjs'):{}
const binding=runControlled?cameraReference(project,input):null
const meta={suite,binding,registration,foundationPin,content:tree,union:sha(union),timed,started:new Date().toISOString(),node:process.version}
const save=(name,obj)=>writeFileSync(dir(name),JSON.stringify(obj,null,2)+'\n',{flag:'wx'})
save('start.json',meta)
if(suite==='geometry'||suite==='full'){
  for(const task of ['check','stress'])await run(task,task,dir(task))
}
if(suite==='browser'||scenarios)await run('fixture','fixture',dir('fixture'))
if(scenarios||runControlled){
  const own=await controlledBuild('control')
  const reference=runControlled?binding.reference:await controlledBuild('reference')
  await run('compat','compat',reference,own,dir('compat'))
  await run('targets','targets',own,dir('targets'))
}
if(scenarios){
  const demo=dir('demo')
  const release=join(demo,'comparison.html'),observation=join(demo,'observe.html')
  for(const [name,flags] of [['public',[]],['private',['--observe']]]){
    await step(name,work,[process.execPath,'experiments/lens-comparison/build.mjs',demo,...flags])
  }
  await run('interaction','interaction',observation,release,dir('interaction'))
  for(const task of ['ride','desk','scenes','g10'])await run(task,task,dir(task))
  await run('album','album',dir('scenes'))
  await run('reader','album-check',dir('scenes'),dir('reader'))
  await run('scene-proof','scene-proof',dir('scenes'),dir('scene-proof'))
  if(runControlled)await run('recapture','legacy-scenes',join(input,'src'),dir('scenes'),dir('recapture'))
  await run('g10-audit','g10',dir('g10'),'--audit')
  await step('landmarks',work,[process.env.WORKSHOP_PYTHON||'python','-I','-B','-X','utf8',
    join(qa,'landmarks.py'),dir('g10')],{collect:true})
}
if(runControlled)assert.deepEqual(cameraReference(project,input),binding)
if(timed)await run('budget','performance',dir('budget'))
if(suite==='cover'){
  await run('cover-cross','cover-cross',input,dir('cross'))
  await run('cover-audit','cover-cross',input,dir('cross'),'--audit')
}
const steps=ledger()
const failed=checkCameraSteps(suite,steps)
const result={...meta,finished:new Date().toISOString(),steps:steps.length,failed}
save('summary.json',result)
console.log(result)
if(failed.length)process.exitCode=1
