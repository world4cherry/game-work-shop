// Independent of the player, the replay driver and its observations. A script
// determines the source of each point before either clock sends an event.
import assert from 'node:assert/strict'

const pair=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)
const name=s=>typeof s==='string'&&s.length>0
const press=s=>s.type==='click'||s.type==='down'
const fields=['target','part','anchor','deltaView','world','view','repeat','x','y']

function kindOf(s){
  const sources=fields.filter(k=>s[k]!==undefined)
  const only=(...keys)=>keys.length===sources.length&&keys.every(k=>sources.includes(k))
  if(s.type==='wait'&&only())return 'wait'
  assert(['click','down','move','up'].includes(s.type),'INPUT_STEP')
  if(s.type==='click'&&only('view')&&name(s.view))return 'view'
  if(s.type==='click'&&only('repeat')&&s.repeat===true)return 'repeat'
  if(only('world')&&Array.isArray(s.world)&&s.world.length===3&&s.world.every(Number.isFinite))return 'world'
  if(only('x','y')&&pair([s.x,s.y]))return 'screen'
  if(name(s.target)){
    if(only('target'))return 'target'
    if(name(s.part)){
      if(only('target','part'))return 'part'
      if(only('target','part','anchor')){
        if(s.anchor==='center')return 'part'
        if(s.anchor==='rim'||s.anchor==='face')return 'surface'
      }
      if(!press(s)&&only('target','part','deltaView')&&pair(s.deltaView)&&
          s.deltaView.every(v=>Math.abs(v)<=2))return 'delta'
    }
  }
  assert.fail('INPUT_SOURCE')
}

// A formal offset is a property of one specific press. Neither a toolbar
// action nor a drag may consume or forward it to a later target.
export function inputPlan(steps,mode,offset){
  assert(offset===0||mode==='touch'&&offset===4,'E_OFFSET')
  const first=steps.findIndex(s=>s.type!=='wait')
  if(offset)assert(first!==-1&&press(steps[first])&&steps[first].target&&!steps[first].view,
    'E_OFFSET_TARGET first press must target an object or part')
  let held,canRepeat=false
  return steps.map((step,index)=>{
    const kind=kindOf(step)
    if(kind==='wait')return {kind,shift:0}
    if(press(step)){
      assert(!held,'INPUT_CAPTURE')
      if(kind==='repeat')assert(canRepeat,'REPEAT')
      canRepeat=kind!=='view'
      if(step.type==='down')held=step
    }else{
      assert(held,'INPUT_CAPTURE')
      // A captured part may be dragged to a world or screen point. Only
      // another declared part would change the owner of that gesture.
      if(step.part)
        assert(step.target===held.target&&step.part===held.part,'INPUT_CAPTURE')
      if(step.type==='up')held=undefined
    }
    return {kind,shift:index===first?offset:0}
  })
}

// Use the declared role even when an adjacent part was the actual hit.
// A calibrated surface and its centre have independent lines of sight.
export function receiptPoint(step,hit){
  assert(name(step.target)&&hit?.hitId===step.target&&
    (hit.hitPart??undefined)===step.part&&step.view===undefined&&step.deltaView===undefined,'PART_HIT')
  if(!step.part){
    assert(step.anchor===undefined&&hit.visible===true&&pair(hit.center),'visible center required')
    return hit.center
  }
  const key=step.anchor??'center'
  if(key==='center'){
    assert(hit.partVisible===true&&pair(hit.partCenter),'visible center required')
    if(hit.partAnchors?.center!==undefined)assert.deepEqual(hit.partAnchors.center,hit.partCenter,'part center')
    return hit.partCenter
  }
  assert(key==='rim'||key==='face','unknown part anchor')
  const surface=hit.partSurfaces?.[key],point=hit.partAnchors?.[key]
  assert(pair(point)&&surface?.visible===true&&surface.reason===null,'visible surface required')
  assert.deepEqual(surface.point,point,'surface point')
  return point
}

// A visible point alone cannot prove which part received the press. Check
// the frontmost mesh even for a centre hit on a multi-control object.
export function firstPartHit(step,item,e){
  const h=e.ray?.hits?.[0]
  assert(h?.nodePath&&Number.isSafeInteger(e.gestureId)&&e.gestureId>0,'PART_HIT')
  assert.deepEqual([h.id,h.part,h.partId,h.nodePath,e.hitId,e.hitPart,e.hitPartId,e.nodePath,
    e.controlId,e.partProfile,e.partVisible,e.partCenter],
    [step.target,step.part,item.partId,item.nodePath,step.target,step.part,item.partId,item.nodePath,
      item.controlId,item.partProfile,item.visible,item.center],'PART_HIT')
}
