// 仓根执行 node reference-library/c-series/checks/physical.mjs http://127.0.0.1:4286/ .cache/c3-parts-01
// 每种输入直接在机身上拖动 12 次。只借面板装一盘空白带，使 MIC FADER 的读数可见。
import assert from 'node:assert/strict'
import {mkdirSync, writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {join, resolve} from 'node:path'

const {chromium} = createRequire(new URL('../../../workshop/package.json',import.meta.url))('playwright')
const [base, destination] = process.argv.slice(2)
assert(process.argv.length===4 && /^http:\/\/127\.0\.0\.1:\d{1,5}\/$/.test(base) &&
  Number(new URL(base).port)>=1024 && destination, '需要 127.0.0.1 本地服务根地址和新的证据目录')
const allowed = /^(?:|index\.html|player\.(js|css)|lessons\.json|models\/[0-9a-f]{64}\.glb|programs\/(intro|weather|story|science|letter|sample)\.mp3)$/
const out = resolve(destination)
mkdirSync(out)
const save = (name,data) => writeFileSync(join(out,name+'.json'),JSON.stringify(data,null,2),{flag:'wx'})

// 验收依据是旋钮标尺、通道与实际输出。未听预告，机身操作不应推进任务。
const audible = 1e-4, silent = 1e-5
const speech = ['欢迎收听声音来信','如果能给明天的自己留一句话','你想说些什么']
const expected = {
  doorOpen:s=>s.cassette.startsWith('仓门打开') && s.door==='合仓',
  message:s=>s.cassette.includes('留言带') && s.micVisible && s.mic===65,
  doorClose:s=>!s.cassette.includes('仓门') && s.cassette.includes('留言带') && s.door==='开仓',
  mic:s=>s.mic>=80 && s.mic<=90 && s.vol===58 && s.micVisible && s.peak<silent,
  radio:s=>s.source==='RADIO' && s.badge==='FM 82.0' && s.fmVisible && s.peak>audible,
  tune:s=>s.source==='RADIO' && Math.abs(s.fm-87.6)<=.2 && s.mast===0 && s.station!=='声音来信' && s.peak>audible,
  raise:s=>s.mast>=80 && s.mast<=100 && s.station==='声音来信' && s.peak>audible,
  loud:s=>s.vol===100 && s.master>.85 && s.peak>audible && s.station==='声音来信',
  quiet:s=>s.vol===0 && s.master<1e-4 && s.peak<silent,
  restore:s=>s.vol>=52 && s.vol<=64 && s.master>.43 && s.peak>audible && s.station==='声音来信' &&
    speech.every(text=>s.samples.some(p=>p.caption.includes(text) && p.rms>audible)),
  lower:s=>s.mast<=4 && s.station!=='声音来信' && s.peak>audible,
  line:s=>s.source==='LINE IN' && s.badge==='LINE IN' && s.lineVisible && s.peak<silent,
  tape:s=>s.source==='TAPE' && s.badge==='TAPE' && s.micVisible && s.peak<silent
}

// 用分析器旁听通往扬声器的末级增益，不改音量，不访问媒体输入，不保存 PCM。
function observeSpeaker() {
  const connect = AudioNode.prototype.connect
  AudioNode.prototype.connect = function(dest,...args) {
    const result = connect.call(this,dest,...args)
    if (this instanceof GainNode && dest instanceof AudioDestinationNode) {
      const analyser = this.context.createAnalyser()
      analyser.fftSize = 4096
      const buffer = new Float32Array(analyser.fftSize)
      connect.call(this,analyser)
      window.readSpeaker = () => {
        analyser.getFloatTimeDomainData(buffer)
        return {clock:this.context.currentTime,master:this.gain.value,
          rms:Math.sqrt(buffer.reduce((sum,v)=>sum+v*v,0)/buffer.length)}
      }
    }
    return result
  }
}
async function readPanel(seconds) {
  const get = q=>document.querySelector(q)
  const text = q=>get(q).textContent.trim()
  const visible = q=>!!get(q).getClientRects().length
  const samples = [], start = performance.now()
  do {
    samples.push({...window.readSpeaker(),caption:text('#transcript')})
    if (performance.now()-start>16000) throw Error('Web Audio 时钟未推进')
    await new Promise(r=>setTimeout(r,55))
  } while (samples.at(-1).clock-samples[0].clock<seconds)
  return {
    cassette:text('#cassette'),door:text('#door span'),source:text('[data-source][aria-pressed=true]'),
    badge:text('#signal-badge'),station:text('#station-name'),fm:get('#tuning').valueAsNumber,
    mast:get('#antenna').valueAsNumber,vol:get('#volume').valueAsNumber,mic:get('#mic').valueAsNumber,
    micVisible:visible('[data-slider=mic]'),lineVisible:visible('#line-note'),fmVisible:visible('#frequency'),
    completed:document.querySelectorAll('.tasks .done').length,win:visible('#success'),
    master:samples.at(-1).master,peak:Math.max(...samples.map(p=>p.rms)),samples
  }
}

// 以特写画布中心为原点，按设计的水平、垂直取景跨度计算轨迹。
// 机身在场景中放大约十倍，测量点来自实物的外缘和转轴，控件状态只作结果比对。
const spans = {source:[1.45,1.04],door:[2.64,2.34],audio:[1.87,1.54],mast:[2.34,2.18],dial:[1.33,1.15]}
const line = (x,a,b)=>Array.from({length:7},(_,i)=>[x,a+(b-a)*i/6])
function arc(cx,cy,rx,ry,from,degrees) {
  const n = Math.ceil(Math.abs(degrees)/9)
  return Array.from({length:n+1},(_,i)=>{
    const a = (from+degrees*i/n)*Math.PI/180
    return [cx+rx*Math.cos(a),cy+ry*Math.sin(a)]
  })
}
const volume = degrees=>arc(.438,.001,.094,.091,-90,degrees)

async function exercise(browser,touch) {
  const mode = touch?'touch':'mouse'
  const viewport = touch?{width:390,height:844}:{width:1180,height:780}
  const log = {mode,viewport,actions:[],errors:[],requests:[],passed:false}
  const page = await browser.newPage({viewport,isMobile:touch,hasTouch:touch,deviceScaleFactor:1,permissions:[]})
  const cdp = await page.context().newCDPSession(page)
  page.on('pageerror',e=>log.errors.push(e.message))
  page.on('response',r=>{if(r.status()>=400)log.errors.push(r.status()+' '+r.url())})
  await page.route('**/*',route=>{
    const url = route.request().url()
    log.requests.push(url)
    if (url.startsWith(base) && allowed.test(url.slice(base.length))) return route.continue()
    log.errors.push('非白名单请求 '+url)
    return route.abort()
  })
  const canvas = page.locator('#world')
  const shot = (key,fullPage=false)=>page.screenshot({path:join(out,mode+'-'+key+'.png'),fullPage})
  async function tap(selector) {
    const button = page.locator(selector)
    await button.scrollIntoViewIfNeeded()
    if (touch) await button.tap()
    else await button.click()
  }
  async function view(name) {
    const selector = '[data-view="'+name+'"]'
    await tap(selector)
    await page.locator(selector+'[aria-pressed=true]').waitFor({timeout:5000})
  }
  const finger = (type,p)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:p?[{x:p[0],y:p[1],id:1}]:[]})
  async function drag(name,points) {
    const r = await canvas.boundingBox()
    const scale = Math.min(r.width/spans[name][0],r.height/spans[name][1])
    const path = points.map(([x,y])=>[r.x+r.width/2+scale*x,r.y+r.height/2+scale*y])
    assert(await canvas.evaluate((el,p)=>document.elementFromPoint(...p)===el,path[0]),name+' 起点被遮挡')
    if (touch) await finger('touchStart',path[0])
    else {await page.mouse.move(...path[0]);await page.mouse.down()}
    await page.waitForTimeout(60)
    for (const p of path.slice(1)) {
      if (touch) await finger('touchMove',p)
      else await page.mouse.move(...p)
    }
    await page.waitForTimeout(160)
    if (touch) await finger('touchEnd')
    else await page.mouse.up()
    return {name,path}
  }
  async function step(key,name,points) {
    const motion = key==='message'?await tap('[data-tape="message"]'):await drag(name,points)
    await page.waitForTimeout(230)
    // 本地节目长 9.74 s，尾音与下句开头之间约 1 s 无声。复音后听满一轮，
    // 其余收音窗口也覆盖自然停顿，避免用单个静音帧判断节目是否正在播放。
    const seconds = key==='restore'?10:['radio','tune','raise','loud','lower'].includes(key)?1.5:.44
    const state = await page.evaluate(readPanel,seconds)
    const pass = expected[key](state) && !state.completed && !state.win
    log.actions.push({key,motion,state,pass})
    if (!pass || ['doorOpen','mic','radio','raise','restore'].includes(key)) await shot(key,key==='mic')
    if (!pass) log.errors.push(key+' 实测状态或输出不符合预期')
  }
  let inputs
  try {
    await page.addInitScript(observeSpeaker)
    await page.goto(base+'#c3')
    await page.locator('canvas#world[data-ready="1"]').waitFor()
    inputs = await canvas.evaluateHandle(el=>{
      const rows = []
      for (const type of ['pointerdown','pointerup','pointercancel']) el.addEventListener(type,e=>{
        rows.push({type,x:e.clientX,y:e.clientY,kind:e.pointerType,trusted:e.isTrusted})
      })
      return rows
    })
    await view('door')
    await step('doorOpen','door',line(0,-.31,.09))
    await step('message')
    await step('doorClose','door',line(0,-.20,-.60))
    await view('audio')
    await step('mic','audio',arc(-.441,.002,.05,.048,-90,56))
    await view('source')
    await step('radio','source',line(.002,.062,-.012))
    await view('dial')
    // 82.0 到 87.6 MHz，占 14 MHz 标尺的 40%，即顺时针转 108°。
    await step('tune','dial',arc(0,-.015,.15,.146,-90,108))
    await view('mast')
    await step('raise','mast',arc(-.504,.26,.72,.565,0,-90))
    await view('audio')
    await step('loud','audio',volume(165))
    await step('quiet','audio',volume(-335))
    await step('restore','audio',volume(175))
    await view('mast')
    await step('lower','mast',arc(-.504,.26,.72,.565,-90,101))
    await view('source')
    await step('line','source',line(.002,-.013,-.136))
    await step('tape','source',line(.002,-.092,.15))
    log.inputs = await inputs.jsonValue()
    assert(log.inputs.length===24 && log.inputs.every((e,i)=>e.trusted && e.kind===mode &&
      e.type===(i%2?'pointerup':'pointerdown')), '画布应实收 12 组完整拖动')
    log.passed = log.errors.length===0 && log.actions.length===13
  } catch (e) {
    log.errors.push(e.stack)
    await shot('failure').catch(()=>{})
  } finally {
    log.inputs ??= await inputs?.jsonValue().catch(()=>[])
    save(mode,log)
    await page.close()
  }
  console.log(mode, log.passed?'PASS':'FAIL',log.actions.filter(a=>a.pass).length+'/13',log.errors)
  return {mode,passed:log.passed,errors:log.errors}
}

const browser = await chromium.launch({channel:'msedge',headless:true})
const runs = []
try {
  for (const touch of [false,true]) runs.push(await exercise(browser,touch))
} finally {
  save('report',{base,browser:browser.version(),runs})
  await browser.close()
}
if (runs.some(r=>!r.passed)) process.exitCode = 1
