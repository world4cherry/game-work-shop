import type {Output} from '../engine/types'
import type {ControlState} from '../engine/controls'

export type Reading=Output&{value:number|boolean,ratio:number,text:string}
export function readOutputs(specs:Output[],values:Record<string,number|boolean>):Reading[]{
  return specs.map(spec=>{
    const value=values[spec.source]
    const [low,high]=spec.range??[0,1]
    const ratio=typeof value==='boolean'?Number(value):Math.min(1,Math.max(0,(value-low)/(high-low)))
    if(!Number.isFinite(ratio))throw Error('E_OUTPUT_VALUE '+spec.source)
    const text=spec.mode==='text'?(typeof value==='boolean'?(value?'是':'否'):String(Number(value.toFixed(3)))):
      Math.round(100*ratio)+'%'
    return {...spec,...(spec.mode==='lamp'?{color:spec.color??'#ffc14d'}:{}),value,ratio,text}
  })
}

export function signalLevels(rows:Reading[]){
  let gain:number|undefined,noise:number|undefined
  for(const row of rows)if(row.type==='signalAudio'){
    if(row.mode==='gain')gain=row.ratio
    else noise=row.ratio
  }
  return gain===undefined&&noise===undefined?{gain:0,noise:0}:{gain:gain??1,noise:noise??1}
}

// Logic is frozen on success. Finish any outstanding spring motion using
// presentation time only, without stepping a control or emitting new events.
export function displayedPosition(state:ControlState,presentationSeconds:number){
  const {q,spec}=state
  if(spec.type!=='press'||state.latched||presentationSeconds<=0||q===spec.initial)return q
  const full=Math.abs(spec.pressed!-spec.initial)
  const distance=Math.abs(q-spec.initial)
  const travel=full*60*presentationSeconds/(spec.returnSteps??6)
  if(presentationSeconds>=.35||travel>=distance-1e-12)return spec.initial
  return q+Math.sign(spec.initial-q)*travel
}

// Lamps are rendered on the selected mesh. Text, progress and all audible
// channels remain visible when muted or when Web Audio is unavailable.
export function mountSignalPanel(specs:Output[],before:HTMLElement,signal:AbortSignal){
  const panel=document.createElement('section')
  panel.id='signal-panel'
  panel.setAttribute('aria-label','设备状态')
  const fields=specs.map(spec=>{
    if(spec.mode==='lamp')return
    const row=document.createElement('div'),caption=document.createElement('span')
    const value=document.createElement('strong')
    caption.textContent=spec.label!
    row.dataset.mode=spec.mode
    row.dataset.source=spec.source
    row.append(caption,value)
    if(spec.mode!=='text'){
      row.setAttribute('role','meter')
      row.setAttribute('aria-label',spec.label!)
      row.setAttribute('aria-valuemin','0')
      row.setAttribute('aria-valuemax','100')
    }
    if(spec.type==='indicator'&&spec.color)row.style.setProperty('--signal-color',spec.color)
    panel.append(row)
    return {row,value}
  })
  if(panel.childElementCount){
    before.before(panel)
    signal.addEventListener('abort',()=>panel.remove(),{once:true})
  }
  return (readings:Reading[])=>{
    fields.forEach((field,index)=>{
      if(!field)return
      const {row,value}=field,{ratio,text,mode}=readings[index]
      if(value.textContent===text)return
      value.textContent=text
      if(mode!=='text'){
        row.setAttribute('aria-valuenow',String(Math.round(100*ratio)))
        row.style.setProperty('--reading',Math.round(100*ratio)+'%')
      }
    })
  }
}
