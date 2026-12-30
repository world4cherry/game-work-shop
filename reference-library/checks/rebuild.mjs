// Issuer-side exercise. Give this runner a fresh unpacked teaching ZIP, not
// a checkout. The tested process has no Git, package manager or module path.
import {spawnSync} from 'node:child_process'
import {copyFileSync,readFileSync,existsSync} from 'node:fs'
import {join,resolve,basename} from 'node:path'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
const [dir,...only]=process.argv.slice(2)
const root=resolve(dir),author=join(root,'author'),lib=join(root,'reference-library')
const json=(...parts)=>JSON.parse(readFileSync(join(...parts),'utf8'))
const index=json(lib,'case-index.json')
const roster=[...index.examples,...index.supplements]
const env={...process.env,Path:'',PATH:'',NODE_PATH:'',NODE_OPTIONS:'',npm_execpath:'',npm_config_offline:'true'}
function run(...args){
  console.log(new Date().toISOString(),...args)
  const s=spawnSync(process.execPath,['tools/level.mjs',...args.map(String)],
    {cwd:author,encoding:'utf8',env,maxBuffer:32*1024*1024,timeout:600000})
  if(s.status!==0)throw s.error??Error(s.stderr+'\n'+s.stdout)
  return JSON.parse(s.stdout)
}
function rebuild(e){
  const {id,revision,code,seed}=e,key=id+'@'+revision
  const base=join(author,'projects',id)
  assert(!existsSync(base),'E_EXISTS '+base)
  run('create',id,seed)
  for(let r=1;r<=revision;r++){
    if(r>1)assert.equal(run('revise',id+'@'+(r-1)).key,id+'@'+r)
    const data=join(base,'data/levels',id,String(r))
    const paths=r===revision?[e.level,e.layout,e.verification.solution,e.verification.cases]:
      ['example/level.json','example/layout.json','verification/solution.json','verification/acceptance.json']
        .map(p=>id+'/revisions/'+r+'/'+p)
    for(const p of paths)copyFileSync(join(lib,p),join(data,basename(p)))
  }
  for(const op of ['compose','draft','layout','inputs','cover','check'])run(op,key)
  const result=run('verified',key)
  assert.equal(result.key,key)
  assert.equal(result.seed,seed)
  const summary=json(base,result.selfcheck.path)
  assert.deepEqual(summary.errors,[])
  const expected=(e.base?index.examples.find(v=>v.code===e.base):e).verification.expectedSettlements
  const count=Object.keys(expected).length+1
  for(const mode of ['mouse','touch']){
    const cases=summary.cases.filter(c=>c.mode===mode)
    assert.equal(cases.length,count)
    assert.deepEqual(cases.map(c=>c.caseId).sort(),['solve',...Object.keys(expected)].sort())
    for(const c of cases){
      assert.equal(c.result,'通过')
      assert.equal(json(base,c.path).actual.settlements,c.kind==='solution'?1:expected[c.caseId])
    }
  }
  const {hash}=run('export',key)
  const out=join(author,'output',id,String(revision))
  const digest=name=>createHash('sha256').update(readFileSync(join(out,name))).digest('hex')
  assert.equal(digest('manifest.json'),hash)
  for(const f of json(out,'manifest.json').files){
    assert(!/art-resources|\.xls$|reference-library|solution|acceptance|selfcheck|evidence|projects|checks\//i.test(f.path))
    assert.equal(digest(f.path),f.sha256)
  }
  assert.deepEqual(json(out,'site/levels',id,String(revision),'level.json'),json(lib,e.level))
  console.log('PASS',code,key,count*2,result.selfcheck.path)
}
const rows=only.length?only.map(code=>roster.find(e=>e.code===code)):roster
assert(rows.length&&rows.every(Boolean)&&new Set(rows).size===rows.length)
if(!only.length)assert.deepEqual(run('list'),[])
for(const e of rows){
  try{rebuild(e)}catch(error){console.error('FAIL',e.code,error);process.exitCode=1}
}
