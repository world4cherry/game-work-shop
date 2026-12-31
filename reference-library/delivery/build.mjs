// Shared outer assembly. Keep the standard author ZIP and its restrictions
// intact. Only the outer ZIP carries the public teaching answers and art catalogs.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {existsSync,mkdtempSync,renameSync,writeFileSync,realpathSync} from 'node:fs'
import {resolve,join,relative,dirname,isAbsolute} from 'node:path'
import {parseArgs} from 'node:util'
import {root} from '../catalog.mjs'
import {archive} from '../../workshop/tools/author-archive.mjs'
import {resources} from './resources.mjs'
import {library} from './library.mjs'
import {readKit,manifest} from './audit.mjs'
import {file,sha} from './files.mjs'
import {pathToFileURL} from 'node:url'

const repo=dirname(root),workshop=join(repo,'workshop')
const run=(cwd,...args)=>execFileSync(process.execPath,args,{cwd,stdio:'inherit'})
function source(){
  const paths=execFileSync('git',['ls-files','--cached','--others','--exclude-standard','-z','--','.'],{cwd:root,encoding:'utf8'}).split('\0').filter(Boolean)
  return sha(manifest(new Map(paths.filter(p=>existsSync(join(root,p))).map(p=>[p,file(root,p)]))))
}

// Compose exactly the standard tree whose original ZIP was independently
// checked. Both paths verify the nested bytes again after archiving.
async function compose(stage,version,state,inputs){
  const base=join(stage,'standard')
  const original=JSON.parse(file(base,'build.json'))
  assert.equal(original.version,version)
  assert.equal(original.state,state)
  if(state==='built-pending-review'){
    assert.equal(original.origin.dirty,false)
    assert.equal(original.origin.branch,'main')
  }
  const name='AI-Level-Authoring-v'+version
  const author=join(base,name)
  const files=new Map()
  const sums=file(author,'CONTENTS.sha256')
  assert.equal(sha(sums),original.contents)
  assert.equal(sha(file(base,name+'.zip')),original.sha256)
  for(const line of sums.toString().trimEnd().split('\n')){
    const [hash,path]=line.split('  ')
    const bytes=file(author,path)
    assert.equal(sha(bytes),hash,'E_AUTHOR '+path)
    files.set('author/'+path,bytes)
  }
  files.set('author/CONTENTS.sha256',sums)
  assert.equal(files.size,original.files)
  for(const f of ['AGENTS.md','README.md'])files.set(f,file(import.meta.dirname,f+'.template'))
  for(const [key,value] of await library(author))files.set('reference-library/'+key,value)
  resources(files)
  const scope=readKit(files)
  const contents=manifest(files)
  files.set('CONTENTS.sha256',contents)
  const bytes=archive(files)
  const target='AI-Workshop-v'+version+'.zip'
  const digest=sha(bytes)
  const report={version,state,origin:original.origin,libraryInputs:inputs,
    standard:original.sha256,contents:sha(contents),files:files.size,bytes:bytes.length,sha256:digest,...scope}
  const write=(p,b)=>writeFileSync(join(stage,p),b,{flag:'wx'})
  write(target,bytes)
  write('SHA256SUMS',digest+'  '+target+'\n')
  write('build.json',JSON.stringify(report,null,2)+'\n')
  assert.equal(sha(file(stage,target)),digest)
  assert.equal(source(),inputs,'E_CHANGED teaching sources')
  return report
}

export async function assembleWorkshop(stage,version){
  const inputs=source()
  run(repo,'reference-library/checks/library.mjs')
  return compose(stage,version,'built-pending-review',inputs)
}

async function candidateBuild(){
  const {values:{version,out,candidate}}=parseArgs({options:{version:{type:'string'},out:{type:'string'},candidate:{type:'boolean'}}})
  assert(candidate&&/^\d+\.\d+\.\d+-rc\.[1-9]\d*$/.test(version)&&out,'仅支持 --candidate --version X.Y.Z-rc.N --out 新目录')
  const dest=resolve(out)
  const rel=relative(repo,dest).replaceAll('\\','/')
  assert(isAbsolute(rel)||rel.startsWith('../')||rel.startsWith('.cache/'),'E_OUTPUT')
  assert(!existsSync(dest)&&realpathSync.native(dirname(dest))===dirname(dest),'E_OUTPUT '+dest)
  const inputs=source()
  run(repo,'reference-library/checks/library.mjs')
  const stage=mkdtempSync(join(dirname(dest),'.building-teaching-'))
  const base=join(stage,'standard')
  run(workshop,'tools/release-author.mjs','--candidate','--version',version,'--out',base)
  const report=await compose(stage,version,'engineering-candidate',inputs)
  assert(!existsSync(dest))
  renameSync(stage,dest)
  console.log(report)
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await candidateBuild()
