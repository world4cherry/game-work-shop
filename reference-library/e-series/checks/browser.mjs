// End-to-end checks use only rendered UI, native pointer events and published
// model coordinates. No hooks into the simulator or changes to the game clock.
import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'

const lib=resolve(import.meta.dirname,'../..')
const workshop=resolve(lib,'../workshop')
const local=createRequire(resolve(workshop,'package.json'))
const {chromium}=local('playwright')
const {expect}=local('playwright/test')
const {viewCamera}=local('tsx/cjs/api').require(resolve(workshop,'player/camera-projection.ts'),import.meta.url)
const T=local('three')
const [site,choice]=process.argv.slice(2)
const tests={e3:['e3-air-hockey',hockey],e2:['e2-garden',garden],e1:['e1-lights',lights]}
assert(site&&(!choice||Object.hasOwn(tests,choice)),'请指定本机试玩地址和可选的关卡编号')
const url=new URL(site)
assert(url.protocol==='file:'&&!url.host||url.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname))
const browser=await chromium.launch({headless:true,channel:'msedge'})
try {
  for(const k of choice?[choice]:Object.keys(tests))for(const touch of [false,true]){
    const [id,test]=tests[k]
    const level=JSON.parse(readFileSync(resolve(lib,id,'example/level.json'),'utf8'))
    const page=await browser.newPage({viewport:touch?{width:390,height:844}:{width:1200,height:800},hasTouch:touch})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,180))})
    const label=k+(touch?' touch':' mouse')
    try{
      url.hash=k
      await page.goto(url.href)
      const driver=await controls(page,touch,level)
      await driver.ready()
      await driver.click('#help')
      await expect(page.locator('#sheet')).toBeVisible()
      await driver.click('#close')
      await driver.click('#in')
      await driver.click('#out')
      await driver.view('whole')
      await test(driver)
      await expect(page.locator('#win')).toBeVisible({timeout:10000})
      await driver.click('#again')
      await driver.ready()
      await expect(page.locator('#win')).toBeHidden()
      assert.deepEqual(errors,[])
      console.log('PASS',label)
    }catch(err){
      console.error(label,errors,(await page.locator('main').innerText({timeout:2000})).slice(-350))
      throw err
    }finally{await page.close()}
  }
}finally{await browser.close()}

async function controls(page,touch,level){
  const find=q=>page.locator(q),wait=ms=>page.waitForTimeout(ms)
  const client=touch?await page.context().newCDPSession(page):null
  const send=(type,x,y)=>client.send('Input.dispatchTouchEvent',{type,touchPoints:x===undefined?[]:[{x,y,id:1}]})
  const down=async([x,y])=>{
    if(touch)await send('touchStart',x,y)
    else{await page.mouse.move(x,y);await page.mouse.down()}
  }
  const move=([x,y])=>touch?send('touchMove',x,y):page.mouse.move(x,y)
  const up=()=>touch?send('touchEnd'):page.mouse.up()
  const tap=async p=>{await down(p);await wait(60);await up();await wait(95)}
  const click=q=>touch?find(q).tap({timeout:5000}):find(q).click({timeout:5000})
  const ready=async()=>{
    await expect(find('[data-view=whole]')).toHaveAttribute('aria-pressed','true',{timeout:14000})
    await wait(240)
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'水平越界')
  }
  async function project(name='whole'){
    const {x,y,width,height}=await find('#world').boundingBox()
    const rig=viewCamera(level)
    rig.fit(width,height,false)
    rig.framing.select(level.scene.framing.profile,{insets:{top:10,bottom:10,left:10,right:10}})
    rig.orbit.select(name)
    rig.camera.updateMatrixWorld(true)
    return (a,b,c)=>{
      const p=new T.Vector3(a,b,c).project(rig.camera)
      return [x+(1+p.x)*width/2,y+(1-p.y)*height/2]
    }
  }
  async function view(name){
    await click('[data-view="'+name+'"]')
    if(name!=='back')await expect(find('[data-view="'+name+'"]')).toHaveAttribute('aria-pressed','true')
    await wait(180)
  }
  async function sweep(n,duration,at){
    const start=performance.now()
    for(let i=1;i<=n;i++){
      await wait(Math.max(0,duration*i/n-(performance.now()-start)))
      await move(at(i/n))
    }
  }
  return {find,click,wait,down,up,tap,move,sweep,view,ready,project,level,touch}
}

async function hockey({find,view,down,up,sweep,wait,click,ready,project}){
  async function hit(dx){
    await view('top')
    const xy=await project('top')
    await down(xy(0,.305,1.15))
    await wait(85)
    await sweep(8,300,t=>xy(dx*t,.305,1.15))
    await sweep(10,dx?430:360,t=>xy(dx,.305,1.15-1.98*t))
  }
  await hit(0)
  await up()
  await expect(find('#serve')).toBeHidden()
  await expect(find('#serve')).toBeVisible({timeout:26000})
  await expect(find('#meters')).toContainText('0 / 3')
  await expect(find('#meters')).toContainText('1 次击球')
  await click('#serve')
  await ready()
  await expect(find('#meters')).toContainText('1 次击球')
  await click('#restart')
  await ready()
  await expect(find('#meters')).toContainText('0 次击球')
  for(const [i,dx] of [.316,-.316,.316].entries()){
    await hit(dx)
    if(!i){
      await expect(find('#prompt')).toContainText('松开击槌',{timeout:7000})
      await wait(550)
      await expect(find('#meters')).toContainText('0 / 3')
      await expect(find('#serve')).toBeHidden()
    }
    await up()
    await expect(find('#meters')).toContainText((i+1)+' / 3',{timeout:10500})
    if(i<2)await ready()
  }
  await expect(find('#win')).toContainText('三击全中',{timeout:4000})
}

async function garden({find,view,down,up,move,sweep,click,wait,project}){
  const xy=await project()
  const align=async(from,to)=>{
    await down(xy(from,.445,-.289))
    await sweep(12,420,t=>xy(from+(to-from)*t,.445,-.289))
    await up()
  }
  async function spray(name,count){
    await expect(find('#prompt')).toContainText(name+'可喷',{timeout:16000})
    await click('#trigger')
    await expect(find('#meters')).toContainText('已喷 '+count+' / 3')
  }
  const btn=await find('#trigger').boundingBox()
  await down([btn.x+15,btn.y+15]);await move([btn.x-30,btn.y]);await up()
  await expect(find('#meters')).toContainText('扣动 0 次')
  await spray('中盆',1)
  await wait(240)
  await click('#trigger')
  await expect(find('#meters')).toContainText('扣动 2 次')
  await expect(find('#meters')).toContainText('已喷 1 / 3')
  await align(0,.4)
  await spray('右盆',2)
  await view('trigger')
  await view('back')
  await align(.4,-.4)
  await spray('左盆',3)
  await expect(find('#win')).toContainText('扣动扳机 4 次',{timeout:4000})
}

async function lights({find,view,tap,down,up,move,wait,click,ready,project,level}){
  const xy=await project()
  const face=(n,edge=false)=>{
    const [x,,z]=level.objects.find(o=>o.id==='s'+n).position
    return xy(x+(edge?.018:0),.101,z)
  }
  const p=face(1,true)
  await down(p)
  await wait(250)
  await expect(find('#meters')).toContainText('拨动 0 次')
  await move([p[0]+55,p[1]])
  await up()
  await expect(find('#meters')).toContainText('拨动 0 次')
  for(const n of [1,3,8])await tap(face(n,true))
  await expect(find('#prompt')).toContainText('1 盏单圈灯')
  await expect(find('#win')).toBeHidden()
  await view('left')
  await view('back')
  await expect(find('#meters')).toContainText('拨动 3 次')
  await click('#restart')
  await ready()
  for(const n of [1,3,5,7,6])await tap(face(n))
  await expect(find('#win')).toContainText('共拨动 5 次',{timeout:5000})
}
