import type {Level} from '../engine/types'
import type {controls} from './input'
import type {orbitCamera} from './orbit'
import {mountViewToolbar} from './view-toolbar'

export type ViewButton={
  left:number,top:number,width:number,height:number,visible:boolean,enabled:boolean,label:string
}
type Options=NonNullable<Level['scene']['orbit']>
type Input=Pick<ReturnType<typeof controls>,'busy'|'recordView'|'selectView'>
type Orbit=Pick<ReturnType<typeof orbitCamera>,'read'|'revision'>

function topmost(b:HTMLButtonElement,x:number,y:number){
  return b.contains(document.elementFromPoint(x,y))
}
function measure(b:HTMLButtonElement):ViewButton{
  const {left,top,width,height}=b.getBoundingClientRect()
  return {left,top,width,height,visible:width>0&&height>0&&b.checkVisibility?.({checkOpacity:true,checkVisibilityCSS:true})!==false&&
    topmost(b,left+width/2,top+height/2),enabled:!b.disabled,label:b.getAttribute('aria-label')??b.textContent??''}
}

// Match native activation to this exact press. A mobile browser may suppress
// the compatibility click for the first tap after a fast drag or pinch.
export function connectViewButtons(options:Options,signal:AbortSignal,input:Input,orbit:Orbit,
                                   draw:()=>number,ready:()=>boolean){
  let down:{id:string,pointer:number,revision:number,before:ReturnType<Orbit['read']>}|undefined
  let up:{id:string,pointer:number,revision:number,confirm?:ReturnType<Input['recordView']>,touchEnd?:number}|undefined
  let tap:{pointer:number,identifier:number,x:number,y:number,at:number}|undefined
  const busy=()=>input.busy()||!draw()||!ready()
  function clear(){down=up=tap=undefined}
  function activate(end:NonNullable<typeof up>){
    const accepted=input.selectView(end.id)
    end.confirm?.(accepted)
    return accepted
  }
  const toolbar=mountViewToolbar(options,signal,(id,e)=>{
    const end=up
    clear()
    if(!e.isTrusted||busy())return false
    const b=toolbar.buttons.get(id)!
    if(e.detail===0&&document.activeElement===b)return input.selectView(id)
    if(!end||id!==end.id||end.revision!==orbit.revision||
        'pointerId' in e&&typeof e.pointerId==='number'&&e.pointerId>0&&e.pointerId!==end.pointer)return false
    if(end.touchEnd!==undefined&&(e.timeStamp<end.touchEnd||e.timeStamp-end.touchEnd>500||
        'pointerType' in e&&e.pointerType!=='touch'||!topmost(b,e.clientX,e.clientY)))return false
    return activate(end)
  })
  const active=(e:PointerEvent,b:HTMLButtonElement)=>e.isTrusted&&e.isPrimary&&e.button===0&&
    !b.disabled&&!busy()&&topmost(b,e.clientX,e.clientY)
  // A new contact anywhere ends the preceding button's claim to a click.
  window.addEventListener('pointerdown',clear,{signal,capture:true})
  for(const [id,b] of toolbar.buttons){
    b.addEventListener('pointerdown',e=>{
      if(!active(e,b))return
      const before=orbit.read()
      down={id,pointer:e.pointerId,revision:orbit.revision,before}
      if(import.meta.env.MODE==='observe')input.recordView(e,id,measure(b),before,draw())
    },{signal})
  }
  window.addEventListener('pointerup',e=>{
    if(!down||down.pointer!==e.pointerId)return
    const {id,pointer,before,revision}=down
    down=undefined
    const b=toolbar.buttons.get(id)!
    const confirm=import.meta.env.MODE==='observe'?input.recordView(e,id,measure(b),before,draw()):undefined
    if(active(e,b)&&revision===orbit.revision)up={id,pointer,revision,confirm}
  },{signal,capture:true})
  // A short single tap needs both trusted pointer samples on the same
  // visible button. Scrolling, a second contact or interrupted input disarm it.
  // Consume the confirmation once, even when a later click does arrive.
  function matches(t:Touch|undefined){
    return !!(tap&&t&&t.identifier===tap.identifier&&Math.hypot(t.clientX-tap.x,t.clientY-tap.y)<=8)
  }
  const optionsTouch={signal,capture:true,passive:true}
  window.addEventListener('touchstart',e=>{
    if(!e.isTrusted||!down)return
    const t=e.changedTouches[0]
    if(e.touches.length!==1||!t||!e.composedPath().includes(toolbar.buttons.get(down.id)!))return clear()
    tap={pointer:down.pointer,identifier:t.identifier,x:t.clientX,y:t.clientY,at:e.timeStamp}
  },optionsTouch)
  window.addEventListener('touchmove',e=>{
    if(tap&&e.isTrusted&&(e.touches.length!==1||!matches(e.touches[0])))clear()
  },optionsTouch)
  window.addEventListener('touchend',e=>{
    if(!e.isTrusted||!tap)return
    const end=up,duration=e.timeStamp-tap.at
    const ok=end&&end.pointer===tap.pointer&&end.revision===orbit.revision&&
      duration>=0&&!e.defaultPrevented&&!e.touches.length&&
      e.changedTouches.length===1&&matches(e.changedTouches[0])&&
      e.composedPath().includes(toolbar.buttons.get(end.id)!)
    clear()
    if(!ok||!end||busy())return
    // Only short taps compensate for a missing click. A longer hold may
    // have opened a system menu, so wait for its own trusted native click.
    if(duration<500)activate(end)
    else up={...end,touchEnd:e.timeStamp}
  },optionsTouch)
  window.addEventListener('scroll',clear,optionsTouch)
  window.addEventListener('touchcancel',clear,optionsTouch)
  window.addEventListener('pointercancel',clear,{signal,capture:true})
  window.addEventListener('blur',clear,{signal})
  window.addEventListener('resize',clear,{signal})
  window.addEventListener('orientationchange',clear,{signal})
  document.addEventListener('visibilitychange',clear,{signal})
  function update(){
    const {view,panMode,canBack}=orbit.read()
    toolbar.update({view:view??null,panMode:!!panMode,canBack:!!canBack,busy:busy()})
  }
  function sample(){
    return Object.fromEntries([...toolbar.buttons].map(([id,b])=>[id,measure(b)]))
  }
  return {update,sample}
}
