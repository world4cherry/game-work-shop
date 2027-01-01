// V02 / V04. Two empty, detached copies of the candidate, with no project inputs.
// Both sources are fixed props. Interaction is limited to two generated cubes.
import assert from 'node:assert/strict'
import {spawn,spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import {createRequire} from 'node:module'
import {dirname,join,resolve,sep} from 'node:path'
import {pathToFileURL} from 'node:url'

const {chromium}=createRequire(new URL('../../workshop/package.json',import.meta.url))('playwright')
assert.equal(process.argv.length,4,'node qa/foundation/author.mjs <extracted-kit> <new-directory>')
const kit=fs.realpathSync(process.argv[2]),out=resolve(process.argv[3])
const sender=join(out,'send'),receiver=join(out,'receive')
assert(!(out+sep).toLowerCase().startsWith((kit+sep).toLowerCase()))
const sha=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'))
const put=(file,data)=>fs.writeFileSync(file,JSON.stringify(data,null,2)+'\n')
const copy=(src,dest)=>fs.cpSync(src,dest,{recursive:true,errorOnExist:true,force:false})
const contents=sha(join(kit,'CONTENTS.sha256'))
for(const name of ['projects','output','.git'])assert(!fs.existsSync(join(kit,name)),name)
fs.mkdirSync(out)
const id='source-probe',key=id+'@1',seed=7401
const bell='cozy-home/doorbell@1',radio='nvidia-simready/appliance-radio-old-a01@1'
const work=base=>join(base,'projects',id)
const levelDir=base=>join(work(base),'data','levels',id,'1')
const sizes=['1280x720','390x844','360x800','430x932']
const summary={checks:['V02','V04'],contents,key,seed,commands:[],images:[],opened:[],ok:false}
const env={...process.env,NODE_OPTIONS:'',NODE_PATH:''}

function run(cwd,args,{failure,fixture}={}){
  const cli=fixture?'runtime/contracts/author.mjs':'tools/level.mjs'
  const result=spawnSync(process.execPath,[cli,...args],{cwd,env:fixture?{...env,CATALOG:fixture}:env,
    encoding:'utf8',maxBuffer:32*1024*1024,windowsHide:true,timeout:420000})
  const {status,stdout,stderr}=result,expected=failure?1:0
  const log='cmd-'+(summary.commands.length+1)+'.json'
  const record={side:cwd===sender?'send':'receive',cli,args,status,expected,log}
  summary.commands.push(record)
  put(join(out,log),{...record,stdout,stderr,fixture,error:result.error?.message})
  console.log(log,record.side,args.join(' '),status)
  if(result.error)throw result.error
  assert.equal(status,expected,stderr.slice(-1000)+'\n'+stdout.slice(-500))
  if(failure){assert.match(stdout+stderr,failure);return {stdout,stderr}}
  return JSON.parse(stdout)
}
const send=(...args)=>run(sender,args)
const receive=(...args)=>run(receiver,args)

function sources(){
  const catalog=join(sender,'runtime','catalog')
  const rows=read(join(catalog,'assets.json')).assets
  assert.equal(rows.length,65)
  assert.equal(rows.filter(r=>r.proof==='manifest.json').length,12)
  assert.equal(rows.filter(r=>r.proof==='simready-extra.json').length,8)
  assert.equal(rows.filter(r=>r.proof==='simready.json').length,16)
  assert.equal(rows.filter(r=>r.proof==='grab3d.json').length,29)
  const records=[bell,radio].map(id=>rows.find(r=>r.id===id))
  const proof=read(join(catalog,'simready.json')).records.find(r=>r.id===radio)
  assert.deepEqual(records.map(r=>r.author),['Grab3D','NVIDIA'])
  assert.deepEqual(records.map(r=>r.license),['CC0-1.0','CC-BY-4.0'])
  const descriptors={}
  for(const row of records){
    const search=send('author','assets',row.id)
    assert.equal(search.matched,1)
    assert.equal(search.restricted,0)
    assert.equal(search.results.length,1)
    for(const field of ['id','source','license','bytes','sha256'])assert.equal(search.results[0][field],row[field])
    const data=send('author','parts',row.id)
    assert.equal(data.status,'verified')
    assert.equal(data.sha256,row.sha256)
    assert.equal(data.license,row.license)
    assert.equal(data.descriptor.version,1)
    assert.match(data.descriptor.sha256,/^[a-f0-9]{64}$/)
    descriptors[row.id]=data.descriptor
  }
  summary.sources=records.map(r=>({...r,descriptor:descriptors[r.id],proofDigest:sha(join(catalog,r.proof))}))
  for(const [asset,status,code] of [
    ['cozy-animals/cute-bee@1','pending','E_PART_PENDING'],
    ['cozy-home/absent-probe@1','missing','E_PART_MISSING'],
    [radio.replace('@1','@2'),'missing','E_PART_VERSION']
  ]){
    const response=run(sender,['author','parts',asset],{failure:new RegExp(code)})
    const data=JSON.parse(response.stdout)
    assert.equal(data.code,code);assert.equal(data.status,status);assert(data.next)
  }
  // Alter only a disposable catalog. The public CLI pins its catalog path,
  // so use the same shipped, read-only query module to inject this fixture.
  const fixture=join(out,'untrusted-catalog')
  fs.mkdirSync(join(fixture,'objects'),{recursive:true})
  const source=file=>copy(join(catalog,file),join(fixture,file))
  // Reproduce the verified metadata set. Only the radio proof is absent
  // in the first control. Another missing index must not mask a bad GLB.
  const pins=read(join(catalog,'pins.json'))
  assert(Object.hasOwn(pins,'simready.json'))
  for(const name of fs.readdirSync(catalog)){
    if(!Object.hasOwn(pins,name))continue
    assert.equal(sha(join(catalog,name)),pins[name])
    if(name!=='simready.json')source(name)
  }
  for(const missing of [true,false]){
    if(!missing){
      source('simready.json')
      const name=join('objects',proof.sha256+'.glb')
      const modified=fs.readFileSync(join(catalog,name))
      modified[modified.length-1]^=1
      fs.writeFileSync(join(fixture,name),modified,{flag:'wx'})
    }
    const code=missing?'E_PROOF':'E_HASH'
    const response=run(sender,['parts',radio],{failure:/E_PART_SOURCE/,fixture})
    const data=JSON.parse(response.stdout)
    assert.equal(data.status,'forbidden');assert(data.next)
    assert.match(data.reason,new RegExp(code))
    assert(data.reason.includes(missing?'simready.json':proof.sha256+'.glb'),data.reason)
  }
  const request=join(out,'choose.json')
  const plan={pack:'nvidia-simready',maxBytes:proof.bytes-1,slots:[{keywords:['收音机'],position:[0,0,0],extent:1}]}
  put(request,plan)
  run(sender,['choose',request],{failure:/E_BUDGET/})
  put(join(out,'choose-rejected.json'),plan)
  put(request,{...plan,maxBytes:proof.bytes})
  assert.equal(send('choose',request).items[0].sha256,proof.sha256)
  assert.deepEqual(send('author','parts',radio).descriptor,descriptors[radio])
  return {records,proof,descriptors}
}

function compose({records,descriptors}){
  const creation=send('create',id,String(seed))
  assert.equal(creation.key,key)
  const dir=levelDir(sender)
  assert.equal(resolve(sender,creation.path),dir)
  const [level,solution,acceptance]=['level','solution','acceptance'].map(n=>read(join(dir,n+'.json')))
  const title='混合来源核验',task='点击蓝色方块'
  level.scene={template:'studio@1',title,task,gravity:[0,-9.81,0],camera:'orthographic',art:'art@1',
    framing:{profile:'parallel@1',min:[-2,-.21,-1.65],max:[2,1.35,1.65]}}
  const box=(id,position,size,color)=>({id,prefab:'box@1',size,position,color,physics:{type:'fixed'}})
  const cube=(id,x,color)=>({...box(id,[x,.37,.82],[.74,.74,.74],color),behaviors:[{type:'click',action:'toggle'}]})
  const blue=cube('blue',-.88,'#2981EA'),red=cube('red',.88,'#DB4D46')
  level.objects=[blue,red,box('bell',[-.94,.47,-.8],[.55,.94,.36],'#A4A5A6'),
    box('receiver',[.76,.373,-.8],[1.5,.746,.385],'#767675')]
  level.winCondition={type:'compare',target:'blue',property:'on',op:'==',value:true}
  level.onWin=[{type:'showSuccess',message:'命中目标'}]
  const click=target=>({type:'click',target,durationMs:90,timeoutMs:3500})
  solution.steps=[click('blue'),{type:'wait',durationMs:600,timeoutMs:3000}]
  acceptance.cases=[{id:'other',source:'author',initial:'reset',steps:[click('red')],observeMs:350,
    expected:{settlements:0,tolerance:0,raw:{'objects/red/on':true,'objects/blue/on':false}}}]
  for(const [name,data] of Object.entries({level,solution,acceptance}))put(join(dir,name+'.json'),data)
  const placement=(asset,bind,extent,partBindings)=>({asset,bind,extent,partBindings,
    partRequirements:Object.fromEntries(Object.keys(partBindings).map(role=>[role,'press@1'])),
    position:[0,0,0],pivot:'center',yaw:0})
  const layout={schemaVersion:1,title,task,credit:'Grab3D · NVIDIA',
    palette:{sky:'#F6EED7',base:'#C2DCD2',accent:'#145675'},navigation:[{label:title,revision:1}],
    placements:[placement(bell,'bell',.94,{first:'upper',second:'lower'}),placement(radio,'receiver',1.5,{test:'button1'})],
    models:[blue,red].map(({id,color,size})=>({bind:id,parts:[{shape:'box',at:[0,0,0],size,color}]}))}
  const bad=structuredClone(layout)
  bad.placements[0].partBindings.first='button'
  put(join(out,'rejected-layout.json'),bad)
  put(join(dir,'layout.json'),bad)
  const failed=run(sender,['compose',key],{failure:/E_PART_AMBIGUOUS/})
  for(const text of ['/placements/0/partBindings/first','bell','role','first','reason','author parts '+bell])
    assert(failed.stderr.includes(text),text)
  assert(!fs.existsSync(join(dir,'art.json')))
  put(join(dir,'layout.json'),layout)
  for(const op of ['compose','draft','inputs','layout'])send(op,key)
  const art=read(join(dir,'art.json'))
  assert.equal(art.assets.length,2)
  for(const row of records){
    const asset=art.assets.find(a=>a.id===row.id)
    assert.equal(asset.sha256,row.sha256);assert.equal(asset.license,row.license)
    assert.deepEqual(asset.parts,descriptors[row.id])
  }
  summary.art=sha(join(dir,'art.json'))
}

function handoff(){
  const packet=join(out,'transfer.json')
  const manifest=send('transfer','create',key,packet)
  const digest=sha(packet)
  assert.equal(manifest.sha256,digest)
  assert.equal(manifest.kit.contents,contents)
  assert.equal(manifest.key,key)
  assert.deepEqual(manifest.viewports,sizes)
  const cases=['mouse','touch'].flatMap(mode=>[mode+'/author/other',mode+'/solution/solve'])
  assert.deepEqual(manifest.tasks.map(t=>[t.mode,t.kind,t.caseId].join('/')),cases)
  for(const task of manifest.tasks)assert.equal(task.viewport,task.mode==='mouse'?sizes[0]:sizes[1])
  for(const op of ['verify','receive'])assert.deepEqual(receive('transfer',op,packet,digest),manifest)
  assert.equal(sha(join(levelDir(receiver),'art.json')),summary.art)
  for(const row of summary.sources)
    assert.equal(sha(join(work(receiver),'data','models',row.sha256+'.glb')),row.sha256)
  summary.transfer={digest,cases,rebuiltArt:summary.art}
  return cases
}

function replay(cases){
  const dir=work(receiver)
  for(const op of ['cover','check'])receive(op,key)
  const proposal=receive('verified',key)
  assert.deepEqual(proposal.selfcheck.cases,cases)
  for(const viewport of sizes){
    const images={viewport}
    for(const kind of ['layout','overlay']){
      const file=join(dir,'selfcheck',proposal.capture.attempt,kind+'-'+viewport+'.png')
      const data=fs.readFileSync(file)
      assert.equal(data.readUInt32BE(16)+'x'+data.readUInt32BE(20),viewport)
      const name=kind+'-'+viewport+'.png'
      copy(file,join(out,name))
      images[kind]=sha(file)
    }
    assert.notEqual(images.layout,images.overlay)
    summary.images.push(images)
  }
  const replay=join(dir,proposal.selfcheck.path)
  assert.equal(sha(replay),proposal.selfcheck.sha256)
  assert.deepEqual(read(replay).errors,[])
  summary.replay={...proposal.selfcheck,results:cases.map((task,index)=>{
    const file=join(dirname(replay),'case-'+(index+1)+'.json')
    const result=read(file)
    assert.equal(result.result,'通过')
    assert.equal(result.actual.settlements,task.includes('/author/')?0:1)
    assert.deepEqual(result.actual.raw,result.expected.raw)
    return {task,actual:result.actual,sha256:sha(file)}
  })}
}

function exportCopies(){
  const game=receive('export',key)
  const manifest=join(game.directory,'manifest.json')
  assert.equal(game.key,key)
  assert.equal(sha(manifest),game.hash)
  const files=read(manifest).files
  for(const row of files)assert.equal(sha(join(game.directory,row.path)),row.sha256)
  const models=summary.sources.map(r=>r.sha256+'.glb').sort()
  assert.deepEqual(fs.readdirSync(join(game.site,'models')).sort(),models)
  for(const name of models)assert.equal(sha(join(game.site,'models',name))+'.glb',name)
  const html=join(out,'offline','game.html'),web=join(out,'web')
  copy(game.html,html)
  copy(game.site,join(web,'site'))
  copy(game.start,join(web,'start.mjs'))
  assert.deepEqual(fs.readdirSync(dirname(html)),['game.html'])
  summary.delivery={manifest:game.hash,html:sha(html),site:sha(join(web,'site','index.html')),models}
  return {html,web}
}

async function reopen(browser,entry,kind,fixture){
  const touch=kind==='html',origin=new URL(entry).origin
  const viewport=touch?{width:390,height:844}:{width:1280,height:720}
  const page=await browser.newPage({viewport,hasTouch:touch,deviceScaleFactor:1,serviceWorkers:'block'})
  const record={kind,entry,viewport,requests:[],errors:[],denied:[],ok:false}
  summary.opened.push(record)
  const allowed=url=>url.startsWith('blob:'+origin+'/')||(touch?url===entry:url.startsWith(entry))
  page.setDefaultTimeout(60000)
  page.on('pageerror',error=>record.errors.push(error.message))
  page.on('request',request=>{
    const url=request.url()
    if(!allowed(url))record.errors.push('Unexpected request '+url.substring(0,300))
    record.requests.push(url.substring(0,300))
  })
  page.on('response',r=>{if(!r.ok())record.errors.push(r.status()+' '+r.url())})
  await page.route('**/*',route=>allowed(route.request().url())?route.continue():route.abort())
  try{
    if(touch)await page.context().setOffline(true)
    else for(const path of ['levels/'+id+'/1/solution.json','selfcheck','api/state','manifest.json','runtime/catalog/assets.json']){
      const {status}=await fetch(entry+path,{redirect:'error',signal:AbortSignal.timeout(10000)})
      record.denied.push({path,status})
      assert.equal(status,404)
    }
    await page.goto(entry)
    await page.locator('canvas[data-ready]').waitFor()
    assert.equal(await page.evaluate(()=>'observe' in window),false)
    const credits=page.locator('#model-credits')
    const [button,nav]=await Promise.all([credits.boundingBox(),page.locator('nav').boundingBox()])
    assert(button&&nav)
    assert(button.x+button.width<=nav.x||button.y+button.height<=nav.y||
      button.x>=nav.x+nav.width||button.y>=nav.y+nav.height,'Credit disclosure blocks navigation')
    await page.screenshot({path:join(out,kind+'-scene.png')})
    const open=async control=>touch?control.tap():control.click()
    await open(credits.locator(':scope > summary'))
    const panel=credits.locator(':scope > div')
    assert(await panel.evaluate(p=>p.scrollWidth<=p.clientWidth),'Credit links overflow')
    assert.equal(await credits.locator('section').count(),2)
    for(const row of fixture.records){
      const section=credits.locator('section').filter({hasText:row.id})
      await section.scrollIntoViewIfNeeded()
      const text=await section.innerText()
      for(const item of [row.author,row.license,row.source,row.id,row.author==='NVIDIA'?fixture.proof.changes:row.conversion])
        assert(text.includes(item),item)
      const license=row.author==='NVIDIA'?'https://creativecommons.org/licenses/by/4.0/':'https://creativecommons.org/publicdomain/zero/1.0/'
      assert.deepEqual(await section.locator('a').evaluateAll(links=>links.map(link=>link.href)),[row.source,license])
    }
    record.credits=await credits.innerText()
    assert(record.credits.includes(fixture.proof.revision))
    await page.screenshot({path:join(out,kind+'-credits.png')})
    await open(credits.locator('details > summary'))
    const terms=await credits.locator('pre').innerText()
    assert.equal(terms.trim(),fs.readFileSync(join(receiver,'runtime/catalog/CC-BY-4.0.txt'),'utf8').replaceAll('\r\n','\n').trim())
    assert(await panel.evaluate(p=>p.scrollWidth<=p.clientWidth),'License text overflows')
    assert.deepEqual(record.errors,[])
    record.ok=true
  }finally{await page.close()}
}

async function review({html,web},fixture){
  const browser=await chromium.launch({channel:'msedge',headless:true})
  summary.browser=browser.version()
  try{
    await reopen(browser,pathToFileURL(html).href,'html',fixture)
    const server=spawn(process.execPath,['start.mjs'],{cwd:web,env,windowsHide:true,stdio:['ignore','pipe','pipe']})
    let stdout='',stderr='',timer
    server.stderr.on('data',s=>stderr+=s)
    try{
      const entry=await new Promise((ok,bad)=>{
        timer=setTimeout(()=>bad(Error('Site startup timed out '+stderr)),30000)
        server.once('error',bad)
        server.once('exit',status=>bad(Error('Site closed '+status+' '+stderr)))
        server.stdout.setEncoding('utf8').on('data',s=>{stdout+=s;if(stdout.endsWith('\n'))ok(stdout.trim())})
      })
      assert.match(entry,/^http:\/\/127\.0\.0\.1:\d+\/$/)
      await reopen(browser,entry,'site',fixture)
    }finally{
      clearTimeout(timer)
      if(server.exitCode===null)server.kill()
      put(join(out,'site-log.json'),{stdout,stderr})
    }
  }finally{await browser.close()}
}

try{
  for(const target of [sender,receiver]){
    copy(kit,target)
    assert.equal(sha(join(target,'CONTENTS.sha256')),contents)
    assert.deepEqual(run(target,['list']),[])
  }
  const fixture=sources()
  compose(fixture)
  replay(handoff())
  await review(exportCopies(),fixture)
  assert.equal(sha(join(kit,'CONTENTS.sha256')),contents)
  summary.ok=true
  console.log('V02 V04 PASS',out)
}catch(error){
  summary.error=error.stack
  throw error
}finally{put(join(out,'summary.json'),summary)}
