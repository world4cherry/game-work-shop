import {createHash} from 'node:crypto'
import {lstatSync,readFileSync,readdirSync,realpathSync} from 'node:fs'
import {resolve} from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import originalPins from './intake-pins.json'
import authorPins from './author-pins.json'
declare const __AUTHOR_KIT__:boolean
const authorEdition=typeof __AUTHOR_KIT__!=='undefined'&&__AUTHOR_KIT__
type ProofFile=keyof typeof authorPins

// Hashes belong to the approved catalogue version, outside the author's data.
// Pin the conversion records as well as the output bytes. The original Grab3D
// archives are not part of the offline package.
export const digest=(data:Buffer|string)=>createHash('sha256').update(data).digest('hex')
type Asset={id:string,sha256:string,license:string,bytes:number}
type RecordRow=Asset & {
  tags:string[],roles:string[],triangles:number,
  pack:string,style:string,conversion:string,version:number,inputHash:string,proof:ProofFile,source:string,original:string,
  size:number[],center:number[],units:string,suggestedCollider:string,author:string
}
type SimRecord=RecordRow & {
  slug?:string,revision:string,notice:string,changes:string,packageId:string,packageHash:string,
  files:{path:string,sha256:string,bytes:number}[],
  converter:{version:number,nodes:{node:string,name:string,usdBody:string,joint?:string,parent?:string,translation?:number[]}[]}
}
type SimProof={schemaVersion:number,license:string,terms:string,records:SimRecord[]}
const by='CC-BY-4.0',cc0='CC0-1.0',simPack='nvidia-simready'
const hashPattern=/^[0-9a-f]{64}$/
const simRoot='https://huggingface.co/datasets/nvidia/simready-assets/'
const simRevision='c87614185fef57102b9c9dc1d44b5fa7a2a5d844'
const radioId='nvidia-simready/appliance-radio-old-a01@1'
const physicsLayer='simready_usd/payloads/Physics/physics.usda'

function validHierarchy(nodes:SimRecord['converter']['nodes'],physics:boolean){
  if(!Array.isArray(nodes)||!nodes.length)return false
  const bodies=new Map(nodes.map(n=>[n.usdBody,n]))
  if(bodies.size!==nodes.length)return false
  const joints=new Set<string>()
  for(const [i,n] of nodes.entries()){
    if(n.node!=='/nodes/'+i||typeof n.name!=='string'||!n.name.trim()||
       !/^\/RootNode\/Geometry(?:\/[A-Za-z0-9_]+)+$/.test(n.usdBody))return false
    if(n.parent===undefined&&n.joint===undefined)continue
    if(!physics||!n.parent||!n.joint||!/^\/RootNode\/Joints(?:\/[A-Za-z0-9_]+)+$/.test(n.joint)||joints.has(n.joint))return false
    joints.add(n.joint)
    const chain=new Set([n.usdBody])
    let parent:string|undefined=n.parent
    while(parent){
      if(chain.has(parent)||!bodies.has(parent))return false
      chain.add(parent)
      parent=bodies.get(parent)!.parent
    }
  }
  return true
}

// The licence belongs to the pinned source and revision, never to the layout.
// Converted bytes and their original package are independently identified.
export function checkSimReady(entries:RecordRow[],proof:SimProof,proofFile:ProofFile='simready.json'){
  const fail=(id:string):never=>{throw Error('E_PROOF /catalog/'+id+' inconsistent SimReady provenance')}
  if(proof.schemaVersion!==1||proof.license!==by||proof.terms!=='https://creativecommons.org/licenses/by/4.0/'||
     !Array.isArray(proof.records)||proof.records.length!==entries.length)fail('simready.json')
  const records=new Map(proof.records.map(r=>[r.id,r]))
  if(records.size!==entries.length||new Set(entries.map(a=>a.id)).size!==entries.length)fail('ids')
  for(const row of entries){
    const r=records.get(row.id)??fail(row.id)
    // v1 had no slug. v2 preserves the original case in the source paths.
    const legacy=row.id===radioId
    const slug=legacy?'appliance_radio_old_a01':r.slug
    if(!slug||!/^[A-Za-z0-9]+(?:_[A-Za-z0-9]+)*$/.test(slug)||row.version!==1||
       row.id!==simPack+'/'+slug.toLowerCase().replaceAll('_','-')+'@1'||
       row.pack!==simPack||row.style!=='realistic'||row.author!=='NVIDIA'||row.license!==by||row.proof!==proofFile||
       r.revision!==simRevision||row.source!==simRoot+'tree/'+simRevision+'/'+slug||
       Object.keys(row).some(k=>!isDeepStrictEqual(row[k as keyof RecordRow],r[k as keyof RecordRow]))||
       !r.notice?.includes('NVIDIA')||!r.notice.includes(slug)||!r.changes?.trim()||!hashPattern.test(r.packageHash)||
       !r.packageId?.startsWith('simready.hf.nvidia.simready-assets.'+slug+'.')||
       !Array.isArray(r.files)||r.converter?.version!==(legacy?1:2))fail(row.id)
    if(legacy&&(r.slug!==undefined||row.bytes!==11164148||
       row.sha256!=='32dc75e40b9ff90eff0e482da1fdd2c4c32ac9e9bdababed066b300195bcaa89'||
       row.inputHash!=='583a4176d72f44c98f12b74800147540f5e3eacf263848622ec95bcf41954011'||
       r.packageHash!=='473b2784c12900294f677ad9bb7301e38cfb5c18571e648a2e35548829439b9c'))fail(row.id)
    const files=new Map(r.files.map(f=>[f.path,f]))
    const base='simready_usd/sm_'+slug+'_01.usd'
    const roots=[base,base+'a'].filter(path=>files.has(path))
    if(files.size!==r.files.length||r.files.some(f=>!hashPattern.test(f.sha256)||!Number.isSafeInteger(f.bytes)||f.bytes<=0||
       typeof f.path!=='string'||f.path.split('/').some(part=>!part||part==='.'||part==='..'||/[\\:\x00-\x1f]/.test(part)))||
       roots.length!==1||legacy&&roots[0]!==base+'a'||row.original!==simRoot+'resolve/'+simRevision+'/'+slug+'/'+roots[0]||
       files.get(roots[0])?.sha256!==row.inputHash||files.get('.metadata/LICENSE.txt')?.sha256!==originalPins['CC-BY-4.0.txt']||
       !files.has('com.nvidia.simready.packaging.json')||!files.has('.metadata/com.nvidia.simready.packaging.bom.json')||
       !r.files.some(f=>/^simready_usd\/(?:source_assets|materials)\/.+\.mdl$/.test(f.path))||
       legacy&&!files.has(physicsLayer)||!validHierarchy(r.converter.nodes,files.has(physicsLayer)))fail(row.id)
  }
  return records
}
export function checkGlb(b:Buffer,id:string){
  const error=(field:string):never=>{throw Error('E_GLB /models/'+id+'/'+field+' expected embedded GLB 2.0')}
  if(b.length<28||b.toString('ascii',0,4)!=='glTF'||b.readUInt32LE(4)!==2||
     b.readUInt32LE(8)!==b.length||b.toString('ascii',16,20)!=='JSON')error('header')
  const n=b.readUInt32LE(12),offset=28+n
  if(n%4||offset>b.length||b.readUInt32LE(n+20)!==b.length-offset||
     b.toString('ascii',24+n,offset)!=='BIN\0')error('chunks')
  let doc
  try{doc=JSON.parse(b.toString('utf8',20,n+20))}
  catch{error('json')}
  const length=doc?.buffers?.[0]?.byteLength
  if(doc?.asset?.version!=='2.0'||doc.buffers?.length!==1||!Number.isSafeInteger(length)||
    length<=0||length>b.length-offset||b.length-offset-length>3)error('buffers')
  if(/"uri":/.test(JSON.stringify(doc)))error('uri')
  for(const [i,view] of (doc.bufferViews??[]).entries()){
    const at=view.byteOffset??0
    if(view.buffer!==0||!Number.isSafeInteger(at)||at<0||!Number.isSafeInteger(view.byteLength)||
       view.byteLength<=0||at+view.byteLength>length)error('bufferViews/'+i)
  }
  for(const [i,image] of (doc.images??[]).entries()){
    if(!Number.isInteger(image.bufferView)||!doc.bufferViews?.[image.bufferView]||
      !['image/png','image/jpeg'].includes(image.mimeType))error('images/'+i)
  }
}

function pinnedFile(file:string,code:string){
  const entry=lstatSync(file,{throwIfNoEntry:false})
  if(!entry?.isFile()||entry.nlink!==1||realpathSync(file)!==file)throw Error(code+' '+file+' missing or redirected')
  const raw=readFileSync(file)
  return {raw,actual:digest(raw)}
}
function exact(file:string,expected:string,code:string,{raw,actual}=pinnedFile(file,code)){
  if(actual!==expected)throw Error(code+' '+file+' expected '+expected+' got '+actual)
  return raw
}
export function approvedCatalog(root:string,projectModels?:string,edition?:boolean){
  const path=resolve(root,'assets.json'),index=pinnedFile(path,'E_CATALOG')
  // Development can inspect projects from either approved distribution.
  // An author executable, a baseline audit or an explicit edition stays pinned.
  // Never select trust roots from a project's pins.json or its model count.
  const author=authorEdition||(edition??(projectModels!==undefined&&index.actual===authorPins['assets.json']))
  const pins:Partial<typeof authorPins>=author?authorPins:originalPins
  const checked=new Map<string,Buffer>()
  function prove(file:ProofFile){
    if(!pins[file])throw Error('E_PROOF '+file)
    if(!checked.has(file))checked.set(file,exact(resolve(root,file),pins[file],'E_PROOF'))
    return checked.get(file)!
  }
  const installed:RecordRow[]=JSON.parse(exact(path,pins['assets.json']!,'E_CATALOG',index).toString()).assets
  const legacy:RecordRow[]=author?JSON.parse(prove('legacy.json').toString()).assets:[]
  const old=new Set(legacy.map(row=>row.id))
  const media=resolve(root,'../../optional-models')
  // Enumerate only on project-aware paths. Plain inventory and global
  // searches never depend on a sibling folder or report archived rows.
  function names(dir:string){
    const stat=lstatSync(dir,{throwIfNoEntry:false})
    if(!stat)return new Set<string>()
    if(!stat.isDirectory()||realpathSync(dir)!==dir)throw Error('E_PATH '+dir)
    return new Set(readdirSync(dir))
  }
  const active=legacy.length>0&&projectModels!==undefined
  const local=active?names(projectModels):new Set<string>()
  const optional=active?names(media):new Set<string>()
  // A known ID and digest are required. A damaged project file cannot
  // silently fall back to the optional archive or to another version.
  function modelPath(row:Pick<RecordRow,'id'|'sha256'>){
    const name=row.sha256+'.glb'
    if(!old.has(row.id))return resolve(root,'objects',name)
    return resolve(projectModels&&local.has(name)?projectModels:media,name)
  }
  const entries=installed.concat(legacy.filter(row=>{
    const name=row.sha256+'.glb'
    return local.has(name)||optional.has(name)
  }))
  const sim=new Map<string,SimRecord>()
  let grabChecked=false
  function origin(row:RecordRow){
    if(row.pack===simPack){
      if(!sim.has(row.id)){
        const proof=JSON.parse(prove(row.proof).toString())
        prove('CC-BY-4.0.txt')
        for(const [id,r] of checkSimReady(installed.filter(e=>e.proof===row.proof),proof,row.proof))sim.set(id,r)
      }
      return sim.get(row.id)!
    }
    if(row.proof==='manifest.json'){
      const records=JSON.parse(prove(row.proof).toString()).records
      const record=records.find((r:{model:RecordRow})=>r.model.id===row.id)
      if(!record||!isDeepStrictEqual(row,record.model)||record.intake.sha256!==row.inputHash||
         record.intake.license!==row.license)throw Error('E_PROOF '+row.id)
      prove('CC-BY-4.0.txt')
      return
    }
    if(!grabChecked){
      checkOrigins([...installed,...legacy].filter(e=>e.proof==='grab3d.json'),JSON.parse(prove('grab3d.json').toString()),
        JSON.parse(prove('approved.json').toString()))
      grabChecked=true
    }
  }
  function verify(asset:Asset){
    const row=entries.find(r=>r.id===asset.id)
    if(!row||row.sha256!==asset.sha256||asset.bytes!==row.bytes||asset.license!==row.license||
       row.license!==(row.proof==='grab3d.json'?cc0:by)||!row.id.endsWith('@'+row.version)||!hashPattern.test(row.inputHash)||
       !hashPattern.test(row.sha256)||!Number.isSafeInteger(row.bytes)||row.bytes<1||row.bytes>12000000||
       row.size.length!==3||row.size.some(n=>!Number.isFinite(n)||n<=0)||
       row.center.length!==3||!row.center.every(Number.isFinite)||row.units!=='gltf metres; verify physical scale'||
       !['box','ball'].includes(row.suggestedCollider)||!Object.hasOwn(pins,row.proof))
      throw Error('E_ASSET '+asset.id+' expected approved ID, version, dimensions and digest')
    const sourceRecord=origin(row)
    const model=exact(modelPath(row),row.sha256,'E_HASH')
    if(model.length!==row.bytes)throw Error('E_HASH '+row.id+' bytes '+model.length)
    checkGlb(model,row.id)
    if(sourceRecord){
      const gltf=JSON.parse(model.toString('utf8',20,20+model.readUInt32LE(12)))
      const nodes=sourceRecord.converter.nodes
      if(!gltf.asset.copyright?.includes('NVIDIA')||gltf.nodes?.length!==nodes.length||
         nodes.some((n,i)=>gltf.nodes[i]?.name!==n.name||sourceRecord.converter.version===2&&
           (!Array.isArray(n.translation)||n.translation.length!==3||!n.translation.every(Number.isFinite)||
            !isDeepStrictEqual(n.translation,gltf.nodes[i].translation))))throw Error('E_GLB /models/'+row.id+'/nodes')
    }
    const credit=sourceRecord??(row.proof==='manifest.json'?row as RecordRow&Pick<SimRecord,'notice'|'revision'|'changes'>:undefined)
    const {id,version,source,author,original,inputHash,sha256,bytes,license,proof,size,center,suggestedCollider}=row
    return {id,version,source,author,original,inputHash,sha256,bytes,license,proof,proofHash:pins[proof]!,
      conversion:row.conversion,size,center,suggestedCollider,
      ...(credit?{notice:credit.notice,revision:credit.revision,changes:credit.changes,
        terms:'https://creativecommons.org/licenses/by/4.0/'}:{})}
  }
  return {entries,verify,modelPath,installed,legacy}
}
type Relation={slug:string,pack:string,page:string,kit:string}
type Conversion=Pick<RecordRow,'id'|'original'|'inputHash'|'sha256'|'conversion'> & {part?:{source:string}}

// Check the joins as well as the file hashes. A new lock must not be able to
// promote unrelated URLs or give an extracted mesh a different parent GLB.
export function checkOrigins(entries:RecordRow[],proof:{license:string,terms:string,records:Relation[]},
  log:{license:string,approved:Conversion[]}){
  const fail=(id:string):never=>{throw Error('E_PROOF /catalog/'+id+' inconsistent Grab3D provenance')}
  const origins=new Map<string,Relation>(),links=new Set<string>()
  if(proof.license!=='CC0-1.0'||log.license!==proof.license||proof.terms!=='https://grab3d.com/license/')fail('license')
  for(const row of proof.records){
    const {slug,page,pack,kit}=row,link=kit+'#'+slug,prior=origins.get(slug)
    if(!/^https:\/\/grab3d\.com\/models\/[a-z0-9-]+\/[a-z0-9-]+\/$/.test(page)||!page.endsWith('/'+slug+'/')||
      !/^[a-z0-9-]+$/.test(slug)||!/^([a-z0-9-]+)$/.test(pack)||
      kit!==(pack==='grab3d'?page:'https://grab3d.com/kits/'+pack+'/')||links.has(link)||prior&&prior.page!==page)fail(slug)
    links.add(link)
    if(!prior||prior.pack==='grab3d')origins.set(slug,row)
  }
  const conversions=new Map(log.approved.map(row=>[row.id,row]))
  const assets=new Map(entries.map(row=>[row.id,row]))
  if(assets.size!==entries.length||conversions.size!==log.approved.length||conversions.size!==assets.size)fail('ids')
  const full=new Map<string,RecordRow>()
  for(const row of entries){
    const rec=conversions.get(row.id),part=rec?.part
    const slug=row.id.split('/')[1]?.split('@')[0],base=part?.source??slug,origin=origins.get(base)
    if(!rec||!origin||!/^([a-z0-9-]+)$/.test(slug)||row.id!==row.pack+'/'+slug+'@'+row.version||
      row.pack!==(part?'cozy-parts':origin.pack)||row.source!==origin.page||row.author!=='Grab3D'||
      row.style!=='cozy'||row.proof!=='grab3d.json'||row.license!==proof.license||
      row.original!=='https://grab3d.com/dl/'+base+'/'+base+'.glb'||row.original!==rec.original||
      row.conversion!==(part?'texture-resize + mesh extraction':'texture-resize')||
      row.conversion!==rec.conversion||row.inputHash!==rec.inputHash||row.sha256!==rec.sha256)fail(row.id)
    if(!part)full.set(slug,row)
  }
  if(full.size!==origins.size||new Set([...full.values()].map(a=>a.inputHash)).size!==full.size)fail('originals')
  for(const {part,id,inputHash} of conversions.values())
    if(part&&full.get(part.source)?.inputHash!==inputHash)fail(id)
}
export function auditCatalog(root:string,edition=authorEdition){
  const {installed:entries,verify}=approvedCatalog(root,undefined,edition)
  const names=readdirSync(resolve(root,'objects'))
  const expected=new Set(entries.map(r=>r.sha256+'.glb'))
  if(expected.size!==entries.length||names.length!==expected.size||names.some(name=>!expected.has(name)))
    throw Error('E_CATALOG /objects missing, duplicate or unlisted models')
  const models=new Map<string,number>()
  for(const row of entries){
    verify(row)
    models.set(row.sha256,row.bytes)
  }
  return {assets:entries.length,models:models.size,bytes:[...models.values()].reduce((n,b)=>n+b,0)}
}
