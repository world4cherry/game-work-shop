import test from 'node:test'
import assert from 'node:assert/strict'
import { cpSync,mkdirSync,mkdtempSync,readFileSync,writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { startArtDesk } from '../../workshop/workbench/art/server.ts'
import { startBatchDesk } from '../../workshop/workbench/batch/server.ts'
import { createTransfer } from '../../workshop/tools/transfer.mjs'
import { artSubmission } from '../../workshop/qa/art-fixture.ts'
import { kit,draft,id,key,sha,save } from './transfer-fixture.mjs'
import { root } from '../../scripts/paths.mjs'

const base=join(root,'.cache','desk-tests')
mkdirSync(base,{recursive:true})
const run=mkdtempSync(join(base,'channels-'))
const mode='演练'
console.log('Channel fixtures',run)

async function request(desk,path,body,status=200){
  const result=await fetch(desk.origin+path,body===undefined?{}:{
    method:'POST',headers:{origin:desk.origin,'x-workbench':'1','content-type':'application/json'},
    body:JSON.stringify(body)
  })
  assert.equal(result.status,status,path)
  assert.equal(result.headers.get('x-workshop-instance'),desk.identity.instance)
  return result
}

test('batch HTTP desk projects a verified pending transfer, rejects signing, and blocks changed inputs',async()=>{
  const dir=join(run,'batch')
  const install=join(dir,'kit'),sender=join(dir,'sender')
  const config=join(dir,'config.json'),plan=join(dir,'plan.json'),packet=join(dir,'data.json')
  mkdirSync(install,{recursive:true})
  await kit(install)
  cpSync(install,sender,{recursive:true})
  draft(join(sender,'projects',id))
  const receipt=createTransfer({root:sender,key,file:packet})
  save(plan,{schemaVersion:1,volumeBytes:2**30,reserveBytes:0,items:[{file:'data.json',sha256:receipt.sha256}]})
  const contents=sha(readFileSync(join(install,'CONTENTS.sha256')))
  save(config,{schemaVersion:1,root:'kit',contents,batches:[
    {id:'first',title:'演练批次',plan:'plan.json',pin:sha(readFileSync(plan)),out:'results'}
  ]})
  const options={config,mode,home:join(dir,'history'),managedHome:true}
  const desk=await startBatchDesk(options,0)
  try{
    assert.equal(desk.identity.kind,'batch')
    await request(desk,'/desk/')
    await request(desk,'/api/state',undefined,404)
    const view=async()=> (await request(desk,'/api/batch-state')).json()
    const state=await view()
    assert.equal(state.mode,mode)
    assert.equal(state.batches[0].status,'pending',state.batches[0].problem)
    assert.equal(state.batches[0].rows[0].key,key)
    assert.equal(state.batches[0].canRun,true)
    await request(desk,'/api/batch-change',{token:state.token,batch:'first',action:'approve',key},409)
    await request(desk,'/api/batch-change',{token:'old',batch:'first',action:'run'},409)
    const original=readFileSync(packet)
    writeFileSync(packet,Buffer.concat([original,Buffer.from(' ')]))
    assert.equal((await view()).batches[0].status,'blocked')
    writeFileSync(packet,original)
    assert.equal((await view()).batches[0].status,'pending')
    const tool=join(install,'tools/level.mjs'),source=readFileSync(tool)
    try{
      writeFileSync(tool,Buffer.concat([source,Buffer.from('\n')]))
      await request(desk,'/api/batch-state',undefined,409)
    }finally{writeFileSync(tool,source)}
    assert.deepEqual((await view()).events,[])
  }finally{desk.close()}
})

test('art HTTP desk verifies the sample manifest, rejects stale images and repeated decisions, and restores a return',async()=>{
  const dir=join(run,'art')
  const {project,build,key,submitted}=artSubmission(dir)
  const options={project,build,key,home:join(dir,'history'),mode,managedHome:true}
  let desk=await startArtDesk(options,0)
  try{
    assert.equal(desk.identity.kind,'art')
    await request(desk,'/desk/')
    await request(desk,'/api/batch-state',undefined,404)
    const read=async()=> (await request(desk,'/api/art-state')).json()
    const state=await read()
    assert.equal(state.mode,mode)
    assert.equal(state.eligible,false)
    assert.equal(state.stage,'sample')
    assert.equal(state.views.length,10)
    const path='/api/art-image?index=0&proof='+state.proof
    const image=state.views[0].image
    const data=Buffer.from(await (await request(desk,path)).arrayBuffer())
    assert.equal(sha(data),image.sha256)
    const file=join(submitted,image.file)
    try{
      const changed=Buffer.from(data)
      changed[0]^=1
      writeFileSync(file,changed)
      await request(desk,path,undefined,409)
      await request(desk,'/api/art-state',undefined,409)
    }finally{writeFileSync(file,data)}
    const row=state.rows[0]
    const action={proof:state.proof,seq:state.seq,target:row.id,action:'return',reviewer:'演练',note:'检查样板退回流程'}
    await request(desk,'/api/art-decision',{...action,proof:'old'},409)
    await request(desk,'/api/art-decision',action)
    await request(desk,'/api/art-decision',action,409)
    desk.close()
    desk=await startArtDesk(options,0)
    const reopened=await read()
    assert.equal(reopened.rows[0].status,'已退回')
    assert.equal(reopened.history.length,1)
    assert.equal(reopened.eligible,false)
  }finally{desk.close()}
  const metadata=join(build,'build.json')
  const good=readFileSync(metadata)
  try{
    const wrong=JSON.parse(good)
    wrong.players={...wrong.players,release:sha('another release')}
    save(metadata,wrong)
    await assert.rejects(startArtDesk(options,0))
  }finally{writeFileSync(metadata,good)}
})
