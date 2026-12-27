import {requireProduction} from '../tools/project-paths.mjs'
import {parseArgs} from 'node:util'
import {resolve} from 'node:path'
import {deskHome} from './local'
import {spawn} from 'node:child_process'
import {startDesk} from './server'

const text={type:'string'} as const
const list={...text,multiple:true} as const
const {values:v}=parseArgs({options:{
  'batch-config':text,'art-project':text,'art-key':text,'art-build':text,
  'ct-summary':text,'ct-sha256':text,
  port:text,home:text,run:list,qa:list,draft:list,gates:text,'share-ip':text,'share-port':text,
  approved:text,seal:text,reissue:text,reason:text,author:text,compare:text,registry:text,
  formal:{type:'boolean'},open:{type:'boolean'},local:{type:'boolean'}
}})
function port(s:string|undefined,n:number){
  if(s===undefined)return n
  if(!/^\d{4,5}$/.test(s)||Number(s)<1024||Number(s)>65535)throw Error('请指定 1024–65535 之间的端口')
  if(Number(s)===4190)throw Error('4190 为浏览器限制端口，请改用 4192')
  return Number(s)
}
const mode=v.formal?'正式':'演练'
function ready(desk:{identity:{kind:string,instance:string},close:()=>void},url:string,home:string){
  console.log('工坊工作台',mode,desk.identity.kind,url)
  console.log('本机档案',home)
  console.log('实例标识',desk.identity.instance)
  if(v.open&&process.platform==='win32'){
    const child=spawn('rundll32.exe',['url.dll,FileProtocolHandler',url],{windowsHide:true,detached:true,stdio:'ignore'})
    child.on('error',()=>console.log('请手动打开 '+url))
    child.unref()
  }
  process.once('SIGINT',desk.close)
  process.once('SIGTERM',desk.close)
}
async function launch(){
  if(mode==='正式'||v.approved!==undefined||v.compare!==undefined||
    v['share-ip']!==undefined||v['share-port']!==undefined)requireProduction()
  if(v['batch-config']!==undefined){
    if(!v['batch-config']||Object.keys(v).some(k=>!['batch-config','home','formal','open','port'].includes(k)))
      throw Error('批验仅限本机，不能与其他工作台或分享配置混用')
    const {startBatchDesk}=await import('./batch/server')
    const home=deskHome('batch',mode,v.home)
    const desk=await startBatchDesk({config:resolve(v['batch-config']),mode,home,managedHome:true},port(v.port,4198))
    return ready(desk,desk.url,home)
  }
  if(v['art-project']!==undefined||v['art-key']!==undefined||v['art-build']!==undefined){
    if(!v['art-key']||!v['art-project']||!v['art-build']||
      Object.keys(v).some(k=>!['art-key','art-project','art-build','home','formal','open','port'].includes(k)))
      throw Error('请同时指定 --art-key、--art-project 和 --art-build，美术复核只在本机开放')
    const {startArtDesk}=await import('./art/server')
    const home=deskHome('art',mode,v.home)
    const desk=await startArtDesk({home,mode,managedHome:true,project:v['art-project'],
      key:v['art-key'],build:v['art-build']},port(v.port,4192))
    return ready(desk,desk.url,home)
  }
  if(v.local&&(v.approved!==undefined||v.formal||v['share-ip']!==undefined||v['share-port']!==undefined))
    throw Error('本机体验入口仅供单机样例演练')
  const home=deskHome(v.approved===undefined?'catalog':'approved',mode,v.home)
  const desk=await startDesk({home,mode,managedHome:true,runs:v.run??[],qa:v.qa??[],drafts:v.draft??[],
    ctSummary:v['ct-summary'],ctSha256:v['ct-sha256'],
    approved:v.approved,seal:v.seal,reissue:v.reissue,reason:v.reason,author:v.author,compare:v.compare,registry:v.registry,
    port:port(v.port,4192),shareIP:v['share-ip'],sharePort:port(v['share-port'],4191),gates:v.gates})
  if(desk.share)console.log('已开启独立局域网试玩站',desk.share.origin,'请从工作台复制具体关卡链接')
  ready(desk,desk.origin+'/desk/',home)
}
launch().catch(e=>{
  console.error(e.code==='EADDRINUSE'?'端口已被占用，未复用其他服务。请更换端口':e.message)
  process.exitCode=1
})
