// Black-box check of the unpacked product. No imports from engine, player,
// repository fixtures, or development dependencies. Do not edit the original.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {cpSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
const [kit,output,...choices]=process.argv.slice(2)
const root=resolve(kit),out=resolve(output)
const lib=join(root,'reference-library')
const {chromium}=createRequire(join(root,'author/package.json'))('playwright')
const read=path=>readFileSync(path,'utf8')
const index=JSON.parse(read(join(lib,'case-index.json')))
const edits={
  C3:['c3-radio/app/programs','frequency: 78.5','frequency: 78.8'],
  D1:['d-series/radio','step: 0.05','step: 0.1'],
  D2:['d2-toaster/app/toast','brown(heat * shades[setting])','brown(heat * heat * shades[setting] * 0.45)'],
  D3:['d-series/port/shift','code: "27"','code: "32"'],
  E1:['e-series/app','双圈亮 \' + hits','双圈待亮 \' + (4 - hits)'],
  E2:['e-series/app','已喷 \' + count','待喷 \' + (3 - count)'],
  E3:['e-series/app',' + goals + " / 3</b>',' + (3 - goals) + " 球待进</b>'],
  F1:['f-series/panel','"已挪 " + n + " 步"','"挑战剩余 " + Math.max(0, 9 - n) + " 步"'],
  F2:['f-series/beads','return "第 " + (wrong + 1)','return "请重装，误差始于第 " + (wrong + 1)'],
  F3:['f-series/panel','(dir === "less" ? 1 : -1) / spec.steps','(dir === "less" ? 2 : -2) / spec.steps']
}
function adapt(src,code){
  const dir=join(out,code)
  cpSync(src,dir,{recursive:true,errorOnExist:true,force:false})
  function edit(name,from,to){
    const file=join(dir,'code',name+'.js')
    const s=read(file)
    assert(s.includes(from),code+' 需要复核该项改编的源码位置 '+name)
    writeFileSync(file,s.replaceAll(from,to))
  }
  const p=join(dir,'lessons.json'),data=JSON.parse(read(p))
  const key=code.toLowerCase(),game=data.games[key]
  game.level.id='try-'+key
  game.art.navigation[0].id=game.level.id
  data.games={[key]:game}
  edit(...edits[code])
  if(code==='C3')edit('c3-radio/app/programs','小镇气象台','旅行天气台')
  if(code==='D2'){
    game.level.signals.find(s=>s.id==='correct').range=[3,3]
    edit('d2-toaster/app/toast','setting === 4','setting === 3')
    edit('d-series/ui','4 档','3 档')
    edit('d-series/panel','4 档','3 档')
    edit('d-series/panel','红点对准 4 了','红点对准 3 了')
    edit('d-series/ui','比平时的 3 档再深一档','今天用 3 档轻烤')
  }
  writeFileSync(p,JSON.stringify(data))
  return dir
}
async function exercise(browser,dir,code,copy){
  const child=spawn(process.execPath,['--permission','--allow-fs-read='+dir,join(dir,'start.mjs')],{
    cwd:dir,env:{...process.env,Path:'',PATH:'',NODE_PATH:'',NODE_OPTIONS:''},stdio:['ignore','pipe','inherit']})
  const label=code+(copy?'-edit':'-original')
  const errors=[],requests=[]
  const page=await browser.newPage({viewport:{width:1200,height:800},serviceWorkers:'block'})
  page.setDefaultTimeout(22000)
  const el=s=>page.locator(s)
  const see=(s,text)=>el(s).filter({hasText:text}).first().waitFor()
  const tap=s=>el(s).click()
  try{
    const url=await Promise.race([once(child.stdout,'data').then(([b])=>b.toString().trim()),
      once(child,'exit').then(()=>{throw Error('站点启动失败')})])
    assert.match(url,/^http:\/\/127\.0\.0\.1:\d+\/$/)
    for(const path of ['start.mjs','verification/solution.json','case-index.json','AGENTS.md']){
      assert.equal((await fetch(url+path)).status,404,path)
    }
    await page.route('**/*',route=>{
      const target=route.request().url()
      if(!target.startsWith(url)){errors.push(target);return route.abort()}
      requests.push(target.slice(url.length))
      return route.continue()
    })
    page.on('pageerror',e=>errors.push(e.message))
    page.on('response',r=>{if(r.status()>=400)errors.push(r.url())})
    await page.goto(url+'#'+code.toLowerCase())
    await el('canvas').first().waitFor()
    switch(code){
      case 'C3':
        await el('#world[data-ready="1"]').waitFor()
        await tap('[data-source="1"]')
        for(let i=0;i<4;i++)await el('#antenna').press('PageUp')
        await el('#tuning').press('Home')
        for(let i=0;i<(copy?28:25);i++)await el('#tuning').press('ArrowRight')
        await see('#fm-number',copy?'78.8':'78.5')
        await see('#station-name',copy?'旅行天气台':'小镇气象台')
        break
      case 'D1':{
        const dial=el('[data-dial="tuning"]')
        await see('#frequency','MHz')
        assert.equal(Number(await dial.getAttribute('step')),copy?.1:.05)
        break
      }
      case 'D2':
        await see('#state','准备烘烤')
        await see('body',copy?'今天用 3 档轻烤':'比平时的 3 档再深一档')
        await tap('#fine summary')
        await tap('#press');await see('#state','烘烤中');await tap('#cancel')
        await see('#state','已取消 · 压杆回顶')
        assert(await el('#success').isHidden())
        await tap('[data-grade="4"]');await tap('#press')
        if(copy){
          await see('#state','请重烤')
          assert(await el('#success').isHidden())
          await tap('[data-grade="3"]');await tap('#press')
        }
        await see('#success',copy?'3 档':'4 档')
        break
      case 'D3': await see('main',copy?'32 号箱':'27 号箱');break
      case 'E1': await see('#meters',copy?'双圈待亮':'双圈亮');break
      case 'E2':
        await see('#prompt','中盆可喷')
        await tap('#trigger')
        await see('#meters',copy?'待喷 2 / 3':'已喷 1 / 3')
        break
      case 'E3': await see('#meters',copy?'3 球待进':'0 / 3');break
      case 'F1': await see('#steps',copy?'挑战剩余 9 步':'已挪 0 步');break
      case 'F2':
        await tap('#bin2')
        await see('#prompt',copy?'误差始于第 1 层':'第 1 层需要')
        break
      case 'F3':
        await see('#power-value','40')
        await tap('#power-more')
        await see('#power-value',copy?'80':'60')
        break
    }
    assert(requests.includes('code/'+edits[code][0]+'.js'),label)
    await page.screenshot({path:join(out,label+'.png')})
    assert.deepEqual(errors,[])
    console.log('PASS',label,requests.length)
  }catch(e){
    console.error('FAIL',label,errors,e.message,(await page.innerText('body').catch(()=>'' )).slice(-300))
    process.exitCode=1
  }finally{
    writeFileSync(join(out,label+'.json'),JSON.stringify({requests,errors}))
    await page.close()
    child.kill()
  }
}
const codes=index.applications.examples.map(e=>e.code)
assert.deepEqual(Object.keys(edits).sort(),[...codes].sort())
mkdirSync(out)
const browser=await chromium.launch({channel:'msedge',args:['--mute-audio']})
try{
  for(const code of choices.length?choices:codes){
    assert(codes.includes(code))
    const src=join(lib,code[0].toLowerCase()+'-series/demo')
    await exercise(browser,src,code,false)
    await exercise(browser,adapt(src,code),code,true)
  }
}finally{await browser.close()}
