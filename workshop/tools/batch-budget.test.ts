import {combinedLevels} from './project-paths.mjs'
const regressionLevels=combinedLevels()
import {it,expect,vi,beforeEach,afterEach} from 'vitest'
import {mkdirSync,mkdtempDisposableSync,writeFileSync,cpSync,readFileSync,existsSync} from 'node:fs'
import {resolve} from 'node:path'
import * as approval from './approval'
import {type BudgetPolicy,measureApproved,measureInstallation} from './batch-budget'
import {manifest,tree} from '../workbench/catalog/manifest'
import {verifyDelivery,deliveryUsage} from './production'

let kit:ReturnType<typeof mkdtempDisposableSync>, archive:ReturnType<typeof mkdtempDisposableSync>, kitHash:string
const id='a'.repeat(64),old='b'.repeat(64)
const origin={commit:'c'.repeat(40),dirty:true}
const players={release:'d'.repeat(64),observe:'e'.repeat(64)}
function pack(budget={}){
  const meta=Buffer.from(JSON.stringify({schemaVersion:1,scope:'E03',budget,origin,players}))
  writeFileSync(resolve(kit.path,'kit.json'),meta)
  const list=manifest(new Map([['kit.json',meta]]))
  kitHash=list.hash
  writeFileSync(resolve(kit.path,'public.tsv'),list.tsv)
}
beforeEach(()=>{
  mkdirSync('.cache',{recursive:true})
  kit=mkdtempDisposableSync(resolve('.cache','budget-'))
  archive=mkdtempDisposableSync(resolve('.cache','budget-fixtures-'))
  pack()
  // Synthetic approvals use isolated, fully validated copies of art fixtures.
  vi.spyOn(approval,'approvalRoot').mockReturnValue(archive.path)
})
afterEach(()=>{vi.restoreAllMocks();kit.remove();archive.remove()})

function fixture(key:string){
  const [id,v]=key.split('@')
  const dir=resolve(archive.path,'production/levels',id,v)
  if(!existsSync(dir)){
    const source=resolve(regressionLevels,'gallery',id==='meter-a'?'1':'2')
    cpSync(source,dir,{recursive:true})
    for(const file of ['level','solution','acceptance']){
      const path=resolve(dir,file+'.json'),data=JSON.parse(readFileSync(path,'utf8'))
      data[file==='level'?'id':'levelId']=id
      data.revision=Number(v)
      writeFileSync(path,JSON.stringify(data))
    }
    const catalog=resolve(archive.path,'art-review/catalog')
    for(const file of ['assets.json','grab3d.json','approved.json'])
      if(!existsSync(resolve(catalog,file)))cpSync(resolve('../art-review/catalog',file),resolve(catalog,file))
    for(const name of verifyDelivery(source,{draft:true}).models.keys()){
      const src=resolve('../art-review/catalog/objects',name)
      cpSync(src,resolve(archive.path,'production/models',name))
      cpSync(src,resolve(catalog,'objects',name))
    }
    writeFileSync(resolve(dir,'resources.json'),JSON.stringify(verifyDelivery(dir,{draft:true,catalog}).resources))
  }
  return verifyDelivery(dir,{catalog:resolve(archive.path,'art-review/catalog')})
}

function approvalOf(keys:string[],previous:string|null=null){
  const members=keys.map(key=>{
    const {info}=fixture(key)
    return {id:info.id,key,revision:info.revision,delivery:info.hash,seed:info.seed,
      parent:key==='meter-a@2'?'meter-a@1':null}
  })
  return {members,previous,defaultKey:keys[0],source:origin,playerHash:players.release,
    observeHash:players.observe} as approval.Approval
}
function setup(keys=['meter-a@2'],previous?:approval.Approval){
  const snapshot=approvalOf(keys,previous?old:null)
  vi.spyOn(approval,'loadApproval').mockImplementation(hash=>hash===old?previous!:snapshot)
  const policy:BudgetPolicy={approval:id,source:'模拟授权',defaultKey:keys[0],
    members:keys.map(key=>({key,kit:kit.path,kitHash,budget:{}}))}
  return {policy,snapshot}
}
it('meters the manifest itself and rejects changed, missing or unbound installations',()=>{
  const measured=measureInstallation(kit.path,kitHash)
  const bytes=[...tree(kit.path).values()].reduce((sum,b)=>sum+b.length,0)
  expect(measured.bytes).toBe(bytes)
  expect(()=>measureInstallation(kit.path,old)).toThrow('E_BUDGET')
  writeFileSync(resolve(kit.path,'extra'),Buffer.of(1))
  expect(()=>measureInstallation(kit.path,kitHash)).toThrow('E_BUDGET')
  expect(()=>measureInstallation('',kitHash)).toThrow('E_BUDGET')
})
it('checks no cap, equality, one byte over, zero, unknown keys and invalid limits',()=>{
  const {policy}=setup()
  const result=measureApproved(id,policy)
  expect(result.status).toContain('未设上限')
  const installation=result.levels[0].installation.bytes
  const {collection}=result.usage
  const level=result.usage.levels[0].bytes
  expect(collection).toBe(level)
  policy.collection=collection
  policy.members[0].budget={installation,level}
  expect(measureApproved(id,policy).status).toContain('均满足')
  for(const field of ['collection','installation','level'] as const){
    const cap={collection,installation,level}[field]
    for(const value of [cap-1,0,-1,1.5,Number.MAX_SAFE_INTEGER+1]){
      const bad=structuredClone(policy)
      if(field==='collection')bad.collection=value
      else bad.members[0].budget[field]=value
      expect(()=>measureApproved(id,bad)).toThrow('E_BUDGET')
    }
  }
  expect(()=>measureApproved(id,{...policy,bytes:1} as BudgetPolicy)).toThrow('E_BUDGET')
})
it('rejects contradictions with the issued budget rather than silently taking a larger cap',()=>{
  const limit=deliveryUsage([fixture('meter-a@2')]).collection
  pack({installation:1e6,level:limit,collection:limit})
  const {policy}=setup()
  policy.members[0].budget={installation:1e6,level:limit}
  policy.collection=limit+1
  expect(()=>measureApproved(id,policy)).toThrow('limits/collection')
  policy.collection=limit
  expect(measureApproved(id,policy).usage.collection).toBeGreaterThan(0)
})
it('recalculates only the approved versions, retaining the complete ordered previous set',()=>{
  const previous=approvalOf(['meter-a@1','meter-b@1'])
  const {policy,snapshot}=setup(['meter-a@2','meter-b@1'],previous)
  const original=structuredClone(previous)
  const {usage,levels}=measureApproved(id,policy)
  expect(levels[0].previous).toBe('meter-a@1')
  expect(usage.levels.map(v=>v.key)).toEqual(['meter-a@2','meter-b@1'])
  const [first,second]=['meter-a@2','meter-b@1'].map(fixture)
  const shared=[...first.models].reduce((n,[k,b])=>n+(second.models.has(k)?b.length:0),0)
  expect(shared).toBeGreaterThan(0)
  expect(usage.collection).toBe(usage.levels[0].bytes+usage.levels[1].bytes-shared)
  expect(()=>measureApproved(id,{...policy,defaultKey:'meter-b@1'})).toThrow('E_BUDGET')
  expect(()=>measureApproved(id,{...policy,members:policy.members.slice(1)})).toThrow('E_BUDGET')
  snapshot.members.pop()
  policy.members.pop()
  expect(()=>measureApproved(id,policy)).toThrow('removed')
  expect(previous).toEqual(original)
})
it('rejects duplicate IDs across revisions, and stale same-key content',()=>{
  const dup=setup(['meter-a@1','meter-a@2'])
  expect(()=>measureApproved(id,dup.policy)).toThrow('duplicate')
  const same=setup(['meter-b@1'],approvalOf(['meter-b@1']))
  same.snapshot.members[0].delivery=old
  expect(()=>measureApproved(id,same.policy)).toThrow('previous')
})
it('shares model bytes across members only once',()=>{
  const docs=[1,2].map(rev=>verifyDelivery(regressionLevels+'/gallery/'+rev,{draft:true}))
  const [name,model]=[...docs[0].models][0]
  // Memory-only metering fixture. No delivery is created for this combination.
  docs[1].models.set(name,model)
  const measured=deliveryUsage(docs)
  const shared=[...docs[0].models].reduce((n,[k,v])=>n+(docs[1].models.has(k)?v.length:0),0)
  expect(shared).toBeGreaterThan(0)
  expect(measured.collection).toBe(measured.levels.reduce((n,i)=>n+i.bytes,0)-shared)
})
