import {ok,deepStrictEqual as equal} from 'node:assert/strict'
import {setTimeout as delay} from 'node:timers/promises'
import {project,inViewport,motionSample} from '../tools/input-proof.ts'
import {checkViewPoint,isViewClick,readViewButton,viewCenter} from '../tools/replay-view.ts'
import {namedAnchor,partAim,partFields,partPress,verifyOwner,verifyPartReceipt,visibleAnchor} from '../tools/replay-parts.ts'

export const viewport=mode=>mode==='touch'?{width:390,height:844}:{width:1280,height:720}

// Capture in segments below the rolling buffer limits, and never drop a hole.
export async function collect(page,trace){
  const state=JSON.parse(await page.evaluate(([tick,draw,received])=>{
    const o=window.observe(tick,draw,received)
    return JSON.stringify({frames:o.frames,draws:o.draws,input:o.input,seed:o.seed,
      presentation:o.presentation,pauses:o.pauses,raw:o.raw,tick:o.tick,dt:o.dt,rendered:o.rendered,ready:o.ready,paused:o.paused,
      audio:o.audioEvents},(key,value)=>{
        if(typeof value==='number'&&!Number.isFinite(value))throw Error('E_CT_NONFINITE '+key)
        return value
      })
  },[trace.frames.length,trace.draws.length,trace.input.length]))
  for(const name of ['frames','draws','input']){
    for(const row of state[name]){
      equal(name==='frames'?row.tick:row.seq-1,trace[name].length,'E_CT_GAP '+name)
      trace[name].push(row)
    }
    delete state[name]
  }
  Object.assign(trace,state)
}
export async function execute(page,job,trace){
  const {mode,variant,test}=job
  const touch=mode==='touch'
  const cdp=touch?await page.context().newCDPSession(page):null
  let state=await page.evaluate(()=>window.ct.state())
  trace.initial=state
  equal([state.seq,state.units,state.tick,state.received,state.finished],[0,0,0,0,false])
  let [x,y]=[0,0],press,pending=false,shift=job.offset,chunk=0,held,selectedDraw
  let pressed=false,panMode=false,blankPan=false
  const budget=test.timeoutMs*3
  trace.scheduledEnd=test.steps.reduce((n,s)=>n+3*s.durationMs,0)
  const hold=async ms=>{
    const start=performance.now()
    do{await delay(Math.ceil(ms-performance.now()+start))}while(performance.now()-start<ms)
    trace.waits.push({received:state.received,units:state.units,ms,elapsed:performance.now()-start})
  }
  if(variant==='C')await hold(600)

  // Grouping affects only command boundaries. Never advance across a scheduled event.
  async function until(target){
    ok(target<=budget,'E_TIMEOUT /trial')
    if(state.units>=target)return
    const commands=await page.evaluate(({initial,target,variant,chunk})=>{
      const a=[],api=window.ct
      let s=initial
      while(s.units<target&&!s.finished){
        const n=variant==='B'?[1,7,13][chunk++%3]:variant==='A'?1:1000
        const units=Math.min(target,(Math.floor(s.units/50)+n)*50)
        s=api.send({epoch:s.epoch,seq:s.seq+1,op:'advance',tick:s.tick,units,received:s.received})
        a.push(s)
      }
      return a
    },{initial:state,target,variant,chunk})
    chunk+=commands.length
    ok(commands.length,'E_CT_CLOSED')
    trace.commands.push(...commands.map(s=>({...s,op:'advance'})))
    state=commands.at(-1)
    if(state.draw-trace.draws.length>1000||state.tick-trace.frames.length>1000)await collect(page,trace)
  }
  async function dispatch(type,u,v,step,selected){
    const s=test.steps[step],path='/steps/'+step
    ok(inViewport(u,v,viewport(mode))&&inViewport(Math.fround(u),Math.fround(v),viewport(mode)),'E_INPUT /viewport')
    if(type==='down'&&!cdp)await page.mouse.move(u,v)
    let button
    if(type==='down'&&s.view){
      // The controlled clock cannot silently insert an extra frame for
      // scrolling. Only buttons visible on this scheduled draw are valid.
      button=checkViewPoint(await page.evaluate(readViewButton,s.view),viewport(mode),path)
      equal([button.seq,button.tick,button.received,button.xy,button.orbit],
        [state.draw,state.tick,state.received,[u,v],selected.orbit],'E_CT_STALE_VIEW '+path)
    }else if(type==='down'){
      // Compare the live camera, not just the previously rendered snapshot.
      // This runs after both the C wait and any mouse hover. No further await
      // is allowed between this check and issuing the actual down.
      const {cursor,projection,center,visible,part,capture}=await page.evaluate(({target,part})=>{
        const current=window.observe(-2)
        return {cursor:window.ct.state(),projection:current.projection,
          center:target?current.screen[target]:null,visible:target?current.visible[target]:null,
          part:part?current.parts?.[target]?.[part]:undefined,capture:current.capture}
      },{target:s.target,part:s.part})
      equal(cursor,state,'E_CT_STALE_SESSION')
      equal(projection,selected.projection,'E_CT_STALE_VIEW')
      const target=s.target
      if(s.part){
        ok(!capture,'E_CAPTURE '+path)
        const item=selected.parts[target][s.part]
        equal([part?.partId,part?.nodePath,part?.visible,part?.center,part?.anchors],
          [item.partId,item.nodePath,item.visible,item.center,item.anchors],'E_CT_STALE_POINT '+path)
        ok(visibleAnchor(part,s.anchor),'E_CT_HIDDEN '+path)
        if(namedAnchor(s.anchor))equal([part.partProfile,part.matrix,part.surfaces],
          [item.partProfile,item.matrix,item.surfaces],'E_CT_STALE_POINT '+path)
      }else if(target){
        equal(center,selected.screen[target],'E_CT_STALE_POINT')
        ok(visible,'E_CT_HIDDEN')
      }
    }
    if(held)verifyOwner(await page.evaluate(()=>window.observe(-2).capture),held,path)
    const sent={step,type,x:u,y:v,units:state.units,tick:state.tick,draw:state.draw,seq:state.received+1,wall:performance.now()}
    if(type==='down'||s.part)sent.target=s.target
    if(s.part)Object.assign(sent,partFields(s),{sampleDraw:selectedDraw})
    if(s.view)Object.assign(sent,{view:s.view,sampleDraw:selectedDraw,...(button?{button}:{})})
    trace.dispatch.push(sent)
    if(cdp)await cdp.send('Input.dispatchTouchEvent',{
      type:{down:'touchStart',move:'touchMove',up:'touchEnd'}[type],
      touchPoints:type==='up'?[]:[{id:1,x:u,y:v}]
    })
    else if(type==='move')await page.mouse.move(u,v)
    else await page.mouse[type]()
    // Acknowledgement by CDP is not the page receipt.
    await page.waitForFunction(n=>window.ct.state().received>=n,sent.seq,{timeout:2500})
    if(s.view&&type==='up')await page.waitForFunction(n=>{
      const up=window.observe(-2).input.at(-1)
      return up?.seq===n&&up.viewAccepted===true
    },sent.seq,{timeout:2500})
    state=await page.evaluate(({epoch,seq,tick,units,received})=>
      window.ct.send({epoch,seq:seq+1,tick,units,received:received+1,op:'barrier'}),state)
    trace.commands.push({...state,op:'barrier'})
    sent.ack=performance.now()
    x=u;y=v
    if(s.view){
      const {hit,orbit,received}=await page.evaluate(()=>{
        const o=window.observe(-1,-1),d=o.draws.at(-1)
        return {hit:o.input.at(-1),orbit:d.orbit,received:d.received}
      })
      equal([hit.seq,hit.view,hit.gesture,hit.isTrusted,hit.drawSeq,received,orbit],
        [sent.seq,s.view,'view',true,sent.draw,sent.seq,hit.orbit],'E_CT_BUTTON '+path)
      if(type==='up')panMode=orbit.panMode
    }else if(type==='down'||held){
      const hit=await page.evaluate(()=>window.observe(-2).input.at(-1))
      equal(hit.seq,sent.seq,'E_CT_RECEIPT '+path)
      if(type==='down'){
        if(blankPan)ok(hit.gesture==='camera'&&hit.hitId===null&&hit.orbit?.panMode,'E_HIT '+path+'/pan')
        if(s.part){
          const item=selected.parts[s.target][s.part]
          held=partPress(s,hit,item.partId,viewport(mode),path,shift,item.partProfile)
          if(namedAnchor(s.anchor))equal([hit.nodePath,hit.partAnchors,hit.partSurfaces,hit.ray.projection],
            [item.nodePath,item.anchors,item.surfaces,selected.projection],'E_CT_RECEIPT '+path)
        }
        else if(s.target)ok(hit.hitId===s.target&&hit.hitPart==null,'E_HIT '+path)
        pending=hit.gesture==='pending'
      }else{
        verifyPartReceipt(hit,held,path)
        if(type==='up')held=undefined
      }
    }
  }
  for(const [i,s] of test.steps.entries()){
    const begin=state.units
    ok(s.durationMs<=s.timeoutMs,'E_TIMEOUT /steps/'+i)
    const end=begin+s.durationMs*3
    if(s.view!==undefined)ok(!pressed&&!held&&isViewClick(s),'E_CT_VIEW_STEP '+i)
    if(s.type==='wait'){
      await until(end)
      if(state.finished&&i!==test.steps.length-1)throw Error('E_CT_EARLY_END')
      continue
    }
    const d=await page.evaluate(()=>window.observe(-1,-1).draws.at(-1))
    equal([d.tick,d.seq,d.units],[state.tick,state.draw,state.units])
    selectedDraw=d.seq
    if(s.view){
      const r=d.viewButtons?.[s.view]
      ok(r?.visible&&r.enabled,'E_CT_HIDDEN /steps/'+i+'/view')
      const [u,v]=viewCenter(r)
      await dispatch('down',u,v,i,d)
      await until(end)
      await dispatch('up',u,v,i)
      press=undefined
      pending=false
      continue
    }
    if(s.deltaView&&!s.part)throw Error('E_CAPTURE /steps/'+i+'/deltaView')
    if(s.target&&!s.part)ok(d.visible[s.target],'E_HIT /visible/'+s.target)
    const [a,b]=s.part?partAim(s,d,held,'/steps/'+i).xy:
      s.target?d.screen[s.target]:s.repeat?press:s.world?project(s.world,d.projection):[s.x,s.y]
    if(s.type==='move'){
      const u=x,v=y,immediate=pending&&test.steps[i-1]?.type==='down'&&!test.steps[i-1].durationMs
      for(let j=1;j<=10;j++){
        await until(begin+Math.round(s.durationMs*3*j/10))
        const t=motionSample(j,s.durationMs,0,immediate).fraction
        await dispatch('move',j===10?a:u+t*(a-u),j===10?b:v+t*(b-v),i)
      }
      pending=false
      continue
    }
    if(s.type!=='up'){
      blankPan=panMode&&s.type==='down'&&!s.target
      if(shift&&!blankPan)ok(s.target,'E_OFFSET /missing')
      press=[a+(blankPan?0:shift),b]
      if(variant==='C'&&s.target)await hold(75)
      await dispatch('down',press[0],press[1],i,d)
      if(!blankPan)shift=0
    }else if(a!==x||b!==y)await dispatch('move',a,b,i)
    await until(end)
    if(s.type!=='down')await dispatch('up',x,y,i)
    pressed=s.type==='down'
  }
  trace.observeAt=state
  if(test.kind==='author'){
    await until(Math.max(state.units+3*test.observeMs,50*(state.tick+1)))
  }else{
    ok(!shift,'E_OFFSET /missing')
    while(!state.finished&&state.units<budget)await until(Math.min(budget,state.units+1500))
    ok(state.finished,'E_TIMEOUT /victory')
  }
  trace.last=state
  await collect(page,trace)
}
