import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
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

test('foundation rehearsal offers nine read-only fixtures, without candidate or stale choice',async()=>{
  const home=join(run,'review')
  const options={...rehearsal,home}
  let desk=await startDesk(options)
  try{
    const identity=await api(desk,'instance')
    assert.deepEqual(identity,desk.identity)
    const fresh=await api(desk,'state')
    assert.equal(fresh.mode,'演练')
    assert(!fresh.warning && !fresh.rehearsal)
    assert.equal(fresh.entries.length,9)
    assert(fresh.entries.every(e=>e.playable&&e.readonly&&!e.reviews.length&&!e.archived.length))
    assert(fresh.entries.every(e=>['lab','gallery','interaction'].includes(e.group)))
    assert.equal((await fetch(desk.origin+'/api/instance',{headers:{origin:'http://127.0.0.1:1'}})).status,403)
    assert.equal((await fetch(desk.origin+'/api/decision',{method:'POST'})).status,409)
    const row=candidate(fresh,'lab@1')
    await api(desk,'decision',decision(row),409)
    await api(desk,'decision',{...decision(row),proof:'f'.repeat(64)},409)
    await api(desk,'rehearse',{revision:1},409)
    await api(desk,'export?key=lab@1&batch='+row.batch,undefined,409)
    await api(desk,'fresh',{},409)
    desk.close()
    desk=await startDesk(options)
    assert.notEqual(desk.identity.instance,identity.instance)
    assert.equal(candidate(await api(desk,'state'),row.key).batch,row.batch)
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
test('foundation refuses formal sign-off before creating a record library',async()=>{
  const home=join(run,'formal-negative')
  await assert.rejects(startDesk({...rehearsal,home,mode:'正式'}),/E_NO_PRODUCTION/)
  assert(!existsSync(home))
})
test('managed CLI rejects old approval selection, comparisons, LAN sharing and formal signing before opening a record library',()=>{
  const previous='a'.repeat(64)
  for(const options of [['--approved',previous],['--compare',previous],['--share-ip','192.168.5.4'],['--formal']]){
    const home=join(run,'reject-'+options[0].slice(2))
    const result=spawnSync(process.execPath,['--import','tsx','workbench/start.ts','--home',home,...options],
      {cwd:join(root,'workshop'),encoding:'utf8',windowsHide:true,timeout:30000})
    assert.ifError(result.error)
    assert.equal(result.status,1,options.join(' '))
    assert.match(result.stderr,/E_NO_PRODUCTION/)
    assert(!existsSync(home))
  }
})
