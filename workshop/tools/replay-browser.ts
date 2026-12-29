import {samplePrecise as sampleTarget} from './replay-precision'
import {sampleOrdinary,type AimRequest} from './replay-ordinary'
import {bounded,diagnosticsMs,cleanupMs} from './replay-deadline'
export {sampleTarget}
import type {Page} from 'playwright'
import {setTimeout as delay} from 'node:timers/promises'
import type {Step,Trial} from './replay-core'
import {checkPartView,namedAnchor,partAim,partFields,partPress,pendingGroupDraw,readPartView,receiptAnchor,verifyOwner,visibleAnchor,type PartPress} from './replay-parts'
import type {Level} from '../engine/types'
import {verifyObservation} from './observe-r10'
import {inViewport,project,motionSample,type Interval} from './input-proof'
import {attemptedPoint} from './input-diagnosis'
import {aimViewButton,isViewClick,viewPaint} from './replay-view'
export {motionSample} from './input-proof'

type Dispatch={step:number,type:string,x:number,y:number,ms:number,ackMs?:number,target?:string,visible?:boolean}
  &Pick<Step,'part'|'anchor'|'deltaView'|'view'>&{seq?:number}

type Probe={before:number,page:number,after:number}
// Map driver action time to page time using round-trip bounds, without
// assuming equal one-way delays. Allow for reduced browser clock precision.
export function clockBounds(probes:Probe[]){
  if(!probes.length||probes.some(p=>![p.before,p.page,p.after].every(Number.isFinite)||p.before>p.after))return
  const low=Math.max(...probes.map(p=>p.page-p.after))-.1
  const high=Math.min(...probes.map(p=>p.page-p.before))+.1
  if(low<=high)return {low,high}
}

/** Only the public read-only snapshot crosses from the game into the driver. */
export function recorder(page:Page,level?:Level){
  const frames:any[]=[],input:Dispatch[]=[]
  const draws:any[]=[],samples:any[]=[]
  let state:any=null,startedAt:number|undefined
  let abandoned=false
  function quarantine(){
    if(abandoned)return
    abandoned=true
    void page.close?.().catch(()=>{})
  }
  async function capture(checkpoint=false){
    // Transfer a single JSON string. Serializing each nested position as a
    // separate protocol value can stall touch delivery during long gestures.
    if(abandoned)throw Error('E_TRACE /capture quarantined')
    const next=JSON.parse(await bounded(page.evaluate(([from,rendered,received])=>{
      const data=(window as any).observe(from,rendered,received)
      return JSON.stringify(data)
    },[frames.length,draws.length,samples.length]),performance.now()+diagnosticsMs,'E_TRACE /capture timeout',quarantine))
    if(abandoned)throw Error('E_TRACE /capture quarantined')
    for(const key of ['frames','input','draws'])if(!Array.isArray(next[key])){
      state=next
      throw Error('E_TRACE /'+key+' missing')
    }
    for(const frame of next.frames) frames.push(frame)
    for(const draw of next.draws)draws.push(draw)
    for(const sample of next.input)samples.push(sample)
    state={...next,frames,draws,input:samples}
    if(level&&!checkpoint)verifyObservation(state,level,input)
    return state
  }
  const timing:Record<string,unknown>[]=[]
  const timeline:Interval[]=[]
  async function calibrate(){
    if(startedAt===undefined||!input.length&&!timing.some(t=>t.dispatchProbe))return
    const probes:Probe[]=[]
    try{
      const end=performance.now()+cleanupMs
      for(let i=0;i<5;i++){
        if(abandoned||performance.now()>=end)return {probes,unavailable:true}
        const before=performance.now()-startedAt
        const stamp=await bounded(page.evaluate(()=>performance.now()),end,'E_TRACE /clock timeout',quarantine)
        probes.push({before,page:stamp,after:performance.now()-startedAt})
      }
      return {probes,bounds:clockBounds(probes)}
    }catch{return {probes,unavailable:true}}
  }
  return {capture,calibrate,input,timing,timeline,quarantine,get abandoned(){return abandoned},get state(){return state},start(){
    startedAt=performance.now()
    return startedAt
  },get actionMs(){return startedAt===undefined?undefined:performance.now()-startedAt}}
}

// startedMs is read in the page after the request leaves the driver. This
// gives a conservative bound without another round trip or synchronising
// the two clocks. One tick for a tap, one additional tick for mouse hover.
// No resampling after the press or for an explicit coordinate.
async function freshPress(page:Page,args:AimRequest,start:number,end:number,path:string,
  timing:Record<string,unknown>,checkPoint:(a:number,b:number)=>void,quarantine:()=>void){
  const limit=Math.min(end,performance.now()+1200)
  const skipped:{tick:number,reason:string,driverGotMs:number,sendBefore:number}[]=[]
  const transport={route:args.touch?'touch':'mouse',skipped,limitMs:limit-start}
  timing.transport=transport
  const stale=(args.shift?'E_OFFSET ':'E_INPUT ')+path+'/target sampling budget exhausted'
  const error=limit===end?'E_TIMEOUT '+path:stale
  for(;;){
    const before=performance.now()
    if(before>=limit)throw Error(error)
    const request={...args,budget:limit-before}
    const point=await bounded<Awaited<ReturnType<typeof sampleTarget|typeof sampleOrdinary>>>(args.shift?page.evaluate(sampleTarget,request):page.evaluate(sampleOrdinary,request),
      limit,error,quarantine)
    const driverGotMs=performance.now()-start
    timing.sample=point?.sample
    if(driverGotMs>=limit-start)throw Error(error)
    if(!point?.sample||typeof point.visible!=='boolean'||typeof point.moving!=='boolean'||
      !Array.isArray(point.xy)||point.xy.length!==2||!point.xy.every(Number.isFinite))
      throw Error('E_INPUT '+path+'/target invalid sampling response')
    const {tick,drawMs,selectedMs,reason}=point.sample
    if(reason==='unstable-turn')throw Error('E_INPUT '+path+'/target no stable visible direction')
    if(reason==='no-window')throw Error('E_OFFSET '+path+'/target no stable visible sampling window')
    if(!point.visible&&args.shift)throw Error('E_OFFSET '+path+'/target requires a visible center')
    const [x,y]=point.xy
    checkPoint(x+args.shift,y)
    let sendBefore=limit-start
    if(point.moving&&point.visible){
      if(![drawMs,point.startedMs,selectedMs].every(Number.isFinite)||selectedMs<drawMs||selectedMs<point.startedMs)
        throw Error('E_INPUT '+path+'/target missing draw lifetime')
      const ageLimit=(args.touch?1:2)*1000/60
      sendBefore=Math.min(sendBefore,before-start+drawMs-point.startedMs+ageLimit-.2)
    }
    Object.assign(transport,{driverGotMs,sendBefore,startedMs:point.startedMs})
    if(driverGotMs>=sendBefore){
      skipped.push({tick,driverGotMs,sendBefore,reason:'late-response'})
      continue
    }
    if(!args.touch){
      await bounded(page.mouse.move(x+args.shift,y),limit,error,quarantine)
      const movedMs=performance.now()-start
      Object.assign(transport,{movedMs})
      if(movedMs>=sendBefore){
        skipped.push({tick,driverGotMs,sendBefore,reason:'late-hover'})
        continue
      }
    }
    return {...point,driverGotMs,sendBefore}
  }
}

// Return the visible sampling result by value on the input session. The
// browser only observes. No DOM handler, synthetic event or game write.
async function sampleTouch(cdp:import('playwright').CDPSession,args:Parameters<typeof sampleTarget>[0]){
  const reply=await cdp.send('Runtime.evaluate',{
    expression:'('+sampleTarget.toString()+')('+JSON.stringify(args)+')',
    awaitPromise:true,returnByValue:true
  })
  const point=reply?.result?.value
  if(reply?.exceptionDetails||reply?.result?.type!=='object'||!point||
    typeof point.visible!=='boolean'||typeof point.moving!=='boolean'||!Array.isArray(point.xy))
    throw Error('E_INPUT /target invalid sampling response')
  return point as Awaited<ReturnType<typeof sampleTarget>>
}

// Bound the age at the *driver* without assuming a symmetric CDP round trip.
// These probes are part of the step budget. The post-trial clock calibration
// stays independent and is never used to steer an input.
async function freshTouch(cdp:import('playwright').CDPSession,args:Parameters<typeof sampleTarget>[0],
  start:number,end:number,path:string,timing:Record<string,unknown>,quarantine:()=>void){
  const limit=Math.min(end,performance.now()+1200)
  const timeout=limit===end?'E_TIMEOUT '+path:'E_OFFSET '+path+'/target sampling budget exhausted'
  const probes:Probe[]=[]
  const skipped:{tick:number,returnedMs:number,driverGotMs:number,expiresMs:number}[]=[]
  const transport={probes,skipped,limitMs:limit-start}
  timing.transport=transport
  function remaining(now:number){
    if(now>=end)throw Error('E_TIMEOUT '+path)
    if(now>=limit)throw Error('E_OFFSET '+path+'/target sampling budget exhausted')
    return limit-now
  }
  for(let i=0;i<3;i++){
    const before=performance.now()-start
    remaining(before+start)
    const {result}=await bounded(cdp.send('Runtime.evaluate',{expression:'performance.now()',returnByValue:true}),limit,timeout,quarantine)
    probes.push({before,page:result?.value,after:performance.now()-start})
  }
  const bounds=clockBounds(probes)
  if(!bounds)throw Error('E_INPUT '+path+'/target inconsistent dispatch clock')
  Object.assign(transport,{bounds})
  const record=(point:Awaited<ReturnType<typeof sampleTouch>>)=>{
    const driverGotMs=performance.now()-start
    timing.sample=point.sample
    // A late reply can exhaust the budget here. Bind the diagnostic
    // cutoffs to that reply before throwing, not to the preceding skip.
    const expiresMs='expiresMs' in point?point.expiresMs:undefined
    const sendBefore=expiresMs===undefined?limit-start:Math.min(limit-start,expiresMs-bounds.high)
    Object.assign(transport,{driverGotMs,expiresMs,sendBefore,
      pageCutoffMs:'pageCutoffMs' in point?point.pageCutoffMs:undefined})
    return {driverGotMs,sendBefore}
  }
  for(;;){
    const budget=remaining(performance.now())
    const point=await bounded(sampleTouch(cdp,{...args,budget}),limit,timeout,quarantine,record)
    const {driverGotMs,sendBefore}=record(point)
    remaining(driverGotMs+start)
    if(!point.moving||!point.visible||point.sample?.reason==='no-window')return {...point,driverGotMs,sendBefore:limit-start}
    if(!('expiresMs' in point)||!Number.isFinite(point.expiresMs)||!Number.isFinite(point.returnedMs))
      throw Error('E_INPUT '+path+'/target missing projection lifetime')
    if(driverGotMs<sendBefore)return {...point,driverGotMs,sendBefore}
    // No pointer event has been issued. A delayed response may still leave
    // time for a fresh observation, never for an additional tap.
    skipped.push({tick:point.sample.tick,returnedMs:point.returnedMs,driverGotMs,expiresMs:point.expiresMs})
  }
}

// A browser may acknowledge a touch before the last pointer sample is
// delivered. Count the entire observation from the later page timestamp.
export function observedThrough({tick,start,ms}:{tick:number,start:number,ms:number}){
  const state=(window as any).observe(-1,-1)
  const last=state.input.at(-1),frame=state.frames.at(-1)
  const now=performance.now()
  if(now-Math.max(start,last?.receivedAt??start)<ms)return null
  return frame.events>0||frame.tick>Math.max(tick,last?.tick??0)?now:null
}

// Part coordinates are measured, never extrapolated from the body. Re-read
// after mouse hover, before a down, while no pointer has yet been committed.
async function freshPart(page:Page,s:Step,held:PartPress|undefined,args:AimRequest,
  start:number,end:number,path:string,timing:Record<string,unknown>,
  checkPoint:(a:number,b:number)=>void,quarantine:()=>void,viewport:{width:number,height:number}){
  const press=s.type==='down'||s.type==='click'
  const limit=Math.min(end,performance.now()+1200)
  const timeout=limit===end?'E_TIMEOUT '+path:'E_INPUT '+path+'/part sampling budget exhausted'
  const query={target:s.target!,part:s.part!}
  const skipped:object[]=[]
  const transport={route:args.touch?'touch':'mouse',skipped,limitMs:limit-start}
  timing.transport=transport
  let hover:number[]|undefined
  let pending:{seq:number,received:number,partId:string,profile?:string,nodePath:string,cycle?:number}|undefined
  for(;;){
    const before=performance.now()
    if(before>=limit)throw Error(timeout)
    const data=await bounded(page.evaluate(readPartView,query),limit,timeout,quarantine)
    const d=data.draw
    const snapshot={tick:d?.tick,seq:d?.seq,drawMs:d?.time,selectedMs:data.selectedMs,lead:0,
      part:s.part,partId:data.current?.partId,center:data.current?.center,visible:data.current?.visible,
      ...(namedAnchor(s.anchor)?{anchor:s.anchor,partProfile:data.current?.partProfile,
        surface:data.current?.surfaces?.[s.anchor]}:{}),
      viewport:[d?.projection?.width,d?.projection?.height]}
    timing.sample=snapshot
    if(d&&(d.projection.width!==viewport.width||d.projection.height!==viewport.height||
       d.projection.left!==0||d.projection.top!==0))
      throw Error('E_INPUT '+path+'/part viewport changed')
    // Wait for the release already received, never send a second input.
    // Keep the original sampling and step deadlines, and recheck the draw.
    if(!held&&pendingGroupDraw(s,data)&&(!pending||pending.seq===d.seq&&pending.received===data.received)){
      if(!pending){
        pending={seq:d.seq,received:data.received,partId:data.current.partId,
          profile:data.current.partProfile,nodePath:data.current.nodePath,...(data.latchUp?{cycle:data.latchUp.cycle}:{})}
        skipped.push({tick:d.tick,...pending,drawReceived:d.received,
          reason:data.latchUp?'pending-latch-release':'pending-group-release'})
      }
      await bounded(page.evaluate(()=>new Promise<void>(done=>requestAnimationFrame(()=>done()))),limit,timeout,quarantine)
      continue
    }
    if(pending&&(!d||d.seq<=pending.seq||!(d.received>=pending.received)||data.current?.partId!==pending.partId||
      data.current?.partProfile!==pending.profile||data.current?.nodePath!==pending.nodePath||
      pending.cycle!==undefined&&(data.current?.cycle!==pending.cycle||data.current?.latched!==true)))
      throw Error('E_INPUT '+path+'/part stale projection after '+(pending.cycle?'latch':'group')+' release')
    checkPartView(s,data,path)
    if(held)verifyOwner(data.capture,held,path)
    if(press&&data.capture)throw Error('E_CAPTURE '+path+' previous pointer still active')
    const aim=partAim(s,d,held,path)
    const sample={...snapshot,...aim}
    timing.sample=sample
    const [x,y]=aim.xy
    checkPoint(x+args.shift,y)
    const driverGotMs=performance.now()-start
    const previous=namedAnchor(s.anchor)?visibleAnchor(data.previous,s.anchor):data.previous?.center
    const moving=previous?.some((v:number,i:number)=>v!==aim.xy[i])
    // Static parts have just been reprojected from the current scene. For
    // moving parts bound the original draw age using the page's own clock.
    const lifetime=moving?(args.touch?1:2)*1000/60+d.time-data.startedMs-.2:250
    const sendBefore=Math.min(limit-start,before-start+lifetime)
    Object.assign(transport,{driverGotMs,sendBefore,startedMs:data.startedMs})
    if(press&&driverGotMs>=sendBefore){
      skipped.push({tick:d.tick,seq:d.seq,reason:'late-response',driverGotMs,sendBefore})
      continue
    }
    if(press&&!args.touch&&(!hover||hover[0]!==x+args.shift||hover[1]!==y)){
      hover=[x+args.shift,y]
      await bounded(page.mouse.move(hover[0],hover[1]),limit,timeout,quarantine)
      continue
    }
    return {xy:aim.xy,visible:aim.visible,lastDown:undefined,lastDownSeq:data.lastDown,
      partId:aim.partId,partProfile:data.current?.partProfile,moving:false,sample,driverGotMs,sendBefore}
  }
}

export async function drive(page:Page,touch:boolean,test:Trial,offset:number,log:ReturnType<typeof recorder>){
  const start=log.start(),deadline=start+test.timeoutMs
  const {quarantine}=log
  const cdp=touch?await bounded(Promise.resolve(page.context().newCDPSession(page)),deadline,
    'E_TIMEOUT /timeoutMs',quarantine):null
  const viewport=page.viewportSize?.()??(touch?{width:390,height:844}:{width:1280,height:720})
  let end=deadline,path='',lastCapture=start,x=0,y=0
  function io<T>(op:Promise<T>){
    return bounded(op,end,'E_TIMEOUT '+path,quarantine)
  }
  function check(){
    if(performance.now()>=end) throw Error('E_TIMEOUT '+path)
  }
  function checkpointDue(){
    // A synchronous trace transfer between two drag samples can take
    // seconds. Prefer the release boundary, but continue to checkpoint
    // prolonged holds. Time spent copying still counts toward the trial.
    const last=log.input.at(-1)?.type
    const active=last==='down'||last==='move'
    return performance.now()-lastCapture >= (active?20000:15000)
  }
  async function wait(ms:number){
    const until=Math.min(end,performance.now()+ms)
    while(performance.now()<until){
      await delay(Math.min(15000,Math.ceil(until-performance.now())))
      check()
      if(checkpointDue()){
        await io(log.capture(true))
        lastCapture=performance.now()
      }
    }
    check()
  }
  let step=0,lastPress:number[]|undefined,pressStart=0,pendingPush=false,held:PartPress|undefined
  let pressed=false,panMode=false
  for(const s of test.steps){
    path='/steps/'+step
    const begin=performance.now()
    end=Math.min(deadline,begin+s.timeoutMs)
    const span:Interval={start:begin-start}
    log.timeline.push(span)
    check()
    const target=s.target
    if(s.view!==undefined&&(pressed||held||!isViewClick(s)))
      throw Error('E_SEQUENCE '+path+'/view requires a separate click')
    if(s.type==='wait'){await wait(s.durationMs);span.end=performance.now()-start;step++;continue}
    if(s.repeat&&(s.type!=='click'||!lastPress))throw Error('E_INPUT '+path+'/repeat')
    const view=s.world?await io(page.evaluate(()=>{
      const data=(window as any).observe(-1,-1)
      const draw=data.draws.at(-1)
      return {projection:draw?.projection,seq:draw?.seq,selectedMs:performance.now()}
    })):undefined
    if(view)Object.assign(span,{draw:view.seq,selectedMs:view.selectedMs})
    function worldPoint(){
      try{return project(s.world!,view?.projection)}
      catch{
        const rejected={viewport,world:s.world,...attemptedPoint(s.world!,view?.projection)}
        Object.assign(span,{rejected})
        throw Error('E_INPUT '+path+'/world invalid projection or outside viewport '+JSON.stringify(rejected))
      }
    }
    function checkPoint(x:number,y:number){
      if(inViewport(x,y,viewport)&&inViewport(Math.fround(x),Math.fround(y),viewport))return
      const rejected={viewport,x,y}
      Object.assign(span,{rejected})
      throw Error('E_INPUT '+path+' outside viewport '+JSON.stringify(rejected))
    }
    const tap=s.type==='click'&&s.durationMs===0
    const args={id:target!,shift:offset,touch,tap,budget:end-performance.now()}
    const timing:Record<string,unknown>={step,target,touch,offset,...partFields(s)}
    if(target||s.view)log.timing.push(timing)
    const button=s.view?await aimViewButton(page,s.view,touch,viewport,path,io):undefined
    if(button)Object.assign(timing,{view:s.view,...button})
    if(s.deltaView!==undefined&&!s.part)throw Error('E_CAPTURE '+path+'/deltaView missing part')
    if(held&&!s.part)verifyOwner(await io(page.evaluate(()=>(window as any).observe(-2).capture)),held,path)
    const projected=s.part?
      await freshPart(page,s,held,args,start,end,path,timing,checkPoint,quarantine,viewport):
      target!==undefined&&(s.type==='down'||s.type==='click')?
      cdp&&offset&&tap?await freshTouch(cdp,args,start,end,path,timing,quarantine):
        await freshPress(page,args,start,end,path,timing,checkPoint,quarantine):undefined
    const point=button?{xy:button.sample.xy,visible:true,lastDown:undefined,moving:false}:
      target===undefined ? {xy:s.repeat?lastPress:s.world?worldPoint():[s.x!,s.y!],visible:undefined,lastDown:undefined,moving:false} :
      projected??await io(page.evaluate(sampleOrdinary,args))
    const driverGotMs=projected?.driverGotMs??performance.now()-start
    if(!point.xy?.every(Number.isFinite)||point.xy.length!==2) throw Error('E_INPUT '+path+'/target '+target)
    let [a,b]=point.xy as [number,number]
    if('sample' in point)timing.sample=point.sample
    if('sample' in point&&point.sample?.reason==='unstable-turn')
      throw Error('E_INPUT '+path+'/target no stable visible direction')
    const shift=offset
    const blankPan=panMode&&!target&&s.type==='down'
    if(offset&&!button&&!blankPan&&(s.type==='down'||s.type==='click')){
      if(!target||!point.visible) throw Error('E_OFFSET '+path+'/target requires a visible '+(s.anchor??'center'))
      if('sample' in point&&point.sample?.reason==='no-window')
        throw Error('E_OFFSET '+path+'/target no stable visible sampling window')
      a+=offset
      offset=0
    }
    checkPoint(a,b)
    let downIssued=false
    async function send(type:'down'|'move'|'up',u:number,v:number){
      check()
      checkPoint(u,v)
      if(type==='down')timing.dispatchActionMs=performance.now()-start
      const sent:Dispatch={step,type,x:u,y:v,ms:performance.now()-start,target,visible:point.visible,...partFields(s),
        ...(button?{view:s.view,seq:button.sample.received+(type==='down'?1:2)}:{})}
      if(cdp){
        const params={
          type:({down:'touchStart',move:'touchMove',up:'touchEnd'} as const)[type],
          touchPoints:type==='up'?[]:[{x:u,y:v,id:1}]
        }
        const invokeMs=performance.now()-start
        if(type==='down'&&projected&&invokeMs>=projected.sendBefore){
          timing.expiredAtMs=invokeMs
          if(invokeMs>=end-start)throw Error('E_TIMEOUT '+path)
          throw Error((shift?'E_OFFSET ':'E_INPUT ')+path+'/target projection expired before dispatch')
        }
        const receipt=cdp.send('Input.dispatchTouchEvent',params)
        if(type==='down')downIssued=true
        log.input.push(sent)
        if(type==='down'&&'returnedMs' in point&&point.returnedMs!==undefined){
          const enqueuedMs=performance.now()-start
          timing.dispatchProbe={route:'cdp',returnedMs:point.returnedMs,driverGotMs,invokeMs,enqueuedMs}
        }
        try{await io(receipt)}catch(error){
          if(log.abandoned)void receipt.then(()=>{
            Object.assign(timing,{[type+'LateAckMs']:performance.now()-start})
          },()=>{})
          throw error
        }
        if(type==='down'&&timing.dispatchProbe)Object.assign(timing.dispatchProbe,{ackMs:performance.now()-start})
      }else{
        const invokeMs=performance.now()-start
        if(type==='down'&&projected&&invokeMs>=projected.sendBefore){
          timing.expiredAtMs=invokeMs
          if(invokeMs>=end-start)throw Error('E_TIMEOUT '+path)
          throw Error((shift?'E_OFFSET ':'E_INPUT ')+path+'/target projection expired before dispatch')
        }
        log.input.push(sent)
        if(type==='move')await io(page.mouse.move(u,v))
        else await io(page.mouse[type]())
      }
      sent.ackMs=performance.now()-start
      x=u;y=v
      check()
    }
    if(s.type==='move'){
      const u=x,v=y
      const previous=test.steps[step-1]
      const immediate=pendingPush&&previous?.type==='down'&&previous.durationMs===0
      // Until a short linear stroke leaves the player's push/lift slop,
      // include the previous receipt in the sample interval. Never catch
      // up missed intervals. Once outside, keep the usual delay after
      // every receipt so a stalled browser cannot bunch the release.
      const linearPush=pendingPush&&previous?.type==='down'&&previous.durationMs>0&&previous.durationMs<500
      let lastSent=performance.now()
      for(let i=1;i<=10;i++){
        const sample=motionSample(i,s.durationMs,performance.now()-pressStart,immediate)
        const starting=linearPush&&Math.hypot(Math.fround(x)-Math.fround(u),Math.fround(y)-Math.fround(v))<=(touch?8:4)
        await wait(starting?Math.max(0,lastSent+sample.wait-performance.now()):sample.wait)
        lastSent=performance.now()
        if(i===10&&s.part)await send('move',a,b)
        else if(immediate)await send('move',u+(a-u)*sample.fraction,v+(b-v)*sample.fraction)
        else await send('move',u+(a-u)*i/10,v+(b-v)*i/10)
      }
    }else{
      const quickTouch=cdp&&point.moving&&s.type==='click'&&s.durationMs===0
      if(s.type!=='up'){
        lastPress=[a,b]
        pendingPush=false
        if(!cdp&&!projected&&!button)await io(page.mouse.move(a,b))
        if(quickTouch){
          // Queue both real CDP events in order. Waiting for a down receipt
          // before sending a zero-duration up adds an unintended hold. If
          // down fails synchronously before dispatch, propagate it alone.
          const down=send('down',a,b)
          if(!downIssued)await down
          const pair=await Promise.allSettled([down,send('up',a,b)])
          for(const receipt of pair)if(receipt.status==='rejected')throw receipt.reason
        }else await send('down',a,b)
        pressStart=performance.now()
      }else if(x!==a||y!==b){
        // Browser receipts use float coordinates. A zero offset from the
        // actual down can differ from the double originally dispatched.
        // CDP still needs an explicit move if the pointer has left that point.
        const atOrigin=held&&s.target===held.target&&s.part===held.part&&
          s.deltaView?.[0]===0&&s.deltaView[1]===0&&a===held.origin[0]&&b===held.origin[1]&&
          Math.fround(x)===a&&Math.fround(y)===b
        if(!atOrigin)await send('move',a,b)
      }
      if(s.durationMs) await wait(s.durationMs)
      if(s.type!=='down'&&!quickTouch) await send('up',a,b)
      if(button){
        const paint=await viewPaint(page,button.sample,path,io)
        Object.assign(timing,{paint})
        panMode=paint.orbit.panMode
        lastPress=undefined
      }
      if(blankPan){
        const down=await io(page.evaluate(()=>(window as any).observe(-2).input.at(-1)))
        if(down?.type!=='pointerdown'||down.gesture!=='camera'||down.hitId!==null||!down.orbit?.panMode)
          throw Error('E_HIT '+path+' pan requires empty canvas')
      }
      if(target&&(s.type==='down'||s.type==='click')){
        const hit=await io(page.evaluate(()=>(window as any).observe(-1,-1).input
          .filter((e:any)=>e.type==='pointerdown').at(-1)))
        if(hit)Object.assign(timing,{eventMs:hit.time,receivedMs:hit.receivedAt,receivedTick:hit.tick,
          actual:[hit.x,hit.y],receivedCenter:hit.center,hitId:hit.hitId})
        if(hit&&('lastDownSeq' in point?hit.seq===point.lastDownSeq:hit.time===point.lastDown))
          throw Error('E_HIT '+path+'/target expected '+target+', no new pointerdown was recorded')
        if(s.part){
          if(hit)Object.assign(timing,{hitPart:hit.hitPart,hitPartId:hit.hitPartId,partCenter:hit.partCenter,
            ...(namedAnchor(s.anchor)?{receivedAnchor:receiptAnchor(hit,s.anchor),receivedProfile:hit.partProfile}:{}),
            capturedId:hit.capturedId,capturedPart:hit.capturedPart,capturedPartId:hit.capturedPartId,
            gestureId:hit.gestureId,receivedSeq:hit.seq})
          held=partPress(s,hit,'partId' in point?point.partId:'',viewport,path,shift,
            'partProfile' in point?point.partProfile:undefined)
        }else if(!point.visible||!hit||hit.hitId!==target||hit.hitPart!=null)
          throw Error('E_HIT '+path+'/target expected '+target+', visible '+point.visible+', hit '+(hit?.hitId??null))
        pendingPush=hit.gesture==='pending'
        // CDP exposes client coordinates as floats. A moving target may advance after sampling.
        const origin=s.part?receiptAnchor(hit,s.anchor):hit.visible&&hit.center
        if(shift&&(!origin||Math.fround(origin[0]+shift)!==Math.fround(hit.x)||Math.fround(origin[1])!==Math.fround(hit.y)))
          throw Error('E_OFFSET '+path+' pointer did not land at the requested event-time offset')
        check()
      }
      if(s.type==='up'||s.type==='click')held=undefined
      pressed=s.type==='down'
    }
    span.end=performance.now()-start
    step++
    if(checkpointDue()){
      await bounded(log.capture(true),deadline,'E_TIMEOUT /timeoutMs',quarantine)
      lastCapture=performance.now()
      if(lastCapture>=deadline) throw Error('E_TIMEOUT /timeoutMs')
    }
  }
  end=deadline
  path='/observeMs'
  const observation:Interval&{pageStart?:number,pageEnd?:number}={start:performance.now()-start}
  log.timeline.push(observation)
  if(test.kind==='author'){
    const initial=await io(page.evaluate(()=>{
      const tick=(window as any).observe(-1,-1).tick
      return {tick,pageStart:performance.now()}
    }))
    Object.assign(observation,initial)
  }
  if(test.observeMs) await wait(test.observeMs)
  if(test.kind==='author'){
    // Pointer samples carry the last completed tick. The transition caused by
    // that input first appears in the next frame, even for a 1 ms observation.
    for(;;){
      const end=await io(page.evaluate(observedThrough,
        {tick:observation.tick!,start:observation.pageStart!,ms:test.observeMs}))
      if(end!==null){
        observation.pageEnd=end
        break
      }
      await wait(4)
    }
    check()
  }
  if(test.kind!=='author'){
    if(offset) throw Error('E_OFFSET /steps no target')
    path='/timeoutMs'
    // A final click may arrive between two physics ticks.
    while(!await io(page.evaluate(()=>{
      const state=(window as any).observe(-1,-1)
      const frame=state.frames.at(-1),history=state.presentation?.history
      const last=Array.isArray(history)?history.at(-1):undefined
      return frame?.events===1&&last?.pageShown===true&&last.tick===frame.tick
    }))){
      await wait(50)
    }
    check()
  }
  observation.end=performance.now()-start
}
