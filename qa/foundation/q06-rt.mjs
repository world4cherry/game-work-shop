// V15, real-time. Chromium's WebAudio observer is read-only and counts actual
// connected looping nodes separately from the game's own source accounting.
import assert from 'node:assert/strict'
import {checkLogic,checkVisual,readings} from './q06-oracle.mjs'
import {sha} from './q06-scene.mjs'

export const rtPlan=[[390,844],[360,800],[430,932],[1280,720]].flatMap(([width,height])=>
  ['mouse','touch'].flatMap(mode=>[false,true].map(sound=>({width,height,mode,sound,
    controlled:false,solve:true,id:['rt',mode,width+'x'+height,sound?'sound':'mute'].join('-')}))))
async function audioGraph(cdp,trace){
  const nodes=new Map(),links=new Map()
  trace.audioGraph=[]
  for(const key of ['audioNodeCreated','nodesConnected','nodesDisconnected','audioNodeWillBeDestroyed']){
    cdp.on('WebAudio.'+key,e=>{
      if(e.node)nodes.set(e.node.nodeId,e.node.nodeType)
      if(key==='nodesConnected')links.set(e.sourceId,e.destinationId)
      if(key==='nodesDisconnected')links.delete(e.sourceId)
      if(key==='audioNodeWillBeDestroyed'){nodes.delete(e.nodeId);links.delete(e.nodeId)}
      trace.audioGraph.push({key,...e})
    })
  }
  await cdp.send('WebAudio.enable')
  return ()=>{
    const paths=[]
    for(const [src,gain] of links)if(['AudioBufferSource','Oscillator'].includes(nodes.get(src))&&
      nodes.get(gain)==='Gain'&&nodes.get(links.get(gain))==='AudioDestination')
      paths.push({type:nodes.get(src),src,gain,end:links.get(gain)})
    return paths
  }
}
async function listeners(cdp){
  const result={}
  for(const [name,expression] of Object.entries({
    canvas:"document.querySelector('canvas[data-ready]')",sound:"document.getElementById('sound')",
    pause:"document.getElementById('pause')",window:'window',document:'document'})){
    const {result:{objectId}}=await cdp.send('Runtime.evaluate',{expression,objectGroup:'qa-read'})
    const {listeners}=await cdp.send('DOMDebugger.getEventListeners',{objectId})
    result[name]=listeners.map(l=>l.type+(l.useCapture?'-capture':'')).sort()
  }
  await cdp.send('Runtime.releaseObjectGroup',{objectGroup:'qa-read'})
  assert(result.canvas.includes('pointerdown'))
  assert(result.pause.includes('click')&&result.sound.includes('click'))
  return result
}

export async function realtime(page,job,trace,shot){
  const {mode,sound,width,height}=job
  const cdp=await page.context().newCDPSession(page)
  const touch=mode==='touch'
  const graph=await audioGraph(cdp,trace)
  trace.samples=[]
  trace.listeners=[]
  trace.sent=[]
  assert.deepEqual(await page.evaluate(()=>[innerWidth,innerHeight]),[width,height])
  const take=async tag=>{
    const s=await page.evaluate(()=>{
      const r=window.observe(-2)
      const panel=[...document.querySelectorAll('#signal-panel>div')].map(el=>{
        const {left,right,top,bottom}=el.getBoundingClientRect(),caption=el.querySelector('span')
        return {mode:el.dataset.mode,label:caption.textContent,text:el.querySelector('strong').textContent,
          meter:el.getAttribute('aria-valuenow'),left,right,top,bottom,
          visible:right>left&&bottom>top&&left>=0&&right<=innerWidth&&top>=0&&bottom<=innerHeight&&
            caption.clientWidth>=caption.scrollWidth&&el.clientWidth>=el.scrollWidth}
      })
      return {tick:r.tick,time:performance.now(),level:r.raw.id,signals:r.signals,controls:r.controls,
        signalAudio:r.signalAudio,outputs:r.outputs,parts:r.parts,gesture:r.gesture,capture:r.capture,
        frame:r.frames[0],paused:r.paused,presenting:r.presentation.active,seed:r.seed,received:r.raw.received,panel}
    })
    const paths=graph()
    Object.assign(s,{tag,paths})
    trace.samples.push(s)
    const live=paths.filter(p=>p.type==='AudioBufferSource')
    assert.equal(live.length,s.signalAudio.sources,tag+' WebAudio connections')
    assert(live.length<=1)
    return s
  }
  const idle=async()=>page.waitForFunction(()=>{
    const s=window.observe(-2)
    return !s.capture&&!s.signalAudio.voices&&s.tick>=(s.input.at(-1)?.tick??0)+7
  })
  const ready=async(id='q06')=>{
    await page.waitForFunction(id=>{
      const s=window.observe?.(-2)
      return s?.raw.id===id&&s.ready&&s.viewReady&&s.tick>=5&&s.raw.received===0
    },id)
    const row=await listeners(cdp)
    if(trace.listeners.length)assert.deepEqual(row,trace.listeners[0],'V15 duplicate listeners')
    trace.listeners.push(row)
  }
  const finger=(type,point)=>cdp.send('Input.dispatchTouchEvent',{type,
    touchPoints:point?[{x:point[0],y:point[1],id:1}]:[]})
  async function press(target,part,early=false){
    const first=await page.evaluate(({target,part})=>{
      const s=window.observe(-2),item=s.parts[target][part]
      return {target,part,visible:item.visible,point:item.center,seq:s.raw.received,tick:s.tick}
    },{target,part})
    const {point,seq}=first
    trace.sent.push(first)
    assert(first.visible)
    if(touch)await finger('touchStart',point)
    else{await page.mouse.move(...point);await page.mouse.down()}
    const captured=await page.evaluate(()=>window.observe(-2).capture)
    assert(captured&&captured.objectId===target&&captured.part===part)
    if(early){
      const start=await take('held-early')
      assert(!start.signals.ready)
      await page.waitForFunction(()=>window.observe(-2).signals.ready)
      const end=await take('held-until-ready')
      assert(!end.signals.confirmed&&!end.presenting&&end.capture?.part===part)
    }
    if(touch)await finger('touchEnd')
    else await page.mouse.up()
    await page.waitForFunction(n=>{
      const s=window.observe(-2)
      return s.raw.received>=n&&!s.capture&&s.tick>s.input.at(-1).tick
    },seq+2)
    assert.equal(await page.evaluate(()=>window.observe(-2).raw.received),seq+2)
  }
  const power=()=>press('left','top'),plus=()=>press('right','top'),confirm=early=>press('left','bottom',early)
  const quiet=async tag=>{
    await page.waitForFunction(()=>window.observe(-2).signalAudio.totalSources===0)
    // Let the native oscillator's "ended" callback deliver its disconnect
    // after stop(). A paused world cannot advance a physics-only timeout.
    await page.waitForTimeout(80)
    const sample=await take(tag)
    assert.deepEqual(sample.paths,[],tag+' connected audio after stop')
    assert.equal(sample.signalAudio.totalSources,0)
    return sample
  }
  const setSound=async enabled=>{
    await page.locator('#sound').click()
    await page.waitForFunction(v=>window.observe(-2).signalAudio.enabled===v,enabled)
    assert.equal(await page.locator('#sound').getAttribute('aria-pressed'),String(enabled))
  }
  await ready()
  const base=await take('initial')
  checkVisual(base,readings(false,0,0),base,false)
  if(sound)await setSound(true)
  const sample=async(tag,expected,save=false)=>{
    await idle()
    const s=await take(tag)
    checkVisual(s,expected,base,sound)
    if(save)await shot(tag)
    return s
  }
  await power()
  await sample('minimum',readings(true,0,0),true)
  await plus()
  const middle=await sample('middle',readings(true,1,0),true)
  await plus()
  const high=await sample('maximum',readings(true,2,1),true)
  assert.notDeepEqual(middle.parts.left.top.emissive,high.parts.left.top.emissive)
  if(sound)assert.deepEqual(middle.paths,high.paths,'nonzero gain allocated another source')
  await power()
  await sample('interrupted',readings(false,2,0))
  await power()
  await confirm(true)
  await sample('refused',readings(true,2,60),true)
  await power()
  await sample('second-cut',readings(false,2,0))
  await power()
  await page.waitForFunction(()=>window.observe(-2).signals.ready)
  await sample('ready',readings(true,2,60))
  await confirm(false)
  await page.locator('dialog[open]').waitFor({state:'visible'})
  const win=await quiet('win')
  assert.equal(win.parts.left.bottom.visualQ,0)
  assert.equal(win.signals.confirmed,true)
  await shot('won')
  Object.assign(trace,await page.evaluate(()=>{
    const {frames,input,draws,presentation,tick,dt}=window.observe()
    return {frames,input,draws,presentation,tick,dt}
  }))
  const proof=checkLogic(trace,job)
  const comparable=trace.input.filter(i=>i.type==='pointerup').map(e=>{
    const f=trace.frames[e.tick+1]
    return {id:e.capturedId,part:e.capturedPart,values:f.signals,conditions:f.windows.ready.ready,
      writes:f.writes,gate:f.controls.center.gate.q,power:f.controls.left.power.on,won:f.events}
  })
  const reset=async tag=>{
    await ready()
    const state=await quiet(tag)
    checkVisual(state,readings(false,0,0),base,sound)
    assert.deepEqual(state.controls,base.controls)
    assert.deepEqual(state.frame.windows,base.frame.windows)
    assert.equal(state.seed,base.seed)
    assert(!state.capture&&!state.presenting)
    for(const [id,roles] of Object.entries(base.parts))for(const [k,p] of Object.entries(roles))
      assert.deepEqual(state.parts[id][k].matrix,p.matrix)
  }
  await page.locator('#action').click()
  await reset('new-round')
  if(sound){
    await power();await plus()
    await sample('live',readings(true,1,0))
    await setSound(false)
    checkVisual(await quiet('muted-live'),readings(true,1,0),base,false)
    await setSound(true)
    await sample('unmuted-live',readings(true,1,0))
    await page.locator('#pause').click()
    const paused=await quiet('pause')
    assert(paused.paused&&paused.signalAudio.paused)
    assert.equal(paused.signals.level,.5)
    await page.locator('#action').click()
    await sample('resumed',readings(true,1,0))
    await page.locator('#reset').click()
    await reset('reset-live')
    for(let n=0;n<2;n++){
      await power();await plus()
      await sample('before-departure-'+n,readings(true,1,0))
      await page.locator('nav a[href*="id=idle"]').click()
      await ready('idle')
      const idleState=await quiet('idle-'+n)
      assert.deepEqual(idleState.outputs,[])
      assert.deepEqual(idleState.panel,[])
      assert.equal(idleState.signalAudio.gain,0)
      await page.locator('nav a[href*="id=q06"]').click()
      await reset('reentered-'+n)
    }
    await power();await plus()
    await sample('after-reentry',readings(true,1,0))
    await setSound(false)
    await quiet('sound-off')
  }
  return {proof,inputs:trace.input.length,draws:trace.draws.length,checks:trace.samples.length,
    listenerChecks:trace.listeners.length,releaseHash:sha(JSON.stringify(comparable)),
    livePeak:Math.max(...trace.samples.map(s=>s.paths.filter(e=>e.type==='AudioBufferSource').length))}
}
