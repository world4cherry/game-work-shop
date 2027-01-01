import {lookup} from 'node:dns'
import {BlockList,isIP} from 'node:net'
import {Agent,get} from 'node:https'
import {setTimeout as delay} from 'node:timers/promises'
import {digest} from '../intake-assets'
import {inputLimit} from './glb'
import origins from './origins.json'

const restricted=new BlockList()
for(const [address,n] of [
  ['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],
  ['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],['192.168.0.0',16],['198.18.0.0',15],
  ['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',3]
] as const)restricted.addSubnet(address,n)

export function checkDestination(url:URL,origin:string){
  const ok=Object.hasOwn(origins,origin)&&(url.hostname===origin||
    (origins[origin as keyof typeof origins] as string[]).includes(url.hostname))
  if(url.protocol!=='https:'||url.username||url.password||url.port||url.hash||!ok||url.href.length>16384)
    throw Error('E_ORIGIN 未批准的资源地址或跳转')
}
export function verifyBytes(data:Buffer,bytes:number,sha256:string){
  if(data.length!==bytes||digest(data)!==sha256)throw Error('E_HASH 下载与固定版本不符，请核对来源和版本')
  if(data.toString('latin1',0,4)!=='glTF')throw Error('E_GLB 下载内容不是 GLB')
}
function connection(){
  // Honour only an explicitly configured operator HTTPS proxy. A URL or
  // redirect from a model record can never select a proxy or a local host.
  const proxy=process.env.https_proxy||process.env.HTTPS_PROXY
  if(proxy){
    if(Number(process.versions.node.split('.')[1])<5&&process.versions.node.startsWith('24.'))
      throw Error('E_PROXY 代理需要 Node 24.5 或更新版本')
    const url=new URL(proxy)
    if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.pathname!=='/'||url.search||url.hash)
      throw Error('E_PROXY 请配置不带凭据的 HTTPS_PROXY')
    return new Agent({keepAlive:false,proxyEnv:{HTTPS_PROXY:proxy}})
  }
  return new Agent({keepAlive:false,family:4,autoSelectFamily:false,lookup(host,_,callback){
    // Check the address passed to the socket, not an earlier DNS result.
    lookup(host,{family:4},(err,address,family)=>{
      if(!err&&(!isIP(address)||restricted.check(address,'ipv4')))return callback(Error('E_ORIGIN 地址不可用'),'',4)
      callback(err,address,family)
    })
  }})
}
async function download(url:URL,bytes:number,agent:Agent,signal:AbortSignal){
  const res=await new Promise<import('node:http').IncomingMessage>((ok,fail)=>{
    const req=get(url,{agent,signal,rejectUnauthorized:true,headers:{Accept:'model/gltf-binary, application/octet-stream'}},ok)
    req.on('error',fail)
  })
  try{
    const code=res.statusCode??0
    if([301,302,303,307,308].includes(code)&&res.headers.location)return new URL(res.headers.location,url)
    if(code===429||code>=500)throw Error('E_RETRY HTTP '+code)
    if(code!==200)throw Error('E_DOWNLOAD HTTP '+code)
    const n=res.headers['content-length']
    if(n!==undefined&&Number(n)!==bytes)throw Error('E_HASH 原件大小与固定版本不符')
    if(res.headers['content-encoding']&&res.headers['content-encoding']!=='identity')throw Error('E_DOWNLOAD 禁止传输编码')
    const data=Buffer.alloc(bytes)
    let pos=0
    for await(const part of res){
      if(pos+part.length>bytes)throw Error('E_HASH 超出登记大小')
      part.copy(data,pos)
      pos+=part.length
    }
    if(pos!==bytes||!res.complete)throw Error('E_HASH 下载不完整')
    return data
  }finally{res.destroy()}
}

// The caller has checked the full record digest against the distribution.
// Never expose signed redirect URLs in a command result or credit notice.
export async function acquire(source:string,bytes:number,sha256:string){
  if(!Number.isSafeInteger(bytes)||bytes<1||bytes>inputLimit)throw Error('E_BUDGET 原件大小')
  const entry=new URL(source)
  const errors:string[]=[]
  for(let n=0;n<2;n++){
    const agent=connection()
    try{
      const signal=AbortSignal.timeout(90_000)
      let url=entry
      for(let i=0;i<=4;i++){
        checkDestination(url,entry.hostname)
        const next=await download(url,bytes,agent,signal)
        if(next instanceof URL){url=next;continue}
        verifyBytes(next,bytes,sha256)
        return {bytes:next,retries:errors}
      }
      throw Error('E_ORIGIN 跳转次数超限')
    }catch(error){
      const e=error as NodeJS.ErrnoException
      if(/^E_(ORIGIN|DOWNLOAD|GLB|HASH) /.test(e.message))throw error
      const code=e.message.startsWith('E_RETRY ')?e.message:e.code||'NETWORK'
      errors.push(code)
      if(n||!['ABORT_ERR','ECONNRESET','ETIMEDOUT','EAI_AGAIN'].includes(code)&&!code.startsWith('E_RETRY'))
        throw Error('E_DOWNLOAD '+errors.join(', ')+' 请检查网络、HTTPS_PROXY 或改用本地已核验资源')
      await delay(600)
    }finally{agent.destroy()}
  }
  throw Error('E_DOWNLOAD')
}
