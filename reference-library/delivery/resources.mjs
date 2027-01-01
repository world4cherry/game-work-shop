// Engineering only. Match against the assembled author inventory. Never infer
// installation from the old workbook's "本地状态", a name, or a joint count.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createRequire} from 'node:module'
import {join,resolve} from 'node:path'
import {root} from '../catalog.mjs'
import {additions} from '../../art-review/author/edition.mjs'
import {file,sha} from './files.mjs'
import {attachFiles,verifyPins} from './intake.mjs'
import {books as sources,registry,label} from './sources.mjs'

const folder=join(root,'art-resources')
const workshop=resolve(root,'../workshop')
const {require:load}=createRequire(join(workshop,'package.json'))('tsx/cjs/api')
const {queryParts,partRecord}=load(join(workshop,'contracts/parts.ts'),import.meta.url)
const prefix='art-resources/'
const inventory='author/runtime/catalog/assets.json'
const reader=join(import.meta.dirname,'read-catalogs.py')

export function workbookFiles(){
  const files=new Map()
  for(const src of sources){
    assert(/^[a-z0-9-]+$/.test(src.id)&&src.file===src.id+'/catalog.xls'&&!files.has(src.file),'E_ART_SOURCE')
    const bytes=file(folder,src.file)
    assert.equal(sha(bytes),src.sha256,'E_XLS_DIGEST '+src.id)
    files.set(src.file,bytes)
  }
  return files
}

export function installedParts(record){
  assert(['verified','pending'].includes(record.status),'E_ART_PARTS '+record.asset)
  return record.parts.map(({partId,tags,status,access,supports})=>({
    partId,tags,status,access,
    actions:record.status==='verified'&&status==='verified'&&access==='drive'
      ?supports.filter(id=>record.installed.includes(id)):[]
  }))
}

export function classify(row,asset){
  if(!['CC0-1.0','CC BY 4.0','Apache 2.0'].includes(row.license)){
    assert(!asset,'E_ART_LICENSE '+row.id)
    return 'review'
  }
  if(asset)return 'installed'
  return row.format.split('、').includes('GLB')?'external-glb':'convert'
}

// Link only a registered inventory strategy to an installed identity.
export function connect(rows,assets,registered=registry){
  const available=new Set(assets)
  const indexes={digest:new Map(),page:new Map()}
  for(const asset of assets){
    for(const [key,value] of [['digest',asset.sha256],['page',asset.source]]){
      // A source page may carry multiple individually hashed parts.
      indexes[key].set(value,indexes[key].has(value)?null:asset)
    }
  }
  const seen=new Set()
  const items=rows.map(row=>{
    const profile=registered.get(row.source)
    assert(profile,'E_ART_SOURCE '+row.source)
    const {match}=profile
    const key=match==='digest'?row.modelSha256:match==='page'?row.sourceUrl:null
    const asset=key?indexes[match].get(key):undefined
    assert(!seen.has(key),'E_ART_AMBIGUOUS '+row.id)
    assert(asset!==null&&(!asset||available.has(asset)),'E_ART_DUPLICATE '+row.id)
    if(key)seen.add(key)
    const status=classify(row,asset)
    if(!asset)return {...row,status,builtIn:null}
    const {id,bytes,sha256,style,tags,roles}=asset
    assert(asset.source===row.sourceUrl&&
      label(asset.license)===row.license&&
      (match==='digest'?row.sourceBytes===bytes:asset.source.endsWith('/'+row.directory)),
      'E_ART_IDENTITY '+row.id)
    available.delete(asset)
    // The research runtime only knows its own licensed set. The release
    // bundles the additional approved whole objects into both author players.
    // Never infer parts for an uncalibrated import, even with upstream joints.
    const extra=additions.find(a=>a.id===id)
    if(extra)assert.deepEqual(asset,extra,'E_ART_SOURCE '+id)
    const record=extra&&!partRecord(id)?{status:'pending',parts:[]}:queryParts(assets,id)
    const builtIn={id,bytes,sha256,style,tags,roles,partStatus:record.status,parts:installedParts(record)}
    return {...row,status,builtIn}
  })
  assert.equal(available.size,0,'E_ART_UNMATCHED '+[...available.values()].slice(0,3).map(a=>a.id))
  return items
}

export function catalogBytes(assets){
  const rows=JSON.parse(execFileSync(process.env.WORKSHOP_PYTHON||'python',
    ['-I','-B','-X','utf8',reader],{maxBuffer:64*1024*1024}))
  const items=attachFiles(connect(rows,assets))
  // One line per item also permits streaming text searches without a new CLI.
  const lines=items.map(item=>JSON.stringify(item)).join(',\n')
  const catalog='{\n"sources":'+JSON.stringify(sources)+',\n"items":[\n'+lines+'\n]}\n'
  return Buffer.from(catalog)
}

export function resources(files){
  const inputs=workbookFiles()
  const catalog=catalogBytes(JSON.parse(files.get(inventory)).assets)
  verifyPins(catalog)
  inputs.set('catalog.json',catalog)
  inputs.set('README.md',file(folder,'README.md'))
  for(const [key,value] of inputs)files.set(prefix+key,value)
}

export function auditResources(get){
  get(prefix+'README.md')
  const catalog=get(prefix+'catalog.json')
  verifyPins(catalog)
  const {sources:actual,items}=JSON.parse(catalog)
  assert.deepEqual(actual,sources,'E_ART_SOURCES')
  const {assets}=JSON.parse(get(inventory))
  const rows=items.map(({builtIn,status,intake,...row})=>row)
  assert.deepEqual(items,attachFiles(connect(rows,assets)),'E_ART_INVENTORY')
  let n=0
  const counts={installed:0,'external-glb':0,convert:0,review:0}
  for(const src of sources){
    assert.equal(sha(get(prefix+src.file)),src.sha256,'E_XLS_DIGEST '+src.id)
    for(let i=1;i<=src.count;i++){
      const row=items[n++]
      assert(row.source===src.id&&row.id===src.prefix+'-'+String(i).padStart(4,'0')&&
        row.row===i+1&&row.name&&row.category&&row.sourceBytes>0,'E_ART_ROW '+row.id)
      counts[row.status]++
    }
  }
  assert.equal(n,items.length,'E_ART_COUNT')
  return {sources:sources.length,items:n,...counts}
}
