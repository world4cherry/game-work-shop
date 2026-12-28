// Isolated performance comparison. Run outside all graded windows.
// 3 alternating 60-second measurements per view, identical real mouse path.
import {join,resolve} from 'node:path'
import {readFileSync} from 'node:fs'
import {performance} from 'node:perf_hooks'
import {setTimeout as pause} from 'node:timers/promises'
import assert from 'node:assert/strict'
import {run,hash,sample,store} from './browser.mjs'
import {trial} from '../../workshop/experiments/lens-comparison/cases.mjs'

import {plan} from './geometry.mjs'
const [folder,...extra]=process.argv.slice(2)
assert(folder&&!extra.length,'performance.mjs NEW_OUTPUT')
const {budget}=plan
assert.deepEqual([budget.minutes,budget.pairs,budget.viewport,budget.camera],[1,3,[1280,720],'natural@1'])
const median=vs=>vs.slice().sort((a,b)=>a-b)[1]
const pct=(values,q)=>values.slice().sort((a,b)=>a-b)[Math.ceil(values.length*q)-1]
const view={width:1280,height:720}
const path=[[50,240],[195,240],[195,284],[50,284],[50,240]]
// Check actual production responses and uninstrumented player pixels before
// measuring. Neither a test-only observer nor a sampling screenshot runs in
// the timed interval.
async function responses(page,build,code){
  const requests=[]
  const collect=response=>requests.push(response)
  page.on('response',collect)
  await page.reload()
  await page.waitForSelector('canvas[data-ready]')
  await page.evaluate(()=>document.fonts.ready)
  page.off('response',collect)
  const expected=code==='legacy'?sample('interaction'):trial(sample('interaction'),code)
  const urls={}
  for(const response of requests){
    const path=new URL(response.url()).pathname
    if(!/\.js$|\.glb$|\/(?:level|art)\.json$/.test(path))continue
    const bytes=await response.body()
    urls[path]=hash(bytes)
    if(path.endsWith('.js'))assert.equal(urls[path],hash(readFileSync(join(build,path))))
    if(path.endsWith('.glb'))assert.equal(urls[path],path.split('/').pop().slice(0,-4))
    if(path.endsWith('/level.json'))assert.deepEqual(JSON.parse(bytes),expected)
    if(path.endsWith('/art.json'))assert.deepEqual(JSON.parse(bytes),sample('interaction','art'))
  }
  assert(urls['/levels/interaction/3/level.json'])
  assert(urls['/levels/interaction/3/art.json'])
  assert(Object.keys(urls).some(p=>p.endsWith('.js')))
  for(const asset of sample('interaction','art').assets)assert(urls['/models/'+asset.sha256+'.glb'])
  assert.equal(await page.evaluate(()=>typeof window.observe),'undefined')
  return {profile:expected.scene.framing?.profile??'legacy',urls}
}
async function checkMotion(page,photos){
  const [turn,back]=await page.evaluate(async images=>{
    const arrays=[]
    for(const src of images){
      const img=new Image()
      img.src='data:image/png;base64,'+src
      await img.decode()
      const c=document.createElement('canvas')
      c.width=img.naturalWidth
      c.height=img.naturalHeight
      const ctx=c.getContext('2d')
      ctx.drawImage(img,0,0)
      arrays.push(ctx.getImageData(0,0,c.width,c.height).data)
    }
    return arrays.slice(1).map(pixels=>{
      let changed=0
      for(let i=0;i<pixels.length;i+=4){
        if([0,1,2].some(j=>Math.abs(pixels[i+j]-arrays[0][i+j])>15))changed++
      }
      return changed
    })
  },photos.map(p=>p.toString('base64')))
  assert(turn>1000&&back<turn*.1,'warm-up camera did not rotate and return: '+[turn,back])
  return {turn,back,frames:photos.map(hash)}
}
await run(folder,async({dir,info,open})=>{
  const samples={legacy:[],C:[]}
  for(let i=0;i<3;i++)for(const code of ['legacy','C']){
    const build=resolve('dist')
    const {page,errors}=await open({id:'interaction',code,...view,build})
    const key=code+'-'+(i+1)
    try{
      const actual=await responses(page,build,code)
      const common=Object.fromEntries(Object.entries(actual.urls).filter(([k])=>!k.endsWith('/level.json')))
      common.index=hash(readFileSync(join(build,'index.html')))
      if(info.common)assert.deepEqual(common,info.common,'player, model or art changed')
      else info.common=common
      const start=await page.evaluate(()=>{
        const canvas=document.querySelector('canvas')
        const w=canvas.width,h=canvas.height
        const gl=canvas.getContext('webgl2')
        const ext=gl.getExtension('WEBGL_debug_renderer_info')
        return {w,h,dpr:devicePixelRatio,device:ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),
          visible:document.visibilityState,status:document.querySelector('#status').textContent}
      })
      assert(start.device&&start.visible==='visible')
      assert.equal(start.w,view.width)
      assert.equal(start.h,view.height)
      if(info.host)assert.deepEqual(start,info.host)
      else info.host=start
      const photo=async label=>{
        await page.waitForTimeout(300)
        return page.screenshot({path:join(dir,key+'-'+label+'.png')})
      }
      const before=await photo('before')
      await page.mouse.move(...path[0])
      await page.mouse.down()
      await page.mouse.move(...path[1],{steps:25})
      const moved=await photo('turn')
      await page.mouse.move(...path[0],{steps:25})
      await page.mouse.up()
      actual.motion=await checkMotion(page,[before,moved,await photo('back')])
      store(dir,key+'-warm.json',actual)
      await page.waitForTimeout(3000)
      const recording=page.evaluate(()=>new Promise(done=>{
        const frames=[]
        let hidden=document.visibilityState!=='visible'
        const hide=()=>{if(document.visibilityState!=='visible')hidden=true}
        document.addEventListener('visibilitychange',hide)
        const draw=t=>{
          if(document.visibilityState!=='visible')hidden=true
          frames.push(t)
          if(t-frames[0]<60000)requestAnimationFrame(draw)
          else{
            document.removeEventListener('visibilitychange',hide)
            done({frames,hidden})
          }
        }
        requestAnimationFrame(draw)
      }))
      const t0=performance.now()
      for(let n=0;n<10;n++){
        await pause(Math.max(0,t0+n*6000+400-performance.now()))
        await page.mouse.move(...path[0])
        await page.mouse.down()
        for(const xy of path.slice(1))await page.mouse.move(...xy,{steps:24})
        await page.mouse.up()
      }
      const lastInput=performance.now()-t0
      const {frames,hidden}=await recording
      assert(lastInput<60000,'input path overrun')
      assert(!hidden&&errors.length===0)
      const values=frames.slice(1).map((v,k)=>v-frames[k])
      const row={key,build:hash(readFileSync(join(build,'index.html'))),count:values.length,
        elapsed:frames.at(-1)-frames[0],p95:pct(values,.95),p99:pct(values,.99),max:Math.max(...values)}
      store(dir,key+'.json',{path,frames,start,actual,lastInput,errors,row})
      info.cases.push(row)
      console.log(JSON.stringify(row))
      samples[code].push(row.p95)
    }finally{await page.close()}
  }
  assert.equal(info.cases.length,6)
  assert(info.cases.every(x=>x.build===info.common.index&&x.elapsed>=60000&&x.count>0))
  info.medians={reference:median(samples.legacy),candidate:median(samples.C)}
  info.ratio=info.medians.candidate/info.medians.reference
  console.log(info.medians,info.ratio)
  assert(info.ratio<=budget.maxMedianP95Ratio)
})
