// Offline, issuer-side join. A searchable row is not a download permission.
import assert from 'node:assert/strict'
import {resolve} from 'node:path'
import {file,sha} from './files.mjs'
import {registry,label,terms} from './sources.mjs'
import {objectProof,projectIdentity} from '../../workshop/tools/project-assets/identity.ts'
import {legacy,promoted} from '../../art-review/author/edition.mjs'
import {recipeFor} from '../../workshop/tools/project-assets/recipes.ts'

const folder=resolve(import.meta.dirname,'../art-resources')
const retired=new Map(legacy.map(a=>[a.sha256,a]))
// A re-saved workbook changes the outer catalogue digest. A promotion
// retains its per-object evidence, including the original source revision.
function priorIdentity(row,registered){
  const prior=projectIdentity(row,promoted)
  if(prior===row)return row
  return {...prior,intake:{...prior.intake,workbook:registered.get(row.source).book.sha256}}
}
const inventory=JSON.parse(file(folder,'glb-files.json'))
const hash=/^[a-f0-9]{64}$/
const rawLimit=64*1024*1024,limit=12_000_000
const segment=/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/

function direct(row,p,data,conflicts){
  const {id}=row,base=p.book.upstream
  const slug=row.downloadUrl.split('/').at(-2)
  assert(!row.parent&&hash.test(row.modelSha256)&&Number.isSafeInteger(row.sourceBytes)&&
    row.sourceBytes>0&&row.sourceBytes<=limit&&/^[a-z0-9-]+$/.test(slug)&&
    row.downloadUrl===base+'/dl/'+slug+'/'+slug+'.glb'&&row.sourceUrl.startsWith(base+'/'),'E_DIRECT '+id)
  const observed=data.conflicts[id]
  if(observed)assert(conflicts.delete(id)&&Number.isSafeInteger(observed.bytes)&&observed.bytes>0&&
    hash.test(observed.sha256)&&observed.sha256!==row.modelSha256,'E_CONFLICT '+id)
  return {workbook:p.book.sha256,bytes:row.sourceBytes,sha256:row.modelSha256,reference:'workbook',
    route:observed?'source-changed':'exact-match',...(observed?{observed}:{})}
}

function fromFile(row,p,data,remaining){
  const {id}=row,{book}=p
  const origin=data.origins[book.prefix],base=book.upstream.replace('/tree/','/resolve/')
  assert(remaining.delete(id)&&origin&&base==='https://huggingface.co/datasets/'+origin,'E_UPSTREAM '+id)
  const [path,bytes,sha256]=data.files[id]
  assert(path.split('/').every(s=>segment.test(s))&&path.endsWith('.glb')&&
    row.downloadUrl===base+'/'+path+'?download=true'&&row.sourceUrl.startsWith(book.upstream+'/')&&
    Number.isSafeInteger(bytes)&&bytes>0&&(sha256===null||hash.test(sha256)),'E_FILE '+id)
  if(p.intake==='review')assert(path.startsWith(p.folder+'/'),'E_FOLDER '+id)
  else assert(segment.test(row.directory)&&path===p.path.replaceAll('{directory}',row.directory)&&
    row.sourceUrl===book.upstream+'/'+path.slice(0,path.lastIndexOf('/')),'E_FILE_PATH '+id)
  return {workbook:book.sha256,bytes,sha256,reference:sha256?'lfs':'git-without-sha256',
    revision:origin.split('/').at(-1)}
}

function routeFor(id,info,data,recipes){
  const {bytes,sha256}=info,reduced=data.reduced[id]
  if(reduced)assert(recipes.delete(id)&&sha256&&recipeFor(reduced.recipe)&&reduced.inputSha256===sha256&&
    bytes>limit&&bytes<=rawLimit&&Number.isSafeInteger(reduced.bytes)&&reduced.bytes>0&&reduced.bytes<=limit&&
    hash.test(reduced.sha256),'E_RECIPE '+id)
  return !sha256?'digest-review':bytes<=limit?'original':bytes>rawLimit?'source-limit':reduced?'optimize':'needs-optimization'
}

export function attachFiles(items,registered=registry,data=inventory){
  const remaining=new Set(Object.keys(data.files)),recipes=new Set(Object.keys(data.reduced))
  const conflicts=new Set(Object.keys(data.conflicts)),origins=new Set(Object.keys(data.origins))
  const seen=new Set()
  function classify(row){
    const p=registered.get(row.source),{id}=row
    assert(p&&id.startsWith(p.book.prefix+'-')&&row.builtIn===null,'E_INTAKE '+id)
    const {book,license,author}=p
    const archived=retired.get(row.modelSha256)
    if(archived){
      assert(p.match==='digest'&&archived.source===row.sourceUrl&&archived.bytes===row.sourceBytes&&
        archived.license===row.license,'E_ARCHIVE '+id)
      // The old local conversions (including extracted parts) are not
      // necessarily the original GLB at the upstream download link.
      return {workbook:book.sha256,route:'catalog-only'}
    }
    if(p.intake==='catalog')return {workbook:book.sha256,route:'catalog-only'}
    const exact=p.intake==='workbook'
    const info=exact?direct(row,p,data,conflicts):fromFile(row,p,data,remaining)
    if(!exact)origins.delete(book.prefix)
    const declaration=exact?p.declaration:book.upstream.replace('/tree/','/blob/')+'/'+p.declaration
    if(p.intake==='review')return {...info,route:'license-review',declaration}
    assert(row.license===label(license),'E_LICENSE '+id)
    const route=exact?info.route:routeFor(id,info,data,recipes)
    return {...info,route,author,license,terms:terms[license],declaration,
      ...(route==='optimize'?{reduced:data.reduced[id]}:{})}
  }
  const result=items.map(row=>{
    assert(!seen.has(row.id),'E_ART_DUPLICATE '+row.id)
    seen.add(row.id)
    if(row.status==='installed'&&registered.get(row.source)?.intake==='manifest'){
      const prior=priorIdentity(row,registered)
      assert(prior!==row,'E_PROMOTION '+row.id)
      assert.deepEqual(classify(prior),prior.intake,'E_PROMOTION_SOURCE '+row.id)
    }
    return row.status==='external-glb'?{...row,intake:classify(row)}:row
  })
  assert(data.schemaVersion===1&&!remaining.size&&!recipes.size&&!conflicts.size&&!origins.size,'E_ORPHAN_GLBS')
  return result
}

// Only reviewed entries are compiled. A changed book affects the catalogue
// digest, not every proof in that book. The build cannot grant new approvals.
export function pinProposal(bytes,registered=registry){
  const entries={}
  for(const item of JSON.parse(bytes).items){
    const row=priorIdentity(item,registered)
    const info=row.intake
    if(!info||!['original','exact-match','optimize'].includes(info.route))continue
    const model=info.reduced??info,p=registered.get(row.source)
    assert(p&&info.workbook===p.book.sha256&&p.license===info.license&&!Object.hasOwn(entries,row.id),'E_PROJECT_ID '+row.id)
    entries[row.id]={record:sha(JSON.stringify(objectProof(row))),sha256:model.sha256,bytes:model.bytes,
      license:info.license,style:p.style}
  }
  return {catalog:sha(bytes),entries}
}
export function verifyPins(bytes){
  const actual=JSON.parse(file(resolve(import.meta.dirname,'../../workshop/tools/project-assets'),'pins.json'))
  assert.deepEqual(actual,pinProposal(bytes),'E_PROJECT_PINS review the catalogue and file identities before packaging')
}
