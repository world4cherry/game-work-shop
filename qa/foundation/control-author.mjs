// Run from workshop with node --import tsx ../qa/foundation/control-author.mjs <kit> <fresh output>.
// Independent victory switch keeps the P2 control assertions separate from settlement.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {cpSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {resolve,join,dirname,relative} from 'node:path'
import {installQ03,bell} from './q03-scene.mjs'

const out=resolve(process.argv[3]),kit=join(out,'author')
mkdirSync(out)
cpSync(resolve(process.argv[2]),kit,{recursive:true,errorOnExist:true,force:false})
const put=(f,obj)=>writeFileSync(f,JSON.stringify(obj,null,2)+'\n')
const read=f=>JSON.parse(readFileSync(f,'utf8'))
const result={commands:[],runs:[],ok:false}
function run(args,rejection){
  const cmd=spawnSync(process.execPath,['tools/level.mjs',...args],{cwd:kit,windowsHide:true,encoding:'utf8',timeout:240000,maxBuffer:32*1024*1024})
  const evidence='command-'+(result.commands.length+1)+'.json'
  result.commands.push({args,status:cmd.status,evidence})
  put(join(out,evidence),{args,stdout:cmd.stdout,stderr:cmd.stderr,status:cmd.status})
  console.log(cmd.status,args.join(' '))
  if(cmd.error)throw cmd.error
  if(rejection){
    assert.equal(cmd.status,1)
    assert.match(cmd.stdout+cmd.stderr,rejection)
    return
  }
  assert.equal(cmd.status,0,cmd.stderr)
  return JSON.parse(cmd.stdout)
}

try{
  assert.deepEqual(run(['list']),[])
  const rows=run(['author','list','control'])
  const refs=['press@1','toggle@1','rotate@1','slide@1','hinge@1']
  assert.deepEqual(rows.map(r=>r.id+'@'+r.version),refs)
  assert.deepEqual(run(['author','parts',bell.id]).installed,refs)
  assert(run(['author','search','control','旋钮']).results.some(e=>e.ref==='rotate@1'))
  assert.deepEqual(run(['author','inspect','drag@1','press@1','toggle@1']).issues,[])
  run(['author','inspect','click@1','toggle@1'],/E_CONFLICT/)
  const {level,art}=installQ03(join(out,'fixture'),{id:'control-probe'})
  const {assets,...layout}=art
  const key=level.id+'@1'
  const work=join(kit,'projects',level.id)
  const dir=resolve(kit,run(['create',level.id,String(level.seed)]).path)
  const common={timeoutMs:5000,durationMs:140}
  const click=(target,part)=>({...common,type:'click',target,part})
  const hold={...common,type:'wait',durationMs:350}
  const solution=read(join(dir,'solution.json'))
  const acceptance=read(join(dir,'acceptance.json'))
  const panel=level.objects.find(o=>o.id==='left')
  const range={min:0,max:.003,initial:0}
  panel.controls=[
    {id:'ring',part:'top',type:'press',pressed:.003,returnSteps:6,...range},
    {id:'latch',part:'bottom',type:'toggle',version:1,map:[0,100],unit:'%',...range}]
  layout.placements.find(p=>p.bind===panel.id).partRequirements.bottom='toggle@1'
  solution.timeoutMs=30000
  solution.steps=[hold,click('left','top'),hold,click('left','bottom'),hold,click('win'),hold]
  acceptance.cases=[{id:'controls-only',source:'author',initial:'reset',
    steps:[hold,click('left','bottom'),hold,click('left','top')],observeMs:500,
    expected:{settlements:0,tolerance:0,raw:{'objects/win/on':false,'controls/left/ring/q':0,
      'controls/left/ring/activations':1,'controls/left/latch/on':true,'controls/left/latch/value':100}}}]
  for(const [name,doc] of Object.entries({level,layout,solution,acceptance}))put(join(dir,name+'.json'),doc)
  const path=join(dir,'level.json')
  const used=run(['author','refs',relative(kit,path).replaceAll('\\','/')])
  assert.deepEqual(used.filter(c=>c.category==='control').map(c=>[c.ref,c.paths]),
    [['press@1',['/objects/0/controls/0/type']],['toggle@1',['/objects/0/controls/1/type']]])
  const broken=structuredClone(level)
  broken.objects[0].controls[0].max=.004
  put(path,broken)
  run(['compose',key],/E_PART_RANGE/)
  put(path,level)
  for(const op of ['compose','draft','inputs','cover','check'])run([op,key])
  const verified=run(['verified',key])
  const folder=dirname(join(work,verified.selfcheck.path))
  const cases=verified.selfcheck.cases
  assert.deepEqual(cases,['mouse/author/controls-only','mouse/solution/solve','touch/author/controls-only','touch/solution/solve'])
  for(const [i,id] of cases.entries()){
    const base=join(folder,'case-'+(i+1))
    const report=read(base+'.json'),trace=read(base+'.frames.json')
    assert.equal(report.result,'通过')
    const neg=id.includes('/author/')
    assert.equal(report.actual.settlements,neg?0:1)
    const parts=report.actual.samples.filter(s=>s.gesture==='part')
    const order=neg?['latch','ring']:['ring','latch']
    assert.deepEqual(parts.filter(s=>s.type==='pointerdown').map(s=>s.controlId),order)
    assert.deepEqual(parts.filter(s=>s.type==='pointerup'&&s.inside).map(s=>s.controlId),order)
    const gestures=trace.diagnosis.gestures.filter(s=>s.controlId)
    assert.deepEqual(gestures.map(g=>g.controlId),order)
    const events=trace.frames.flatMap(f=>(f.controlEvents??[]).map(e=>({...e,tick:f.tick})))
    assert.deepEqual(events.filter(e=>e.kind==='activate').map(e=>[e.object,e.control]),order.map(k=>['left',k]))
    assert.deepEqual(events.filter(e=>e.kind==='changed').map(e=>e.control),['latch'])
    assert.deepEqual(events.filter(e=>e.kind==='released').map(e=>e.control),order)
    assert(trace.frames.some(f=>f.controls.left.ring.q===.003&&f.controls.left.ring.active))
    const end=trace.frames.at(-1).controls.left
    assert.equal(end.ring.q,0)
    assert.equal(end.ring.activations,1)
    assert.equal(end.latch.on,true)
    assert.equal(end.latch.value,100)
    assert.equal(end.latch.activations,1)
    assert.equal(trace.diagnosis.firstError,null)
    result.runs.push({id,parts,events,end,settlements:report.actual.settlements,trace:relative(out,base+'.frames.json')})
  }
  run(['export',key])
  result.ok=true
}finally{put(join(out,'summary.json'),result)}
