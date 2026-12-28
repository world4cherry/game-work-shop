import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {checkJobs,expectedCT,hash} from './ct-expect.mjs'

// These orders are intentionally written separately. Raw RT rows are grouped
// by mode. The controlled runner alternates modes inside a group.
function example(count=2){
  const expected=[],jobs=[],inputs={},entries=[]
  const variants=['A','B','C']
  for(let n=1;n<=count;n++){
    const id='specimen-'+n,revision=n+1,key=id+'@'+revision,seed=199+n
    const ref={levelId:id,revision,seed}
    const level={id,revision,seed,scene:{title:'Probe '+n}}
    entries.push({id,revision,label:level.scene.title})
    const down={type:'down',target:'piece',durationMs:30,timeoutMs:503}
    const solve={...ref,steps:[{...down,type:'click'}],timeoutMs:1800}
    const c={id:'held',source:'author',observeMs:725,steps:[down],expected:{settlements:0,tolerance:0,raw:{}}}
    const acceptance={...ref,cases:[c]}
    inputs[key]={level,solution:solve,acceptance}
    const scripts=hash([solve,acceptance])
    const r=(mode,group,s=seed)=>({scope:'current',key,group,mode,seed:s,caseId:group==='negative'?'held':'solve',
      offset:group==='offset'?4:0,expectedSettlements:Number(group!=='negative'),viewport:mode==='touch'?'390x844':'1280x720'})
    const mouse=[r('mouse','negative'),r('mouse','normal-1',42),r('mouse','normal-2',43),r('mouse','normal-3',44)]
    const touch=[r('touch','negative'),r('touch','normal-1',42),r('touch','normal-2',43),r('touch','normal-3',44),r('touch','offset')]
    expected.push(...mouse,...touch)
    const negative={...c,kind:'author',timeoutMs:2228}
    const solution={kind:'solution',id:'solve',steps:solve.steps,timeoutMs:1800,observeMs:0,
      expected:{settlements:1,tolerance:0,raw:{}}}
    for(const {scope,expectedSettlements,...row} of [mouse[0],touch[0],mouse[1],touch[1],mouse[2],touch[2],mouse[3],touch[3],touch[4]]){
      for(const variant of variants)jobs.push({...row,test:structuredClone(expectedSettlements?solution:negative),
        variant,scripts,session:randomUUID()})
    }
  }
  const reg={expected,protocol:{CT:{rows:9*count,total:27*count,variants}}}
  const plan={batch:randomUUID(),nav:{schemaVersion:1,defaultKey:'specimen-1@2',entries},jobs}
  return {reg,plan,inputs}
}
test('CT expands each registered batch and does not count compatibility rows',()=>{
  for(const count of [1,2]){
    const {reg,plan,inputs}=example(count)
    reg.expected.push({...reg.expected[0],scope:'history'})
    assert.equal(checkJobs(reg,plan,inputs),count*27)
    assert.equal(expectedCT(reg,inputs).jobs.length,count*27)
  }
})

const errors=[
  ['empty registration',r=>r.reg.expected=[],/E_CT_UNREGISTERED/],
  ['unregistered key',r=>delete r.inputs['specimen-1@2'],/E_CT_ROSTER/],
  ['repeated registration',r=>r.reg.expected[1]=r.reg.expected[0],/E_CT_DUPLICATE/],
  ['replaced revision',r=>r.inputs['specimen-2@3'].level.revision++,/E_CT_REVISION/],
  ['wrong script owner',r=>r.inputs['specimen-1@2'].solution.levelId='other',/E_CT_DOCUMENT/],
  ['missing case',r=>r.plan.jobs.pop(),/E_CT_COVERAGE/],
  ['reordered variants',r=>r.plan.jobs.reverse(),/E_CT_JOB/],
  ['same session',r=>r.plan.jobs[1].session=r.plan.jobs[0].session,/E_CT_DUPLICATE_SESSION/],
  ['wrong viewport',r=>r.plan.jobs[0].viewport='100x100',/E_CT_JOB/],
  ['mismatched seeds',r=>r.reg.expected[6].seed=1234,/E_CT_SEED/],
  ['unexpected settlement',r=>r.reg.expected[0].expectedSettlements=1,/E_CT_EXPECTATION/],
  ['wrong target',r=>r.plan.jobs[0].test.steps[0].target='other',/E_CT_JOB/],
  ['shortened observation',r=>r.plan.jobs[0].test.observeMs--,/E_CT_JOB/],
  ['changed script bytes',r=>r.plan.jobs[0].scripts='b'.repeat(64),/E_CT_JOB/],
  ['wrong offset',r=>r.plan.jobs.at(-1).offset=0,/E_CT_JOB/],
  ['changed navigation',r=>r.plan.nav.defaultKey='specimen-2@3',/E_CT_NAVIGATION/]
]
for(const [name,mutate,reason] of errors)test('CT rejects '+name+' and accepts the original',()=>{
  const clean=example(),check=({reg,plan,inputs})=>checkJobs(reg,plan,inputs)
  const original=hash(clean)
  assert.equal(check(clean),54)
  const copy=structuredClone(clean)
  mutate(copy)
  assert.throws(()=>check(copy),reason)
  assert.equal(hash(clean),original)
  assert.equal(check(clean),54)
})
