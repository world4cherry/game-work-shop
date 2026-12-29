import type {Level} from '../engine/types'
import {ContractError} from './errors'
import {installedMechanicalFeatures,type MechanicalFeature} from './mechanical-features'

// Syntax can be recognised before an installed package supports execution.
// Collect exact references for the runtime, the author and the export check.
export function mechanicalReferences(level:Level){
  const refs:{feature:MechanicalFeature,path:string}[]=[]
  const orbit=level.scene.orbit
  for(const feature of ['pan','views'] as const)
    if(orbit?.[feature])refs.push({feature,path:'/scene/orbit/'+feature})
  level.objects.forEach((body,i)=>{
    const start='/objects/'+i
    if(body.pressGroups)refs.push({feature:'pressGroups',path:start+'/pressGroups'})
    body.controls?.forEach((control,j)=>{
      for(const feature of ['partProfile','strict','stops','latch'] as const)
        if(control[feature]!==undefined)refs.push({feature,path:start+'/controls/'+j+'/'+feature})
    })
  })
  level.signals?.forEach((s,i)=>{
    if(s.property==='latched'||s.property==='returning')
      refs.push({feature:'mechanicalEvents',path:'/signals/'+i+'/property'})
  })
  level.links?.forEach((link,i)=>{
    if('on' in link&&['latched','unlatched','returned'].includes(link.on.event))
      refs.push({feature:'mechanicalEvents',path:'/links/'+i+'/on/event'})
  })
  return refs
}

export function checkMechanicalSupport(level:Level){
  for(const {feature,path} of mechanicalReferences(level)){
    if(installedMechanicalFeatures[feature]!==1)
      throw new ContractError('Level',path,'E_FEATURE',feature+'@1 未装配，请通过 author inspect 核对可用选项。')
  }
}

export function checkViewSteps(steps:unknown[],base:string,protocol:string){
  if(installedMechanicalFeatures.viewClick===1)return
  const i=steps.findIndex(input=>Object.hasOwn(input as object,'view'))
  if(i>=0)throw new ContractError(protocol,base+'/'+i+'/view','E_FEATURE','viewClick@1 未装配，请查询 orbit@1。')
}
