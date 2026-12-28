// The numerical oracle has no browser requirement. Timed measurements have
// their own explicit entry so they cannot overlap CT or the real-time window.
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,readFileSync,readdirSync,writeFileSync,realpathSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join,resolve,dirname} from 'node:path'
import {recorder} from '../dual/record.mjs'
import {requireProduction,inspectContent} from '../../scripts/paths.mjs'
import {foundationBytes} from '../fixture-manifest.mjs'
import {registration,foundationPin,plan,sha} from './geometry.mjs'

const qa=dirname(fileURLToPath(import.meta.url))
const project=resolve(qa,'../..'),work=join(project,'workshop')
const [suite='geometry',source,...args]=process.argv.slice(2)
const choices=['geometry','browser','compat','cover','budget','full']
assert(choices.includes(suite)&&!args.length,'camera: '+choices.join(' | '))
if(!['geometry','browser'].includes(suite))requireProduction()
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
inspectContent()
const tree=sha(['geometry','browser'].includes(suite)?foundationBytes(union):union)
assert.equal(tree,plan.content)
const timed=suite==='budget'
const runControlled=suite==='compat'||suite==='full'
function controlledBuild(){
  const roots=readdirSync(join(work,'evidence')).filter(x=>/^controlled-[\w-]+$/.test(x))
  assert.equal(roots.length,1,'use one clean development build')
  return join(work,'evidence',roots[0])
}
const own=runControlled?controlledBuild():undefined
const meta={suite,registration,foundationPin,content:tree,union:sha(union),timed,started:new Date().toISOString(),node:process.version}
const save=(name,obj)=>writeFileSync(dir(name),JSON.stringify(obj,null,2)+'\n',{flag:'wx'})
save('start.json',meta)
if(suite==='geometry'||suite==='full'){
  for(const task of ['check','stress'])await run(task,task,dir(task))
}
if(suite==='browser')await run('fixture','fixture',dir('fixture'))
if(suite==='full'){
  const demo=dir('demo')
  const release=join(demo,'小小物境-三关九种视角.html'),observation=join(demo,'observe.html')
  for(const [name,flags] of [['public',[]],['private',['--observe']]]){
    await step(name,work,[process.execPath,'experiments/lens-comparison/build.mjs',demo,...flags])
  }
  await run('entry','entry',release,dir('entry'))
  for(const task of ['switch','stale','reach','far-touch','layout','ride','play','occlusion'])
    await run(task,task,observation,dir(task))
  await run('play-audit','play-audit',dir('play'),dir('play-audit.json'))
  await run('offline','offline',release,dir('play'),dir('offline'))
  // Suspension compares two motions at the same tick. Only CT can advance a fixed step.
  await run('suspension','suspension',own,dir('suspension'))
  for(const task of ['desk','fixture','scenes','g10'])await run(task,task,dir(task))
  await run('album','album',dir('scenes'))
  await run('reader','album-check',dir('scenes'),dir('reader'))
  await run('scene-proof','scene-proof',dir('scenes'),dir('scene-proof'))
  if(runControlled)await run('recapture','legacy-scenes',join(input,'src'),dir('scenes'),dir('recapture'))
  await run('g10-audit','g10',dir('g10'),'--audit')
  await step('landmarks',work,[process.env.WORKSHOP_PYTHON||'python','-I','-B','-X','utf8',
    join(qa,'landmarks.py'),dir('g10')],{collect:true})
}
if(runControlled){
  const [ct,pin]=readFileSync(join(input,'logs/planCT.log'),'utf8').trim().split(/\r?\n/).at(-1).split(' ')
  assert.match(ct,/^evidence\/ct-[\w-]+$/)
  const check=join(input,'src/workshop')
  const raw=readFileSync(join(check,ct,'plan.json'))
  assert.equal(sha(raw),pin)
  const build=JSON.parse(raw).source.build
  assert.match(build,/^evidence\/controlled-[\w-]+$/)
  await run('compat','compat',join(check,build),own,dir('compat'))
  await run('offset','offset',own,dir('offset'))
  await run('small-offset','offset',own,dir('small-offset'),'--small')
}
if(timed)await run('budget','performance',dir('budget'))
if(suite==='cover'){
  await run('cover-cross','cover-cross',input,dir('cross'))
  await run('cover-audit','cover-cross',input,dir('cross'),'--audit')
}
const steps=ledger()
const failed=steps.filter(s=>s.status!==0).map(s=>s.step)
assert(steps.length>0)
const result={...meta,finished:new Date().toISOString(),steps:steps.length,failed}
save('summary.json',result)
console.log(result)
if(failed.length)process.exitCode=1
