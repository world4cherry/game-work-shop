// Website for a copy of a series. Only the public assets in this directory
// are served. In particular, never expose the enclosing kit or a project.
import {createServer} from 'node:http'
import {lstatSync,realpathSync,readFileSync} from 'node:fs'
import {join,extname} from 'node:path'

const mime={'.js':'text/javascript; charset=utf-8','.html':'text/html; charset=utf-8',
  '.css':'text/css; charset=utf-8','.json':'application/json','.mp3':'audio/mpeg',
  '.glb':'model/gltf-binary','.txt':'text/plain; charset=utf-8'}
const allowed=/^(?:index\.html|lessons\.json|player\.css|browser-[a-zA-Z0-9_-]+\.js|code\/(?:[a-z][\w-]*\/)*[a-z][\w-]*\.js|licenses\/[\w-]+\.txt|models\/[a-f0-9]{64}\.glb|programs\/[\w-]+\.mp3)$/
const server=createServer((req,res)=>{
  const path=req.url.split('?')[0]
  const key=path==='/'?'index.html':path.slice(1)
  if(path.startsWith('/')&&allowed.test(key)&&['GET','HEAD'].includes(req.method)){
    const file=join(import.meta.dirname,key)
    try{
      const s=lstatSync(file)
      if(s.isFile()&&s.nlink===1&&realpathSync.native(file)===file){
        const data=readFileSync(file)
        res.writeHead(200,{'Content-Type':mime[extname(key)],'Content-Length':data.length,
          'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin',
          'Cache-Control':'no-store','Permissions-Policy':'microphone=(self), camera=()'})
        return res.end(req.method==='HEAD'?undefined:data)
      }
    }catch{}
  }
  res.writeHead(404).end()
})
server.listen(0,'127.0.0.1',()=>console.log('http://127.0.0.1:'+server.address().port+'/'))
