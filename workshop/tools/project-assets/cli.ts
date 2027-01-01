import {existsSync,mkdirSync,mkdtempSync,renameSync,writeFileSync,unlinkSync,rmdirSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {parseArgs} from 'node:util'
import {searchAssets} from '../../contracts/asset-discovery'
import {approvedCatalog,digest} from '../intake-assets'
import {acquire,verifyBytes} from './acquire'
import {inputLimit,optimize} from './glb'
import {allowSize,assetId,checkRow,describe,directory,fileFor,lockFor,lockText,pixelCount,projectAssets,proofFor,reference,regular,type Proof} from './project'
import pins from './pins.json'
import {objectProof,projectIdentity} from './identity'
import authorPins from '../author-pins.json'
import {recipeFor} from './recipes'
import {matches,workshopOrder} from './ranking'
export {projectAssets,lockFor,lockText,fileFor} from './project'
export {approvedCatalog}

const reasons:Record<string,string>={
  'catalog-only':'仅供选材，尚未核定单件来源，不能下载。',
  installed:'已安装，用内置 ID 核对部件。',
  convert:'需转换并核对依赖，当前不支持直接加入。',
  review:'许可待核实，禁止下载。',
  'license-review':'需分开核实原件和转换授权，当前不放行。',
  'digest-review':'缺单件 SHA-256，不能自行赋权。',
  'source-changed':'实取原件与工作簿不一致，需重新审查。',
  'source-limit':'原件超出 64 MiB 处理范围。',
  'needs-optimization':'单件超限，尚无核定的减量成品。',
  optimize:'原件超限，可显式 --optimize 使用登记的减量版本。',
  original:'原件可尝试加入。下载后仍需核对内容和画面。',
  'exact-match':'须与工作簿的模型字节完全一致，上游可能返回未处理的原件。'
}
type Item=Omit<Proof,'intake'|'status'|'builtIn'>&{status:string,intake?:Proof['intake'],builtIn?:{
  id:string,bytes:number,sha256:string,style:string,tags:string[],parts:{partId:string,tags:string[],actions:string[]}[]
}|null,format:string,license:string,sourceBytes:number,modelSha256?:string,jointCount?:number,actionHints?:string,suggestedUse?:string}
function catalog(root:string,path:string):Item[]{
  if(resolve(path,'author')!==root||!existsSync(resolve(path,'art-resources/catalog.json')))
    throw Error('E_WORKSHOP 需要同版完整工坊的 author 目录和 --workshop ..。单独作者工具只带已安装目录。')
  directory(root)
  directory(resolve(path,'art-resources'))
  const data=regular(resolve(path,'art-resources/catalog.json'),64*1024*1024,pins.catalog)
  return JSON.parse(data.toString()).items
}

export function query(root:string,args:string[],project?:{work:string,id:string,revision:number}){
  const {values:v,positionals}=parseArgs({args,allowPositionals:true,options:{
    workshop:{type:'string'},project:{type:'string'},action:{type:'string'},drivable:{type:'boolean'},page:{type:'string'}
  }})
  const page=Number(v.page??1),term=positionals[0]?.trim()??''
  if(positionals.length>1||(!term&&!v.action&&!v.drivable)||!!v.project===!!v.workshop||
    (v.project&&(!project||v.project!==project.id+'@'+project.revision))||
    !Number.isSafeInteger(page)||page<1||page>10000)throw Error('E_ARGS assets [关键词] --workshop .. 或 --project 项目@修订 [--page 1]')
  const builtin=approvedCatalog(join(root,'runtime/catalog'),project&&join(project.work,'data/models'))
  const native=searchAssets(builtin.entries,term,v)
  const mechanical=!!v.action||native.drivable
  if(native.code==='E_ACTION_UNAVAILABLE')throw Error(native.code+' '+native.reason)
  // The original command deliberately prints a 12-model sample. Reapply
  // the same per-model rules to smaller batches for the paged scopes only.
  const hits=[...native.results]
  if(native.matched-native.restricted>hits.length){
    const seen=new Set(hits.map(row=>row.id))
    for(let i=0;i<builtin.entries.length;i+=12){
      const batch=searchAssets(builtin.entries.slice(i,i+12),term,v)
      for(const row of batch.results)if(!seen.has(row.id))hits.push(row)
    }
  }
  const offset=(page-1)*12
  if(v.project&&project){
    const rows=projectAssets(project.work,project.id,project.revision).entries
    const added=mechanical?[]:rows.filter(a=>matches(term,[a.id,...a.tags,...a.roles]))
      .map(a=>({...a,state:'whole-object',parts:[],choose:{keywords:[a.id],exact:true}}))
    const selected=[...added,...hits]
    const pageRows=selected.slice(offset,offset+12)
    for(const match of pageRows){
      const restored=builtin.legacy.find(r=>r.id===match.id)
      if(restored)builtin.verify(restored)
    }
    return {scope:'project',key:v.project,matched:selected.length,projectMatches:added.length,
      builtInMatches:hits.length,page,results:pageRows,
      nextPage:offset+12<selected.length?page+1:null,next:'项目件只支持整物。按 nextPage 翻页。'}
  }
  if(!v.workshop)throw Error('E_ARGS --workshop')
  const all=catalog(root,v.workshop)
  // Look up model-level catalogue identifiers before querying actions. Never
  // transfer a sibling part's action to an unverified upstream hint.
  const installed=new Map(hits.map(r=>[r.id,r]))
  if(mechanical)for(const row of all){
    const model=row.builtIn
    if(!model||installed.has(model.id)||![row.id,row.name].some(n=>n.toLowerCase()===term.toLowerCase()))continue
    const hit=searchAssets(builtin.entries,model.id,v).results.find(r=>r.id===model.id)
    if(hit)installed.set(model.id,hit)
  }
  const candidates=all.filter(r=>{
    const look=r.builtIn?.style
    if(mechanical)return !!r.builtIn&&installed.has(r.builtIn.id)
    return !!r.builtIn&&installed.has(r.builtIn.id)||matches(term,[look??'',look==='realistic'?'写实':'',r.id,r.name,r.source,r.category,r.subcategory,r.pack,r.directory,r.actionHints,r.suggestedUse,
      r.builtIn?.id,...r.builtIn?.tags??[],...r.builtIn?.parts.flatMap(p=>[p.partId,...p.tags])??[]])
  })
  const selected=workshopOrder(candidates,term,r=>!!r.builtIn||Object.hasOwn(pins.entries,r.id))
  const counts:Record<string,number>={installed:0,'external-glb':0,convert:0,review:0}
  const sources=Object.fromEntries(all.map(r=>[r.source,0]))
  for(const r of selected){counts[r.status]++;sources[r.source]++}
  const archive=new Map(builtin.legacy.map(row=>[row.sha256,row]))
  const results=selected.slice(offset,offset+12).map(r=>{
    const f=r.intake,route=f?.route??r.status,b=r.builtIn
    const parts=(mechanical?installed.get(b!.id)!.parts:b?.parts??[]).filter(p=>p.actions.length)
    const permit=!b&&Object.hasOwn(pins.entries,r.id)
    const previous=archive.get(r.modelSha256??'')
    return {id:r.id,name:r.name,source:r.source,category:r.category,format:r.format,status:r.status,route,
      sourceUrl:r.sourceUrl,listedBytes:r.sourceBytes,fileBytes:f?.bytes??null,fileSha256:f?.sha256??null,
      runtimeBytes:b?.bytes??f?.reduced?.bytes??(permit?f?.bytes:null),asset:b?.id??null,
      license:r.license,licenseSource:f?.declaration??null,upstreamJointHints:r.jointCount??null,
      upstreamMotion:r.actionHints??null,wholeObject:b?'installed':permit?'verify-first':'unavailable',
      ...(f?.reduced?{recipe:f.reduced.recipe,change:recipeFor(f.reduced.recipe).summary}:{}),
      drivable:parts.map(({partId,actions})=>({partId,actions})),
      next:previous?'旧版模型 '+previous.id+'。复用原项目 data/models 或同版 optional-models，再按原 ID 组合。':reasons[route],
      ...(permit?{add:'node tools/level.mjs asset add GAME@1 '+r.id+' --workshop ..'+(f?.reduced?' --optimize':'')}:{}),
      ...(f&&!f.sha256?{missing:'SHA-256'}:{})}
  })
  return {scope:'workshop',term,inventory:all.length,matched:selected.length,counts,sources,page,results,
    nextPage:offset+12<selected.length?page+1:null,
    note:'listedBytes 是原表值，可包含整个目录。fileBytes 是单件参考值，runtimeBytes 是登记成品值。来源关节只供参考。asset 为空时不可直接写入布局。加入后用返回的项目 ID 复查实物效果。'}
}

type Target={root:string,work:string,id:string,revision:number}
function folder(path:string){
  if(!existsSync(path))mkdirSync(path)
  return directory(path)
}
function prior(path:string,sha:string,limit:number){
  return existsSync(path)?regular(path,limit,sha):undefined
}
function candidate(root:string,args:string[]){
  const {values,positionals}=parseArgs({args,allowPositionals:true,options:{
    workshop:{type:'string'},optimize:{type:'boolean'},offline:{type:'boolean'}
  }})
  if(positionals.length!==1||!values.workshop)throw Error('E_ARGS asset add GAME@1 编号 --workshop .. [--optimize] [--offline]')
  const id=positionals[0]
  const item=catalog(root,values.workshop).find(r=>r.id===id)
  if(!item)throw Error('E_UNKNOWN_ASSET '+id)
  const row=item.builtIn&&Object.hasOwn(pins.entries,id)?projectIdentity(item,JSON.parse(regular(
    join(root,'runtime/catalog/manifest.json'),8*1024*1024,authorPins['manifest.json']).toString()).records) as Item:item
  if(row.builtIn)throw Error('E_INSTALLED 请直接使用 '+row.builtIn.id)
  const f=row.intake,route=f?.route??row.status
  if(!f||!Object.hasOwn(pins.entries,id))throw Error('E_APPROVAL '+id+' '+route+' '+reasons[route])
  if(!!values.optimize!==!!f.reduced)
    throw Error((f.reduced?'E_BUDGET ':'E_RECIPE ')+id+' '+(f.reduced?reasons[route]:'请使用原件，不启用减量。'))
  const proof=objectProof(row as Proof)
  checkRow(proof)
  return {row:proof,offline:values.offline}
}

// Validate everything before publishing. The lock, installed last by
// atomic rename, is the only way a revision can see a new object.
export async function add(target:Target,args:string[]){
  const {root,work,id,revision}=target
  const {row,offline}=candidate(root,args)
  const ref=reference(row),info=row.intake,key=id+'@'+revision
  const old=projectAssets(work,id,revision)
  const match=old.entries.find(e=>e.id===ref.asset)
  if(match)return {key,asset:match.id,reused:true,downloadedBytes:0,sourceBytes:info.bytes,entry:match}
  const published=()=>existsSync(join(root,'output',id,String(revision)))
  if(published())throw Error('E_IMMUTABLE 已导出，请先 revise '+key)
  if(old.entries.length>=80)throw Error('E_LIMIT 项目模型已满')
  allowSize(old.used,info.bytes,0)
  const rawPath=fileFor(work,ref.original)
  const existing=prior(rawPath,ref.original,inputLimit)
  if(!existing&&offline)throw Error('E_OFFLINE 本项目无已核验的原件 '+row.id)
  const source=existing?{bytes:existing,retries:[]}:await acquire(row.downloadUrl,info.bytes,info.sha256)
  verifyBytes(source.bytes,info.bytes,info.sha256)
  const out=info.reduced?optimize(source.bytes,row.id,info.reduced.recipe):source.bytes
  if(info.reduced&&digest(out)!==info.reduced.sha256)
    throw Error('E_RECIPE 成品与登记版本不同，请核对 Node.js 和压缩库版本，禁止自行改摘要')
  const {entry,metrics}=describe(row,out)
  allowSize(old.used,info.bytes,pixelCount(metrics.maps))
  // A failed request, Ctrl+C during download or an interrupted conversion
  // leaves neither a writer guard nor a half-written file in the project.
  const base=folder(join(work,'assets'))
  const stage=mkdtempSync(join(base,'.staging-')),guard=join(base,'.write')
  const lock=lockFor(work,revision)
  const locks=lockText(id,revision,[...old.assets,ref])
  const incoming:[string,Buffer,string][]=[[rawPath,source.bytes,ref.original],
    [proofFor(work,ref.record),Buffer.from(JSON.stringify(row)),ref.record]]
  if(info.reduced)incoming.push([fileFor(work,ref.sha256),out,ref.sha256])
  const created:string[]=[]
  const pending=join(stage,'pending.json')
  const scratch=[pending,...incoming.map((_,i)=>join(stage,String(i)))]
  let writing=false
  try{
    writeFileSync(pending,locks,{flag:'wx'})
    for(const [i,[path,data,sha]] of incoming.entries()){
      if(prior(path,sha,inputLimit))continue
      writeFileSync(scratch[i+1],data,{flag:'wx'})
      regular(scratch[i+1],inputLimit,sha)
    }
    try{mkdirSync(guard);writing=true}catch{throw Error('E_BUSY 项目写入冲突或无写权限，请核对 assets/.write 后重试')}
    if((existsSync(lock)?digest(regular(lock,128*1024)):undefined)!==old.lockHash||published())throw Error('E_CHANGED '+key)
    for(const part of ['objects','proofs','locks'])folder(join(base,part))
    for(const [i,[path,,sha]] of incoming.entries()){
      if(prior(path,sha,inputLimit))continue
      renameSync(scratch[i+1],path)
      created.push(path)
      regular(path,inputLimit,sha)
    }
    if(published())throw Error('E_CHANGED '+key)
    renameSync(pending,lock)
    return {key,asset:assetId(row.id),reused:!!existing,retries:source.retries,sourceBytes:info.bytes,
      downloadedBytes:existing?0:source.bytes.length,entry,metrics,
      next:'只支持整物。核对比例、支点和拾取后写入 placements，重新 compose、cover、check。'}
  }catch(error){
    for(const path of created.reverse())unlinkSync(path)
    throw error
  }finally{
    if(writing)rmdirSync(guard)
    for(const file of scratch)if(existsSync(file))unlinkSync(file)
    rmdirSync(stage)
  }
}
