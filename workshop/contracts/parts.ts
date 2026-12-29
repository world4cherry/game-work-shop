import type {CameraView,Spec,Signal} from '../engine/types'
import Ajv from 'ajv'
import {sha256} from '@noble/hashes/sha2.js'
import {bytesToHex} from '@noble/hashes/utils.js'
import schema from './parts/schema.json'
import provenance from './parts/provenance.json'
import {records,type PartsRecord} from './parts/records'
import {installedControls} from './assembly'
import {binaryToggleRepair} from './mechanics'
import {checkProfile,type PartProfile} from './part-profiles'
import profileData from './parts/profiles.json'
import {installedMechanicalFeatures} from './mechanical-features'
export type {Joint,Part,PartsRecord} from './parts/records'

const validate=new Ajv({ownProperties:true}).compile<PartsRecord>(schema)
type Asset={id:string,sha256:string,license:string,bytes:number,parts?:{version:number,sha256:string}}
type Source=Asset & {source:string,proof:string,version?:number,inputHash?:string,triangles?:number}
type Placement={asset:string,bind?:string,stretch?:number[],partBindings?:Record<string,string>,
  partRequirements?:Record<string,string>}
const table=records()
const byId=new Map(table.map(row=>[row.id,row]))
// Attribution is independent of whether an asset has calibrated controls.
// A static object still needs a pinned digest and cannot be relabelled CC0.
const licensed = new Map(provenance.map(row=>[row.id,row]))
const licensedHashes = new Set(provenance.map(row=>row.sha256))

export function permittedAsset(a:Pick<Asset,'id'|'sha256'|'license'|'bytes'>){
  if(a.license==='CC0-1.0')return !a.id.startsWith('nvidia-simready/')&&!licensedHashes.has(a.sha256)
  const expected=licensed.get(a.id)
  return !!expected&&a.license===expected.license&&a.sha256===expected.sha256&&a.bytes===expected.bytes
}
export function permittedSource(a:Source){
  if(!permittedAsset(a)||!a.source||!a.proof)return false
  if(a.license==='CC0-1.0')return true
  const expected=licensed.get(a.id)
  return !!expected&&a.proof===expected.proof&&a.source===expected.source&&a.inputHash===expected.inputHash
}

// Stable field order for the browser and the CLI, independent of the JSON
// loader's property order. Pin the complete interpretation, including evidence.
function ordered(value:unknown):unknown{
  if(Array.isArray(value))return value.map(ordered)
  if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value)
    .sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>[k,ordered(v)]))
  return value
}
function digest(record:unknown){
  return bytesToHex(sha256(new TextEncoder().encode(JSON.stringify(ordered(record)))))
}
export function partsDigest(record:PartsRecord){return digest(record)}
export function validatePartRecord(data:unknown):asserts data is PartsRecord{
  if(!validate(data))throw Error('E_PART_SCHEMA '+validate.errors?.[0].instancePath+' '+validate.errors?.[0].message)
  const approved=byId.get(data.id)
  if(!approved||!data.id.endsWith('@'+data.version))throw Error('E_PART_VERSION /id')
  for(const key of ['sha256','bytes','source','license','proof','inputHash','conversion','converterVersion'] as const)
    if(data[key]!==approved[key])throw Error('E_PART_HASH /'+key)
  const parents=new Map(data.parts.map(p=>[p.partId,p.parent]))
  if(parents.size!==data.parts.length)throw Error('E_PART_DUPLICATE /parts')
  const paths=new Set<string>(),sources=new Set<string>()
  for(const [i,p] of data.parts.entries()){
    const path='/parts/'+i
    if(paths.has(p.path)||sources.has(p.sourcePath))throw Error('E_PART_AMBIGUOUS '+path+'/path')
    paths.add(p.path); sources.add(p.sourcePath)
    const chain=new Set([p.partId])
    for(let id=p.parent;id!==null;id=parents.get(id)!){
      if(!parents.has(id))throw Error('E_PART_PARENT '+path+'/parent')
      if(chain.has(id))throw Error('E_PART_CYCLE '+path+'/parent')
      chain.add(id)
    }
    const joint=p.joint
    if(joint){
      if(Math.abs(Math.hypot(...joint.axis)-1)>1e-7)throw Error('E_PART_AXIS '+path+'/joint/axis')
      if((joint.kind==='revolute')!==(joint.unit==='deg'))throw Error('E_PART_UNIT '+path+'/joint/unit')
      if(Array.isArray(joint.range)){
        const [lo,hi]=joint.range
        if(!(lo<hi)||joint.initial!==p.endpoints.rest||[joint.initial,...Object.values(p.endpoints)].some(q=>q<lo||q>hi))
          throw Error('E_PART_RANGE '+path+'/joint/range')
      }else if(joint.range==='unbounded'){
        if(joint.kind!=='revolute'||joint.initial!==p.endpoints.rest||p.supports.some(a=>a!=='rotate@1'))
          throw Error('E_PART_RANGE '+path+'/joint/range')
      }else if(p.status==='verified'||p.supports.length)throw Error('E_PART_RANGE '+path+'/joint/range')
    }
    if((p.access==='readOnly'&&(joint||p.supports.length))||p.access==='drive'&&
      (!joint||p.status==='verified'&&(!p.supports.length||!p.anchor||!Math.hypot(...p.anchor.eye))))
      throw Error('E_PART_MOTION '+path+'/supports')
    if(p.status!=='verified'&&p.supports.length)throw Error('E_PART_REVIEW '+path+'/status')
    if(p.supports.some(action=>action==='press@1'?p.endpoints.pressed===undefined:
      action==='toggle@1'?!joint:action==='slide@1'?joint?.kind!=='prismatic':joint?.kind!=='revolute'))
      throw Error('E_PART_MOTION '+path+'/supports')
  }
  // The mesh path and calibration must both match the reviewed, immutable
  // recording. An alias or a generated digest alone cannot authorize a change.
  for(const [i,p] of data.parts.entries()){
    const expected=approved.parts.find(item=>p.partId===item.partId)
    if(!expected||expected.node!==p.node||expected.path!==p.path||expected.sourcePath!==p.sourcePath)
      throw Error('E_PART_NODE /parts/'+i+'/path')
  }
  if(partsDigest(data)!==partsDigest(approved))throw Error('E_PART_HASH /parts')
}

const seals=new Map<string,{version:number,sha256:string}>()
function seal(row:PartsRecord){
  if(!seals.has(row.id)){
    validatePartRecord(row)
    seals.set(row.id,{version:row.schemaVersion,sha256:partsDigest(row)})
  }
  return {...seals.get(row.id)!}
}
export function partRecord(id:string){
  const row=byId.get(id)
  if(row){seal(row);return structuredClone(row)}
}

// A level references only the versioned ID. Resolve the underlying immutable
// definition against BOTH the placement and the sealed part, never a role name.
type ApprovedProfile=PartProfile & {sha256:string}
let index:Map<string,ApprovedProfile>|undefined
function profiles(){
  if(index)return index
  const rows=new Map<string,ApprovedProfile>()
  for(const input of profileData as unknown[]){
    const data=structuredClone(input)
    const record=byId.get((data as PartProfile)?.asset)
    checkProfile(data,record,record&&seal(record).sha256)
    if(rows.has(data.id))throw Error('E_PROFILE_DUPLICATE /id '+data.id)
    rows.set(data.id,{...data,sha256:digest(data)})
  }
  return index=rows
}
function availableProfiles(asset:string,partId?:string){
  return [...profiles().values()].filter(p=>p.asset===asset&&(!partId||p.partId===partId))
}
export function partProfile(asset:string,partId:string,id:string){
  const row=profiles().get(id)
  if(row?.asset===asset&&row.partId===partId)return structuredClone(row)
}
export function queryParts(rows:Source[],id:string){
  const suggestions=rows.filter(r=>r.id.split('@')[0]===id.split('@')[0]).map(r=>r.id)
  const base={asset:id,schemaVersion:1,installed:[...installedControls],parts:[],suggestions}
  const asset=rows.find(r=>r.id===id),record=partRecord(id)
  if(!asset)return {...base,status:'missing',code:suggestions.length?'E_PART_VERSION':'E_PART_MISSING',
    next:suggestions.length?'按已装配的版本查询 '+suggestions.join('、'):'用 assets 检索已安装模型。'}
  if(!permittedSource(asset)||asset.bytes>12000000||record&&
    ['version','sha256','bytes','license','source','inputHash','proof'].some(k=>asset[k as keyof Source]!==record[k as keyof PartsRecord]))
    return {...base,status:'forbidden',code:'E_PART_SOURCE',next:'核对来源、许可、模型版本与摘要，恢复核准目录。'}
  const identity={...base,source:asset.source,proof:asset.proof,license:asset.license,sha256:asset.sha256,
    bytes:asset.bytes,triangles:asset.triangles}
  if(!record)return {...identity,status:'pending',code:'E_PART_PENDING',next:'目录内尚无部件标定，保留整物使用或更换模型。'}
  const matches=installedMechanicalFeatures.partProfile===1?availableProfiles(id):[]
  return {...identity,...record,descriptor:seal(record),status:'verified',
    ...(matches.length?{profiles:structuredClone(matches)}:{}),
    next:'选择 verified 且允许 drive 的 partId，在布局中绑定角色。对象 controls 按角色声明，只选 supports 与 installed 共有的动作。查询 author list control 并核对模型限位。'}
}

function fail(code:string,index:number,p:Placement,field:string,role:string,reason:string,available:string[]=[]):never{
  const path='/placements/'+index+'/'+field+(role?'/'+role:'')
  const detail={code,path,object:p.bind??null,role:role||null,asset:p.asset,requested:p.partRequirements?.[role],
    available,reason,next:'node tools/level.mjs author parts '+p.asset}
  throw Error('Art '+path+' '+code+' '+JSON.stringify(detail))
}
function resolveBindings(placements:Placement[],assets:Asset[]){
  const used=new Set<string>()
  for(const [i,p] of placements.entries()){
    if(!p?.partBindings&&!p?.partRequirements)continue
    const field='partBindings',bindings=p.partBindings??{}
    const role=Object.keys(bindings)[0]??''
    if(!p.bind)fail('E_PART_OWNER',i,p,field,role,'请在同一摆放项填写机身 bind。')
    if(p.stretch?.some(n=>n<=0||n!==p.stretch![0]))fail('E_PART_SCALE',i,p,'stretch','','部件模型仅支持正数等比缩放。')
    const row=byId.get(p.asset),asset=assets.find(r=>r.id===p.asset)
    if(!asset||!permittedAsset(asset))fail('E_PART_SOURCE',i,p,field,role,'缺少匹配的可用模型与许可。')
    if(!row)fail('E_PART_PENDING',i,p,field,role,'模型没有核准的部件表，请更换模型。')
    if(asset.sha256!==row.sha256||asset.bytes!==row.bytes||asset.license!==row.license)
      fail('E_PART_HASH',i,p,field,role,'模型摘要、大小或许可已变化，请重新核验模型。')
    for(const key of Object.keys(p.partRequirements??{}))if(!Object.hasOwn(bindings,key))
      fail('E_PART_ROLE',i,p,'partRequirements',key,'所需角色缺少 partBindings 绑定。')
    const targets=new Set<string>()
    for(const [key,id] of Object.entries(bindings)){
      const part=row.parts.find(v=>v.partId===id)
      if(!part){
        const matches=row.parts.filter(v=>v.node===id||v.tags.includes(id))
        fail(matches.length>1?'E_PART_AMBIGUOUS':'E_PART_MISSING',i,p,field,key,'请使用唯一 partId，不能用别名、节点或路径。',
          (matches.length?matches:row.parts).map(v=>v.partId))
      }
      if(part.status!=='verified'||part.access!=='drive')
        fail(part.status==='pending'?'E_PART_PENDING':'E_PART_READONLY',i,p,field,key,'部件未标定或只读，请换用可驱动部件。')
      if(targets.has(part.path))fail('E_PART_DUPLICATE',i,p,field,key,'同一实例不能重复绑定一个驱动节点。')
      targets.add(part.path)
      if(p.partRequirements&&Object.hasOwn(p.partRequirements,key)&&!part.supports.includes(p.partRequirements[key]))
        fail('E_PART_MOTION',i,p,'partRequirements',key,'部件与所需动作不兼容，请选择相符的部件。',part.supports)
    }
    used.add(p.asset)
  }
  return used
}

export function withPartDigests<T extends Asset>(placements:Placement[],assets:T[]){
  const used=resolveBindings(placements,assets)
  return assets.map(row=>used.has(row.id)?{...row,parts:seal(byId.get(row.id)!)}:row)
}
export function checkPartBindings(placements:Placement[],assets:Asset[]){
  const used=resolveBindings(placements,assets)
  for(const [i,asset] of assets.entries()){
    if(!permittedAsset(asset))throw Error('Art /assets/'+i+'/license E_LICENSE '+asset.id)
    const expected=used.has(asset.id)?seal(byId.get(asset.id)!):undefined
    if(asset.parts?.version!==expected?.version||asset.parts?.sha256!==expected?.sha256)
      throw Error('Art /assets/'+i+'/parts E_PART_HASH '+asset.id+' 请重新执行 compose。')
  }
}

export function checkControlBindings(placements:Placement[],objects:Pick<Spec,'id'|'controls'|'pressGroups'>[],signals?:Signal[]){
  for(const [i,o] of objects.entries()){
    if(!o.controls?.length)continue
    const p=placements.find(r=>r.bind===o.id)
    const row=p&&byId.get(p.asset)
    const keys=new Set(o.pressGroups?.flatMap(g=>g.modes.map(m=>m.key).concat(g.release??[])))
    for(const c of o.controls)if(c.latch?.cancelControl)keys.add(c.latch.cancelControl)
    for(const [j,c] of o.controls.entries()){
      const path='/objects/'+i+'/controls/'+j
      const action=c.type+'@'+(c.version??1)
      const part=row?.parts.find(r=>r.partId===p?.partBindings?.[c.part])
      function reject(field:string,code:string,reason:string):never{
        const detail={object:o.id,control:c.id,role:c.part,asset:p?.asset,requested:action,
          available:part?.supports,range:part?.joint?.range,reason,next:'node tools/level.mjs author parts '+(p?.asset??'<asset>')}
        throw Error('Level '+path+'/'+field+' '+code+' '+JSON.stringify(detail))
      }
      if(!p?.partBindings||!Object.hasOwn(p.partBindings,c.part)||!part)reject('part','E_PART_ROLE','在同一对象布局的 partBindings 绑定角色')
      if(!part?.supports.includes(action)||p?.partRequirements&&Object.hasOwn(p.partRequirements,c.part)&&p.partRequirements[c.part]!==action)
        reject('type','E_PART_MOTION','核对动作和 partRequirements')
      signals?.forEach((s,k)=>{
        if(s.kind==='input'&&s.object===o.id&&s.control===c.id&&(s.property==='q'||s.property==='committed')&&s.unit!==part?.joint?.unit)
          throw Error('Level /signals/'+k+'/unit E_UNIT '+o.id+'/'+c.id+' 需要 '+part?.joint?.unit)
      })
      const range=part?.joint?.range
      if(Array.isArray(range)){
        if(c.min<range[0])reject('min','E_PART_RANGE','低于机械下限')
        if(c.max>range[1])reject('max','E_PART_RANGE','超过机械上限')
      }else if(range!=='unbounded')reject('part','E_PART_PENDING','缺少核准行程')
      // A profile adds calibrated scales and surface points. Omitting it must
      // never turn the far end of a latch or a held key into its resting pose.
      if(c.latch&&c.initial!==part!.endpoints.rest)
        reject('initial','E_PROFILE_REST','锁杆须从实际静止位置 '+part!.endpoints.rest+' 开始。')
      if(c.type==='press'&&(keys.has(c.id)||c.partProfile!==undefined)){
        if(c.initial!==part!.endpoints.rest)reject('initial','E_PROFILE_REST','请使用部件静止位置 '+part!.endpoints.rest)
        if(c.pressed!==part!.endpoints.pressed)reject('pressed','E_PROFILE_PRESS','请使用部件按下位置 '+part!.endpoints.pressed)
      }
      if(c.partProfile!==undefined){
        const profile=partProfile(p!.asset,part!.partId,c.partProfile)
        if(!profile)reject('partProfile','E_PART_PROFILE','按当前模型与部件选择档案 ID 和版本。可选 '+availableProfiles(p!.asset,part!.partId).map(v=>v.id).join('、'))
        const {range:[min,max],stops}=profile!
        if(c.min<min||c.max>max)reject(c.min<min?'min':'max','E_PROFILE_RANGE','请在档案工作区间内配置 '+[min,max].join(' 至 '))
        if(stops&&(stops.length!==c.stops?.length||stops.some(({q,value},i)=>q!==c.stops![i].q||value!==c.stops![i].value))){
          if(c.type==='toggle'){
            const type=['rotate','slide'].find(t=>part!.supports.includes(t+'@1')&&installedControls.includes(t+'@1'))
            let reason=binaryToggleRepair
            if(type&&installedMechanicalFeatures.stops&&installedMechanicalFeatures.strict){
              reason+='多档保留 partProfile，改用手动 type='+type+'、gesture=axisDrag、strict=true。'+
                '照录档案全部 stops 的 q 和 value，min='+min+'、max='+max+'，initial 取某档 q，步骤用 anchor='+Object.keys(profile!.anchors)[0]+'。'
              const extra=['map','reverse'].filter(key=>Object.hasOwn(c,key))
              if(extra.length)reason+='移除 '+extra.join('、')+'。'
              if(p!.partRequirements&&Object.hasOwn(p!.partRequirements,c.part))
                reason+='把布局中 partRequirements 的 '+c.part+' 改为 '+type+'@1。'
            }
            reject('stops','E_PROFILE_STOPS',reason)
          }
          reject('stops','E_PROFILE_STOPS','请原样使用档案中各刻度的 q 和 value，勿调换读数或均分角度。')
        }
      }
    }
  }
}

export function checkViewBindings(placements:Placement[],views:CameraView[]=[]){
  views.forEach(({focus},i)=>{
    if(!focus?.part)return
    const p=placements.find(row=>row.bind===focus.object)
    if(!p?.partBindings||!Object.hasOwn(p.partBindings,focus.part))
      throw Error('Level /scene/orbit/views/'+i+'/focus/part E_PART_ROLE '+focus.object+'/'+focus.part+
        ' 请在对应机身的 partBindings 中选择角色。可选 '+Object.keys(p?.partBindings??{}).join('、'))
  })
}
