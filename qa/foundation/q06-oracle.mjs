// A separate receipt-to-victory calculation. No imports from the scene,
// signals compiler, controls, world, scheduler, rendering or audio code.
import assert from 'node:assert/strict'
const near=(a,b,t=1e-6)=>assert(Number.isFinite(a)&&Math.abs(a-b)<=t,a+' != '+b)
const control=(s,id,name)=>s.controls[id][name]
const plan=[
  ['left','top',0,6],['right','top',15,21],['right','top',30,36],
  ['left','top',66,72],['left','top',81,87],['left','bottom',146,170],
  ['left','top',180,186],['left','top',195,201],['left','bottom',261,267]]
export const expectedTicks={early:146,accepted:261,victory:268,negativeEnd:198}
export const order=['powerOn','steps','ratio','zero','level','full','ready','confirmed']
export function readings(powerOn,steps,ticks,confirmed=false){
  const level=powerOn?steps/2:0
  return {powerOn,steps,ratio:steps/2,zero:0,level,full:level===1,ready:ticks>=60,confirmed}
}
export function checkLogic(t,{mode,solve,controlled}){
  const receipts=t.input
  const route=plan.slice(0,solve?9:6)
  assert.equal(receipts.length,route.length*2)
  assert.equal(t.frames.length,t.tick+1)
  for(const [i,[id,role,start,end]] of route.entries()){
    const [down,up]=receipts.slice(i*2,i*2+2)
    assert.deepEqual([down.hitId,down.hitPart,down.hitPartId],[id,role,role==='top'?'upper':'lower'])
    assert.equal(down.gestureId,up.gestureId)
    for(const [j,e] of [down,up].entries()){
      if(controlled)assert.equal(e.tick,j?end:start,'CT receipt '+(i*2+j))
      assert.deepEqual([e.type,e.pointerType,e.capturedId,e.capturedPart,e.gesture,e.termination],
        [j?'pointerup':'pointerdown',mode,id,role,'part',j?'pointerup':null])
      assert.equal(e.seq,i*2+j+1)
      const applied=t.frames[e.tick+1]?.partInputs?.find(p=>p.seq===e.seq)
      assert(applied&&applied.type===e.type&&applied.id===id&&applied.part===role)
    }
  }
  let power=false,steps=0,ticks=0,downEligible=false,moreHeld=false,won=false,epoch=0
  const observations=[],confirmations=[],cuts=[]
  for(const [tick,f] of t.frames.entries()){
    assert.equal(f.tick,tick)
    let cut=false
    const pending=receipts.filter(e=>e.tick===tick-1),writes=[]
    for(const e of pending){
      const pressed=e.type==='pointerdown'
      if(e.capturedId==='right'){
        moreHeld=pressed
        if(!pressed){
          writes.push({index:0,sequence:e.seq/2,write:'steps',accepted:true,before:steps,after:steps+1,
            reason:'committed',epoch:null,qualifiedOnDown:true})
          steps=Math.min(2,steps+1)
        }
      }else if(e.capturedPart==='top'){
        if(!pressed)power=!power
      }else if(pressed){
        downEligible=ticks>=60
        confirmations.push({at:e.tick,ticks,epoch,eligible:downEligible})
      }else{
        won=downEligible&&ticks>=60
        writes.push({index:1,sequence:e.seq/2,write:'confirmed',accepted:won,before:false,after:won,
          reason:won?'committed':'early',epoch,qualifiedOnDown:downEligible})
        Object.assign(confirmations.at(-1),{release:e.tick,releaseTicks:ticks,committed:won})
      }
      if(!power||steps!==2||moreHeld){
        if(ticks){epoch++;cuts.push({tick,epoch,previous:ticks});cut=true}
        ticks=0
      }
    }
    if(power&&steps===2&&!moreHeld&&!cut)ticks++
    const s=readings(power,steps,ticks,won)
    assert.deepEqual(f.signals,s,'V13 signals at '+tick)
    assert.equal(control(f,'left','power').on,power)
    assert.equal(control(f,'right','more').activations,steps)
    assert.equal(control(f,'center','gate').q,90*s.level,'V13 gate')
    assert.equal(control(f,'center','gate').committed,90*s.level)
    assert.equal(f.windows.ready.epoch,epoch,'V14 interruption')
    assert.equal(f.windows.ready.qualified,power&&steps===2&&!moreHeld)
    assert.deepEqual(f.writes,writes,'V14 writes at '+tick)
    assert.equal(f.windows.ready.ready,s.ready,'V14 window')
    assert.equal(f.windows.ready.ticks,Math.min(ticks,60),'V14 ticks at '+tick)
    assert.equal(f.events,won?1:0,'V14 settlement at '+tick)
    if(pending.length||tick===0||ticks===60)
      observations.push({tick,ticks,epoch,signals:s,window:f.windows.ready,writes:f.writes,settled:!!f.events})
  }
  assert.equal(t.frames.flatMap(f=>f.partInputs??[]).length,receipts.length)
  assert.equal(cuts.length,solve?2:1)
  assert.equal(confirmations.length,solve?2:1)
  assert(!confirmations[0].eligible&&!confirmations[0].committed&&confirmations[0].releaseTicks>=60)
  if(solve)assert(confirmations[1].eligible&&confirmations[1].committed)
  if(controlled){
    assert.equal(confirmations[0].ticks,59)
    if(solve)assert.equal(confirmations[1].ticks,60)
    assert.equal(t.tick,solve?expectedTicks.victory:expectedTicks.negativeEnd)
  }
  assert.equal(t.presentation.active,solve)
  assert.equal(t.frames.reduce((n,f)=>n+f.events,0),Number(solve))
  return {tick:t.tick,cuts,confirmations,observations}
}

const vector=(a,b)=>{assert.equal(a.length,b.length);for(const [i,x] of a.entries())near(x,b[i])}
function gate(row,value){
  const angle=90*value,theta=angle*Math.PI/180,s=Math.sin(theta),c=Math.cos(theta)
  near(row.visualQ,angle)
  near(row.q,angle)
  vector(row.localMatrix,[1,0,0,0,0,c,s,0,0,-s,c,0,0,.208000004292,.296499967575,1])
  // The hinge and its glass share this axis and origin. The GLB spans
  // 1.044999957 m with its base at y=0 and is scaled by exactly 1.5.
  const world=[1.5,0,0,0,0,1.5*c,1.5*s,0,0,-1.5*s,1.5*c,0,0,.312,.444749951,1]
  vector(row.matrix,world)
  vector(row.descendants.glass.matrix,world)
}
export function checkVisual(sample,expected,base,enabled){
  assert.deepEqual(sample.signals,expected,'V13 displayed state')
  const {level,powerOn,ready}=expected
  gate(sample.parts.center.front,level)
  const outputs=Object.fromEntries(sample.outputs.map(o=>[o.mode,o]))
  assert.equal(sample.outputs.length,5)
  const expectedOutputs={
    lamp:['level',level],progress:['level',level],text:['ready',ready],gain:['level',level],noise:['powerOn',powerOn]}
  for(const [k,[source,value]] of Object.entries(expectedOutputs)){
    const row=outputs[k]
    assert.deepEqual([row.source,row.value,row.ratio],[source,value,Number(value)],'V15 '+k)
    assert.equal(row.text,k==='text'?value?'是':'否':Math.round(Number(value)*100)+'%')
  }
  const target=sample.parts.left.top
  assert.equal(target.lamp.color.toUpperCase(),'#1FDE88')
  assert.equal(target.lamp.ratio,level)
  assert.deepEqual(target.emissive,target.lamp.emissive)
  assert(target.emissive.length)
  const unchanged=JSON.stringify(target.emissive)===JSON.stringify(base.parts.left.top.emissive)
  assert.equal(unchanged,level===0,'V15 lamp')
  for(const [id,part] of [['left','bottom'],['right','top'],['right','bottom'],['center','front']]){
    const r=sample.parts[id][part]
    assert(!r.lamp&&r.emissive.length)
    assert.deepEqual(r.emissive,base.parts[id][part].emissive,'V15 leaked '+id+'/'+part)
  }
  const audio=sample.signalAudio
  assert.equal(audio.enabled,enabled)
  assert.equal(audio.paused,false)
  assert.equal(audio.gain,level)
  assert.equal(audio.noise,Number(powerOn))
  assert.equal(audio.sources,Number(enabled&&level>0),'V15 source count')
  assert.equal(audio.playing,enabled&&level>0)
  near(audio.level,enabled ? .08*level : 0)
  assert.equal(audio.totalSources,audio.sources+audio.voices)
  if(!enabled)assert.equal(audio.totalSources,0)
  if(sample.panel){
    assert.equal(sample.panel.length,4)
    for(const [mode,label] of Object.entries({progress:'开度',text:'就绪',gain:'音量',noise:'底噪'})){
      const r=sample.panel.find(p=>p.mode===mode)
      assert(r&&r.visible&&r.label===label&&r.text===outputs[mode].text,'V15 panel '+mode)
      assert.equal(r.meter,mode==='text'?null:String(Math.round(100*outputs[mode].ratio)))
    }
  }
}
export function faults(t,job,mid,base){
  const caught=[]
  const reject=(name,mutate,test,pattern)=>{
    const data=structuredClone(test==='logic'?{frames:t.frames,input:t.input,tick:t.tick,presentation:t.presentation}:mid)
    mutate(data)
    assert.throws(()=>test==='logic'?checkLogic(data,job):checkVisual(data,mid.signals,base,job.sound),pattern)
    caught.push(name)
  }
  reject('early-win',d=>d.frames[171].events=1,'logic',/V14 settlement/)
  reject('double-write',d=>d.frames[22].writes.push(d.frames[22].writes[0]),'logic',/V14 writes/)
  reject('counter',d=>d.frames[22].signals.steps=2,'logic',/V13 signals/)
  reject('clock',d=>d.frames[146].windows.ready.ticks++,'logic',/V14 ticks/)
  reject('drive',d=>d.frames[22].controls.center.gate.q=90,'logic',/V13 gate/)
  reject('other-instance',d=>d.parts.right.top.emissive[0]^=1,'visual',/V15 leaked/)
  reject('audio-leak',d=>d.signalAudio.sources++,'visual',/V15 source count/)
  return caught
}
