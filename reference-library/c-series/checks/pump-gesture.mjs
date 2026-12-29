// 仓根执行 node reference-library/c-series/checks/pump-gesture.mjs http://127.0.0.1:4286/ .cache/pump-01
// 从泵头表面起手，直接下拖几十个 CSS 像素。输入位置取自画面，预期次数独立给定。
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {join,resolve} from 'node:path'

const {chromium} = createRequire(new URL('../../../workshop/package.json',import.meta.url))('playwright')
const [base,dir] = process.argv.slice(2)
assert(process.argv.length===4 && /^http:\/\/127\.0\.0\.1:\d{1,5}\/$/.test(base) &&
  Number(new URL(base).port)>=1024 && dir,'需要本地服务根地址和新的证据目录')
const out = resolve(dir)
mkdirSync(out)
const save = (name,data)=>writeFileSync(join(out,name+'.json'),JSON.stringify(data,null,2),{flag:'wx'})
const shots = [['wide',48],['near',56],['single',64]]
const reports = []

async function run(browser,touch) {
  const mode = touch?'touch':'mouse'
  const viewport = touch?{width:390,height:844}:{width:1180,height:780}
  const log = {mode,viewport,tests:[],shortChecks:[],errors:[]}
  reports.push(log)
  const page = await browser.newPage({viewport,isMobile:touch,hasTouch:touch,deviceScaleFactor:1,permissions:[]})
  const cdp = await page.context().newCDPSession(page)
  const canvas = page.locator('canvas#world[data-ready="1"]')
  page.on('pageerror',e=>log.errors.push(e.message))
  await page.route('**/*',route=>{
    const url = route.request().url()
    if (url.startsWith(base) && /^(?:|index\.html|player\.(js|css)|lessons\.json|models\/[0-9a-f]{64}\.glb)$/.test(url.slice(base.length))) return route.continue()
    log.errors.push('非白名单请求 '+url)
    return route.abort()
  })
  const advance = ms=>page.clock.runFor(ms)
  const finger = (type,p)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:p?[{x:p.x,y:p.y,id:1}]:[]})
  async function button(selector) {
    const b = await page.locator(selector).boundingBox()
    assert(b,selector+' 不可见')
    const p = {x:b.x+b.width/2,y:b.y+b.height/2}
    if (!touch) return page.mouse.click(p.x,p.y)
    await finger('touchStart',p)
    await page.waitForTimeout(60)
    await finger('touchEnd')
  }
  async function view(id) {
    const selector = 'button[data-view="'+id+'"]'
    await button(selector)
    await advance(48)
    assert.equal(await page.locator(selector).getAttribute('aria-pressed'),'true','镜头未切到 '+id)
  }
  async function drag(p,dx,dy) {
    assert(await canvas.evaluate((el,p)=>document.elementFromPoint(p.x,p.y)===el,p),'起手点被遮挡')
    if (touch) await finger('touchStart',p)
    else {await page.mouse.move(p.x,p.y);await page.mouse.down()}
    for (let i=1;i<=6;i++) {
      const x=p.x+dx*i/6,y=p.y+dy*i/6
      if (touch) await finger('touchMove',{x,y})
      else await page.mouse.move(x,y)
    }
  }
  async function finish(cancel=false) {
    if (touch) {
      await page.waitForTimeout(140)
      await finger(cancel?'touchCancel':'touchEnd')
    } else {
      // 浏览器窗口改尺寸会中断正在进行的鼠标按压。失去原取景后再松开也不能记账。
      if (cancel) {
        await page.setViewportSize({...viewport,width:viewport.width+16})
        await page.waitForTimeout(80)
        await advance(64)
      }
      await page.mouse.up()
      if (cancel) {
        await page.setViewportSize(viewport)
        await page.waitForTimeout(80)
      }
    }
  }
  async function exercise(test) {
    const {name,shot,distance} = test
    const high = name==='tall'
    const initial = [0,0], one = high?[1,0]:[0,1], full = high?[2,0]:[0,1]
    const select = shot==='single'?name:shot
    async function read(label,counts,win=false,part=name) {
      const state = await page.evaluate(part=>{
        const r = document.querySelector('[data-anchor="'+part+'"]').getBoundingClientRect()
        const count = id=>document.querySelector('#count-'+id).innerText.trim()
        return {pos:{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)},
          counts:[count('tall'),count('short')],win:!!document.querySelector('#success').getClientRects().length,
          t:performance.now()}
      },part)
      test.steps.push({label,part,...state})
      assert.deepEqual(state.counts,counts.map(String),label)
      assert.equal(state.win,win,label+' 结算不符')
      return state.pos
    }
    await view(select)
    const rest = await read('初始',initial)
    const bounds = await canvas.boundingBox()
    const side = rest.x+135<bounds.x+bounds.width ? 135 : -135
    for (const [label,dx,dy] of [['横移离开',side,0],['向上离开',0,-64],['系统中断',0,distance]]) {
      await drag(rest,dx,dy)
      await advance(64)
      await read(label+'未松手',initial)
      await finish(label==='系统中断')
      await advance(256)
      if (label==='系统中断' && !touch) await view(select)
      assert.deepEqual(await read(label+'未入账并回位',initial),rest,label+'未回位')
    }
    await drag(rest,0,distance)
    await advance(560)
    const pressed = await read('下拖后按住不连发',initial)
    assert(pressed.y>rest.y,'泵头未真实压下')
    await finish()
    await advance(64)
    const returning = await read('下拖松手只计一次',one)
    assert(returning.y>rest.y && returning.y<pressed.y,'泵头未处于回弹途中')
    if (high) {
      await drag(returning,0,distance)
      await advance(224)
      await finish()
      await advance(48)
      assert.deepEqual(await read('回程抢按不补记',one),rest)
      await drag(rest,0,distance)
      await advance(48)
      await read('回位后重按仍须松手',one)
      await finish()
    }
    await advance(256)
    assert.deepEqual(await read('达到本瓶配额并回位',full),rest)
    await drag(rest,0,distance)
    await advance(64)
    assert.deepEqual(await read('满额后不再下沉',full),rest)
    await finish()
    await advance(240)
    await read('锁定时松手不再计数',full)
    if (!high) return
    await view('wide')
    const before = await read('转镜前',full)
    await drag({x:bounds.x+.12*bounds.width,y:bounds.y+.12*bounds.height},60,20)
    await finish()
    await advance(64)
    const rotated = await read('拖空白只转镜',full)
    assert(Math.hypot(rotated.x-before.x,rotated.y-before.y)>2,'空白拖动未转镜')
    await view('wide')
    assert.deepEqual(await read('还原全景',full),before)
    const last = await read('矮瓶最后一次',full,false,'short')
    await drag(last,0,48)
    await advance(64)
    await finish()
    await advance(64)
    await read('已满但未回位', [2,1],false,'short')
    await advance(224)
    assert.deepEqual(await read('回位后结算',[2,1],true,'short'),last)
  }
  try {
    await page.clock.install()
    await page.goto(base+'#c1')
    await canvas.waitFor()
    await page.clock.pauseAt(new Date(await page.evaluate(()=>Date.now())+3000))
    await advance(64)
    for (const [shot,distance] of shots) for (const name of ['tall','short']) {
      const id = [mode,shot,name].join('-')
      const test = {id,name,shot,distance,steps:[],passed:false}
      log.tests.push(test)
      let raw
      try {
        if (log.tests.length>1) {
          await button('#reset')
          await canvas.waitFor({timeout:15000})
          await advance(64)
        }
        raw = await canvas.evaluateHandle(el=>{
          const rows = []
          for (const type of ['pointerdown','pointermove','pointerup','pointercancel']) el.addEventListener(type,e=>{
            if (type!=='pointermove'||e.buttons) rows.push({type,kind:e.pointerType,x:e.clientX,y:e.clientY,trusted:e.isTrusted})
          })
          return rows
        })
        await exercise(test)
        test.events = await raw.jsonValue()
        assert(test.events.length && test.events.every(e=>e.trusted && e.kind===mode),'未实收所选设备输入')
        if (touch) assert(test.events.some(e=>e.type==='pointercancel'),'没有实收系统取消')
        test.passed = true
      } catch(e) {
        test.failure = e.stack
        test.events ??= await raw?.jsonValue().catch(()=>[])
        await page.screenshot({path:join(out,id+'-failure.png')}).catch(()=>{})
      }
      save(id,test)
      console.log(id,test.passed?'PASS':test.failure.split('\n')[0])
    }
    // A fingertip can still be on the pump's rest surface after the mesh
    // has descended. Test both the promise shown while held and the result.
    for (const name of ['tall','short']) {
      for (const [dx,dy] of [[3,0],[0,3],[0,8],[95,0]]) {
        await button('#reset')
        await canvas.waitFor()
        await advance(64)
        const box = await page.locator('[data-anchor="'+name+'"]').boundingBox()
        const start = {x:Math.round(box.x+box.width/2),y:Math.round(box.y+box.height/2)}
        await drag(start,dx,dy)
        await advance(64)
        const hint = await page.locator('#advice').innerText()
        const counter = page.locator('#count-'+name)
        const held = await counter.innerText()
        await finish()
        await advance(256)
        const count = await counter.innerText()
        const cancel = dx===95
        log.shortChecks.push({name,dx,dy,hint,held,count})
        assert.equal(held,'0','松手前不能入账')
        assert.match(hint,cancel?/松手取消/:/松手取样/,'提示应能预告释放结果 '+name+' '+[dx,dy])
        assert.equal(count,cancel?'0':'1','释放结果错误 '+name+' '+[dx,dy])
      }
    }
    console.log(mode,'轻微横移、短下拖与横移取消 PASS',log.shortChecks.length)
  } finally {await page.close()}
}
const browser = await chromium.launch({channel:'msedge',headless:true})
try {
  for (const touch of [false,true]) await run(browser,touch)
} finally {
  save('report',{base,browser:browser.version(),reports})
  await browser.close()
}
if (reports.some(r=>r.errors.length || r.tests.some(t=>!t.passed))) process.exitCode = 1
