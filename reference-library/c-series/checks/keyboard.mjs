// Keyboard-only browser journey. Tab and native keys, no scripted focus,
// model mutations, media mocks or author/observer ports.
import {createRequire} from 'node:module'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const {chromium}=createRequire(new URL('../../../workshop/package.json',import.meta.url))('playwright')
const [address,output]=process.argv.slice(2)
assert(/^http:\/\/127\.0\.0\.1:\d+\/$/.test(address)&&output,'需要本机站点和新目录')
mkdirSync(output)
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio','--use-fake-device-for-media-stream']})
const context=await browser.newContext({viewport:{width:1240,height:760},permissions:[]})
const page=await context.newPage()
const events=[],errors=[]
page.on('pageerror',e=>errors.push(e.message))
const UI=q=>page.locator(q)
const key=s=>page.keyboard.press(s)
const wait=async q=>UI(q).waitFor({timeout:16000})
const see=async(q,line)=>UI(q).filter({hasText:line}).waitFor({timeout:20000})
async function tab(q,back=false){
  await wait(q)
  for(let i=0;i<52;i++){
    if(await UI(q+':focus').count())return
    await key(back?'Shift+Tab':'Tab')
  }
  assert.fail('键盘无法聚焦 '+q)
}
async function choose(q,back=false){
  await tab(q,back)
  await key('Enter')
}
async function mark(title){
  assert.deepEqual(errors,[])
  const current=await page.evaluate(()=>({
    hash:location.hash,focus:document.activeElement?.getAttribute('aria-label')||document.activeElement?.textContent?.trim().slice(0,25),
    hint:document.querySelector('#advice')?.innerText,won:!document.querySelector('#success').hidden
  }))
  events.push({title,...current})
  console.log(title)
}
async function ready(id){
  await wait('.lesson.'+id+' canvas[data-ready="1"]')
}
try{
  await page.goto(address+'#c1')
  await ready('c1')
  const tall='button[data-body="tall"]'
  await tab(tall)
  await page.keyboard.down('Space')
  await page.waitForTimeout(450)
  assert.equal(await UI('#count-tall').innerText(),'0')
  await key('Tab')
  await page.keyboard.up('Space')
  await page.waitForTimeout(350)
  assert.equal(await UI('#count-tall').innerText(),'0')
  await mark('C1 持续按住且失焦取消')
  await choose('button[data-body="short"]')
  await see('#count-short','1')
  await choose(tall,true)
  await see('#count-tall','1')
  await page.waitForTimeout(420)
  await key('Space')
  await wait('#success')
  await mark('C1 有效释放计数并回位')
  await choose('#success a')
  await ready('c2')
  await tab('.assist input')
  await key('ArrowRight')
  await see('#ready','未合严')
  assert(await UI('button[data-body="kettle"]').isDisabled())
  await key('End')
  await see('#ready','已合严')
  await key('ArrowLeft')
  await see('#ready','未合严')
  assert(await UI('button[data-body="kettle"]').isDisabled())
  await mark('C2 半合不能开与重新开盖失去许可')
  await key('End')
  await see('#ready','已合严')
  await choose('button[data-body="kettle"]')
  await wait('#success')
  await mark('C2 合盖后键盘通电')
  await choose('#success a')
  await ready('c3')
  const press=k=>choose('[data-key="'+k+'"]')
  await choose('#guide')
  await wait('dialog[open]')
  await key('Escape')
  await choose('#door')
  await see('#cassette','仓门打开')
  await choose('[data-tape="intro"]',true)
  await see('#cassette','预告带')
  await choose('#door')
  await see('#advice','播放键')
  await press('play')
  await wait('[data-task="0"].done')
  await mark('C3 选带与正常播放')
  await choose('[data-source="1"]',true)
  await tab('#tuning')
  await key('End')
  for(let i=0;i<24;i++)await key('ArrowLeft')
  await see('#fm-number','87.6')
  await tab('#antenna')
  for(let i=0;i<4;i++)await key('PageUp')
  await see('#station-name','声音来信')
  await wait('[data-task="1"].done')
  await mark('C3 键盘调频和天线')
  await choose('[data-source="2"]',true)
  await choose('#door')
  await see('#cassette','仓门打开')
  await choose('[data-tape="message"]',true)
  await see('#cassette','空白留言带')
  await choose('#door')
  await see('#advice','红圈')
  await press('rec')
  await wait('.choice:focus')
  await key('Tab')
  assert.equal(await UI('#voice:focus').count(),1)
  await key('Tab')
  assert.equal(await UI('#sample:focus').count(),1)
  await key('Space')
  await see('#cassette','示例')
  await wait('[data-key="rec"]:focus')
  await mark('C3 键盘选择示例并返回录音键')
  await press('rew')
  await see('#advice','按播放键')
  await press('play')
  await see('#success','示例留言')
  await mark('C3 完整回听示例')
  await choose('#success a')
  await wait('.home')
  assert.deepEqual(errors,[])
} catch(e){
  await page.screenshot({path:join(output,'failure.png'),fullPage:true})
  throw e
} finally {
  writeFileSync(join(output,'keyboard.json'),JSON.stringify({version:browser.version(),events,errors},null,2),{flag:'wx'})
  await browser.close()
}
