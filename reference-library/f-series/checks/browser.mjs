// End-to-end checks use only rendered UI, native pointer events and published
// model coordinates. No hooks into the simulator or changes to the game clock.
import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'

const lib=resolve(import.meta.dirname,'../..')
const workshop=resolve(lib,'../workshop')
const local=createRequire(resolve(workshop,'package.json'))
const {chromium}=local('playwright')
const {expect}=local('playwright/test')
const {viewCamera}=local('tsx/cjs/api').require(resolve(workshop,'player/camera-projection.ts'),import.meta.url)
const T=local('three')
const [site,choice]=process.argv.slice(2)
const tests={f2:['f2-beads',beads],f3:['f3-pizza',pizza],f1:['f1-dispatch',dispatch]}
assert(site&&(!choice||Object.hasOwn(tests,choice)),'请指定本机试玩地址和可选的关卡编号')
const url=/^https?:|^file:/i.test(site)?new URL(site):pathToFileURL(resolve(site))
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
      await driver.click('#pan')
      await expect(page.locator('#pan')).toHaveAttribute('aria-pressed','true')
      await driver.click('#pan')
      await test(driver)
      await expect(page.locator('#win')).toBeVisible({timeout:10000})
      if(process.env.F_SCREEN_DIR)await page.screenshot({path:resolve(process.env.F_SCREEN_DIR,label+'.png')})
      await driver.click('#again')
      await driver.ready()
      await expect(page.locator('#win')).toBeHidden()
      assert.deepEqual(errors,[])
      console.log('PASS',label)
    }catch(err){
      console.error(label,errors,(await page.locator('main').innerText({timeout:2000})).slice(-350))
      if(process.env.F_SCREEN_DIR)await page.screenshot({path:resolve(process.env.F_SCREEN_DIR,label+'-error.png')})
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


async function beads({find,tap,wait,click,ready,project}){
  const count=n=>expect(find('#filled')).toHaveText(n+' / 6 颗',{timeout:8500})
  await click('#bin1')
  await count(1)
  await click('#bin2')
  await count(2)
  await expect(find('#prompt')).toContainText('红珠被左匣')
  await click('#reload')
  await ready()
  await count(0)
  const xy=await project()
  await tap(xy(-1.2,3.871,.346))
  await expect(find('#prompt')).toContainText('下层')
  await tap(xy(-1.2,3.341,.346))
  await expect(find('#bin2')).toBeDisabled()
  await tap(xy(1.2,3.341,.346))
  await count(1)
  await wait(130)
  await expect(find('#bin2')).toHaveAttribute('data-color','金')
  for(const [i,n] of [2,0,1,2,1].entries()){
    await click('#bin'+n)
    await count(i+2)
  }
}

async function pizza({find,view,project,tap,wait,click,down,up,sweep,touch}){
  const eq=(q,v)=>expect(find(q)).toHaveText(v,{timeout:4500})
  const latch=async()=>{
    await expect(find('#switch')).toBeEnabled({timeout:5000})
    if(touch)await click('#switch')
    else{
      await view('switch')
      const xy=await project('switch')
      await tap(xy(.756,.727,.29))
    }
  }
  async function turn(id,from,to,held=false){
    await view(id)
    const xy=await project(id)
    const at=q=>{
      const a=q*Math.PI/180
      return xy((id==='power' ? .474 : .756)+.04625*Math.cos(a),.36+.04625*Math.sin(a),.283261)
    }
    await down(at(from));await wait(80)
    await sweep(10,475,t=>at(from+t*(to-from)))
    if(held){
      await wait(820)
      await eq('#top b','20');await eq('#bottom b','60')
      await expect(find('#switch')).toBeDisabled()
    }
    await up()
  }
  await expect(find('#switch')).toBeDisabled()
  await click('#power-more')
  await eq('#top b','30');await eq('#bottom b','30')
  await click('#power-less')
  await eq('#power-value','40')
  await turn('power',38.8,-4.4)
  await eq('#power-value','80')
  await turn('share',28,55,true)
  await latch()
  await eq('#phase','第二段 · 上色')
  await click('#power-less')
  await click('#share-more');await click('#share-more')
  await eq('#top b','45');await eq('#bottom b','15')
  await latch()
  await eq('#phase','开门出炉')
  await expect(find('[data-view=door]')).toHaveAttribute('aria-pressed','true')
  await wait(250)
  const xy=await project('door')
  const arc=t=>{
    const a=t*92*Math.PI/180
    return xy(0,.208+.535*Math.cos(a)-.043905*Math.sin(a),.2965+.535*Math.sin(a)+.043905*Math.cos(a))
  }
  await down(arc(0));await wait(80)
  await sweep(16,800,arc)
  await wait(450)
  await expect(find('#time')).toHaveText(/炉门 (8\d|90)°/)
  await expect(find('#prompt')).toContainText('松手')
  await expect(find('#win')).toBeHidden()
  await up()
}

async function dispatch({find,view,project,down,up,sweep,wait,click}){
  await view('grid')
  const xy=await project('grid')
  async function drag(x,z,dx,dz,hold=false){
    await down(xy(x,.27,z));await wait(70)
    await sweep(9,410,t=>xy(x+t*dx,.27,z+t*dz))
    await wait(85)
    if(!hold)await up()
  }
  const check=n=>expect(find('#steps')).toHaveText('已挪 '+n+' 步')
  await drag(-1.6,-.8,2.4,0)
  await expect(find('#prompt')).toContainText('挡住')
  await check(0)
  const path=[[-2.4,1.2,0,-.8],[1.6,-.4,0,1.6],[-1.2,0,.8,0],[-1.6,1.2,0,-.8],
    [0,1.6,-1.6,0],[.8,-.4,0,1.6],[-.4,0,1.6,0],[0,-1.2,0,2.4],[-1.6,-.8,3.2,0]]
  await drag(...path[0])
  await drag(...path[1])
  await check(2)
  // Both ends of the school bus are occupied. Opposite pulls cannot
  // jump either neighbor or enter a new move in the undo stack.
  await drag(0,1.6,-.8,0)
  await expect(find('#prompt')).toContainText('挡住')
  await drag(0,1.6,.8,0)
  await expect(find('#prompt')).toContainText('挡住')
  await check(2)
  await click('#undo');await check(1)
  await click('#undo');await check(0)
  for(const [i,row] of path.slice(0,-1).entries()){
    await drag(...row)
    await check(i+1)
  }
  await expect(find('#route1 b')).toHaveText('就位')
  await view('rescue');await view('fire');await view('grid')
  await drag(...path.at(-1),true)
  await wait(410)
  await expect(find('#win')).toBeHidden()
  await up()
  await check(9)
  await expect(find('#win h2')).toHaveText('最短路线！',{timeout:8000})
}
