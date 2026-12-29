import type {Level,Spec} from '../engine/types'
import {ContractError} from './errors'

type Scene=Level['scene']
const reserved=new Set(['back','reset','pan'])

export function checkCameraViews(scene:Scene,objects:ReadonlyMap<string,Spec>){
  const orbit=scene.orbit
  if(!orbit?.views)return
  const ids=new Set<string>()
  for(const [i,v] of orbit.views.entries()){
    const fail=(field:string,code:string,message:string):never=>{
      throw new ContractError('Level','/scene/orbit/views/'+i+'/'+field,code,message)
    }
    if(reserved.has(v.id))fail('id','E_CONFLICT','镜头操作已保留名称 '+v.id)
    if(ids.has(v.id))fail('id','E_DUPLICATE','重复的视图 '+v.id)
    ids.add(v.id)
    if(!v.label.trim())fail('label','E_REQUIRED','视图需要可见的按钮文字')
    if(v.zoom<(orbit.minZoom??.75)||v.zoom>(orbit.maxZoom??1.8))
      fail('zoom','E_RANGE','视图倍率超出 orbit 缩放限位')
    if(v.yaw!==undefined&&Math.abs(v.yaw)>(orbit.yawLimit??180))
      fail('yaw','E_RANGE','水平角超出 orbit.yawLimit')
    if(v.pitch!==undefined&&(v.pitch<(orbit.minPitch??25)||v.pitch>(orbit.maxPitch??85)))
      fail('pitch','E_RANGE','俯仰角超出 orbit 俯仰限位')
    if(v.focus){
      if(!objects.has(v.focus.object))fail('focus/object','E_REF','缺少聚焦物体 '+v.focus.object)
      // Exact roles belong to art placements and need not be driven controls.
      if(v.focus.part&&scene.art!=='art@1')
        fail('focus/part','E_PART_OWNER','聚焦部件需要 art@1 和对应机身的 partBindings')
    }
  }
}

// Each solution or case starts with an empty, single saved pose. Only the
// presence of that pose can be checked before drawing the actual view.
export function viewSequence(protocol:string,orbit:Scene['orbit']){
  const named=new Set(orbit?.views?.map(v=>v.id))
  let saved=false
  return (view:string,path:string)=>{
    if(named.has(view)){saved=true;return}
    if(view==='pan'&&orbit?.pan)return
    if(view==='reset'&&(orbit?.pan||named.size)){saved=false;return}
    if(view==='back'&&named.size){
      if(!saved)throw new ContractError(protocol,path,'E_SEQUENCE','尚无可返回的观察姿态')
      saved=false
      return
    }
    throw new ContractError(protocol,path,'E_REF','未配置视图或镜头操作 '+view)
  }
}
