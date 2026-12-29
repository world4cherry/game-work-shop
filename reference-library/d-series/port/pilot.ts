import { deck, limit, bedTop, type Shift } from './shift'
import type { PortView } from './view'

type Point={x:number;y:number}
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y)

// Grabbing a load, a camera drag and a pinch are distinct transactions.
// Losing a pointer must never be interpreted as a command to drop the box.
export function pilot(canvas:HTMLCanvasElement,view:PortView,shift:Shift,
  signal:AbortSignal,blocked:()=>boolean) {
  const contacts=new Map<number,Point>()
  let held:{id:number;start:Point;offset:number;moved:boolean;fresh:boolean;trim:number}|undefined
  let orbit=false,gesture=false,keys=0
  const local=(e:PointerEvent)=>{
    const r=canvas.getBoundingClientRect()
    return {x:e.clientX-r.left,y:e.clientY-r.top}
  }
  function cancel() {
    held=undefined
    gesture=orbit=false
    keys=0
    contacts.clear()
    shift.cancelDrop()
  }
  function command(p:Point){
    if(!held)return
    const deckX=view.project(deck,bedTop).x
    // A centred finger parks the motor above the lane. It never changes
    // the box position or velocity. Players can still lead the wind.
    const d=(p.x-deckX)/view.scale
    const center=p.x-held.offset*limit((Math.abs(d)-1)/2,0,1)
    const raw=view.railAt(center)-deck
    const distance=Math.abs(raw)
    // Ease into fine steering rather than snapping the entire width of
    // the bed to one point. Small offsets can compensate for the wind.
    const deadZone=shift.index===0?.35:.17
    const factor=limit((distance-deadZone)/(1.18-deadZone),0,1)
    shift.aim(deck+raw*factor)
    const dy=p.y-held.start.y
    const free=Math.max(16,view.scale*.85)
    const pull=Math.sign(dy)*Math.max(0,Math.abs(dy)-free)
    shift.winch(held.trim+pull/Math.max(48,view.scale*1.44))
  }
  function down(e:PointerEvent){
    if(blocked()||e.button!==0)return
    canvas.focus({preventScroll:true})
    canvas.setPointerCapture(e.pointerId)
    const p=local(e)
    contacts.set(e.pointerId,p)
    if(contacts.size>1||gesture){
      gesture=true
      held=undefined
      orbit=false
      shift.cancelDrop()
      return
    }
    const id=view.pick(p.x,p.y)
    const nearHook=view.project(shift.hook,shift.top+.2)
    const onHook=Math.abs(nearHook.x-p.x)<view.scale*1.3&&Math.abs(nearHook.y-p.y)<view.scale*1.2
    const fresh=shift.ready
    const pad=view.project(deck,bedTop)
    const overPad=Math.abs(pad.x-p.x)<view.scale*1.35&&Math.abs(pad.y-p.y)<view.scale*1.6
    if(!view.pan&&((fresh&&(id>=0||onHook))||shift.carrying&&(id===shift.index||onHook||overPad))){
      if(fresh&&!shift.pick(id>=0?id:shift.index))return
      shift.cancelDrop()
      const base=view.project(shift.target,bedTop)
      const offset=limit(p.x-base.x,-view.scale,view.scale)
      held={id:e.pointerId,start:p,offset,moved:false,fresh,trim:shift.request}
      if(!fresh&&id!==shift.index&&!onHook){
        held.offset=0
        command(p)
      }
    }else orbit=true
  }
  function move(e:PointerEvent){
    if(blocked())return
    const p=local(e),last=contacts.get(e.pointerId)
    if(!last){
      if(e.pointerType==='mouse'&&!contacts.size)
        canvas.style.cursor=view.pan?'move':view.pick(p.x,p.y)>=0?'pointer':'grab'
      return
    }
    if(e.pointerType==='mouse'&&!(e.buttons&1)){cancel();return}
    contacts.set(e.pointerId,p)
    if(gesture){
      const other=Array.from(contacts).find(([id])=>id!==e.pointerId)?.[1]
      if(other&&contacts.size===2)view.adjust(0,0,limit(distance(other,p)/Math.max(1,distance(other,last)),.8,1.25))
    }else if(held?.id===e.pointerId){
      if(Math.abs(p.x-held.start.x)>(shift.tries?2:4)||Math.abs(p.y-held.start.y)>Math.max(16,view.scale*.85))held.moved=true
      if(held.moved)command(p)
    }else if(orbit)view.adjust(p.x-last.x,p.y-last.y)
  }
  function end(e:PointerEvent){
    if(!contacts.delete(e.pointerId))return
    if(held?.id===e.pointerId){
      if(!blocked()&&e.type==='pointerup'){
        const p=local(e)
        const moved=held.moved||Math.abs(p.x-held.start.x)>(shift.tries?2:4)
        if(moved)command(p)
        if(moved||!held.fresh)shift.drop()
      }else shift.cancelDrop()
      held=undefined
    }
    if(!contacts.size)orbit=gesture=false
  }
  function key(e:KeyboardEvent){
    const arrows:Record<string,number>={ArrowRight:1,ArrowLeft:2,ArrowDown:4,ArrowUp:8}
    const bit=arrows[e.code]
    // Focus may have moved to a toolbar or dialog since keydown.
    if(e.type==='keyup'){
      if(bit)keys&=~bit
      return
    }
    if(blocked()||e.altKey||e.metaKey||e.ctrlKey||e.target instanceof HTMLButtonElement||e.target instanceof HTMLAnchorElement)return
    if(bit){
      keys|=bit
    }else if(e.type==='keydown'&&!e.repeat&&e.code==='Space'){
      if(shift.ready)shift.pick(shift.index)
      else if(shift.carrying)shift.drop()
    }else return
    e.preventDefault()
  }
  const opts={signal}
  canvas.addEventListener('pointerdown',down,opts)
  canvas.addEventListener('pointermove',move,opts)
  for(const name of ['pointerup','pointercancel','lostpointercapture'] as const)canvas.addEventListener(name,end,opts)
  canvas.addEventListener('contextmenu',e=>e.preventDefault(),opts)
  canvas.addEventListener('wheel',e=>{
    if(blocked())return
    e.preventDefault()
    if(!held)view.adjust(0,0,Math.exp(-limit(e.deltaY,-140,140)*.0016))
  },{signal,passive:false})
  window.addEventListener('blur',cancel,opts)
  window.addEventListener('keydown',key,opts)
  window.addEventListener('keyup',key,opts)
  return {cancel,get busy(){return contacts.size>0},get dragging(){return !!held},
    step(){
      const dir=Number(!!(keys&1))-Number(!!(keys&2))
      const vertical=Number(!!(keys&4))-Number(!!(keys&8))
      if(vertical&&!held)shift.winch(shift.request+.038*vertical)
      if(dir&&shift.carrying&&!held){
        const delta=dir*(Math.abs(shift.target-deck)<.7?.032:.082)
        shift.aim(shift.target+delta)
      }
    }}
}
