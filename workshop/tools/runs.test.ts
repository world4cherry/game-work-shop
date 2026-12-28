import {makeProbe} from './testing/roster'
import {combinedLevels,readRoster} from './project-paths.mjs'
const regressionLevels=combinedLevels()
import {it,expect,vi} from 'vitest'
import {execFileSync} from 'node:child_process'
import {cpSync,mkdirSync,mkdtempDisposableSync,readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {schedule,checkScope,report,targets} from './runs'
import {options} from './replay-core'

const root=regressionLevels
const sha=(content:string|Buffer)=>createHash('sha256').update(content).digest('hex')
const read=(path:string)=>JSON.parse(readFileSync(path,'utf8'))
const save=(path:string,v:unknown)=>writeFileSync(path,JSON.stringify(v))

it('A07.3 schedules the exact active editions without using an implicit fixture',async()=>{
  const {suites,policy}=readRoster()
  if(!suites.current.length)expect(()=>schedule(['--all'],root)).toThrow('E_NO_PRODUCTION')
  else {
    const {jobs}=schedule(['--all'],root)
    expect(jobs.map(j=>j.id+'@'+j.rev)).toEqual(suites.current.flatMap(key=>Array(5).fill(key)))
    for(const [i,key] of suites.current.entries()){
      const batch=jobs.slice(i*5,i*5+5)
      expect(batch.map(j=>j.group)).toEqual(['negative','normal-1','normal-2','normal-3','offset'])
      expect(batch.slice(1,4).map(j=>options(j.args).seed)).toEqual(policy[key].random?[42,43,44]:Array(3).fill(undefined))
      expect(batch[4].args.slice(-4)).toEqual(['--mode','touch','--offset-x','4'])
    }
    await expect(checkScope('current',jobs)).resolves.toHaveLength(suites.current.length)
  }
  if(!suites.history.length)expect(()=>targets('history')).toThrow('E_SCOPE')
  else expect(targets('history')).toEqual(suites.history)
  await expect(checkScope('current',[])).rejects.toThrow('E_SCOPE')
  for(const suite of ['lab','gallery','sample']){
    const {jobs}=schedule(['--all','--scope',suite],root)
    expect(jobs).toHaveLength(targets(suite).length)
    expect(jobs.every(j=>options(j.args).viewport==='390x844')).toBe(true)
    expect(jobs.every(j=>j.id!=='interaction')).toBe(true)
    await expect(checkScope(suite,jobs)).resolves.toHaveLength(jobs.length)
  }
})

it.each([[],['--all','--scope',''],['--all','--scope','wrong'],['--all','--mode','mouse','--mode','touch'],
  ['--id','lab','--revision','1','--revision','2'],['--all','--id','lab'],['--all','--seed','42']])(
  'A07.2 rejects ambiguous selection %#',(...args)=>expect(()=>schedule(args,root)).toThrow())

it('A07.3 missing official revision and trimmed negative cases cannot shrink a suite',async()=>{
  mkdirSync('.cache',{recursive:true})
  using tmp=mkdtempDisposableSync('.cache/suite-')
  const {jobs}=schedule(['--id','probe','--revision','1','--levels',tmp.path+'/levels'],root)
  const scope='current'
  await expect(checkScope(scope,jobs)).rejects.toThrow('E_MISSING')
  const dir=makeProbe(tmp.path+'/levels','probe',1)
  const acceptance=read(dir+'/acceptance.json')
  acceptance.cases.pop()
  save(dir+'/acceptance.json',acceptance)
  const manifest=read(dir+'/resources.json')
  const file=manifest.files.find((f:any)=>f.name==='acceptance.json')
  const bytes=readFileSync(dir+'/acceptance.json')
  Object.assign(file,{bytes:bytes.length,sha256:sha(bytes)})
  save(dir+'/resources.json',manifest)
  await expect(checkScope(scope,jobs)).rejects.toThrow('E_INCOMPLETE probe@1')
})

it('A07.4 audits retain the original report and reject a changed screenshot, trajectory or index',async()=>{
  mkdirSync('evidence',{recursive:true})
  using dir=mkdtempDisposableSync('evidence/suite-fixture-')
  using replay=mkdtempDisposableSync('evidence/replay-fixture-')
  const plan=schedule(['--id','lab','--revision','1','--levels',root,'--case','solution'],root)
  const inputs=await checkScope(plan.scope,plan.jobs)
  const r=replay.path.replaceAll('\\','/'),d=dir.path.replaceAll('\\','/')
  const run=r+'/case-1'
  cpSync(root+'/lab/1',r+'/levels/lab/1',{recursive:true})
  const test={id:'lab',revision:1,seed:42,mode:'touch',caseId:'solve',kind:'solution',path:run+'.json'}
  const buildHash=sha('build')
  writeFileSync(r+'/build.tsv','build')
  writeFileSync(r+'/content-0.tsv','content')
  writeFileSync(run+'.png','image')
  writeFileSync(run+'.frames.json','{}')
  save(run+'.json',{...test,buildHash,levelId:'lab',device:'Edge touch',result:'通过',
    actual:{contentHash:sha('content'),kind:'solution',observedSeed:42},evidence:[run+'.png',run+'.frames.json']})
  save(r+'/summary.json',{cases:[test],command:plan.jobs[0].args,buildHash,errors:[]})
  const tree=execFileSync(process.execPath,['tools/hash.mjs',r,d+'/1.tsv'],{encoding:'utf8'}).split(' ')[0]
  save(d+'/plan.json',{...plan,inputs,command:plan.jobs[0].args})
  save(d+'/index.json',[{id:'lab',rev:'1',path:r,count:1,group:'single',tree,exit:0,
    errors:[],failed:[],digest:sha(readFileSync(r+'/summary.json'))}])
  writeFileSync(d+'/run.tsv',sha(readFileSync(d+'/plan.json'))+'\t'+sha(readFileSync(d+'/index.json'))+'\n')
  const prev=process.exitCode
  const log=vi.spyOn(console,'log').mockImplementation(()=>{})
  try{
    expect(report(d).result).toBe('通过')
    for(const target of [run+'.png',run+'.frames.json',run+'.json',d+'/index.json']){
      const original=readFileSync(target)
      writeFileSync(target,target.endsWith('index.json')?'[]':'corrupt')
      expect(report(d).result).toBe('失败')
      expect(process.exitCode).toBe(1)
      writeFileSync(target,original)
    }
    expect(read(d+'/report.json').result).toBe('通过')
  }finally{process.exitCode=prev;log.mockRestore()}
})
