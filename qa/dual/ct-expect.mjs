// Independent CT job expansion. No scheduler, controlled player, or previous run is read.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'

export const sha=data=>createHash('sha256').update(data).digest('hex')
export const hash=data=>sha(JSON.stringify(data))
const eq=assert.deepStrictEqual
const variants=['A','B','C']
const modes=['mouse','touch']
const keyOf=row=>[row.key,row.group,row.mode,row.caseId].join('/')

export function expectedCT(reg,inputs){
  const current=reg.expected.filter(row=>row.scope==='current')
  assert(current.length>0,'E_CT_UNREGISTERED')
  eq(reg.protocol.CT,{rows:current.length,variants,total:current.length*variants.length},'E_CT_COUNTS')
  const keys=[...new Set(current.map(r=>r.key))]
  eq(Object.keys(inputs),keys,'E_CT_ROSTER')
  const lookup=new Map(current.map(r=>[keyOf(r),r]))
  eq(lookup.size,current.length,'E_CT_DUPLICATE')
  const jobs=[],entries=[]
  for(const key of keys){
    const {level,acceptance,solution}=inputs[key]
    const {id,revision,seed}=level
    eq(id+'@'+revision,key,'E_CT_REVISION')
    for(const doc of [solution,acceptance])
      eq([doc.levelId,doc.revision,doc.seed],[id,revision,seed],'E_CT_DOCUMENT')
    assert(Number.isSafeInteger(seed)&&Array.isArray(acceptance.cases)&&acceptance.cases.length,'E_CT_INPUT')
    const caseIds=acceptance.cases.map(c=>c.id)
    assert(!caseIds.includes('solve')&&new Set(caseIds).size===caseIds.length,'E_CT_CASE')
    entries.push({id,revision,label:level.scene.title||id+' · '+revision})
    const scripts=hash([solution,acceptance])
    const solve={kind:'solution',id:'solve',steps:solution.steps,observeMs:0,timeoutMs:solution.timeoutMs,
      expected:{raw:{},tolerance:0,settlements:1}}
    const tests=acceptance.cases.map(c=>{
      assert(c.source==='author'&&Number.isSafeInteger(c.observeMs)&&c.observeMs>=0&&c.expected.settlements===0,'E_CT_NEGATIVE')
      return {...c,kind:'author',timeoutMs:c.steps.reduce((n,s)=>n+s.timeoutMs,1000+c.observeMs)}
    })
    function add(mode,group,test,referenceSeed){
      const offset=group==='offset'?4:0,caseId=test.id
      const name=keyOf({key,group,mode,caseId}),r=lookup.get(name)
      assert(r,'E_CT_MISSING '+name)
      const viewport=mode==='mouse'?'1280x720':'390x844'
      eq([r.mode,r.group,r.caseId,r.offset,r.viewport,r.expectedSettlements],
        [mode,group,caseId,offset,viewport,test.expected.settlements],'E_CT_EXPECTATION '+name)
      assert(Number.isSafeInteger(r.seed)&&r.seed===referenceSeed,'E_CT_SEED '+name)
      lookup.delete(name)
      for(const variant of variants)jobs.push({key,group,mode,seed:r.seed,caseId,offset,scripts,viewport,test,variant})
    }
    for(const mode of modes)for(const test of tests)add(mode,'negative',test,seed)
    const groups=current.filter(r=>r.key===key&&r.mode==='mouse'&&/^normal-[1-9]\d*$/.test(r.group))
    assert(groups.length>0,'E_CT_SOLUTION '+key)
    for(const [i,r] of groups.entries()){
      eq(r.group,'normal-'+(i+1),'E_CT_ORDER')
      for(const mode of modes)add(mode,r.group,solve,r.seed)
    }
    add('touch','offset',solve,seed)
  }
  eq([lookup.size,jobs.length],[0,reg.protocol.CT.total],'E_CT_COVERAGE')
  return {nav:{schemaVersion:1,defaultKey:keys[0],entries},jobs}
}

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
export function checkJobs(reg,plan,inputs){
  const {nav,jobs}=expectedCT(reg,inputs)
  eq(plan.nav,nav,'E_CT_NAVIGATION')
  assert.match(plan.batch,uuid,'E_CT_BATCH')
  eq(plan.jobs.length,jobs.length,'E_CT_COVERAGE')
  const seen=new Set([plan.batch])
  for(const [i,{session,...job}] of plan.jobs.entries()){
    assert.match(session,uuid,'E_CT_SESSION')
    assert(!seen.has(session),'E_CT_DUPLICATE_SESSION')
    seen.add(session)
    eq(job,jobs[i],'E_CT_JOB '+(i+1))
  }
  return jobs.length
}
