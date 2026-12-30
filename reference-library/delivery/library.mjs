import assert from 'node:assert/strict'
import {posix} from 'node:path'
import {root,index,roster,checkInventory} from '../catalog.mjs'
import {makeVariant} from '../variant.mjs'
import {file} from './files.mjs'
import {appPath,application} from './applications.mjs'

const inputs=['example/level.json','example/layout.json','verification/solution.json','verification/acceptance.json']
const data=o=>Buffer.from(JSON.stringify(o,null,2)+'\n')
const site=series=>series.toLowerCase()+'-series/demo'
const launcher=series=>'从解压总目录运行 `node reference-library/'+site(series)+'/start.mjs`。'+
  '在浏览器打开终端打印的本机地址，选择对应关卡。地址后的 `#` 标记用于直达。停止时按 Ctrl+C。'+
  '需要 Node.js 24 和 WebGL 2。请按[改编说明](../../README.md#复用应用效果)制作副本。'

// Keep one source for each lesson. Text reserved for the issuer stays in
// the checkout. Resolve the same module in the *consumer's* website, e.g.
// E and F use D's model loader even when the D site is absent.
export function guide(path,text){
  const series=path.match(/^([a-z])(?:\d+|-series)\b/)?.[1].toUpperCase()
  const from=posix.dirname(path)
  const relative=target=>posix.relative(from,target)
  const body=text.replaceAll('\r\n','\n')
    .replace(/^<!-- (source|site|variant) -->\n[\s\S]*?^<!-- \/\1 -->$/gm,(_,kind)=>{
      if(kind==='site')return launcher(series)
      if(kind==='variant')return '从[补充示例](../f2-rock/example/level.json)所在的 `f2-rock/` 目录取同版配置和验证输入。'
      return ''
    }).replace(/\[([^\]]+)\]\(([^)]+)\)/g,(match,label,url)=>{
      if(url.startsWith('http://127.0.0.1:'))return label+' `'+url.split('/').slice(3).join('/')+'`'
      if(url.endsWith('.mjs'))return label
      if(!url.endsWith('.ts'))return match
      const source=posix.join(from,url)
      const dest=appPath(series??source[0],source)
      return '['+label.replace(/\.ts$/,'.js')+']('+relative(dest)+')'
    }).replace(/\.ts\b/g,'.js').replace(/\n{3,}/g,'\n\n').trimEnd()+'\n'
  assert(!/<!-- \/?(?:source|site|variant)|node reference-library\/(?![a-z]-series\/demo\/start\.mjs)|\bnpm |\.cache\/|http:\/\/127\.0\.0\.1:|\.engineering\b/.test(body),'E_GUIDE '+path)
  return body
}

export function materials(){
  roster()
  checkInventory()
  const copy=structuredClone(index),files=new Map()
  const guides=new Set(['README.md',index.capabilityGuide,index.variantGuide])
  for(const e of copy.examples){
    delete e.engineering
    guides.add(e.guide)
    for(let r=1;r<=e.revision;r++){
      const prefix=e.id+'/'+(r===e.revision?'':'revisions/'+r+'/')
      for(const name of inputs)files.set(prefix+name,file(root,prefix+name))
    }
  }
  for(const s of copy.supplements){
    const variant=makeVariant(s.code)
    const paths=inputs.map(n=>s.id+'/'+n)
    const [level,layout,solution,cases]=paths
    Object.assign(s,{level,layout,verification:{solution,cases}})
    for(const path of paths)files.set(path,data(variant[posix.basename(path,'.json')]))
  }
  for(const info of Object.values(copy.applications.bySeries)){
    guides.add(info.guide)
    guides.add(info.checks)
  }
  for(const app of copy.applications.examples){
    const series=app.code[0]
    guides.add(app.guide)
    app.source=appPath(series,app.source)
    if(app.sources)for(const [role,path] of Object.entries(app.sources))app.sources[role]=appPath(series,path)
  }
  for(const path of guides)files.set(path,Buffer.from(guide(path,file(root,path).toString())))
  files.set('case-index.json',data(copy))
  return files
}

export async function library(author){
  const files=materials()
  for(const series of Object.keys(index.applications.bySeries)){
    for(const [name,bytes] of await application(series,author))files.set(site(series)+'/'+name,bytes)
  }
  return files
}
