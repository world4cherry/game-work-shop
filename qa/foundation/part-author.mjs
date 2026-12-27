// Public author CLI smoke for Q03. Creates only an isolated editable probe.
import {spawnSync} from 'node:child_process'
import {resolve,join,dirname} from 'node:path'
import {readFileSync,mkdirSync,writeFileSync,cpSync} from 'node:fs'
import assert from 'node:assert/strict'
import {installQ03} from './q03-scene.mjs'
const out=resolve(process.argv[3]),kit=join(out,'author')
mkdirSync(out)
cpSync(resolve(process.argv[2]),kit,{recursive:true,errorOnExist:true,force:false})
const put=(f,obj)=>writeFileSync(f,JSON.stringify(obj,null,2)+'\n')
const read=f=>JSON.parse(readFileSync(f,'utf8'))
const result={commands:[],runs:[],ok:false}
function run(args,fail=false){
  const cmd=spawnSync(process.execPath,['tools/level.mjs',...args],{cwd:kit,windowsHide:true,encoding:'utf8',timeout:240000,maxBuffer:32*1024*1024})
  const evidence='command-'+(result.commands.length+1)+'.json'
  result.commands.push({args,status:cmd.status,evidence})
  put(join(out,evidence),{args,stdout:cmd.stdout,stderr:cmd.stderr,status:cmd.status})
  console.log(cmd.status,args.join(' '))
  if(cmd.error)throw cmd.error
  if(fail){
    assert.equal(cmd.status,1)
    assert.match(cmd.stdout+cmd.stderr,/E_PART_ROLE/)
    return
  }
  assert.equal(cmd.status,0,cmd.stderr)
  return JSON.parse(cmd.stdout)
}
try{
  assert.deepEqual(run(['list']),[])
  const {level,art}=installQ03(join(out,'fixture'))
  const {assets,...layout}=art
  const key=level.id+'@1'
  const work=join(kit,'projects',level.id)
  const dir=resolve(kit,run(['create',level.id,String(level.seed)]).path)
  const common={timeoutMs:5000,durationMs:90}
  const click=(target,part)=>({...common,type:'click',target,part})
  const hold={...common,type:'wait',durationMs:350}
  const from={target:'left',part:'top'}
  const solution=read(join(dir,'solution.json'))
  const acceptance=read(join(dir,'acceptance.json'))
  solution.timeoutMs=30000
  solution.steps=[hold,click('right','bottom'),hold,{...from,...common,type:'down',anchor:'center'},
    {...from,...common,type:'move',deltaView:[.08,0],durationMs:360},
    {...from,...common,type:'up',deltaView:[.08,0]},hold,click('win'),hold]
  acceptance.cases=[{id:'only-button',source:'author',initial:'reset',steps:[hold,click('left','bottom')],observeMs:360,
    expected:{settlements:0,tolerance:0,raw:{'objects/win/on':false}}}]
  for(const [name,doc] of Object.entries({level,layout,solution,acceptance}))put(join(dir,name+'.json'),doc)
  run(['compose',key])
  const broken=structuredClone(acceptance)
  broken.cases[0].steps[1].part='unbound'
  put(join(dir,'acceptance.json'),broken)
  run(['draft',key],true)
  put(join(dir,'acceptance.json'),acceptance)
  for(const op of ['draft','inputs','cover','check'])run([op,key])
  const verified=run(['verified',key])
  const folder=dirname(join(work,verified.selfcheck.path))
  const cases=verified.selfcheck.cases
  assert.deepEqual(cases,['mouse/author/only-button','mouse/solution/solve','touch/author/only-button','touch/solution/solve'])
  for(const [i,id] of cases.entries()){
    const r=read(join(folder,'case-'+(i+1)+'.json')),samples=r.actual.samples
    assert.equal(r.result,'通过')
    const neg=id.includes('/author/')
    assert.equal(r.actual.settlements,neg?0:1)
    const parts=samples.filter(s=>s.gesture==='part')
    assert.deepEqual(parts.filter(s=>s.type==='pointerdown').map(s=>[s.hitId,s.hitPart,s.hitPartId]),
      neg?[['left','bottom','lower']]:[['right','bottom','lower'],['left','top','upper']])
    if(!neg){
      const moves=parts.filter(e=>e.type==='pointermove')
      assert(moves.length>0&&moves.every(e=>e.capturedId==='left'&&e.capturedPart==='top'))
    }
    result.runs.push({id,parts,settlements:r.actual.settlements})
  }
  run(['export',key])
  result.ok=true
}finally{put(join(out,'summary.json'),result)}
