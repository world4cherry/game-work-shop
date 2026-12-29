/** C 系列独立应用。只读取当前三份案例、目录资源和已安装的工坊模块。 */
import {createRequire} from 'node:module'
import {createServer} from 'node:http'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {readFileSync, mkdirSync, writeFileSync} from 'node:fs'
import {resolve, dirname, extname, join} from 'node:path'
import {parseArgs} from 'node:util'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../..')
const workshop = resolve(root, 'workshop')
const local = createRequire(join(workshop, 'package.json'))
const {require: useTS} = local('tsx/cjs/api')
const load = name => useTS(join(workshop, 'contracts', name+'.ts'), import.meta.url)
const {withPartDigests} = load('parts')
const {validateArt} = load('art')
const {validate} = load('validate')
const json = path => JSON.parse(readFileSync(path, 'utf8'))
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const options = parseArgs({options:{port:{type:'string',default:'4286'},out:{type:'string'},check:{type:'boolean'}}}).values
const assets = json(resolve(root, 'art-review/catalog/assets.json')).assets
const sets = [['c1-pumps',4301],['c2-kettle',4302],['c3-radio',4303]]
const files = new Map()
const models = new Map()
const games = {}
for (const [id, seed] of sets) {
  const dir = resolve(here,'..',id,'example')
  const level = json(join(dir,'level.json')), layout = json(join(dir,'layout.json'))
  if (level.id!==id || level.revision!==1 || level.seed!==seed) throw Error('案例修订或种子不匹配 '+id)
  validate('Level',level)
  const rows = [...new Set(layout.placements.map(p=>p.asset))].map(key=>{
    const a = assets.find(x=>x.id===key)
    if (!a || !/^[0-9a-f]{64}$/.test(a.sha256)) throw Error('模型目录缺失 '+key)
    const {sha256,bytes,license} = a
    const raw = readFileSync(resolve(root,'art-review/catalog/objects',sha256+'.glb'))
    if (raw.length!==bytes || sha(raw)!==sha256) throw Error('模型校验失败 '+key)
    files.set('models/'+sha256+'.glb',raw)
    models.set(key,{id:key,author:a.author,source:a.source,conversion:a.conversion,license})
    return {id:key,sha256,bytes,license}
  })
  const art = {...layout,assets:withPartDigests(layout.placements,rows)}
  validateArt(art,level)
  games[id.slice(0,2)]={level,art}
}
for(const key of ['intro','weather','story','science','letter','sample']){
  const path = 'programs/'+key+'.mp3'
  files.set(path,readFileSync(resolve(here,'../c3-radio/app',path)))
}
const licenses=['three','rapier3d-compat','noble-hashes','ajv','fast-deep-equal','fast-uri','json-schema-traverse','require-from-string']
for(const name of licenses)files.set('licenses/'+name+'.txt',readFileSync(join(workshop,'author/licenses',name+'.txt')))
files.set('lessons.json',Buffer.from(JSON.stringify({games,models:[...models.values()],licenses})))
files.set('index.html',readFileSync(join(here,'index.html')))
const {outputFiles} = await local('esbuild').build({
  entryPoints:[join(here,'app.ts')],outfile:join(here,'player.js'),bundle:true,minify:true,format:'esm',
  target:'es2022',platform:'browser',write:false,legalComments:'inline',nodePaths:[join(workshop,'node_modules')],
  define:{'import.meta.env.MODE':'"production"','import.meta.env.CT_INTERNAL':'false','__AUTHOR_KIT__':'false'}
})
for(const file of outputFiles)files.set('player'+extname(file.path),file.contents)
const bytes=[...files.values()].reduce((a,b)=>a+b.length,0)
console.log('C1 / C2 / C3   '+files.size+' files · '+(bytes/1048576).toFixed(1)+' MiB')
if (options.out) {
  const out=resolve(options.out)
  mkdirSync(out) // Only create a new directory, never touch an earlier build.
  for(const [name,raw] of files) {
    const path=join(out,name)
    mkdirSync(dirname(path),{recursive:true})
    writeFileSync(path,raw,{flag:'wx'})
  }
  console.log(out)
} else if (!options.check) {
  const mime={'.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.html':'text/html; charset=utf-8',
    '.json':'application/json; charset=utf-8','.glb':'model/gltf-binary','.mp3':'audio/mpeg','.txt':'text/plain; charset=utf-8'}
  const port=Number(options.port)
  if(!Number.isInteger(port)||port<1024||port>65535)throw Error('指定 1024 到 65535 之间的端口')
  createServer((req,res)=>{
    const path=req.url.split('?')[0]
    const name=path==='/'?'index.html':path.slice(1)
    const raw=files.get(name)
    if(!raw||!['GET','HEAD'].includes(req.method))return res.writeHead(404).end()
    res.writeHead(200,{'Content-Type':mime[extname(name)],'Content-Length':raw.length,'X-Content-Type-Options':'nosniff',
      'Cross-Origin-Resource-Policy':'same-origin','Cache-Control':'no-store','Permissions-Policy':'microphone=(self), camera=()'})
    res.end(req.method==='HEAD'?undefined:raw)
  }).listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:'+port+'/'))
}
