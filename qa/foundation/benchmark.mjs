// node qa/foundation/benchmark.mjs <new-directory> [1|3|smoke] [whole|dial] [observe-dist]
// Local Edge, observe build only. "3" repeats each condition three times.
// Never include the fixture or observations in the author kit.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import {createRequire} from 'node:module'
import os from 'node:os'
import {dirname,join,resolve} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import {browserReady,preview} from '../../workshop/tools/serve.mjs'

const require=createRequire(new URL('../../workshop/package.json',import.meta.url))
const {chromium}=require('playwright')
const [destination,mode='1',group='whole',buildDirectory]=process.argv.slice(2)
assert(destination&&['1','3','smoke'].includes(mode)&&['whole','dial'].includes(group)&&process.argv.length<=6,
  'node qa/foundation/benchmark.mjs <new-directory> [1|3|smoke] [whole|dial] [observe-dist]')
const dial=group==='dial'
const root=resolve(import.meta.dirname,'../..'),out=resolve(destination)
const dist=buildDirectory?resolve(buildDirectory):join(root,'workshop','dist-test'),catalog=join(root,'art-review','catalog')
const smoke=mode==='smoke',repeat=mode==='3'?3:1
const duration=smoke?2500:60000,warmup=smoke?600:3000,restarts=smoke?1:20
const viewport={width:1280,height:720}
function loadSample(){
  const time=new Date().toISOString(),freeBytes=os.freemem()
  // Count only the two relevant process names. No commands, paths or PIDs are saved.
  if(process.platform!=='win32')return {time,freeBytes,load:os.loadavg()}
  const list=execFileSync('tasklist.exe',['/NH','/FO','CSV'],{windowsHide:true,encoding:'utf8'})
  return {time,freeBytes,nodeProcesses:(list.match(/^"node\.exe"/gim)??[]).length,
    edgeProcesses:(list.match(/^"msedge\.exe"/gim)??[]).length}
}
const save=(file,data)=>fs.writeFileSync(join(out,file),JSON.stringify(data,null,2)+'\n',{flag:'wx'})
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const fingerprint=dir=>fs.readdirSync(dir,{recursive:true}).sort().filter(p=>fs.statSync(join(dir,p)).isFile()).map(p=>{
  const data=fs.readFileSync(join(dir,p))
  return {file:p.replaceAll('\\','/'),bytes:data.length,sha256:sha(data)}
})
const model={id:'cozy-home/thermostat@1',sha256:'c9e2f0683e226993b5d353e01aae0b3de9abb0a2a70e872be7fe394240cabba8',
  license:'CC0-1.0',bytes:320072,parts:{version:1,sha256:'d886c6841a67b81d7b6efa4066d953bf528e97cc7995b216caf4ac2d1f84cc2c'}}
const title='恒温器',task=dial?'左右拖动恒温器旋钮':'左右拖动恒温器'
const level={schemaVersion:1,id:'bench',revision:1,seed:42,
  scene:{template:'studio@1',title,task,gravity:[0,-9.81,0],art:'art@1',camera:'orthographic',
    framing:{profile:'parallel@1',min:[-3,-.2,-2],max:[3,2.2,2]}},
  objects:[{id:'target',prefab:'box@1',position:[0,1,0],size:[2,1.9,1.3],
    physics:{type:'kinematic'},behaviors:[{type:'drag',plane:'XZ'}]}],
  zones:[],winCondition:{type:'compare',target:'target',property:'x',op:'>',value:3.8},
  onWin:[{type:'showSuccess'}]}
if(dial){
  level.objects[0].controls=[{id:'knob',type:'rotate',part:'actuator',min:-90,max:90,
    initial:0,gesture:'horizontalDrag',travel:.32}]
  level.signals=[{id:'heat',kind:'input',object:'target',control:'knob',property:'ratio',unit:'1'}]
  level.outputs=[{type:'indicator',mode:'progress',source:'heat',range:[0,1],label:'加热强度'},
    {type:'indicator',mode:'lamp',source:'heat',range:[0,1],object:'target',control:'knob',color:'#d59527'}]
}
const art={schemaVersion:1,title,task,credit:'Grab3D CC0',
  palette:{sky:'#F6EED7',base:'#C2DCD2',accent:'#145675'},navigation:[{label:title,revision:1}],
  assets:[model],placements:[{asset:model.id,bind:'target',extent:2,position:[0,0,0],pivot:'center',yaw:0,
    partBindings:{actuator:'dial'},partRequirements:{actuator:'rotate@1'}}]}
const navigation={schemaVersion:1,defaultKey:'bench@1',entries:[{id:'bench',revision:1,label:title}]}
const build=fingerprint(dist)
assert(build.some(b=>b.file==='index.html')&&!build.some(b=>b.file==='navigation.json'),'need a plain dist-test build')
const glb=model.sha256+'.glb',bytes=fs.readFileSync(join(catalog,'objects',glb))
assert.equal(sha(bytes),model.sha256)
assert.equal(bytes.length,model.bytes)
fs.mkdirSync(dirname(out),{recursive:true})
fs.mkdirSync(out)
fs.mkdirSync(join(out,'data/levels/bench/1'),{recursive:true})
fs.mkdirSync(join(out,'data/models'))
fs.writeFileSync(join(out,'data/models',glb),bytes,{flag:'wx'})
save('data/levels/bench/1/level.json',level)
save('data/levels/bench/1/art.json',art)
save('data/navigation.json',navigation)
const plan={mode,group,repeat,durationMs:duration,warmupMs:warmup,restarts,viewport,deviceScaleFactor:1,
  pointer:{type:'mouse',amplitudePx:75,periodMs:4000},target:'target',operation:dial?'dial horizontalDrag':'whole-object XZ drag',
  model,files:fingerprint(join(out,'data')),build,buildBytes:build.reduce((sum,f)=>sum+f.bytes,0),
  scriptSha256:sha(fs.readFileSync(import.meta.filename)),
  machine:{os:[os.platform(),os.arch(),os.release()],cpu:os.cpus()[0].model,logicalCpus:os.cpus().length,
    ramBytes:os.totalmem(),node:process.version,playwright:require('playwright/package.json').version},
  notes:[
    dial?'旋钮水平往返，驱动进度条和局部灯光。核对真实部件的世界矩阵、投影锚点、角度和灯光比例。':'静态绑定 dial，拖调负载为整机水平往返。',
    '全窗口使用前台 rAF 相邻时间戳，覆盖重开加载期。渲染记录另报。不是屏幕扫描时间。P95 为向上取整的第 95 百分位。',
    '延迟取每帧最后一次有效拖动事件的 timeStamp 到首次包含该输入且投影位置改变的可见绘制。另列应用接收后延迟、合并与未观测数量。不是端到端硬件延迟。',
    '逻辑步数来自渲染记录的 tick 差。播放器未暴露逻辑步 CPU 耗时。buildBytes 为 dist-test 文件总量，不是发行包安装体积。',
    '内存和全页面监听器按窗口前后强制 GC 后的 CDP 值记录。WebAudio 统计此页面创建、尚未销毁的音源节点，不代表正在发声。',
    '响应总数含 blob。传输字节来自 Resource Timing，含导航。每个工况用全新上下文、禁用缓存、同一个无头 Edge。'
  ]}
save('plan.json',plan)

function stats(data){
  const sorted=data.slice().sort((a,b)=>a-b)
  if(!sorted.length)return {count:0}
  const at=p=>sorted[Math.ceil(sorted.length*p)-1]
  return {count:sorted.length,p50:at(.5),p95:at(.95),max:sorted.at(-1),mean:sorted.reduce((a,b)=>a+b,0)/sorted.length}
}
function difference(series){
  return series.slice(1).map((x,i)=>x-series[i])
}

// Match changed, visible draws against the newest eligible input. Never
// fabricate multiple independent latency samples from a coalesced frame.
function movement({draws,inputs}){
  const events=inputs.filter(e=>e.type==='pointermove'&&e.capturedId==='target'&&(dial?
    e.gesture==='part'&&e.capturedPart==='actuator'&&e.capturedPartId==='dial'&&e.controlId==='knob':e.gesture==='drag'))
  const matches=[]
  let cursor=0,coalesced=0
  for(let i=1;i<draws.length;i++){
    const d=draws[i],prior=draws[i-1]
    if(!d.visible||Math.hypot(d.x-prior.x,d.y-prior.y)<.001||dial&&d.q===prior.q)continue
    let last=cursor-1
    while(last+1<events.length&&events[last+1].seq<=d.received&&events[last+1].tick<d.tick)last++
    if(last<cursor)continue
    const event=events[last]
    coalesced+=last-cursor
    matches.push({input:event.seq,draw:d.seq,ms:d.time-event.time,afterReceiptMs:d.time-event.receivedAt})
    cursor=last+1
  }
  return {samples:matches,events:events.length,coalesced,unobserved:events.length-cursor,
    latencyMs:stats(matches.map(m=>m.ms)),afterReceiptMs:stats(matches.map(m=>m.afterReceiptMs))}
}

async function ready(page){
  await page.waitForSelector('canvas[data-ready],dialog[open]',{timeout:20000})
  return page.evaluate(dial=>{
    if(!document.querySelector('canvas[data-ready]'))throw Error(document.body.innerText)
    if(typeof window.observe!=='function')throw Error('Need observe build')
    const s=window.observe(-2)
    if(!s.ready||s.raw.id!=='bench'||s.raw.revision!==1||!s.visible.target)throw Error('missing target '+JSON.stringify(s.screen))
    const part=s.parts?.target?.actuator
    if(dial&&(!part?.visible||part.partId!=='dial'||part.q!==0))throw Error('missing dial '+JSON.stringify(part))
    const screen=s.screen.target
    // When the dial owns the centre pixel, grip the housing just above it.
    const startPoint=dial?part.center:part?[screen[0],screen[1]-24]:screen
    return {readyAt:s.readyAt,playerMs:s.diagnostics.performance.readyMs,screen,projection:s.projection,startPoint}
  },dial)
}
async function meter(context,page){
  const cdp=await context.newCDPSession(page),sources=new Map()
  cdp.on('WebAudio.audioNodeCreated',({node})=>{
    if(/Oscillator|Source/.test(node.nodeType))sources.set(node.nodeId,node.contextId)
  })
  cdp.on('WebAudio.audioNodeWillBeDestroyed',({nodeId})=>sources.delete(nodeId))
  cdp.on('WebAudio.contextWillBeDestroyed',({contextId})=>{
    for(const [key,id] of sources)if(contextId===id)sources.delete(key)
  })
  await cdp.send('WebAudio.enable')
  await cdp.send('Network.enable')
  await cdp.send('Network.setCacheDisabled',{cacheDisabled:true})
  return async()=>{
    await cdp.send('HeapProfiler.collectGarbage')
    const dom=await cdp.send('Memory.getDOMCounters')
    const heap=await cdp.send('Runtime.getHeapUsage')
    const resources=await page.evaluate(()=>window.observe(-2).resources)
    return {dom,heap,resources,audioSources:sources.size}
  }
}

async function trial(browser,url,condition,round){
  const hostLoad=loadSample()
  const name=condition+'-'+round,context=await browser.newContext({viewport,deviceScaleFactor:1,serviceWorkers:'block'})
  const page=await context.newPage(),requests=[],errors=[],resets=[]
  let phase='startup'
  page.on('response',r=>requests.push({phase,path:new URL(r.url()).pathname,status:r.status()}))
  page.on('pageerror',e=>errors.push(e.message))
  page.on('requestfailed',r=>errors.push(r.url()+' '+r.failure()?.errorText))
  await page.addInitScript(()=>{
    const frames=[]
    window.benchFrames=frames
    function frame(t){
      frames.push(t)
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  })
  const memory=await meter(context,page)
  await page.goto(url)
  const initial=await ready(page)
  const environment=await page.evaluate(()=>{
    const canvas=document.querySelector('canvas'),gl=canvas.getContext('webgl2')
    const ext=gl.getExtension('WEBGL_debug_renderer_info')
    return {agent:navigator.userAgent,renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),
      canvas:[canvas.width,canvas.height],viewport:[innerWidth,innerHeight],dpr:devicePixelRatio}
  })
  await page.screenshot({path:join(out,name+'.png')})
  await wait(warmup)
  const before=await memory()
  const [x,y]=initial.startPoint
  if(condition==='drag'){
    await page.mouse.move(x,y)
    await page.mouse.down()
  }
  phase='measured'
  const start=await page.evaluate(()=>{
    const {rendered,raw,tick}=window.observe(-2)
    if(document.hidden)throw Error('backgrounded')
    return {time:performance.now(),rendered,received:raw.received,tick}
  })
  const wall=performance.now()
  if(condition==='drag'){
    while(performance.now()-wall<duration){
      const now=performance.now(),angle=2*Math.PI*(now-wall)/plan.pointer.periodMs
      await page.mouse.move(x+plan.pointer.amplitudePx*Math.sin(angle),y)
      await wait(Math.max(0,16-(performance.now()-now)))
    }
  }else if(condition==='restart'){
    for(let i=0;i<restarts;i++){
      await wait(Math.max(0,wall+(i+.5)*duration/restarts-performance.now()))
      const from=await page.evaluate(()=>performance.now())
      await page.click('#reset')
      const active=await ready(page)
      assert(active.readyAt>from,'restart did not create a new game')
      assert.deepEqual(active.projection,initial.projection)
      assert.deepEqual(active.screen,initial.screen)
      assert.deepEqual(active.startPoint,initial.startPoint)
      resets.push({from,readyAt:active.readyAt,playerMs:active.playerMs})
    }
  }
  await wait(Math.max(0,wall+duration-performance.now()))
  const end=await page.evaluate(()=>performance.now())
  phase='after'
  if(condition==='drag')await page.mouse.up()
  await wait(250)
  const after=await memory()
  const raw=await page.evaluate(({start,end,restart,dial})=>{
    if(document.hidden)throw Error('backgrounded')
    const s=window.observe(-1,restart?0:start.rendered,restart?0:start.received)
    if(!s.ready||s.paused||s.presentation.active)throw Error('scene interrupted')
    const frames=window.benchFrames.filter(t=>t>=start.time&&t<=end)
    const entries=['navigation','resource'].flatMap(k=>performance.getEntriesByType(k))
    const resources=entries.map(e=>({path:new URL(e.name).pathname,start:e.startTime,bytes:e.transferSize,duration:e.duration}))
    const draws=s.draws.filter(d=>d.time>=start.time&&d.time<=end).map(d=>{
      const part=dial?d.parts.target.actuator:undefined
      const [x,y]=part?.center??d.screen.target
      return {seq:d.seq,tick:d.tick,time:d.time,received:d.received,x,y,visible:part?.visible??d.visible.target,
        ...(dial?{q:part.q,visualQ:part.visualQ,matrix:part.matrix,body:d.screen.target,light:part.lamp?.ratio,
          heat:d.signals.heat,progress:d.outputs[0].ratio}:{})}
    })
    const inputs=s.input.filter(e=>e.receivedAt>=start.time&&e.receivedAt<=end).map(
      ({seq,tick,time,receivedAt,x,y,type,capturedId,gesture,capturedPart,capturedPartId,controlId,partGesture})=>
        ({seq,tick,time,receivedAt,x,y,type,capturedId,gesture,capturedPart,capturedPartId,controlId,partGesture}))
    return {frames,draws,inputs,resources,projection:s.projection}
  },{start,end,restart:condition==='restart',dial})
  const {samples,...latency}=movement(raw)
  const frameMs=stats(difference(raw.frames))
  const report={name,hostLoad,initial,environment,windowMs:end-start.time,frameMs,fps:1000/frameMs.mean,
    drawScope:condition==='restart'?'last session':'measured window',
    drawIntervalMs:stats(difference(raw.draws.map(d=>d.time))),
    stepsPerDraw:stats(difference(raw.draws.map(d=>d.tick))),latency,
    restartMs:stats(resets.map(r=>r.playerMs)),before,after,
    requests:requests.length,measuredRequests:requests.filter(r=>r.phase==='measured').length,
    transferBytes:raw.resources.reduce((sum,r)=>sum+r.bytes,0),errors}
  save(name+'.json',{report,start,end,resets,requests,raw,samples})
  await context.close()
  assert.deepEqual(raw.projection,initial.projection)
  assert.deepEqual(errors,[])
  assert(requests.every(r=>r.status===200),'unexpected HTTP response')
  assert(frameMs.count>10&&report.windowMs>=duration-1)
  assert.equal(requests.filter(r=>r.path.endsWith(glb)).length,1+resets.length)
  if(condition==='drag'){
    assert(latency.latencyMs.count>10,'missing visible motion')
    assert(latency.latencyMs.count+latency.coalesced+latency.unobserved===latency.events)
    const positions=raw.draws.map(d=>dial?d.q:d.x)
    assert(Math.max(...positions)-Math.min(...positions)>70,'drag range too small')
  }
  console.log(name,report.windowMs,'ms, frame p95',frameMs.p95,'ms, latency p95',latency.latencyMs.p95??'n/a')
  return report
}

const server=preview(dist,0,undefined,undefined,navigation,join(out,'data/levels'))
const summary={startedAt:new Date().toISOString(),mode,smoke,ok:false,trials:[],beforeBrowser:loadSample()}
let browser
try{
  await browserReady(server)
  const url='http://127.0.0.1:'+server.address().port+'/'
  browser=await chromium.launch({channel:'msedge',headless:true})
  summary.edge=browser.version()
  for(let round=1;round<=repeat;round++)for(const name of ['idle','drag','restart']){
    const result=await trial(browser,url,name,round)
    if(summary.trials.length){
      assert.deepEqual(result.environment,summary.trials[0].environment)
      assert.deepEqual(result.initial.projection,summary.trials[0].initial.projection)
    }
    summary.trials.push(result)
  }
  assert.deepEqual(fingerprint(dist),build,'dist-test changed during measurement')
  summary.ok=true
}catch(error){
  summary.failure=error.stack
  throw error
}finally{
  summary.finishedAt=new Date().toISOString()
  save('summary.json',summary)
  await browser?.close()
  server.close()
}
