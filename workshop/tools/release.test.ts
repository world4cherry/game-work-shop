import {it,expect,beforeEach,afterEach} from 'vitest'
import {mkdirSync,mkdtempDisposableSync} from 'node:fs'
import {join} from 'node:path'
import {makeProbe} from './testing/roster'
import {readRoster} from './project-paths.mjs'
import {prepareRange,restore} from './release'
import {checkSets,digest,makeMatrix,requiredMatrix,checkReceipt,receiptKeys,type Approval} from './approval'
let tmp:ReturnType<typeof mkdtempDisposableSync>,levels:string
beforeEach(()=>{
  mkdirSync('.cache',{recursive:true})
  tmp=mkdtempDisposableSync('.cache/range-')
  levels=join(tmp.path,'levels')
  for(const revision of [1,3])makeProbe(levels,'first',revision)
  makeProbe(levels,'second',1)
})
afterEach(()=>tmp.remove())
const scope={schemaVersion:1 as const,dataRef:'synthetic-range',defaultKey:'second@1',
  entries:[{key:'first@3',parent:'first@1'},{key:'second@1',parent:null}]}
const first={negative:['idle','edge','held'],random:false}
const policy={'first@3':first,'second@1':{...first,random:true}}
it('rejects unrelated registries and invalid approval IDs before site publication',()=>{
  expect(()=>prepareRange({...scope,dataRef:'content-v1-'+'0'.repeat(64)},policy,levels)).toThrow('E_BINDING /dataRef')
  const expected=readRoster().mode==='foundation'?'E_NO_PRODUCTION':'E_APPROVAL /id'
  expect(()=>restore('invalid',join(tmp.path,'unused'),true)).toThrow(expected)
})
it('E04 swaps one exact revision without revising siblings or imposing uniform revisions',()=>{
  const current=prepareRange(scope,policy,levels)
  const only=prepareRange({...scope,defaultKey:'first@3',entries:scope.entries.slice(0,1)},{'first@3':first},levels)
  expect(only.nav.entries.map(e=>e.id)).toEqual(['first'])
  expect(only.members[0]).toEqual(current.members[0])
  const old=prepareRange({...scope,entries:[{key:'first@1',parent:null},scope.entries[1]]},
    {'first@1':first,'second@1':policy['second@1']},levels)
  expect(old.members.slice(1)).toEqual(current.members.slice(1))
  expect(old.nav.entries.map(e=>e.revision)).toEqual([1,1])
  expect(current.nav.defaultKey).toBe('second@1')
  expect(current.nav.entries.map(e=>e.revision)).toEqual([3,1])
  for(const parent of ['first@4','other@1','first@3'])
    expect(()=>prepareRange({...scope,entries:[{key:'first@3',parent},scope.entries[1]]},policy,levels)).toThrow('E_SCOPE')
  expect(()=>prepareRange({...scope,entries:[]},{},levels)).toThrow('E_SCOPE')
  expect(()=>prepareRange({...scope,defaultKey:'first@2'},policy,levels)).toThrow('E_SCOPE')
  expect(()=>prepareRange({...scope,entries:[scope.entries[1],scope.entries[1]]},policy,levels)).toThrow('E_SCOPE')
  expect(()=>prepareRange(scope,{...policy,'first@3':{...first,negative:['unknown']}},levels)).toThrow('E_MATRIX')
})
it('E06 detects substitutions even when cardinality is unchanged',()=>{
  const {members}=prepareRange(scope,policy,levels)
  const matrix=makeMatrix(members)
  expect(matrix).toHaveLength(26)
  const wanted=matrix.map(digest)
  for(const change of [{seed:9},{mode:'pen'},{offset:5},{repeat:4},{viewport:'other'},{caseId:'other'}]){
    const actual=[digest({...matrix[0],...change}),...wanted.slice(1)]
    expect(()=>checkSets(wanted,actual)).toThrow('E_COVERAGE')
  }
  for(const actual of [[],wanted.slice(0,-1),[wanted[1],...wanted.slice(1)]]){
    expect(()=>checkSets(wanted,actual)).toThrow('E_COVERAGE')
  }
  expect(()=>checkSets([],[])).toThrow()
  const a={members,matrix,matrixHash:digest(matrix),rangeHash:digest(members)} as Approval
  expect(requiredMatrix(a)).toHaveLength(26)
  const run='suite-1797741720228-test',indexHash=digest(run),approval=digest(a),planHash=digest('plan')
  const seal={approval,privateKeys:[digest('private')],created:'2026-01-01T00:00:00Z',planHash}
  const pass=(token:string)=>({token,result:'通过'})
  const r={qaRun:'session',run,indexHash,approval,planHash,checks:receiptKeys(a).map(pass),extra:seal.privateKeys.map(pass)}
  checkReceipt(approval,a,seal,r,run,indexHash)
  for(const fail of [{run:'old'},{qaRun:run},{indexHash:planHash},{extra:[]},{checks:r.checks.slice(1)}])
    expect(()=>checkReceipt(approval,a,seal,{...r,...fail},run,indexHash)).toThrow()
  expect(()=>checkReceipt(approval,a,{...seal,created:'2099-01-01T00:00:00Z'},r,run,indexHash)).toThrow()
})
