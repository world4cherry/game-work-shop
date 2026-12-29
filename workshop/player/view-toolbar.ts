import type {Level} from '../engine/types'

type Orbit=NonNullable<Level['scene']['orbit']>
type ToolbarState={view:string|null,panMode:boolean,canBack:boolean,busy:boolean}
type SelectView=(id:string,event:MouseEvent)=>boolean

const paths={
  back:'M20 12H4m7-7-7 7 7 7',
  pan:'M12 2v20M2 12h20M9 5l3-3 3 3m-6 14 3 3 3-3M5 9l-3 3 3 3m14-6 3 3-3 3',
  reset:'M3 9V5a1 1 0 0 1 1-1h5m6 0h5a1 1 0 0 1 1 1v4M3 15v4a1 1 0 0 0 1 1h5m6 0h5a1 1 0 0 0 1-1v-4M8 12h8m-4-4v8'
}
function icon(key:keyof typeof paths){
  const ns='http://www.w3.org/2000/svg'
  const svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path')
  svg.setAttribute('viewBox','0 0 24 24')
  svg.setAttribute('aria-hidden','true')
  path.setAttribute('d',paths[key])
  svg.append(path)
  return svg
}

/** Mount only for scenes that opt in. Buttons remain stable while the camera moves. */
export function mountViewToolbar(options:Orbit,signal:AbortSignal,onSelect:SelectView){
  const buttons=new Map<string,HTMLButtonElement>()
  const root=document.createElement('section')
  const strip=document.createElement('div'),tools=document.createElement('div')
  root.id='view-toolbar'
  root.setAttribute('aria-label','观察视角')
  strip.dataset.viewStrip=''
  strip.setAttribute('role','group')
  strip.setAttribute('aria-label','选择视角')
  tools.className='view-tools'
  const body=document.body
  const restart=document.querySelector<HTMLButtonElement>('#reset')
  const restartName=restart?.getAttribute('aria-label')
  const restartTitle=restart?.getAttribute('title')
  let state:ToolbarState|undefined
  function add(parent:HTMLElement,id:string,label:string,title:string,symbol?:keyof typeof paths){
    const b=document.createElement('button'),caption=document.createElement('span')
    b.type='button'
    b.dataset.view=id
    b.title=title
    b.setAttribute('aria-label',label)
    if(symbol)b.append(icon(symbol))
    caption.textContent=label
    b.append(caption)
    b.addEventListener('click',event=>{
      if(!b.disabled&&state&&!state.busy)onSelect(id,event)
    },{signal})
    parent.append(b)
    buttons.set(id,b)
  }
  function update({view,panMode,canBack,busy}:ToolbarState){
    if(state&&state.view===view&&state.panMode===panMode&&state.canBack===canBack&&state.busy===busy)return
    const changed=!state||state.view!==view||state.panMode!==panMode
    state={view,panMode,canBack,busy}
    for(const [id,b] of buttons){
      b.disabled=busy||id==='back'&&!canBack
      if(changed&&id!=='reset'&&id!=='back')b.setAttribute('aria-pressed',String(id==='pan'?panMode:view===id))
    }
    if(changed){
      if(view!==null)body.dataset.currentView=view
      else delete body.dataset.currentView
      body.classList.toggle('view-panning',panMode)
      const mode=buttons.get('pan')
      if(mode)mode.title=panMode?'点此退出平移，恢复拖动空白处转动视角':'平移镜头，可用单指拖动空白处'
    }
  }
  if(!signal.aborted&&(options.views?.length||options.pan)){
    if(options.views?.length){
      add(tools,'back','返回','返回进入特写前的视角','back')
      for(const v of options.views)add(strip,v.id,v.label,(v.yaw===undefined?'聚焦 · ':'预设 · ')+v.label)
    }
    if(options.pan)add(tools,'pan','平移','平移镜头','pan')
    add(tools,'reset','重置镜头','重置镜头，保留操作进度','reset')
    root.append(tools)
    if(strip.childElementCount){
      root.append(strip)
      strip.addEventListener('wheel',event=>{
        if(event.ctrlKey||event.deltaX||!event.deltaY||strip.scrollWidth<=strip.clientWidth)return
        event.preventDefault()
        const unit=event.deltaMode===1?16:event.deltaMode===2?strip.clientWidth:1
        strip.scrollLeft+=event.deltaY*unit
      },{signal,passive:false})
    }
    const header=document.querySelector('header')!
    header.insertBefore(root,header.querySelector('.bar'))
    body.classList.add('view-enabled')
    restart?.setAttribute('aria-label','重新开始')
    restart?.setAttribute('title','重新开始，重置设备和镜头')
    update({view:null,panMode:false,canBack:false,busy:false})
    signal.addEventListener('abort',()=>{
      root.remove()
      body.classList.remove('view-enabled','view-panning')
      delete body.dataset.currentView
      if(restartName!=null)restart?.setAttribute('aria-label',restartName)
      else restart?.removeAttribute('aria-label')
      if(restartTitle!=null)restart?.setAttribute('title',restartTitle)
      else restart?.removeAttribute('title')
      buttons.clear()
    },{once:true})
  }
  return {buttons:buttons as ReadonlyMap<string,HTMLButtonElement>,update}
}
