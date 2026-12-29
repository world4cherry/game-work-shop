import type {Control,Level,PressGroup,PressMode} from '../engine/types'

type GroupState={group:PressGroup,mode?:PressMode}
type Expected={control:string,kind:string,sequence:number,source?:string,group?:string}
function includes(mode:PressMode|undefined,id:string){
  return mode?.key===id||mode?.also?.includes(id)===true
}
function requireAt(value:unknown,path:string):asserts value{
  if(!value)throw Error('E_TRACE '+path+' inconsistent press group')
}

// Reconstruct the committed mode from actual receipts. Never infer the
// mode from the final pose: a single step can contain several releases.
export function observePressGroups(level:Pick<Level,'objects'>,input:any[]){
  const memberships=new Map<string,GroupState>()
  for(const o of level.objects)for(const group of o.pressGroups??[]){
    const state:GroupState={group}
    for(const {key} of group.modes)memberships.set(o.id+'/'+key,state)
    if(group.release)memberships.set(o.id+'/'+group.release,state)
  }
  // The solver records the disabled pose first. input.sync() then releases
  // the pointer at that tick, and the next frame receives the cancellation.
  const disabled=new Map<number,any>()
  if(memberships.size)for(const e of input)
    if(e.type==='pointercancel'&&e.termination==='locked'&&e.pressGroup)disabled.set(e.pressSequence,e)
  let last=0
  let down:{key:string,q:number,held:boolean,sequence:number,gesture:number}|undefined
  function reconcile(object:string,spec:Control,e:any,path:string){
    const key=object+'/'+spec.id
    const state=memberships.get(key)
    if(!state)return
    const {group,mode}=state
    const held=includes(mode,spec.id)
    requireAt(e?.pressGroup===group.id&&e.controlId===spec.id&&e.capturedId===object,path+'/pressGroup')
    if(e.type==='pointerdown'){
      requireAt(!down&&Number.isSafeInteger(e.pressSequence)&&e.pressSequence>last,path+'/pressSequence')
      last=e.pressSequence
      requireAt(Number.isFinite(e.pressQ)&&e.pressQ>=spec.min&&e.pressQ<=spec.max&&
        (spec.id===group.release||e.pressQ===(held?spec.pressed:spec.initial)),path+'/pressQ')
      down={key,q:e.pressQ,held,sequence:last,gesture:e.gestureId}
    }
    requireAt(down&&key===down.key&&e.gestureId===down.gesture&&e.pressSequence===down.sequence&&
      e.wasLatched===down.held&&e.pressQ===down.q,path+'/pressSequence')
    const expected:Expected[]=[]
    const sequence=down.sequence
    const up=e.type==='pointerup'
    if(up)requireAt(typeof e.moved==='boolean'&&typeof e.restRelease==='boolean'&&
      e.tap===(e.inside&&!e.moved)&&(!e.restRelease||e.tap),path+'/tap')
    const click=up&&e.tap
    let activate=false
    if(click){
      const next=group.modes.find(m=>m.key===spec.id)
      const repeat=mode?.key===spec.id
      activate=group.release===spec.id||(repeat?mode.repeat==='release':
        !!next&&(!next.from||next.from.includes(mode?.key??null)))
      if(activate){
        expected.push({kind:'activate',control:spec.id,sequence})
        state.mode=repeat?undefined:next
        for(const kind of ['unlatched','latched']){
          for(const {key:control} of group.modes){
            const before=includes(mode,control),after=includes(state.mode,control)
            if(before!==after&&after===(kind==='latched'))
              expected.push({kind,control,sequence,source:spec.id,group:group.id})
          }
        }
      }
      expected.push({kind:'released',control:spec.id,sequence})
    }
    requireAt(e.activated===activate&&e.latched===includes(state.mode,spec.id),path+'/activated')
    if(e.type!=='pointerdown'&&e.type!=='pointermove')down=undefined
    return expected
  }
  function pose(object:string,spec:Control,s:any,path:string,tick:number){
    const key=object+'/'+spec.id
    const state=memberships.get(key)
    if(!state||state.group.release===spec.id)return
    const held=includes(state.mode,spec.id)
    requireAt(s.latched===held&&s.committed===(held?spec.pressed:spec.initial),path+'/latched')
    const end=down?.key===key?disabled.get(down.sequence):undefined
    const cut=end&&end.tick===tick&&end.gestureId===down?.gesture&&end.capturedId===object&&end.controlId===spec.id
    requireAt(s.active===(down?.key===key&&!cut)&&s.q===(s.active||held?spec.pressed:spec.initial),path+'/pressQ')
  }
  return {reconcile,pose}
}
