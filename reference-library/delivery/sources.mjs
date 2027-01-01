// Issuer-side registration only. No adapter, host or licence is selected by
// a workbook field or by the author. A new standard book is search-only.
import assert from 'node:assert/strict'
import {resolve} from 'node:path'
import {file} from './files.mjs'

const folder=resolve(import.meta.dirname,'../art-resources')
export const books=JSON.parse(file(folder,'sources.json'))
export const profiles=JSON.parse(file(folder,'profiles.json'))
const destinations=JSON.parse(file(resolve(folder,'../../workshop/tools/project-assets'),'origins.json'))
const formats=['standard','measured']
const methods=['catalog','workbook','manifest','review']
const fields=['template','match','style','intake','path','folder','license','author','declaration']
const segment=/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/
export const terms={
  'CC0-1.0':'https://creativecommons.org/publicdomain/zero/1.0/',
  'CC-BY-4.0':'https://creativecommons.org/licenses/by/4.0/'
}
export const label=code=>code==='CC-BY-4.0'?'CC BY 4.0':code

export function register(sources,settings){
  const result=new Map(),prefixes=new Set()
  for(const book of sources){
    const {id,prefix,upstream}=book
    assert(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)&&book.file===id+'/catalog.xls'&&!result.has(id)&&
      /^[A-Z][A-Z0-9]{1,7}$/.test(prefix)&&!prefixes.has(prefix)&&Number.isSafeInteger(book.count)&&
      book.count>0&&book.count<=65535&&/^[0-9a-f]{64}$/.test(book.sha256),'E_ART_SOURCE '+id)
    prefixes.add(prefix)
    const supplied=Object.hasOwn(settings,id)?settings[id]:{}
    const p={template:'standard',match:'none',style:'unclassified',intake:'catalog',...supplied}
    assert(supplied&&Object.keys(supplied).every(k=>fields.includes(k))&&formats.includes(p.template)&&
      ['none','page','digest'].includes(p.match)&&['cozy','realistic','unclassified'].includes(p.style)&&
      methods.includes(p.intake),'E_ART_PROFILE '+id)
    const url=new URL(upstream)
    assert(url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&!url.search&&!url.hash&&
      (p.template==='measured'?upstream===url.origin:/^https:\/\/huggingface\.co\/datasets\/[\w.-]+\/[\w.-]+\/tree\/[a-f0-9]{40}$/.test(upstream)),
      'E_ART_UPSTREAM '+id)
    assert(p.match==='none'||p.match===(p.template==='measured'?'digest':'page'),'E_ART_MATCH '+id)
    if(p.intake==='manifest'||p.intake==='review'){
      assert(p.template==='standard'&&segment.test(p.declaration??'')&&
        (p.intake==='review'?segment.test(p.folder??''):typeof p.path==='string'&&p.path.endsWith('.glb')&&
          p.path.split('/').every(s=>s==='{directory}'||segment.test(s))),'E_ART_PATH '+id)
    }
    if(p.intake==='workbook')assert(p.template==='measured'&&p.declaration===url.origin+'/license/','E_ART_PAGE '+id)
    if(p.intake==='workbook'||p.intake==='manifest'){
      assert(Object.hasOwn(destinations,url.hostname)&&typeof p.author==='string'&&p.author.trim()&&
        Object.hasOwn(terms,p.license),'E_ART_PERMISSION '+id)
    }else assert(p.author===undefined&&p.license===undefined,'E_ART_UNREVIEWED '+id)
    result.set(id,{book,...p})
  }
  assert(Object.keys(settings).every(id=>result.has(id)),'E_ART_ORPHAN_PROFILE')
  return result
}

export const registry=register(books,profiles)
