// node reference-library/c-series/checks/source-switch.mjs http://127.0.0.1:4286/ .cache/source-01
// 独立玩家验收。只操作机身和面板。音频使用真实时钟，麦克风只返回本机虚拟信号。
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'

const { chromium } = createRequire(new URL('../../../workshop/package.json',import.meta.url))('playwright')
const [base,folder] = process.argv.slice(2)
assert(process.argv.length===4 && /^http:\/\/127\.0\.0\.1:\d+\/$/.test(base),'需要本机地址和新建证据目录')
const out=resolve(folder)
mkdirSync(out)
const save=(name,data)=>writeFileSync(join(out,name+'.json'),JSON.stringify(data,null,2),{flag:'wx'})
const runs=[], names=['LINE IN','RADIO','TAPE']
const resources=/^(?:|index\.html|player\.(?:js|css)|lessons\.json|models\/[0-9a-f]{64}\.glb|programs\/(?:intro|sample|weather|story|science|letter)\.mp3)$/

function observe() {
  const tracks=[],voices=[],events=[],sizes=[]
  Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{
    const audio=new AudioContext()
    const tone=audio.createOscillator(),output=audio.createMediaStreamDestination()
    tone.frequency.value=415
    tone.connect(output)
    tone.start()
    await audio.resume()
    const track=output.stream.getAudioTracks()[0],stop=track.stop.bind(track)
    track.stop=()=>{stop();void audio.close()}
    tracks.push(track)
    return output.stream
  }})
  const start=AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start=function(...args){
    start.apply(this,args)
    const {context,loop,buffer}=this,from=context.currentTime
    const item={loop,start:from,duration:buffer.duration,offset:args[1]??0,end:null}
    voices.push(item)
    this.addEventListener('ended',()=>{item.end=context.currentTime},{once:true})
  }
  for (const kind of ['pointerdown','pointerup','pointercancel','lostpointercapture']) {
    window.addEventListener(kind,e=>{
      if (e.target.id==='world') events.push({kind,device:e.pointerType,trusted:e.isTrusted,x:e.clientX,y:e.clientY})
    },true)
  }
  const el=s=>document.querySelector(s)
  const shown=s=>!!el(s)?.getClientRects().length
  const values=s=>Array.from(document.querySelectorAll(s),b=>+b.dataset.source)
  const text=s=>el(s)?.textContent??''
  window.switchProbe={
    watch(){new ResizeObserver(entries=>{
      for(const {contentRect:r} of entries) sizes.push([r.width,r.height])
    }).observe(el('#world'))},
    report:()=>({events,sizes,voices,tracks:tracks.map(t=>t.readyState)}),
    state(){
      const rect=el('#world').getBoundingClientRect()
      const live=voices.filter(s=>s.end===null)
      return {
        selected:values('[data-source][aria-pressed=true]'),candidate:values('[data-source].candidate'),
        preview:shown('#source-preview')?text('#source-preview'):'',disabled:values('[data-source]:disabled'),
        visible:['#line-note','#frequency','#tape-slots'].map(shown),choosing:shown('.choice'),
        badge:text('#signal-badge'),
        advice:text('#advice'),caption:text('#transcript'),cassette:text('#cassette'),
        position:parseFloat(el('#playhead').style.width),steps:document.querySelectorAll('[data-task].done').length,
        keys:Array.from(document.querySelectorAll('[data-key][aria-pressed=true]'),e=>e.dataset.key),
        world:[rect.x,rect.y+scrollY,rect.width,rect.height],sizes:sizes.length,scroll:scrollY,
        buttonY:el('[data-source="2"]').getBoundingClientRect().y,
        lever:parseFloat(el('[data-anchor=source]').style.top),
        overflow:document.documentElement.scrollWidth-innerWidth,
        started:voices.length,radio:live.filter(s=>s.loop).length,tape:live.filter(s=>!s.loop).length,
        tracks:tracks.map(t=>t.readyState)
      }
    }
  }
}

async function exercise(browser,touch,compact) {
  const mode=touch?'touch':'mouse'
  const profile=compact?'compact-'+compact.width:mode
  // 桌面使用能暴露「插入绿色带后多出麦克风滑块」的高度。
  const viewport=compact??(touch?{width:390,height:844}:{width:1280,height:720})
  const log={profile,mode,viewport,actions:[],errors:[],requests:[],passed:false}
  runs.push(log)
  const page=await browser.newPage({viewport,isMobile:touch,hasTouch:touch,deviceScaleFactor:1,permissions:[]})
  const cdp=await page.context().newCDPSession(page)
  page.setDefaultTimeout(6500)
  page.on('pageerror',e=>log.errors.push(e.message))
  page.on('response',r=>{if (r.status()>=400) log.errors.push(r.status()+' '+r.url())})
  await page.route('**/*',route=>{
    const req=route.request(),url=req.url()
    log.requests.push(url)
    if(req.method()==='GET' && url.startsWith(base) && resources.test(url.slice(base.length))) return route.continue()
    log.errors.push('非本机白名单请求 '+url)
    return route.abort()
  })
  await page.addInitScript(observe)
  const el=s=>page.locator(s),canvas=el('#world[data-ready="1"]')
  const wait=ms=>page.waitForTimeout(ms)
  const settle=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
  const state=()=>page.evaluate(()=>window.switchProbe.state())
  const info=()=>page.evaluate(()=>window.switchProbe.report())
  const tap=async s=>{await(touch?el(s).tap():el(s).click());await settle()}
  const key=k=>tap('[data-key='+k+']')
  const shot=name=>page.screenshot({path:join(out,profile+'-'+name+'.png'),scale:'css'})
  const see=(s,text)=>page.waitForFunction(([s,t])=>document.querySelector(s).textContent.includes(t),[s,text])
  const finger=(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:x?[{x,y}]:[]})
  const check=(ok,why)=>{if(!ok)log.errors.push(why)}
  const one=(a,n)=>a.length===1&&a[0]===n
  const sameFrame=(a,b)=>a.world.every((v,i)=>Math.abs(v-b.world[i])<=1)
  // 选择录音方式时，选择组临时占用磁带面板的位置，保持 TAPE 档。
  const selected=(s,n)=>one(s.selected,n)&&s.visible.every((v,i)=>v===(i===n&&!s.choosing))&&(!s.choosing||n===2)
  function committed(s,target,name) {
    check(selected(s,target),name+' 面板档位不一致')
    check(!s.candidate.length&&!s.preview,name+' 已松手仍在预览')
    check(s.overflow<=1,name+' 页面横向溢出')
    if(target===1) check(s.badge.startsWith('FM')&&s.radio>0&&!s.tape,name+' FM 信号或播放源不符')
    if(target===0) {
      check(s.badge==='LINE IN'&&!s.radio&&!s.tape,name+' LINE IN 应无声音')
      check(/未接|未连|没有接|无输入|外部|无信号/.test(s.caption)&&!s.caption.includes('带'),
        name+' LINE IN 字幕未说明无外部信号')
    }
    if(target===2) check(!s.radio&&!s.badge.startsWith('FM')&&s.badge!=='LINE IN',name+' 仍在输出其他音源')
  }

  async function panel(target) {
    const before=await state()
    const name='面板 '+names[before.selected[0]]+' → '+names[target]
    await tap('[data-source="'+target+'"]')
    await wait(230)
    const after=await state()
    log.actions.push({name,before,after})
    committed(after,target,name)
    check(sameFrame(before,after),name+' 切档改变舞台位置或大小')
    if(!one(before.selected,target))
      check((after.lever-before.lever)*Math.sign(target-before.selected[0])>=5,name+' 机身拨片没有同步移动')
    return after
  }

  // 近景中按 1.45 × 1.04 取景跨度换算三条机身标线。过程中继续使用起手时的投影。
  async function drag(from,to,kind='commit',picture='') {
    await canvas.scrollIntoViewIfNeeded()
    await settle()
    const before=await state()
    const name=kind+' '+names[from]+' → '+names[to]
    const r=await canvas.boundingBox(),k=Math.min(r.width/1.45,r.height/1.04)
    const x=r.x+r.width/2+.002*k,y=d=>r.y+r.height/2+d*k
    const start=[-.092,-.013,.062][from],end=[-.112,-.012,.112][to]
    const held=[]
    if(touch)await finger('touchStart',x,y(start))
    else {await page.mouse.move(x,y(start));await page.mouse.down()}
    for(let i=1;i<=8;i++) {
      const pos=y(start+(end-start)*i/8)
      if(touch)await finger('touchMove',x,pos)
      else await page.mouse.move(x,pos)
      await wait(65)
      await settle()
      held.push(await state())
      if(i===4&&picture) await shot(picture+'-held')
    }
    if(kind==='cancel'&&touch)await finger('touchCancel')
    else if(kind==='cancel'){
      await page.setViewportSize({...viewport,width:viewport.width-16})
      await settle()
      await page.mouse.up()
      await page.setViewportSize(viewport)
    }else if(touch)await finger('touchEnd')
    else await page.mouse.up()
    await wait(230)
    const after=await state()
    log.actions.push({name,before,held,after})
    if (picture)await shot(picture+'-after')
    check(held.every(s=>sameFrame(s,before)&&s.sizes===before.sizes&&Math.abs(s.scroll-before.scroll)<=1),
      name+' 抓住拨片时舞台变化')
    check(held.every(s=>selected(s,from)&&s.choosing===before.choosing),name+' 未松手已切换面板')
    check(held.every(s=>s.started===before.started&&s.radio===before.radio&&s.tape===before.tape),
      name+' 未松手就切断原音源或启动其他音源')
    const last=held.at(-1)
    if(kind==='locked')check(!last.preview&&!last.candidate.length,name+' 录音锁定时出现档位预览')
    else {
      check(one(last.candidate,to)&&last.preview.includes(names[to]),name+' 未显示候选档')
      if(Math.abs(from-to)===2)check(held.some(s=>one(s.candidate,1)),name+' 跨两档没有中间档反馈')
      const direction=Math.sign(to-from)
      check((last.lever-before.lever)*direction>=5,name+' 机身拨片未随手移动')
      if(kind==='cancel')check(Math.abs(after.lever-before.lever)<=1,name+' 取消未返回原档')
      else check((after.lever-before.lever)*direction>=5,name+' 拨片没有保持在目标档')
    }
    committed(after,kind==='commit'?to:from,name)
    check(sameFrame(before,after),name+' 松手后舞台跳动')
    return after
  }
  async function swap(id) {
    if(!(await state()).cassette.includes('仓门打开'))await tap('#door')
    await see('#cassette','仓门打开')
    await tap('[data-tape='+id+']')
    await see('#cassette',id==='message'?'空白留言带':'预告带')
    await tap('#door')
    await page.waitForFunction(()=>!document.querySelector('#cassette').textContent.includes('仓门'))
  }
  async function adjust(id,value,epsilon) {
    const n=el('#'+id)
    await n.scrollIntoViewIfNeeded()
    const box=await n.boundingBox()
    const [min,max]=await n.evaluate(node=>[+node.min,+node.max])
    const step=(box.width-16)/(max-min)
    let x=box.x+8+(value-min)*step
    for(let i=0;i<5;i++){
      const y=box.y+box.height/2
      await (touch?page.touchscreen.tap(x,y):page.mouse.click(x,y))
      await settle()
      const seen=Number(await n.inputValue())
      if(Math.abs(seen-value)<=epsilon)return
      x+=(value-seen)*step
    }
    assert.fail('未能调节 '+id)
  }
  const rew=async()=>{
    await key('rew')
    await page.waitForFunction(()=>document.querySelector('#playhead').style.width==='0%')
  }
  async function roundtrip(name,to) {
    const away=await panel(to)
    check(!away.keys.some(k=>['play','rec','ff','rew'].includes(k)),name+' 切离未退键')
    await wait(320)
    const back=await panel(2)
    check(!back.tape && back.position===away.position && !back.keys.some(k=>['play','rec','ff','rew'].includes(k)),
      name+' 回切自行启动或改变带位')
    return back
  }
  async function modes() {
    await swap('message')
    await tap('[data-view=source]')
    await shot('green')
    if(touch)for(const id of [0,1]){
      await el('#credit').scrollIntoViewIfNeeded()
      await wait(200)
      const bottom=await state()
      check(bottom.scroll>0&&bottom.buttonY>0&&bottom.buttonY<viewport.height-30,'滚动后未露出选档行')
      if(id===0)await shot('bottom-tape')
      const switched=await panel(id)
      await shot('bottom-'+id)
      const back=await panel(2)
      check([switched,back].every(s=>Math.abs(s.buttonY-bottom.buttonY)<=1&&Math.abs(s.scroll-bottom.scroll)<=1),
        '滚动到底部时切 '+names[id]+' 选档行跳动')
    }
    if(compact){
      await drag(2,0,'commit','cross-2')
      await drag(0,2,'commit','cross-0')
      return
    }
    for(const id of [1,0,2,0,1,2])await panel(id)
    for(const [from,to] of [[2,0],[0,2],[2,1],[1,0],[0,1],[1,2]]) {
      const result=await drag(from,to,'commit',Math.abs(from-to)===2?'cross-'+from:'')
      // 首败仍记录，再由玩家按钮还原到下一场景需要的起点。
      if(!one(result.selected,to))await panel(to)
    }
    await tap('#door')
    await see('#cassette','仓门打开')
    const open=await roundtrip('开仓',0)
    check(open.cassette.includes('仓门打开')&&open.cassette.includes('留言带'),'开仓切源丢失磁带或意外关仓')
    await swap('intro')
  }
  async function play() {
    await key('play')
    await see('#signal-badge','PLAY')
    const cancelled=await drag(2,1,'cancel')
    check(cancelled.tape===1&&cancelled.badge==='PLAY'&&!cancelled.radio,'取消拨档没有恢复原播放')
    const away=await drag(2,1,'commit','playing')
    check(!away.tape&&!away.keys.includes('play')&&away.position>0&&away.position<100,'播放切出后仍在走带')
    if(!one(away.selected,1))await panel(1)
    const off=await state()
    const back=await panel(2)
    check(back.position===off.position&&!back.tape&&!back.keys.includes('play'),'回切 TAPE 应保留带位且停带')
    await key('play')
    await see('#signal-badge','PLAY')
    const resumed=(await info()).voices.at(-1)
    check(!resumed.loop&&Math.abs(resumed.offset/resumed.duration*100-back.position)<1,'回切后未从原带位续播')
    await key('pause')
    await see('#signal-badge','PAUSE')
    const paused=await roundtrip('暂停',1)
    check(paused.keys.includes('pause')&&paused.badge==='PAUSE'&&paused.advice.includes('暂停'),'独立 PAUSE 未保持或无提示')
    await key('pause')
    await key('ff')
    await see('#signal-badge','FF')
    const halted=await roundtrip('快进',0)
    check(halted.badge==='TAPE'&&halted.position>paused.position,'快进未停止或带位错误')
    await rew()
    await key('play')
    await el('[data-task="0"].done').waitFor({timeout:12000})
    await panel(1)
    await adjust('tuning',87.6,0)
    await adjust('antenna',90,2)
    await see('#station-name','声音来信')
    await el('[data-task="1"].done').waitFor({timeout:22000})
    await panel(2)
  }
  async function record() {
    await swap('message')
    await key('rec')
    await el('.choice').waitFor()
    const prompt=await state()
    check(prompt.disabled.length===3&&prompt.tracks.length===0,'选择留言前未锁档或提前开麦')
    const kept=await drag(2,1,'locked')
    check(kept.tracks.length===0&&await el('.choice').isVisible(),'握住锁定拨片触发了设备或退出选择')
    await tap('#voice')
    await page.waitForFunction(()=>document.querySelector('meter').value>.1)
    const live=await drag(2,0,'locked','recording')
    check(live.disabled.length===3&&live.tracks[0]==='live'&&live.badge==='REC'&&!live.tape&&!live.radio,
      '录音中误切档、误停或播放其他音源')
    await tap('#stop-voice')
    await see('#cassette','本局录音')
    check((await state()).tracks[0]==='ended','停止后仍占用虚拟设备')
    const after=await roundtrip('停止录音',0)
    check(after.cassette.includes('本局录音')&&after.position===100,'切档丢失录音或带尾')
    await rew()
    await key('play')
    await el('#success').waitFor({timeout:12000})
    const done=await state()
    check(done.steps===3&&done.position===100&&done.tracks.length===1,'回听录音未完成或重复开麦')
    log.actions.push({name:'停止后允许换档、倒带与回听',after:done})
    await shot('complete')
  }
  try {
    await page.goto(base+'#c3')
    await canvas.waitFor({timeout:30000})
    await page.evaluate(()=>window.switchProbe.watch())
    await modes()
    if(!compact) {
      await play()
      await record()
    }
    log.media=await info()
    check(log.media.events.length>0&&log.media.events.every(e=>e.trusted&&e.device===mode),'输入来源异常')
    log.passed=!log.errors.length
  }catch(e){
    log.errors.push(e.stack)
    log.media=await info().catch(()=>null)
    await shot('failure').catch(()=>{})
  }finally{
    save(profile,log)
    console.log(profile,log.passed?'PASS':'FAIL',log.actions.length,log.errors)
    await page.close()
  }
}

const browser=await chromium.launch({channel:'msedge',headless:true,
  args:['--mute-audio','--use-fake-device-for-media-stream','--deny-permission-prompts']})
try{
  for(const viewport of [{width:320,height:568},{width:360,height:640}])await exercise(browser,true,viewport)
  for(const touch of [false,true])await exercise(browser,touch)
}finally{
  save('report',{base,browser:browser.version(),runs})
  await browser.close()
}
if(runs.some(r=>!r.passed))process.exitCode=1
