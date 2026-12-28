// Compare actual assertion names, including multiplicity. The three modes overlap.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync,writeFileSync} from 'node:fs'
import {relative,resolve,join} from 'node:path'
import {root} from '../../scripts/verify-clean.mjs'
import {sha} from '../dual/digest.mjs'

const [dir,...extra]=process.argv.slice(2)
assert(dir&&!extra.length,'test-inventory <acceptance run>')
const shop=resolve(root,'workshop')
const tracked=execFileSync('git',['ls-files','-z'],{cwd:shop,encoding:'utf8'})
  .split('\0').filter(f=>/\.(test|spec)\.[cm]?[jt]sx?$/.test(f)).sort()
const conditional='engine/world.test.ts\tpreserves initial state and detects gaps in long-session telemetry by tick'
const pending=[
  'tools/input-diagnosis.test.ts\tobserves the same first hit and hidden decoration without a second ray',
  'tools/observe-r10.test.ts\tE08 records all sensor × object × collider intersections without the HUD count',
  'tools/observe-r10.test.ts\tE08 preserves per-step solver contact witnesses and interruption before a new hold',
  'tools/observe-r10.test.ts\tE08 traces each independent switch and stable material around actual ray hits',
  'tools/observe-r10.test.ts\tE08 preserves the moving target center and occlusion on a missed release',
  'tools/observe-r10.test.ts\tE08 joins checkpoints by independent physics, draw and receipt cursors'
].sort()
const summary={}
function audit(mode,expected,skipped=[]){
  const raw=readFileSync(join(dir,mode+'.json'))
  const report=JSON.parse(raw)
  const files=[],names=[],omitted=[]
  for(const suite of report.testResults){
    const path=relative(shop,suite.name).replaceAll('\\','/')
    files.push(path)
    assert(suite.assertionResults.length>0,path)
    for(const row of suite.assertionResults){
      // Three allocates a fresh UUID for each camera. Preserve model, parameters
      // and the rest of its printed state while comparing the two installations.
      let title=row.fullName
      if(path==='tools/visual-views.test.ts'&&title.startsWith('frames local axes,'))
        title=title.replace(/uuid: '[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}'/g,"uuid: '<generated>'")
      const id=path+'\t'+title
      names.push(id)
      if(row.status==='pending'||row.status==='skipped')omitted.push(id)
      else assert.equal(row.status,'passed',id)
    }
  }
  assert.equal(report.success,true,mode)
  assert.deepEqual(files.sort(),expected)
  assert.deepEqual(omitted.sort(),skipped)
  assert.equal(names.length,report.numTotalTests)
  assert.equal(report.numPassedTests,names.length-omitted.length)
  names.sort()
  summary[mode]={files:files.length,total:names.length,passed:report.numPassedTests,omitted,
    report:sha(raw),names:sha(JSON.stringify(names))}
  return names
}
const normal=audit('test',tracked,pending)
assert(normal.length>=1612,'E_COVERAGE review removal of any tests')
const observation=audit('test-observe',tracked)
const desk=audit('test-desk',tracked.filter(s=>s.startsWith('workbench/')))
assert.deepEqual(observation,[...normal,conditional].sort())
assert.deepEqual(desk,normal.filter(n=>n.startsWith('workbench/')))
writeFileSync(join(dir,'test-inventory.json'),JSON.stringify(summary,null,2)+'\n',{flag:'wx'})
console.log(summary)
