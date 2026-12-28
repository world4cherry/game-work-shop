// Run from workshop: node --import tsx ../qa/camera/ride.mjs NEW_DIRECTORY
// The player receives only a scoped preview, real pointers and viewport changes.
import assert from 'node:assert/strict'
import {mkdirSync,readFileSync as read,writeFileSync as write,readdirSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {createRequire} from 'node:module'
import {preview,browserReady} from '../../workshop/tools/serve.mjs'
import {validate} from '../../workshop/contracts/validate.ts'
import {validateArt} from '../../workshop/contracts/art.ts'
import {opticalFile,foundationFile,registration,foundationPin,sha} from './geometry.mjs'
import {audit,controls,documents,group,json,matrix,verify,witness} from './ride-proof.mjs'

const {chromium}=createRequire(new URL('../../workshop/package.json',import.meta.url))('playwright')
assert.equal(process.argv.length,3,'ride.mjs NEW_DIRECTORY')
const out=resolve(process.argv[2]),levels=join(out,'levels')
const build=resolve(import.meta.dirname,'../../workshop/dist-test')
mkdirSync(out)
const save=(file,data)=>write(join(out,file),json(data),{flag:'wx'})
const source=()=>({
  player:Object.fromEntries(['index.html',...readdirSync(join(build,'assets')).sort().map(k=>'assets/'+k)]
    .map(k=>[k,sha(read(join(build,k)))])),
  qa:Object.fromEntries(['ride.mjs','ride-proof.mjs','geometry.mjs',opticalFile,foundationFile,'expectations/pressure.v2.json']
    .map(file=>[file,sha(read(join(import.meta.dirname,file)))]))
})
const inputs={}
for(const recipe of matrix){
  const docs=documents(recipe)
  validate('Level',docs.level)
  validateArt(docs.art,docs.level)
  const folder='levels/'+docs.level.id+'/1'
  mkdirSync(join(out,folder),{recursive:true})
  for(const [part,value] of Object.entries(docs)){
    const file=folder+'/'+part+'.json'
    save(file,value)
    inputs[file]=sha(read(join(out,file)))
  }
}
const files=source()
const opening={schema:'marker-render/1',date:new Date().toISOString(),registration,foundationPin,
  pressure:files.qa['expectations/pressure.v2.json'],node:process.version,matrix,files,inputs}
save('start.json',opening)

// This rAF reader starts before the last move. An independent count from the
// player history must account for every sample, including the first and last.
function startRecorder(){
  const ledger={samples:[]}
  function sample(now){
    const z=window.observe(-2)
    const {left,top,width,height}=document.querySelector('canvas[data-ready]').getBoundingClientRect()
    const {active,elapsed}=z.presentation
    const item={now,active,elapsed,rect:{left,top,width,height},size:[innerWidth,innerHeight],
      framing:z.framing,orbit:z.orbit,rendered:z.rendered,position:z.visuals.marker.position,
      ready:z.viewReady,dialog:!!document.querySelector('dialog[open]')}
    if(active)ledger.samples.push(item)
    else ledger.before=item
    if(!item.dialog)requestAnimationFrame(sample)
  }
  requestAnimationFrame(sample)
  return ledger
}

function collect(ledger){
  const z=window.observe()
  const history=z.presentation.history
  const draws=z.draws.slice(1-history.length).map(({seq,tick,time,projection,screen})=>
    ({seq,tick,time,projection,screen:{marker:screen.marker}}))
  return {...ledger,history,draws,input:z.input,
    events:z.frames.filter(f=>f.events).map(({tick,events})=>({tick,events}))}
}

function snapshot(){
  const z=window.observe(-2)
  return {orbit:z.orbit,framing:z.framing,projection:z.projection,visible:z.visible,screen:z.screen,
    status:document.querySelector('#status').textContent,active:z.presentation.active,ready:z.viewReady,
    dialog:!!document.querySelector('dialog[open]'),position:z.visuals.marker.position,
    events:z.frames.at(-1).events,received:z.raw.received,level:z.raw.id,controlled:typeof window.ct!=='undefined'}
}

async function play(page,run,shot,record,url,model){
  const state=()=>page.evaluate(snapshot)
  const cdp=await page.context().newCDPSession(page)
  const touch=(type,...points)=>cdp.send('Input.dispatchTouchEvent',{
    type,touchPoints:points.map(([x,y],i)=>({x,y,id:i+1}))
  })
  await page.goto(url)
  await page.waitForFunction(()=>document.querySelector('dialog[open]')||
    window.observe?.(-2)?.ready&&document.querySelector('canvas[data-ready]'))
  if(await page.locator('dialog[open]').count())throw Error(await page.locator('dialog[open]').innerText())
  const first=run.initial=await state()
  assert.equal(first.level,model.level.id)
  assert(first.ready&&!first.active&&!first.controlled)
  const {left,top,width,height}=first.projection
  const x=left+(run.yaw>0?width-40:40),y=top+Math.round(height*.39)
  const dx=-run.yaw/.32
  if(run.touch){
    await touch('touchStart',[x,y])
    for(let i=1;i<=8;i++)await touch('touchMove',[x+dx*i/8,y])
    await touch('touchEnd')
  }else{
    await page.mouse.move(x,y)
    await page.mouse.down()
    await page.mouse.move(x+dx,y,{steps:10})
    await page.mouse.up()
  }
  if(run.zoom>1){
    if(run.touch){
      await touch('touchStart',[x,y])
      await touch('touchStart',[x,y],[x+60,y])
      await touch('touchMove',[x,y],[x+145,y])
      await touch('touchEnd')
    }else await page.mouse.wheel(0,-580)
  }
  await page.waitForFunction(({yaw,zoom})=>{
    const z=window.observe(-2)
    return z.viewReady&&z.orbit.zoom===zoom&&Math.abs(z.orbit.yaw-yaw)<=.32
  },{yaw:run.yaw,zoom:run.zoom},{timeout:3500})
  const before=await state()
  run.orbit=before.orbit
  assert(before.visible.start&&!before.active,'start button inaccessible')
  await shot('before')
  record.handle=await page.evaluateHandle(startRecorder)
  await page.waitForFunction(h=>h.before?.ready,record.handle)
  const hit=before.screen.start
  if(run.touch)await page.touchscreen.tap(...hit)
  else await page.mouse.click(...hit)
  const until=t=>page.waitForFunction(({handle,t})=>handle.samples.at(-1)?.elapsed>=t,{handle:record.handle,t})
  await until(.22)
  // A zoom attempt during the presentation must not replace the selected pose.
  await page.mouse.wheel(0,480)
  await until(.4)
  await shot('start')
  if(run.touch){
    await until(1)
    await page.setViewportSize({width:844,height:390})
    await until(1.6)
    await shot('landscape')
    await until(2.2)
    await page.setViewportSize({width:390,height:844})
  }else{
    await until(1.8)
    await shot('middle')
  }
  await until(3.05)
  await shot('end')
  await page.waitForFunction(handle=>handle.samples.at(-1)?.dialog,record.handle)
  run.dialog=await page.locator('dialog[open]').innerText()
  await shot('won')
  record.data=await page.evaluate(collect,record.handle)
  run.final=await state()
  if(run.touch)await page.locator('#action').tap()
  else await page.locator('#action').click()
  await page.waitForFunction(before=>{
    const z=window.observe?.(-2)
    return z?.ready&&z.framing.generation>before
  },first.framing.generation)
  run.fresh=await state()
  await shot('restart')
  const {checks,summary}=verify(model,run,record.data)
  run.rejected=controls(model,run,record.data)
  record.data.checks=checks
  run.result=summary
}

const browser=await chromium.launch({channel:'msedge',headless:true})
const results={opening:sha(read(join(out,'start.json'))),browser:browser.version(),rows:[],passed:0,frames:0,pass:false}
try{
  for(const item of matrix){
    const name=group(item),docs=documents(item),model=witness(item,docs)
    const server=preview(build,0,undefined,undefined,docs.navigation,levels)
    await browserReady(server)
    const url='http://127.0.0.1:'+server.address().port+'/'
    const run={...item,errors:[],images:{}},record={}
    const [width,height]=item.windows[0]
    const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,serviceWorkers:'block',
      isMobile:!!item.touch,hasTouch:!!item.touch})
    page.setDefaultTimeout(12000)
    page.on('pageerror',e=>run.errors.push(e.message))
    page.on('response',r=>{if(!r.ok())run.errors.push(r.status()+' '+r.url())})
    await page.route('**/*',route=>{
      if(route.request().url().startsWith(url))return route.continue()
      run.errors.push('unexpected request '+route.request().url())
      return route.abort()
    })
    const shot=async state=>{
      const file=name+'-'+state+'.png'
      run.images[file]=sha(await page.screenshot({path:join(out,file)}))
    }
    try{
      await play(page,run,shot,record,url+'?id='+docs.level.id+'&v=1',model)
      assert.deepEqual(run.errors,[])
      run.pass=true
      results.passed++
      results.frames+=run.result.frames
    }catch(error){
      run.pass=false
      run.failure=error.stack
      await shot('failure').catch(()=>{})
      if(!record.data&&record.handle)
        record.data=await page.evaluate(collect,record.handle).catch(()=>null)
      run.failureStatus=await page.locator('body').innerText({timeout:1200}).catch(()=>null)
      run.failureState=await page.evaluate(snapshot).catch(()=>null)
      console.error(name,error.stack.slice(0,700))
      process.exitCode=1
    }finally{
      const file=name+'.json'
      save(file,{run,data:record.data})
      results.rows.push({file,sha256:sha(read(join(out,file))),pass:run.pass,result:run.result,failure:run.failure})
      await page.close()
      server.close()
    }
    console.log(name,run.pass,run.result?.frames??0)
    if(!run.pass)break
  }
  assert.deepEqual(source(),files,'observation build or QA changed')
  results.sourceStable=true
  if(results.passed===matrix.length){
    results.audit=audit(out,results)
    results.pass=true
    console.log('verified',JSON.stringify(results.audit))
  }else process.exitCode=1
}finally{
  save('report.json',results)
  await browser.close()
}
