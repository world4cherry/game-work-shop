// Re-open Q03 results independently of the test drivers, player and runtime registry.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {join} from 'node:path'
const [browser,replay,author]=process.argv.slice(2)
const json=(base,file)=>JSON.parse(readFileSync(join(base,file),'utf8'))
const digest=(base,file)=>createHash('sha256').update(readFileSync(join(base,file))).digest('hex')
const exact=(actual,required)=>assert.deepEqual([...actual].sort(),[...required].sort())
const b=json(browser,'result.json'),r=json(replay,'summary.json'),a=json(author,'summary.json')
assert(b.status==='passed'&&b.sourceStable&&b.errors.length===0&&r.ok&&a.ok)
assert.equal(b.terminations,68)
assert.equal(b.images.length,88)
assert.equal(new Set(b.images.map(p=>p.name)).size,88)
for(const p of b.images)assert.equal(digest(browser,p.name),p.sha256)
const modes=['mouse','touch'],views=['360x800','390x844','430x932','1280x720']
exact(b.completed.map(c=>c.id),modes.flatMap(m=>views.map(v=>m+'-'+v)))
let steps=0,points=0,recoveries=0
for(const {id} of b.completed){
  const run=json(browser,id+'.json')
  const stops=['outside','pointercancel','lostpointercapture','blur','hidden','resize','stale','abort']
  if(id.startsWith('touch-'))stops.push('secondary')
  exact(run.stops.map(s=>s.reason),stops)
  for(const s of run.stops){
    assert(s.nextTap&&s.previous!==s.next,id+' '+s.reason)
    recoveries++
  }
  steps+=run.steps.length
  for(const device of ['left','right'])for(const [role,key] of [['top','upper'],['bottom','lower']]){
    const ref=device+'/'+role
    for(const point of ['center-'+ref,...['2,0','-2,0','0,2','0,-2'].map(s=>'offset-'+ref+'-'+s)]){
      const group=run.steps.find(step=>step.id===point)
      assert(group,id+' '+point)
      assert.equal(group.inputs.length,group.applied.length)
      const start=group.inputs[0],end=group.inputs.at(-1)
      assert.equal(start.type,'pointerdown')
      assert.equal(end.type,'pointerup')
      assert.deepEqual([start.hitId,start.hitPart,start.hitPartId],[device,role,key])
      for(const [i,e] of group.inputs.entries()){
        const p=group.applied[i]
        assert.deepEqual([p.seq,p.tick,p.id,p.part,p.partId,p.pointerId,p.gestureId],
          [e.seq,e.tick+1,device,role,key,start.pointerId,start.gestureId])
      }
      points++
    }
  }
  const crossing=run.steps.find(s=>s.id==='cross-buttons')
  assert(crossing.inputs.some(e=>e.hitPart&&e.hitPart!==crossing.inputs[0].hitPart))
  assert(crossing.applied.every(p=>p.gestureId===crossing.inputs[0].gestureId&&p.part===crossing.inputs[0].hitPart))
}
const normal=['RT','A','B','C'].flatMap(m=>[m+'-repeat',m+'-solve'])
const faults=['RT','A'].flatMap(m=>['wrong-role','offset-role','blocked','wrong-capture'].map(f=>m+'-'+f))
exact(r.attempts.map(t=>t.label),modes.flatMap(mode=>[...normal,...faults,'RT-expired'].map(s=>mode+'-'+s)))
for(const trial of r.attempts){
  assert(trial.ok)
  assert.equal(digest(replay,trial.label+'.json.gz'),trial.sha256)
  if(trial.label.endsWith('-blocked')){
    assert.match(trial.rejected,/E_INPUT/)
    assert.equal(trial.dispatched,0)
  }else if(trial.label.endsWith('-role'))assert.match(trial.rejected,/E_HIT/)
  else if(trial.label.endsWith('-capture'))assert.match(trial.rejected,/E_CAPTURE/)
  else if(!trial.label.endsWith('expired'))assert.equal(trial.actual.settlements,Number(trial.label.endsWith('-solve')))
}
exact(a.runs.map(t=>t.id),modes.flatMap(m=>[m+'/author/only-button',m+'/solution/solve']))
for(const trial of a.runs){
  assert.equal(trial.settlements,Number(trial.id.endsWith('/solve')))
  assert(trial.parts.length>=2)
}
console.log(JSON.stringify({screens:b.completed.length,steps,points,recoveries,images:b.images.length,
  replays:r.attempts.length,author:a.runs.length,verified:true}))
