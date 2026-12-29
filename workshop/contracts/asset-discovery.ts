import {installedControls} from './assembly'
import {command,controlVerbs,requiresSeparation,separationGap} from './author-language'
import {queryParts,type Part} from './parts'
import type {PartProfile} from './part-profiles'

type Asset=Parameters<typeof queryParts>[0][number]&{
  size:number[],center:number[],units:string,suggestedCollider:string,tags:string[],roles:string[]
}
type Options={action?:string,drivable?:boolean}

// Names describe existing tags. They never grant a model a part, a joint or
// an action. Keep object nouns separate from verbs (a pump can be pressed
// without being a button).
const modelNames=new Map([
  ['thermostat',['恒温器','温控器']],['doorbell',['门铃']],['oven',['烤箱']],
  ['spray-bottle',['喷雾瓶','喷壶']],['pump-bottle',['按压瓶','泵瓶']]
])
const partNames=new Map([
  ['按钮',['button','按键']],['旋钮',['knob','dial','转钮']],['升降杆',['压杆','拉杆','推杆']],
  ['扳机',['trigger']],['泵头',['pump head','按压泵']],['拨杆',['拨动开关']],['炉门',['烤箱门']],
  ['壶盖',['盖子']],['提手',['把手']],['托架',['carriage']]
])
const partTerms=new Set([...partNames].flatMap(([name,aliases])=>[name,...aliases]))
const driveTerms=new Set(['可动','可驱动','可动部件','可驱动部件','drivable'])
const normalize=(term:string)=>term.trim().toLowerCase()
function actionId(word:string){
  const matches=installedControls.filter(ref=>{
    const name=ref.split('@')[0]
    return word===ref||word===name||controlVerbs.get(ref)?.includes(word)
  })
  return matches.length===1?matches[0]:undefined
}

function describePart(part:Part,installed:string[],profiles:PartProfile[]){
  const {partId,status,access,supports,tags,joint,endpoints}=part
  const actions=status==='verified'&&access==='drive'?supports.filter(a=>installed.includes(a)):[]
  const state=status!=='verified'?status:access==='readOnly'?'readOnly':actions.length?'drivable':'unavailable'
  return {partId,label:tags[0],status,access,state,supports,actions,
    unit:joint?.unit??null,range:joint?.range??null,endpoints,
    profiles:profiles.filter(p=>p.partId===partId).map(({id,label,anchors,range,stops})=>
      ({id,label,anchors:Object.keys(anchors),range,...(stops?{stops}:{})}))}
}
type Summary=ReturnType<typeof describePart>
type Field={name:string,value:string,alias:boolean}
function fields(name:string,values:string[],aliases?:Map<string,string[]>):Field[]{
  return values.flatMap(v=>{
    const value=normalize(v)
    return [{name,value,alias:false},...(aliases?.get(value)??[]).map(a=>({name:name+'.alias',value:a,alias:true}))]
  })
}

// Resolve one versioned row at a time. In particular, a second row with the
// same name must never lend an unapproved row its calibration or permissions.
function indexAsset(asset:Asset){
  const model=[...fields('id',[asset.id]),...fields('tags',asset.tags,modelNames),...fields('roles',asset.roles)]
  const record=queryParts([asset],asset.id)
  const profiles='profiles' in record?record.profiles??[]:[]
  const parts=record.parts.map(p=>{
    const part=describePart(p,record.installed,profiles)
    const aliases=[...partNames].flatMap(([label,terms])=>part.label.includes(label)?terms:[])
    const keys=[...fields('part.id',[p.partId]),...fields('part.tags',p.tags),
      ...part.profiles.flatMap(p=>[...fields('profile.id',[p.id]),...fields('profile.label',[p.label])]),
      ...aliases.map(value=>({name:'part.alias',value,alias:true}))]
    return {part,keys}
  })
  return {asset,model,parts,restricted:record.status==='forbidden'}
}
type Indexed=ReturnType<typeof indexAsset>
type Hit={via:string,rank:number}
type Term={word:string,action?:string}
function match(keys:Field[],word:string):Hit|undefined{
  let best:Hit|undefined
  for(const {name,value,alias} of keys){
    const exact=value===word
    if(word.includes('@')&&(!exact||name!=='id'&&name!=='profile.id'))continue
    if(!exact&&!value.includes(word))continue
    const rank=exact&&name==='id'?0:exact&&!alias?1:exact?2:3
    if(!best||rank<best.rank)best={via:name,rank}
  }
  return best
}

// A model term can narrow the owner. A part term must narrow the SAME node
// for every subsequent term and filter, even when the model repeats that tag.
function select(entry:Indexed,words:Term[]){
  const via=new Set<string>()
  const scopes:Map<Indexed['parts'][number],Hit>[]=[]
  let rank=0
  for(const {word,action} of words){
    const owner=match(entry.model,word)
    const hits=new Map<Indexed['parts'][number],Hit>()
    for(const p of entry.parts){
      if(action){
        if(p.part.actions.includes(action))hits.set(p,{via:'action.'+action,rank:1})
      }else{
        const hit=match(p.keys,word)
        if(hit)hits.set(p,hit)
      }
    }
    // A whole-model match like 烤箱 must not be narrowed to 烤箱门 by
    // a partial alias. Conversely, a tag like 旋钮 may be repeated on the
    // model and on one of its parts, where the part takes precedence.
    const scoped=[...hits].some(([p,hit])=>hit.rank<3||p.part.label.includes(word))
    if(hits.size&&(!owner||owner.rank===3||owner.rank!==0&&scoped)){
      scopes.push(hits)
    }else if(owner){
      via.add(owner.via)
      rank=Math.max(rank,owner.rank)
      // Keep legacy catalogue hits (e.g. a stamping press), but a noun
      // present only in model tags cannot lend it a sibling's controls.
      if(action||partTerms.has(word))via.add('unbound')
    }else return
  }
  if(via.has('unbound'))return {parts:[],via,rank}
  const parts=entry.parts.filter(p=>scopes.every(hits=>hits.has(p)))
  if(scopes.length&&!parts.length)return 'conflict'
  for(const hits of scopes){
    const best=parts.map(p=>hits.get(p)!).sort((a,b)=>a.rank-b.rank)[0]
    via.add(best.via)
    rank=Math.max(rank,best.rank)
  }
  return {parts:parts.map(p=>p.part),via,rank}
}

function summarize(asset:Asset,parts:Summary[],via:Set<string>){
  const {id,source,license,bytes,size,center,units,suggestedCollider,sha256}=asset
  const state=via.has('unbound')?'unavailable':!parts.length?'decorative':parts.some(p=>p.actions.length)?'drivable':
    parts.some(p=>p.state==='pending')?'pending':parts.every(p=>p.state==='readOnly')?'readOnly':'unavailable'
  return {id,source,license,bytes,size,center,units,suggestedCollider,sha256,state,via:[...via],parts,
    partsCommand:command('parts '+id),choose:{keywords:[id],exact:true}}
}

// Derived in memory for this catalogue and installed bundle only. Do not
// persist an index that could outlive a model revision or controller change.
export function searchAssets(rows:Asset[],term:string,options:Options={}){
  const tokens=normalize(term).split(/\s+/).filter(Boolean)
  const drivable=!!options.drivable||tokens.some(word=>driveTerms.has(word))
  const words=tokens.filter(word=>!driveTerms.has(word)).map(word=>({word,action:actionId(word)}))
  const explicit=options.action===undefined?undefined:actionId(normalize(options.action))
  const separation=requiresSeparation(term)||requiresSeparation(options.action??'')
  const wrongVersion=words.some(({word,action})=>!action&&word.includes('@')&&
    installedControls.some(ref=>ref.split('@')[0]===word.split('@')[0]))
  const unavailable=separation||wrongVersion||options.action!==undefined&&!explicit
  const candidates:{rank:number,row:ReturnType<typeof summarize>}[]=[]
  let restricted=0,partCount=0,drivableCount=0,filtered=0
  const eligible=(part:Summary)=>(!drivable||part.actions.length>0)&&(!explicit||part.actions.includes(explicit))
  if(!unavailable&&(tokens.length||explicit||drivable))for(const asset of rows){
    const entry=indexAsset(asset)
    const selected=select(entry,words)
    if(!selected)continue
    if(selected==='conflict'){filtered++;continue}
    if(entry.restricted){
      if(words.length)restricted++
      continue
    }
    const {via,rank}=selected
    const parts=selected.parts.filter(eligible)
    if(!parts.length&&(explicit||drivable)){filtered++;continue}
    if(explicit)via.add('action')
    if(drivable)via.add('drivable')
    partCount+=parts.length
    drivableCount+=parts.filter(p=>p.actions.length).length
    candidates.push({rank,row:summarize(asset,parts,via)})
  }
  candidates.sort((a,b)=>a.rank-b.rank||Number(b.row.state==='drivable')-Number(a.row.state==='drivable'))
  const results=candidates.slice(0,12).map(c=>c.row)
  const failure=unavailable?{code:'E_ACTION_UNAVAILABLE',reason:separation?separationGap:'动作未装配或版本不匹配。请核对 '+command('list control')}:
    restricted?{code:'E_PART_SOURCE',reason:'来源或模型身份不符合要求。'}:
    filtered?{code:'E_NO_MATCHING_PART',reason:'没有同一部件满足全部条件。请核对部件状态及已装配动作。'}:
    {code:'E_ASSET_MISSING',reason:'没有命中模型或部件。请检查名称、完整 ID 和版本。'}
  return {term,action:explicit??null,drivable,
    matched:candidates.length+restricted,restricted,partCount,drivableCount,
    status:results.length?'需验证':restricted?'受限':'缺失',...(!results.length?failure:{}),
    axes:'glTF，Y 向上。size 和 center 按本地 XYZ，center 相对原点。应用缩放和枢轴后复测碰撞。',
    results,next:'最多显示 12 件。按 partsCommand 核对部件和限位，使用 choose 片段核实精确 ID、预算与模型摘要。素材不提供行为。'}
}
