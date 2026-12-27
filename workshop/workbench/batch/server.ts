import type {RequestListener} from 'node:http'
import {startLocal,type LocalOptions} from '../local'
import {tree} from '../catalog/manifest'
import {readPost} from '../server'
import {send} from '../share/host'
import {openBatch} from './review'

export async function startBatchDesk(options:Parameters<typeof openBatch>[0]&LocalOptions,port=0){
  return startLocal('batch',options,port,origin=>openDesk(options,origin))
}
async function openDesk(options:Parameters<typeof openBatch>[0],origin:string){
  const ui=tree('dist-desk'),session=await openBatch(options)
  session.state()
  if(!ui.has('index.html'))throw Error('请先运行 npm run desk:build')
  const handle:RequestListener=async(req,res)=>{
    try{
      res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'")
      const url=new URL(req.url!,origin),path=url.pathname
      const reply=(data:unknown)=>send(res,'result.json',JSON.stringify(data))
      if(req.method==='POST'&&path==='/api/batch-change')return reply(await session.change(await readPost(req,origin)))
      if(req.method!=='GET')return send(res,'','不支持该操作',405)
      if(path==='/api/batch-state')return reply(session.state())
      if(path==='/api/batch-feedback')return reply(session.feedback(url.searchParams.get('id')??''))
      if(path==='/api/batch-image')return send(res,'image.png',session.image(url.searchParams.get('proof')??''))
      if(path.startsWith('/desk/')){
        const name=path.slice(6)||'index.html'
        if(ui.has(name))return send(res,name,ui.get(name)!)
      }
      send(res,'','没有该文件',404)
    }catch(e){
      const error=e instanceof Error&&/[㐀-鿿]/.test(e.message)&&!/[a-z]:[\\/]/i.test(e.message)?
        e.message:'证据已失效，请重新采集并送审'
      send(res,'error.json',JSON.stringify({error}),409)
    }
  }
  return {handle,data:{url:origin+'/desk/#batch-review'}}
}
