// node reference-library/d-series/checks/views.mjs <整站 file URL 或本机回环站点>
// 仅用公开面板、实物标记及浏览器截图。限位检查只判断水平方向是否停止并可反向拖回。
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'

const local = createRequire(new URL('../../../workshop/package.json', import.meta.url))
const {chromium} = local('playwright')
const {expect} = local('playwright/test')
const base = new URL(process.argv[2])
assert(base.protocol === 'file:' && !base.host ||
  base.protocol === 'http:' && ['127.0.0.1','localhost','[::1]'].includes(base.hostname), '请使用本机完整试玩页')
base.hash = ''

const scenes = [
  ['d1', 'volume', [['tuning','tuning'], ['mast','antenna']], '#angle, #frequency, #volume, #mode, #strength b, #noise b'],
  ['d2', 'lever', [['dial','dial'], ['lever','lever']], '#grade, #reading, #state'],
  ['d3', 'trailer', [['top','hook'], ['bed','trailer']], '.manifest .current, .manifest .sent, #clock']
]
const distance = (a,b) => Math.hypot(a.x-b.x, a.y-b.y)
const error = (a,b) => a.image.reduce((sum,v,i) => sum + Math.abs(v-b.image[i]), 0) / a.image.length
const round = n => Math.round(n*100)/100
function restored(a, b, label) {
  assert(distance(a,b) <= 1.5 && error(a,b) <= 1,
    label+' 未复原，锚点偏移 '+round(distance(a,b))+' px，平均灰度差 '+round(error(a,b)))
}

// 用独立的离屏画布缩小浏览器截图，不读取游戏渲染器。避开右侧镜头工具和左上角标签。
async function thumbnail(encoded) {
  const bytes = Uint8Array.from(atob(encoded), ch => ch.charCodeAt(0))
  const frame = await createImageBitmap(new Blob([bytes], {type:'image/jpeg'}))
  const ctx = new OffscreenCanvas(96,72).getContext('2d')
  ctx.drawImage(frame, 0,0,96,72)
  frame.close()
  const rgba = ctx.getImageData(0,0,96,72).data
  return Array.from({length:96*72}, (_,i) => (rgba[4*i] + 2*rgba[4*i+1] + rgba[4*i+2]) >> 2)
}

async function check(browser, touch) {
  const viewport = touch ? {width:375,height:812} : {width:1366,height:826}
  const page = await browser.newPage({viewport, hasTouch:touch, isMobile:touch})
  const issues = []
  page.on('pageerror', e => issues.push(e.message))
  page.on('console', m => { if (m.type()==='error') issues.push(m.text()) })
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (['data:','blob:'].includes(url.protocol) ||
        url.origin === base.origin && url.protocol === base.protocol) return route.continue()
    issues.push('站外资源 '+url.origin)
    return route.abort()
  })
  page.setDefaultTimeout(12000)
  const at = q => page.locator(q)
  const canvas = at('#world')
  const cdp = touch && await page.context().newCDPSession(page)
  const finger = (type,p) => cdp.send('Input.dispatchTouchEvent', {type,touchPoints:p?[{...p,id:1}]:[]})
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  async function tap(q) {
    if (touch) await at(q).tap()
    else await at(q).click()
    await frame()
  }
  const view = name => tap('[data-view="'+name+'"]')
  async function drag(p, dx=0, dy=0, held) {
    assert(await canvas.evaluate((el,{x,y}) => document.elementFromPoint(x,y) === el, p), '画布起点被遮挡')
    if (touch) await finger('touchStart', p)
    else { await page.mouse.move(p.x,p.y); await page.mouse.down() }
    for (let i=1; (dx||dy) && i<=8; i++) {
      const x=p.x+dx*i/8, y=p.y+dy*i/8
      if (touch) await finger('touchMove',{x,y})
      else await page.mouse.move(x,y)
    }
    if (held) await held()
    if (touch) await finger('touchEnd')
    else await page.mouse.up()
    await frame()
  }
  async function pin(part) {
    if(part==='hook'||part==='trailer'){
      const p=at('#'+part+':not([hidden])')
      await p.waitFor({state:'attached'})
      const {x,y}=await p.boundingBox()
      return {x,y}
    }
    const marker = at('.pin[data-pin="'+part+'"]')
    await marker.waitFor({timeout:3000})
    const {x,y,width,height} = await marker.boundingBox()
    return {x:x+width/2,y:y+height/2}
  }
  async function shot(part) {
    const p = await pin(part)
    const {x,y,width,height} = await canvas.boundingBox()
    // In the port the sea keeps rippling at a fixed camera angle. Compare
    // the foreground (doors, tyres and loading apron) at the same tolerance.
    const port = part==='trailer'||part==='hook'
    const clip = port
      ? {x:x+.13*width,y:y+.53*height,width:.70*width,height:.29*height}
      : {x:x+.13*width,y:y+.17*height,width:.70*width,height:.66*height}
    const jpeg = await page.screenshot({clip,type:'jpeg',quality:90})
    return {x:p.x-x,y:p.y-y,image:await page.evaluate(thumbnail,jpeg.toString('base64'))}
  }

  async function prepare(key) {
    if (key === 'd2') {
      await tap('[data-grade="4"]')
      await expect(at('#grade')).toHaveText('4 档')
      return
    }
    if (key === 'd3') {
      const box=await pin('hook'), goal=await pin('trailer')
      await drag(box,goal.x-box.x,goal.y-box.y,()=>at('#cue.go').waitFor({timeout:25000}))
      await expect(at('.manifest .sent')).toHaveText('27',{timeout:12000})
      await expect(at('.manifest .current')).toHaveText('58',{timeout:18000})
      await pin('hook')
      return
    } else {
      await view('antenna')
      const {height} = await canvas.boundingBox()
      await drag(await pin('antenna'), .08*height, .02*height)
      const angle = await at('#angle').innerText()
      assert(parseFloat(angle)>0 && parseFloat(angle)<85, '天线未离开直立位置')
      // 同一角度下重选聚焦目标，比较动作后尚未重新取景的握点和新投影。
      const moved = await shot('antenna')
      await view('antenna')
      const focused = await shot('antenna')
      assert(distance(moved,focused)>4 && error(moved,focused)>1, '天线未重新聚焦')
      await view('mast')
      const close = await shot('antenna')
      assert(error(focused,close)>3, '近握与天线取景没有明显差别')
      await view('antenna')
      restored(focused,await shot('antenna'),'天线再聚焦')
      await expect(at('#angle')).toHaveText(angle)
      console.log('D1 天线',angle,'复聚焦位移',round(distance(moved,focused)),'px')
    }
    await view('back')
  }

  try {
    for (const [key, part, details, fields] of scenes) {
      await page.goto(base.href+'#'+key)
      await at('.game.'+key+' [data-view="whole"][aria-pressed=true]').waitFor()
      await prepare(key)
      const values = await at(fields).allTextContents()
      const unchanged = async () => {
        assert.deepEqual(await at(fields).allTextContents(),values,key+' 镜头操作改变了面板读数')
        await expect(at('#success')).toBeHidden()
      }
      const {x,y,width,height} = await canvas.boundingBox()
      // 取场景左上方背景。漂浮信息不拦截画布输入。
      const horizontal = fraction => drag({x:x+width*(fraction>0 ? .08 : .22), y:y+.12*height}, width*fraction)
      const home = await shot(part)
      // 小屏按宽度的 8% 只移动约 28 px，靠近转轴的音量钮难以区分。
      await horizontal(Math.max(.08, 68/width))
      const turned = await shot(part)
      assert(Math.abs(turned.y-home.y)>.6 && distance(home,turned)>4 && error(home,turned)>1,
        key+' 水平转镜未改变实物投影')
      await unchanged()
      await tap('#pan')
      await horizontal(.07)
      const shifted = await shot(part)
      assert(shifted.x-turned.x>5 && Math.abs(shifted.y-turned.y)<1.5 && error(turned,shifted)>1,
        key+' 未观察到水平平移')
      await unchanged()
      let previous = shifted
      for (const [name,subject] of details) {
        await view(name)
        await expect(at('[data-view="'+name+'"]')).toHaveAttribute('aria-pressed','true')
        const focused = await shot(subject)
        assert(error(previous,focused)>3, key+' 进入 '+name+' 后没有明显的画面变化')
        previous = focused
        await unchanged()
      }
      await view('back')
      const back = await shot(part)
      restored(shifted,back,key+' 返回')
      await expect(at('#pan')).toHaveAttribute('aria-pressed','true')
      await expect(at('[data-view="back"]')).toBeDisabled()
      await unchanged()
      await view('whole')
      restored(home,await shot(part),key+' 全景')
      await unchanged()

      // 缩小后向右连续平移。要求先有位移，再同向停止，最后反向一拖就可离开。
      for (let i=0; i<3; i++) await tap('#zoom-out')
      await tap('#pan')
      const start = await shot(part)
      await horizontal(.55)
      let edge = await shot(part)
      assert(edge.x-start.x>6 && error(start,edge)>1, key+' 限位前未移动')
      for (let i=0; i<4; i++) {
        await horizontal(.55)
        const next = await shot(part)
        if (distance(edge,next)<1.5 || i===3) { restored(edge,next,key+' 同向限位'); break }
        edge = next
      }
      await horizontal(-.08)
      const away = await shot(part)
      assert(edge.x-away.x>4 && error(edge,away)>1, key+' 未离开平移边缘')
      await unchanged()
      console.log(key,touch?'touch':'mouse',values,{
        orbitPx:round(distance(home,turned)), panPx:round(shifted.x-turned.x),
        returnPx:round(distance(shifted,back)), returnGray:round(error(shifted,back)),
        edgePx:round(edge.x-start.x), reversePx:round(edge.x-away.x)
      })
    }
    assert.deepEqual(issues,[])
  } finally { await page.close() }
}

const browser = await chromium.launch({channel:'msedge',headless:true})
try {
  console.log('Edge',browser.version(),base.href)
  await check(browser,false)
  await check(browser,true)
} finally { await browser.close() }
