// Derive the four suite plans independently, without loading the product scheduler
// or a result from a prior run. The matrix is grouped by input mode, while the
// runner dispatches each job in both modes before moving on to the next job.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

export const project=fileURLToPath(new URL('../../',import.meta.url))
export const sha=b=>createHash('sha256').update(b).digest('hex')
export const counts={current:41,history:104,lab:18,gallery:24,pressure:18,independent41:41,window:90}
const content=readFileSync(join(project,'qa/fixtures/manifest.json'))
export const contentHash=sha(content)
export const levelRoot='../.cache/content-'+contentHash.slice(0,24)+'/levels'
export const parameters=scope=>['test','--all','--scope',scope,'--levels',levelRoot]
const eq=assert.deepStrictEqual

export function validateMatrix(rows) {
  eq(rows.length,336)
  for(const [k,n] of Object.entries(counts))eq(rows.filter(r=>r.scope===k).length,n,k)
  const trial=r=>[r.key,r.group,r.mode,r.seed,r.caseId,r.offset,r.expectedSettlements,r.viewport]
  const base=rows.filter(r=>r.scope==='current')
  eq(base.map(trial),rows.filter(r=>r.scope==='independent41').map(trial))
  eq(new Set(base.map(r=>JSON.stringify(trial(r)))).size,41)
  for(const scope of ['pressure','window']){
    const expected=[]
    for(let group=1;group<=(scope==='window'?5:1);group++)
      for(let round=1;round<=3;round++)
        for(const seed of [42,43,44])for(const offset of [0,4])
          expected.push({scope,key:'L03@6',group,round,mode:'touch',seed,offset,caseId:'solve',expectedSettlements:1,viewport:'390x844'})
    eq(rows.filter(r=>r.scope===scope),expected,scope)
  }
  for(const row of rows){
    assert(['mouse','touch'].includes(row.mode))
    eq(row.viewport,row.mode==='mouse'&&!['lab','gallery'].includes(row.scope)?'1280x720':'390x844')
    eq(row.expectedSettlements,Number(row.caseId==='solve'))
    assert(Number.isInteger(row.seed)&&[0,4].includes(row.offset))
  }
}

export function derive(scope,rows){
  const reference=rows.filter(r=>r.scope===scope)
  assert(['current','history','lab','gallery'].includes(scope))
  const inputs=[],jobs=[]
  const index=JSON.parse(content)
  for(const key of new Set(reference.map(r=>r.key))){
    const [id,rev]=key.split('@')
    const record=index.revisions.find(r=>r.key===key)
    const folder=join(project,record.location==='production'?'production':'qa/fixtures','levels',id,rev)
    const data={},docs={}
    for(const name of ['level','solution','acceptance',...(record.art?['art']:[])]){
      data[name]=JSON.parse(readFileSync(join(folder,name+'.json')))
      docs[name]=sha(JSON.stringify(data[name]))
    }
    const {seed,revision}=data.level
    eq([data.level.id,String(revision)],[id,rev])
    inputs.push({id,revision,seed,hash:record.digest,docs})
    const add=(group,...opts)=>jobs.push({id,rev,group,args:['--levels',levelRoot,'--id',id,'--revision',rev,...opts]})
    const cases=data.acceptance.cases.map(c=>c.id)
    const expected=[]
    for(const mode of ['mouse','touch']){
      for(const name of cases)expected.push([scope==='current'?'negative':'all',mode,name,seed,0])
      if(scope==='current'){
        for(let i=0;i<3;i++)expected.push(['normal-'+(i+1),mode,'solve',seed+(id==='L03'?i:0),0])
        if(mode==='touch')expected.push(['offset',mode,'solve',seed,4])
      }else expected.push(['all',mode,'solve',seed,0])
    }
    const actual=reference.filter(r=>r.key===key).map(r=>[r.group,r.mode,r.caseId,r.seed,r.offset])
    eq(actual,expected,'E_MATRIX '+key)
    if(scope==='current'){
      add('negative','--case','author','--mode','both')
      for(let i=0;i<3;i++)add('normal-'+(i+1),'--case','solution','--mode','both',...(id==='L03'?['--seed',String(seed+i)]:[]))
      add('offset','--case','solution','--mode','touch','--offset-x','4')
    }else add('all','--mode','both',...(scope==='history'?[]:['--viewport','390x844']))
  }
  return {scope,jobs,inputs,command:parameters(scope)}
}
export function plans(rows){
  validateMatrix(rows)
  return Object.fromEntries(['current','history','lab','gallery'].map(scope=>[
    scope,sha(JSON.stringify(derive(scope,rows),null,2)+'\n')
  ]))
}
