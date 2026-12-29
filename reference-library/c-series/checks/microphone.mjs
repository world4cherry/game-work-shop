// node reference-library/c-series/checks/microphone.mjs http://127.0.0.1:4286/ .cache/mic-01
// 只运行全新无头进程、临时上下文和本轮生成的合成 WAV。原生 getUserMedia 禁止替换。
// radio.mjs 通过受控媒体输入检查玩法。本文件单独检查浏览器授权、真实采集链和录音内容。
import assert from 'node:assert/strict'
import { mkdirSync,writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join,resolve } from 'node:path'

const { chromium }=createRequire(new URL('../../../workshop/package.json',import.meta.url))('playwright')
const [base,output]=process.argv.slice(2)
assert(process.argv.length===4&&/^http:\/\/127\.0\.0\.1:\d+\/$/.test(base),'需要回环地址和新建证据目录')
const origin=new URL(base).origin, out=resolve(output), runs=[]
mkdirSync(out)
const save=(name,data)=>writeFileSync(join(out,name+'.json'),JSON.stringify(data,null,2),{flag:'wx'})
const known=/^(?:|index\.html|player\.(?:js|css)|lessons\.json|models\/[0-9a-f]{64}\.glb|programs\/(?:intro|sample|weather|story|science|letter)\.mp3)$/
const tone=731
function fixture(silent) {
  const rate=48000,samples=rate*4,data=Buffer.alloc(44+2*samples)
  data.write('RIFF')
  data.writeUInt32LE(data.length-8,4)
  data.write('WAVEfmt ',8)
  data.writeUInt32LE(16,16)
  data.writeUInt16LE(1,20)
  data.writeUInt16LE(1,22)
  data.writeUInt32LE(rate,24)
  data.writeUInt32LE(rate*2,28)
  data.writeUInt16LE(2,32)
  data.writeUInt16LE(16,34)
  data.write('data',36)
  data.writeUInt32LE(samples*2,40)
  if(!silent)for(let i=0;i<samples;i++){
    const t=2*Math.PI*i/rate
    data.writeInt16LE(Math.round((13000+7000*Math.sin(4*t))*Math.sin(tone*t)),44+2*i)
  }
  const file=join(out,silent?'silence.wav':'tone.wav')
  writeFileSync(file,data,{flag:'wx'})
  return file
}

async function fakeBrowser(file) {
  const flags=['--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+file]
  const browser=await chromium.launch({channel:'msedge',headless:true,args:[...flags,'--enable-automation','--mute-audio','--deny-permission-prompts']})
  try {
    const cdp=await browser.newBrowserCDPSession()
    const {arguments:actual}=await cdp.send('Browser.getBrowserCommandLine')
    await cdp.detach()
    for(const flag of [...flags,'--headless'])assert(actual.some(a=>a===flag||(flag==='--headless'&&a.startsWith('--headless='))),'未确认隔离无头假设备，禁止授权 '+flag)
    return browser
  } catch(e) {
    await browser.close()
    throw e
  }
}

// 仅在独立故障用例中模拟浏览器能力缺失或无帧。权限、输入轨与处理器均仍由本机浏览器创建。
function injectFault(kind) {
  const status=window.micFault={readers:0,processors:0,blocked:0}
  const Processor=window.MediaStreamTrackProcessor
  if(kind==='worklet'||kind==='suspend')Object.defineProperty(window,'MediaStreamTrackProcessor',{value:undefined})
  if(kind==='direct')Object.defineProperty(BaseAudioContext.prototype,'audioWorklet',{value:undefined})
  if(Processor&&(kind==='stalled-reader'||kind==='stalled-both')) {
    window.MediaStreamTrackProcessor=class extends Processor {
      constructor(...args){
        super(...args)
        status.readers++
        if(status.readers===1)this.empty=new ReadableStream()
      }
      get readable(){return this.empty??super.readable}
    }
  }
  if(kind==='stalled-both'||kind==='suspend') {
    window.AudioWorkletNode=class extends AudioWorkletNode {
      constructor(...args) {
        super(...args)
        status.processors++
        if(status.processors!==1)return
        if(kind==='suspend')void this.context.suspend()
        else this.port.addEventListener('message',e=>{status.blocked++;e.stopImmediatePropagation()})
      }
    }
  }
}

// 通过新建的隔离页面调试会话只读观察浏览器对象。保留输入轨引用到 STOP 之后，以验证 readyState。
async function inspect(page) {
  const cdp=await page.context().newCDPSession(page)
  const objectGroup='mic-test'
  const references=new Set()
  async function instances(name) {
    const {result:proto}=await cdp.send('Runtime.evaluate',{expression:'window.'+name+'?.prototype',objectGroup})
    if(!proto.objectId)return null
    const {objects}=await cdp.send('Runtime.queryObjects',{prototypeObjectId:proto.objectId,objectGroup})
    return objects.objectId
  }
  async function read(objectId,fn){
    if(!objectId)return []
    const {result,exceptionDetails}=await cdp.send('Runtime.callFunctionOn',{
      objectId,functionDeclaration:fn.toString(),returnByValue:true,objectGroup
    })
    if(exceptionDetails)throw Error(exceptionDetails.exception?.description||exceptionDetails.text)
    return result.value
  }
  async function inputs(){
    const streams=await instances('MediaStream')
    if(streams){
      const {result}=await cdp.send('Runtime.callFunctionOn',{objectId:streams,objectGroup,
        functionDeclaration:'function(){return this.flatMap(s=>{try{return s.getAudioTracks()}catch{return []}})}'})
      if(result.objectId)references.add(result.objectId)
    }
    const rows=[]
    for(const ref of references)rows.push(...await read(ref,function(){
      return this.flatMap(t=>{
        try{return t.kind==='audio'?[{id:t.id,state:t.readyState,enabled:t.enabled,muted:t.muted}]:[]}
        catch{return []}
      })
    }))
    return [...new Map(rows.map(t=>[t.id,t])).values()].map(({state,enabled,muted})=>({state,enabled,muted}))
  }
  async function nodes(){
    const worklets=await read(await instances('AudioWorkletNode'),function(){
      return this.flatMap(node=>{try{return [node.context.state]}catch{return []}})
    })
    const readers=await read(await instances('MediaStreamTrackProcessor'),function(){
      return this.flatMap(node=>{try{return [node.readable.locked]}catch{return []}})
    })
    return {worklets,readers}
  }
  async function playbacks(){
    return read(await instances('AudioBufferSourceNode'),function(){
      const result=[]
      for(const source of this) {
        let buffer
        try{if(source.loop||!source.buffer)continue;buffer=source.buffer}catch{continue}
        const a=buffer.getChannelData(0)
        const k=2*Math.PI*731/buffer.sampleRate,n=Math.round(buffer.sampleRate*.1)
        let rms=0,amplitude=0
        for(let i=0;i+n<=a.length;i+=n) {
          let x=0,y=0,power=0
          for(let j=0;j<n;j++){
            x+=a[i+j]*Math.cos(k*j)
            y+=a[i+j]*Math.sin(k*j)
            power+=a[i+j]**2
          }
          amplitude=Math.max(amplitude,2*Math.hypot(x,y)/n)
          rms=Math.max(rms,Math.sqrt(power/n))
        }
        result.push({duration:buffer.duration,rms,amplitude,context:source.context.state})
      }
      return result
    })
  }
  return {inputs,nodes,playbacks}
}

async function exercise(browser,kind) {
  const fault=['native','silent','practice'].includes(kind)?null:kind
  const log={kind,fault,version:browser.version(),steps:[],requests:[],errors:[],passed:false}
  runs.push(log)
  const ctx=await browser.newContext({viewport:{width:1280,height:800},serviceWorkers:'block'})
  const page=await ctx.newPage()
  page.setDefaultTimeout(8000)
  page.on('pageerror',e=>log.errors.push(e.message))
  page.on('response',r=>{if(r.status()>=400)log.errors.push(r.status()+' '+r.url())})
  await ctx.route('**/*',r=>{
    const req=r.request(),url=req.url()
    log.requests.push(url)
    if(req.method()==='GET'&&url.startsWith(base)&&known.test(url.slice(base.length)))return r.continue()
    log.errors.push('非白名单请求 '+url)
    return r.abort()
  })
  if(fault)await page.addInitScript(injectFault,kind)
  const monitor=await inspect(page)
  const wait=ms=>page.waitForTimeout(ms)
  const el=s=>page.locator(s)
  const tap=async s=>{await el(s).click();await wait(140)}
  const key=k=>tap('[data-key='+k+']')
  const shot=name=>page.screenshot({path:join(out,kind+'-'+name+'.png'),fullPage:true,scale:'css'})
  const see=(s,text)=>page.waitForFunction(([s,t])=>document.querySelector(s).textContent.includes(t),[s,text])
  const read=()=>page.evaluate(async()=>{
    const text=s=>document.querySelector(s)?.textContent??''
    const shown=s=>!!document.querySelector(s)?.getClientRects().length
    const permission=await navigator.permissions.query({name:'microphone'})
    return {native:Function.prototype.toString.call(navigator.mediaDevices.getUserMedia).includes('[native code]'),
      fault:window.micFault,permission:permission.state,recording:shown('#recording'),choosing:shown('.choice'),
      label:text('#recording span'),level:document.querySelector('#recording meter')?.value,
      advice:text('#advice'),notice:shown('#notice')?text('#notice'):'',error:shown('#mic-info')?text('#mic-info'):'',
      tape:text('#cassette'),counter:text('#counter'),progress:parseFloat(document.querySelector('#playhead').style.width),
      success:shown('#success')}
  })
  async function step(name){
    const row={name,...await read(),tracks:await monitor.inputs()}
    log.steps.push(row)
    assert(row.native,'麦克风接口必须保持浏览器原生实现')
    assert.deepEqual(log.errors,[])
    return row
  }
  async function swap(id,name) {
    await tap('#door')
    await see('#cassette','仓门打开')
    await tap('[data-tape='+id+']')
    await see('#cassette',name)
    await tap('#door')
    await page.waitForFunction(()=>!document.querySelector('#cassette').textContent.includes('仓门'))
  }
  async function adjust(id,value,tolerance) {
    const knob=el('#'+id)
    await knob.scrollIntoViewIfNeeded()
    const {x,y,width,height}=await knob.boundingBox()
    const [min,max]=await knob.evaluate(n=>[+n.min,+n.max])
    const unit=(width-16)/(max-min)
    let px=x+8+(value-min)*unit
    for(let i=0;i<5;i++){
      await page.mouse.click(px,y+height/2)
      await wait(120)
      const current=Number(await knob.inputValue())
      if(Math.abs(current-value)<=tolerance)return
      px+=(value-current)*unit
    }
    assert.fail('调节失败 '+id)
  }
  async function prepare(){
    await page.goto(base+'#c3')
    await el('#world[data-ready="1"]').waitFor({timeout:30000})
    await swap('intro','预告带')
    await key('play')
    await el('[data-task="0"].done').waitFor({timeout:15000})
    await tap('[data-source="1"]')
    await adjust('tuning',87.6,0)
    await adjust('antenna',90,2)
    await el('[data-task="1"].done').waitFor({timeout:25000})
    await tap('[data-source="2"]')
    await swap('message','空白留言带')
    await key('rec')
    await el('#voice').waitFor()
    assert.equal((await step('仅按录音键尚未接入设备')).tracks.length,0)
  }

  async function permission(ok){
    await ctx.grantPermissions(ok?['microphone']:[],{origin})
    await page.waitForFunction(async expected=>(await navigator.permissions.query({name:'microphone'})).state===expected,
      ok?'granted':'denied')
  }
  async function playback(synthetic){
    await key('rew')
    await page.waitForFunction(()=>document.querySelector('#playhead').style.width==='0%')
    const started=performance.now()
    await key('play')
    await see('#signal-badge','PLAY')
    const clips=await monitor.playbacks()
    const clip=clips.find(c=>synthetic?c.amplitude>.05:c.duration>5&&c.duration<6)
    log.clips=clips
    assert(clip&&clip.rms>.005&&clip.context==='running',synthetic?'回放中未找到 731 Hz 测试信号':'旧示例已丢失')
    await page.waitForFunction(()=>document.querySelector('#playhead').style.width==='100%',null,{timeout:26000})
    await el('#success').waitFor()
    log.elapsed=(performance.now()-started)/1000
    assert(log.elapsed>=clip.duration-.1,'回放时长不足')
    await step('回听完毕')
    await shot(synthetic?'replayed':'retained')
  }
  const closed=s=>s.tracks.length&&s.tracks.every(t=>t.state==='ended')
  const open=s=>s.permission==='granted'&&s.tracks.filter(t=>t.state==='live'&&t.enabled&&!t.muted).length===1
  const seconds=s=>Number(s.label.match(/([\d.]+)\s*秒/)?.[1])

  async function capture(){
    await tap('#voice')
    await page.waitForFunction(()=>{
      const label=document.querySelector('#recording span').textContent
      return Number(label.match(/([\d.]+)\s*秒/)?.[1])>=1
    },null,{timeout:9000})
    const a=await step('收到有效帧')
    a.nodes=await monitor.nodes()
    assert(a.recording&&open(a),'未检测到唯一活动的原生音轨')
    assert(a.progress>0&&a.counter.includes('0:20'),'面板带位或总时长没有显示录音进度')
    assert.equal(a.counter.split(' / ')[0],'0:'+seconds(a).toFixed(1).padStart(4,'0'),'带位必须与录音计时精确到同一十分之一秒')
    if(kind==='worklet'||kind==='stalled-reader')assert(a.nodes.worklets.includes('running'),'备用采集未启动')
    if(kind==='stalled-reader')assert.equal(a.fault.readers,1,'没有进入首条停帧路径')
    if(kind==='direct')assert(!a.nodes.worklets.length,'禁用处理器后未使用直接采集')
    if(kind==='native'){
      await key('pause')
      await see('#recording span','暂停')
      const frozen=await step('暂停录音')
      await wait(600)
      assert.equal((await read()).progress,frozen.progress,'主动暂停时带位仍继续')
      await tap('#resume-voice')
      await see('#recording span','录制中')
    }
    await wait(1150)
    const b=await step('录音时长与带位推进')
    assert(seconds(b)>seconds(a)&&b.progress>a.progress&&b.counter!==a.counter,'面板时间或进度停滞')
    assert(Math.abs(seconds(b)-b.progress*.2)<.15,'带位与录音时钟不符')
    assert(Math.max(a.level,b.level)>.005,'有信号但电平始终为零')
    await shot('recording')
    await tap('#stop-voice')
    await see('#cassette','本局录音')
    const stopped=await step('停止并释放设备')
    assert(closed(stopped)&&stopped.progress===100)
    await playback(true)
  }

  async function preserved(){
    await tap('#sample')
    await see('#cassette','示例')
    const original=await step('先保留一段示例')
    await key('rec')
    const begin=performance.now()
    await tap('#voice')
    await wait(350)
    const first=await step('授予权限后取得音轨')
    assert(open(first),'尚未取得浏览器输入轨')
    if(kind==='silent'){
      await wait(2000)
      const silent=await step('浏览器全零输入')
      assert(silent.level<.001&&seconds(silent)>0)
      await tap('#stop-voice')
      await see('#advice','没有录到声音')
    }else{
      await el('#mic-info').waitFor({timeout:Math.max(500,9000-(performance.now()-begin))})
      log.recoverySeconds=(performance.now()-begin)/1000
      const stuck=await step('停帧后自动恢复到重试')
      assert(!stuck.recording&&stuck.choosing&&stuck.error&&closed(stuck),'没有释放无帧采集或缺少恢复说明')
      assert(log.recoverySeconds<=9,'首帧等待超过九秒')
      assert(stuck.fault.processors>0,'未进入受控的处理器故障')
      if(kind==='stalled-both'){
        assert(stuck.fault.readers>0&&stuck.fault.blocked>0,'双路故障未实际生效')
        await shot('retry')
        const device=el('#input-device')
        await device.waitFor()
        await device.press('End')
        assert(await device.evaluate(s=>s.selectedIndex>0),'不能选择输入设备')
      }
    }
    const retained=await step('无有效音频不覆盖旧留言')
    assert.equal(retained.tape,original.tape)
    assert.equal(retained.progress,original.progress)
    assert(closed(retained)&&!retained.success)
    if(kind==='stalled-both'){
      // 首次两路都停帧，第二次仍由用户界面触发，故障注入只作用在第一次。
      await capture()
    }else{
      if(retained.choosing)await tap('#cancel-mic')
      await playback(false)
    }
  }

  // A pause left down on the physical deck must stop acquisition before
  // the first frame. Entering Help must never save that partial overwrite.
  async function practice(){
    await tap('#sample')
    await see('#cassette','示例')
    const original=await step('准备已有留言')
    await key('pause')
    await key('rec')
    await tap('#voice')
    await see('#recording span','暂停中')
    await wait(3500)
    const paused=await step('先暂停再授权')
    assert.equal(seconds(paused),0)
    assert(paused.recording&&paused.tracks.some(t=>t.state==='live'&&!t.enabled))
    await tap('#resume-voice')
    await page.waitForFunction(()=>parseFloat(document.querySelector('#playhead').style.width)>=5)
    await tap('#guide')
    await tap('#mic-check')
    await see('#test-state','准备试录')
    const cancelled=await step('帮助终止改录，打开试录不自动采集')
    assert(closed(cancelled)&&cancelled.tracks.length===1)
    await tap('#test-start')
    await page.waitForFunction(()=>parseFloat(document.querySelector('#test-length').textContent)>=1.2)
    assert(open(await step('独立试录')))
    await tap('#test-start')
    await see('#test-state','试录完成')
    const stopped=await step('停止试录')
    assert(closed(stopped)&&stopped.tracks.length===2)
    await el('#test-device').press('End')
    const deviceMatches=()=>page.evaluate(()=>{
      const choice=document.querySelector('#test-device')
      return choice.selectedIndex>0&&document.querySelector('#input-device').value===choice.value
    })
    assert(await deviceMatches(),'在试录里切换输入设备应立即同步到本局')
    await tap('#test-play')
    await see('#test-state','正在回听')
    assert((await monitor.playbacks()).some(clip=>clip.amplitude>.05&&clip.context==='running'))
    await tap('#test-close')
    await el('#sheet').waitFor({state:'hidden'})
    assert(await el('#input-device').evaluate(s=>s.selectedIndex>0),'关闭试录不应重置选中的输入')
    const after=await step('退出试录后仍可回听原留言')
    assert(!after.success&&!after.recording&&closed(after))
    assert.equal(after.tape,original.tape)
    assert.equal(after.progress,original.progress)
    await playback(false)
  }

  try{
    await prepare()
    if(kind==='native'){
      await permission(false)
      await tap('#voice')
      await el('#mic-info').waitFor()
      const denied=await step('浏览器拒绝麦克风，原地保留重试入口')
      assert(denied.choosing&&denied.error&&!denied.tracks.length)
      await shot('denied')
    }
    await permission(true)
    if(kind==='practice')await practice()
    else if(['silent','suspend','stalled-both'].includes(kind))await preserved()
    else await capture()
    log.passed=true
  }catch(e){
    log.errors.push(e.stack)
    log.last=await read().catch(()=>null)
    if(log.last)log.last.tracks=await monitor.inputs().catch(()=>[])
    await shot('failure').catch(()=>{})
    if(await el('#stop-voice').isVisible().catch(()=>false))await tap('#stop-voice').catch(()=>{})
    log.cleanup=await read().catch(()=>null)
    if(log.cleanup)log.cleanup.tracks=await monitor.inputs().catch(()=>[])
  }finally{
    await ctx.close()
    save(kind,log)
    console.log(kind,log.passed?'PASS':'FAIL',log.errors)
  }
}

const input=fixture(false),silence=fixture(true)
async function run(kind){
  const browser=await fakeBrowser(kind==='silent'?silence:input)
  try{await exercise(browser,kind)}finally{await browser.close()}
}
// 原生组没有注入脚本。故障组只改变指定 API，仍用真实 getUserMedia 取得合成流。
for(const pair of [['native','silent'],['worklet','direct'],['stalled-reader','stalled-both'],['suspend','practice']])
  await Promise.all(pair.map(run))
save('report',{base,runs})
if(runs.some(r=>!r.passed))process.exitCode=1
