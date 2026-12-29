import {Matrix4,Vector4} from 'three'
import type {Level} from '../engine/types'
import {createCamera} from '../player/camera-projection'
import type {Step} from './replay-core'
import {inViewport,motionSample,project} from './input-proof'
import {namedAnchor,receiptAnchor,visibleAnchor} from './replay-parts'
import {framingCoverage} from './framing-coverage'
import type {LayoutSource} from './layout-geometry'

type Viewport={width:number,height:number}
type Test={kind:string,id:string,steps:Step[],observeMs:number,expected?:{settlements:number}}
const gestures=['drag','click','camera','pending','push','carry','part','none'] as const
const results=['moved','stationary','blocked','cameraChanged','unsettled'] as const
export type Intent={
  kind:'solution'|'author',caseId:string,step:number,object?:string,part?:string,
  gesture?:typeof gestures[number],result?:typeof results[number],tolerance?:number
}
const isPress=(s?:Step)=>s?.type==='down'||s?.type==='click'
const key=(kind:string,id:string)=>kind+'/'+id
const finite=Number.isFinite
const validPoint=(x:number,y:number,view:Viewport)=>
  inViewport(x,y,view)&&inViewport(Math.fround(x),Math.fround(y),view)

function requireIntent(ok:unknown,path:string):asserts ok{
  if(!ok)throw Error('E_INTENT '+path)
}
function keys(row:any,fields:string[],path:string){
  requireIntent(row&&typeof row==='object'&&!Array.isArray(row),path)
  for(const name of Object.keys(row))requireIntent(fields.includes(name),path+'/'+name)
}

// The independent sidecar can only add constraints. In particular an
// occlusion expectation cannot override a required target-centre hit.
export function readIntents(level:Level,tests:Test[],document?:unknown):Intent[]{
  if(document===undefined)return []
  const doc=document as any
  keys(doc,['schemaVersion','levelId','revision','seed','intents'],'/')
  requireIntent(doc.schemaVersion===1,'/schemaVersion')
  requireIntent(doc.levelId===level.id&&doc.revision===level.revision&&doc.seed===level.seed,'/levelId /revision /seed')
  requireIntent(Array.isArray(doc.intents),'/intents')
  const cases=new Map(tests.map(t=>[key(t.kind,t.id),t]))
  const ids=new Set(level.objects.map(o=>o.id)),seen=new Set<string>()
  for(const [i,it] of doc.intents.entries()){
    const path='/intents/'+i
    keys(it,['kind','caseId','step','object','part','gesture','result','tolerance'],path)
    requireIntent(['solution','author'].includes(it.kind)&&typeof it.caseId==='string',path+'/kind /caseId')
    const id=key(it.kind,it.caseId),test=cases.get(id)
    requireIntent(test,path+'/caseId')
    const step=test.steps[it.step]
    requireIntent(Number.isSafeInteger(it.step)&&isPress(step),path+'/step expected down or click')
    requireIntent(!seen.has(id+'/'+it.step),path+'/step duplicate')
    seen.add(id+'/'+it.step)
    requireIntent(it.object!==undefined||it.part!==undefined||it.gesture!==undefined||it.result!==undefined,path+' empty')
    if(it.object!==undefined)
      requireIntent(ids.has(it.object)&&(!step.target||it.object===step.target),path+'/object')
    if(it.part!==undefined){
      requireIntent(typeof it.part==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$/.test(it.part)&&
        (step.target||it.object)&&(!step.part||it.part===step.part),path+'/part')
      requireIntent(!it.gesture||it.gesture==='part',path+'/gesture')
    }
    if(it.gesture!==undefined)requireIntent(gestures.includes(it.gesture),path+'/gesture')
    if(it.result!==undefined)requireIntent(results.includes(it.result),path+'/result')
    const movement=['moved','stationary','blocked'].includes(it.result)
    if(movement)requireIntent(it.object||step.target,path+'/object required')
    if(it.result==='blocked')requireIntent(!step.target,path+'/result conflicts with target')
    if(it.result==='unsettled')requireIntent(test.kind==='author'&&test.expected?.settlements!==1,path+'/result conflicts with settlement')
    if(it.result==='cameraChanged')requireIntent(!it.gesture||it.gesture==='camera',path+'/gesture')
    if(it.tolerance!==undefined)requireIntent(movement&&finite(it.tolerance)&&it.tolerance>=0,path+'/tolerance')
  }
  return doc.intents
}

// For a rejected projection still show the attempted pixel and clip depth.
// project() remains authoritative for all dispatched world points.
export function attemptedPoint(world:number[],view:any){
  if(view?.matrix?.length!==16)return {}
  const p=new Vector4(...world,1).applyMatrix4(new Matrix4().fromArray(view.matrix))
  if(!finite(p.w)||p.w<=0||!finite(p.z)||Math.abs(p.z)>p.w)return {depth:p.z,w:p.w}
  return {x:(view.left??0)+(1+p.x/p.w)*view.width/2,y:(view.top??0)+(1-p.y/p.w)*view.height/2}
}

export function inputPreflight(level:Level,solution:{steps:Step[]},acceptance:{cases:Omit<Test,'kind'>[]},
                               document?:unknown,collection?:boolean,source?:LayoutSource){
  const tests:Test[]=[...acceptance.cases.map(t=>({...t,kind:'author'})),
    {kind:'solution',id:'solve',steps:solution.steps,observeMs:0}]
  const intents=readIntents(level,tests,document)
  const issues:object[]=[],pending:object[]=[],checks:object[]=[]
  const ids=new Map(level.objects.map(o=>[o.id,o]))
  const {framing,art}=level.scene
  const unknown=!!framing&&!!art&&collection===undefined
  const initial:object[]=[]
  for(const [mode,width,height] of [['mouse',1280,720],['touch',390,844]] as const){
    const {fit,camera,orbit}=createCamera(level)
    const scale=fit(width,height,collection??false)
    camera.updateMatrixWorld()
    const viewport={width,height}
    const projection={...viewport,matrix:camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse).toArray()}
    if(framing&&!unknown)initial.push({mode,viewport,projection,scale,orbit:orbit?.read()??null,
      position:camera.position.toArray(),near:camera.near,far:camera.far})
    for(const test of tests){
      let prev:number[]|undefined,press:number[]|undefined
      let changed=false,priorPending=false,pressPending=false
      for(const [i,s] of test.steps.entries()){
        const info={mode,viewport,kind:test.kind,caseId:test.id,step:i,type:s.type,
          ...(s.part?{target:s.target,part:s.part,anchor:s.deltaView?undefined:s.anchor??'center',deltaView:s.deltaView}:{})}
        if(s.durationMs>=s.timeoutMs)issues.push({...info,reason:'step-timeout'})
        if(s.type==='wait')continue
        if(s.view!==undefined){
          pending.push({...info,view:s.view,reason:'requires-view-button'})
          checks.push({...info,view:s.view,point:null,intermediate:0,live:true})
          prev=press=undefined
          priorPending=pressPending=false
          changed=true
          continue
        }
        // A local part point cannot be inferred from the body's centre. Its
        // projection, visibility, and offsets are evidence of a live draw.
        if(s.part){
          const reason=s.deltaView?'captured-view-offset':'requires-part-surface'
          pending.push({...info,reason})
          checks.push({...info,point:null,intermediate:0,live:true})
          if(isPress(s)){press=undefined;pressPending=true}
          prev=undefined
          priorPending=true
          continue
        }
        const world=s.world??(s.target?ids.get(s.target)?.position:undefined)
        const uncertain=unknown&&!!world
        const dynamic:boolean=uncertain||!!s.target||!!s.world&&changed||!!s.repeat&&pressPending
        const out=dynamic?pending:issues
        let point=s.repeat?press:[s.x!,s.y!]
        if(uncertain)point=undefined
        else if(world){
          try{point=project(world,projection)}
          catch{
            const attempted=attemptedPoint(world,projection)
            point=attempted.x===undefined?undefined:[attempted.x,attempted.y!]
            out.push({...info,world,...attempted,reason:point?'outside-viewport':'projection-depth'})
          }
        }
        if(point&&(!world||inViewport(point[0],point[1],viewport))&&!validPoint(point[0],point[1],viewport))
          out.push({...info,point,reason:'outside-viewport'})
        let intermediate=0
        if(s.type==='move'&&prev&&point){
          const before=test.steps[i-1]
          const immediate=before?.type==='down'&&!before.part&&before.durationMs===0&&before.target&&
            ids.get(before.target)?.behaviors?.some(b=>b.type==='drag'&&b.gesture==='pushLift')
          for(let n=1;n<10;n++){
            const t=motionSample(n,s.durationMs,0,!!immediate).fraction
            const [x,y]=prev.map((v,k)=>v+(point![k]-v)*t)
            if(!validPoint(x,y,viewport))(dynamic||priorPending?pending:issues).push({
              ...info,reason:'path-outside-viewport',sample:n,x,y})
            intermediate++
          }
        }
        if(dynamic||s.type==='move'&&priorPending)pending.push({...info,
          reason:uncertain?'unknown-layout':'requires-live-sample',target:s.target})
        checks.push({...info,point:point??null,intermediate,live:dynamic||s.type==='move'&&priorPending})
        if(isPress(s)){press=point;pressPending=dynamic}
        if(level.scene.orbit&&(s.type==='move'||s.type==='up'))changed=true
        prev=point
        priorPending=dynamic
      }
    }
  }
  return {schemaVersion:1,intents:intents.length,issues,pending,checks,
    ...(framing?{framing:{...framing,collection:unknown?null:collection??false,initial,
      coverage:framingCoverage(level,source)}}:{})}
}

type Finding={reason:string,step:number|null,tick?:number,receipt?:number,detail?:unknown}
const movement=(frames:any[],id:string)=>{
  const positions=frames.map(f=>f.objects?.find((o:any)=>o.id===id)?.position)
  if(positions.length<2||!positions.every(p=>p?.length===3&&p.every(finite)))return null
  const start=positions[0]
  return positions.reduce((max,p)=>Math.max(max,Math.hypot(p[0]-start[0],p[1]-start[1],p[2]-start[2])),0)
}
function failureReason(message:string){
  if(/\/view\b/.test(message))return 'view-not-confirmed'
  if(/outside viewport/.test(message))return 'outside-viewport'
  if(/E_TIMEOUT/.test(message))return 'timeout'
  if(/viewport changed/.test(message))return 'viewport-changed'
  if(/stale projection/.test(message))return 'part-projection-stale'
  if(/missing anchor/.test(message))return 'part-anchor-missing'
  if(/hidden or occluded/.test(message))return 'part-surface-unproven'
  if(/E_CAPTURE/.test(message))return 'part-capture-lost'
  if(/E_HIT/.test(message))return 'target-not-confirmed'
  if(/E_OFFSET/.test(message))return 'offset-mismatch'
  if(/\/observeMs/.test(message))return 'incomplete-window'
  if(/\/receipt|\/input\/dispatch/.test(message))return 'receipt-missing'
  if(/\/viewport/.test(message))return 'viewport-changed'
  if(/E_INTERACTION/.test(message))return 'no-action'
  if(/\/expected\/settlements/.test(message))return 'settlement'
  if(/\/expected\/raw/.test(message))return 'physical-assertion'
  return 'execution'
}

// A down precedes the actions in frames[down.tick+1] starting at actionIndex.
// For pre-index traces consume matching actions once in receipt order. A
// missed release must not take an action from the next successful click.
function actionOffsets(input:any[],frames:any[]){
  const offsets=new Map<number,number>()
  let tick=-1,cursor=0
  for(const [i,e] of input.entries()){
    if(tick!==e.tick){tick=e.tick;cursor=0}
    const list=frames[tick+1]?.inputs??[]
    const down=e.type==='pointerdown',up=e.type==='pointerup'
    const id=down?e.hitId:e.capturedId??e.hitId
    if(down){
      if(e.actionIndex!==undefined)cursor=e.actionIndex
      offsets.set(i,cursor)
    }
    const accept=(...types:string[])=>{
      if(list[cursor]?.id===id&&types.includes(list[cursor]?.type))cursor++
    }
    if(down&&e.gesture==='drag'||e.gesture==='carry')accept('grab')
    if(e.gesture==='push')accept('push')
    if(up&&e.gesture==='click'&&e.hitId===id)accept('toggle','eliminate')
    if(up&&['drag','push','carry'].includes(e.gesture))accept('release','cancel')
  }
  return offsets
}

// Pure post-processing for both the live recorder and read-only old runs.
// No target is inferred from proximity to a centre or final state.
export function diagnoseInput(trace:any,test:Test,viewport:Viewport,failure?:string,intents:Intent[]=[]){
  const dispatch:any[]=trace?.dispatch??[],input:any[]=trace?.input??[]
  const frames:any[]=trace?.frames??[],draws:any[]=trace?.draws??[],timeline:any[]=trace?.timeline??[]
  const issues:Finding[]=[],risks:Finding[]=[],pending:Finding[]=[]
  const expected=new Map(intents.filter(i=>i.kind===test.kind&&i.caseId===test.id).map(i=>[i.step,i]))
  const clock=trace?.dispatchClock?.bounds
  const tail=timeline[test.steps.length]
  const settlements=frames.reduce((n,f)=>n+f.events,0)
  const durationMs=tail&&finite(tail.end)?tail.end-tail.start:null
  const endTick=frames.at(-1)?.tick
  // Driver timestamps include transport. Compare only page performance.now()
  // with receipt times measured by that same clock. A draw is not a receipt.
  // Older traces lack these bounds and retain their original driver proof.
  const measured=tail?.pageStart!==undefined||tail?.pageEnd!==undefined
  const lastReceipt=input.at(-1)?.receivedAt
  const receiptMs=measured&&finite(tail.pageEnd)&&finite(tail.pageStart)?
    tail.pageEnd-Math.max(tail.pageStart,lastReceipt??tail.pageStart):null
  const window={requestedMs:test.observeMs,durationMs,receiptMs,startTick:tail?.tick??null,endTick:endTick??null,
    settlements,firstSettlement:frames.find(f=>f.events)?.tick??null,
    complete:durationMs!==null&&durationMs>=test.observeMs&&(!measured||receiptMs!==null&&receiptMs>=test.observeMs)&&
      (test.kind!=='author'||endTick>tail.tick||settlements>0&&endTick===tail.tick)}
  let got=0,drawIndex=0
  const mappings=new Map<number,number>()
  const events=dispatch.map((sent,index)=>{
    const e=input[got]
    const match=e?.type==='pointer'+sent.type&&Math.fround(sent.x)===e.x&&Math.fround(sent.y)===e.y
    const base={index,step:sent.step,type:sent.type,point:[sent.x,sent.y],sentMs:sent.ms,
      acknowledgedMs:sent.ackMs??null}
    if(!validPoint(sent.x,sent.y,viewport))issues.push({reason:'outside-viewport',step:sent.step,detail:base})
    if(!match){
      // A browser may coalesce intermediate moves. The complete endpoint
      // and interior proof remains mandatory in checkInput().
      const requested=test.steps[sent.step]
      // Keep the unmatched receipt as a failure. When the next down is on a
      // different key of the intended device, expose that fact as well.
      if(sent.type==='down'&&e?.type==='pointerdown'&&requested?.part&&
         e.hitId===requested.target&&e.hitPart&&e.hitPart!==requested.part)
        issues.push({step:sent.step,tick:e.tick,receipt:e.seq,reason:'wrong-part',
          detail:{...base,expected:requested.target,expectedPart:requested.part,hit:e.hitId,hitPart:e.hitPart,
            hitPartId:e.hitPartId,receivedPoint:[e.x,e.y],matched:false}})
      if(sent.type!=='move')issues.push({step:sent.step,reason:'receipt-missing',detail:base})
      return {...base,receipt:null,status:sent.type==='move'?'unmatched-move':'missing'}
    }
    mappings.set(got++,sent.step)
    while(drawIndex<draws.length&&draws[drawIndex].received<e.seq)drawIndex++
    const physics=frames[e.tick+1],draw=draws[drawIndex]
    const at={step:sent.step,receipt:e.seq,tick:e.tick}
    const queueMs=e.receivedAt-e.time
    const deliveryMs=clock?[e.receivedAt-sent.ms-clock.high,e.receivedAt-sent.ms-clock.low]:null
    const projection=e.ray?.projection
    if(e.ray&&(!Array.isArray(e.ray.hits)||(e.ray.hits[0]?.id??null)!==e.hitId))
      issues.push({...at,reason:'inconsistent-ray',detail:{hitId:e.hitId,foreground:e.ray.hits?.[0]}})
    if(projection&&(projection.width!==viewport.width||projection.height!==viewport.height||
       projection.left!==0||projection.top!==0))issues.push({...at,reason:'viewport-changed',detail:projection})
    if(queueMs>1000/60||deliveryMs&&deliveryMs[0]>1000/60)
      risks.push({...at,reason:'dispatch-delay',detail:{queueMs,deliveryMs}})
    if(draw&&draw.time-e.receivedAt>2000/60)
      risks.push({...at,reason:'draw-delay',detail:{drawSeq:draw.seq,drawMs:draw.time-e.receivedAt}})
    return {...base,...at,status:'received',hitId:e.hitId,capturedId:e.capturedId,gesture:e.gesture,
      ...(e.gesture==='view'?{view:e.view,viewAccepted:e.viewAccepted,buttonDraw:e.drawSeq}:{}),
      ...(e.gesture==='part'||e.hitPart||e.capturedPart?{hitPart:e.hitPart,hitPartId:e.hitPartId,
        capturedPart:e.capturedPart,capturedPartId:e.capturedPartId,termination:e.termination}:{}),
      ...(e.controlId?{controlId:e.controlId,partGesture:e.partGesture,deltaRatio:e.deltaRatio,
        degraded:e.degraded,fallback:e.fallback,inside:e.inside,restRelease:e.restRelease}:{}),
      ...(e.dragIssue?{dragIssue:e.dragIssue}:{}),
      queueMs,deliveryMs,physicsTick:physics?.tick??null,drawSeq:draw?.seq??null,drawTick:draw?.tick??null,
      simulationMs:physics?physics.time-e.receivedAt:null,drawMs:draw?draw.time-e.receivedAt:null}
  })
  if(got<input.length){
    const e=input[got]
    const cancelled=input.find(i=>['pointercancel','lostpointercapture'].includes(i.type))
    issues.push({reason:cancelled?'cancelled':'receipt-unmatched',step:mappings.get(got-1)??null,
      receipt:(cancelled??e).seq,tick:(cancelled??e).tick})
  }
  if(!failure){
    let cursor=0
    for(const [step,s] of test.steps.entries()){
      const from=cursor
      while(dispatch[cursor]?.step===step)cursor++
      const part=events.slice(from,cursor)
      if(isPress(s)&&part[0]?.type!=='down'||
        (s.type==='click'||s.type==='up')&&part.at(-1)?.type!=='up'||
        s.type==='move'&&part.length!==10)issues.push({reason:'dispatch-missing',step})
      if(s.type==='move'&&!part.some(e=>e.receipt!==null))issues.push({reason:'receipt-missing',step})
    }
  }

  const presses=input.flatMap((e,i)=>e.type==='pointerdown'?[i]:[])
  const offsets=actionOffsets(input,frames)
  const executionErrors=issues.slice()
  const failureStep=failure?.match(/\/steps\/(\d+)/)
  const finished=window.complete&&(!failure||/E_ASSERT|\/expected\//.test(failure))
  const gestures=presses.map((index,n)=>{
    const e=input[index],step=mappings.get(index)??null
    const next=presses[n+1],group=input.slice(index,next)
    const until=input[next]?.tick??endTick
    const at={step,tick:e.tick,receipt:e.seq}
    const nextStep=mappings.get(next)
    const complete=step!==null&&(nextStep===undefined?finished:
      !failureStep||Number(failureStep[1])>=nextStep)&&!executionErrors.some(issue=>
        issue.step===null||issue.step>=step&&(nextStep===undefined||issue.step<nextStep))
    const intend=step===null?undefined:expected.get(step)
    const target=(step===null?undefined:test.steps[step]?.target)??intend?.object
    const ray:any[]=e.ray?.hits??[]
    const behind=target&&ray[0]?.id===e.hitId&&ray.findIndex(h=>h.id===target)>0
    const selected=target??e.hitId
    const range=frames.slice(e.tick,until+1)
    const displacement=selected?movement(range,selected):null
    const actions=frames.slice(e.tick+1,until+2).flatMap(f=>{
      const from=f.tick===e.tick+1?offsets.get(index):0
      const to=f.tick===until+1?offsets.get(next):undefined
      return (f.inputs??[]).slice(from,to).map((a:any)=>({tick:f.tick,id:a.id,type:a.type}))
    })
    const owners:string[]=[]
    for(const g of group)if((g.gesture??'none')!==owners.at(-1))owners.push(g.gesture??'none')
    // An intentionally unreleased long press can become a carry on the
    // timer, without a new pointer sample. Use only the last active gesture.
    if(next===undefined&&group.at(-1).type!=='pointerup'&&owners.at(-1)==='pending'){
      if(trace?.gesture==='carry'||actions.some(a=>a.id===e.hitId&&a.type==='grab'))owners.push('carry')
      if(trace?.gesture==='idle')owners.push('none')
    }
    const gesture=owners.at(-1)
    const changed=group.some(g=>g.orbit&&e.orbit&&(
      ['yaw','pitch','zoom','panMode','view'].some(k=>g.orbit[k]!==e.orbit[k])||
      g.orbit.center?.some((v:number,i:number)=>v!==e.orbit.center?.[i])))
    const covered=draws.findIndex(d=>d.received>=e.seq)
    const draw=covered<0?draws.at(-1):draws[covered-1]
    const hitDisplacement=!e.hitId?null:e.hitId===selected?displacement:movement(range,e.hitId)
    const role=(step===null?undefined:test.steps[step]?.part)??intend?.part
    const surface=target&&role?draw?.parts?.[target]?.[role]:undefined
    const anchor=step===null?undefined:test.steps[step]?.anchor
    const named=namedAnchor(anchor)
    const sample=named?surface?.surfaces?.[anchor]:undefined
    const selectedPoint=role?visibleAnchor(surface,anchor):undefined
    const receipt=named?receiptAnchor(e,anchor):undefined
    const dragIssues=group.filter(g=>g.dragIssue).map(g=>({seq:g.seq,tick:g.tick,reason:g.dragIssue}))
    const up=group.find(g=>g.type==='pointerup'&&g.gestureId===e.gestureId)
    const view=step===null?undefined:test.steps[step]?.view
    const release=up?frames[up.tick+1]:undefined
    const detail={expected:target??null,hit:e.hitId,owners,displacement,hitDisplacement,
      ...(view!==undefined||e.view!==undefined?{view:e.view,expectedView:view,viewAccepted:up?.viewAccepted,
        viewButton:e.viewButton,viewBefore:e.viewBefore,viewAfter:up?.orbit,buttonDraw:e.drawSeq}:{}),
      ...(e.controlId?{controlId:e.controlId,partGesture:e.partGesture,
        degraded:group.some(g=>g.degraded),fallback:group.some(g=>g.fallback),
        controlBefore:frames[e.tick]?.controls?.[e.hitId]?.[e.controlId],
        releaseTick:release?.tick,controlAtRelease:release?.controls?.[e.hitId]?.[e.controlId],
        ...(release?.signals?{signalsAtRelease:release.signals,windowsAtRelease:release.windows,
          releaseTickWrites:release.writes}:{}),
        releaseTickEvents:release?.controlEvents?.filter((a:any)=>a.object===e.hitId&&a.control===e.controlId)}:{}),
      ...(role||e.hitPart?{expectedPart:role??null,partId:surface?.partId,hitPart:e.hitPart,hitPartId:e.hitPartId,
        capturedPart:e.capturedPart,capturedPartId:e.capturedPartId,termination:group.at(-1)?.termination}:{}),
      ...(named?{anchor,partProfile:surface?.partProfile,anchorPoint:sample?.point,anchorVisible:!!selectedPoint,
        anchorReason:sample?.reason,receivedAnchor:receipt,receivedProfile:e.partProfile}:{}),
      ...(dragIssues.length?{dragIssues,next:'调整视角，从可见外缘重新起手，沿轴心外侧连续拖动。'}:{}),
      foreground:ray[0]??null,center:role?surface?.center:target?draw?.screen?.[target]:undefined,
      centerVisible:role?surface?.visible:target?draw?.visible?.[target]:undefined,
      ...(role?{touch44:surface?.touch44,perimeter:surface?.perimeter,axisDegraded:surface?.axisDegraded}:{} )}
    const fail=(reason:string)=>issues.push({...at,reason,detail})
    const risk=(reason:string)=>risks.push({...at,reason,detail})
    // A truncated gesture cannot establish a negative fact. Keep direct
    // hit observations but defer an absent response until its deadline.
    const absent=(reason:string)=>complete?fail(reason):pending.push({...at,reason,detail})
    const blocked=intend?.result==='blocked'
    const tolerance=intend?.tolerance??.0001
    if(blocked){
      const distance=ray.find(h=>h.id===target)?.distance
      if(!behind||ray[0].id!==e.hitId||!finite(ray[0].distance)||!finite(distance)||ray[0].distance>=distance)
        fail('occlusion-unproven')
      if(actions.some(a=>a.id===target))fail('blocked-target-acted')
    }else if(target&&target!==e.hitId){
      fail(behind?'occluded':e.hitId?'wrong-object':e.gesture==='camera'?'camera-owned':'no-hit')
    }
    if(!blocked&&role&&target===e.hitId){
      if(role!==e.hitPart||surface&&surface.partId!==e.hitPartId)fail('wrong-part')
      else if(e.termination==='degraded')fail('part-gesture-degraded')
      else if(e.gesture!=='part')fail('part-locked')
      else if(group.some(g=>g.capturedId!==target||g.capturedPart!==role||g.capturedPartId!==e.hitPartId||
        g.pointerId!==e.pointerId||g.gestureId!==e.gestureId||g.termination&&g.termination!=='pointerup'))fail('part-capture-lost')
      else if(named?(!selectedPoint||!receipt||e.partProfile!==surface?.partProfile||
        receipt.some((v,i)=>v!==selectedPoint[i])):!surface?.visible)absent('part-surface-unproven')
      else if(!named&&surface.touch44===false)risk('part-small')
      if(e.gesture==='part'&&dragIssues.length)risk('part-gesture-degraded')
    }
    if(view!==undefined||e.view!==undefined){
      if(!view||view!==e.view||e.gesture!=='view'||e.hitId!==null)fail('wrong-view')
      else if(!up?.viewAccepted||up.view!==view)absent('view-not-confirmed')
    }else if(!target&&e.gesture==='camera'&&e.orbit?.panMode){
      if(e.hitId!==null)fail('camera-obstructed')
      else if(group.some(g=>g.type==='pointermove')&&!changed)absent('camera-unchanged')
    }else if(!target){
      if(e.hitId)risk('object-unspecified')
      if(!e.hitId)risk('no-hit')
      if(ray.length>1)risk('multiple-surfaces')
      if(e.gesture==='camera')risk('camera-owned')
    }
    if(intend?.gesture){
      if(gesture!==intend.gesture&&!(gesture==='view'&&intend.gesture==='camera')){
        if(e.gesture==='camera')fail('camera-owned')
        else absent('gesture-mismatch')
      }
      else if(['drag','push','carry','click'].includes(gesture)&&
        (gesture!=='click'||group.at(-1).type==='pointerup')){
        const types=gesture==='push'?['push']:gesture==='click'?['toggle','eliminate']:['grab']
        if(!actions.some(a=>a.id===e.hitId&&types.includes(a.type)))absent('no-action')
      }
    }
    if(intend?.result==='cameraChanged'&&(!['camera','view'].includes(gesture??'')||!changed))absent('camera-unchanged')
    if(intend?.result==='unsettled'&&settlements!==0)fail('settlement')
    if(blocked||intend?.result==='stationary'||intend?.result==='moved'){
      if(displacement===null)absent('motion-unobserved')
      else if(intend?.result==='moved'){
        if(!actions.some(a=>a.id===selected&&['grab','push'].includes(a.type)))absent('no-action')
        if(displacement<=tolerance)absent('no-movement')
      }else if(displacement>tolerance)fail('unexpected-movement')
    }else if(complete&&group.some(g=>g.type==='pointermove')&&gesture!=='camera'&&gesture!=='part'&&displacement!==null&&displacement<=tolerance)
      risk('no-movement')
    if(e.gesture==='click'&&group.at(-1).type==='pointerup'&&group.at(-1).hitId!==e.hitId)risk('release-missed')
    return {...at,...detail,intent:intend??null,until,actions,changed,complete,
      ...(e.gesture==='part'?{partInputs:frames.slice(e.tick+1,until+2).flatMap(f=>
        (f.partInputs??[]).filter((a:any)=>a.gestureId===e.gestureId&&a.pointerId===e.pointerId)
          .map((a:any)=>({tick:f.tick,...a})))}:{})}
  })
  for(const step of expected.keys())if(!failure&&!gestures.some(g=>g.step===step))
    issues.push({step,reason:'receipt-missing'})

  if(failure){
    const step=failureStep?Number(failureStep[1]):/\/world|viewport/.test(failure)?timeline.length-1:null
    const span=step===null?undefined:timeline[step]
    const draw=draws[span?.draw-1]
    const world=step===null?undefined:test.steps[step]?.world
    const attempted=world&&draw?attemptedPoint(world,draw.projection):undefined
    const reason=attempted?.depth!==undefined?'projection-depth':failureReason(failure)
    const part=trace?.timing?.find((row:any)=>row.step===step&&namedAnchor(row.anchor))
    issues.push({step,reason,tick:draw?.tick??part?.sample?.tick??endTick,detail:{failure,world,attempted,rejected:span?.rejected,
      ...(part?{target:part.target,part:part.part,anchor:part.anchor,sample:part.sample,
        next:'核对该部件的档案和取点。调整视角后等待重新绘制，再从可见表面起手。'}:{})}})
  }
  if(test.kind==='author'&&!window.complete)issues.push({step:null,reason:'incomplete-window',tick:endTick,detail:window})
  // Stable order retains a concrete event diagnosis ahead of its generic
  // assertion/timeout, but never uses a later action as the cause of an earlier error.
  issues.sort((a,b)=>(a.step??Infinity)-(b.step??Infinity)||Number(b.reason==='cancelled')-Number(a.reason==='cancelled'))
  const first=issues[0]
  const tick=first?.tick??endTick
  const context=tick==null?null:{
    frames:frames.slice(Math.max(0,tick-1),tick+2).map(f=>({tick:f.tick,events:f.events,inputs:f.inputs,time:f.time})),
    draws:draws.filter(d=>Math.abs(d.tick-tick)<=1).map(d=>({seq:d.seq,tick:d.tick,received:d.received,time:d.time}))}
  const end=frames.at(-1)
  const blocked=end?.signals&&frames.find(f=>f.writes?.some((w:any)=>!w.accepted))
  const rejected=blocked?.writes?.find((w:any)=>!w.accepted)
  const signalReview=end?.signals?{signalReview:{
    tick:end.tick,signals:end.signals,windows:end.windows,
    firstRejected:rejected?{...rejected,tick:blocked.tick,path:'/links/'+rejected.index,
      next:rejected.reason==='early'?'按下时尚未满足 when。查看稳定窗口并在就绪后重新按下。':
        '按下到释放之间资格中断。检查窗口 epoch、条件和 released 释放列表。'}:null
  }}:{}
  return {schemaVersion:1,viewport,firstError:first?{...first,context}:null,events,gestures,issues,risks,pending,window,...signalReview}
}
