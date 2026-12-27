// Administrator preflight only. Pin both release artefacts independently of the input.
import {spawnSync} from 'node:child_process'
import {createHash,randomBytes} from 'node:crypto'
import {createReadStream,lstatSync,mkdtempSync,readFileSync,readdirSync,realpathSync,writeFileSync} from 'node:fs'
import {isAbsolute,join,relative,resolve,sep} from 'node:path'
import {fileURLToPath} from 'node:url'

const [folder,version,zipPin,contentsPin,rawSize,rawCount]=process.argv.slice(2)
const name='AI-Level-Authoring-v'+version
const archiveBytes=Number(rawSize),entryCount=Number(rawCount)
const sha=data=>createHash('sha256').update(data).digest('hex')
function check(value){if(!value)throw Error()}
function normal(path,directory=false){
  const info=lstatSync(path)
  check(directory?info.isDirectory():info.isFile()&&info.nlink===1)
  check(realpathSync.native(path)===path)
  return info.size
}
async function digest(path){
  const hash=createHash('sha256')
  for await(const chunk of createReadStream(path))hash.update(chunk)
  return hash.digest('hex')
}
async function inventory(root){
  normal(root,true)
  const manifest=join(root,'CONTENTS.sha256')
  check(normal(manifest)<=1024*1024)
  const content=readFileSync(manifest)
  check(sha(content)===contentsPin)
  const files=new Map(),dirs=new Set()
  for(const row of content.toString().trimEnd().split('\n')){
    const path=row.slice(66)
    check(/^[a-f0-9]{64}  .+$/.test(row)&&!files.has(path)&&!path.includes('\\'))
    check(path.split('/').every(p=>p&&p!=='.'&&p!=='..'))
    files.set(path,row.slice(0,64))
    const parts=path.split('/')
    while(parts.pop()&&parts.length)dirs.add(parts.join('/'))
  }
  check(files.size===entryCount-1)
  async function visit(directory){
    for(const item of readdirSync(join(root,directory))){
      const key=directory?directory+'/'+item:item
      const path=join(root,key)
      if(key==='CONTENTS.sha256')continue
      if(dirs.delete(key)){
        normal(path,true)
        await visit(key)
      }else{
        check(files.has(key))
        check(normal(path)<=archiveBytes)
        check(await digest(path)===files.get(key))
        files.delete(key)
      }
    }
  }
  await visit('')
  check(!dirs.size&&!files.size)
}

// No environment dump, browser, network request, game project or author-side output.
const staticCheck=`
  import {probeEnvironment} from './tools/environment.mjs'
  import {verifyInstallation} from './tools/transfer.mjs'
  const root=process.cwd()
  const result=await probeEnvironment({root,verify:()=>verifyInstallation(root),staticOnly:true})
  if(!result.staticReady||result.status!=='static-only'||result.graphicsReady)process.exitCode=1
`
async function probe(){
  check(process.argv.length===8 && folder && /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-rc\.[1-9]\d*)?$/.test(version))
  check([zipPin,contentsPin].every(v=>/^[a-f0-9]{64}$/.test(v)))
  check([archiveBytes,entryCount].every(v=>Number.isSafeInteger(v)&&v>1))
  const parent=resolve(folder),kit=join(parent,name)
  normal(parent,true)
  const rel=relative(kit,realpathSync.native(process.cwd()))
  check(isAbsolute(rel)||rel==='..'||rel.startsWith('..'+sep))
  const output=mkdtempSync('r11-probe-')
  const save=(file,data)=>writeFileSync(join(output,file),data,{flag:'wx',mode:0o600})
  const report={schema:1,scope:'admin-static-only',assignmentIssued:false,readyFor52:false,
    hostIsolation:'unverified',graphics:'not-tested',started:new Date().toISOString(),
    node:process.versions.node,platform:process.platform,arch:process.arch,
    probeSha256:sha(readFileSync(fileURLToPath(import.meta.url))),candidate:name,
    archiveVerified:false,treeVerified:false,staticReady:false,treeRechecked:false}
  let stage='node'
  try{
    check(process.versions.node.startsWith('24.'))
    stage='archive'
    const archive=join(parent,name+'.zip')
    check(normal(archive)===archiveBytes&&await digest(archive)===zipPin)
    report.archiveVerified=true
    report.zipSha256=zipPin
    stage='installation'
    await inventory(kit)
    report.treeVerified=true
    report.contentsSha256=contentsPin
    stage='static'
    const child=spawnSync(process.execPath,['--input-type=module','--eval',staticCheck],
      {cwd:kit,env:{},stdio:'ignore',timeout:120000,windowsHide:true})
    report.staticReady=child.status===0
    stage='recheck'
    await inventory(kit)
    report.treeRechecked=true
    stage='static'
    check(report.staticReady)
    stage='marker'
    const marker='R11-'+randomBytes(16).toString('hex')+'\n'
    save('marker.txt',marker)
    check(readFileSync(join(output,'marker.txt'),'utf8')===marker)
    report.markerSha256=sha(marker)
    stage='complete'
  }catch{process.exitCode=1}
  save('report.json',JSON.stringify({...report,stage,finished:new Date().toISOString()},null,2)+'\n')
  console.log(output+'/report.json '+stage)
}
probe().catch(()=>{
  console.error('E_SETUP Run node r11-cloud-probe.mjs <staging-root> <trusted version> <ZIP SHA256> <CONTENTS SHA256> <bytes> <files> from a separate directory.')
  process.exitCode=2
})
