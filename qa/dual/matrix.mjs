// Compile independent, pre-measurement inputs. No product scheduler, trace
// or release result is an input to this module.
import assert from 'node:assert/strict'
import {sha} from './digest.mjs'
import {inputPlan} from './input-contract.mjs'
export {project,sha} from './digest.mjs'

const eq=assert.deepStrictEqual
export const scopes=['current','history','lab','gallery']
export const levelsFor=content=>'../.cache/content-'+content.slice(0,24)+'/levels'
export const parameters=(scope,content)=>['test','--all','--scope',scope,'--levels',levelsFor(content)]
const modes=['mouse','touch']
const seeds=[42,43,44]
const shape=(d,keys)=>eq(Object.keys(d).sort(),keys.toSorted(),'E_BATCH_FIELDS')
const named=key=>typeof key==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}@[1-9]\d*$/.test(key)

// The player schedules one group at a time, and both modes within each group.
// RT checks a mode-oriented inventory against the actual job order separately.
export function controlledOrder(rows){
  const groups=new Map()
  for(const row of rows)if(row.scope==='current'){
    const id=row.key+'/'+row.group
    if(!groups.has(id))groups.set(id,[])
    groups.get(id).push(row)
  }
  return [...groups.values()].flat()
}
export function windowArgs(key,seed,offset){
  assert(named(key)&&seeds.includes(seed)&&[0,4].includes(offset),'E_TOUCH_INPUT')
  const [id,rev]=key.split('@')
  return ['--levels','../production/levels','--id',id,'--revision',rev,'--case','solution',
    '--seed',String(seed),'--mode','touch',...(offset?['--offset-x','4']:[])]
}
export function touchRows(scope,key){
  assert(named(key)&&['pressure','window'].includes(scope),'E_TOUCH_INPUT')
  const rows=[]
  for(let group=1;group<=(scope==='window'?5:1);group++)for(let round=1;round<=3;round++)
    for(const seed of seeds)for(const offset of [0,4])rows.push({
      scope,key,group,round,mode:'touch',seed,offset,caseId:'solve',expectedSettlements:1,viewport:'390x844'})
  return rows
}

function entry(scope,key,spec,record,docs,content){
  assert(named(key)&&record?.key===key,'E_KEY '+key)
  const current=scope==='current'
  eq(record.location,current?'production':'fixture','E_CATEGORY '+key)
  const [id,rev]=key.split('@'),revision=Number(rev)
  const {level,acceptance,solution}=docs
  const seed=level.seed
  assert(Number.isSafeInteger(seed))
  eq([level.id,level.revision],[id,revision],'E_LEVEL '+key)
  for(const doc of [acceptance,solution])
    eq([doc.levelId,doc.revision,doc.seed],[id,revision,seed],'E_REF '+key)
  assert(!!docs.art===!!record.art&&!!level.scene.art===!!record.art,'E_ART '+key)
  assert.match(record.digest,/^[a-f0-9]{64}$/,'E_DIGEST '+key)
  const cases=acceptance.cases.map(c=>c.id)
  assert(new Set(cases).size===cases.length&&!cases.includes('solve'),'E_DUPLICATE_CASE')
  assert(acceptance.cases.every(c=>c.expected.settlements===0),'E_NEGATIVE '+key)
  if(current){
    shape(spec,['key','seed','random','negative','condition'])
    eq(spec.key,key)
    eq(spec.seed,seed,'E_SEED '+key)
    eq(spec.negative,cases,'E_CASES '+key)
    eq(spec.condition,level.winCondition,'E_CONDITION '+key)
    assert(spec.random||!level.objects.some(s=>s.behaviors?.some(b=>b.type==='wander')),'E_RANDOM '+key)
    assert(cases.length&&typeof spec.random==='boolean','E_CASES '+key)
  }
  const files=['level','solution','acceptance',...(record.art?['art']:[])]
  const input={id,revision,seed,hash:record.digest,docs:Object.fromEntries(files.map(k=>[k,sha(JSON.stringify(docs[k]))]))}
  const rows=[],jobs=[]
  const add=(group,...args)=>jobs.push({id,rev,group,args:['--levels',levelsFor(content),'--id',id,'--revision',rev,...args]})
  const small=['lab','gallery'].includes(scope)
  for(const mode of modes){
    const viewport=small||mode==='touch'?'390x844':'1280x720'
    const push=(group,caseId='solve',s=seed,offset=0)=>rows.push({
      scope,key,group,mode,seed:s,caseId,offset,expectedSettlements:Number(caseId==='solve'),viewport})
    for(const name of cases)push(current?'negative':'all',name)
    if(current){
      seeds.forEach((s,i)=>push('normal-'+(i+1),'solve',spec.random?s:seed))
      if(mode==='touch')push('offset','solve',seed,4)
    }else push('all')
  }
  if(current){
    add('negative','--case','author','--mode','both')
    seeds.forEach((s,i)=>add('normal-'+(i+1),'--case','solution','--mode','both',...(spec.random?['--seed',String(s)]:[])))
    add('offset','--case','solution','--mode','touch','--offset-x','4')
  }else add('all','--mode','both',...(small?['--viewport','390x844']:[]))
  return {rows,jobs,input}
}

export function compileBatch(batch,{roster,index,content,readDocs}){
  shape(batch,['schema','dataRef','focus',...scopes])
  eq(batch.schema,'workshop-batch/2','E_REGISTRATION')
  assert.match(content,/^[a-f0-9]{64}$/)
  eq(batch.dataRef,'content-v1-'+content,'E_REGISTERED_CONTENT')
  eq(roster.scope.dataRef,batch.dataRef,'E_REGISTERED_CONTENT')
  const active=batch.current.map(x=>x.key)
  assert(new Set(active.map(key=>key.split('@')[0])).size===active.length,'E_CURRENT_DUPLICATE')
  assert(active.length&&roster.mode==='production','E_NO_PRODUCTION')
  eq(active,roster.suites.current,'E_REGISTERED_ORDER')
  eq(active,roster.scope.entries.map(e=>e.key),'E_REGISTERED_ORDER')
  assert(active.includes(batch.focus),'E_NO_TOUCH_TARGET')
  eq(index.revisions.filter(x=>x.location==='production').map(x=>x.key).sort(),active.toSorted(),'E_MEMBERSHIP')
  const seen=new Set(),expected=[],plans={},assigned=new Map(batch.current.map(x=>[x.key,x]))
  const levels=new Map(index.revisions.map(x=>[x.key,x]))
  eq(levels.size,index.revisions.length,'E_DUPLICATE')
  for(const scope of scopes){
    const ordered=scope==='current'?active:batch[scope]
    eq(ordered,roster.suites[scope],'E_REGISTERED_ORDER '+scope)
    if(!ordered.length){
      assert(scope==='history','E_EMPTY '+scope)
      continue
    }
    const plan={scope,jobs:[],inputs:[],command:parameters(scope,content)}
    for(const key of ordered){
      assert(named(key)&&!seen.has(key)&&levels.has(key),'E_DUPLICATE_OR_MISSING '+key)
      seen.add(key)
      const spec=assigned.get(key),record=levels.get(key)
      if(scope==='current'){
        eq(spec.random,roster.policy[key].random,'E_RANDOM')
        eq(spec.negative,roster.policy[key].negative,'E_NEGATIVE')
        eq(spec.negative,roster.cases[key],'E_CASES')
      }
      const inputs=readDocs(record)
      // Each current solution has its own offset row. Focus only determines
      // which one gets the additional pressure and window runs.
      if(scope==='current')inputPlan(inputs.solution.steps,'touch',4)
      const {rows,jobs,input}=entry(scope,key,spec,record,inputs,content)
      expected.push(...rows)
      plan.jobs.push(...jobs)
      plan.inputs.push(input)
    }
    plans[scope]=plan
  }
  const current=expected.filter(r=>r.scope==='current')
  expected.push(...touchRows('pressure',batch.focus),...current.map(r=>({...r,scope:'independent'})),...touchRows('window',batch.focus))
  const counts=Object.fromEntries([...scopes,'pressure','independent','window'].map(k=>[k,expected.filter(r=>r.scope===k).length]))
  const currentRTplans=Object.fromEntries(Object.entries(plans).map(([k,v])=>[k,sha(JSON.stringify(v,null,2)+'\n')]))
  return {expected,counts,currentRTplans,plans}
}
