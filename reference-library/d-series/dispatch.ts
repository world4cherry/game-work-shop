import { dt } from '../../workshop/engine/world'
import { effects } from './scene'
import type { Lesson } from './models'
import { el } from './ui'
import { Shift } from './port/shift'
import { portView } from './port/view'
import { headsUp } from './port/hud'
import { pilot } from './port/pilot'
import { machinery } from './port/audio'
import './port/hud.css'

export function dispatch(lesson:Lesson,canvas:HTMLCanvasElement,signal:AbortSignal,
  locked:()=>boolean,complete:()=>void,report:(error:unknown)=>void){
  let last=performance.now(),pending=0,raf=0,ended=false
  const audio=machinery(signal,()=>effects.audioState().enabled&&!locked()&&!ended)
  const shift=new Shift(lesson.level,cue=>{
    audio.cue(cue)
    if(cue==='finish')effects.play('win')
    if(cue==='grip'||cue==='land')effects.impact('metal','metal',cue==='land'?2:1)
  })
  signal.addEventListener('abort',()=>shift.dispose(),{once:true})
  const view=portView(canvas,signal,shift)
  const input=pilot(canvas,view,shift,signal,()=>locked()||shift.phase==='done')
  const hud=headsUp(shift,view)
  const opts={signal}
  function refocus(){
    if(!locked()&&!ended)canvas.focus({preventScroll:true})
  }
  // A mouse/touch camera change should not consume the next Space press.
  // A keyboard user can still Tab through and activate toolbar buttons.
  for(const b of document.querySelectorAll<HTMLButtonElement>('[data-view], #pan, #zoom-in, #zoom-out, #sound')){
    b.addEventListener('click',e=>{if(e.detail||e.isTrusted===false)refocus()},opts)
  }
  function pause(){
    input.cancel()
    last=performance.now()
    pending=0
    if(locked())effects.pause()
    else effects.resume()
    audio.sync()
  }
  for(const id of ['#help','#credit'])el(id).addEventListener('click',pause,opts)
  el('#sound').addEventListener('click',audio.sync,opts)
  el('#sheet').addEventListener('close',pause,opts)
  el('#sheet').addEventListener('close',refocus,opts)
  document.addEventListener('visibilitychange',pause,opts)
  for(const b of document.querySelectorAll<HTMLButtonElement>('[data-view],#pan')){
    b.addEventListener('click',()=>{
      if(!locked()&&!ended&&!input.busy)view.select(b.dataset.view??'pan')
    },opts)
  }
  for(const [id,factor] of [['zoom-in',1.19],['zoom-out',1/1.19]] as const){
    el('#'+id).addEventListener('click',()=>{if(!locked()&&!input.busy&&!ended)view.adjust(0,0,factor)},opts)
  }
  function frame(now:number){
    if(signal.aborted)return
    try{
      if(!locked()){
        pending+=Math.max(0,Math.min(.16,(now-last)/1000))
        while(pending>=dt){input.step();shift.step();pending-=dt}
        view.draw()
        hud(input.dragging)
        audio.update(shift)
        if(shift.phase==='done'){
          ended=true
          audio.sync()
          complete()
          return
        }
      }
      last=now
      raf=requestAnimationFrame(frame)
    }catch(e){if(!signal.aborted)report(e)}
  }
  const resize=new ResizeObserver(()=>{if(ended&&!signal.aborted)view.draw()})
  resize.observe(canvas)
  signal.addEventListener('abort',()=>{cancelAnimationFrame(raf);resize.disconnect()},{once:true})
  el('#loading').hidden=true
  audio.sync()
  last=performance.now()
  frame(performance.now())
}
