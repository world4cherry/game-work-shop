// node qa/foundation/bench/compare.mjs <P0> <P3 dial> <P3 whole>
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import {join} from 'node:path'

assert.equal(process.argv.length,5,'node qa/foundation/bench/compare.mjs <P0> <P3 dial> <P3 whole>')
const limits={dragFrameP95Ms:33.3,dragFeedbackP95Ms:100,restarts:20}
const reviewed=process.argv.slice(2).map(dir=>{
  const read=file=>JSON.parse(fs.readFileSync(join(dir,file+'.json'),'utf8'))
  const plan=read('plan'),summary=read('summary')
  const rows=JSON.parse(execFileSync(process.execPath,[join(import.meta.dirname,'review.mjs'),dir],{encoding:'utf8'}))
  for(const {file,bytes,sha256} of plan.files){
    const data=fs.readFileSync(join(dir,'data',file))
    assert.equal(data.length,bytes)
    assert.equal(createHash('sha256').update(data).digest('hex'),sha256)
  }
  return {plan,summary,rows}
})
const [baseline,dial,whole]=reviewed
assert.equal(baseline.plan.repeat,1)
assert.equal(dial.plan.group,'dial')
assert.equal(whole.plan.group,'whole')
assert.deepEqual(whole.plan.files,baseline.plan.files)
assert.deepEqual(dial.plan.build,whole.plan.build)
assert.equal(dial.plan.scriptSha256,whole.plan.scriptSha256)
for(const {plan,summary} of [dial,whole]){
  assert.equal(plan.repeat,3)
  assert.equal(plan.restarts,limits.restarts)
  for(const k of ['machine','model','durationMs','warmupMs','viewport','deviceScaleFactor','pointer','target'])
    assert.deepEqual(plan[k],baseline.plan[k],k)
  assert.equal(summary.edge,baseline.summary.edge)
  const [first]=summary.trials,[p0]=baseline.summary.trials
  assert.deepEqual(first.environment,p0.environment)
  assert.deepEqual(first.initial.projection,p0.initial.projection)
  assert.deepEqual(first.initial.screen,p0.initial.screen)
}
const stable=([before,after])=>before===after
function describe({plan,summary,rows}){
  const drag=rows.filter(t=>t.name.startsWith('drag-')),resets=rows.filter(t=>t.name.startsWith('restart-'))
  const check={
    dragFrame:drag.every(t=>t.frameP95Ms<=limits.dragFrameP95Ms),
    dragFeedback:drag.every(t=>t.latencyP95Ms<=limits.dragFeedbackP95Ms),
    listeners:resets.every(t=>stable(t.listeners)),
    sources:resets.every(t=>stable(t.sources))
  }
  return {ok:Object.values(check).every(Boolean),check,startedAt:summary.startedAt,finishedAt:summary.finishedAt,
    buildBytes:plan.buildBytes,rounds:plan.repeat,operation:plan.operation,
    startPoint:summary.trials[0].initial.startPoint??summary.trials[0].initial.screen,
    dragFrameP95Ms:drag.map(t=>t.frameP95Ms),dragFeedbackP95Ms:drag.map(t=>t.latencyP95Ms),
    restartP95Ms:resets.map(t=>t.restartP95Ms),rows}
}
const result={limits,edge:baseline.summary.edge,renderer:baseline.summary.trials[0].environment.renderer,
  p0:describe(baseline),dial:describe(dial),whole:describe(whole)}
console.log(JSON.stringify(result,null,2))
if(!result.dial.ok||!result.whole.ok)process.exitCode=1
