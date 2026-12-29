import type {Control,PressGroup,Spec} from '../engine/types'
import {ContractError} from './errors'

function fail(path:string,code:string,detail:string):never{
  throw new ContractError('Level',path,code,detail)
}

// Shared by the installed profiles and author controls. The end positions
// and initial setting belong to the specific control, not to this table.
export function checkStops(stops:readonly {q:number,value:number}[],path:string,protocol='Level'){
  const range=(suffix:string,reason:string):never=>{
    throw new ContractError(protocol,path+suffix,'E_RANGE',reason)
  }
  if(!Array.isArray(stops)||stops.length<2||stops.length>10001)range('','档位表须有 2 至 10001 项')
  let direction=0
  for(const [i,stop] of stops.entries()){
    if(!Number.isFinite(stop?.q))range('/'+i+'/q','机械位置须为有限数')
    if(!Number.isFinite(stop?.value))range('/'+i+'/value','读数须为有限数')
    if(!i)continue
    const previous=stops[i-1]
    if(stop.q<=previous.q)range('/'+i+'/q','请按机械位置严格递增排列')
    const sign=Math.sign(stop.value-previous.value)
    if(!sign||direction&&sign!==direction)range('/'+i+'/value','读数须严格递增或严格递减')
    direction=sign
  }
}

export const binaryToggleRepair='二态保留 type=toggle，删除 partProfile 和 stops，initial 取 min 或 max，步骤用 anchor=center。'

export function checkControlOptions(c:Control,path:string){
  const {type,gesture,strict,stops,latch}=c
  const conflict=(field:string,reason:string)=>fail(path+'/'+field,'E_CONFLICT',reason)
  if(strict!==undefined&&(!['rotate','slide','hinge'].includes(type)||c.driver==='link'))
    conflict('strict','严格手势只适用于手动旋转、滑动或铰链')
  if(strict){
    if(gesture!=='axisDrag'&&!(gesture==='arcDrag'&&type!=='slide'))
      conflict('gesture','严格手势须明确选择 axisDrag 或旋转平面的 arcDrag')
    if(c.fallback)conflict('fallback','严格手势不允许水平回退')
    if(c.travel!==undefined)conflict('travel','严格手势使用实际机械行程')
  }
  if(stops){
    // Level checks precede layout resolution. Only the bound part can tell
    // us which calibrated action and replay point are actually available.
    if(type==='toggle'&&c.partProfile)
      conflict('stops',binaryToggleRepair+'多档请先用 author parts 核对部件支持且已安装的手动 rotate@1 或 slide@1、档案刻度和锚点。')
    if(type!=='rotate'&&type!=='slide'||c.driver==='link')
      conflict('stops','显式档位仅用于手动旋钮或拨杆')
    for(const field of ['steps','map','reverse','latch'])if(Object.hasOwn(c,field))
      conflict(field,'与显式档位 stops 互斥')
    checkStops(stops,path+'/stops')
    if(stops[0].q!==c.min)fail(path+'/stops/0/q','E_RANGE','首档位置必须等于 min')
    if(stops.at(-1)!.q!==c.max)fail(path+'/stops/'+(stops.length-1)+'/q','E_RANGE','末档位置必须等于 max')
    if(!stops.some(s=>s.q===c.initial))fail(path+'/initial','E_RANGE','初值必须位于已登记的档位')
  }
  if(latch){
    if(type!=='slide'||c.driver==='link')conflict('latch','两段锁扣仅适用于手动滑杆')
    if(!strict||gesture!=='axisDrag')conflict('latch','两段锁扣需要 strict=true 和 axisDrag')
    if(c.steps!==undefined)conflict('steps','锁扣需要连续行程')
    if(c.initial!==c.min&&c.initial!==c.max)fail(path+'/initial','E_RANGE','初值须在静止端点')
    if(latch.tripAt<=latch.catchAt)fail(path+'/latch/tripAt','E_RANGE','脱扣点必须高于卡点且不超过 1')
  }
}

type ModeKey=string|null
type Graph=Map<ModeKey,ModeKey[]>
function reachable(graph:Graph){
  const seen=new Set<ModeKey>([null])
  for(const key of seen)for(const next of graph.get(key)!)seen.add(next)
  return seen
}

function checkModes(group:PressGroup,path:string){
  const modes=new Map(group.modes.map((m,i)=>[m.key,{m,path:path+'/modes/'+i}]))
  const keys:ModeKey[]=[null,...modes.keys()]
  const next:Graph=new Map(keys.map(key=>[key,[]]))
  const prev:Graph=new Map(keys.map(key=>[key,[]]))
  function allow(from:ModeKey,to:ModeKey){
    next.get(from)!.push(to)
    prev.get(to)!.push(from)
  }
  // Selectable modes may transition in both directions. Only the separate
  // graph of mechanically linked keys must be acyclic.
  const done=new Set<string>(),stack=new Set<string>()
  function checkAlso(key:string){
    if(done.has(key))return
    const {m,path:at}=modes.get(key)!
    stack.add(key)
    for(const [j,other] of (m.also??[]).entries()){
      const p=at+'/also/'+j
      if(!modes.has(other))fail(p,'E_REF','共同按键须为本组主键 '+other)
      if(stack.has(other))fail(p,'E_CYCLE','共同按键循环 '+[...stack,other].join(' → '))
      checkAlso(other)
    }
    stack.delete(key)
    done.add(key)
  }
  for(const {m,path:at} of modes.values()){
    checkAlso(m.key)
    for(const [j,key] of (m.from??keys).entries()){
      if(key===m.key){
        if(m.from)fail(at+'/from/'+j,'E_CONFLICT','重复按压请使用 repeat')
        continue
      }
      if(key!==null&&!modes.has(key))fail(at+'/from/'+j,'E_REF','来源必须为空闲或本组主键 '+key)
      allow(key,m.key)
    }
    if(group.release||m.repeat==='release')allow(m.key,null)
  }
  const enter=reachable(next),exit=reachable(prev)
  for(const {m,path:at} of modes.values()){
    if(!enter.has(m.key))fail(at+'/from','E_DEPENDENCY','从空闲无法进入 '+m.key)
    if(!exit.has(m.key))fail(at+'/key','E_DEPENDENCY','无法从 '+m.key+' 回到空闲，请配置释放键或再次按压释放')
  }
}

export function checkPressGroups(body:Spec,path:string){
  if(!body.pressGroups&&!body.controls?.some(c=>c.latch?.cancelControl))return
  const controls=new Map(body.controls?.map(c=>[c.id,c]))
  const groups=new Set<string>(),assigned=new Map<string,string>()
  function claim(key:string,at:string){
    const c=controls.get(key)
    if(!c)fail(at,'E_REF','机身 '+body.id+' 没有按键 '+key)
    if(c.type!=='press')fail(at,'E_DEPENDENCY','需要本机身的 press 控件 '+key)
    if(assigned.has(key))fail(at,'E_CONFLICT','按键 '+key+' 已用于 '+assigned.get(key))
    assigned.set(key,at)
  }
  for(const [i,g] of (body.pressGroups??[]).entries()){
    const at=path+'/pressGroups/'+i
    if(groups.has(g.id))fail(at+'/id','E_DUPLICATE','重复的按键组 '+g.id)
    groups.add(g.id)
    const keys=new Set<string>()
    for(const [j,m] of g.modes.entries()){
      const p=at+'/modes/'+j+'/key'
      if(keys.has(m.key))fail(p,'E_DUPLICATE','重复的模式主键 '+m.key)
      keys.add(m.key)
      claim(m.key,p)
    }
    if(g.release)claim(g.release,at+'/release')
    checkModes(g,at)
  }
  for(const [i,c] of (body.controls??[]).entries()){
    const key=c.latch?.cancelControl
    if(key)claim(key,path+'/controls/'+i+'/latch/cancelControl')
  }
}
