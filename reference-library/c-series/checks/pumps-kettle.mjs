// 从仓根运行 node reference-library/c-series/checks/pumps-kettle.mjs http://127.0.0.1:4286/ .cache/c12-01
// 只对玩家页面发送浏览器输入。先控制帧时钟，给回弹、停电和实绘取证留出窗口，再恢复实时跑通。
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'

const { chromium } = createRequire(new URL('../../../workshop/package.json', import.meta.url))('playwright')
const [base, destination] = process.argv.slice(2)
assert(process.argv.length === 4 && /^http:\/\/127\.0\.0\.1:\d+\/$/.test(base), '需要本地服务根地址和新的证据目录')
const out = resolve(destination)
mkdirSync(out)
const save = (file, obj) => writeFileSync(join(out, file), JSON.stringify(obj, null, 2), {flag:'wx'})
const runs = []

// 固定的是灯窗所在的物理区域。以 x01@1 实物红窗的局部包围盒中心
// (0.06468, 0.00890, -0.00012) m、-106° 朝向和“底座”视角作透视投影。
// 只取窗心约 0.13 × 0.07 场景单位，不扫整屏找变红的像素。
async function lampPixels(page, rect, files) {
  const scale = Math.min(rect.width / 2.68, rect.height / 2.25)
  const clip = {
    x:Math.round(rect.x + rect.width / 2 - .103 * scale),
    y:Math.round(rect.y + rect.height / 2 + .211 * scale),
    width:Math.round(.13 * scale), height:Math.round(.07 * scale)
  }
  assert(clip.width * clip.height >= 80, '灯窗取样区域过小')
  const images = await page.evaluate(async ({files, clip}) => {
    const c = document.createElement('canvas')
    c.width = clip.width
    c.height = clip.height
    const ctx = c.getContext('2d', {willReadFrequently:true})
    return Promise.all(files.map(async src => {
      const image = new Image()
      image.src = 'data:image/png;base64,' + src
      await image.decode()
      ctx.drawImage(image, -clip.x, -clip.y)
      return Array.from(ctx.getImageData(0, 0, c.width, c.height).data)
    }))
  }, {clip, files:files.map(buf => buf.toString('base64'))})
  const [off, on, again] = images
  let red = 0, drift = 0
  for (let i = 0; i < on.length; i += 4) {
    if (on[i] >= 160 && on[i] - Math.max(on[i+1], on[i+2]) >= 70 && on[i] - off[i] >= 45) red++
    for (let k = i; k < i + 3; k++) drift += Math.abs(off[k] - again[k])
  }
  const n = clip.width * clip.height
  return {clip, redFraction:red / n, offDrift:drift / (3*n)}
}

async function exercise(browser, id, touch) {
  const mode = touch ? 'touch' : 'mouse'
  const prefix = id + '-' + mode
  const viewport = touch ? {width:390,height:844} : {width:1180,height:780}
  const log = {id,mode,viewport,steps:[],camera:[],errors:[],requests:[],passed:false}
  runs.push(log)
  const ctx = await browser.newContext({viewport, hasTouch:touch, isMobile:touch, deviceScaleFactor:1})
  const page = await ctx.newPage()
  const cdp = await ctx.newCDPSession(page)
  page.on('pageerror', error => log.errors.push(error.message))
  page.on('response', r => {if (r.status() >= 400) log.errors.push(r.status() + ' ' + r.url())})
  await ctx.route('**/*', route => {
    const url = route.request().url()
    log.requests.push(url)
    if (url.startsWith(base) && /^(?:|index\.html|player\.(?:js|css)|lessons\.json|models\/[0-9a-f]{64}\.glb)$/.test(url.slice(base.length)))
      return route.continue()
    log.errors.push('非白名单请求 ' + url)
    return route.abort()
  })
  const shot = name => page.screenshot({path:join(out, prefix + '-' + name + '.png'), scale:'css'})
  let realtime = false
  const advance = ms => realtime ? page.waitForTimeout(ms) : page.clock.runFor(ms)
  const canvas = page.locator('canvas#world[data-ready="1"]')
  async function point(selector) {
    const elem = page.locator(selector)
    const box = await elem.boundingBox()
    assert(box && box.width > 0 && box.height > 0, '不可见 ' + selector)
    return {x:Math.round(box.x + box.width / 2), y:Math.round(box.y + box.height / 2)}
  }
  const anchor = name => point('[data-anchor="' + name + '"]')
  let swiped = false, quickSwipe = false
  async function finger(type, ...touchPoints) {
    // 让手指在终点停稳再抬起。若在每次 touchMove 后立即抬起，Chromium
    // 会把动作当作甩动，下一次触摸可能只收 pointerup 而不生成按钮 click。
    if (type === 'touchEnd' && swiped && !quickSwipe) await page.waitForTimeout(160)
    await cdp.send('Input.dispatchTouchEvent', {type, touchPoints})
    if (type === 'touchMove') swiped = true
    if (type === 'touchEnd') swiped = false
  }
  async function down(p) {
    assert(await canvas.evaluate((c, p) => document.elementFromPoint(p.x,p.y) === c, p), '目标被遮挡 ' + JSON.stringify(p))
    if (touch) await finger('touchStart', p)
    else { await page.mouse.move(p.x,p.y); await page.mouse.down() }
  }
  const move = p => touch ? finger('touchMove', p) : page.mouse.move(p.x,p.y)
  const up = () => touch ? finger('touchEnd') : page.mouse.up()
  async function button(selector) {
    const {x,y} = await point(selector)
    if (quickSwipe) await page.touchscreen.tap(x,y)
    else if (touch) {
      await finger('touchStart', {x,y})
      await page.waitForTimeout(60)
      await finger('touchEnd')
    }
    else await page.mouse.click(x,y)
  }
  async function view(name) {
    const selector = 'button[data-view="' + name + '"]'
    await button(selector)
    await advance(48)
    assert.equal(await page.locator(selector).getAttribute('aria-pressed'), 'true', '未切换镜头 ' + name)
  }
  async function reset() {
    await button('#reset')
    await canvas.waitFor({timeout:15000})
    await advance(96)
  }
  async function tap(name) {
    await down(await anchor(name))
    await up()
  }
  async function check(label, first, second, win = false) {
    const values = await page.evaluate(id => {
      const read = q => document.querySelector(q).innerText.trim()
      const shown = q => document.querySelector(q).getClientRects().length ? read(q) : ''
      const success = document.querySelector('#success')
      return {a:read(id==='c1'?'#count-tall':'#ready'), b:read(id==='c1'?'#count-short':'#power-status'),
        hint:shown('#advice'), notice:shown('#notice'),
        progress:id==='c2' ? parseFloat(document.querySelector('#steady').style.width) : undefined,
        win:!success.hidden && success.getClientRects().length > 0, time:performance.now()}
    }, id)
    log.steps.push({label,realtime,...values})
    const actual = id === 'c1'
      ? [values.a, values.b].map(s => /^\d+$/.test(s) ? Number(s) : NaN)
      : [values.a, values.b]
    assert.deepEqual([...actual,values.win], [first,second,win], label)
    if (win) {
      assert.doesNotMatch(values.hint, /等两个泵头回弹|保持通电\s*0\.6/, '完成后不应继续要求等待')
      assert.doesNotMatch(values.notice, /已锁定|不可操作/, '完成后不应残留先前的锁定提示')
    }
    if (id === 'c2') {
      if (second !== '已通电') assert.equal(values.progress, 0, '断电时进度应清零')
      return Math.round(values.progress * 36 / 100)
    }
  }
  async function camera(name) {
    await view('wide')
    const initial = await anchor(name)
    const r = await canvas.boundingBox()
    const p = {x:r.x + .12*r.width, y:r.y + .12*r.height}
    const radius = a => Math.hypot(a.x-r.x-r.width/2,a.y-r.y-r.height/2)
    for (const quick of touch ? [false,true] : [false]) {
      quickSwipe = quick
      await down(p)
      await move({x:p.x+60,y:p.y+20})
      await up()
      await advance(64)
      const rotated = await anchor(name)
      assert(Math.hypot(initial.x-rotated.x, initial.y-rotated.y) > 2, '拖空白处未能转镜')
      if (touch) {
        await finger('touchStart', {...p,id:1}, {...p,x:p.x+70,id:2})
        await finger('touchMove', {...p,id:1}, {...p,x:p.x+88,id:2})
        await finger('touchEnd')
      } else {
        await page.mouse.move(p.x,p.y)
        await page.mouse.wheel(0,-150)
      }
      const end = performance.now()
      await advance(80)
      const zoom = await anchor(name)
      assert(radius(zoom) > radius(rotated)*1.1, '缩放后投影半径未增大')
      // 快速双指缩放后，部分浏览器会派发 pointerup 但吞掉随后的 click。
      // 全景按钮仍需一次轻触完成复位，且不能由脚本补点。
      if (quick) await page.waitForTimeout(Math.max(0, 420 - (performance.now()-end)))
      await view('wide')
      const restored = await anchor(name)
      log.camera.push({quick, initial, rotated, zoom, restored})
      assert.deepEqual(restored, initial, '恢复全景后构图不一致')
    }
    quickSwipe = false
    // 镜头按钮兼容 touch pointerup 与 click，两种事件都到达时仍只放大一级。
    await button('#plus')
    await advance(48)
    const factor = radius(await anchor(name)) / radius(initial)
    log.zoomFactor = factor
    assert(Math.abs(factor-1.25) < .04, '单次缩放应为 1.25 倍')
    await button('#minus')
    await advance(48)
    assert.deepEqual(await anchor(name), initial, '一次缩小应恢复原比例')
  }
  async function pumps() {
    await check('开局', 0,0)
    await view('tall')
    const start = await anchor('tall')
    await down(start)
    await advance(80)
    await check('按住未记账', 0,0)
    const pressed = await anchor('tall')
    assert(pressed.y > start.y + 2, '高泵没有压下')
    await move({x:start.x+110, y:start.y+85})
    await up()
    await advance(256)
    await check('滑出取消', 0,0)
    await down(start)
    await advance(560)
    await check('长按不连记', 0,0)
    await up()
    await advance(64)
    await check('有效松手只计一次', 1,0)
    const returning = await anchor('tall')
    assert(returning.y > start.y && returning.y < pressed.y, '须在回弹中尝试抢按')
    await down(returning)
    await advance(224)
    await up()
    await advance(48)
    await check('抢按跨过回位也不补记', 1,0)
    await camera('tall')
    await check('转镜缩放再还原', 1,0)
    await view('tall')
    await tap('tall')
    await advance(256)
    await check('换镜头不丢进度，缺矮瓶', 2,0)
    await down(start)
    await advance(48)
    assert.deepEqual(await anchor('tall'), start, '满额仍能压下')
    await up()
    await view('short')
    const short = await anchor('short')
    await down(short)
    await advance(48)
    assert((await anchor('short')).y > short.y + 1, '矮泵没有压下')
    await up()
    await advance(80)
    await check('配额达标但回程未完成', 2,1)
    await advance(176)
    await check('两泵均回位', 2,1,true)
    await shot('complete')
    await reset()
    await check('重开清零', 0,0)
    await view('near')
    await tap('short')
    await advance(256)
    const full = await anchor('short')
    await down(full)
    await advance(48)
    assert.deepEqual(await anchor('short'), full, '矮瓶满额仍能压下')
    await up()
    await advance(240)
    await check('矮瓶先满，再按无效', 0,1)
    for (const i of [1,2]) {
      await tap('tall')
      await advance(256)
      await check('矮瓶先行，高瓶第' + i + '次', i,1,i===2)
    }
    await page.clock.resume()
    realtime = true
    await reset()
    await view('near')
    for (const name of ['tall','short','tall']) {
      await tap(name)
      await advance(600)
    }
    await check('实时交替按压', 2,1,true)
  }
  // 手势按壶盖关节的轴心及盖面锚点投影，沿约 80° 的圆弧分段移动。
  // 起手、提交和抓住不放分开检查。拖到限位后仍不应有合盖许可。
  async function arc(close) {
    const r = await canvas.boundingBox()
    const x = r.x + r.width / 2, y = r.y + r.height / 2
    const start = await anchor('lid')
    const scale = Math.hypot(start.x - x,start.y - y) / (close ? .615 : .282)
    const path = close ? [[.26,-.25],[.034,-.104],[-.123,.105],[-.193,.35]]
      : [[-.123,.105],[.034,-.104],[.26,-.25],[.61,-.32]]
    await down(start)
    for (const [dx,dy] of path) await move({x:x + dx*scale, y:y + dy*scale})
    await advance(48)
  }
  async function kettle() {
    const open = '已打开', closed = '已合严', waiting = '等待合盖', off = '可以通电', on = '已通电'
    await check('开局', open,waiting)
    await view('power')
    await tap('power')
    await advance(96)
    await check('开盖抢按', open,waiting)
    await view('lid')
    const initial = await anchor('lid')
    await arc(true)
    await check('拖到限位但未松手', '合盖中',waiting)
    await up()
    await advance(48)
    await check('合盖只给许可', closed,off)
    const sealed = await anchor('lid')
    assert(sealed.y > initial.y + 12 && sealed.x < initial.x - 12, '盖面未移到壶口')
    await arc(false)
    await check('抓起已合严的盖即撤销许可', '合盖中',waiting)
    await up()
    await advance(48)
    await check('重新开盖', open,waiting)
    await arc(true)
    await up()
    await advance(48)
    await check('重新合盖', closed,off)
    await camera('lid')
    await check('转镜缩放保留许可', closed,off)
    await view('power')
    const switchAt = await anchor('power')
    await down(switchAt)
    await advance(80)
    await check('按住开关仍未通电', closed,off)
    await move({x:switchAt.x-88,y:switchAt.y+75})
    await up()
    await advance(96)
    await check('开关滑出取消', closed,off)
    await view('lamp')
    const rect = await canvas.boundingBox()
    const dark = await shot('lamp-off')
    await view('power')
    await tap('power')
    await advance(80)
    const early = await check('通电不立即胜', '已锁定',on)
    assert(early >= 4 && early <= 5, '80 ms 应显示 4 至 5 步')
    await view('lamp')
    const lit = await shot('lamp-on')
    await view('lid')
    await arc(false)
    await up()
    await advance(32)
    await check('通电时开盖受阻', '已锁定',on)
    assert.deepEqual(await anchor('lid'), sealed, '通电时盖被拖开')
    await view('power')
    await tap('power')
    await advance(688)
    await check('中途断电打断计时', closed,off)
    await view('lamp')
    const cut = await shot('lamp-cut')
    log.lamp = await lampPixels(page, rect, [dark, lit, cut])
    assert(log.lamp.redFraction >= .5, '灯窗过半像素应明显变亮、变红')
    assert(log.lamp.offDrift <= 5, '断电后灯窗未恢复到通电前外观')
    await view('power')
    await tap('power')
    await advance(544)
    let tick = await check('重新通电仍须完整保持', '已锁定',on)
    assert(tick === 32 || tick === 33, '544 ms 不能沿用断电前的步数')
    for (let i=0; tick < 35 && i < 5; i++) {
      await advance(16)
      tick = await check('保持未满 36 步', '已锁定',on)
    }
    assert.equal(tick, 35)
    await advance(32)
    assert.equal(await check('持续通电完成', '已锁定',on,true), 36)
    await view('lamp')
    await shot('complete')
    await page.clock.resume()
    realtime = true
    await reset()
    await check('重开清除电源及许可', open,waiting)
    await view('lid')
    await arc(true)
    await up()
    await advance(240)
    await check('实时合盖', closed,off)
    await view('power')
    await tap('power')
    await advance(1400)
    await check('实时通电完成', '已锁定',on,true)
  }
  let inputs
  try {
    await page.clock.install()
    await page.goto(base + '#' + id)
    await canvas.waitFor({timeout:30000})
    inputs = await page.evaluateHandle(() => {
      const rows = []
      for (const type of ['pointerdown','pointerup','pointercancel','click']) {
        document.addEventListener(type, e => {
          const target = e.target.closest('button') ?? e.target
          rows.push({type, device:e.pointerType, trusted:e.isTrusted, target:target.dataset.view ?? target.id,
            x:e.clientX, y:e.clientY, captured:target.hasPointerCapture(e.pointerId), time:performance.now()})
        })
      }
      return rows
    })
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 3000))
    await advance(64)
    await shot('initial')
    if (id === 'c1') await pumps()
    else await kettle()
    const gestures = (await inputs.jsonValue()).filter(e => e.target === 'world' && e.type !== 'click')
    assert(gestures.length && gestures.every(e => e.trusted && e.device === mode), '实收指针类型不符')
    assert.deepEqual(log.errors, [])
    log.passed = true
  } catch (error) {
    log.failure = error.stack
    await shot('failure').catch(() => {})
    console.error(prefix, log.failure)
  } finally {
    log.inputs = await inputs?.jsonValue().catch(() => [])
    save(prefix + '.json', log)
    await ctx.close()
  }
  console.log(prefix, log.passed ? 'PASS' : 'FAIL', log.steps.length, log.lamp ?? '')
}

const browser = await chromium.launch({channel:'msedge',headless:true})
try {
  for (const touch of [false,true]) for (const id of ['c1','c2']) await exercise(browser,id,touch)
} finally {
  save('report.json',{base, browser:browser.version(), runs})
  await browser.close()
}
if (runs.some(r => !r.passed)) process.exitCode = 1
