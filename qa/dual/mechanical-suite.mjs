// Engineering only. A default run builds its own players. An explicitly named
// CT build may also be paired with an existing dist-test from the same build.
import {join} from 'node:path'
import {buildControlled} from '../../workshop/qa/build.mjs'
import {assert,save} from './rt-files.mjs'
import {runMechanical} from './mechanical-browser.mjs'
import {challengeMechanical} from './mechanical-faults.mjs'
import {runRealtime} from './mechanical-realtime.mjs'

assert(process.argv.length<=3,'npm run test:mechanical [-- <ct-build>]')
const {root,summary}=await runMechanical(process.argv[2]??await buildControlled())
const report={production:false,status:'failed',controlled:summary.results.length}
try{
  assert.equal(summary.status,'passed','see summary.json for first failures')
  assert.equal(report.controlled,17)
  report.rejected=challengeMechanical(root)
  console.log('CT faults rejected',report.rejected.length)
  const live=await runRealtime(root)
  assert(live.ok&&live.results.length===4)
  report.realtime=live.results.length
  report.status='passed'
}catch(error){
  report.error=String(error)
  throw error
}finally{
  save(join(root,'suite.json'),report)
}
