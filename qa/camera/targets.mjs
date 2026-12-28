// Synthetic inputs under a controlled clock. Nothing is read from a production run.
// Retain the pointer receipt tests at pre-registered turns, including touch offsets.
import assert from 'node:assert/strict'
import {join,resolve} from 'node:path'
import {writeFileSync,readFileSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {run,store,point,hash} from './browser.mjs'
import {profiles} from '../../workshop/experiments/lens-comparison/cases.mjs'
import {preview,browserReady} from '../../workshop/tools/serve.mjs'
import {movingTargets} from '../../workshop/engine/motion.fixture.ts'
import {anchor} from '../../workshop/engine/mechanisms.fixture.ts'
import {execute} from '../../workshop/qa/ct-drive.mjs'

const [build,destination,...extra]=process.argv.slice(2)
assert(build&&destination&&!extra.length,'targets.mjs CONTROLLED NEW_OUTPUT')
const left='target-1',right='target-2'
const matrix=[]
// First distance = 0.4 + 1.55 * first uniform draw. The second waypoint
// lies behind the first for each of these seeds. One tick advances 0.035 m.
const turns=[[331,28],[626,33],[918,38]]
for(const [seed,tick] of turns){
  let state=BigInt(seed)
  function draw(){
    state=(1664525n*state+1013904223n)%4294967296n
    return Number(state)/4294967296
  }
  const draws=Array.from({length:7},draw)
  assert.equal(Math.ceil((.4+1.55*draws[0])/.035),tick)
  assert(draws[0]-draws[6]>.25)
}
for(const code of ['A','B','C'])for(const [width,height,touch] of [[1280,720,false],[390,844,true],[360,800,true]]){
  for(const [seed,turn] of turns)for(const [operation,tick,target] of [
    ['straight',6,right],['before',turn-1,left],['after',turn+1,left]])
    matrix.push({code,width,height,touch,seed,operation,tick,target})
  matrix.push({code,width,height,touch,seed:331,operation:'repeat',tick:0,target:left})
  if(width!==360)for(const operation of ['place','oblique'])matrix.push({code,width,height,touch,seed:42,operation,target:'plate'})
}
assert.equal(matrix.length,102)
function scene({code,seed,target}){
  const level=target==='plate'?anchor(false):movingTargets()
  level.seed=seed
  level.scene.camera=code==='A'?'orthographic':'perspective'
  level.scene.framing={profile:profiles[code],min:[-4,-.5,-3.5],max:[4,3.5,3.5]}
  if(target==='plate')level.scene.orbit={minPitch:30,maxPitch:85,minZoom:.75,maxZoom:1.8}
  else {
    level.objects[0].position=[-2.4,.65,-.5]
    Object.assign(level.objects[0].behaviors[0],{min:[-2,.65,-.5],max:[-.45,.65,-.5],speed:2.1})
  }
  return level
}
const equal=assert.deepStrictEqual, f32=xy=>xy.map(Math.fround)

async function exercise(page,test,log){
  const {tick,seed,touch,target,code}=test
  const client=touch?await page.context().newCDPSession(page):undefined
  await page.waitForFunction(()=>window.ct&&window.observe(-2).ready)
  const read=()=>page.evaluate(()=>{
    const {draws,frames,input,seed,framing}=window.observe(-1,-1)
    return {state:window.ct.state(),seed,profile:framing.profile,draw:draws.at(-1),
      frame:frames.at(-1),event:input.at(-1),dialog:!!document.querySelector('dialog[open]')}
  })
  const start=await read()
  const {epoch}=start.state
  equal([start.seed,start.profile,start.state.tick,start.state.seq,start.state.received],[seed,profiles[code],0,0,0])
  async function send(state,units=state.units){
    const {tick,seq,received}=state
    const cmd={op:state.units===units?'barrier':'advance',epoch,seq:seq+1,tick,received,units}
    const after=await page.evaluate(cmd=>window.ct.send(cmd),cmd)
    log.commands.push({state,cmd,after})
    equal([after.epoch,after.seq,after.received],[epoch,cmd.seq,received])
    return after
  }
  async function dispatch(down,xy,state){
    if(touch)await client.send('Input.dispatchTouchEvent',{
      type:down?'touchStart':'touchEnd',touchPoints:down?[{id:1,x:xy[0],y:xy[1]}]:[]})
    else if(down){await page.mouse.move(...xy);await page.mouse.down()}
    else await page.mouse.up()
    await page.waitForFunction(n=>window.ct.state().received>n,state.received)
    const after=await read(),e=after.event
    log.receipts.push({down,xy,state,after})
    equal(after.state,{...state,received:state.received+1})
    equal([e.seq,e.type,e.tick,e.units,e.pointerType],[state.received+1,down?'pointerdown':'pointerup',
      state.tick,state.units,touch?'touch':'mouse'])
    equal(f32([e.x,e.y]),f32(xy))
    const next=await send(after.state)
    const ack=await read()
    equal(ack.state,next)
    equal([ack.draw.received,ack.draw.tick,ack.draw.units],[e.seq,e.tick,e.units])
    return {event:e,ack}
  }
  async function tap(id,expectedTick,reuse){
    const s=await read()
    equal([s.state.epoch,s.draw.seq,s.state.tick,s.draw.tick,s.draw.units,s.frame.tick],
      [epoch,s.state.draw,expectedTick,expectedTick,expectedTick*50,expectedTick])
    const xy=reuse??s.draw.screen[id].map((v,i)=>v+(touch&&i===0?4:0))
    log.samples.push({s,xy,id})
    if(!reuse){
      assert(s.draw.visible[id])
      const position=s.frame.objects.find(o=>o.id===id).position
      const px=point(s.draw.projection,position)
      assert(Math.hypot(...px.map((v,i)=>v-s.draw.screen[id][i]))<.001)
    }
    const {event:down,ack}=await dispatch(true,xy,s.state)
    if(reuse){
      assert([null,'$base'].includes(down.hitId)&&!down.gesture)
    }else equal(down.hitId,id)
    equal(down.ray.projection,s.draw.projection)
    if(!reuse){
      assert(down.visible)
      equal(f32(down.center),f32(s.draw.screen[id]))
      equal(f32([down.x,down.y]),f32([down.center[0]+(touch?4:0),down.center[1]]))
    }
    const {event:up,ack:end}=await dispatch(false,xy,ack.state)
    equal([up.pointerId,up.capturedId],[down.pointerId,id])
    return {xy,end}
  }
  if(tick)await send(start.state,tick*50)
  const first=await tap(target,tick)
  equal([first.end.draw.eliminated,first.end.frame.events],[1,0])
  // The click has already been delivered. Check the two observed incoming
  // displacements to distinguish a real corner from a renamed straight run.
  if(test.operation==='before'||test.operation==='after'){
    const p=await page.evaluate(([tick,id])=>window.observe(tick-2).frames
      .filter(f=>f.tick<=tick).map(f=>f.objects.find(o=>o.id===id).position),[tick,target])
    equal(p.length,3)
    const [a,b]=p.slice(1).map((row,i)=>row.map((v,j)=>v-p[i][j]))
    const cosine=a.reduce((sum,v,i)=>sum+v*b[i],0)/(Math.hypot(...a)*Math.hypot(...b))
    log.turnDegrees=Math.acos(Math.max(-1,Math.min(1,cosine)))*180/Math.PI
    assert(test.operation==='after'?log.turnDegrees>179:log.turnDegrees<1,'unexpected turn at '+tick)
  }
  if(test.operation==='repeat'){
    await send(first.end.state,50)
    const second=await tap(null,1,first.xy)
    await send(second.end.state,10*50)
    const end=await read()
    equal([end.state.received,end.draw.eliminated,end.frame.events,end.dialog],[4,1,0,false])
    return
  }
  await send(first.end.state,(tick+10)*50)
  const other=target===left?right:left
  const positions=await page.evaluate(([tick,other])=>window.observe(tick).frames.map(f=>
    f.objects.find(o=>o.id===other).position),[tick,other])
  log.maxSpeed=Math.max(...positions.slice(1).map((p,i)=>60*Math.hypot(...p.map((v,j)=>v-positions[i][j]))))
  assert(Math.abs(log.maxSpeed-(other===left?2.4:2.1))<.001)
  const second=await tap(other,tick+10)
  equal([second.end.draw.eliminated,second.end.frame.events],[2,0])
  await send(second.end.state,(tick+11)*50)
  const win=await read()
  equal(win.frame.events,1)
  await send(win.state,(tick+32)*50)
  const end=await read()
  equal([end.state.received,end.state.finished,end.state.tick,end.frame.events,end.dialog],[4,true,tick+11,1,true])
}
async function place(page,test,log){
  const wait={timeoutMs:1200,durationMs:0}
  const steps=[]
  if(test.operation==='oblique'){
    const y=test.height/2
    steps.push({...wait,type:'down',x:30,y},{...wait,type:'move',x:132,y,durationMs:300},{...wait,type:'up',x:132,y})
  }
  steps.push({...wait,type:'down',target:'plate'},{...wait,type:'move',world:[-2.75,.11,0],durationMs:400},
    {...wait,type:'wait',durationMs:600},{...wait,type:'up',world:[-2.75,.11,0]})
  const t=log.trace={frames:[],draws:[],input:[],commands:[],dispatch:[],waits:[]}
  await execute(page,{variant:'B',mode:test.touch?'touch':'mouse',offset:0,
    test:{steps,kind:'solution',timeoutMs:3500}},t)
  const down=t.input.find(e=>e.hitId==='plate'&&e.type==='pointerdown'),up=t.input.at(-1)
  assert(down&&up.type==='pointerup'&&up.capturedId==='plate'&&down.pointerId===up.pointerId)
  equal(down.pointerType,test.touch?'touch':'mouse')
  const body=f=>f.objects.find(o=>o.id==='plate')
  const held=t.frames.filter(f=>f.tick<=up.tick&&body(f).dragging)
  assert(held.length>=30&&held.every(f=>f.events===0))
  const ended=t.frames.filter(f=>f.tick>up.tick)
  equal(ended.length,30)
  for(const [i,f] of ended.entries()){
    const o=body(f)
    assert(!o.dragging&&o.locked&&o.present&&o.enabled)
    assert(Math.hypot(o.position[0]+2.75,o.position[1]-.11,o.position[2])<.001)
    equal(f.events,Number(i===29))
  }
  const change=Math.abs(t.draws[0].projection.matrix[8]-down.ray.projection.matrix[8])
  assert(test.operation==='oblique'?change>.0001:change<1e-7,'view was not exercised')
  equal([t.last.finished,t.last.tick],[true,up.tick+30])
}
await run(destination,async({dir,browser,info})=>{
  const levels=matrix.map(scene)
  store(dir,'plan.json',{matrix,levels,build:resolve(build),index:hash(readFileSync(join(build,'index.html')))})
  const ids=[...new Set(levels.map(l=>l.id))]
  const host=preview(build,0,undefined,undefined,{schemaVersion:1,defaultKey:ids[0]+'@1',
    entries:ids.map(id=>({id,revision:1,label:id}))},dir)
  try{
    await browserReady(host)
    const base='http://127.0.0.1:'+host.address().port
    for(const [i,test] of matrix.entries()){
      const {code,width,height,touch,seed,operation,target}=test
      const level=levels[i],key=[code,width,seed,operation].join('-')
      const row={...test,key,pass:false}
      info.cases.push(row)
      const page=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch,serviceWorkers:'block'})
      const errors=[]
      page.setDefaultTimeout(9000)
      page.on('pageerror',e=>errors.push(e.message))
      const log={test,commands:[],receipts:[],samples:[]}
      try{
        await page.route(base+'/levels/'+level.id+'/1/level.json',r=>r.fulfill({json:level}))
        await page.goto(base+'/?id='+level.id+'&v=1')
        await page.waitForFunction(()=>window.ct&&window.observe(-2).ready)
        if(target==='plate')await place(page,test,log)
        else await exercise(page,test,log)
        equal(errors,[])
        row.pass=true
      }catch(e){
        row.failure=e.stack
        console.log(key,e.message.slice(0,240),errors)
        await page.screenshot({path:join(dir,key+'.png')})
      }finally{
        const raw=await page.evaluate(()=>window.observe?.())
        const bytes=gzipSync(JSON.stringify({...log,errors,raw}))
        row.sha256=hash(bytes)
        writeFileSync(join(dir,key+'.json.gz'),bytes,{flag:'wx'})
        await page.close()
      }
      if(info.cases.filter(r=>!r.pass).length>=3)break
    }
  }finally{host.close()}
  const passed=info.cases.filter(r=>r.pass).length
  console.log('controlled motion and placement',passed,'/',matrix.length)
  equal(passed,matrix.length)
})
