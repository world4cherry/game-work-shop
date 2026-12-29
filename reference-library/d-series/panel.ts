import type { World } from './scene'
import type { Key } from './models'
import { el, icon, put } from './ui'
import { radioPanel, bindRadio } from './radio'

export const rail=(id:string)=>'<div class="rail" aria-hidden="true"><i id="'+id+'"></i></div>'
export function fill(id:string,r:number) {
  const style=el('#'+id).style
  const width=Math.max(0,Math.min(1,r))*100+'%'
  if(style.width!==width)style.width=width
}
export const note='<div class="cue" role="status">'+icon('hint')+'<span id="advice"></span></div>'

export function panel(key:Exclude<Key,'d3'>) {
  if(key==='d1')return radioPanel(note)
  return '<div class="line"><h2>烘烤档位</h2><b id="grade"></b></div>'+
    '<div class="stops" role="group" aria-label="辅助选档">'+[1,2,3,4,5].map(n=>'<button data-grade="'+n+'" aria-label="转到 '+n+' 档">'+n+'</button>').join('')+'</div>'+
    '<div class="legend"><span>松软</span><span>焦脆</span></div>'+
    '<div class="cycle"><div class="line"><h2 id="state"></h2><span id="reading"></span></div>'+rail('timer')+'</div>'+note+
    '<details id="fine"><summary>'+icon('tune')+'精细操作</summary><div class="adjust">'+
    '<button data-step="-1">减一档</button><button data-step="1">加一档</button>'+
    '<button id="press">下压</button><button id="cancel">取消烘烤</button></div></details>'
}

export function bindPanel(key:Exclude<Key,'d3'>, world:World, signal:AbortSignal, blocked:()=>boolean) {
  if(key==='d1')return bindRadio(world,signal,blocked)
  const {sim,input}=world
  const {controls}=sim
  const dial=controls.get('toaster','dial')!
  const lever=controls.get('toaster','lever')!
  const cancel=controls.get('toaster','cancel')!
  const latch=lever.spec.latch!
  const steps=Array.from(document.querySelectorAll<HTMLButtonElement>('[data-step]'))
  const down=el<HTMLButtonElement>('#press'),abort=el<HTMLButtonElement>('#cancel')
  // Accessibility actions still pass through the workshop's complete gesture
  // and latch rules. No button writes a signal or a victory state.
  function act(part:string,ratio?:number) {
    if(blocked()||input.busy()||sim.hold.events||!controls.down('toaster',part))return
    if(ratio!==undefined)controls.drag('toaster',part,ratio-controls.get('toaster',part)!.ratio)
    controls.up('toaster',part,true)
  }
  for(const button of steps)button.addEventListener('click',()=>{
    const stop=dial.spec.stops!.find(s=>s.value===dial.value+Number(button.dataset.step))
    if(stop)act('dial',(stop.q-dial.spec.min)/(dial.spec.max-dial.spec.min))
  },{signal})
  down.addEventListener('click',()=>act('lever',0),{signal})
  abort.addEventListener('click',()=>act('cancel'),{signal})
  el('#fine').addEventListener('keydown',e=>{
    if(e.key==='Enter'&&e.repeat)e.preventDefault()
  },{signal})

  const marks=document.querySelectorAll<HTMLButtonElement>('[data-grade]')
  for(const mark of marks)mark.addEventListener('click',()=>{
    const stop=dial.spec.stops!.find(s=>s.value===Number(mark.dataset.grade))!
    act('dial',(stop.q-dial.spec.min)/(dial.spec.max-dial.spec.min))
  },{signal})
  let previousGrade=-1
  return ()=>{
    const v=sim.signals.values
    const right=v.correct===true
    const depth=1-lever.ratio
    const released=lever.returnSource
    let advice=right?'沿槽向下拖动黑色压杆，过卡位再松手。':'点「旋钮」放大，沿外缘把红点转到 4 档。也可以点色卡选档。'
    let state='准备烘烤', reading='0 / 3 秒', progress=0
    if(v.served) {
      state='压杆已回顶'
      reading='3 / 3 秒'
      progress=1
      advice=cancel.active?'已回顶。松开 CANCEL，完成出餐。':'两片吐司烤好了。'
    } else if(lever.returning) {
      state=v.qualified?'烤好，正在弹起':released==='complete'?'档位不符，正在弹起':'已取消，正在回顶'
      reading='回程中'
      progress=world.heat
      advice='等压杆回到顶部。'
    } else if(lever.latched) {
      state=right?'烘烤中':'烘烤中 · 档位不符'
      progress=world.heat
      reading=(Math.floor(30*progress)/10).toFixed(1)+' / 3 秒'
      advice=right?'等待吐司弹起。按 CANCEL 或再次深压可以中止。':'当前是 '+dial.value+' 档。按 CANCEL 或再压到底，回顶后重新选档。'
      if(cancel.active)advice='在取消键上松手可停止本轮烘烤。'
      else if(lever.active)advice='再向下压到底会立即脱扣。'
    } else if(lever.active) {
      state=depth>=latch.catchAt?'已过卡位':'继续下压'
      reading=Math.round(depth*100)+'%'
      progress=depth
      advice=depth>=latch.catchAt?'松手，压杆会卡住并开始烘烤。':'沿槽向下拖，达到 '+Math.round(latch.catchAt*100)+'% 后松手。'
    } else if(dial.active) {
      state='正在选档'
      advice=right?'红点对准 4 了，松手后下压。':'沿数字外圈移动，别穿过旋钮中心。'
    } else if(released) {
      state=released==='complete'?'请重烤':'已取消 · 压杆回顶'
      advice=right?'保留了 4 档，重新下压就能再烤。':'请把红点转到 4 档，再压下手柄。'
    }
    if(input.gauge?.detached&&input.gauge.held)advice='请先松开压杆。'
    else if(input.gauge?.dragIssue)advice=input.partNotice||'从旋钮外缘沿弧线拖动。'
    if(dial.value!==previousGrade) {
      previousGrade=dial.value
      for (const mark of marks){
        const selected=Number(mark.dataset.grade)===dial.value
        mark.classList.toggle('current',selected)
        mark.setAttribute('aria-pressed',String(selected))
      }
      put('#grade',dial.value+' 档')
    }
    for (const mark of marks)mark.disabled=!dial.enabled
    for(const b of steps)b.disabled=!dial.enabled||dial.value=== (Number(b.dataset.step)>0?5:1)
    down.disabled=!!lever.returning
    abort.disabled=!lever.latched||cancel.active
    put('#press',lever.latched?'再压到底':'下压')
    put('#state',state)
    put('#reading',reading)
    put('#advice',advice)
    fill('timer',progress)
  }
}
