import {basename,dirname,join,resolve} from 'node:path'
import {existsSync,lstatSync,readFileSync,realpathSync} from 'node:fs'
import {isDeepStrictEqual} from 'node:util'
import {digest} from '../intake-assets'
import {checkModelSize,inputLimit,inspectGlb,modelLimit} from './glb'
import {recipeFor} from './recipes'
import pins from './pins.json'
import legacy from './compatibility.json'
import {objectProof} from './identity'

export type Proof={
  id:string,source:string,name:string,category:string,subcategory?:string,directory?:string,pack?:string,
  downloadUrl:string,sourceUrl:string,status:'external-glb',builtIn:null,
  intake:{route:'original'|'exact-match'|'optimize',sha256:string,bytes:number,license:string,author:string,
    declaration:string,terms:string,workbook?:string,revision?:string,
    reduced?:{recipe:string,inputSha256:string,sha256:string,bytes:number}}
}
type Pin={record:string,sha256:string,bytes:number,license:string,style:string}
type Identity={id:string,sha256:string,bytes:number,license:string,parts?:unknown}
export const assetId=(id:string)=>'project/'+id.toLowerCase()+'@1'
export function pin(id:string):Pin{
  if(!Object.hasOwn(pins.entries,id))throw Error('E_APPROVAL 未登记的项目资源 '+id)
  return pins.entries[id as keyof typeof pins.entries]
}
export function checkRow(row:Proof){
  const expected=pin(row.id)
  // A legacy proof includes its original workbook digest. Never accept a
  // self-declared old book, nor use compatibility to override current approval.
  if((Object.hasOwn(row.intake,'workbook')&&(!Object.hasOwn(legacy.workbooks,row.source)||
      row.intake.workbook!==legacy.workbooks[row.source as keyof typeof legacy.workbooks]))||
      digest(JSON.stringify(objectProof(row)))!==expected.record)throw Error('E_PROOF '+row.id)
  const info=row.intake,result=info.reduced??info
  checkModelSize(result.bytes,row.id)
  if(row.status!=='external-glb'||row.builtIn!==null||info.license!==expected.license||
    info.bytes>inputLimit||result.bytes!==expected.bytes||result.sha256!==expected.sha256||
    (info.reduced&&info.reduced.inputSha256!==info.sha256))
    throw Error('E_PROOF '+row.id+' 文件与发行记录不符')
  return expected
}

export function directory(path:string){
  if(!lstatSync(path).isDirectory()||realpathSync.native(path)!==resolve(path))throw Error('E_PATH '+path)
  return path
}
export function regular(path:string,limit:number,expected?:string){
  const stat=lstatSync(path,{throwIfNoEntry:false})
  if(!stat)throw Error('E_MISSING '+path)
  if(!stat.isFile()||stat.nlink!==1||realpathSync.native(path)!==resolve(path)||stat.size>limit)throw Error('E_PATH '+path)
  const b=readFileSync(path)
  if(b.length!==stat.size||expected&&digest(b)!==expected)throw Error('E_HASH '+basename(path))
  return b
}
export const fileFor=(work:string,hash:string)=>join(work,'assets','objects',hash+'.glb')
export const proofFor=(work:string,hash:string)=>join(work,'assets','proofs',hash+'.json')
export const lockFor=(work:string,rev:number)=>join(work,'assets','locks',rev+'.json')
// Preserve historical locks byte for byte. The former monolithic executable
// is recognized only for separately reviewed original proof digests.
const processorHashes=new Map<string,string>()
function processing(row:Proof,record:string){
  if(!row.intake.reduced)return undefined
  const {recipe}=row.intake.reduced
  const file=recipeFor(recipe).module
  if(row.intake.workbook){
    if(!Object.hasOwn(legacy.processors,record))throw Error('E_LOCK 未核定的旧减量记录 '+row.id)
    return {recipe,processorSha256:legacy.processors[record as keyof typeof legacy.processors]}
  }
  if(!processorHashes.has(file))processorHashes.set(file,digest(regular(join(import.meta.dirname,file),1024*1024)))
  return {recipe,processorSha256:processorHashes.get(file)!}
}
export function reference(row:Proof){
  const {sha256}=checkRow(row)
  const record=digest(JSON.stringify(row))
  const reduction=processing(row,record)
  return {id:row.id,asset:assetId(row.id),record,original:row.intake.sha256,sha256,
    use:'whole-object',...(reduction?{reduction}:{})}
}
export function lockText(id:string,revision:number,assets:ReturnType<typeof reference>[]){
  return JSON.stringify({schemaVersion:1,id,revision,assets},null,2)+'\n'
}

// Keep author work bounded independently of the player budget. The GLB size
// says little about the GPU cost of a large, nearly uniform PNG.
export function allowSize(used:{bytes:number,pixels:number},source:number,pixels:number){
  const sum={bytes:used.bytes+source,pixels:used.pixels+pixels}
  if(sum.bytes>384*1024*1024||sum.pixels>128*1024*1024)throw Error('E_LIMIT 本修订项目模型超出原件或解码像素总量')
  return sum
}
export const pixelCount=(maps:{width:number,height:number}[])=>maps.reduce((n,m)=>n+m.width*m.height,0)

export function describe(row:Proof,bytes:Buffer){
  const approved=checkRow(row)
  if(bytes.length!==approved.bytes||digest(bytes)!==approved.sha256)throw Error('E_HASH '+row.id)
  const {metrics}=inspectGlb(bytes,row.id)
  const info=row.intake
  const conversion=info.reduced?.recipe??'original'
  const changes=info.reduced?recipeFor(info.reduced.recipe).changes:
    '原件未修改。只展示整物初始姿态。'
  const {size,center,triangles}=metrics
  const tags=[row.id,row.name,row.name.replace(/\s+\d+$/,''),row.category,row.subcategory,row.directory,row.pack]
  const entry={
    id:assetId(row.id),version:1,pack:row.source,style:approved.style,
    tags:[...new Set(tags.filter((s):s is string=>!!s))],roles:['prop','decoration'],
    size,center,triangles,suggestedCollider:'box',suggestedPivot:'base',units:'gltf metres; verify physical scale',
    source:row.sourceUrl,author:info.author,original:row.downloadUrl,inputHash:info.sha256,
    sha256:approved.sha256,bytes:approved.bytes,license:approved.license,
    proof:'project',proofHash:digest(JSON.stringify(row)),conversion,
    notice:info.author+' · '+row.name+' ('+row.id+')',terms:info.terms,revision:info.revision??info.sha256,changes
  }
  return {entry,metrics}
}

// No catalogue edits or environment overrides. A lock can only select a
// release-pinned proof and its exact runtime bytes for this revision.
export function projectAssets(work:string,id:string,revision:number){
  const lock=lockFor(work,revision)
  type Ref=ReturnType<typeof reference>
  const assets:Ref[]=[]
  const entries:ReturnType<typeof describe>['entry'][]=[]
  let lockHash:string|undefined,used={bytes:0,pixels:0}
  if(existsSync(lock)){
    if(basename(work)!==id||basename(dirname(work))!=='projects'||!Number.isSafeInteger(revision)||revision<1)
      throw Error('E_PROJECT '+id)
    const raw=regular(lock,128*1024)
    const data=JSON.parse(raw.toString())
    const seen=new Set<string>()
    if(!Array.isArray(data?.assets)||!data.assets.length||data.assets.length>80)throw Error('E_LOCK '+id)
    for(const item of data.assets){
      const key=item?.id
      if(typeof key!=='string'||seen.has(key))throw Error('E_LOCK 重复或非法编号')
      seen.add(key)
      const expected=pin(key)
      if(typeof item.record!=='string'||!/^[a-f0-9]{64}$/.test(item.record))throw Error('E_LOCK '+key)
      const proof:Proof=JSON.parse(regular(proofFor(work,item.record),128*1024,item.record).toString())
      if(proof?.id!==key||!isDeepStrictEqual(item,reference(proof)))throw Error('E_LOCK '+key)
      const info=proof.intake
      allowSize(used,info.bytes,0)
      const source=regular(fileFor(work,info.sha256),inputLimit,info.sha256)
      if(source.length!==info.bytes)throw Error('E_HASH '+key)
      const result=info.reduced?regular(fileFor(work,expected.sha256),modelLimit,expected.sha256):source
      const {entry,metrics}=describe(proof,result)
      used=allowSize(used,info.bytes,pixelCount(metrics.maps))
      entries.push(entry)
      assets.push(item)
    }
    if(raw.toString()!==lockText(id,revision,assets))throw Error('E_LOCK '+id+'@'+revision)
    lockHash=digest(raw)
  }
  function verify(asset:Identity){
    const row=entries.find(e=>e.id===asset.id)
    if(!row||asset.parts!==undefined||asset.sha256!==row.sha256||asset.bytes!==row.bytes||asset.license!==row.license)
      throw Error('E_ASSET 未核验的项目模型或部件 '+asset.id)
    return row
  }
  return {entries,assets,lockHash,verify,used}
}
export type ProjectAssets=ReturnType<typeof projectAssets>
