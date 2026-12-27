// Bind before opening the library. A launcher never connects to an unrelated
// desk, even if it advertises the expected levels or occupies the default port.
import {createServer,type RequestListener} from 'node:http'
import {randomUUID} from 'node:crypto'
import {dirname,join,resolve} from 'node:path'
import {existsSync,lstatSync,mkdirSync,readdirSync,realpathSync,writeFileSync} from 'node:fs'
import {root,regular} from '../tools/project-paths.mjs'
import {listen,send} from './share/host'
import type {Mode} from './shared/types'

type Channel='catalog'|'approved'|'batch'|'art'
export type LocalOptions={home:string,mode:Mode,managedHome?:boolean}
type Desk<T>={handle:RequestListener, data:T, cleanup?:()=>void}

export function deskHome(kind:Channel,mode:Mode,custom?:string){
  if(custom!==undefined){
    if(!custom.trim())throw Error('请指定独立的工作台记录目录')
    return resolve(custom)
  }
  return resolve(root,'.cache','workbench',kind,mode==='演练'?'rehearsal':'formal')
}

// CLI roots must be new or explicitly created for this channel and mode.
// Direct, programmatic callers provide a test root or a verified recovery copy.
function openLibrary(dir:string,kind:Channel,mode:Mode){
  const path=resolve(dir)
  let parent=path
  while(!existsSync(parent)&&dirname(parent)!==parent)parent=dirname(parent)
  if(!lstatSync(parent).isDirectory()||realpathSync(parent)!==parent)
    throw Error('工作台记录目录不能经过链接')
  mkdirSync(path,{recursive:true})
  if(realpathSync(path)!==path)throw Error('工作台记录路径无效')
  const file=join(path,'workbench.json')
  const marker=JSON.stringify({schemaVersion:1,product:'game-workshop',kind,mode})+'\n'
  if(!existsSync(file)){
    if(readdirSync(path).length)throw Error('请使用新空目录，不导入未登记的工作台记录')
    writeFileSync(file,marker,{flag:'wx'})
  }
  if(regular(file).toString('utf8')!==marker)throw Error('工作台类型或模式与记录目录不匹配')
}

export async function startLocal<T extends object>(
  kind:Channel,options:LocalOptions,port:number,initialize:(origin:string)=>Promise<Desk<T>>
){
  const identity=Object.freeze({kind,mode:options.mode,instance:randomUUID()})
  let origin:string
  let desk:Desk<T>|undefined
  let closed=false
  const server=createServer((req,res)=>{
    if(!desk||closed)return send(res,'','工作台正在初始化',503)
    if(req.headers.host!==new URL(origin).host||req.headers.origin&&req.headers.origin!==origin||
      req.headers['sec-fetch-site']==='cross-site')return send(res,'','仅限本机工作台',403)
    res.setHeader('X-Workshop-Instance',identity.instance)
    if(req.method==='GET'&&req.url==='/api/instance')return send(res,'instance.json',JSON.stringify(identity))
    desk.handle(req,res)
  })
  function close(){
    if(closed)return
    closed=true
    if(server.listening)server.close()
    desk?.cleanup?.()
  }
  try{
    origin=await listen(server,'127.0.0.1',port)
    if(options.managedHome)openLibrary(options.home,kind,options.mode)
    desk=await initialize(origin)
    const response=await fetch(origin+'/api/instance',{redirect:'error',signal:AbortSignal.timeout(10000)})
    if(!response.ok||response.headers.get('x-workshop-instance')!==identity.instance||
      await response.text()!==JSON.stringify(identity))throw Error('工作台实例身份核对失败')
    return {...desk.data,origin,server,identity,close}
  }catch(error){
    close()
    throw error
  }
}
