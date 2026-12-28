// Extra diagnostics do not add rows to the scored CT matrix. Verify both
// the controller transcript and original observations, never just PASS text.
import assert from 'node:assert/strict'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {fixture,navigation} from './ct-probes.mjs'
import {sha,hash} from './ct-expect.mjs'
import {regular,requireProduction} from '../../scripts/paths.mjs'

const eq=assert.deepStrictEqual
const read=p=>JSON.parse(regular(p))
const fileHash=p=>sha(regular(p))
const turns=[[331,28],[626,33],[918,38]]
const point=(row,id)=>row.objects.find(o=>o.id===id).position
const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]))

export function extraPlan(){
  const jobs=[]
  for(const mode of ['mouse','touch']){
    const add=(id,level='motion',seed=42)=>jobs.push({mode,id,level,seed})
    add('clock')
    for(const name of ['hold-499','hold-500','hold-501','jitter','resize','orbit','cancel'])add(name,'single-anchor')
    add('guide','guides')
    add('blank-repeat')
    for(const [seed] of turns)for(const op of ['straight','before-turn','after-turn'])add(seed+'-'+op,'motion',seed)
    add('occlusion')
  }
  return jobs
}

function observation(r,job){
  eq([r.raw.id,r.raw.revision,r.seed,r.dt,r.frames.length,r.input.length,r.draws.length],
    [job.level,1,job.seed,1/60,r.tick+1,r.raw.received,r.rendered],'EXTRA_RAW')
  for(const [i,f] of r.frames.entries()){
    eq([f.tick,f.units],[i,i*50],'EXTRA_FRAME')
    assert(Number.isFinite(f.time)&&(!i||r.frames[i-1].time<=f.time),'EXTRA_TIME')
  }
  for(const [i,d] of r.draws.entries()){
    eq(d.seq,i+1,'EXTRA_DRAW')
    assert(d.units>=d.tick*50&&d.tick<=r.tick&&d.received<=r.input.length&&d.startedAt<=d.time,'EXTRA_DRAW')
    if(i){
      const p=r.draws[i-1]
      assert(p.tick<=d.tick&&p.time<=d.time&&p.received<=d.received&&p.units<=d.units,'EXTRA_DRAW_ORDER')
    }
  }
  for(const [i,e] of r.input.entries()){
    eq([e.seq,e.pointerType],[i+1,job.mode],'EXTRA_EVENT')
    assert(e.tick<=r.tick&&e.receivedAt>=e.time&&e.units>=e.tick*50,'EXTRA_EVENT')
  }
}

function transcript(t,raw,prior,epochs){
  const epoch=t.commands[0].before.epoch
  const current=t.commands.at(-1).after.epoch
  eq(epoch!==current,!!prior,'EXTRA_RESTART')
  for(const id of new Set([epoch,current])){
    assert.match(id,/^[a-f0-9-]{36}$/)
    assert(!epochs.has(id),'EXTRA_EPOCH')
    epochs.add(id)
  }
  const record=id=>{
    assert(id===epoch||id===current,'EXTRA_EPOCH')
    return prior&&id===epoch?prior:raw
  }
  let prev
  for(const {command:c,before:b,after:a,error,removed} of t.commands){
    const r=record(a.epoch)
    if(c.op==='dispose'){
      assert(prev&&removed&&error==='CT_CLOSED','EXTRA_DISPOSE')
      eq(a,{...prev,seq:prev.seq+1},'EXTRA_DISPOSE')
      continue
    }
    if(!prev||b.epoch!==prev.epoch){
      if(prev)eq([prev.epoch,b.epoch],[epoch,current],'EXTRA_RESTART')
      eq([b.seq,b.tick,b.units,b.draw,b.finished],[0,0,0,3,false],'EXTRA_START')
    }else{
      assert(b.received>=prev.received&&b.received<=r.input.length,'EXTRA_RECEIVED')
      eq({...b,received:prev.received},prev,'EXTRA_SEQUENCE')
    }
    if(error)eq(a,b,'EXTRA_REJECTION')
    else{
      assert(c.op==='advance'||c.op==='barrier','EXTRA_OP')
      eq(c,{op:c.op,epoch:b.epoch,seq:b.seq+1,tick:b.tick,units:a.units,received:b.received},'EXTRA_COMMAND')
      eq([a.seq,a.epoch,a.received],[c.seq,b.epoch,b.received],'EXTRA_COMMAND')
      assert(a.draw>b.draw&&(c.op==='barrier'?a.units===b.units:a.units>b.units),'EXTRA_PROGRESS')
      const d=r.draws[a.draw-1]
      eq([d.units,d.tick,d.received],[a.units,a.tick,a.received],'EXTRA_ACK')
    }
    prev=a
  }
  eq([prev.tick,prev.draw,prev.received],[raw.tick,raw.rendered,raw.input.length],'EXTRA_END')
  for(const s of t.samples){
    const r=record(s.state.epoch)
    eq(s.frame,r.frames[s.state.tick],'EXTRA_SAMPLE')
    eq(s.draw,r.draws[s.state.draw-1],'EXTRA_SAMPLE')
    eq([s.draw.units,s.draw.seq,s.draw.tick],[s.state.units,s.state.draw,s.state.tick],'EXTRA_SAMPLE')
  }
  for(const [i,e] of t.events.entries()){
    assert(!i||t.events[i-1].time<=e.time,'EXTRA_EVENT_ORDER')
    eq([e.pre.epoch,e.pre.received+1,e.pre.tick,e.pre.units],[current,e.event.seq,e.event.tick,e.event.units],'EXTRA_DISPATCH')
    eq(e.event,raw.input[e.event.seq-1],'EXTRA_RECEIPT')
  }
}

function outcome(t,r,prior){
  const {id,seed,mode,samples,commands}=t
  const touch=mode==='touch',inputs=r.input,last=samples.at(-1),errors=commands.filter(c=>c.error).map(c=>c.error)
  const stepped=turns.find(([s])=>seed===s)
  const winners=r.frames.filter(f=>f.events!==0)
  const shown=r.presentation.history.filter(h=>h.pageShown)
  eq([winners.length,shown.length],[Number(!!stepped),Number(!!stepped)],'EXTRA_SETTLEMENT')
  if(id==='clock'){
    eq(errors,[...Array(3).fill('CT_TIME'),...Array(10).fill('CT_COMMAND'),'CT_TIME','CT_CLOSED'],'EXTRA_FAULTS')
    eq([prior.tick,prior.raw.received,r.tick,r.raw.received],[3600,0,2,0],'EXTRA_CLOCK')
    assert(prior.frames.every(f=>f.events===0)&&!prior.presentation.history.length,'EXTRA_PREMATURE')
    eq(prior.frames[0].objects,r.frames[0].objects,'EXTRA_RESET')
    eq(prior.frames[0].randomState,r.frames[0].randomState,'EXTRA_SEED')
    eq(samples.slice(0,5).map(s=>s.state.units),[0,0,3000,30000,180000],'EXTRA_CLOCK')
    const pause=samples.filter(s=>s.paused)
    assert(pause.length===2&&pause[1].time-pause[0].time>=2000,'EXTRA_PAUSE')
    eq(pause[0].state,pause[1].state,'EXTRA_PAUSE')
    return
  }
  eq(errors,id.startsWith('hold-')?['CT_UNCONFIRMED']:[],'EXTRA_FAULTS')
  if(stepped){
    const turn=stepped[1],straight=id.endsWith('straight'),before=id.endsWith('before-turn')
    const tick=straight?6:turn+(before?-1:1)
    const targets=straight?['target-2','target-1']:['target-1','target-2']
    eq(inputs.map(e=>e.tick),[tick,tick,tick+10,tick+10],'EXTRA_TICKS')
    for(const [i,target] of targets.entries()){
      const down=inputs[2*i],up=inputs[2*i+1]
      eq([down.hitId,down.visible,up.capturedId,up.pointerId],[target,true,target,down.pointerId],'EXTRA_HIT')
      eq([down.x,down.y],[Math.fround(down.center[0]+(touch?4:0)),Math.fround(down.center[1])],'EXTRA_OFFSET')
    }
    if(!straight){
      const xs=r.frames.slice(tick-2,tick+1).map(f=>point(f,targets[0])[0])
      assert(xs[1]>xs[0]&&(before?xs[2]>xs[1]:xs[2]<xs[1]),'EXTRA_TURN')
    }
    const p=r.frames.slice(tick,tick+11).map(f=>point(f,targets[1]))
    const speed=Math.max(...p.slice(1).map((row,i)=>60*distance(row,p[i])))
    assert(Math.abs(speed-(straight?2.4:2.1))<.001,'EXTRA_SPEED')
    eq([winners[0].tick,winners[0].events,shown[0].units,shown[0].elapsed,last.dialog,last.state.finished],
      [tick+11,1,(tick+32)*50,.35,true,true],'EXTRA_WIN')
    return
  }
  if(id.startsWith('hold-')){
    const ms=Number(id.split('-')[1])
    const at=samples.find(s=>s.state.units===3*ms&&s.state.received===1)
    eq([at.gesture,at.ring,last.gesture],[ms===499?'pending':'carry',ms===499,'idle'],'EXTRA_HOLD')
    const zero=samples.filter(s=>s.state.units===0&&s.state.received===1)
    assert(zero.length>=2&&zero.at(-1).time-zero[0].time>=500&&zero.every(s=>s.gesture==='pending'&&s.ring),'EXTRA_WALL')
    if(ms>=500){
      assert(point(at.frame,'plate')[1]<.2,'EXTRA_RISE')
      eq(samples.find(s=>s.state.units===1950).carryHeight,.65,'EXTRA_HEIGHT')
      assert(Math.abs(point(r.frames[40],'plate')[1]-.65)<.001,'EXTRA_HEIGHT')
    }
  }else if(id==='jitter'){
    const limit=touch?8:4
    eq(inputs.slice(1,3).map(e=>[e.x-inputs[0].x,e.y-inputs[0].y,e.units]),[[limit,0,1497],[limit+1,0,1497]],'EXTRA_JITTER')
    eq([2,3].map(n=>samples.find(s=>s.state.received===n).gesture),['pending','push'],'EXTRA_THRESHOLD')
    assert(samples.some(s=>s.state.units===3000&&s.gesture==='push')&&last.gesture==='idle','EXTRA_PUSH')
  }else if(id==='resize'){
    const at=samples.find(s=>s.state.units===2600)
    eq([at.gesture,at.ring,at.draw.projection.width,inputs.at(-1).capturedId],
      ['idle',false,samples[0].draw.projection.width-30,'plate'],'EXTRA_RESIZE')
  }else if(id==='orbit'){
    const a=samples[0].orbit,b=last.orbit
    assert(Math.abs(b.yaw-a.yaw)>10&&b.zoom>a.zoom,'EXTRA_ORBIT')
    eq(inputs.at(-2).hitId,'plate','EXTRA_REACQUIRE')
    eq(inputs.at(-2).ray.projection,last.draw.projection,'EXTRA_REACQUIRE')
  }else if(id==='cancel'){
    eq([last.gesture,last.ring,last.captured],['idle',false,false],'EXTRA_CANCEL')
    eq(inputs.at(-1).type,touch?'pointercancel':'pointerup','EXTRA_CANCEL')
  }else if(id==='guide'){
    eq([inputs[0].hitId,inputs[1].capturedId],['probe-x','probe-x'],'EXTRA_GUIDE')
    if(touch){
      eq([inputs.length,r.tick,last.gesture],[4,3,'idle'],'EXTRA_GUIDE')
      assert(distance(point(r.frames[0],'probe-x'),point(r.frames[3],'probe-x'))<.001,'EXTRA_GUIDE')
    }
  }else if(id==='blank-repeat'){
    eq([inputs[0].hitId,inputs[2].hitId,inputs[4].hitId,last.draw.eliminated],[null,'target-1','$base',0],'EXTRA_REPEAT')
    eq([inputs[4].x,inputs[4].y],[inputs[2].x,inputs[2].y],'EXTRA_POINT')
    assert(!inputs[4].gesture,'EXTRA_REPEAT')
  }else{
    eq(id,'occlusion','EXTRA_JOB')
    eq([inputs[0].tick,inputs[0].hitId,last.draw.eliminated],[216,'target-2',1],'EXTRA_DEPTH')
    eq(inputs[0].ray.hits.slice(0,2).map(h=>h.id),['target-2','target-1'],'EXTRA_DEPTH')
    eq(['target-1','target-2'].map(id=>r.frames.at(-1).objects.find(o=>o.id===id).alive),[true,false],'EXTRA_DEPTH')
  }
}

export function auditExtras(dir,expected,lines){
  const source=join(dir,'plan.json'),summary=join(dir,'summary.json')
  const batch=read(source),result=read(summary),jobs=extraPlan()
  eq(batch,{build:expected.build,browser:expected.browser,nav:navigation,plan:jobs},'EXTRA_PLAN')
  const names=jobs.map(r=>r.mode+'-'+r.id)
  eq(lines,names.map(n=>n+' PASS'),'EXTRA_ORDER')
  const n=jobs.length
  eq([result.build,result.expected,result.passed,result.results.length],[expected.build,n,n,n],'EXTRA_COUNT')
  const epochs=new Set(),recordings=new Set(),artifacts=[]
  const traces=jobs.map((job,i)=>{
    const name=names[i],base=join(dir,name)
    const {result:verdict,...t}=read(base+'.json')
    const {mode,level,id,seed}=t
    eq({mode,level,id,seed},job,'EXTRA_JOB')
    eq(t.viewport,mode==='mouse'?{width:1280,height:720}:{width:390,height:844},'EXTRA_VIEWPORT')
    eq([t.browser,t.build,t.errors,t.fixture],[batch.browser,batch.build,[],fixture(job)],'EXTRA_INPUT')
    const prior=id==='clock'?read(base+'-clock.json'):null,raw=read(base+'-raw.json')
    const archives={raw:fileHash(base+'-raw.json')}
    if(prior)archives.clock=fileHash(base+'-clock.json')
    for(const check of [prior,raw].filter(Boolean)){
      observation(check,job)
      const key=hash([check.frames.map(f=>f.time),check.draws.map(d=>d.startedAt),check.input.map(e=>e.receivedAt)])
      assert(!recordings.has(key),'EXTRA_REUSE')
      recordings.add(key)
    }
    transcript(t,raw,prior,epochs)
    outcome(t,raw,prior)
    eq(t.archives,archives,'EXTRA_ARCHIVE')
    eq(verdict,{name,pass:true,proof:hash(t)},'EXTRA_PROOF')
    eq(result.results[i],verdict,'EXTRA_RESULT')
    artifacts.push(archives)
    return fileHash(base+'.json')
  })
  eq(new Set(traces).size,n,'EXTRA_DUPLICATE')
  eq(recordings.size,epochs.size,'EXTRA_COVERAGE')
  return {source:fileHash(source),summary:fileHash(summary),traces,artifacts,recordings:recordings.size}
}

export function checkExtra(work,log,plan){
  const [relative,...lines]=regular(join(log,'extra.log')).toString().trim().split(/\r?\n/)
  assert.match(relative,/^evidence\/ct-extra-[\w-]+$/)
  return auditExtras(join(work,relative),{browser:plan.browser,build:plan.source.build},lines)
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  requireProduction()
  const {registration,checkCT}=await import('./rt-registration.mjs')
  const [work,log,path,pin,...extra]=process.argv.slice(2)
  assert(!extra.length&&/^evidence\/ct-[\w-]+$/.test(path),'E_CT_DIR')
  const file=join(work,path,'plan.json')
  eq(fileHash(file),pin,'E_CT_PIN')
  const p=read(file)
  checkCT(registration(),p)
  console.log(JSON.stringify(checkExtra(work,log,p)))
}
