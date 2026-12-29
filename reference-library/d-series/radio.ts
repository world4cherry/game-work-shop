import type { World } from './scene'
import { put, el, icon } from './ui'

const dials=[
  {part:'tuning',label:'调频',from:76,to:90,step:.05,source:'frequency'},
  {part:'volume',label:'音量',from:0,to:100,step:1,source:'volume'},
  {part:'antenna',label:'天线',from:0,to:90,step:1,source:'angle'}
] as const
type Dial=typeof dials[number]
function bar(id:string,name:string,guide:string){
  return '<div id="'+id+'" class="gauge"><div class="line"><h2>'+name+'</h2><span>'+guide+'</span><b></b></div>'+
    '<div class="rail" aria-hidden="true"><i></i></div></div>'
}

export function radioPanel(note:string){
  return '<div class="values">'+dials.map(d=>'<div><span>'+d.label+'</span><b id="'+d.source+'"></b></div>').join('')+'</div>'+
    bar('strength','本台强度','至少 60%')+bar('noise','邻台串扰','至多 50%')+
    '<div class="receiving"><b id="mode"></b><span id="lock"></span><div class="rail"><i></i></div></div>'+note+
    '<details id="fine"><summary>'+icon('tune')+'精细操作</summary><div class="sliders">'+
    dials.map(d=>'<label>'+d.label+'<input type="range" data-dial="'+d.part+'" min="'+d.from+'" max="'+d.to+'" step="'+d.step+'"></label>').join('')+
    '<button id="radio">拨回 RADIO</button></div></details>'
}

function setupSliders(world:World,signal:AbortSignal,blocked:()=>boolean) {
  const {sim,input}=world, {controls}=sim
  const rows=dials.map(d=>({d,field:el<HTMLInputElement>('[data-dial="'+d.part+'"]')}))
  let active:{dial:Dial;pointer?:number}|undefined
  function begin(dial:Dial,pointer?:number) {
    if(active)return active.dial===dial&&active.pointer===pointer
    if(blocked()||input.busy()||sim.hold.events||!controls.down('radio',dial.part))return false
    active={dial,pointer}
    return true
  }
  function end(accept:boolean) {
    if(!active)return
    const {dial}=active
    active=undefined
    if(!accept||blocked())controls.cancel('radio',dial.part)
    else controls.up('radio',dial.part,true)
  }
  const options={signal}
  const keys=new Set(['ArrowLeft','ArrowRight','ArrowDown','ArrowUp','PageDown','PageUp','End','Home'])
  for(const {d,field} of rows){
    field.addEventListener('pointerdown',e=>{
      if(!e.isPrimary||e.button!==0||!begin(d,e.pointerId))e.preventDefault()
    },options)
    field.addEventListener('keydown',e=>{
      if(keys.has(e.key)&&!begin(d))e.preventDefault()
    },options)
    field.addEventListener('keyup',e=>{
      if(keys.has(e.key)&&active?.dial===d&&active.pointer===undefined)end(true)
    },options)
    field.addEventListener('blur',()=>{if(active?.dial===d)end(false)},options)
    field.addEventListener('input',()=>{
      // Screen readers can issue a discrete edit without any pointer events.
      const discrete=!active
      if(discrete&&!begin(d)||active?.dial!==d)return
      const control=controls.get('radio',d.part)!
      // Higher readings mean smaller mechanical q for all three D1 controls.
      const ratio=(d.to-field.valueAsNumber)/(d.to-d.from)
      controls.drag('radio',d.part,ratio-control.ratio)
      if(discrete)end(true)
    },options)
  }
  window.addEventListener('pointerup',e=>{if(active?.pointer===e.pointerId)end(true)},options)
  window.addEventListener('pointercancel',e=>{if(active?.pointer===e.pointerId)end(false)},options)
  window.addEventListener('blur',()=>end(false),options)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)end(false)},options)
  // A slider and the canvas must never both capture a gesture.
  el('#world').addEventListener('pointerdown',e=>{
    if(active){e.stopImmediatePropagation();e.preventDefault()}
  },{capture:true,signal})
  const source=controls.get('radio','source')!
  const back=el<HTMLButtonElement>('#radio')
  back.addEventListener('click',()=>{
    if(active||input.busy()||blocked()||sim.hold.events||!controls.down('radio','source'))return
    const spec=source.spec
    const radio=spec.stops!.find(stop=>stop.value===1)!
    controls.drag('radio','source',(radio.q-spec.min)/(spec.max-spec.min)-source.ratio)
    controls.up('radio','source',true)
  },options)
  return ()=>{
    if(active&&(blocked()||!el<HTMLDetailsElement>('#fine').open))end(false)
    back.hidden=!!sim.signals.values.radioOn
    for(const {d,field} of rows){
      if(active?.dial===d)continue
      const value=Number(sim.signals.values[d.source])
      if(Math.abs(field.valueAsNumber-value)>d.step/2)field.valueAsNumber=value
    }
  }
}

export function bindRadio(world:World,signal:AbortSignal,blocked:()=>boolean) {
  const {sim}=world
  const refresh=setupSliders(world,signal,blocked)
  const controls=['tuning','volume','antenna','source'].map(part=>sim.controls.get('radio',part)!)
  function meter(which:string,value:number,ok:boolean){
    const n=Math.round(value*100)
    put('#'+which+' b',(ok?'✓ ':'')+n+'%')
    el('#'+which).classList.toggle('met',ok)
    el('#'+which+' i').style.width=value*100+'%'
  }
  return ()=>{
    refresh()
    const s=sim.signals.values
    const held=controls.some(c=>c.active)
    const frequency=Number(s.frequency),volume=Number(s.volume),angle=Number(s.angle)
    put('#frequency',frequency.toFixed(2)+' MHz')
    put('#volume',volume.toFixed(1)+'%')
    put('#angle',angle.toFixed(1)+'°')
    put('#mode',s.radioOn?'RADIO':'非电台')
    el('#frequency').classList.toggle('met',!!s.inBand)
    el('#volume').classList.toggle('met',!!s.quiet)
    meter('strength',Number(s.strength),!!s.strong)
    meter('noise',Number(s.noise),!!s.clear)
    const ticks=sim.signals.windows.ready.ticks
    put('#lock',held?'调节中':s.matched?'稳定 '+(Math.floor(ticks/6)/10).toFixed(1)+' / 1 秒':'待调谐')
    el('.receiving i').style.width=Math.min(100,ticks*100/60)+'%'
    let advice=''
    if(!s.radioOn)advice='把音源拨杆调回 RADIO，也可展开「精细操作」拨回。'
    else if(!s.inBand)advice='点「调频」，沿旋钮外缘转动。把频率调'+(frequency<84.5?'高':'低')+'到 84.5 MHz 附近。'
    else if(!s.quiet)advice='沿音量钮外缘转动，把音量调'+(volume>35?'低':'高')+'到 15%–35% 之间。'
    else if(!s.clear)advice='串扰太高。点「天线」看机背，沿圆弧把天线放低一点。'
    else if(!s.strong)advice='本台偏弱。把天线抬高一点，留意串扰别超过 50%。'
    else advice=held?'两表都合格了。松开全部控件，保持 1 秒。':'已对准。保持松手，等信号稳定。'
    put('#advice',advice)
  }
}
