// Q03. Run from workshop with node --import tsx ../qa/foundation/q03.mjs [observe-build].
// Never patch the player, its input dispatcher, its observer, or its runtime scene.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {mkdirSync,mkdtempSync,readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {preview,browserReady} from '../../workshop/tools/serve.mjs'
import {installQ03,sha,bell} from './q03-scene.mjs'
import {review,distance} from './q03-oracle.mjs'

const ws=resolve(import.meta.dirname,'../../workshop')
const {chromium}=createRequire(join(ws,'package.json'))('playwright')
const build=resolve(ws,process.argv[2]??'dist-test')
assert(process.argv.length<=3)
const sizes=[[390,844],[360,800],[430,932],[1280,720]]
const modes=['mouse','touch']
const keys=['left/top','left/bottom','right/top','right/bottom']
const stops=['outside','pointercancel','lostpointercapture','blur','hidden','resize','stale','abort']
const plan=sizes.flatMap(([width,height])=>modes.map(mode=>({width,height,mode,
  stops:[...stops,...(mode==='touch'?['secondary']:[])],keys})))
const stamp=()=>Object.fromEntries(['index.html',...readdirSync(join(build,'assets')).sort().map(f=>'assets/'+f)]
  .map(name=>[name,sha(readFileSync(join(build,name)))]))
mkdirSync(join(ws,'evidence'),{recursive:true})
const out=mkdtempSync(join(ws,'evidence/q03-'))
console.log(out)
const sourceNames=['q03.mjs','q03-oracle.mjs','q03-scene.mjs']
const sourceHashes=()=>Object.fromEntries(sourceNames.map(name=>[name,sha(readFileSync(join(import.meta.dirname,name)))]))
const result={schema:'q03/1',status:'incomplete',production:false,expected:plan.length,completed:[],
  qa:sourceHashes(),simulatedLifecycle:'visibilitychange with document.hidden=true',device:'Edge mouse and CDP touch',
  stopCounts:{},steps:0,targetsBelow44:0,measurements:[],
  asset:bell,build:stamp(),inputs:0,partInputs:0,terminations:0,images:[],errors:[],sourceStable:false}
const save=(name,data)=>writeFileSync(join(out,name),JSON.stringify(data,null,2)+'\n',{flag:'wx'})
save('plan.json',{plan,asset:bell,build:result.build,qa:result.qa,simulatedLifecycle:result.simulatedLifecycle,
  input:'Edge mouse and CDP touch',checks:['V05','V06','V07'],centers:'GLB source vertices',edgePx:2})
const {levels}=installQ03(out)
installQ03(out,{id:'masked',blocked:true})
installQ03(out,{id:'oblique',perspective:true})
const host=preview(build,0,undefined,undefined,undefined,levels)
await browserReady(host)
const url='http://127.0.0.1:'+host.address().port
let browser,active,run,step
const shot=async tag=>{
  const name=run.id+'-'+tag+'.png'
  const bytes=await active.screenshot({path:join(out,name),animations:'disabled'})
  result.images.push({name,sha256:sha(bytes),bytes:bytes.length})
  return bytes
}
const sample=()=>active.evaluate(()=>{
  const s=window.observe(-2),frame=s.frames[0]
  return {raw:s.raw,tick:s.tick,time:performance.now(),gesture:s.gesture,capture:s.capture,
    lastPartEnd:s.lastPartEnd,previousPartEnd:s.previousPartEnd,orbit:s.orbit,viewReady:s.viewReady,
    parts:s.parts,projection:s.projection,screen:s.screen,visuals:s.visuals,
    objects:frame.objects.map(({id,position,rotation,on,dragging})=>({id,position,rotation,on,dragging})),
    settled:frame.events,presenting:s.presentation.active,dom:window.q03Events.length}
})
const ready=async id=>active.waitForFunction(id=>{
  const s=window.observe?.(-2)
  return s?.raw.id===id&&s.ready&&s.viewReady&&s.tick>=4&&s.parts?.left?.top&&
    document.querySelector('canvas[data-ready]')
},id)
const painted=async()=>active.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true)))))
const state=(s,id)=>s.objects.find(o=>o.id===id)
const offset=([x,y],dx,dy=0)=>[x+dx,y+dy]
function idle(s){
  assert.equal(s.gesture,'idle',step)
  assert.equal(s.capture,null,step)
  assert(!s.presenting&&!s.settled&&!state(s,'win').on&&!s.objects.some(o=>o.dragging),step)
  for(const key of keys){
    const [id,part]=key.split('/')
    assert.equal(s.parts[id][part].highlighted,false,step+' stale highlight '+key)
  }
}
function stationary(a,b){
  for(const id of ['left','right']){
    assert(distance(state(a,id).position,state(b,id).position)<1e-5,step+' body drift '+id)
    assert(distance(state(a,id).rotation,state(b,id).rotation)<1e-5,step+' body rotation '+id)
  }
}
function captured(s,point){
  const {objectId,role,id}=point
  assert.equal(s.gesture,'part')
  const c=s.capture
  assert(c&&c.objectId===objectId&&c.part===role&&c.partId===id,step+' owner')
  for(const key of keys){
    const [instance,part]=key.split('/')
    assert.equal(s.parts[instance][part].highlighted,instance===objectId&&part===role,step+' highlight '+key)
  }
}
function checkHit(input,expected){
  assert.equal(input.hitId,expected.objectId,step)
  assert.equal(input.hitPart,expected.role,step)
  assert.equal(input.hitPartId,expected.id,step)
  assert.equal(input.hitMesh,expected.name,step)
  assert.equal(input.nodePath,expected.path,step)
  const head=input.ray.hits[0]
  assert.equal(head.id,expected.objectId)
  assert.equal(head.part,expected.role)
  assert.equal(head.partId,expected.id)
  assert.equal(head.nodePath,expected.path)
  assert(Number.isSafeInteger(head.faceIndex)&&head.faceIndex>=0)
}
async function take(id,initial){
  step=id
  const item={id,initial:initial??await sample(),sent:[]}
  run.steps.push(item)
  return item
}
async function collect(item){
  await painted()
  const {tick,raw,dom}=item.initial
  const proof=await active.evaluate(({tick,seq,dom})=>{
    const s=window.observe(tick,-2,seq)
    return {events:window.q03Events.slice(dom),inputs:s.input,
      applied:s.frames.flatMap(f=>(f.partInputs??[]).filter(e=>e.seq>seq).map(input=>({tick:f.tick,...input}))),
      actions:s.frames.filter(f=>f.tick>tick).flatMap(f=>f.inputs),draw:s.draws.at(-1)?.seq}
  },{tick,seq:raw.received,dom})
  Object.assign(item,proof)
  item.final=await sample()
  idle(item.final)
  result.inputs+=proof.inputs.length
  const owned=proof.inputs.filter(e=>e.capturedPart)
  assert.equal(proof.applied.length,owned.length,step+' part receipt count')
  for(const e of owned){
    const frame=proof.applied.find(f=>f.seq===e.seq)
    assert(frame,step+' missing physics receipt '+e.seq)
    assert.equal(frame.tick,e.tick+1)
    assert.equal(frame.id,e.capturedId)
    for(const key of ['pointerId','gestureId','type','termination','moved'])assert.equal(frame[key],e[key])
    assert.equal(frame.part,e.capturedPart)
    assert.equal(frame.partId,e.capturedPartId)
    assert(e.time<=e.receivedAt+1&&e.receivedAt<=item.final.time)
  }
  result.partInputs+=owned.length
  return proof.inputs
}

async function exercise({mode,width,height,stops}){
  const touch=mode==='touch'
  run={id:mode+'-'+width+'x'+height,steps:[],stops:[],mode,width,height}
  active=await browser.newPage({viewport:{width,height},isMobile:touch,hasTouch:touch,serviceWorkers:'block'})
  active.setDefaultTimeout(10000)
  active.on('pageerror',e=>result.errors.push(String(e)))
  active.on('response',r=>{if(!r.ok())result.errors.push(r.status()+' '+r.url())})
  await active.addInitScript(()=>{
    window.q03Events=[]
    for(const type of ['pointerdown','pointermove','pointerup','pointercancel','gotpointercapture','lostpointercapture',
      'blur','visibilitychange','resize'])window.addEventListener(type,e=>{
      if(type==='blur'&&e.target!==window)return
      window.q03Events.push({type,trusted:e.isTrusted,at:performance.now(),time:e.timeStamp,pointerId:e.pointerId,
        pointerType:e.pointerType,x:e.clientX,y:e.clientY,hidden:document.hidden})
    },true)
  })
  const cdp=await active.context().newCDPSession(active)
  const phone=(type,...pts)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:pts.map(([x,y],i)=>({x,y,id:i+1}))})
  const down=async(item,point)=>{
    if(!touch)await active.mouse.move(...point)
    item.sent.push({type:'pointerdown',point,at:await active.evaluate(()=>performance.now())})
    if(touch)await phone('touchStart',point)
    else await active.mouse.down()
  }
  const move=async(item,point)=>{
    item.sent.push({type:'pointermove',point,at:await active.evaluate(()=>performance.now())})
    if(touch)await phone('touchMove',point)
    else await active.mouse.move(...point)
  }
  const up=async item=>{
    item.sent.push({type:'pointerup',at:await active.evaluate(()=>performance.now())})
    if(touch)await phone('touchEnd')
    else await active.mouse.up()
  }
  const load=async id=>{
    await active.goto(url+'/?id='+id+'&v=1')
    await ready(id)
    assert.deepEqual(await active.evaluate(()=>[innerWidth,innerHeight]),[width,height])
    const current=await sample()
    idle(current)
    const {points}=review(current,id==='masked')
    const profile={current,points}
    run[id]=profile
    await shot(id)
    await active.getByRole('button',{name:'显示碰撞'}).click()
    await painted()
    assert(await active.locator('#physics-overlay').evaluate(c=>!c.hidden&&getComputedStyle(c).pointerEvents==='none'&&
      c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(x=>x>0)))
    await shot(id+'-overlay')
    await active.getByRole('button',{name:'隐藏碰撞'}).click()
    return points
  }
  const verifyDown=(item,target,input)=>{
    checkHit(input,target)
    const event=item.events.find(e=>e.type==='pointerdown'&&e.pointerId===input.pointerId)
    assert.equal(event?.trusted,true,step+' trusted down')
    assert.equal(event.pointerType,mode)
    assert.equal(input.pointerType,mode)
    assert(Math.abs(event.time-input.time)<.01)
    assert(event.at>=item.sent[0].at&&event.at<=input.receivedAt+.1)
    assert(distance(item.sent[0].point,[input.x,input.y])<1,step+' delivered position')
    assert.equal(input.capturedId,target.objectId)
    assert.equal(input.capturedPart,target.role)
    assert.equal(input.capturedPartId,target.id)
    assert.equal(input.gesture,'part')
    const actual=review(item.initial,item.initial.raw.id==='masked').first([input.x,input.y])
    assert.equal(actual?.name,target.name)
    assert.equal(actual?.objectId,target.objectId)
  }
  const tap=async (id,target,delta=[0,0],checkLight=false)=>{
    const item=await take(id)
    await down(item,offset(target.center,...delta))
    if(checkLight){
      await painted()
      item.held=await sample()
      captured(item.held,target)
      const other=target.objectId==='left'?'right':'left'
      assert.deepEqual(item.held.visuals[other].emissive,item.initial.visuals[other].emissive)
      assert.notDeepEqual(item.held.visuals[target.objectId].emissive,item.initial.visuals[target.objectId].emissive)
      await shot('held-'+target.objectId+'-'+target.role)
    }
    await up(item)
    const events=await collect(item),owned=events.filter(e=>e.capturedPart)
    assert.deepEqual(owned.map(e=>e.type),['pointerdown','pointerup'])
    const [start,end]=owned
    verifyDown(item,target,start)
    checkHit(end,target)
    assert.equal(end.termination,'pointerup')
    assert.equal(end.tap,true)
    assert.equal(end.gestureId,start.gestureId)
    assert.equal(end.capturedPart,target.role)
    assert.equal(end.capturedId,target.objectId)
    assert.equal(item.actions.length,0)
    stationary(item.initial,item.final)
    assert.deepEqual(item.final.orbit,item.initial.orbit)
    return end
  }

  console.log('begin',run.id)
  const points=await load('q03')
  for(const [key,point] of Object.entries(points)){
    if(point.risk)result.targetsBelow44++
    result.measurements.push({id:run.id,key,diameter:point.diameter,touchRisk:point.risk})
  }
  for(const key of keys){
    await tap('center-'+key,points[key],[0,0],true)
    if(points[key].risk)for(const delta of [[2,0],[-2,0],[0,2],[0,-2]])
      await tap('offset-'+key+'-'+delta.join(','),points[key],delta)
  }
  const source=points['left/top'],across=points['left/bottom'],other=points['right/top']
  {
    const item=await take('cross-buttons')
    await down(item,source.center)
    await move(item,across.center)
    await painted()
    item.bound=await sample()
    captured(item.bound,source)
    assert(item.bound.capture.moved)
    await move(item,other.center)
    await up(item)
    const inputs=await collect(item)
    verifyDown(item,source,inputs[0])
    assert(inputs.some(e=>e.type==='pointermove'&&e.hitId==='left'&&e.hitPart==='bottom'))
    for(const input of inputs){
      assert.equal(input.capturedId,'left')
      assert.equal(input.capturedPart,'top')
      assert.equal(input.gestureId,inputs[0].gestureId)
      assert(!input.tap)
    }
    checkHit(inputs.at(-1),other)
    assert.equal(inputs.at(-1).termination,'pointerup')
    stationary(item.initial,item.final)
    assert.equal(item.actions.length,0)
  }

  for(const reason of stops){
    const item=await take('end-'+reason)
    const current=review(item.initial).points['left/top'],point=current.center
    const canvas=active.locator('canvas[data-ready]')
    if(!touch&&reason==='pointercancel')await canvas.evaluate(c=>c.draggable=true)
    await down(item,point)
    await painted()
    item.held=await sample()
    captured(item.held,current)
    const {gestureId,pointerId}=item.held.capture
    switch(reason){
      case 'outside':
        await move(item,[-12,point[1]])
        captured(await sample(),current)
        break
      case 'pointercancel':
        if(touch)await phone('touchCancel')
        else{
          // Trigger Chromium's native drag takeover, which sends a trusted
          // pointercancel to the canvas. End the native drag with Escape.
          await move(item,offset(point,12))
          await move(item,offset(point,24))
          await active.keyboard.press('Escape')
          await canvas.evaluate(c=>c.draggable=false)
        }
        break
      case 'lostpointercapture':
        await move(item,offset(point,1))
        await canvas.evaluate((c,id)=>c.releasePointerCapture(id),pointerId)
        await move(item,offset(point,3))
        break
      case 'blur':
        // Focus a child document to force a trusted blur without minimizing
        // or altering windows outside this test context.
        await active.evaluate(()=>{
          const frame=document.createElement('iframe')
          document.body.append(frame)
          frame.contentWindow.focus()
          frame.remove()
          window.focus()
        })
        break
      case 'hidden':
        // Headless Edge keeps all tabs visible. Exercise this one browser
        // lifecycle branch separately and retain the untrusted event marker.
        item.simulatedLifecycle=true
        await active.evaluate(()=>{
          Object.defineProperty(document,'hidden',{configurable:true,value:true})
          try{document.dispatchEvent(new Event('visibilitychange'))}
          finally{delete document.hidden}
        })
        break
      case 'resize':
        await active.setViewportSize({width:width+9,height})
        await painted()
        await active.setViewportSize({width,height})
        break
      case 'stale':
        item.stale=await canvas.evaluate(c=>{
          c.style.transform='translateX(9px)'
          const s=window.observe(-2)
          return {ready:s.viewReady,center:s.parts.left.top.center,visible:s.parts.left.top.visible,
            reason:s.parts.left.top.reason,anchors:s.parts.left.top.anchors}
        })
        assert(!item.stale.ready&&!item.stale.visible&&item.stale.reason==='stale')
        assert.deepEqual(item.stale.anchors,{})
        await painted()
        await canvas.evaluate(c=>c.style.transform='')
        break
      case 'secondary':
        await phone('touchStart',point,other.center)
        await painted()
        item.pair=await sample()
        assert.equal(item.pair.capture,null)
        break
      case 'abort':
        item.beforeRestart=await active.evaluate(seq=>{
          const s=window.observe(-1,-1,seq)
          return s.input
        },item.initial.raw.received)
        await active.locator('#reset').evaluate(b=>b.click())
        await ready('q03')
        break
    }
    await painted()
    if(!(touch&&reason==='pointercancel'))await up(item)
    if(reason==='hidden'){
      assert(await active.evaluate(()=>window.observe(-2).paused))
      await active.locator('#action').click()
    }
    let inputs
    if(reason==='abort'){
      item.final=await sample()
      idle(item.final)
      item.events=await active.evaluate(n=>window.q03Events.slice(n),item.initial.dom)
      inputs=item.beforeRestart
      assert.equal(item.final.previousPartEnd.termination,'abort')
      assert.equal(item.final.previousPartEnd.gestureId,gestureId)
      assert.equal(item.final.previousPartEnd.pointerId,pointerId)
      assert.equal(item.final.lastPartEnd,null)
      assert(await active.evaluate(()=>window.observe(-1,-1).input.every(e=>!e.capturedPart&&!e.tap)))
    }else{
      inputs=await collect(item)
      const ends=inputs.filter(e=>e.gestureId===gestureId&&e.termination)
      assert.equal(ends.length,1,step)
      const expected=reason==='outside'?'pointerup':reason
      assert.equal(ends[0].termination,expected,step)
      assert.equal(item.final.lastPartEnd.termination,expected)
      assert.equal(item.final.lastPartEnd.gestureId,gestureId)
      assert(!inputs.some(e=>e.tap),step)
      assert.equal(item.actions.length,0)
      if(reason==='pointercancel'||reason==='blur'||reason==='lostpointercapture')
        assert(item.events.some(e=>e.type===reason&&e.trusted),step+' trusted termination')
      if(reason==='secondary')
        assert.equal(item.events.filter(e=>e.trusted&&e.type==='pointerdown').length,2)
      if(reason==='outside')assert(ends[0].x<0)
    }
    verifyDown(item,current,inputs[0])
    stationary(item.initial,item.final)
    assert(!await canvas.evaluate((c,id)=>c.hasPointerCapture(id),pointerId))
    const recovered=review(item.final).points['right/bottom']
    const next=await tap('recovered-'+reason,recovered)
    run.stops.push({reason,previous:gestureId,next:next.gestureId,nextTap:next.tap})
    result.terminations++
    result.stopCounts[reason]=(result.stopCounts[reason]??0)+1
  }
  assert.deepEqual(run.stops.map(s=>s.reason),stops)
  {
    const item=await take('body')
    const point=item.initial.screen.left
    const expected=review(item.initial).first(point)
    assert.equal(expected.name,'doorbell_body')
    await down(item,point)
    for(let i=1;i<=6;i++)await move(item,offset(point,-3*i))
    await painted()
    await up(item)
    const inputs=await collect(item)
    assert.equal(inputs[0].hitId,'left')
    assert.equal(inputs[0].gesture,'drag')
    assert(!inputs.some(e=>e.capturedPart||e.tap))
    assert.equal(item.applied.length,0)
    assert(state(item.final,'left').position[0]<state(item.initial,'left').position[0]-.015,step)
    assert.deepEqual(state(item.initial,'right'),state(item.final,'right'))
    assert.deepEqual(item.final.orbit,item.initial.orbit)
  }
  const behind=await load('masked')
  {
    const item=await take('occluded')
    const center=behind['left/top'].center
    await down(item,center)
    await move(item,offset(center,4))
    await up(item)
    const inputs=await collect(item)
    assert.equal(inputs[0].hitId,null)
    assert.equal(inputs[0].hitPart,null)
    assert.equal(inputs[0].ray.hits[0].id,null)
    assert(inputs[0].ray.hits.some(h=>h.id==='left'&&h.part==='top'),step+' covered target')
    assert(!inputs.some(e=>e.capturedPart||e.tap||e.gesture==='camera'))
    assert.equal(item.applied.length,0)
    assert.deepEqual(item.initial.orbit,item.final.orbit)
    stationary(item.initial,item.final)
    await tap('unmasked-neighbor',behind['left/bottom'])
  }
  await load('oblique')
  {
    const item=await take('orbit')
    const point=[.06*width,.48*height]
    assert(!review(item.initial).first(point))
    await down(item,point)
    for(let i=1;i<=5;i++)await move(item,offset(point,6*i))
    await up(item)
    const inputs=await collect(item)
    assert.equal(inputs[0].gesture,'camera')
    assert(!inputs.some(e=>e.capturedPart||e.tap))
    assert.equal(item.applied.length,0)
    assert(Math.abs(item.final.orbit.yaw-item.initial.orbit.yaw)>4)
    stationary(item.initial,item.final)
    const refreshed=review(item.final).points
    await shot('turned')
    assert(distance(item.initial.parts.left.top.center,refreshed['left/top'].center)>1)
    await tap('after-orbit-left',refreshed['left/top'])
    await tap('after-orbit-right',refreshed['right/bottom'])
  }
  assert.deepEqual(result.errors,[])
  assert.equal(run.steps.length,touch?45:43)
  result.steps+=run.steps.length
  save(run.id+'.json',run)
  result.completed.push({id:run.id,steps:run.steps.length,stops:run.stops.length})
  console.log('passed',run.id,run.steps.length,'steps')
  await active.close()
  active=undefined
}

try{
  browser=await chromium.launch({channel:'msedge'})
  result.browser=browser.version()
  for(const entry of plan)await exercise(entry)
  assert.equal(result.completed.length,8)
  assert.equal(result.terminations,68)
  assert.equal(result.steps,352)
  assert.equal(result.measurements.length,32)
  assert.deepEqual(sourceHashes(),result.qa)
  assert.equal(result.images.length,88)
  assert.deepEqual(stamp(),result.build)
  result.sourceStable=true
  result.status='passed'
}catch(e){
  result.errors.push({run:run?.id,step,reason:String(e.stack??e)})
  if(run)save('first-failure.json',run)
  if(active&&!active.isClosed())await shot('failure').catch(()=>{})
  console.error('failed',run?.id,step,e)
  result.status='failed'
  process.exitCode=1
}finally{
  save('result.json',result)
  await browser?.close()
  host.close()
  host.closeAllConnections()
}
