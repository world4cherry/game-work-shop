// Local rehearsal on throwaway roots. Never modify inputs or the selected home.
import assert from 'node:assert/strict'
import {mkdtempSync,writeFileSync,mkdirSync} from 'node:fs'
import {resolve,dirname} from 'node:path'
import {approvalRoot,loadApproval,checkLive} from '../tools/approval.ts'
import {tree,manifest,sha,file} from '../workbench/catalog/manifest.ts'
import {startDesk} from '../workbench/server.ts'
import {shareHost} from '../workbench/share/host.ts'
import {prepareRange} from '../tools/release.ts'

import {pathToFileURL} from 'node:url'
import {requireProduction} from '../tools/project-paths.mjs'
import {loadProtocol} from '../../qa/dual/rt-registration.mjs'

const eq=assert.deepStrictEqual
export function registeredApproval(approval,roster){
  const {scope,policy}=roster
  assert(approval.members.length&&approval.members.some(m=>m.key===approval.defaultKey),'E_DEFAULT')
  eq([approval.dataRef,approval.defaultKey],[scope.dataRef,scope.defaultKey],'E_BINDING')
  eq(approval.members.map(({key,parent})=>({key,parent})),scope.entries,'E_MEMBERS')
  for(const m of approval.members){
    assert.equal(m.id+'@'+m.revision,m.key)
    eq([m.negative,m.random],[policy[m.key].negative,policy[m.key].random],'E_POLICY')
    eq(m.extra,[],'E_EXTRA_CASE')
  }
}

export function changedMembers(approval,prior){
  const changed=[]
  eq(approval.members.map(m=>m.id),prior.members.map(m=>m.id),'E_COMPARE_RANGE')
  for(const [i,member] of approval.members.entries()){
    const prev=prior.members[i]
    if(prev.key===member.key)eq(member,prev,'E_CHANGED_REVISION')
    else{
      assert(prev.key===member.parent&&prev.revision<member.revision,'E_PARENT')
      changed.push(member)
    }
  }
  assert(changed.length,'E_NO_COMPARE')
  return changed
}

export function verifyApproved(token,approval,roster){
  checkLive(approval)
  registeredApproval(approval,roster)
  const levels=resolve(approvalRoot(token),'production/levels')
  eq(prepareRange(roster.scope,roster.policy,levels).members,approval.members,'E_REGISTERED_BYTES')
}

export function deniedPaths(members){
  assert(members.length)
  const paths=['/api/state','/diagnose/','/approval.json','/ct-summary.json']
  for(const {id,revision,parent} of members){
    const prefix='/levels/'+id+'/'+revision+'/'
    for(const name of ['solution.json','acceptance.json','layout.json','resources.json','preview.webp'])
      paths.push(prefix+name)
    if(parent)paths.push('/levels/'+parent.replace('@','/')+'/level.json')
  }
  return paths
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const roster=requireProduction()
  const {planHash}=loadProtocol()
  const [id,old,lab,model,author,published,...extra]=process.argv.slice(2)
  assert(published&&!extra.length&&new Set([id,old,lab,model]).size===4,
    'r10-package.mjs <approval> <prior> <plain> <model> <author> <published>')
  const out=resolve(mkdtempSync('evidence/r10-package-'))
  console.log(out)
  const root=approvalRoot(id),a=loadApproval(id),previous=loadApproval(old)
  verifyApproved(id,a,roster)
  if(a.previous!==null)assert.equal(a.previous,old,'E_PREVIOUS')
  const changed=changedMembers(a,previous)
  const results={id,old,planHash,site:manifest(tree(published)).hash,controls:[],endpoints:[],samples:[]}
  assert.equal(results.site,manifest(tree(resolve(root,'site'))).hash)
  function save(){writeFileSync(resolve(out,'results.json'),JSON.stringify(results,null,2))}
  function clone(folder,map){
    for(const [name,b] of map){
      const p=resolve(folder,name)
      mkdirSync(dirname(p),{recursive:true})
      writeFileSync(p,b,{flag:'wx'})
    }
  }
  const cwd=process.cwd()
  for(const change of ['byte','missing','extra']){
    const records=tree(root),name='site/index.html'
    if(change==='byte')records.get(name)[0]^=1
    if(change==='missing')records.delete(name)
    if(change==='extra')records.set('site/extra.txt',Buffer.from('extra'))
    const tmp=resolve(out,change)
    clone(resolve(tmp,'evidence/approved',id),records)
    process.chdir(tmp)
    try{assert.throws(()=>loadApproval(id),/E_HASH/)}finally{process.chdir(cwd)}
    results.controls.push(change)
  }
  const {policy}=roster
  const proposal={...roster.scope,previous:id}
  const levels=resolve(root,'production/levels')
  prepareRange(proposal,policy,levels)
  // A different delivery with the same revision, even without local identity files.
  const altered=tree(resolve(root,'production'))
  const prefix='levels/'+a.defaultKey.replace('@','/')+'/'
  const solution=prefix+'solution.json'
  altered.set(solution,Buffer.concat([altered.get(solution),Buffer.from('\n')]))
  // Keep the altered delivery internally consistent. A stale file manifest
  // must not masquerade as a collision with a previously approved revision.
  const resources=JSON.parse(altered.get(prefix+'resources.json').toString('utf8').replace(/^\uFEFF/,''))
  const row=resources.files.find(r=>r.name==='solution.json')
  row.bytes=altered.get(solution).length
  row.sha256=sha(altered.get(solution))
  altered.set(prefix+'resources.json',Buffer.from(JSON.stringify(resources,null,2)+'\n'))
  clone(resolve(out,'changed'),altered)
  assert.throws(()=>prepareRange(proposal,policy,resolve(out,'changed/levels')),
    error=>error.message==='E_HASH 同修订交付冲突 '+a.defaultKey)
  results.controls.push('conflict')
  const withModel=loadApproval(model)
  const modelPolicy=Object.fromEntries(withModel.members.map(m=>[m.key,{random:m.random,negative:m.negative}]))
  const sampleProposal={schemaVersion:1,dataRef:withModel.dataRef,defaultKey:withModel.defaultKey,
    entries:withModel.members.map(({key,parent})=>({key,parent}))}
  const sampleRoot=resolve(approvalRoot(model),'production')
  prepareRange(sampleProposal,modelPolicy,resolve(sampleRoot,'levels'))
  const sample=tree(sampleRoot)
  const path=[...sample.keys()].find(s=>s.endsWith('.glb'))
  assert(path)
  sample.delete(path)
  clone(resolve(out,'broken-model'),sample)
  assert.throws(()=>prepareRange(sampleProposal,modelPolicy,resolve(out,'broken-model/levels')),
    error=>error.message.includes('E_MISSING')&&error.message.includes(path.split('/').at(-1)))
  results.controls.push('missing model')
  for(const key of [lab,model]){
    const approval=loadApproval(key)
    const sampleDesk=await startDesk({home:resolve(out,key),approved:key,author:resolve(author),port:0,mode:'演练',runs:[],qa:[]})
    try{
      const rows=(await sampleDesk.db.checkedState()).entries
      eq(rows.map(row=>row.key),approval.members.map(m=>m.key))
      for(const [i,row] of rows.entries()){
        const m=approval.members[i]
        const cases=[...m.negative,...m.extra,'solve']
        const n=cases.length*['mouse','touch'].length
        assert.equal(row.selfchecks[0].actual,n)
        assert.equal(row.selfchecks[0].result,'通过')
        assert.equal(row.status,'待验收')
        assert.ok(row.blockers.length&&row.independent.at(-1).result==='阻塞')
        results.samples.push([row.key,n,row.status,row.blockers])
      }
    }finally{sampleDesk.close()}
  }
  const desk=await startDesk({home:resolve(out,'home'),approved:id,compare:old,port:0,mode:'演练',runs:[],qa:[]})
  const share=await shareHost(desk.c,'127.0.0.1',0)
  try{
    const selected=a.members.find(m=>m.key===a.defaultKey)
    const query='?id='+selected.id+'&v='+selected.revision+'&nav=1'
    for(const member of changed){
      const key=encodeURIComponent(member.key)
      const compare=await fetch(desk.origin+'/api/compare?key='+key)
      assert.equal(compare.status,200)
      assert.equal(sha(Buffer.from(await compare.arrayBuffer())),sha(file(resolve(approvalRoot(old),'site/index.html'))))
      const diff=await fetch(desk.origin+'/api/diff?from='+encodeURIComponent(member.parent)+'&to='+key)
      assert.equal(diff.status,200)
    }
    for(const [type,origin,folder,home] of [
      ['share',share.origin,'site','/play/'+desk.c.siteHash+'/'+query],
      ['desk',desk.origin,'site','/'+query],
      ['diagnose',desk.origin,'observe','/diagnose/'+query]]){
      const files=tree(resolve(root,folder))
      for(const [name,data] of files){
        const resp=await fetch(origin+(name==='index.html'?home:'/'+name))
        assert.equal(resp.status,200,name)
        assert.equal(sha(Buffer.from(await resp.arrayBuffer())),sha(data),name)
      }
      results.endpoints.push([type,files.size,manifest(files).hash])
    }
    for(const name of ['/desk/',...deniedPaths(a.members)])
      assert.equal((await fetch(share.origin+name,{redirect:'manual'})).status,404,name)
    assert.equal(manifest(tree(published)).hash,results.site)
    eq(loadApproval(id),a)
    eq(loadApproval(old),previous)
    assert.equal(loadProtocol().planHash,planHash)
    console.log(results)
  }finally{desk.close();share.server.close();save()}
}
