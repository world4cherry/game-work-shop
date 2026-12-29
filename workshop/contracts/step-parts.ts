import type {Control} from '../engine/types'
import {partProfile,partRecord} from './parts'

type Art={placements:{bind?:string,asset:string,partBindings?:Record<string,string>}[]}

// A role lives on a placement, not on the shared GLB. Resolve it only after
// validateArt has checked the complete descriptor and the asset identity.
export function validatePartSteps(art:Art,steps:unknown[],base:string,objects:{id:string,controls?:Control[]}[]=[]){
  const owners=new Map(art.placements.filter(p=>p.bind).map(p=>[p.bind,p]))
  for(const [index,input] of steps.entries()){
    const {target,part,anchor}=input as {target?:string,part?:string,anchor?:string}
    if(!part)continue
    const owner=owners.get(target)
    const bindings=owner?.partBindings
    const id=bindings&&Object.hasOwn(bindings,part)?bindings[part]:undefined
    const entry=owner&&id?partRecord(owner.asset)?.parts.find(p=>p.partId===id):undefined
    const path=base+'/'+index
    if(!entry)throw Error('E_PART_ROLE '+path+'/part '+JSON.stringify({object:target,role:part,
      available:Object.keys(bindings??{}),next:'核对 layout.json 中该机身的 partBindings，按角色填写步骤。'}))
    if(!entry.anchor)
      throw Error('E_PART_ANCHOR '+path+'/anchor '+target+'/'+part+' 请使用具备核准可见取点的部件。')
    if(anchor&&anchor!=='center'){
      const control=objects.find(o=>o.id===target)?.controls?.find(c=>c.part===part)
      const profile=control?.partProfile&&partProfile(owner!.asset,entry.partId,control.partProfile)
      if(!profile||!Object.hasOwn(profile.anchors,anchor))
        throw Error('E_PART_ANCHOR '+path+'/anchor '+target+'/'+part+' '+anchor+' 请绑定同一机身和部件的 partProfile 并使用档案列出的表面点。')
    }
  }
}
