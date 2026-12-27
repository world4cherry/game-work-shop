// Run from workshop: node --import tsx ../qa/foundation/q04-q05.mjs [observe-build]
// All positive input paths use Edge's native pointer delivery. No direct assignment
// to player state, controls, DOM input handlers, pose or clock.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {mkdirSync,mkdtempSync,readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {preview,browserReady} from '../../workshop/tools/serve.mjs'
import {validate} from '../../workshop/contracts/validate.ts'
import {validateArt} from '../../workshop/contracts/art.ts'
import {fixture,install,sha} from './q04-q05-scene.mjs'
import {checkPose,limits} from './q04-q05-oracle.mjs'

const ws=resolve(import.meta.dirname,'../../workshop')
const {chromium}=createRequire(join(ws,'package.json'))('playwright')
const build=resolve(ws,process.argv[2]??'dist-test')
assert(process.argv.length<=3)
const stamp=()=>Object.fromEntries(['index.html',...readdirSync(join(build,'assets')).sort().map(f=>'assets/'+f)]
  .map(name=>[name,sha(readFileSync(join(build,name)))]))
const sourceHash=()=>Object.fromEntries(['q04-q05.mjs','q04-q05-oracle.mjs','q04-q05-scene.mjs']
  .map(n=>[n,sha(readFileSync(join(import.meta.dirname,n)))]))
const modes=['mouse','touch']
const plan=[[390,844],[360,800],[430,932],[1280,720]].flatMap(([width,height])=>modes.map(mode=>({width,height,mode})))
const taps=['short','long','repeat','outside','cancel']
const shots=['q04','pressed','trigger','oven','opened','oven-overlay','radio','key','knobs','radio-overlay']
const hi=.00045572221279144287,lo=-.008315280079841614,travel=.018670998513698578
const coordinates={top:['push',0,.003],bottom:['latch',0,.003],trigger:['push',0,12],key:['push',hi,lo],
  front:['swing',0,90],a:['coarse',0,120],b:['fine',0,360],panel:['tray',0,travel]}
mkdirSync(join(ws,'evidence'),{recursive:true})
const out=mkdtempSync(join(ws,'evidence/q04-q05-'))
console.log(out)
const save=(name,value)=>writeFileSync(join(out,name),JSON.stringify(value,null,2)+'\n',{flag:'wx'})
const result={status:'incomplete',production:false,build:stamp(),qa:sourceHash(),limits,errors:[],images:[],completed:[],
  poses:0,pressReleases:0,controlEvents:0,maxErrors:{meters:0,angleDeg:0,relativeScale:0,projectionPx:0},
  browser:'',input:'local Edge mouse and CDP touch',rejections:[]}
save('plan.json',{plan,taps,shots,coordinates,limits,build:result.build,qa:result.qa})
const scenes=Object.fromEntries(['q04','oven','radio'].map(id=>[id,fixture(id)]))
for(const scene of Object.values(scenes))install(out,scene)
const levels=join(out,'levels')
const host=preview(build,0,undefined,undefined,undefined,levels)
await browserReady(host)
const url='http://127.0.0.1:'+host.address().port
let browser,page,run,current
const shift=([x,y],a,b=0)=>[x+a,y+b]
const state=(s,id,part)=>s.controls[id][coordinates[part][0]]
const object=(s,id)=>s.objects.find(o=>o.id===id)
const close=(a,b,tol=1e-8)=>assert(Math.abs(a-b)<=tol,current?.name+' '+a+' != '+b)
const difference=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]))
function pose(s,id,part,q){
  const c=state(s,id,part),r=s.parts[id][part]
  close(c.q,q,part==='front'||part==='a'||part==='b'?limits.angleDeg:limits.meters)
  for(const k of ['q','committed','ratio','index','on','value','activations','active','enabled'])
    assert.equal(r[k],c[k],id+'/'+part+' '+k)
  const expected=checkPose(s,id,part,q)
  result.poses++
  for(const [k,v] of Object.entries(expected.errors))result.maxErrors[k]=Math.max(result.maxErrors[k],v)
  run.measurements.push({sample:s.sample,...expected})
}
const shot=async name=>{
  const path=run.id+'-'+name+'.png'
  const bytes=await page.screenshot({path:join(out,path),animations:'disabled'})
  result.images.push({name:path,sha256:sha(bytes)})
  run.images.push(name)
}
const overlay=async name=>{
  await page.getByRole('button',{name:'显示碰撞'}).click()
  assert(await page.locator('#physics-overlay').evaluate(c=>!c.hidden&&getComputedStyle(c).pointerEvents==='none'&&
    c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(x=>x>0)))
  await shot(name+'-overlay')
  await page.getByRole('button',{name:'隐藏碰撞'}).click()
}
const painted=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)))))
async function sample(){
  const row=await page.evaluate(()=>{
    const s=window.observe(-2),f=s.frames[0]
    return {time:performance.now(),tick:s.tick,received:s.raw.received,level:s.raw.id,gesture:s.gesture,capture:s.capture,
      viewReady:s.viewReady,projection:s.projection,screen:s.screen,parts:s.parts,controls:s.controls,orbit:s.orbit,
      objects:f.objects.map(({id,position,rotation,dragging,on})=>({id,position,rotation,dragging,on})),
      status:document.querySelector('#status').textContent,presenting:s.presentation.active,last:s.input.at(-1)}
  })
  assert(row.viewReady&&!row.presenting&&!object(row,'win').on)
  row.sample=run.samples.length
  run.samples.push(row)
  return row
}
async function begin(name){
  current={name,initial:(await sample()).sample,sent:[]}
  run.steps.push(current)
  return run.samples[current.initial]
}
function inactive(s){
  assert.equal(s.capture,null)
  assert.equal(s.gesture,'idle')
  for(const map of Object.values(s.controls))for(const c of Object.values(map))assert(!c.active)
  assert(!s.objects.some(o=>o.dragging))
}
async function collect(){
  const start=run.samples[current.initial]
  await page.waitForFunction(()=>{const s=window.observe(-2);return s.tick>=(s.input.at(-1)?.tick??0)+7})
  const proof=await page.evaluate(({tick,received})=>{
    const s=window.observe(tick,-1,received)
    return {inputs:s.input,frames:s.frames.filter(f=>f.tick>tick)
      .map(f=>({tick:f.tick,controls:f.controls,partInputs:f.partInputs??[],controlEvents:f.controlEvents??[],legacy:f.inputs}))}
  },start)
  const final=await sample()
  current.final=final.sample
  Object.assign(current,proof)
  inactive(final)
  assert.equal(proof.inputs.filter(e=>e.type==='pointerdown').length,1,current.name)
  assert.equal(proof.inputs[0].pointerType,run.mode)
  const {target,part}=current
  if(target){
    const control=coordinates[part][0]
    const records=proof.inputs.filter(e=>e.capturedPart)
    assert(records.length>=2)
    assert.equal(records[0].hitId,target)
    assert.equal(records[0].hitPart,part)
    assert.equal(records[0].hitPartId,start.parts[target][part].partId)
    assert.equal(proof.inputs.filter(e=>e.termination).length,1)
    const applied=proof.frames.flatMap(f=>f.partInputs)
    assert.equal(records.length,applied.length)
    for(const input of records){
      assert.equal(input.capturedId,target)
      assert.equal(input.capturedPart,part)
      assert.equal(input.controlId,control)
      assert.equal(input.gestureId,records[0].gestureId)
      const frame=proof.frames.find(f=>f.tick===input.tick+1)
      const witness=frame?.partInputs.find(p=>p.seq===input.seq)
      assert(witness&&witness.part===part&&witness.id===target&&witness.type===input.type)
    }
    for(const frame of proof.frames){
      assert.equal(frame.legacy.length,0)
      for(const [id,controls] of Object.entries(start.controls)){
        for(const [key,value] of Object.entries(controls))
          if(id!==target||key!==control)assert.deepEqual(frame.controls[id][key],value,current.name+' affected '+id+'/'+key)
      }
    }
    for(const o of start.objects)assert(difference(o.position,object(final,o.id).position)<limits.meters)
  }
  current.events=proof.frames.flatMap(f=>f.controlEvents.map(e=>({tick:f.tick,...e})))
  result.controlEvents+=current.events.length
  return final
}
function events(...kinds){
  const {target,part,inputs}=current
  assert.deepEqual(current.events,kinds.map(kind=>({object:target,control:coordinates[part][0],kind,tick:inputs.at(-1).tick+1})))
}

function refusals(){
  const cases=[
    ['same-role','q04',o=>o.controls[1].part='top',/controls\/1\/part E_CONFLICT/],
    ['duplicate-id','q04',o=>o.controls[1].id='push',/controls\/1\/id E_DUPLICATE/],
    ['two-drivers','radio',o=>o.controls[1].driver='link',/controls\/1\/gesture E_CONFLICT/],
    ['over-travel','oven',o=>o.controls[0].max=91,/controls\/0\/max E_PART_RANGE/]
  ]
  for(const [name,id,change,pattern] of cases){
    const {level,art}=structuredClone(scenes[id])
    change(level.objects[0])
    let failure
    try{validate('Level',level);validateArt(art,level)}catch(error){failure=error.message}
    assert.match(failure,pattern,name)
    result.rejections.push({name,failure})
  }
}
async function exercise({width,height,mode}){
  const touch=mode==='touch',short=Math.min(width,height)
  run={id:mode+'-'+width+'x'+height,width,height,mode,samples:[],steps:[],measurements:[],images:[]}
  console.log('begin',run.id)
  page=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch,serviceWorkers:'block'})
  page.setDefaultTimeout(18000)
  page.on('pageerror',e=>result.errors.push(String(e)))
  page.on('response',r=>{if(!r.ok())result.errors.push(r.status()+' '+r.url())})
  const cdp=await page.context().newCDPSession(page)
  const finger=(type,point)=>cdp.send('Input.dispatchTouchEvent',{type,
    touchPoints:point?[{x:point[0],y:point[1],id:1}]:[]})
  const ready=async id=>{
    await page.waitForFunction(id=>{
      const s=window.observe?.(-2)
      return s?.ready&&s.viewReady&&s.tick>=5&&s.raw.id===id
    },id)
    const s=await sample()
    inactive(s)
    const ids=Object.keys(s.parts)
    assert.deepEqual(ids.sort(),{q04:['left','right','spray'],oven:['case'],radio:['set']}[id])
    for(const object of ids)for(const [role,p] of Object.entries(s.parts[object])){
      assert(p.visible,object+'/'+role+' initial')
      assert.equal(p.activations,0)
      pose(s,object,role,coordinates[role][1])
    }
    return s
  }
  const open=async id=>{
    console.log(run.id,id)
    await page.goto(url+'/?id='+id+'&v=1')
    const initial=await ready(id)
    assert.deepEqual(await page.evaluate(()=>[innerWidth,innerHeight]),[width,height])
    await shot(id)
    return initial
  }
  const down=async point=>{
    current.sent.push({type:'down',point})
    if(touch)await finger('touchStart',point)
    else{await page.mouse.move(...point);await page.mouse.down()}
    await painted()
    const held=await sample()
    if(current.target){
      assert.equal(held.capture?.objectId,current.target,current.name)
      assert.equal(held.capture?.part,current.part,current.name)
      assert.equal(held.gesture,'part')
      assert(state(held,current.target,current.part).active)
    }
    return held
  }
  const move=async point=>{
    current.sent.push({type:'move',point})
    if(touch)await finger('touchMove',point)
    else await page.mouse.move(...point)
    await painted()
    return sample()
  }
  const release=async(cancel=false)=>{
    current.sent.push({type:cancel?'cancel':'up'})
    if(touch)await finger(cancel?'touchCancel':'touchEnd')
    else{
      if(cancel){
        const point=current.sent.filter(e=>e.point).at(-1).point
        await page.mouse.move(...shift(point,1))
        await page.evaluate(()=>{
          const s=window.observe(-2)
          document.querySelector('canvas[data-ready]').releasePointerCapture(s.capture.pointerId)
        })
        await page.mouse.move(...shift(point,2))
      }
      await page.mouse.up()
    }
    const final=await collect()
    if(current.target){
      const end=current.inputs.find(e=>e.termination)
      assert.equal(end.termination,cancel?touch?'pointercancel':'lostpointercapture':'pointerup')
    }
    return final
  }
  async function grab(id,part,name,choose=p=>p.center){
    const first=await begin(name)
    const surface=first.parts[id][part]
    assert(surface.visible,name+' invisible')
    Object.assign(current,{target:id,part})
    const point=choose(surface),held=await down(point)
    return {first,held,point}
  }
  async function press(id,part,kind='short',image){
    const [,rest,pressed]=coordinates[part]
    const {first,held,point}=await grab(id,part,'press-'+id+'-'+part+'-'+kind)
    const start=state(first,id,part).activations
    pose(held,id,part,pressed)
    assert.equal(state(held,id,part).activations,start)
    if(image)await shot(image)
    if(kind==='long'){
      await page.waitForFunction(tick=>window.observe(-2).tick>=tick+45,held.tick)
      const long=await sample()
      pose(long,id,part,pressed)
      assert.equal(state(long,id,part).activations,start)
    }
    if(kind==='outside')await move(shift(point,-short*.18,short*.12))
    const final=await release(kind==='cancel')
    const valid=!['outside','cancel'].includes(kind)
    const terminal=current.inputs.find(e=>e.termination)
    const n=valid?1:0
    assert.equal(state(final,id,part).activations,start+n,current.name)
    events(...(valid?['activate','released']:[]))
    const returnFrames=current.frames.filter(f=>f.tick>terminal.tick).slice(0,6)
    assert.equal(returnFrames.length,6)
    for(const [i,frame] of returnFrames.entries()){
      const c=state(frame,id,part)
      assert.equal(c.active,false)
      assert.equal(c.activations,start+n)
      close(c.q,rest+(pressed-rest)*(5-i)/6)
    }
    assert.equal(state(returnFrames[5],id,part).q,rest)
    pose(final,id,part,rest)
    result.pressReleases++
  }
  async function toggle(id,on){
    const {first}=await grab(id,'bottom','toggle-'+id+'-'+on)
    const final=await release()
    const c=state(final,id,'bottom')
    assert.equal(c.on,on)
    assert.equal(c.activations,state(first,id,'bottom').activations+1)
    pose(final,id,'bottom',on?.003:0)
    events('activate','changed','released')
  }
  const q04=await open('q04')
  for(const [id,part,image] of [['left','top','pressed'],['spray','trigger','trigger']]){
    for(const kind of taps)await press(id,part,kind,kind==='short'?image:undefined)
  }
  await press('right','top')
  await toggle('left',true)
  await toggle('right',true)
  await toggle('left',false)
  {
    const first=await begin('move-left-body')
    const point=first.screen.left
    await down(point)
    for(let i=1;i<=6;i++)await move(shift(point,-i*3))
    const after=await release()
    assert.equal(current.inputs[0].gesture,'drag')
    assert(!current.inputs.some(i=>i.capturedPart))
    assert.deepEqual(first.controls,after.controls)
    assert(object(after,'left').position[0]<object(first,'left').position[0]-.02)
    assert.deepEqual(object(first,'right'),object(after,'right'))
    pose(after,'left','top',0)
    pose(after,'right','bottom',.003)
    events()
  }
  await press('left','top','after-body')
  await page.locator('#reset').click()
  const fresh=await ready('q04')
  assert.deepEqual(fresh.controls,q04.controls)
  assert.deepEqual(fresh.objects,q04.objects)

  await open('oven')
  {
    const {point}=await grab('case','front','door-rotate')
    const go=async t=>move(shift(point,short*.24*t))
    for(const [fraction,q] of [[.50,45],[1.3,90],[1.05,67.5],[-.4,0],[.1,45],[1,90]]){
      const s=await go(fraction)
      pose(s,'case','front',q)
      close(state(s,'case','front').committed,0)
      if(q===0||q===90)assert.equal(s.parts.case.front.limit,q===0?'min':'max')
    }
    const final=await release()
    pose(final,'case','front',90)
    assert.equal(state(final,'case','front').committed,90)
    events('changed','released')
    await shot('opened')
    await overlay('oven')
  }
  await page.locator('#reset').click()
  await ready('oven')
  {
    const {point}=await grab('case','front','door-cancel')
    pose(await move(shift(point,short*.12)),'case','front',45)
    pose(await release(true),'case','front',0)
    events()
  }
  const radio=await open('radio')
  await press('set','key','short','key')
  await press('set','key','outside')
  await press('set','key','cancel')
  {
    const {point}=await grab('set','a','coarse-reverse')
    for(const [offset,index] of [[.18,5],[.20,6],[.62,8],[.49,7],[-.75,0],[-.50,2]]){
      const s=await move(shift(point,offset*short*.24))
      const c=state(s,'set','a')
      assert.equal(c.index,index)
      assert.equal(c.value,(8-index)*12.5)
      pose(s,'set','a',-120+index*30)
      pose(s,'set','b',0)
    }
    const final=await release()
    pose(final,'set','a',-60)
    assert.equal(state(final,'set','a').committed,-60)
    events('changed','released')
    await shot('knobs')
  }
  {
    // The center is deliberately undefined for arc winding. Do not transfer
    // a horizontal drag to the housing or let it contaminate the other dial.
    const {point}=await grab('set','b','arc-degenerate',p=>p.pivot)
    const preview=await move(shift(point,-24))
    assert.equal(preview.last.degraded,true)
    pose(preview,'set','b',0)
    pose(await release(),'set','b',0)
    events('released')
  }
  {
    const {first}=await grab('set','b','arc-wrap',p=>shift(p.pivot,5))
    const pivot=first.parts.set.b.pivot
    for(const [deg,q] of [[0,0],[75,75],[151,151],[179,179],[187,187],[245,245],[330,330],[390,360],[350,320]]){
      const rad=deg*Math.PI/180,r=24
      const s=await move(shift(pivot,r*Math.cos(rad),-r*Math.sin(rad)))
      pose(s,'set','b',q)
      pose(s,'set','a',-60)
    }
    const final=await release()
    close(state(final,'set','b').committed,320,.001)
    events('changed','released')
  }
  {
    const {point}=await grab('set','panel','slide-axis')
    for(const [offset,q] of [[.5,.5],[1.25,1],[1,.75],[0,0],[.5,.5]]){
      const s=await move(shift(point,0,offset*short*.16))
      pose(s,'set','panel',q*travel)
      close(state(s,'set','panel').value,q,.00001)
    }
    const final=await release()
    pose(final,'set','panel',.5*travel)
    events('changed','released')
    await overlay('radio')
  }
  await page.locator('#reset').click()
  const reset=await ready('radio')
  assert.deepEqual(reset.controls,radio.controls)
  assert.deepEqual(run.images,shots)
  assert.deepEqual(result.errors,[])
  save(run.id+'.json',run)
  result.completed.push({id:run.id,steps:run.steps.length,poses:run.measurements.length})
  console.log('passed',run.id,run.steps.length,run.measurements.length)
  await page.close()
  page=undefined
}
try{
  refusals()
  browser=await chromium.launch({channel:'msedge'})
  result.browser=browser.version()
  for(const group of plan)await exercise(group)
  assert.equal(result.completed.length,8)
  assert.equal(result.images.length,80)
  assert.equal(result.pressReleases,120)
  assert.deepEqual(sourceHash(),result.qa)
  assert.deepEqual(stamp(),result.build)
  result.status='passed'
}catch(e){
  result.errors.push({run:run?.id,step:current?.name,error:String(e.stack??e)})
  console.error(run?.id,current?.name,e)
  if(run)save('first-failure.json',run)
  if(page&&!page.isClosed())await shot('failure').catch(()=>{})
  result.status='failed'
  process.exitCode=1
}finally{
  save('result.json',result)
  await browser?.close()
  host.close()
  host.closeAllConnections()
}
