import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdirSync,mkdtempSync,existsSync,writeFileSync,readFileSync } from 'node:fs'
import { join } from 'node:path'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { startDesk,readGates } from '../../workshop/workbench/server.ts'
import { startBatchDesk } from '../../workshop/workbench/batch/server.ts'
import { startArtDesk } from '../../workshop/workbench/art/server.ts'
import { deskHome } from '../../workshop/workbench/local.ts'
import { root } from '../../scripts/paths.mjs'

const base=join(root,'.cache','desk-tests')
mkdirSync(base,{recursive:true})
const run=mkdtempSync(join(base,'case-'))
console.log('Test library',run)
const rehearsal={mode:'演练',port:0,managedHome:true,runs:[],qa:[]}
const candidate=(state,key)=>state.entries.find(row=>row.key===key)
const decision=(row,action='签收')=>({
  key:row.key,batch:row.batch,proof:row.proof,expectedSeq:0,requestId:randomUUID(),action,
  operator:'自动化演练',viewport:'390x844',comment:'仅用于测试工作台的复验与导出',
  ...(action==='签收'?{confirmed:true}:{
    steps:'在父修订打开关卡',expected:'复验候选修订',actual:'模拟退回，等待复验',evidence:'本次演练记录',
    owner:'测试作者',retest:'切换至本轮候选，重新核对说明与证据'
  })
})
async function api(desk,path,body,status=200){
  const response=await fetch(desk.origin+'/api/'+path,body===undefined?{}:{
    method:'POST',headers:{origin:desk.origin,'x-workbench':'1','content-type':'application/json'},
    body:JSON.stringify(body)
  })
  const data=await response.json()
  assert.equal(response.status,status,path+' '+(data.error??''))
  assert.equal(response.headers.get('x-workshop-instance'),desk.identity.instance)
  return data
}

test('isolated defaults, fresh library, port conflicts before any database write, and refusal to adopt stale data',async()=>{
  const homes=['catalog','approved','art','batch'].flatMap(channel=>['演练','正式'].map(mode=>deskHome(channel,mode)))
  assert.equal(new Set(homes).size,8)
  assert(homes.every(p=>p.startsWith(join(root,'.cache','workbench'))))
  const writes=join(run,'blocked')
  let requests=0
  const other=createServer((_,res)=>{requests++;res.end('unrelated service')})
  other.listen(0,'127.0.0.1')
  await once(other,'listening')
  try{
    const {port}=other.address()
    const opts={...rehearsal,home:writes,port}
    for(const launch of [()=>startDesk(opts),()=>startArtDesk(opts,port),()=>startBatchDesk(opts,port)]){
      await assert.rejects(launch,e=>e.code==='EADDRINUSE')
      assert(!existsSync(writes))
      assert.equal(requests,0)
    }
  }finally{other.close()}
  const old=join(run,'unmarked')
  mkdirSync(old)
  writeFileSync(join(old,'selection.json'),'unrelated')
  await assert.rejects(startDesk({...rehearsal,home:old}),/新空目录/)
  assert.equal(readFileSync(join(old,'selection.json'),'utf8'),'unrelated')
})

test('catalog rehearsal returns the registered parent, verifies its successor and restores the decision across restarts',async()=>{
  const home=join(run,'review')
  const options={...rehearsal,home}
  let desk=await startDesk(options)
  try{
    const identity=await api(desk,'instance')
    assert.deepEqual(identity,desk.identity)
    const fresh=await api(desk,'state')
    assert.equal(fresh.mode,'演练')
    assert.deepEqual(fresh.rehearsal,{candidate:6,baseline:4,selected:6})
    assert.equal(fresh.entries.length,24)
    assert.equal(fresh.entries.filter(r=>r.playable).length,24)
    assert.equal(fresh.entries.filter(r=>r.group==='history'&&r.readonly).length,12)
    assert(fresh.entries.every(r=>!r.reviews.length&&!r.archived.length))
    assert.equal((await fetch(desk.origin+'/api/instance',{headers:{origin:'http://127.0.0.1:1'}})).status,403)
    assert.equal((await fetch(desk.origin+'/api/decision',{method:'POST'})).status,409)
    const original=candidate(fresh,'L01@6')
    await api(desk,'decision',{...decision(original),proof:'f'.repeat(64)},409)
    await api(desk,'decision',{...decision(original),batch:randomUUID()},409)
    await api(desk,'rehearse',{revision:5},409)
    const parent=candidate(await api(desk,'rehearse',{revision:4}),'L01@4')
    const returned=decision(parent,'退回')
    await api(desk,'decision',{...returned,evidence:''},409)
    await api(desk,'decision',returned)
    const repeated=candidate(await api(desk,'decision',returned),parent.key)
    assert.equal(repeated.reviews.length,1)
    assert.equal(repeated.status,'已退回')
    await api(desk,'decision',{...returned,actual:'擅改'},409)
    const head=candidate(await api(desk,'rehearse',{revision:6}),'L01@6')
    const accept=decision(head)
    const accepted=candidate(await api(desk,'decision',accept),head.key)
    assert.equal(accepted.status,'已签收')
    assert.equal(accepted.reviews[0].previous,parent.batch)
    const url='export?key=L01@6&batch='+head.batch
    const exported=await api(desk,url)
    assert.equal(exported.mode,'演练')
    assert.equal(exported.verification,'已签收')
    assert.equal(exported.record.batch,head.batch)
    writeFileSync(join(run,'rehearsal-export.json'),JSON.stringify(exported,null,2)+'\n',{flag:'wx'})
    desk.close()
    desk=await startDesk(options)
    assert.notEqual(desk.identity.instance,identity.instance)
    assert.deepEqual((await api(desk,url)).record,exported.record)
    assert.equal(candidate(await api(desk,'state'),'L01@4').status,'已退回')
    const newRound=candidate(await api(desk,'fresh',{}),head.key)
    assert.notEqual(newRound.batch,head.batch)
    assert.equal(newRound.status,'待验收')
    await api(desk,'decision',accept,409)
    assert.equal((await api(desk,url)).verification,'历史决定，当前未复核')
    const receipt=join(home,'rehearsal',head.batch+'.receipt.json')
    const bytes=readFileSync(receipt)
    try{
      writeFileSync(receipt,JSON.stringify('0'.repeat(64)))
      assert((await api(desk,'state')).warning)
      await api(desk,url,undefined,409)
    }finally{writeFileSync(receipt,bytes)}
  }finally{desk.close()}
  await assert.rejects(startDesk({...options,mode:'正式'}),/不匹配/)
})

test('missing or wrong formal checks cannot authorize signing',async()=>{
  const desk=await startDesk({...rehearsal,home:join(run,'formal-negative'),mode:'正式'})
  try{
    const row=candidate(await api(desk,'state'),'L02@6')
    assert(row.blockers.includes('缺少正式必验清单'))
    assert(row.blockers.some(s=>s.includes('独立复验')))
    await api(desk,'decision',decision(row),409)
    assert.equal(candidate(await api(desk,'state'),row.key).reviews.length,0)
    const gate=join(run,'incomplete-gate.json')
    const check={key:row.key,contentHash:row.contentHash,playerHash:'e'.repeat(64),checks:[{id:'M0',result:'通过',evidence:''}]}
    writeFileSync(gate,JSON.stringify([check]))
    assert.deepEqual(readGates(gate)(row),['缺少本版的必验清单'])
    check.playerHash=row.playerHash
    writeFileSync(gate,JSON.stringify([check]))
    const evaluate=readGates(gate)
    assert.equal(evaluate(row).length,7)
    writeFileSync(gate,'[]')
    assert.match(evaluate(row)[0],/已变化/)
  }finally{desk.close()}
})
