import type {Sim} from '../../workshop/engine/world'

// A large second hit surface for the existing tiny trigger. The same engine
// control owns down, the entire qualification interval, return and cancellation.
export function bindTrigger(button:HTMLButtonElement,sim:Sim,signal:AbortSignal,available:()=>boolean) {
  let pointer:number|undefined,key='',x=0,y=0
  const down=()=>!sim.hold.events&&available()&&sim.controls.down('bottle','trigger')
  function cancel(){
    if(pointer!==undefined||key)sim.controls.cancel('bottle','trigger')
    pointer=undefined
    key=''
    button.classList.remove('pressed')
  }
  function up(){
    pointer=undefined
    key=''
    button.classList.remove('pressed')
    sim.controls.up('bottle','trigger',true)
  }
  function inside(e:PointerEvent){
    const r=button.getBoundingClientRect()
    return e.clientX>=r.left&&e.clientX<r.right&&e.clientY>=r.top&&e.clientY<r.bottom&&
      Math.hypot(e.clientX-x,e.clientY-y)<=12
  }
  button.addEventListener('pointerdown',e=>{
    if(e.button!==0||!e.isPrimary||!down())return
    pointer=e.pointerId
    x=e.clientX;y=e.clientY
    button.classList.add('pressed')
    try{button.setPointerCapture(pointer)}catch{cancel()}
  },{signal})
  button.addEventListener('pointermove',e=>{if(e.pointerId===pointer&&!inside(e))cancel()},{signal})
  button.addEventListener('pointerup',e=>{if(e.pointerId===pointer)inside(e)?up():cancel()},{signal})
  for(const ev of ['lostpointercapture','pointercancel'] as const)
    button.addEventListener(ev,e=>{if(e.pointerId===pointer)cancel()},{signal})
  button.addEventListener('keydown',e=>{
    if(e.code!=='Space'&&e.code!=='Enter')return
    e.preventDefault()
    if(!e.repeat&&down()){key=e.code;button.classList.add('pressed')}
  },{signal})
  button.addEventListener('keyup',e=>{if(key&&e.code===key)up()},{signal})
  for(const ev of ['blur','resize'])window.addEventListener(ev,cancel,{signal})
  button.addEventListener('blur',cancel,{signal})
  return {cancel,get held(){return pointer!==undefined||!!key}}
}
