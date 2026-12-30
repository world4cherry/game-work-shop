// 仓根执行 node reference-library/c-series/checks/radio.mjs http://127.0.0.1:4286/ .cache/c3-01
// 从玩家界面操作。实时 Web Audio 时钟，测试仅替换媒体输入、旁观音源与指针。
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'

const { chromium } = createRequire(new URL('../../../workshop/package.json', import.meta.url))('playwright')
const [base, destination] = process.argv.slice(2)
assert(process.argv.length === 4 && /^http:\/\/127\.0\.0\.1:\d+\/$/.test(base), '需要本地服务根地址和新的证据目录')
const out = resolve(destination)
mkdirSync(out)
const save = (name, obj) => writeFileSync(join(out,name+'.json'), JSON.stringify(obj,null,2), {flag:'wx'})
const runs = []
const programs = ['intro','weather','story','science','letter','sample']

function mediaProbe(denyFirst) {
  const tracks = [], sources = [], inputs = [], views = [], outputs = new WeakMap()
  let calls = 0
  // 不转调原始 getUserMedia。浏览器另有 --use-fake-device-for-media-stream 防护。
  Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async () => {
    ++calls
    if ((denyFirst && calls === 1)||calls===2) throw new DOMException('测试拒绝','NotAllowedError')
    const context = new AudioContext()
    const output = context.createMediaStreamDestination()
    const tone = context.createOscillator()
    tone.frequency.value = 630
    tone.connect(output)
    tone.start()
    await context.resume()
    const track = output.stream.getAudioTracks()[0]
    tracks.push(track)
    const stop = track.stop.bind(track)
    track.stop = () => {stop(); void context.close()}
    return output.stream
  }})
  addEventListener('pointerdown',e=>{
    const button=e.target.closest('button')
    const control=button?.dataset.tape||button?.dataset.key||button?.id
    const changing=document.querySelector('#cassette')?.textContent.includes('正在换带')
    inputs.push({device:e.pointerType,trusted:e.isTrusted,canvas:e.target.id==='world',
      x:e.clientX,y:e.clientY,control,changing,disabled:button?.disabled})
  },true)
  addEventListener('pointerup',e=>{
    const view=e.target.closest('[data-view]')?.dataset.view
    if (view&&e.isTrusted) views.push(view)
  },true)
  const connect = AudioNode.prototype.connect
  AudioNode.prototype.connect = function(to,...rest) {
    const result = connect.call(this,to,...rest)
    outputs.set(this,to)
    return result
  }
  const start = AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start = function(...args) {
    start.apply(this,args)
    const {buffer,context,loop} = this
    const from = context.currentTime
    const dest = outputs.get(this)
    const master = loop ? outputs.get(dest) : dest
    const channel = buffer.getChannelData(0)
    const first = Math.floor(channel.length / 3), end = first + Math.floor(channel.length / 3)
    let crossings = 0, square = 0
    for (let i=first; i<end; i++) {
      if (channel[i-1]<0 && channel[i]>=0) crossings++
      square += channel[i]**2
    }
    let ended
    this.addEventListener('ended',()=>{ended=context.currentTime},{once:true})
    sources.push(()=>({loop, duration:buffer.duration, offset:args[1]??0,
      elapsed:(ended??context.currentTime)-from, ended:ended!==undefined,
      level:dest?.gain?.value, volume:master?.gain?.value,
      rms:Math.sqrt(square/(end-first)), hz:crossings*buffer.sampleRate/(end-first)}))
  }
  window.mediaReport = () => ({calls,tracks:tracks.map(t=>t.readyState),sources:sources.map(read=>read()),inputs,views})
}

async function exercise(browser,touch) {
  const mode = touch?'touch':'mouse', id='c3-'+mode
  const viewport = touch?{width:390,height:844}:{width:1280,height:800}
  const log = {mode,viewport,steps:[],requests:[],errors:[],passed:false}
  runs.push(log)
  const ctx = await browser.newContext({viewport,deviceScaleFactor:1,hasTouch:touch,isMobile:touch})
  const page = await ctx.newPage()
  const cdp = await ctx.newCDPSession(page)
  page.setDefaultTimeout(8000)
  page.on('pageerror', e=>log.errors.push(e.message))
  page.on('response', r=>{if (r.status()>=400) log.errors.push(r.status()+' '+r.url())})
  await ctx.route('**/*',route=>{
    const url=route.request().url(), path=url.slice(base.length)
    log.requests.push(url)
    if (route.request().method()==='GET' && url.startsWith(base) &&
      (/^(?:|index\.html|player\.(?:js|css)|lessons\.json|models\/[0-9a-f]{64}\.glb)$/.test(path) ||
        programs.some(p=>path==='programs/'+p+'.mp3'))) return route.continue()
    log.errors.push('非白名单请求 '+url)
    return route.abort()
  })
  await page.addInitScript(mediaProbe,touch)
  const el = s=>page.locator(s)
  const canvas = el('canvas#world[data-ready="1"]')
  const media = ()=>page.evaluate(()=>window.mediaReport())
  const shot = name=>page.screenshot({path:join(out,id+'-'+name+'.png'),scale:'css',fullPage:true})
  const wait = (ms)=>page.waitForTimeout(ms)
  const settle = ()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
  const until = (fn,arg,timeout)=>page.waitForFunction(fn,arg,{timeout})
  const see = (s,text)=>until(([s,text])=>document.querySelector(s).textContent.includes(text),[s,text])
  const tap = async s=>{await (touch?el(s).tap():el(s).click()); await settle()}
  const key = k=>tap('[data-key='+k+']')
  const view = v=>tap('[data-view='+v+']')
  const at = (x,y)=>touch?page.touchscreen.tap(x,y):page.mouse.click(x,y)
  const finger = (type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
  const head = ()=>el('#playhead').evaluate(n=>parseFloat(n.style.width))
  const rewound = async (testPause=false)=>{
    await key('rew')
    if (testPause) await pauseWind('倒带')
    await until(()=>document.querySelector('#playhead').style.width==='0%')
    assert.equal(await el('#signal-badge').textContent(),'TAPE')
  }
  const end = ()=>until(()=>document.querySelector('#playhead').style.width==='100%')
  const source = async n=>{
    await tap('[data-source="'+n+'"]')
    await el('[data-source="'+n+'"][aria-pressed=true]').waitFor()
  }
  const activeTape = async ()=> (await media()).sources.filter(s=>!s.loop && !s.ended).at(-1)
  async function pauseWind(name) {
    await key('pause')
    await see('#signal-badge','PAUSE')
    const cursor=await head()
    assert(cursor>0&&cursor<100)
    await wait(500)
    assert.equal(await head(),cursor)
    await check(name+'可暂停',0)
    await key('pause')
  }
  async function check(name,steps) {
    const info = await page.evaluate(()=>{
      const text = id=>document.querySelector(id).textContent
      return {done:[...document.querySelectorAll('[data-task].done')].map(e=>Number(e.dataset.task)),
        success:!document.querySelector('#success').hidden, advice:text('#advice'), text:text('#transcript'),
        badge:text('#signal-badge'), tape:text('#cassette'), counter:text('#counter'), notice:text('#notice'),
        progress:document.querySelector('#playhead').style.width}
    })
    const {calls,tracks,sources} = await media()
    log.steps.push({name,...info,calls,tracks,playing:sources.filter(s=>!s.ended)})
    assert.deepEqual(info.done,[0,1,2].slice(0,steps),name)
    assert.equal(info.success,steps===3,name)
    assert.deepEqual(log.errors,[])
    return info
  }
  // 原生滑条按可用轨长点击。不同浏览器滑块宽度有差异，根据实显值校正点击点。
  async function adjust(id,value,tolerance=0) {
    const knob = el('#'+id)
    await knob.scrollIntoViewIfNeeded()
    const {x,y,width,height} = await knob.boundingBox()
    const [min,max] = await knob.evaluate(n=>[+n.min,+n.max])
    const scale = (width-16)/(max-min)
    let px = x+8+(value-min)*scale
    for (let n=0;n<5;n++) {
      await at(px,y+height/2)
      await settle()
      const v = Number(await knob.inputValue())
      if (Math.abs(v-value)<=tolerance) return
      px += (value-v)*scale
    }
    assert.fail(id+' 滑条未能调至 '+value+'，实际 '+await knob.inputValue())
  }
  // 点击禁用中的控件要直接落指。locator.click 会等到换带完毕才操作。
  async function insert(target,act) {
    const intro=target==='intro'
    const points=await page.evaluate(other=>[other,'#door','[data-key=play]'].map(selector=>{
      const r=document.querySelector(selector).getBoundingClientRect()
      return {x:r.x+r.width/2,y:r.y+r.height/2}
    }),intro?'[data-tape=message]':'[data-tape=intro]')
    const before=await media()
    await act()
    await see('#cassette','正在换带')
    for (const {x,y} of points) {
      assert(y>0&&y<viewport.height)
      await at(x,y)
    }
    const after=await media()
    const actions=after.inputs.slice(before.inputs.length+1)
    assert.deepEqual(actions.map(a=>a.control),[intro?'message':'intro','door','play'])
    assert(actions.every(a=>a.changing),'连点应发生在磁带移动中')
    assert(actions[0].disabled && actions[1].disabled)
    await see('#cassette',intro?'预告带':'空白留言带')
    const result=await check('就位前连点换带、合仓与播放',intro?0:2)
    assert(result.tape.includes('仓门打开'))
    assert.equal(result.badge,'TAPE')
    assert.equal((await media()).sources.length,before.sources.length)
    assert.equal(await el('[data-tape='+target+']').getAttribute('aria-pressed'),'true')
  }
  async function preview() {
    await canvas.waitFor({timeout:30000})
    assert.equal((await check('空仓开局',0)).tape,'未装带')
    assert.equal((await media()).calls,0)
    await key('play')
    await see('#notice','放入磁带')
    await tap('[data-tape=intro]')
    await see('#notice','先拉开')
    assert.equal((await check('空仓不能播放，关仓不能换带',0)).tape,'未装带')
    await tap('#door')
    await see('#cassette','仓门打开')
    await view('tapes')
    await canvas.scrollIntoViewIfNeeded()
    const tape = await canvas.boundingBox()
    const scale = Math.min(tape.width/3.69,tape.height/2.04)
    await shot('table')
    await insert('intro',()=>at(tape.x+tape.width/2-.84*scale,tape.y+tape.height/2+.16*scale))
    await key('play')
    await see('#notice','合严')
    await tap('#door')
    await see('#advice','播放键')
    await key('rec')
    await see('#notice','只读')
    assert(!await el('.choice').isVisible())
    assert.equal((await media()).calls,0)
    await check('实物预告带入仓，开仓不走带，合仓防写',0)

    await view('keys')
    await canvas.scrollIntoViewIfNeeded()
    await shot('keys')
    const box = await canvas.boundingBox()
    const size = Math.min(box.width/1.24,box.height/.94)
    // 按键近景中，中心线在第 3 与第 4 键之间。点中线右侧半个键距。
    const x=box.x+box.width/2+.088*size, y=box.y+box.height/2+.025*size
    if (touch) await finger('touchStart',[{x,y}])
    else {await page.mouse.move(x,y);await page.mouse.down()}
    await wait(350)
    assert.equal(await head(),0)
    assert.equal((await media()).sources.length,0)
    await check('按住实体播放键尚未开始',0)
    if (touch) await finger('touchEnd',[])
    else await page.mouse.up()
    await see('#signal-badge','PLAY')
    await see('#transcript','预告带')
    await until(()=>parseFloat(document.querySelector('#playhead').style.width)>5)
    await key('pause')
    await see('#signal-badge','PAUSE')
    const frozen = await head()
    await wait(500)
    assert.equal(await head(),frozen)
    assert(!await activeTape())
    await check('暂停冻结音源与带位',0)
    await key('pause')
    await see('#signal-badge','PLAY')
    assert((await activeTape()).offset>0)
    await key('ff')
    await pauseWind('快进')
    await end()
    assert(!await activeTape())
    await check('快进越过预告中的频率',0)
    await rewound(true)
    await view('wide')
    await key('play')
    await see('#transcript','87.6')
    await check('只显示频率字幕还未听完整句',0)
    await shot('intro')
    await view('keys')
    await canvas.scrollIntoViewIfNeeded()
    const keys=await canvas.boundingBox()
    const unit=Math.min(keys.width/1.24,keys.height/.94)
    const rec={x:keys.x+keys.width/2-.264*unit,y:keys.y+keys.height/2+.025*unit}
    if (touch) await finger('touchStart',[rec])
    else {await page.mouse.move(rec.x,rec.y);await page.mouse.down()}
    await el('[data-task="0"].done').waitFor()
    assert((await activeTape()).elapsed>=6)
    await check('真实时钟听过频率线索',1)
    await end()
    assert.equal(await el('[data-key=play]').getAttribute('aria-pressed'),'true')
    const away={x:keys.x+40,y:keys.y+40}
    if (touch) {await finger('touchMove',[away]);await finger('touchEnd',[])}
    else {await page.mouse.move(away.x,away.y);await page.mouse.up()}
    await el('[data-key=play][aria-pressed=false]').waitFor()
    assert.equal(await el('[data-key=rec]').getAttribute('aria-pressed'),'false')
    assert(!await el('.choice').isVisible())
    await check('到尾时按住录音键，移开后自动释键',1)
    if (touch) await wait(500)
    await view('wide')
  }

  async function camera() {
    await el('#notice').waitFor({state:'hidden'})
    await canvas.scrollIntoViewIfNeeded()
    const position = await head()
    const frame = async name => {
      const png = await canvas.screenshot({path:join(out,id+'-'+name+'.png')})
      return page.evaluate(async png => {
        const image = new Image()
        image.src='data:image/png;base64,'+png
        await image.decode()
        const c = document.createElement('canvas').getContext('2d')
        const {width:w,height:h}=image
        c.drawImage(image,.2*w,.2*h,.6*w,.6*h,0,0,60,36)
        return Array.from(c.getImageData(0,0,60,36).data)
      },png.toString('base64'))
    }
    function change(a,b) {
      let count=0
      for (let i=0;i<a.length;i+=4)
        if ([0,1,2].some(k=>Math.abs(a[i+k]-b[i+k])>15)) count++
      return count/(a.length/4)
    }
    const start=await frame('wide')
    const r = await canvas.boundingBox()
    const x=r.x+.12*r.width, y=r.y+.12*r.height
    if (touch) {
      await finger('touchStart',[{x,y}])
      await finger('touchMove',[{x:x+60,y:y+20}])
      await finger('touchEnd',[])
    } else {
      await page.mouse.move(x,y)
      await page.mouse.down()
      await page.mouse.move(x+60,y+20,{steps:4})
      await page.mouse.up()
    }
    await settle()
    const angle=await frame('orbit')
    if (touch) {
      await finger('touchStart',[{x,y,id:1},{x:x+70,y,id:2}])
      await finger('touchMove',[{x,y,id:1},{x:x+90,y,id:2}])
      await finger('touchEnd',[])
    } else await page.mouse.wheel(0,-150)
    await settle()
    const near=await frame('zoom')
    // 触控镜头按钮在 pointerup 时触发，浏览器不一定补发 click。分别检查抬手和还原画面。
    const before = (await media()).views.length
    await view('wide')
    await until(before=>window.mediaReport().views.length>before,before)
    await wait(450)
    const back=await frame('restored')
    log.camera={rotate:change(start,angle),zoom:change(angle,near),restore:change(start,back)}
    assert(log.camera.rotate>.05 && log.camera.zoom>.05 && log.camera.restore<.01,'镜头未按预期变化或还原')
    assert.equal(await head(),position)
    await check('转镜、缩放与全景还原保留进度',1)
  }
  async function radio() {
    await source(0)
    await el('#line-note').waitFor()
    await source(1)
    await adjust('tuning',87.6)
    await see('#advice','天线')
    await check('频率正确但天线放倒',1)
    await adjust('tuning',76,.1)
    await adjust('antenna',90,2)
    await see('#transcript','沙沙')
    const loops = async ()=> (await media()).sources.filter(s=>s.loop&&!s.ended&&s.level>.01)
    await wait(220)
    assert((await loops()).some(s=>s.duration===2&&s.rms>.01))
    await check('偏频输出杂音',1)
    for (const [freq,name] of [[78.5,'小镇气象台'],[82.3,'故事角'],[85,'科学小问题'],[87.6,'声音来信']]) {
      await adjust('tuning',freq)
      await see('#station-name',name)
      await see('#transcript',name)
      await wait(150)
      assert((await loops()).some(s=>s.duration>7&&s.level>.9&&s.rms>.01))
      await check('调至 '+freq+' '+name,1)
    }
    await adjust('tuning',90,.1)
    await see('#transcript','沙沙')
    await check('短暂经过目标台',1)
    await adjust('tuning',87.6)
    await see('#station-name','声音来信')
    await adjust('volume',24,2)
    const volume = async ()=> (await loops()).find(s=>s.duration>7).volume
    await wait(120)
    const low = await volume()
    assert(low>0 && low<.3)
    await tap('#sound')
    assert.equal(await el('#sound').getAttribute('aria-label'),'开启声音')
    await wait(120)
    assert(await volume()<.001)
    await tap('#sound')
    await adjust('volume',70,2)
    await wait(120)
    assert(await volume()>2*low)
    await view('wide')
    await see('#transcript','明天的自己')
    await check('已听到提问开头未听完整',1)
    await shot('radio')
    await el('[data-task="1"].done').waitFor({timeout:20000})
    await check('完整收到主持人的问题',2)
    await source(2)
    await tap('#door')
    await see('#cassette','仓门打开')
    await insert('message',()=>touch?el('[data-tape=message]').tap():el('[data-tape=message]').click())
    await tap('#door')
    await see('#advice','红圈')
    await key('play')
    await see('#notice','还是空的')
    await check('空白留言带不能回听',2)
  }
  async function record() {
    await adjust('mic',75,2)
    await key('rec')
    await el('#voice').waitFor()
    await el('.choice:focus').waitFor()
    if (!touch) {
      await page.keyboard.press('Tab')
      await el('#voice:focus').waitFor()
    }
    assert.equal((await media()).calls,0)
    await check('联动按键不代表已经录音',2)
    if (touch) await tap('#voice')
    else await page.keyboard.press('Enter')
    if (touch) {
      await see('#mic-info','不可用')
      assert.equal((await media()).calls,1)
      await check('拒绝录音后保留示例入口',2)
      await shot('permission-denied')
      await tap('#sample')
      await see('#cassette','示例')
    } else {
      await until(()=>document.querySelector('meter').value>.2)
      await el('#stop-voice:focus').waitFor()
      await key('pause')
      await see('#recording span','暂停中')
      const text=await el('#recording span').textContent()
      await wait(450)
      assert.equal(await el('#recording span').textContent(),text)
      await key('pause')
      await see('#recording span','录制中')
      await shot('recording')
      await until(()=>parseFloat(document.querySelector('#recording span').textContent.split(' ')[1])>=3)
      await tap('#stop-voice')
      await see('#cassette','本局录音')
      assert.deepEqual((await media()).tracks,['ended'])
    }
    await end()
    await check('录制后停在带尾',2)
    await key('play')
    await see('#notice','先倒带')
    assert(!await activeTape())
    await check('未倒带直接播放',2)
    await rewound()
    await key('play')
    await see('#signal-badge','PLAY')
    await wait(400)
    await key('ff')
    await end()
    assert(!await activeTape())
    await check('回放中快进到尾',2)
    await rewound()
    await key('play')
    await see('#signal-badge','PLAY')
    await wait(350)
    const clip=await activeTape()
    assert(clip.elapsed>.25 && clip.offset===0 && clip.rms>.01)
    if (touch) assert(clip.duration>5 && clip.duration<6)
    else assert(Math.abs(clip.hz-630)<15,'未听到虚拟输入的 630 Hz 音调')
    await key('stop')
    await see('#signal-badge','TAPE')
    const stopped = await head()
    assert(stopped>0&&stopped<100)
    await check('回放停在中途',2)
    await key('play')
    await see('#signal-badge','PLAY')
    const resumed = await activeTape()
    assert(Math.abs(resumed.offset/clip.duration*100-stopped)<1)
    await el('#success').waitFor()
    const last=(await media()).sources.at(-1)
    assert(last.elapsed+last.offset>=clip.duration-.06)
    await check('继续播放到真实音轨结束',3)
    await shot('success')
  }
  async function overwrite() {
    const previous = await el('#cassette').textContent()
    await key('rec')
    await tap('#cancel-mic')
    await el('[data-key=rec]:focus').waitFor()
    assert.equal((await check('取消重录保留原通关记录',3)).tape,previous)
    assert.equal((await media()).calls,1)
    await key('rec')
    await tap('#voice')
    await see('#mic-info','不可用')
    await tap('#cancel-mic')
    assert.equal((await check('重录被拒保留原通关记录',3)).tape,previous)
    assert.equal((await media()).calls,2)
    assert.equal(await head(),100)
    await key('rec')
    if (touch) {
      await tap('#voice')
      await until(()=>document.querySelector('meter').value>.2)
      await until(()=>parseFloat(document.querySelector('#recording span').textContent.split(' ')[1])>=2)
      await tap('#stop-voice')
      await see('#cassette','本局录音')
    } else {
      await tap('#sample')
      await see('#cassette','示例')
    }
    const next=await check('替换成功，需再听新留言',2)
    assert.notEqual(next.tape,previous)
    await shot('overwritten')
    await key('play')
    await see('#notice','先倒带')
    assert(!await activeTape())
    await check('新留言未倒带不能重获成功',2)
    await rewound()
    await key('play')
    await see('#signal-badge','PLAY')
    await wait(300)
    const current=await activeTape()
    if (touch) assert(Math.abs(current.hz-630)<15 && current.rms>.01)
    else assert(current.duration>5&&current.duration<6)
    await check('正在回听新内容',2)
    await el('#success').waitFor()
    const last=(await media()).sources.at(-1)
    assert(last.elapsed>=current.duration-.06)
    await check('真实回听新内容结束',3)
    await shot('replayed')
  }
  try {
    await page.goto(base+'#c3')
    await preview()
    await camera()
    await radio()
    await record()
    await overwrite()
    await key('rec')
    await tap('#voice')
    await until(()=>document.querySelector('meter').value>.2)
    assert.deepEqual((await media()).tracks.at(-1),'live')
    if (touch) {
      await tap('.lesson .brand')
      await el('.home').waitFor()
      await until(()=>location.hash===''&&!document.querySelector('#world'))
      await tap('.home a[href="#c3"]')
    } else await tap('#reset')
    await canvas.waitFor({timeout:30000})
    assert.equal((await check(touch?'离开关卡后重进':'录音中重开关卡',0)).tape,'未装带')
    assert(!await el('#recording').isVisible())
    await tap('#door')
    await tap('[data-tape=message]')
    await see('#cassette','空白留言带')
    await check('本局留言已清除',0)
    log.media = await media()
    assert.equal(log.media.calls,touch?4:3)
    assert(log.media.tracks.length && log.media.tracks.every(s=>s==='ended'))
    assert(log.media.inputs.filter(p=>p.canvas).length>=2)
    assert(log.media.inputs.every(p=>p.trusted&&p.device===mode))
    for (const p of programs) assert(log.requests.includes(base+'programs/'+p+'.mp3'))
    assert.deepEqual(log.errors,[])
    log.passed=true
  } catch (e) {
    log.failure=e.stack
    log.media=await media().catch(()=>null)
    await shot('failure').catch(()=>{})
    console.error(id,log.failure)
  } finally {
    save(id,log)
    await ctx.close()
  }
  console.log(id,log.passed?'PASS':'FAIL',log.steps.length)
}

const browser = await chromium.launch({channel:'msedge',headless:true,
  args:['--mute-audio','--use-fake-device-for-media-stream','--deny-permission-prompts']})
try {
  for (const touch of [false,true]) await exercise(browser,touch)
} finally {
  save('report',{base,browser:browser.version(),runs})
  await browser.close()
}
if (runs.some(r=>!r.passed)) process.exitCode=1
