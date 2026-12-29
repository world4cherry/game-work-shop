import type {Page} from 'playwright'
import {isDeepStrictEqual as same} from 'node:util'
import type {Step} from './replay-core'

type Box={left:number,top:number,width:number,height:number}
type Viewport={width:number,height:number}
type IO=<T>(work:Promise<T>)=>Promise<T>

export function isViewClick(s:Step){
  return s.type==='click'&&typeof s.view==='string'&&s.view.length>0&&
    Number.isSafeInteger(s.durationMs)&&s.durationMs>=0&&Number.isSafeInteger(s.timeoutMs)&&s.timeoutMs>0&&
    Object.keys(s).every(k=>['type','view','durationMs','timeoutMs'].includes(k))
}

// Runs in the page. Read the browser's actual hit target as well as the
// last draw. A hidden or disabled button cannot be fixed by dispatching.
export function readViewButton(view:string){
  const state=(window as any).observe(-1,-1,Number.MAX_SAFE_INTEGER)
  const draw=state.draws.at(-1)
  if(!state.ready||state.paused||state.presentation?.active||state.capture)return {error:'blocked'}
  if(!draw||draw.tick!==state.tick||draw.seq!==state.rendered)return {error:'stale'}
  // During a canvas drag the toolbar is disabled. Its last busy draw
  // cannot describe the toolbar after an already received pointerup.
  if(draw.received<state.raw.received){
    const last=(window as any).observe(-2).input.at(-1)
    if(last?.type==='pointerup'&&last.gesture!=='view'&&last.seq===state.raw.received)
      return {released:{draw:draw.seq,seq:last.seq}}
    return {error:'stale'}
  }
  if(state.viewReady===false)return {error:'stale'}
  const buttons=[...document.querySelectorAll<HTMLButtonElement>('button[data-view]')]
    .filter(el=>el.dataset.view===view)
  if(buttons.length!==1)return {error:buttons.length?'duplicate':'missing'}
  const button=buttons[0]
  if(button.matches(':disabled')||button.closest('[inert],[aria-disabled="true"]'))return {error:'disabled'}
  if(button.closest('[hidden],[aria-hidden="true"]')||
    !button.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))return {error:'hidden'}
  const {left,top,width,height,right,bottom}=button.getBoundingClientRect()
  if(!(width>0&&height>0)||top<0||bottom>innerHeight)return {error:'outside'}
  const strip=button.closest<HTMLElement>('[data-view-strip]')
  for(let el=button.parentElement;el;el=el.parentElement){
    const style=getComputedStyle(el),box=el.getBoundingClientRect()
    const x0=box.left+el.clientLeft,y0=box.top+el.clientTop
    if(style.overflowY!=='visible'&&(top<y0||bottom>y0+el.clientHeight))return {error:'clipped'}
    if(style.overflowX==='visible'||left>=x0&&right<=x0+el.clientWidth)continue
    if(el!==strip||!['auto','scroll'].includes(style.overflowX)||width>el.clientWidth||
       ['back','pan','reset'].includes(view))return {error:'clipped'}
    const x=x0+el.clientWidth/2,y=y0+el.clientHeight/2
    if(!strip.contains(document.elementFromPoint(x,y)))return {error:'covered'}
    return {scroll:{x,y,dx:left+width/2-x,at:el.scrollLeft}}
  }
  if(left<0||right>innerWidth)return {error:'outside'}
  const x=Math.fround(left+width/2),y=Math.fround(top+height/2)
  if(document.elementFromPoint(x,y)?.closest('button[data-view]')!==button)return {error:'covered'}
  const recorded=draw.viewButtons?.[view]
  const rect={left,top,width,height}
  if(!recorded?.visible||!recorded.enabled||recorded.left!==left||recorded.top!==top||
    recorded.width!==width||recorded.height!==height)return {error:'stale'}
  return {sample:{seq:draw.seq,tick:draw.tick,drawMs:draw.time,selectedMs:performance.now(),view,rect,xy:[x,y],
    received:state.raw.received,viewport:[innerWidth,innerHeight],orbit:draw.orbit,topHit:view},
    projection:state.projection,drawProjection:draw.projection}
}

export type ViewSample=NonNullable<ReturnType<typeof readViewButton>['sample']>
export function checkViewPoint(data:ReturnType<typeof readViewButton>,viewport:Viewport,path:string){
  const s=data.sample
  if(!s)throw Error('E_INPUT '+path+'/view '+(data.error??'clipped'))
  if(s.viewport[0]!==viewport.width||s.viewport[1]!==viewport.height||data.projection?.width!==viewport.width||
     data.projection?.height!==viewport.height||data.projection.left!==0||data.projection.top!==0||
     !same(data.projection,data.drawProjection))throw Error('E_INPUT '+path+'/view stale viewport')
  return s
}

// Horizontal overflow is the sole recoverable visibility case. Roll the
// actual strip with a wheel, then read a fresh rectangle and top hit.
export async function aimViewButton(page:Page,view:string,touch:boolean,viewport:Viewport,path:string,io:IO){
  let hover:number[]|undefined
  let pending:number|undefined
  let released:NonNullable<ReturnType<typeof readViewButton>['released']>|undefined
  const scrolls:NonNullable<ReturnType<typeof readViewButton>['scroll']>[]=[]
  for(;;){
    const data=await io(page.evaluate(readViewButton,view))
    if(data.released||data.scroll||data.error==='stale'&&scrolls.length){
      if(data.released)released=data.released
      if(data.scroll&&pending!==data.scroll.at){
        const {x,y,dx,at}=data.scroll
        await io(page.mouse.move(x,y))
        await io(page.mouse.wheel(dx,0))
        scrolls.push(data.scroll)
        pending=at
        hover=undefined
      }
      await io(page.evaluate(()=>new Promise<void>(done=>requestAnimationFrame(()=>done()))))
      continue
    }
    const sample=checkViewPoint(data,viewport,path)
    const [x,y]=sample.xy
    if(!touch&&(!hover||hover[0]!==x||hover[1]!==y)){
      await io(page.mouse.move(x,y))
      hover=sample.xy
      continue
    }
    return {sample,scrolls,...(released?{released}:{})}
  }
}

export function viewCenter(rect:Box){
  return [Math.fround(rect.left+rect.width/2),Math.fround(rect.top+rect.height/2)]
}

// No state setters. The real click must acknowledge the up, and a new
// drawing must contain that receipt before another target is sampled.
export async function viewPaint(page:Page,sample:ViewSample,path:string,io:IO){
  for(;;){
    const data=await io(page.evaluate(received=>{
      const state=(window as any).observe(-1,-1,received)
      const draw=state.draws.at(-1)
      return {entries:state.input,received:draw?.received,seq:draw?.seq,orbit:draw?.orbit}
    },sample.received))
    const [down,up]=data.entries
    if(data.entries.length>2||down&&(down.type!=='pointerdown'||down.view!==sample.view)||
      up&&(up.type!=='pointerup'||up.view!==sample.view||up.viewAccepted===false))
      throw Error('E_HIT '+path+'/view '+sample.view+' rejected or wrong button')
    if(up?.viewAccepted===true&&data.received===up.seq&&data.seq>up.drawSeq&&same(data.orbit,up.orbit))
      return {before:down.drawSeq,after:data.seq,down:down.seq,up:up.seq,orbit:up.orbit}
    await io(page.evaluate(()=>new Promise<void>(done=>requestAnimationFrame(()=>done()))))
  }
}
