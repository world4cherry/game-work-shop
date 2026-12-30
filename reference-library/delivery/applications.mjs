// Build the existing browser entries, keeping each lesson's business logic
// in its own readable ES module. Rollup's hashed shared chunk is private to
// that site. No new author runtime, global API or loading of project code.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {relative,resolve,join} from 'node:path'
import {root,selectSeries,lesson} from '../catalog.mjs'
import {file,sha} from './files.mjs'

const workshop=resolve(root,'../workshop')
const local=createRequire(join(workshop,'package.json'))
const {build,transformWithEsbuild}=await import(pathToFileURL(local.resolve('vite')))
const {require:load}=local('tsx/cjs/api')
const {withPartDigests}=load(join(workshop,'contracts/parts.ts'),import.meta.url)
const {validateArt}=load(join(workshop,'contracts/art.ts'),import.meta.url)
const notices=['three','rapier3d-compat','noble-hashes','ajv','fast-deep-equal','fast-uri','json-schema-traverse','require-from-string']
const folder=series=>series.toLowerCase()+'-series'
const rel=(base,id)=>relative(base,id).replaceAll('\\','/')
const codePath=path=>'code/'+path.replace(/\.ts$/,'.js')
const vendor=/^node_modules\/(?:three|@dimforge\/rapier3d-compat|@noble\/hashes|ajv|fast-deep-equal|fast-uri|json-schema-traverse|require-from-string)\//
function chunk(id){
  if(id.startsWith('\0'))return 'browser'
  const path=rel(root,id)
  if(/^(?:[a-z]-series|[a-z]\d+-[a-z0-9-]+\/app)\/(?:[\w-]+\/)*[\w-]+\.ts$/.test(path)){
    assert(!path.includes('/checks/')&&!path.includes('/tests/'),'E_APP_SCOPE '+path)
    return codePath(path).slice(0,-3)
  }
  if(path.endsWith('.css'))return
  const dep=rel(workshop,id.replace(/\?.*$/,''))
  assert(vendor.test(dep)||/^(?:engine|capabilities|contracts|player)\/[\w./-]+\.(?:ts|json)$/.test(dep)
    &&!/(?:\.test\.|\/(?:qa|tests|fixtures)\/)/.test(dep),'E_APP_SCOPE '+dep)
  return 'browser'
}
async function compile(dir){
  const name='code/'+dir+'/app.js'
  const project=join(root,dir)
  const {output}=await build({
    root:workshop,mode:'production',logLevel:'error',publicDir:false,configFile:false,envDir:false,
    resolve:{dedupe:['three','@noble/hashes','@dimforge/rapier3d-compat','ajv']},
    define:{__AUTHOR_KIT__:'false','import.meta.env.CT_INTERNAL':'false'},
    build:{write:false,modulePreload:false,minify:false,cssMinify:false,cssCodeSplit:false,
      target:'es2022',rollupOptions:{input:join(project,'app.ts'),output:{
        onlyExplicitManualChunks:true,manualChunks:chunk,minifyInternalExports:true,
        entryFileNames:name,assetFileNames:'player[extname]',
        chunkFileNames:info=>info.name==='browser'?'browser-[hash].js':'[name].js'
      }}},
    plugins:[{name:'compact-dependencies',renderChunk(code,chunk){
      if(chunk.name==='browser')return transformWithEsbuild(code,'browser.js',{minify:true,legalComments:'inline',target:'es2022'})
    }}]
  })
  const files=new Map()
  for(const out of output){
    const key=out.fileName
    assert(!files.has(key)&&/^(?:browser-[\w-]+\.js|code\/[\w/-]+\.js|player\.css)$/.test(key),'E_APP_OUTPUT '+key)
    if(out.type==='chunk'){
      for(const target of [...out.imports,...out.dynamicImports])assert(output.some(o=>o.fileName===target),'E_APP_IMPORT '+target)
    }
    files.set(key,Buffer.from(out.type==='chunk'?out.code:out.source))
  }
  assert(files.has(name)&&files.has('player.css'),'E_APP_ENTRY '+name)
  const html=file(project,'index.html').toString().replace(/<script (?:defer|type="module") src="\.\/player\.js">/,'<script type="module" src="./'+name+'">')
  assert(html.includes('./'+name))
  files.set('index.html',Buffer.from(html))
  files.set('start.mjs',file(import.meta.dirname,'site.mjs'))
  return files
}

export const appPath=(series,path)=>folder(series)+'/demo/'+codePath(path)
export async function application(series,author){
  const dir=folder(series)
  const files=await compile(dir)
  const games={},models=new Map()
  const catalog=new Map(JSON.parse(file(author,'runtime/catalog/assets.json')).assets.map(row=>[row.id,row]))
  for(const entry of selectSeries(series)){
    const {level,layout}=lesson(entry)
    const rows=[...new Set(layout.placements.map(p=>p.asset))].map(id=>{
      const {sha256,bytes,license,source,conversion,author:artist}=catalog.get(id)
      const path='models/'+sha256+'.glb'
      const glb=file(author,'runtime/catalog/objects/'+sha256+'.glb')
      assert(glb.length===bytes&&sha(glb)===sha256,'E_APP_MODEL '+id)
      files.set(path,glb)
      models.set(id,{id,author:artist,license,source,conversion})
      return {id,sha256,bytes,license}
    })
    const art={...layout,assets:withPartDigests(layout.placements,rows)}
    validateArt(art,level)
    games[entry.code.toLowerCase()]={level,art}
    if(entry.code==='C3')for(const track of ['intro','weather','story','science','letter','sample']){
      const name='programs/'+track+'.mp3'
      files.set(name,file(root,entry.id+'/app/'+name))
    }
  }
  for(const n of notices){
    const key='licenses/'+n+'.txt'
    files.set(key,file(author,key))
  }
  files.set('lessons.json',Buffer.from(JSON.stringify({games,models:[...models.values()],licenses:notices},null,2)+'\n'))
  return files
}
