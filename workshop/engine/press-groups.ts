import type {Control,PressGroup} from './types'

type Member={
  state:{spec:Control,active:boolean,enabled:boolean,latched?:boolean}
  hold(pressed:boolean):void
}
type Change={control:string,kind:'latched'|'unlatched'}

// Resolve keys on one body. The selected primary determines which transitions are legal.
export function createPressGroup<T extends Member>(spec:PressGroup,ids:Map<string,T>){
  const modes=new Map(spec.modes.map(m=>[m.key,m]))
  const members=spec.modes.map(m=>ids.get(m.key)!)
  const rows=spec.release?[...members,ids.get(spec.release)!]:members
  for(const row of members)row.hold(false)
  let current:string|null=null

  // null is a valid release. An undefined target rejects only the transition.
  function target(key:string){
    if(key===spec.release)return null
    const mode=modes.get(key)!
    if(current===key)return mode.repeat==='release'?null:undefined
    return mode.from&&!mode.from.includes(current)?undefined:mode
  }
  function enabled(row:T){
    const mode=target(row.state.spec.id)
    return row.state.enabled&&(!mode?.also||mode.also.every(key=>ids.get(key)!.state.enabled))
  }
  function commit(key:string){
    const mode=target(key)
    if(mode===undefined)return
    const held=new Set(mode?[mode.key,...(mode.also??[])]:[])
    const exits:Change[]=[],entries:Change[]=[]
    for(const row of members){
      const control=row.state.spec.id,next=held.has(control)
      if(row.state.latched===next)continue
      row.hold(next)
      if(next)entries.push({control,kind:'latched'})
      else exits.push({control,kind:'unlatched'})
    }
    current=mode?.key??null
    return [...exits,...entries]
  }
  return {id:spec.id,rows,active:()=>rows.find(row=>row.state.active),enabled,commit}
}
