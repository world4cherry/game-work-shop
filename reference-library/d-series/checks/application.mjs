// 补充整站验证。按钮、滑杆、键盘、声音与导航走浏览器公开接口。
// 真实模型拖动的用例在 browser.mjs，逻辑步边界见 rules.mjs。
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const local = createRequire(new URL('../../../workshop/package.json', import.meta.url))
const { chromium } = local('playwright')
const { expect } = local('playwright/test')
const base = new URL(process.argv[2])
assert(base.protocol==='file:'&&!base.host ||
  base.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(base.hostname),'请使用本机完整试玩页')
base.hash=''
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio','--deny-permission-prompts']})

async function check(touch) {
  const page=await browser.newPage({viewport:touch?{width:375,height:812}:{width:1366,height:826},hasTouch:touch})
  const issues=[]
  page.on('pageerror',err=>issues.push(err.message))
  page.on('console',msg=>{if(msg.type()==='error')issues.push(msg.text().slice(0,200))})
  await page.route('**/*',route=>{
    const link=new URL(route.request().url())
    if(['data:','blob:'].includes(link.protocol)||link.origin===base.origin&&link.protocol===base.protocol)return route.continue()
    issues.push('站外依赖 '+link.origin)
    return route.abort()
  })
  // Observe the actual Web Audio looping sources, without recording any samples
  // or relying on player internals. All original calls still reach the browser.
  await page.addInitScript(()=>{
    const loops=new Map(),proto=AudioBufferSourceNode.prototype
    const connect=proto.connect,start=proto.start,stop=proto.stop
    const outputs=new WeakMap()
    proto.connect=function(...args){
      if(args[0] instanceof GainNode)outputs.set(this,args[0])
      return connect.apply(this,args)
    }
    proto.start=function(...args){
      const result=start.apply(this,args)
      if(this.loop&&outputs.has(this))loops.set(this,outputs.get(this))
      return result
    }
    proto.stop=function(...args){
      const result=stop.apply(this,args)
      loops.delete(this)
      return result
    }
    window.playingNoise=()=>Array.from(loops.values(),node=>node.gain.value)
  })
  const at=q=>page.locator(q)
  const tap=q=>touch?at(q).tap():at(q).click()
  const level=async key=>{
    await expect(at('.game.'+key+' #loading')).toBeHidden()
    await expect(at('.game.'+key+' canvas')).toBeVisible()
    await at('[data-view="whole"][aria-pressed="true"]').waitFor()
    await expect(at('[data-view="back"]')).toBeDisabled()
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  }
  const sounds=()=>page.evaluate(()=>window.playingNoise())
  const got=async target=>expect.poll(async()=>{
    const values=await sounds()
    return target===0?!values.length:values.length===1&&Math.abs(values[0]-target)<.0002
  }).toBe(true)

  try{
    await page.goto(base.href)
    await expect(at('.cover img')).toHaveCount(3)
    await page.waitForFunction(()=>[...document.querySelectorAll('.cover img')].every(img=>img.complete&&img.naturalWidth>0))
    await tap('#credit')
    await expect(at('.credits li a')).toHaveText([
      'nvidia-simready/appliance-radio-old-a01@1',
      'nvidia-simready/appliance-toaster-a01@1'
    ])
    await expect(at('dialog p').first()).toContainText('港口使用原创程序模型')
    await tap('dialog summary')
    await tap('.licenses button:first-child')
    await expect(at('dialog pre')).toContainText('Permission')
    await tap('#dismiss')
    await expect(at('dialog')).toBeHidden()

    await tap('a.cover.d1')
    await level('d1')
    await got(0)
    await tap('#sound')
    await got(.028)
    await tap('#help')
    await got(0)
    await tap('#dismiss')
    await got(.028)
    await tap('#pan')
    await expect(at('#pan')).toHaveAttribute('aria-pressed','true')
    await tap('[data-view="tuning"]')
    await tap('[data-view="antenna"]')
    await tap('[data-view="back"]')
    await expect(at('[data-view="back"]')).toBeDisabled()
    await expect(at('#pan')).toHaveAttribute('aria-pressed','true')
    await tap('#pan')
    await tap('#fine summary')
    const slider=k=>at('[data-dial="'+k+'"]')
    await slider('tuning').fill('84.50')
    await slider('volume').fill('25')
    await got(.02)
    await expect(at('#frequency')).toHaveText('84.50 MHz')
    await expect(at('#noise b')).toHaveText('100%')
    await slider('antenna').fill('15')
    await got(0)
    await expect(at('#strength b')).toHaveText('50%')
    await expect(at('#noise b')).toContainText('0%')
    await page.waitForTimeout(1150)
    await expect(at('#success')).toBeHidden()
    await slider('antenna').fill('90')
    await got(.02)

    // A held pointer must still count as held if it stops moving on target.
    const control=slider('antenna')
    await control.scrollIntoViewIfNeeded()
    const box=await control.boundingBox()
    const x=box.x+box.width/2,y=box.y+box.height/2
    const cdp=touch&&await page.context().newCDPSession(page)
    if(touch)await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]})
    else{await page.mouse.move(x,y);await page.mouse.down()}
    await expect(at('#lock')).toHaveText('调节中')
    await expect(at('#strength b')).toContainText('70%')
    await expect(at('#noise b')).toContainText('25%')
    await got(.005)
    await page.waitForTimeout(1300)
    await expect(at('#success')).toBeHidden()
    if(touch)await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    else await page.mouse.up()
    await expect(at('#success')).toBeVisible()
    await got(0)
    await tap('#again')
    await level('d1')
    await expect(at('#angle')).toHaveText('90.0°')
    await got(.028)
    await tap('#sound')
    await got(0)

    await tap('#fine summary')
    await slider('tuning').fill('84.50')
    await slider('antenna').fill('45')
    await slider('volume').fill('36')
    await slider('volume').focus()
    await page.keyboard.down('ArrowLeft')
    await expect(at('#lock')).toHaveText('调节中')
    await expect(at('#volume')).toHaveText('35.0%')
    await page.waitForTimeout(1250)
    await expect(at('#success')).toBeHidden()
    await page.keyboard.up('ArrowLeft')
    await expect(at('#success')).toBeVisible()
    await tap('#success a')
    await level('d2')
    await tap('.brand')
    await expect(at('a.cover.d1 strong')).toContainText('再玩一次')
    await tap('a.cover.d2')
    await level('d2')
    await tap('[data-grade="4"]')
    await tap('#fine summary')
    await tap('#press')
    await expect(at('#state')).toHaveText('烘烤中')
    await tap('#help')
    await expect(at('dialog')).toBeVisible()
    const clock=await at('#reading').innerText()
    await page.waitForTimeout(850)
    await expect(at('#reading')).toHaveText(clock)
    await tap('dialog .primary')
    await tap('#cancel')
    await expect(at('#state')).toContainText('已取消')
    await tap('nav a[href="#d3"]')
    await level('d3')
    await expect(at('.manifest .current')).toHaveText('27')
    await at('canvas').focus()
    await page.keyboard.press('Space')
    await expect(at('#clock')).not.toHaveText('00:00.0')
    await tap('#help')
    await expect(at('#sheet')).toBeVisible()
    const timer=await at('#clock').innerText()
    await page.waitForTimeout(690)
    await expect(at('#clock')).toHaveText(timer)
    await tap('dialog .primary')
    await expect(at('#clock')).not.toHaveText(timer)
    await tap('#restart')
    await level('d3')
    await expect(at('#clock')).toHaveText('00:00.0')
    await expect(at('.manifest .sent')).toHaveCount(0)
    await tap('nav a[href="#d1"]')
    await level('d1')
    await got(0)
    assert.deepEqual(issues,[])
    console.log(touch?'375×812 模拟触屏':'1366×826 鼠标','选关、许可、帮助、回镜、噪声、精调、按住、键盘、重入通过')
  }finally{await page.close()}
}

try{
  console.log('Edge',browser.version())
  await check(false)
  await check(true)
}finally{await browser.close()}
