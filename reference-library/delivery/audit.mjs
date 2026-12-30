import assert from 'node:assert/strict'
import {posix} from 'node:path'
import {roster,lesson} from '../catalog.mjs'
import {auditResources} from './resources.mjs'
import {sha} from './files.mjs'

export const manifest=files=>Buffer.from([...files.keys()].sort().map(p=>sha(files.get(p))+'  '+p+'\n').join(''))

export function readKit(files){
  const keys=new Set()
  for(const name of files.keys()){
    const k=name.toLowerCase()
    assert(!keys.has(k)&&/^[\w.-]+(?:\/[\w.-]+)*$/.test(name)&&
      !name.split('/').some(p=>p.endsWith('.')),'E_PATH '+name)
    keys.add(k)
  }
  const required=new Set()
  const get=name=>{
    assert(files.has(name),'E_MISSING '+name)
    required.add(name)
    return files.get(name)
  }
  const read=name=>get(name).toString()
  const json=name=>JSON.parse(read(name))
  const lib='reference-library/'
  const index=json(lib+'case-index.json')
  const rows=roster(index)
  for(const name of ['README.md','AGENTS.md',lib+'README.md',lib+index.capabilityGuide,lib+index.variantGuide])get(name)
  const registry=json('author/runtime/contracts/registry.json')
  const ids=registry.map(c=>c.id+'@'+c.version)
  assert.deepEqual(Object.keys(index.byCapability).sort(),ids.sort(),'E_CAPABILITY')
  const coverage=new Map()
  for(const e of rows.values()){
    get(lib+e.guide)
    for(let r=1;r<e.revision;r++){
      const history=lib+e.id+'/revisions/'+r+'/'
      const level=json(history+'example/level.json')
      assert.deepEqual([level.id,level.revision,level.seed],[e.id,r,e.seed])
      get(history+'example/layout.json')
      for(const v of ['solution','acceptance']){
        const test=json(history+'verification/'+v+'.json')
        assert.deepEqual([test.levelId,test.revision,test.seed],[e.id,r,e.seed])
      }
    }
    const {level}=lesson(e,p=>json(lib+p))
    const solution=json(lib+e.verification.solution),cases=json(lib+e.verification.cases)
    for(const r of [solution,cases])assert.deepEqual([r.levelId,r.revision,r.seed],[e.id,e.revision,e.seed])
    for(const cap of (e.base?[e.to]:e.capabilities)){
      if(!coverage.has(cap))coverage.set(cap,[])
      coverage.get(cap).push(e.code)
    }
    if(e.base)assert.equal(level.objects.find(o=>o.id===e.object)?.prefab,e.to,'E_VARIANT '+e.code)
    for(const t of e.teaching??[]){
      for(const path of t.paths)assert.notEqual(path.slice(1).split('/').reduce((node,p)=>node?.[p],level),undefined,'E_POINTER '+path)
      for(const id of t.cases)assert(cases.cases.some(c=>c.id===id),'E_CASE '+id)
    }
  }
  for(const id of ids)assert.deepEqual(index.byCapability[id],coverage.get(id),'E_COVERAGE '+id)
  const apps=index.applications.examples
  const imports=new Set()
  function follow(base,name){
    assert(name.startsWith(base)&&/^(?:browser-[\w-]+|code\/[\w/-]+)\.js$/.test(name.slice(base.length)),'E_ESCAPE '+name)
    if(imports.has(name))return
    imports.add(name)
    const js=read(name)
    for(const [,url] of js.matchAll(/^import\s+(?:[^;\n]*?\s+from\s+)?["']([^"']+)["']/gm)){
      assert(/^\.{1,2}\//.test(url),'E_IMPORT '+url)
      follow(base,posix.join(posix.dirname(name),url))
    }
  }
  for(const app of apps){
    get(lib+app.guide)
  }
  for(const [s,info] of Object.entries(index.applications.bySeries)){
    get(lib+info.guide)
    get(lib+info.checks)
    const base=lib+s.toLowerCase()+'-series/demo/'
    const data=json(base+'lessons.json')
    get(base+'start.mjs')
    get(base+'player.css')
    const html=read(base+'index.html')
    const entry='code/'+s.toLowerCase()+'-series/app.js'
    assert(html.includes('src="./'+entry+'"'),'E_ENTRY '+base)
    follow(base,base+entry)
    const group=apps.filter(e=>e.code.startsWith(s))
    assert.deepEqual(Object.keys(data.games),group.map(a=>a.code.toLowerCase()))
    for(const {code,source,sources} of group){
      for(const p of [source,...Object.values(sources??{})]){
        assert((lib+p).startsWith(base)&&imports.has(lib+p),'E_SOURCE '+p)
      }
      if(code==='C3')for(const track of ['intro','sample','weather','story','science','letter']){
        assert(get(base+'programs/'+track+'.mp3').length>0,'E_MEDIA '+track)
      }
      const e=rows.get(code),game=data.games[code.toLowerCase()]
      assert.deepEqual(game.level,json(lib+e.level))
      const {assets,...layout}=game.art
      assert.deepEqual(layout,json(lib+e.layout))
      for(const a of assets)assert.equal(sha(get(base+'models/'+a.sha256+'.glb')),a.sha256)
    }
    for(const n of data.licenses)get(base+'licenses/'+n+'.txt')
  }
  const art=auditResources(get)
  // A link in a document does not authorize a payload. Reject unattached
  // files before reading documentation. The nested kit has its own manifest.
  for(const path of files.keys()){
    assert(path.startsWith('author/')||required.has(path),'E_UNLISTED '+path)
  }
  const slug=s=>s.trim().toLowerCase().replace(/[^\p{L}\p{N} _-]/gu,'').replaceAll(' ','-')
  for(const [path,b] of files){
    if(path.startsWith('author/')||!/\.(?:md|m?js|css|html|json)$/.test(path))continue
    const body=b.toString()
    assert(!/(?:\.\.\/)+(?:workshop|production|art-review|qa)\/|[A-Z]:[\\/]AI项目|[\\/]node_modules[\\/]|sourceMappingURL=|__AUTHOR_KIT__|WORKSHOP_APPROVED_|BEGIN [A-Z ]*PRIVATE KEY/i.test(body),'E_INTERNAL '+path)
    const at=posix.dirname(path)
    if(path.endsWith('.md'))for(const [,url] of body.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)){
      if(/^https?:/.test(url))continue
      const [file,anchor]=url.split('#')
      const target=file?posix.join(at,file):path
      get(target)
      if(anchor&&target.endsWith('.md'))assert([...read(target).matchAll(/^#+ +(.+)$/gm)].some(([,title])=>slug(title)===anchor),'E_ANCHOR '+path+' '+url)
    }
    if(path.endsWith('.html'))for(const [,attr,url] of body.matchAll(/(src|href)="([^"]+)"/g)){
      if(attr==='href'&&/^data:(?:image\/svg\+xml)?,/.test(url))continue
      get(posix.join(at,url))
    }
  }
  return {primary:index.examples.length,supplements:index.supplements.length,capabilities:coverage.size,applications:apps.length,art}
}
