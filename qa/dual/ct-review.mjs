// Independent QA for AT01, AT07, AT08 and AT16. Input is an already sealed
// engineering candidate. Do not import implementation validators or drivers.
// node ct-review.mjs [--registration DIR] WORKSHOP evidence/ct-ID PLAN_SHA256 [REALTIME_TRACE.json[.gz]]
// No last argument = preflight only. JSON to stdout. Never edits evidence.
import {readFileSync,readdirSync,lstatSync,realpathSync,existsSync} from 'node:fs'
import {gunzipSync,inflateSync,crc32} from 'node:zlib'
import {createHash} from 'node:crypto'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {oracle} from './rt-oracle.mjs'
import {registration,bindCandidate,checkCT} from './rt-registration.mjs'
import {checkJobs,hash,sha} from './ct-expect.mjs'
import {partHit,viewClick} from './ct-input.mjs'
import {anchorPoint,panGesture,project} from './input-geometry.mjs'
import {inputPlan,receiptPoint} from './input-contract.mjs'
import {regular} from '../../scripts/paths.mjs'
const eq=assert.deepEqual
const read=name=>JSON.parse(regular(name))
function tree(root){
  eq(realpathSync.native(root),resolve(root),'E_CT_ROOT')
  return readdirSync(root,{recursive:true}).filter(n=>{
    const stat=lstatSync(join(root,n))
    assert(stat.isDirectory()||stat.isFile(),'E_CT_PATH')
    return stat.isFile()
  }).map(n=>n.replaceAll('\\','/'))
}
function manifest(root,names=tree(root)){
  const digest=createHash('sha256')
  for(const name of [...new Set(names)].sort((a,b)=>Buffer.compare(Buffer.from(a),Buffer.from(b)))){
    const buf=regular(join(root,name))
    digest.update(sha(buf)+'\t'+buf.length+'\t'+name+'\n')
  }
  return digest.digest('hex')
}
export function publicDigest(prod,level){
  const path='levels/'+level.id+'/'+level.revision+'/'
  const files=[path+'level.json']
  eq(read(join(prod,files[0])),level,'E_CT_LEVEL')
  if(level.scene.art){
    files.push(path+'art.json')
    for(const {sha256,bytes} of read(join(prod,path+'art.json')).assets){
      assert.match(sha256,/^[a-f0-9]{64}$/)
      const model='models/'+sha256+'.glb',raw=regular(join(prod,model))
      eq([sha(raw),raw.length],[sha256,bytes],'E_CT_MODEL')
      files.push(model)
    }
  }else{
    for(const name of ['art.json','layout.json'])assert(!existsSync(join(prod,path+name)),'E_CT_UNDECLARED_ART')
  }
  return manifest(prod,files)
}
export function preflight(w,d,pin,reg){
  eq(sha(readFileSync(join(d,'plan.json'))),pin,'wrong sealed CT plan')
  const p=read(join(d,'plan.json'))
  checkCT(reg,p)
  const s=p.source
  eq([s.schema,s.commit,s.dirty,s.platform,s.arch,s.node,p.browser,p.scope],
    ['ct-browser/1',reg.commit,reg.dirty,'win32','x64',reg.node,reg.protocol.environment.version,'current'])
  assert.match(s.build,/^evidence\/controlled-[\w-]+$/)
  eq(sha(readFileSync(join(w,'package-lock.json'))),s.lock)
  const tools=['contracts','capabilities','engine','player','tools','workbench'].flatMap(
    part=>tree(join(w,part)).map(f=>part+'/'+f)
  ).filter(f=>!f.includes('node_modules/')&&!/\.(md|test\.[cm]?[jt]sx?)$/i.test(f))
  eq(manifest(w,[...tools,'index.html','package.json','tsconfig.json']),s.tools,'source identity')
  eq(manifest(join(w,'qa')),s.qa,'QA tools')
  eq(manifest(join(w,s.build)),s.controlled,'controlled build')
  eq(manifest(join(w,'dist-test')),s.observe,'observed build')
  const dist=join(w,'dist')
  eq(manifest(dist),s.player,'release build')
  const prod=join(w,'..','production')
  const identities={},contents={},inputs={}
  const keys=[...new Set(reg.expected.filter(r=>r.scope==='current').map(r=>r.key))]
  for(const key of keys){
    assert.match(key,/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}@[1-9]\d*$/,'E_CT_KEY')
    const path='levels/'+key.replace('@','/')+'/'
    inputs[key]={}
    for(const name of ['level','acceptance','solution']){
      const file=path+name+'.json',b=regular(join(prod,file))
      identities['production/'+file]=sha(b)
      inputs[key][name]=JSON.parse(b)
    }
    const {level}=inputs[key]
    eq(level.id+'@'+level.revision,key,'E_CT_REVISION')
    contents[key]=publicDigest(prod,level)
  }
  eq(identities,reg.protocol.inputs,'E_CT_INPUT_HASH')
  eq(p.contents,contents,'E_CT_CONTENT')
  checkJobs(reg,p,inputs)
  return {p,inputs}
}
function image(png,viewport){
  eq(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
  const w=png.readUInt32BE(16),h=png.readUInt32BE(20)
  eq(w+'x'+h,viewport)
  eq(png[24],8)
  assert([2,6].includes(png[25]))
  const data=[]
  let type
  for(let i=8;i<png.length;){
    const end=i+8+png.readUInt32BE(i)
    type=png.toString('ascii',i+4,i+8)
    eq(crc32(png.subarray(i+4,end)),png.readUInt32BE(end))
    if(type==='IDAT')data.push(png.subarray(i+8,end))
    i=end+4
  }
  eq(type,'IEND')
  const size=h*(1+w*(png[25]===2?3:4))
  const raster=inflateSync(Buffer.concat(data),{maxOutputLength:size})
  eq(raster.length,size)
}

function route(t,mode){
  const ct=t.commands?.length>0&&t.frames.every(f=>Number.isInteger(f.units))&&t.initial?.epoch
  const rt=t.dispatchClock&&t.timing&&t.dispatch?.length&&t.dispatch.every(s=>Number.isFinite(s.ms)&&s.ackMs>=s.ms)
  if(mode==='ct')assert(t.schema==='ct-browser/1'&&ct&&!rt&&!t.dispatchClock&&!t.timing,'MODE_CT')
  else assert(!t.schema&&!ct&&rt&&!t.commands&&t.input.every(e=>e.units===undefined),'MODE_RT')
}
function timeline(t){
  const order=(a,k)=>assert(a.every((e,i)=>Number.isFinite(e[k])&&e[k]>=0&&(!i||e[k]>=a[i-1][k])),'CLOCK')
  order(t.frames,'time')
  order(t.input,'time')
  order(t.input,'receivedAt')
  order(t.dispatch,'wall')
  order(t.draws,'time')
  order(t.draws,'units')
  const {epoch}=t.initial
  assert.match(epoch,/^[0-9a-f-]{36}$/)
  eq(t.initial,{epoch,seq:0,tick:0,units:0,received:0,draw:3,finished:false})
  assert(t.input.length===t.dispatch.length&&t.input.length===t.raw.received,'RECEIPT')
  eq([t.rendered,t.tick+1],[t.draws.length,t.frames.length])
  assert(Number.isSafeInteger(t.observeAt.seq)&&t.observeAt.seq>=0&&t.observeAt.seq<=t.commands.length,'OBSERVED')
  if(t.observeAt.seq===0){
    eq(t.observeAt,t.initial,'OBSERVED')
    eq([t.scheduledEnd,t.input.length],[0,0],'OBSERVED')
  }
  for(const [i,f] of t.frames.entries()){
    eq([f.tick,f.units],[i,50*i],'PHYSICS')
    assert(Number.isFinite(f.randomState))
  }
  let prev=t.initial,advances=[]
  for(const [i,{op,...state}] of t.commands.entries()){
    const {seq,tick,units,received,draw}=state
    eq(state.epoch,epoch,'EPOCH')
    eq(seq,i+1,'SEQUENCE')
    assert(!prev.finished,'COMMAND_AFTER_END')
    assert(Number.isSafeInteger(units)&&draw>prev.draw&&tick>=prev.tick&&tick<=t.tick,'STATE')
    const d=t.draws[draw-1]
    eq([d.tick,d.units,d.received],[tick,units,received],'DRAW')
    if(op==='advance'){
      assert(units>prev.units&&received===prev.received&&!prev.finished,'CROSSED_INPUT')
      advances.push(units)
    }else{
      eq(op,'barrier')
      eq([units,tick,received],[prev.units,prev.tick,prev.received+1],'BARRIER')
      const s=t.dispatch[received-1],e=t.input[received-1]
      eq([s.units,s.tick,s.seq,s.draw,e.units,e.tick,e.seq],[units,tick,received,prev.draw,units,tick,received],'RECEIPT')
      assert(Number.isFinite(s.ack)&&s.wall<=s.ack&&(!prev.received||s.wall>=t.dispatch[received-2].ack)&&e.receivedAt>=e.time,'ACK')
    }
    if(seq===t.observeAt.seq)eq(state,t.observeAt,'OBSERVED')
    prev=state
  }
  eq(prev,t.last,'LAST')
  eq([prev.tick,prev.received,prev.draw],[t.tick,t.input.length,t.draws.length])
  for(const [i,d] of t.draws.entries()){
    eq(d.seq,i+1)
    assert(Number.isSafeInteger(d.units)&&Number.isFinite(d.startedAt)&&d.startedAt>=0,'DRAW_CLOCK')
    assert(d.startedAt<=d.time&&d.units>=50*d.tick&&d.tick<=t.tick)
    if(i<3)eq([d.units,d.tick,d.received],[0,0,0])
  }
  return advances
}
// Only the final wait of a solution can run past the completed presentation.
// The registered presentation is rounded to controlled units at its final paint.
function endpoint(t,j,level){
  const steps=j.test.steps
  const scheduled=steps.reduce((u,s)=>u+s.durationMs*3,0)
  eq(t.scheduledEnd,scheduled,'SCRIPT_END')
  assert(scheduled<=3*j.test.timeoutMs,'SCRIPT_BUDGET')
  if(j.test.kind!=='solution'){
    eq(t.observeAt.units,scheduled,'NEGATIVE_END')
    return scheduled
  }
  const seconds=Math.max(.35,level.onWin[0].motion?.seconds??0)
  const duration=Math.ceil(seconds*3000)
  const victory=t.tick*50,terminal=victory+duration
  const h=t.presentation.history
  eq([t.frames.find(f=>f.events===1)?.tick,h[0]?.units,h[0]?.elapsed],[t.tick,victory,0],'VICTORY_START')
  eq([t.last.units,t.last.finished,h.at(-1)?.units,h.at(-1)?.elapsed,h.at(-1)?.pageShown],
    [terminal,true,terminal,seconds,true],'VICTORY_END')
  assert(h.every((p,i)=>p.units>=victory&&p.units<=terminal&&p.elapsed===Math.min(seconds,(p.units-victory)/3000)&&
    (!i||h[i-1].units<=p.units)&&p.pageShown===(i===h.length-1)),'PRESENTATION')
  if(terminal<scheduled){
    const tail=steps.at(-1)
    assert(tail.type==='wait'&&terminal>=scheduled-tail.durationMs*3,'EARLY_END')
    eq(t.observeAt,t.last,'WAIT_END')
    return terminal
  }
  eq(t.observeAt.units,scheduled,'SOLUTION_END')
  return scheduled
}
function schedule(t,j,advances,level){
  const passive=j.test.kind==='author'&&j.test.steps.every(s=>s.type==='wait')
  eq(t.input.length===0,passive,'SCRIPT_RECEIPTS')
  const stop=endpoint(t,j,level)
  const plan=inputPlan(j.test.steps,j.mode,j.offset)
  let index=0,last,origin,push=false,now=0,down=false,held,pointer
  let panMode=false,panStart
  const expectedAdvances=[],waits=j.variant==='C'?[[0,0,600]]:[]
  const [width,height]=j.viewport.split('x').map(Number)
  function advance(goal){
    while(now<goal){
      const chunk=j.variant==='A'?1:j.variant==='B'?[1,7,13][expectedAdvances.length%3]:1000
      now=Math.min(goal,(Math.floor(now/50)+chunk)*50)
      expectedAdvances.push(now)
    }
  }
  for(const [k,step] of j.test.steps.entries()){
    const {kind,shift}=plan[k]
    const end=now+step.durationMs*3
    assert(step.durationMs<=step.timeoutMs)
    if(kind==='wait'){advance(k===j.test.steps.length-1?stop:end);continue}
    const first=t.dispatch[index]
    const isPart=kind==='part'||kind==='surface'||kind==='delta'
    const d=t.draws[(isPart?first.sampleDraw:first.draw)-1]
    let point
    if(kind==='view')point=viewClick(t,index,step.view,[width,height],level.scene.orbit)
    else if(isPart){
      assert(d,'STALE_PART')
      const item=d.parts?.[step.target]?.[step.part]
      assert(item?.partId&&item.center?.length===2&&item.center.every(Number.isFinite),'PART')
      const current=t.commands.findLast(c=>c.received===index&&c.units===now)??t.initial
      eq([d.seq,d.units,d.received],[current.draw,now,index],'STALE_PART')
      if(['move','up'].includes(step.type)){
        assert(held,'NO_CAPTURE')
        eq([step.target,step.part,item.partId,item.partProfile],[held.target,held.part,held.id,held.profile],'CAPTURE')
        eq([d.projection.width,d.projection.height],held.size,'PART_VIEW')
      }
      if(kind==='delta'){
        point=held.origin.map((x,i)=>x+step.deltaView[i]*Math.min(...held.size))
      }else{
        point=anchorPoint(level,step,item,d.projection)
      }
    }else if(kind==='target'){
      assert(d.visible[step.target])
      point=d.screen[step.target]
      const o=t.frames[d.tick].objects.find(o=>o.id===step.target)
      const xy=project(o.position,d.projection)
      assert(xy.every((a,i)=>Math.abs(a-point[i])<1e-5),'TARGET_PROJECTION')
    }else if(kind==='world')point=project(step.world,d.projection)
    else if(kind==='repeat')point=origin
    else if(kind==='screen')point=[step.x,step.y]
    else assert.fail('INPUT_SOURCE')
    function event(type,xy){
      const e=t.input[index],s=t.dispatch[index++]
      eq([s.step,s.type,s.units,e.type,e.pointerType],[k,type,now,'pointer'+type,j.mode],'SCRIPT')
      if(type==='down')eq(s.target,step.target,'TARGET')
      eq([s.x,s.y],xy,'POINT')
      eq([s.view,e.view],[step.view,step.view],'VIEW_RECEIPT')
      eq([s.part,s.anchor,s.deltaView],[step.part,step.anchor,step.deltaView],'PART_ROLE')
      if(isPart)eq([s.target,s.sampleDraw],[step.target,d.seq],'PART_DRAW')
      assert([e.x,e.y].every((n,i)=>n>=0&&n<[width,height][i]))
      const precise=xy.every((n,i)=>Math.fround(n)===[e.x,e.y][i])
      const floored=xy.every((n,i)=>Math.floor(n)===[e.x,e.y][i])
      assert(precise||j.mode==='mouse'&&floored,'DELIVERY')
      if(type==='down'){
        assert(!down)
        down=true
        pointer=e.pointerId
        if(kind!=='view')eq(e.ray?.projection,d.projection,'CAMERA')
        if(step.target)eq(receiptPoint(step,e),point,isPart?'PART_HIT':'TARGET')
        if(isPart){
          const item=d.parts[step.target][step.part]
          partHit(step,item,e,point,shift)
          held={target:step.target,part:step.part,id:item.partId,profile:item.partProfile,origin:[e.x,e.y],
            gesture:e.gestureId,size:[d.projection.width,d.projection.height]}
        }else if(panMode&&step.type==='down'&&!step.target){
          panStart={index:index-1,orbit:d.orbit}
        }
        if(shift){
          eq([e.x,e.y],[Math.fround(point[0]+shift),Math.fround(point[1])],'OFFSET')
        }
        push=e.gesture==='pending'&&step.durationMs===0
      }else{
        assert(down)
        if(type==='up')down=false
      }
      eq(e.pointerId,pointer,'POINTER')
      if(panStart){
        const paint=t.draws[s.draw]
        eq([paint?.received,paint?.orbit],[e.seq,e.orbit],'PAN')
        if(type==='up'||index===t.input.length){
          panGesture(t.input.slice(panStart.index,index),panStart.orbit,level.scene.orbit.pan.limit)
          panStart=undefined
        }
      }
      if(held){
        eq([e.gesture,e.capturedId,e.capturedPart,e.capturedPartId,e.gestureId,e.termination],
          ['part',held.target,held.part,held.id,held.gesture,type==='up'?'pointerup':null],'CAPTURE')
        if(type==='up')held=undefined
      }
      last=xy
    }
    if(kind==='view'){
      event('down',point)
      advance(end)
      event('up',point)
      panMode=t.input[index-1].orbit.panMode
      push=false
      origin=undefined
    }else if(step.type==='move'){
      const from=last,begin=now
      for(let n=1;n<=10;n++){
        advance(begin+Math.round((end-begin)*n/10))
        const f=push&&j.test.steps[k-1].type==='down'?(n/10)*(2-n/10):n/10
        event('move',n===10?point:from.map((a,i)=>a+(point[i]-a)*f))
      }
      push=false
    }else{
      if(step.type==='up'){
        if(last.some((v,i)=>point[i]!==v))event('move',point)
      }else{
        if(j.variant==='C'&&step.target)waits.push([index,now,75])
        origin=[point[0]+shift,point[1]]
        event('down',origin)
      }
      advance(end)
      if(step.type!=='down')event('up',last)
    }
  }
  const lastAction=j.test.steps.findLast(s=>s.type!=='wait'&&s.type!=='move')
  const remainsHeld=lastAction?.type==='down'
  assert(!remainsHeld||j.group==='negative','UNRELEASED')
  eq([index,now,down],[t.input.length,t.observeAt.units,remainsHeld])
  eq(t.waits.map(w=>[w.received,w.units,w.ms]),waits)
  assert(t.waits.every(w=>w.elapsed>=w.ms&&Number.isFinite(w.elapsed)))
  const budget=j.test.timeoutMs*3
  if(j.group==='negative'){
    advance(Math.max(now+j.test.observeMs*3,(t.observeAt.tick+1)*50))
    assert(now===t.last.units&&!t.last.finished&&t.tick===Math.floor(now/50)&&
      t.observeAt.tick===Math.floor(t.scheduledEnd/50)&&t.tick>t.observeAt.tick&&
      (passive||t.tick>t.input.at(-1).tick),'WINDOW')
  }else{
    assert(t.last.finished&&t.presentation.history.at(-1)?.pageShown)
    while(now<t.last.units)advance(Math.min(t.last.units,now+1500))
  }
  assert(now<=budget)
  eq(advances,expectedAdvances,'CHUNKING')
}
export function verify(t,j,level){
  route(t,'ct')
  eq([t.raw.id+'@'+t.raw.revision,level.id+'@'+level.revision],[j.key,j.key],'REVISION')
  eq([t.seed,t.dt,t.ready,t.paused,t.errors,t.pauses],[j.seed,1/60,true,false,[],[]])
  const advances=timeline(t)
  const {raw,tolerance,settlements}=j.test.expected
  eq(t.frames.reduce((n,f)=>n+f.events,0),settlements,'SETTLEMENT')
  schedule(t,j,advances,level)
  for(const [path,expected] of Object.entries(raw)){
    const parts=path.split('/')
    let actual=t.frames.at(-1)
    if(parts[0]==='objects'){
      parts.shift()
      const id=parts.shift()
      actual=actual.objects.find(o=>o.id===id)
    }
    for(const key of parts){
      assert(actual&&Object.hasOwn(actual,key),'MISSING '+path)
      actual=actual[key]
    }
    if(typeof expected==='number')assert(Number.isFinite(actual)&&Math.abs(expected-actual)<=tolerance,path)
    else eq(actual,expected,path)
  }
  return oracle({...level,seed:j.seed},t,settlements)
}

function canonical(t){
  const cmp=(a,b)=>a===b?0:a<b?-1:1
  const pair=c=>{
    const reverse=cmp(c.from,c.to)||cmp(c.fromPart,c.toPart)
    return reverse<=0?c:{...c,from:c.to,to:c.from,fromPart:c.toPart,toPart:c.fromPart,normal:c.normal.map(x=>-x||0)}
  }
  return {
    frames:t.frames.map(({time,objects,contacts,...f})=>({...f,objects:objects.slice().sort((a,b)=>cmp(a.id,b.id)),
      contacts:contacts.map(pair).sort((a,b)=>cmp(JSON.stringify(a),JSON.stringify(b)))})),
    samples:t.input.map(({time,pointerId,receivedAt,...e})=>e),
    pictures:t.draws.map(({time,startedAt,particles,...d})=>d),
    presentation:t.presentation.history.map(({time,...x})=>x),
    audio:t.audio
  }
}
function compare(a,b,field=''){
  if(a===b)return
  if(a&&b&&typeof a==='object'&&typeof b==='object'&&Array.isArray(a)===Array.isArray(b)){
    for(const key of new Set([...Object.keys(a),...Object.keys(b)])){
      compare(a[key],b[key],field+'/'+(a[key]?.id??key))
    }
    return
  }
  throw Error('DIVERGENCE '+field+' '+a+' vs '+b)
}
// A new job number/session/epoch cannot convert a recycled recording into
// another independent run. Keep wall time here, unlike canonical comparison.
const witness=t=>hash([t.frames,t.input,t.dispatch,t.draws])
function unique(t,seen){
  const digest=witness(t)
  assert(!seen.has(digest),'REUSE')
  seen.add(digest)
}
const timestamps=t=>hash([t.frames.map(f=>f.time),t.input.map(e=>e.receivedAt),t.draws.map(d=>d.startedAt)])
function freshTime(t,seen){
  const id=timestamps(t)
  assert(!seen.has(id),'REUSED_CLOCK')
  seen.add(id)
}
function challenge(t,peer,j,rt,level,negative){
  const checks=[]
  const base=canonical(t)
  const existing=new Set([witness(peer)])
  route(rt,'rt')
  verify(t,j,level)
  compare(base,canonical(peer))
  function probe(name,stage,code,clean,mutate,check){
    const original=hash(clean)
    check(clean)
    const copy=structuredClone(clean)
    mutate(copy)
    const mutated=hash(copy)
    assert.notEqual(original,mutated)
    let error
    try{check(copy)}catch(e){error=e.message.split('\n')[0]}
    assert(error?.startsWith(code),'undetected or unrelated failure '+name+' '+error)
    eq(hash(clean),original)
    check(clean)
    checks.push({id:'CT'+String(checks.length+1).padStart(2,'0'),name,stage,code,error,original,mutated,restored:true})
  }
  probe('CT as RT','mode','MODE_RT',rt,x=>Object.assign(x,t,{schema:undefined}),x=>route(x,'rt'))
  probe('RT as CT','mode','MODE_CT',t,x=>{
    for(const k in x)delete x[k]
    Object.assign(x,rt,{schema:t.schema})
  },x=>route(x,'ct'))
  probe('stale epoch','command','EPOCH',t,x=>x.commands[0].epoch=peer.initial.epoch,timeline)
  probe('order inversion','command','SEQUENCE',t,x=>[x.commands[0],x.commands[1]]=[x.commands[1],x.commands[0]],timeline)
  probe('advance through input','command','CROSSED_INPUT',t,x=>x.commands.find(c=>c.op==='barrier').op='advance',timeline)
  probe('changed tick','frame','PHYSICS',t,x=>x.frames[1].tick++,timeline)
  probe('missing receipt','input','RECEIPT',t,x=>x.input.pop(),timeline)
  probe('projection swap','screen','CAMERA',t,x=>x.input[0].ray.projection.matrix[12]+=.25,x=>verify(x,j,level))
  probe('backwards time','clock','CLOCK',t,x=>x.draws[2].time=x.draws[1].time-1,timeline)
  probe('state field mutation','canonical','DIVERGENCE /frames/1/objects/',t,
    x=>x.frames[1].objects[0].position[0]+=.01,x=>compare(base,canonical(x)))
  probe('rename recycled artifact','identity','REUSE',t,x=>{
    const {session,job}=x
    Object.assign(x,peer,{session,job})
  },x=>unique(x,new Set(existing)))
  probe('short negative window','duration','WINDOW',negative.trace,x=>x.last.units-=50,
    x=>schedule(x,negative.job,x.commands.filter(c=>c.op==='advance').map(c=>c.units),negative.level))
  probe('wrong revision','identity','REVISION',t,x=>x.raw.revision++,x=>verify(x,j,level))
  probe('wrong target','input','TARGET',t,x=>x.dispatch[0].target='!wrong',x=>verify(x,j,level))
  probe('wrong settlement','frame','SETTLEMENT',t,x=>x.frames.at(-1).events++,x=>verify(x,j,level))
  probe('recycled timeline','identity','REUSED_CLOCK',t,x=>{
    for(const [name,field] of [['frames','time'],['input','receivedAt'],['draws','startedAt']])
      x[name].forEach((entry,i)=>entry[field]=peer[name][i][field])
  },x=>freshTime(x,new Set([timestamps(peer)])))
  return checks
}

export function review(dir,p,pin,realtime,inputs){
  assert(p.jobs.length&&p.jobs[0].group==='negative','E_CT_NEGATIVE_REQUIRED')
  const expectedFiles=['started.json','index.json','summary.json','plan.json']
  for(let i=1;i<=p.jobs.length;i++){
    const stem=String(i).padStart(3,'0')
    expectedFiles.push(stem+'.json.gz',stem+'.png')
  }
  eq(readdirSync(dir).sort(),expectedFiles.sort(),'E_CT_FILES')
  eq(sha(regular(join(dir,'plan.json'))),pin,'E_CT_PLAN')
  const started=read(join(dir,'started.json')),index=read(join(dir,'index.json'))
  eq([started.pin,index.pin,index.results.length],[pin,pin,p.jobs.length])
  const rows=[],seen=new Set(),epochs=new Set(),files=new Set()
  let reference,first,renderer,checks,negative,previousEnd=Date.parse(started.start)
  const times=new Set()
  for(const [i,j] of p.jobs.entries()){
    const id=String(i+1).padStart(3,'0')
    const level=inputs[j.key].level
    const bytes=regular(join(dir,id+'.json.gz')),png=regular(join(dir,id+'.png'))
    const result={session:j.session,trace:sha(bytes),png:sha(png),errors:[]}
    eq(result,index.results[i],id)
    const t=JSON.parse(gunzipSync(bytes))
    eq([t.session,t.pin,t.job],[j.session,pin,hash(j)],id)
    assert(Date.parse(t.start)>=previousEnd&&Date.parse(t.end)>=Date.parse(t.start),'E_CT_RUN_CLOCK '+id)
    previousEnd=Date.parse(t.end)
    renderer??=t.renderer
    assert(renderer&&renderer===t.renderer,id)
    assert(!epochs.has(t.initial.epoch)&&!files.has(result.trace),id)
    epochs.add(t.initial.epoch)
    files.add(result.trace)
    unique(t,seen)
    freshTime(t,times)
    image(png,j.viewport)
    try{
      const verdict=verify(t,j,level)
      const state=canonical(t)
      if(j.variant==='A'){reference=state;first=t}
      else compare(reference,state)
      if(i===0)negative={trace:t,job:j,level}
      if(!checks&&j.variant==='B'&&j.group==='normal-1'&&j.mode==='mouse'){
        const rt=regular(realtime)
        checks=challenge(first,t,p.jobs[i-1],JSON.parse(realtime.endsWith('.gz')?gunzipSync(rt):rt),level,negative)
      }
      rows.push({id,key:j.key,group:j.group,mode:j.mode,caseId:j.caseId,seed:j.seed,variant:j.variant,
        received:t.input.length,tick:t.tick,scheduledEnd:t.scheduledEnd,observeAt:t.observeAt.units,
        units:t.last.units,canonical:hash(state),oracle:verdict,proof:hash(result)})
    }catch(e){
      console.error(id,j.key,j.group,j.mode,j.caseId,j.variant)
      throw e
    }
  }
  const s=p.source
  const summary={schemaVersion:1,mode:'ct-browser',planHash:pin,buildHash:s.controlled,
    playerHash:s.player,observeHash:s.observe,entries:Object.entries(p.contents).map(([key,contentHash])=>({
      key,contentHash,rows:rows.filter(r=>r.key===key).map(({group,caseId,mode,seed,variant,proof})=>({
        group,caseId,mode,seed,pass:'ABC'.indexOf(variant)+1,result:'通过',code:'',proof
      }))
    }))}
  eq(read(join(dir,'summary.json')),summary)
  assert(checks?.length,'E_CT_CHALLENGES')
  eq(sha(regular(join(dir,'plan.json'))),pin,'E_CT_PLAN')
  return {renderer,independentEpochs:epochs.size,uniqueRecordings:seen.size,verified:rows.length,
    settlements:rows.filter(r=>r.oracle.actual!==null).length,negative:rows.filter(r=>r.group==='negative').length,
    exactOffset:rows.filter(r=>r.group==='offset').length,rows,checks}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const args=process.argv.slice(2)
  const reg=args[0]==='--registration'?registration(resolve(args.splice(0,2)[1])):registration()
  const [w,relative,pin,realtime,...extra]=args
  assert(relative&&/^evidence\/ct-[\w-]+$/.test(relative)&&pin&&!extra.length)
  const dir=resolve(w,relative)
  const candidate=bindCandidate(reg,w)
  const {p,inputs}=preflight(w,dir,pin,reg)
  const report={pin,batch:p.batch,source:p.source,scope:p.scope,browser:p.browser,expected:p.jobs.length,
    started:new Date(),stage:realtime?'review':'preflight',registration:reg.planHash,candidate}
  if(realtime){
    Object.assign(report,review(dir,p,pin,realtime,inputs))
    const start=reg.protocol.negative.indexOf('CT as RT')
    assert(start>=0,'E_CT_CHALLENGES')
    eq(report.checks.map(c=>c.name),reg.protocol.negative.slice(start),'E_CT_CHALLENGES')
    eq(sha(regular(join(dir,'plan.json'))),pin,'E_CT_PLAN')
    eq(bindCandidate(reg,w),candidate,'E_CT_CANDIDATE')
  }
  console.log(JSON.stringify({...report,completed:new Date()},null,2))
}
