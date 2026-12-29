import type { PlayScene } from './scene'
import { el } from './ui'

// Tab brings these controls onto the stage. A key uses the same down/up
// sequence as a picked part, including cancellation, quotas and interlocks.
export function keyboardParts(id:'c1'|'c2',world:PlayScene,signal:AbortSignal,locked:()=>boolean){
  const {sim,input}=world
  const group=document.createElement('div')
  group.className='assist'
  group.setAttribute('role','group')
  group.setAttribute('aria-label','键盘操作部件')
  group.innerHTML=id==='c1'?
    '<button data-body="tall">按高瓶泵头</button><button data-body="short">按矮瓶泵头</button>':
    '<label>壶盖 <input type="range" min="-70" max="0" step="10" value="-70" aria-label="壶盖角度，向右合盖，向左开盖"></label><button data-body="kettle">按手柄开关</button>'
  el('#stage').append(group)
  const canStart=()=>!locked()&&!sim.hold.events&&!input.busy()
  let owner:string|undefined
  const part=id==='c1'?'pump':'power'
  const cancel=()=>{
    if(owner)sim.controls.cancel(owner,part)
    owner=undefined
  }
  const buttons=Array.from(group.querySelectorAll('button'))
  for(const btn of buttons){
    const body=btn.dataset.body!
    const press=()=>{if(!owner&&canStart()&&sim.controls.down(body,part))owner=body}
    const release=()=>{
      if(owner!==body)return
      sim.controls.up(body,part,!locked())
      owner=undefined
    }
    for(const type of ['keydown','keyup'] as const)btn.addEventListener(type,event=>{
      if(event.key!==' '&&event.key!=='Enter')return
      event.preventDefault()
      if(!event.repeat)(type==='keydown'?press:release)()
    },{signal})
    btn.addEventListener('blur',cancel,{signal})
    btn.addEventListener('click',()=>{if(!owner){press();release()}},{signal})
  }
  window.addEventListener('blur',cancel,{signal})
  document.addEventListener('visibilitychange',cancel,{signal})
  const dial=group.querySelector('input')
  const lid=sim.controls.get('kettle','lid')
  dial?.addEventListener('input',()=>{
    if(!lid||!canStart()||!sim.controls.down('kettle','lid'))return
    const {min,max}=lid.spec
    sim.controls.drag('kettle','lid',(dial.valueAsNumber-min)/(max-min)-lid.ratio)
    sim.controls.up('kettle','lid',true)
  },{signal})
  return ()=>{
    for(const b of buttons){
      const item=sim.controls.get(b.dataset.body!,part)!
      b.disabled=!!sim.hold.events||!item.enabled
    }
    if(lid&&dial){
      dial.disabled=!!sim.hold.events||!lid.enabled
      if(!lid.active&&dial.valueAsNumber!==lid.committed)dial.value=String(lid.committed)
    }
  }
}
