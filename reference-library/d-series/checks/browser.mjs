// 仓根执行 node reference-library/d-series/checks/browser.mjs <本机站点或 file URL> <d2|d3|d1>
// 只读玩家界面。通过次数指成功面板由隐藏变为显示的次数，内部事件由规则测试另查。
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const local = createRequire(new URL('../../../workshop/package.json', import.meta.url))
const { chromium } = local('playwright')
const { expect } = local('playwright/test')
const [base, id] = process.argv.slice(2)
const cases = { d2: toaster, d3: harbor, d1: radio }
assert(process.argv.length === 4 && Object.hasOwn(cases, id), '请指定本机 URL 和关卡 ' + Object.keys(cases).join(' / '))
const url = new URL(base)
assert((url.protocol === 'file:' && !url.host) ||
  (url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname)), '仅限本机试玩')
url.hash = id

async function driver(page, touch) {
  const cdp = touch && await page.context().newCDPSession(page)
  const finger = (type, p) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: p ? [{ x: p[0], y: p[1], id: 1 }] : []
  })
  const canvas = page.locator('#world')
  const tap = q => touch ? page.locator(q).tap() : page.locator(q).click()
  const read = (q, text) => expect(page.locator(q)).toHaveText(text)
  const pending = () => expect(page.locator('#success')).toBeHidden()
  const overview = () => page.locator('[data-view="whole"][aria-pressed=true]').waitFor()
  async function view(name) {
    const q = '[data-view="' + name + '"]'
    await tap(q)
    await expect(page.locator(q)).toHaveAttribute('aria-pressed', 'true')
  }
  async function pin(part) {
    const ring = page.locator('.pin[data-pin="' + part + '"]')
    await ring.waitFor()
    const { x, y, width, height } = await ring.boundingBox()
    return [x + width / 2, y + height / 2]
  }
  async function drag([start, ...path], held, {cancel = false, pace = 0} = {}) {
    assert(await canvas.evaluate((el,p) => document.elementFromPoint(...p) === el, start), '起点被遮挡')
    if (touch) await finger('touchStart', start)
    else { await page.mouse.move(...start); await page.mouse.down() }
    for (const p of path) {
      if (pace) await page.waitForTimeout(pace)
      if (touch) await finger('touchMove', p)
      else await page.mouse.move(...p)
    }
    if (held) await held()
    if (touch) await finger(cancel ? 'touchCancel' : 'touchEnd')
    else await page.mouse.up()
  }
  return { page, touch, canvas, tap, view, pin, drag, read, pending, overview }
}

function arc([x,y], [cx,cy], degrees) {
  const steps = Math.ceil(Math.abs(degrees)/5)
  return Array.from({length: steps + 1}, (_,i) => {
    const a = degrees * Math.PI/180 * i/steps
    return [cx + (x-cx)*Math.cos(a) - (y-cy)*Math.sin(a), cy + (x-cx)*Math.sin(a) + (y-cy)*Math.cos(a)]
  })
}

async function toaster({ page, touch, canvas, view, pin, drag, tap, read, pending, overview }, replay) {
  const state = text => expect(page.locator('#state')).toHaveText(text, {timeout: 12000})
  const grade = n => expect(page.locator('#grade')).toHaveText(n + ' 档')
  async function ready() {
    await overview()
    await grade(3)
    await state('准备烘烤')
    await pending()
  }
  await ready()
  const { x, y, width, height } = await canvas.boundingBox()
  const initial = await pin('lever')
  await drag([await pin('cancel')])
  await state('准备烘烤')
  await view('lever')
  const lever = await pin('lever')
  assert(Math.hypot(initial[0]-lever[0], initial[1]-lever[1]) > .1*height, '压杆特写没有移动')
  async function press(depth = .36, cancel = false) {
    const [lx, ly] = await pin('lever')
    const path = Array.from({length: 9}, (_,i) => [lx, ly + i/8 * height * depth])
    await drag(path, () => state(depth < .1 ? '继续下压' : '已过卡位'), {cancel})
  }

  // 浅拉、触摸中断和错误档位均不能交单。错误档位跑满一轮后仍可重试。
  await press(.07)
  await state('准备烘烤')
  if (touch) {
    await press(.36, true)
    await state('准备烘烤')
  }
  await press()
  await state('烘烤中 · 档位不符')
  await expect(page.locator('[data-grade="4"]')).toBeDisabled()
  await state('请重烤')
  await grade(3)

  // 从红点方向的外缘起手，沿正面的 3 → 4 顺时针转一档。
  await view('dial')
  const cx = x + width/2, cy = y + height/2
  await drag(arc([cx, cy - height*.12], [cx, cy], 40), () => state('正在选档'))
  await grade(4)
  await view('lever')
  await press()
  await state('烘烤中')
  await view('cancel')
  await drag([await pin('cancel')])
  await state('已取消 · 压杆回顶')
  await grade(4)
  await expect(page.locator('#reading')).toHaveText('0 / 3 秒')
  await pending()

  await view('lever')
  await press()
  await state('烘烤中')
  await expect(page.locator('#reading')).toHaveText(/^[12]\.\d \/ 3 秒$/)
  await pending()
  await page.waitForFunction(() => document.querySelector('#state').textContent === '烤好，正在弹起' &&
    document.querySelector('#success').hidden)
  await page.locator('#success').waitFor()
  await expect(page.locator('#success h2')).toHaveText('早餐做好了')
  await expect(page.locator('#success p')).toContainText('两片 4 档吐司')
  await overview()
  await drag([initial, [initial[0], initial[1] + height*.18]])
  await replay()
  await ready()

  // 独立复查辅助操作。重压脱扣后，页首重开也应恢复 3 档。
  await tap('[data-grade="4"]')
  await grade(4)
  await tap('#fine summary')
  await expect(page.locator('#cancel')).toBeDisabled()
  await tap('#press')
  await state('烘烤中')
  await tap('#press')
  await state('已取消 · 压杆回顶')
  await grade(4)
  await tap('#restart')
  await ready()

  // Keep a second light grip through natural unlatching. It must not block
  // the final overview or create a new cycle on release.
  await tap('[data-grade="4"]')
  await view('lever')
  await press()
  await state('烘烤中')
  // Re-selecting an active shot leaves aria-pressed unchanged. Observe the
  // guide on the click itself so a later animation frame cannot hide a stale hit.
  const [, beforeFocus] = await pin('lever')
  const focus = await page.locator('[data-view="lever"]').evaluateHandle(button => {
    let y
    button.addEventListener('click', () => {
      const rect = document.querySelector('.pin[data-pin="lever"]').getBoundingClientRect()
      y = rect.y + rect.height/2
    }, { once: true })
    return () => y
  })
  await view('lever')
  const afterFocus = await pin('lever')
  const onClick = await focus.evaluate(read => read())
  await focus.dispose()
  assert(Math.abs(onClick - beforeFocus) > 1, '压杆特写必须在切镜时重新定位')
  assert(Math.abs(onClick - afterFocus[1]) < 1, '提示圈位置应与按下时的画面一致')
  await drag([afterFocus], async () => {
    await expect(page.locator('#advice')).toContainText('再向下压到底')
    await page.locator('#success').waitFor()
    await overview()
  })
  await expect(page.locator('#success')).toBeVisible()

  // CANCEL does not activate just by pressing it. The order can be ready
  // at the top while this last control still holds the release gate closed.
  await tap('#again')
  await ready()
  await tap('[data-grade="4"]')
  await view('lever')
  await press()
  await state('烘烤中')
  await view('cancel')
  await drag([await pin('cancel')], async () => {
    await state('压杆已回顶')
    await read('#advice', /松开 CANCEL/)
    await pending()
  })
  await page.locator('#success').waitFor()
  await overview()
}

async function harbor({ page, touch, drag, read, pending, overview }, replay) {
  const orders = ['27', '58', '04']
  const sent = page.locator('[data-slot].sent')
  const current = page.locator('[data-slot].current')
  const green = () => page.waitForFunction(() =>
    document.querySelector('#cue.go #advice')?.innerText.includes('现在松手'), undefined, {timeout:30000})
  async function progress(n) {
    await expect(sent).toHaveText(orders.slice(0, n))
    await expect(current).toHaveText(orders.slice(n, n+1))
    if (n < orders.length) await pending()
  }
  async function ready() {
    await overview()
    await read('[data-slot]', orders)
    await read('#advice', /按住 27 号箱/)
    await read('#clock', '00:00.0')
    await progress(0)
  }
  // 箭头和车板十字的锚点没有宽高。每次从当前画面重取位置，放偏后箱子会留在车板边。
  async function marker(id) {
    const anchor = page.locator(id + ':not([hidden])')
    await anchor.waitFor({state:'attached'})
    return anchor.evaluate(el => {
      const { x, y } = el.getBoundingClientRect()
      return [x, y]
    })
  }
  await ready()
  const [firstX, firstY] = await marker('#hook')
  const [deckX] = await marker('#trailer')
  const span = deckX - firstX
  assert(span > 0, '车板应在第一只箱子右侧')
  // 从箭头下方的箱门起手。旁边绿色 58 号必须明确报错，点到空白处不算。
  await drag([[firstX - .68*span, firstY + .2*span]])
  await read('#cue.miss #advice', /这辆车要 27 号箱/)
  await progress(0)

  async function move(offset, held, cancel = false) {
    const [x, y] = await marker('#hook')
    const [aim] = await marker('#trailer')
    const path = Array.from({length:11}, (_,i) => [x + (aim + offset*span - x)*i/10, y + .2*span])
    await drag(path, held, {cancel})
  }
  // 落点压在车板左侧，已起吊且偏左才松手。核对重吊方向和保留的待装单。
  await move(-.14, async () => {
    await read('#advice', /向右微调/)
    await progress(0)
    // 等吊具摆回再松手，防止落点完全离开车板而触发自动收绳。
    await page.waitForFunction(() => document.querySelector('#clock').innerText >= '00:03.5')
    await read('#sight strong', /左偏 [234]\d cm/)
  })
  await read('#cue.miss #advice', /偏左.*再吊一次/)
  await read('#advice', /重吊 27 号箱.*向右微调/)
  await progress(0)

  for (const [i, code] of orders.entries()) {
    if (i) await read('#advice', new RegExp('按住 ' + code + ' 号箱'))
    await read('#wind', [/无风/, /侧风/, /阵风/][i])
    await move(0, async () => {
      await page.locator('#sight').waitFor()
      if (!i) {
        await green()
        await page.waitForTimeout(1100) // 绿区悬持超过一秒，仍不能装车。
      }
      await progress(i)
      // 阵风会让绿区出现又消失，最后一项观测紧接着真实松手，不在其间截屏。
      await green()
    })
    await read('#advice', new RegExp(code + ' 号已装车'))
    await expect(sent).toHaveText(orders.slice(0, i+1))
    if (i < 2) await pending()
  }
  await page.locator('#success').waitFor()
  await progress(3)
  await read('#success h2', '三车发运完成')
  await read('#success p', /共下放 4 次/)
  await read('#success li b', ['27 号', '58 号', '04 号'])
  await read('#success li strong', ['2 次下放', '一次到位', '一次到位'])
  await replay()
  await ready()

  await move(0, green, touch)
  if (touch) {
    // 绿区中断后应悬停，不能当作 touchEnd。重新点悬空的箱体才下放。
    await read('#advice', /点一下箱子.*下放/)
    await page.waitForTimeout(1100)
    await progress(0)
    const [x,y] = await marker('#trailer')
    await drag([[x, y - .72*span]])
  }
  await read('#advice', /27 号已装车/)
  await progress(1)
}

async function radio({ page, canvas, view, pin, drag, read, pending, overview }, replay) {
  const muted = () => expect(page.locator('#sound')).toHaveAttribute('aria-pressed', 'false')
  async function ready() {
    await overview()
    await muted()
    await read('#mode', 'RADIO')
    await read('#frequency', '82.00 MHz')
    await read('#volume', '60.0%')
    await read('#angle', '90.0°')
    await pending()
  }
  async function range(q, min, max) {
    const value = parseFloat((await page.locator(q).innerText()).replace('✓', ''))
    assert(value >= min && value <= max, q+' 读数 '+value+' 应在 '+min+' 到 '+max+' 之间')
  }
  await ready()
  const {height} = await canvas.boundingBox()
  await view('source')
  for (const sign of [1,-1]) {
    const [x,y] = await pin('source')
    await drag(Array.from({length:9}, (_,i) => [x, y + i/8 * sign * height*.074]))
    await read('#mode', sign > 0 ? '非电台' : 'RADIO')
  }

  // 特写中的白环是握点。根据可见的旋钮圆心和天线根部画弧，不使用精细操作滑块。
  async function turn(name, dx, dy, degrees) {
    await view(name)
    const [x,y] = await pin(name)
    const pivot = [x + dx*height, y + dy*height]
    await drag(arc([x,y], pivot, degrees), () => read('#lock', '调节中'))
    await read('#lock', '待调谐')
    return pivot
  }
  await turn('tuning', -.08, -.126, 47)
  await range('#frequency', 84.35, 84.65)
  await turn('volume', -.052, .098, -94)
  await range('#volume', 15, 35)
  await range('#strength b', 60, 100)
  await range('#noise b', 51, 100)

  // 直立时串扰过高，放得太低则本台不足。两种近失都不能结算。
  const pivot = await turn('antenna', 0, .16, 66)
  await range('#angle', 15, 30)
  await range('#noise b', 0, 50)
  await range('#strength b', 0, 59)
  await page.waitForTimeout(1150)
  await pending()
  await drag(arc(await pin('antenna'), pivot, -22), async () => {
    await read('#advice', /两表都合格/)
    await range('#strength b', 60, 100)
    await range('#noise b', 0, 50)
    await page.waitForTimeout(1150)
    await read('#lock', '调节中')
    await pending()
  })
  await read('#lock', /^稳定 0\./)
  await pending()
  await page.locator('#success').waitFor()
  await read('#success h2', '收听清晰')
  await muted()
  await replay()
  await ready()
}

async function check(browser, touch) {
  const viewport = touch ? { width:390, height:844 } : { width:1280, height:800 }
  const page = await browser.newPage({viewport, hasTouch:touch, isMobile:touch})
  page.setDefaultTimeout(15000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  try {
    await page.route('**/*', route => {
      const next = new URL(route.request().url())
      if (['blob:', 'data:'].includes(next.protocol) ||
          (next.origin === url.origin && next.protocol === url.protocol)) return route.continue()
      errors.push('页面请求站外资源 ' + next.origin)
      return route.abort()
    })
    await page.goto(url.href)
    const controls = await driver(page, touch)
    const count = await page.locator('#success').evaluateHandle(node => {
      let shows = 0
      const observer = new MutationObserver(changes => {
        for (const c of changes) if (c.oldValue !== null) shows++
      })
      observer.observe(node, {attributeFilter:['hidden'], attributeOldValue:true})
      return () => { observer.disconnect(); return shows }
    })
    await cases[id](controls, async () => {
      await expect(page.locator('#success:visible')).toHaveCount(1)
      assert.equal(await count.evaluate(read => read()), 1, '成功面板应仅显示一次')
      await controls.tap('#again')
    })
    assert.deepEqual(errors, [])
    console.log(id, touch ? 'touch' : 'mouse', viewport, '通过')
  } catch (err) {
    console.error(id, viewport, errors, await page.locator('body').innerText().catch(() => ''))
    throw err
  } finally { await page.close() }
}

const browser = await chromium.launch({channel:'msedge', headless:true})
try {
  console.log('Edge', browser.version(), url.href)
  for (const touch of [false,true]) await check(browser, touch)
} finally { await browser.close() }
