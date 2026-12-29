declare const __AUTHOR_KIT__:boolean
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { capabilityReferences, ContractError, validate } from './validate'
import {assessDesign, findCapabilities, inspectCombination, searchAssets, searchCapabilities} from './author-guide'
export {capabilityReferences, findCapabilities, inspectCombination, searchAssets, searchCapabilities}
import type { Level, Spec } from '../engine/types'
import {queryParts} from './parts'
import {approvedCatalog} from '../tools/intake-assets'
import {compileSignals} from './signals'
import {checkMechanicalSupport,mechanicalReferences} from './mechanical-support'
import type {MechanicalFeature} from './mechanical-features'

type Fields = Partial<Omit<Spec, 'id' | 'physics'>> & {physics?: Partial<Spec['physics']>}
export type Edit =
  | {op:'add', object:Spec}
  | {op:'clone', id:string, newId:string, fields?:Fields}
  | {op:'update', id:string, fields:Fields}
  | {op:'remove', id:string}

function error(path:string, message:string):never {
  throw new ContractError('Level', path, 'E_EDIT', message)
}
const record = (v:unknown) => !!v && typeof v === 'object' && !Array.isArray(v)

function assetOptions(args:string[]){
  let term:string|undefined,action:string|undefined,drivable=false
  const invalid=():never=>{throw Error('E_ASSET_QUERY author assets [关键词] [--action 动作] [--drivable]，至少提供一项。多词请加引号。')}
  for(let i=0;i<args.length;i++){
    const arg=args[i].trim()
    if(arg==='--action'&&action===undefined){
      action=args[++i]?.trim()
      if(!action||action.startsWith('-'))invalid()
    }else if(arg==='--drivable'&&!drivable)drivable=true
    else if(!arg||arg.startsWith('-')||term!==undefined)invalid()
    else term=arg
  }
  if(!term&&!drivable&&!action)invalid()
  return {term:term??'',action,drivable}
}

// Keep the existing array of versioned capabilities. Signal declarations
// have no standalone major. Publish their resolved inputs and units once,
// alongside the first capability consuming the graph.
export function authorReferences(level:Level){
  const base=capabilityReferences(level)
  const options=mechanicalReferences(level)
  if(options.length)checkMechanicalSupport(level)
  const signalOwner=base.find(row=>['link@1','state@1','indicator@1','signalAudio@1'].includes(row.ref))
  // A signal has no descriptor of its own. Prefer the state expression for
  // its property, then its existing graph owner, then the source control.
  const graphOwner=base.find(row=>row.ref==='state@1')??signalOwner
  const propertyOwners=new Map<string,typeof base[number]>()
  level.signals?.forEach((s,i)=>{
    if(s.property!=='latched'&&s.property!=='returning')return
    const control=level.objects.find(o=>o.id===s.object)?.controls?.find(c=>c.id===s.control)
    const owner=graphOwner??base.find(row=>row.ref===control?.type+'@1')
    if(owner)propertyOwners.set('/signals/'+i+'/property',owner)
  })
  const rows=base.map(row=>{
    if(!options.length)return row
    const features:Partial<Record<MechanicalFeature,1>>={}
    const featurePaths:Partial<Record<MechanicalFeature,string[]>>={}
    const owners=new Set(row.paths)
    for(const {feature,path} of options){
      const belongs=feature==='pan'||feature==='views'?row.ref==='orbit@1':
        feature==='pressGroups'?row.ref==='press@1':
        feature==='mechanicalEvents'?(path.startsWith('/links/')?row.ref==='link@1':row===propertyOwners.get(path)):
        row.category==='control'&&owners.has(path.slice(0,path.lastIndexOf('/'))+'/type')
      if(!belongs)continue
      features[feature]=1
      const paths=featurePaths[feature]??=[]
      paths.push(path)
    }
    return Object.keys(features).length?{...row,features,featurePaths}:row
  })
  if(!level.signals?.length)return rows
  const {order,info}=compileSignals(level)
  const plan={
    signals:order.map(s=>({...s,path:'/signals/'+level.signals!.indexOf(s),resolvedUnit:info.get(s.id)!.unit})),
    controls:level.objects.flatMap((o,i)=>o.controls?.map((c,j)=>({object:o.id,control:c.id,part:c.part,
      path:'/objects/'+i+'/controls/'+j,driver:c.driver??'input',range:[c.min,c.max]}))??[]),
    links:level.links?.map((l,i)=>({...l,path:'/links/'+i}))??[],
    outputs:level.outputs?.map((out,i)=>({...out,path:'/outputs/'+i}))??[]
  }
  const owner=signalOwner??propertyOwners.values().next().value??base[0]
  return rows.map(row=>row.ref===owner.ref?{...row,signalPlan:plan}:row)
}

/** Apply the entire batch to a copy. References and selectors are checked before it can be saved. */
export function editObjects(source:Level, edits:Edit[]):Level {
  validate('Level', source)
  if (!Array.isArray(edits) || !edits.length) error('/edits', 'expected a non-empty list')
  const next = structuredClone(source)
  next.revision++
  edits.forEach((e, i) => {
    const path = '/edits/' + i
    if (!record(e)) error(path, 'expected an object')
    const allowed = {
      add:['op','object'], clone:['op','id','newId','fields'], update:['op','id','fields'], remove:['op','id']
    }
    if (typeof e.op!=='string' || !Object.hasOwn(allowed, e.op)) error(path+'/op', 'unknown operation')
    for (const field of Object.keys(e)) {
      if (!allowed[e.op].includes(field)) error(path+'/'+field, 'unknown edit field')
    }
    if (e.op === 'add') {
      if (!record(e.object)) error(path+'/object', 'expected a complete object')
      next.objects.push(structuredClone(e.object))
      return
    }
    const index = next.objects.findIndex(o => o.id === e.id)
    if (index < 0) error(path+'/id', 'unknown object ' + e.id)
    if (e.op === 'remove') {
      next.objects.splice(index, 1)
      return
    }
    const fields = e.op === 'clone' && e.fields === undefined ? {} : e.fields!
    if (!record(fields) || Object.hasOwn(fields,'id') ||
        ('physics' in fields && !record(fields.physics))) error(path+'/fields', 'expected overrides without ID')
    const old = next.objects[index]
    const object = structuredClone({...old, ...fields, physics:{...old.physics, ...fields.physics}})
    if (fields.physics?.parts && !fields.physics.collider) delete object.physics.collider
    if (fields.physics?.collider && !fields.physics.parts) delete object.physics.parts
    if (e.op === 'clone') next.objects.push({...object, id:e.newId})
    else next.objects[index] = object
  })
  validate('Level', next)
  return next
}

// A07 also bundles the exported edit functions into the workshop entry point.
// Only the standalone author command owns argv in that case.
if (/\/author\.(ts|mjs|js)$/.test(import.meta.url) && process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const [op, a, b, out] = process.argv.slice(2)
    const json = (file:string) => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
    if (op === 'list') console.log(JSON.stringify(findCapabilities(a,b),null,2))
    else if (op==='search'){
      if(out)error('/','author search <类别或 "*"> <关键词>。含空格的关键词请加引号，例如 author search scene "自然 透视"')
      console.log(JSON.stringify(searchCapabilities(a,b),null,2))
    }
    else if (op==='inspect'){
      // A separate public registry can describe a component but cannot load it.
      // Legacy bundles may be deployed without an adjacent registry.
      const file=new URL('registry.json',import.meta.url)
      const declared=existsSync(file)?JSON.parse(readFileSync(file,'utf8'))
        .map((c:{id:string,version:number})=>c.id+'@'+c.version):[]
      const report=inspectCombination(process.argv.slice(3),declared)
      console.log(JSON.stringify(report,null,2))
      if(report.issues.length)process.exitCode=1
    }
    else if (op==='assets'||op==='parts'&&a&&process.argv.length===4){
      const catalog=resolve(process.env.CATALOG??(typeof __AUTHOR_KIT__!=='undefined'&&__AUTHOR_KIT__?'catalog':'../art-review/catalog'))
      const query=op==='assets'?assetOptions(process.argv.slice(3)):undefined
      try {
        const {entries,verify}=approvedCatalog(catalog)
        if(query){
          const report=searchAssets(entries,query.term,query)
          // Verify every displayed candidate against the pinned catalogue,
          // conversion proof and original GLB before returning any result.
          for(const asset of report.results)verify(asset)
          console.log(JSON.stringify(report,null,2))
        }else{
          const asset=entries.find(row=>row.id===a)
          if(asset)verify(asset)
          const result=queryParts(entries,a)
          console.log(JSON.stringify(result,null,2))
          if(result.status!=='verified')process.exitCode=1
        }
      }catch(error){
        const failed=query?{term:query.term,status:'受限',results:[]}:{asset:a,status:'forbidden',parts:[]}
        console.log(JSON.stringify({...failed,code:'E_PART_SOURCE',
          reason:error instanceof Error?error.message:String(error),next:'请恢复同版本已核验的完整工具包。'},null,2))
        process.exitCode=1
      }
    }
    else if (op==='assess'&&a&&!b){
      const report=assessDesign(json(a))
      console.log(JSON.stringify(report,null,2))
      if(report.proposal!=='A')process.exitCode=1
    }
    else if(op==='refs' && a)console.log(JSON.stringify(authorReferences(json(a)),null,2))
    else if (op === 'edit' && a && b && out) {
      const result = editObjects(json(a), json(b))
      writeFileSync(out, JSON.stringify(result,null,2)+'\n', {flag:'wx'})
      console.log(JSON.stringify({id:result.id, revision:result.revision, out}))
    } else error('/', 'author list [category] | search <category or "*"> <term> | inspect ID@major ... | assets [keyword] [--action control] [--drivable] | parts ID@major | assess design.json | refs level.json')
  } catch (e) {
    console.error(e instanceof Error ? e.message : e)
    process.exitCode = 1
  }
}
