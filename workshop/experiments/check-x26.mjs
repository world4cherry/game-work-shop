// Run with node --import tsx from the tested workshop. Reconstruct trials
// from the pre-registered batch and source documents, never a run summary.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {requireProduction} from '../tools/project-paths.mjs'
import {options,plan} from '../tools/replay-core.ts'
import {checkObservation} from '../tools/trace-audit.ts'
import {inputPlan,receiptPoint} from '../../qa/dual/input-contract.mjs'

const read=p=>readFileSync(p,'utf8').replace(/^\uFEFF/,'')
const json=p=>JSON.parse(read(p))
const hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex')
const makeStats=()=>({cases:0,offset:0,sent:0,received:0,settlements:0})
const eq=assert.deepStrictEqual

// Bind the trace to the requested target before measuring. Sample time
// and event time may differ, especially for moving body centres.
export function checkWindowOffset(hit,timing,step,offset){
  const point=receiptPoint(step,hit)
  eq([timing.touch,timing.target,timing.part,timing.anchor,timing.offset,timing.receivedTick],
    [true,step.target,step.part,step.anchor,offset,hit.tick],'E_WINDOW_TARGET')
  eq([hit.pointerType,hit.type,hit.seq],['touch','pointerdown',1],'E_WINDOW_PRESS')
  if(step.anchor&&step.anchor!=='center')eq(timing.receivedAnchor,point,'E_WINDOW_ANCHOR')
  eq([hit.x,hit.y],[Math.fround(point[0]+offset),Math.fround(point[1])],'E_WINDOW_OFFSET')
}

// Check the script's press/release structure independently of the detailed
// timing, coordinates, optional move on release and coalescing proof in checkInput.
export function actionOrder(steps,sent,received,mode){
  const edges=[]
  let next=0
  for(const [i,s] of steps.entries()){
    const start=next
    while(sent[next]?.step===i)next++
    const events=sent.slice(start,next),types=events.map(e=>e.type)
    if(s.type==='up'){
      assert(types.length===1||types.length===2,'E_RELEASE')
      eq(types,types.length===1?['up']:['move','up'])
    }else{
      const spec={wait:[],click:['down','up'],down:['down'],move:Array(10).fill('move')}
      assert(Object.hasOwn(spec,s.type),'E_STEP')
      eq(types,spec[s.type],'E_DISPATCH '+i)
    }
    if(s.type==='down'||s.type==='click')edges.push(['pointerdown',s.target])
    if(s.type==='up'||s.type==='click')edges.push(['pointerup'])
  }
  assert.equal(next,sent.length,'E_EXTRA_DISPATCH')
  const actual=received.filter(e=>e.type!=='pointermove')
  assert.equal(actual.length,edges.length,'E_RECEIPTS')
  assert(received.every(e=>e.pointerType===mode),'E_MODE')
  for(const [i,[type,target]] of edges.entries()){
    assert.equal(actual[i].type,type)
    if(target)assert.equal(actual[i].hitId,target)
  }
}

export function registrationRows({protocol,expected},scope){
  const rows=expected.filter(r=>r.scope===scope)
  assert(rows.length>0&&rows.length===protocol.counts[scope],'E_COUNT '+scope)
  return rows
}

export function identify(row,selection,mode,seed,trial,offset,viewport,group){
  eq([row.key,row.group,row.mode,row.seed,row.caseId,row.offset,row.expectedSettlements,row.viewport],
    [selection.id+'@'+selection.revision,group,mode,seed,trial.id,offset,trial.expected.settlements,viewport],'E_TRIAL')
}

function checkContent(root,sel,suite){
  const prefix='levels/'+sel.id+'/'+sel.revision+'/'
  const art=suite.level.scene.art?json('../production/'+prefix+'art.json'):undefined
  const seeded=suite.level.seed!==json('../production/'+prefix+'level.json').seed
  const required=new Set(Object.keys(suite.documents).map(n=>prefix+n+'.json'))
  if(art){
    required.add(prefix+'art.json')
    for(const asset of art.assets){
      assert.match(asset.sha256,/^[a-f0-9]{64}$/)
      required.add('models/'+asset.sha256+'.glb')
    }
  }
  for(const line of read(root+'/content-0.tsv').trimEnd().split(/\r?\n/)){
    const [digest,bytes,name,...extra]=line.split('\t')
    assert.equal(extra.length,0)
    assert(required.delete(name),'E_CONTENT '+name)
    const doc=name.startsWith(prefix)&&suite.documents[name.slice(prefix.length,-5)]
    const data=seeded&&doc?Buffer.from(JSON.stringify(doc,null,2)+'\n'):readFileSync('../production/'+name)
    assert.equal(bytes,String(data.length))
    assert.equal(digest,createHash('sha256').update(data).digest('hex'))
    assert.equal(digest,hash(root+'/'+name))
  }
  assert.equal(required.size,0)
}

function recheck(current,windowDir,pin,roster,registration){
  const {protocol}=registration
  assert.match(current,/^evidence\/suite-[a-zA-Z0-9-]+$/)
  assert.equal(pin,protocol.currentRTplans.current)
  assert.equal(hash(current+'/plan.json'),pin)
  const manifest=json(current+'/plan.json'),index=json(current+'/index.json')
  assert.equal(manifest.scope,'current')
  assert.equal(index.length,manifest.jobs.length)
  assert.equal(json(current+'/report.json').result,'通过')
  const independent=registrationRows(registration,'independent')
  const windowRows=registrationRows(registration,'window')
  const desk=makeStats(),touch=makeStats(),seen=new Set(),paths=new Set(),windows={}
  const used=new Set()
  let identity
  function audit(root,args,stats,group,rows){
    assert.match(root,/^evidence\/replay-[\w-]+$/)
    assert(!paths.has(root),'E_REUSED_PATH')
    paths.add(root)
    const summary=json(root+'/summary.json')
    const who=[summary.commit,summary.dirty,summary.buildHash]
    identity??=who
    eq(who,identity)
    eq(summary.command,args)
    eq(summary.errors,[])
    assert.equal(hash(root+'/build.tsv'),summary.buildHash)
    const o=options(args),[sel]=o.selections
    const key=sel.id+'@'+sel.revision
    assert(o.selections.length===1&&roster.suites.current.includes(key),'E_RANGE '+key)
    const base='../production/levels/'+sel.id+'/'+sel.revision+'/'
    const suite=plan(sel,o,json(base+'level.json'),o.kind==='author'?undefined:json(base+'solution.json'),
      o.kind==='solution'?undefined:json(base+'acceptance.json'))
    checkContent(root,sel,suite)
    const trials=o.modes.flatMap(mode=>suite.trials.map(trial=>({mode,trial})))
    assert.equal(summary.cases.length,trials.length)
    assert.equal(rows.length,trials.length)
    for(const [i,{mode,trial}] of trials.entries()){
      const wanted=rows[i],viewport=mode==='touch'?'390x844':o.viewport??'1280x720'
      identify(wanted,sel,mode,suite.level.seed,trial,o.offset,viewport,group)
      assert(!used.has(wanted),'E_REUSED_ROW')
      used.add(wanted)
      const row=summary.cases[i],stem=root+'/case-'+(i+1)
      eq([row.path,row.result,row.mode],[stem+'.json','通过',mode])
      const report=json(row.path),trace=json(stem+'.frames.json')
      const expected=[sel.id,Number(sel.revision),suite.level.seed,trial.id]
      eq([row.id,row.revision,row.seed,row.caseId],expected)
      eq([report.levelId,report.revision,report.seed,report.caseId],expected)
      assert.equal(report.actual.observedSeed,report.seed)
      assert.equal(report.commit,summary.commit)
      assert.equal(report.result,row.result)
      assert.equal(report.buildHash,summary.buildHash)
      assert.equal(report.actual.contentHash,hash(root+'/content-0.tsv'))
      eq(trace.pauses,[])
      eq(trace.input,report.actual.samples)
      actionOrder(trial.steps,report.input,trace.input,mode)
      checkObservation(trace,suite.level,mode,o.offset,trial.steps,readFileSync(stem+'.png'),true,
        {report,trial,viewport,seen})
      assert.equal(report.actual.settlements,wanted.expectedSettlements)
      stats.cases++
      stats.sent+=report.input.length
      stats.received+=trace.input.length
      stats.settlements+=report.actual.settlements
      if(o.offset)stats.offset++
      if(stats===touch){
        assert.equal(trace.presentation.history.at(-1).pageShown,true)
        const clicks=suite.level.objects.filter(o=>o.behaviors?.some(b=>b.type==='click'&&b.action==='eliminate'))
        const actions=trial.steps.filter(s=>s.type!=='wait')
        if(actions.length&&actions.every(s=>s.type==='click'&&clicks.some(o=>o.id===s.target))){
          const targets=[...new Set(actions.map(s=>s.target))]
          eq([...new Set(trace.draws.map(d=>d.eliminated))],Array.from({length:targets.length+1},(_,i)=>i))
        }
        if(o.offset){
          const intent=inputPlan(trial.steps,mode,o.offset)
          const first=intent.findIndex(s=>s.shift!==0)
          const t=trace.timing[0],hit=trace.input[0]
          eq(t.step,first,'E_WINDOW_STEP')
          checkWindowOffset(hit,t,trial.steps[first],intent[first].shift)
          const key=t.sample.reason+' / '+(hit.tick-t.sample.tick)
          windows[key]=(windows[key]??0)+1
        }
      }
    }
  }
  // Suite files are grouped by CLI job. The registration lists each mode
  // separately. Within a job the recorded mode and case order must be exact.
  for(const [i,g] of index.entries()){
    assert.equal(g.exit,0)
    eq(g.errors,[])
    eq(g.failed,[])
    const {id,rev,group,args}=manifest.jobs[i]
    audit(g.path,args,desk,group,independent.filter(r=>r.key===id+'@'+rev&&r.group===group))
  }
  const probe=json(join(windowDir,'preflight.json'))
  assert.equal(probe.pass,true)
  assert.equal(probe.rows.length,3)
  for(const r of probe.rows){
    assert(r.visibility==='visible'&&r.inputs===0&&r.lag<r.interval/3&&r.interval>14&&r.interval<19)
    assert.equal(r.renderer,probe.rows[0].renderer)
    assert.equal(r.browser,probe.rows[0].browser)
  }
  const runs=read(join(windowDir,'run-history.jsonl')).trim().split(/\r?\n/).map(s=>JSON.parse(s))
  const [id,rev]=protocol.focus.split('@')
  assert(roster.suites.current.includes(protocol.focus),'E_FOCUS')
  assert.equal(runs.length,new Set(windowRows.map(r=>r.group)).size)
  for(const [i,group] of runs.entries()){
    assert.equal(group.group,i+1)
    assert.equal(group.status,0)
    if(i)assert(Date.parse(group.start)-Date.parse(runs[i-1].finish)>=15000)
    const rows=windowRows.filter(r=>r.group===group.group)
    const [path,...lines]=read(join(windowDir,'reg-touch-'+group.group+'.log')).trimEnd().split(/\r?\n/)
    assert(rows.length>0&&lines.length===rows.length)
    let previous=Date.parse(group.start)
    assert.match(path,/^evidence\/m1-touch-[\w-]+$/)
    const data=json(path+'/index.json')
    assert.equal(data.results.length,rows.length)
    eq(data.identity,identity)
    for(const [j,record] of data.results.entries()){
      const row=rows[j],{round,seed,offset}=row
      assert.equal(row.key,protocol.focus)
      eq([record.round,record.seed,record.offset,record.exit,record.error],[round,seed,offset,0,undefined])
      assert.match(record.path,/^evidence\/replay-\d+-[\w-]+$/)
      const time=Number(record.path.split('-')[1])
      assert(time>previous&&time<Date.parse(group.finish))
      previous=time
      assert.equal(lines[j],[round,seed,offset,record.path,'OK'].join(' '))
      const log=read(path+'/'+(j+1)+'.log').trimEnd().split(/\r?\n/)
      eq(log,[record.path,[id,rev,seed,'touch','solution','solve','通过','',record.path+'/case-1.json'].join(' ')])
      eq(record.ticks,json(record.path+'/case-1.frames.json').input.map(e=>e.tick))
      audit(record.path,['--levels','../production/levels','--id',id,'--revision',rev,
        '--case','solution','--seed',String(seed),'--mode','touch',...(offset?['--offset-x',String(offset)]:[])],
        touch,group.group,[row])
    }
  }
  for(const [stats,rows] of [[desk,independent],[touch,windowRows]]){
    eq([stats.cases,stats.offset,stats.settlements],
      [rows.length,rows.filter(r=>r.offset).length,rows.reduce((sum,r)=>sum+r.expectedSettlements,0)])
  }
  assert.equal(used.size,independent.length+windowRows.length)
  assert.equal(seen.size,used.size)
  return {identity,plan:pin,current:desk,touch,windows,unique:seen.size}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const roster=requireProduction()
  const [current,windowDir,pin,...extra]=process.argv.slice(2)
  assert(current&&windowDir&&pin&&!extra.length,'check-x26.mjs <suite> <touch window> <plan SHA-256>')
  const {loadProtocol}=await import('../../qa/dual/rt-registration.mjs')
  console.log(JSON.stringify(recheck(current,windowDir,pin,roster,loadProtocol()),null,2))
}
