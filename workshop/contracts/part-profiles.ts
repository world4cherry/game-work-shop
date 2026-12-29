import Ajv from 'ajv'
import type {PartsRecord} from './parts/records'
import {checkStops} from './mechanics'

/** Profile points are metres in the zero-pose node, like Part.anchor.point.
 *  They never replace the sealed joint axis, rest transform or pivot. */
export type PartProfile={
  id:string, asset:string, modelHash:string, partsHash:string, partId:string, label:string,
  anchors:Partial<Record<'rim'|'face',number[]>>, range:number[],
  stops?:{q:number,value:number}[], note:string
}
const hash={type:'string',pattern:'^[0-9a-f]{64}$'}
const text={type:'string',minLength:1}
const vector=(size:number)=>({type:'array',items:{type:'number'},minItems:size,maxItems:size})
const check=new Ajv({ownProperties:true}).compile<PartProfile>({
  type:'object',additionalProperties:false,
  required:['id','asset','modelHash','partsHash','partId','label','anchors','range','note'],
  properties:{
    id:{type:'string',pattern:'^[a-z][a-z0-9-]*@1$'},asset:text,modelHash:hash,partsHash:hash,
    partId:text,label:text,note:text,range:vector(2),
    anchors:{type:'object',additionalProperties:false,minProperties:1,properties:{rim:vector(3),face:vector(3)}},
    stops:{type:'array',items:{type:'object',additionalProperties:false,required:['q','value'],
      properties:{q:{type:'number'},value:{type:'number'}}}}
  }
})

// Validate the shipped data against the actual asset and original parts table.
// This is deliberately separate from the runtime visibility check on each pick.
export function checkProfile(data:unknown,record:PartsRecord|undefined,partsHash:string|undefined):asserts data is PartProfile{
  if(!check(data))throw Error('E_PROFILE_SCHEMA '+check.errors?.[0].instancePath+' '+check.errors?.[0].message)
  const path=' Profile '+data.id
  if(!record||data.asset!==record.id)throw Error('E_PROFILE_HASH'+path+' /asset 请核对模型版本。')
  if(data.modelHash!==record.sha256)throw Error('E_PROFILE_HASH'+path+' /modelHash 请核对原件摘要。')
  if(data.partsHash!==partsHash)throw Error('E_PROFILE_HASH'+path+' /partsHash 请核对部件表摘要。')
  const part=record.parts.find(p=>p.partId===data.partId)
  const joint=part?.joint
  if(!joint||joint.range==='unknown'||part.status!=='verified'||part.access!=='drive'||!part.anchor)
    throw Error('E_PROFILE_PART'+path+' /partId 请选择核准的可驱动部件。')
  const [lo,hi]=data.range
  if(lo>=hi||Array.isArray(joint.range)&&(lo<joint.range[0]||hi>joint.range[1]))
    throw Error('E_PROFILE_RANGE'+path+' /range 工作区间不得超过机械限位。')
  if(data.stops){
    checkStops(data.stops,'/'+data.id+'/stops','Profile')
    if(lo!==data.stops[0].q||hi!==data.stops.at(-1)!.q)
      throw Error('E_PROFILE_RANGE'+path+' /stops 刻度须覆盖工作区间两端。')
  }
  if(data.anchors.rim){
    const [x,y,z]=data.anchors.rim.map((v,i)=>v-joint.pivot[i])
    const [a,b,c]=joint.axis
    if(joint.kind!=='revolute'||Math.hypot(y*c-z*b,z*a-x*c,x*b-y*a)<1e-6)
      throw Error('E_PROFILE_ANCHOR'+path+' /anchors/rim 须使用远离旋转轴的表面点。')
  }
}
