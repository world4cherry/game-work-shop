import {Vector3} from 'three'
import type {Sim} from '../../workshop/engine/world'
import type {bindView} from '../../workshop/player/stage'

// The scene has eight identical faceplates. A tap on the visible bezel is an
// alternate way to operate *its* rocker. Direct part hits stay with the player.
export function bindPlates(canvas:HTMLCanvasElement,sim:Sim,ui:ReturnType<typeof bindView>,signal:AbortSignal,available:()=>boolean){
  let grip:{pointer:number;object:string;x:number;y:number}|undefined
  function pick(e:PointerEvent){
    const point=new Vector3()
    let direct=false
    const item=ui.pick(e,point,undefined,hit=>{direct=!!hit.target})
    if(!item||!sim.controls.get(item.s.id,'rocker')||point.y<item.s.position[1])return
    return {object:item.s.id,direct}
  }
  function cancel(){
    if(grip)sim.controls.cancel(grip.object,'rocker')
    grip=undefined
  }
  const options={signal,capture:true}
  canvas.addEventListener('pointerdown',e=>{
    if(grip){e.stopImmediatePropagation();cancel();return}
    if(!available()||sim.hold.events||!e.isPrimary||e.button!==0)return
    const hit=pick(e)
    if(!hit||hit.direct||!sim.controls.down(hit.object,'rocker'))return
    e.stopImmediatePropagation()
    grip={pointer:e.pointerId,object:hit.object,x:e.clientX,y:e.clientY}
    try{canvas.setPointerCapture(e.pointerId)}catch{cancel()}
  },options)
  function within(e:PointerEvent){
    return grip&&Math.hypot(e.clientX-grip.x,e.clientY-grip.y)<=9&&pick(e)?.object===grip.object
  }
  canvas.addEventListener('pointermove',e=>{
    if(grip?.pointer!==e.pointerId)return
    e.stopImmediatePropagation()
    if(!within(e))cancel()
  },options)
  canvas.addEventListener('pointerup',e=>{
    if(grip?.pointer!==e.pointerId)return
    e.stopImmediatePropagation()
    if(!within(e))return cancel()
    const {object}=grip
    // Release our own input lock before testing whether other input is busy.
    grip=undefined
    if(available())sim.controls.up(object,'rocker',true)
    else sim.controls.cancel(object,'rocker')
  },options)
  for(const ev of ['lostpointercapture','pointercancel'] as const)
    canvas.addEventListener(ev,e=>{if(grip?.pointer===e.pointerId)cancel()},{signal})
  for(const ev of ['blur','resize','orientationchange'])window.addEventListener(ev,cancel,{signal})
  return {cancel,get held(){return !!grip}}
}
