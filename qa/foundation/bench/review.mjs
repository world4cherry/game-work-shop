// Recompute from raw observations. Playwright "response" includes blob URLs.
// Use Resource Timing and confirm each HTTP path against the request log.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'

assert.equal(process.argv.length,3,'node qa/foundation/bench/review.mjs <completed-run>')
const read=name=>JSON.parse(fs.readFileSync(join(process.argv[2],name+'.json'),'utf8'))
const plan=read('plan'),summary=read('summary')
assert(summary.ok&&!summary.smoke&&[1,3].includes(plan.repeat))
assert.equal(summary.trials.length,3*plan.repeat)
const dial=plan.group==='dial'
const p95=values=>values.toSorted((a,b)=>a-b)[Math.ceil(.95*values.length)-1]
const close=(a,b)=>assert(Math.abs(a-b)<1e-6,a+' != '+b)
const result=[]
for(let i=1;i<=plan.repeat;i++)for(const condition of ['idle','drag','restart']){
  const name=condition+'-'+i
  const {raw,requests,report,start,end,resets}=read(name)
  assert.deepEqual(report,summary.trials.find(t=>t.name===name))
  assert.deepEqual(report.initial.projection,summary.trials[0].initial.projection)
  assert.deepEqual(report.initial.screen,summary.trials[0].initial.screen)
  assert.deepEqual(report.initial.startPoint,summary.trials[0].initial.startPoint)
  assert.deepEqual(report.environment,summary.trials[0].environment)
  assert.equal(report.errors.length,0)
  assert(end-start.time>=59999&&raw.frames.at(-1)-raw.frames[0]>=59000)
  const intervals=raw.frames.slice(1).map((t,i)=>t-raw.frames[i])
  assert(intervals.every(v=>v>0))
  close(p95(intervals),report.frameMs.p95)
  const initial=raw.resources.filter(r=>r.start<start.time)
  const current=raw.resources.filter(r=>r.start>=start.time&&r.start<=end)
  const http=requests.filter(r=>r.path.startsWith('/'))
  const blobs=requests.filter(r=>/^http:\/\/127\.0\.0\.1:\d+\/[0-9a-f-]{36}$/.test(r.path))
  assert.equal(http.length+blobs.length,requests.length)
  assert(requests.every(r=>r.status===200))
  assert.deepEqual(http.map(r=>r.path).sort(),raw.resources.map(r=>r.path).sort())
  assert.equal(resets.length,condition==='restart'?20:0)
  assert.equal(current.filter(r=>r.path==='/models/'+plan.model.sha256+'.glb').length,resets.length)
  const latency=[]
  let degrees
  if(dial){
    // This fixture has a +Z pivot and no body rotation. Check the angle
    // independently from the actual GLB mesh basis and visible off-axis anchor.
    const {matrix:p,width,height,left,top}=report.initial.projection
    for(const d of raw.draws){
      assert.deepEqual(d.body,report.initial.screen)
      const m=d.matrix
      close(Math.atan2(m[1],m[0])*180/Math.PI,d.q)
      close(d.visualQ,d.q)
      close(d.heat,(d.q+90)/180)
      close(d.progress,d.heat)
      close(d.light,d.heat)
      const [x,y,z]=[0,1,2].map(i=>m[i]*.037+m[8+i]*.025608695+m[12+i])
      const clip=i=>p[i]*x+p[4+i]*y+p[8+i]*z+p[12+i]
      close(d.x,left+(1+clip(0)/clip(3))*width/2)
      close(d.y,top+(1-clip(1)/clip(3))*height/2)
    }
    const qs=raw.draws.map(d=>d.q)
    degrees=[Math.min(...qs),Math.max(...qs)]
    if(condition==='drag')assert(degrees[0]<-50&&degrees[1]>50,'dial did not cross both sides')
    else assert.deepEqual(degrees,[0,0])
  }
  if(condition!=='restart'){
    assert.equal(raw.draws[0].seq,start.rendered+1,'truncated draw history')
    assert(raw.draws.every((d,i)=>d.seq===raw.draws[0].seq+i&&d.visible))
    if(condition==='drag'){
      const moves=raw.inputs.filter(e=>e.type==='pointermove'&&e.gesture===(dial?'part':'drag')&&e.capturedId==='target')
      assert.equal(moves.length,raw.inputs.length)
      if(dial)assert(moves.every(e=>e.controlId==='knob'&&e.partGesture==='horizontalDrag'&&
        e.capturedPart==='actuator'&&e.capturedPartId==='dial'))
      assert.equal(moves[0].seq,start.received+1,'truncated input history')
      const changed=raw.draws.filter((d,j)=>j>0&&Math.hypot(d.x-raw.draws[j-1].x,d.y-raw.draws[j-1].y)>=.001&&
        (!dial||d.q!==raw.draws[j-1].q))
      const lastInput=new Map()
      for(const e of moves){
        const d=changed.find(d=>d.received>=e.seq&&d.tick>e.tick)
        if(d)lastInput.set(d,d.time-e.time)
      }
      latency.push(...lastInput.values())
      assert(latency.length>60&&latency.every(t=>t>=0))
      assert.equal(latency.length,report.latency.latencyMs.count)
      close(p95(latency),report.latency.latencyMs.p95)
    }
  }
  const pair=f=>[f(report.before),f(report.after)]
  result.push({name,hostLoad:report.hostLoad,windowMs:end-start.time,degrees,
    initialNavigationMs:report.initial.readyAt,initialPlayerMs:report.initial.playerMs,
    frameP95Ms:p95(intervals),frameMaxMs:Math.max(...intervals),framesOver33ms:intervals.filter(v=>v>33.3).length,
    latencyP95Ms:p95(latency),latencyCount:latency.length,restartP95Ms:p95(resets.map(r=>r.playerMs)),
    moves:report.latency.events,coalesced:report.latency.coalesced,unobserved:report.latency.unobserved,
    stepsPerDrawP95:report.stepsPerDraw.p95,drawIntervalP95Ms:report.drawIntervalMs.p95,
    httpStartup:initial.length,httpWindow:current.length,httpBytes:raw.resources.reduce((sum,r)=>sum+r.bytes,0),
    blobResponses:blobs.length,heapMiB:pair(s=>s.heap.usedSize/1048576),listeners:pair(s=>s.dom.jsEventListeners),
    sources:pair(s=>s.audioSources),nodes:pair(s=>s.dom.nodes),resources:pair(s=>s.resources)})
}
console.log(JSON.stringify(result,null,2))
