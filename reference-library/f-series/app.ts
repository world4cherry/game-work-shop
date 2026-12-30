import R from '@dimforge/rapier3d-compat'
import {dt} from '../../workshop/engine/world'
import {license} from '../d-series/models'
import {el,put,icon,button,brand,touchActions} from '../d-series/ui'
import {effects,toggleSound,read,covers,mount,type Library,type Key} from './scene'
import {panel} from './panel'
import './styles.css'

const pages={
  f1:{name:'双车出勤',tag:'车库',intro:'挪开挡路的车，给两支救援队让路。',task:'让消防车和救护车各停在自己的出口。',
    tips:['拖动车顶，车辆只能沿车身方向前进或倒退。一口气挪几格也只算一步。','消防车要到右边，救护车要到前面。两车都停好才会出发。','走错可以逐步撤销。先看看底排的长车往哪边挪，才能让出救护车的出口。']},
  f2:{name:'彩珠装管',tag:'珠坊',intro:'抽开托片，让六颗珠子排出指定花样。',task:'对照样条，从下往上装满六颗珠子。',
    tips:['看清上层和下层的珠子。每个珠匣从下层开始出珠，点金色托片，或点对应的匣名。','等珠子沿斜槽落稳后，再选下一颗。装错可以整管重装。','两颗蓝珠看上去一样，但取走后露出的颜色不同。先看看第三层需要什么颜色。']},
  f3:{name:'脆底披萨',tag:'厨房',intro:'调配上下火，烤出金黄酥脆的披萨。',task:'先烤脆饼底，再让芝士上色，停火后拉开炉门。',
    tips:['下排左盘调总火力，右盘调上火占比，剩余的分给底火。上方两只小表只显示结果。','沿大旋钮外缘转动，顺时针加大。核对两条表，松手保持 0.6 秒后拨动开关。两段分别进行。','停火后选“炉门”，从把手向右下方画弧，最后往下拉。开到至少 80° 再放手。']}
}
const host=el('#shell'),sheet=el<HTMLDialogElement>('#sheet')
const assets=read(),complete=new Set<Key>()

const keys=(data:Library)=>Object.keys(data.games) as Key[]
const end='<form method="dialog">'+button('close','关闭','close')+'</form>'
const footer='<footer><span>拖空白处转动视角　·　滚轮或双指缩放</span><button id="credits">作品与素材</button></footer>'
let current:AbortController|undefined,physics:Promise<void>
function dialog(title:string,content:string){
  sheet.innerHTML='<header><h2 id="sheet-title">'+title+'</h2>'+end+'</header>'+content
  el('#close').onclick=()=>sheet.close()
  sheet.showModal()
}
function credits(data:Library){
  dialog('作品与素材','<p>互动工坊提供物理交互、模型部件、信号与单关判定。小小物境制作了双车发运、逐颗放珠、火候表现和辅助操作。目录模型保留原始几何，根据场景调整摆放、比例、光照和关节姿态。</p><ul>'+
    data.models.map(m=>'<li><a href="'+m.source+'" rel="noopener noreferrer" target="_blank">'+m.id+'</a><br>'+m.author+' · '+m.license+'</li>').join('')+
    '</ul><p><a href="https://creativecommons.org/licenses/by/4.0/" rel="noreferrer" target="_blank">CC BY 4.0</a>　<a href="https://creativecommons.org/publicdomain/zero/1.0/" rel="noreferrer" target="_blank">CC0 1.0</a></p><details><summary>运行库许可</summary>'+
    data.licenses.map(n=>'<button data-license="'+n+'">'+n+'</button>').join('')+'<pre></pre></details>')
  for(const btn of sheet.querySelectorAll<HTMLButtonElement>('[data-license]')){
    btn.onclick=async()=>{const p=el('pre');p.textContent=await license(btn.dataset.license!)}
  }
}

function menu(data:Library,signal:AbortSignal){
  document.title='小小物境 · F 系列'
  host.innerHTML='<main class="home"><header>'+brand+'<span>互动工坊　/　系列 F</span></header>'+
    '<section class="hero"><h1>动手试一试</h1><p>挪一辆车，挑一颗珠，再烤一张披萨。</p></section><div class="covers">'+
    keys(data).map(k=>'<a class="tile '+k+'" href="#'+k+'"><div class="picture"><b>'+k.toUpperCase()+'　'+pages[k].tag+'</b><img hidden data-cover="'+k+'" alt="'+pages[k].name+'"></div><div class="words"><h2>'+pages[k].name+'</h2><p>'+pages[k].intro+'</p><span>'+(complete.has(k)?'再玩一次':'开始试玩')+icon('arrow')+'</span></div></a>').join('')+
    '</div>'+footer+'</main>'
  el('#credits').onclick=()=>credits(data)
  void covers(data,signal).catch(e=>{if(!signal.aborted)report(e)})
}
function layout(data:Library,key:Key){
  const page=pages[key],list=keys(data),next=list[list.indexOf(key)+1]
  document.title=page.name+' · 小小物境'
  host.innerHTML='<main class="game '+key+'"><header>'+brand+'<nav aria-label="切换关卡">'+list.map(k=>
    '<a href="#'+k+'" '+(k===key?'aria-current="page"':'')+'>'+k.toUpperCase()+'<span> '+pages[k].tag+'</span></a>').join('')+'</nav><div class="tools">'+
    button('sound','开启声音','mute')+button('help','操作提示','help')+button('restart','重新开始','reset')+'</div></header>'+
    '<div class="workspace"><section class="arena"><div id="stage"><canvas id="world" aria-label="'+page.name+' 三维操作区"></canvas>'+
    '<div id="loading">正在布置场景…</div><div id="flash" role="status" hidden></div></div><div class="camera"><div id="views" aria-label="镜头"></div><div class="tools">'+
    button('out','缩小','minus')+button('in','放大','plus')+button('pan','平移镜头','pan')+'</div></div></section>'+
    '<aside><div class="title"><small>'+key.toUpperCase()+'　/　'+page.tag+'</small><h1>'+page.name+'</h1><p>'+page.task+'</p></div>'+
    '<div id="play"><div id="meters"></div><div id="prompt" role="status"></div><p id="tip"></p>'+
    '</div><div id="win" hidden aria-live="polite"><h2></h2><p></p><a href="#'+(next??'')+'" class="action">'+(next?'下一关 · '+pages[next].name:'回到选关')+icon('arrow')+'</a><button id="again">再玩一次</button></div></aside></div>'+footer+'</main>'
}

async function play(data:Library,key:Key,signal:AbortSignal){
  layout(data,key)
  const locked=()=>signal.aborted||document.hidden||sheet.open
  el('#restart').onclick=el('#again').onclick=()=>void open()
  el('#credits').onclick=()=>credits(data)
  el('#help').onclick=()=>dialog(pages[key].name+' · 玩法','<ol>'+pages[key].tips.map(s=>'<li>'+s+'</li>').join('')+'</ol><form method="dialog"><button class="action">继续试玩</button></form>')
  const audio=el('#sound')
  function refresh(){
    const on=effects.audioState().enabled
    audio.innerHTML=icon(on?'sound':'mute')
    audio.title=on?'关闭声音':'开启声音'
    audio.setAttribute('aria-label',audio.title)
    audio.setAttribute('aria-pressed',String(on))
  }
  audio.onclick=()=>{toggleSound();refresh()}
  refresh()
  await (physics??=R.init())
  signal.throwIfAborted()
  const canvas=el<HTMLCanvasElement>('#world')
  const w=await mount(key,data.games[key]!,canvas,signal,locked)
  signal.throwIfAborted()
  const {sim,stage,input,level}=w
  const available=()=>!locked()&&!sim.hold.events&&!input.busy()
  const status=panel(key,w,available)
  const orbit=stage.orbit!,opts=level.scene.orbit!
  el('#views').innerHTML=opts.views!.map(v=>'<button data-view="'+v.id+'">'+v.label+'</button>').join('')+'<button data-view="back" aria-label="返回之前视角">'+icon('undo')+'</button>'
  const views=Array.from(document.querySelectorAll<HTMLButtonElement>('[data-view]'))
  const pan=el('#pan'),flash=el('#flash')
  let until=0,lastView='',notice=''
  function notify(s:string){
    put('#flash',s);flash.hidden=false;until=performance.now()+1700
  }
  function change(view:string){
    if(!locked()&&!sim.hold.events&&!w.select(view))notify(input.partNotice||'请先松手，再切换视角。')
  }
  for(const b of views)b.onclick=()=>change(b.dataset.view!)
  pan.hidden=!opts.pan
  pan.onclick=()=>change('pan')
  for(const [id,factor] of [['in',1.22],['out',1/1.22]] as const)el('#'+id).onclick=()=>{
    if(available()){orbit.scale(factor);w.draw()}
  }
  el('#loading').hidden=true
  let previous=performance.now(),pending=0,raf=0
  function suspend(){
    input.cancel()
    if(locked())effects.pause()
    else effects.resume()
    previous=performance.now();pending=0
  }
  document.addEventListener('visibilitychange',suspend,{signal})
  sheet.addEventListener('close',suspend,{signal})
  for(const selector of ['#help','#credits'])el(selector).addEventListener('click',suspend,{signal})
  function frame(now:number){
    if(signal.aborted)return
    try{
      const delta=Math.min(.15,Math.max(0,(now-previous)/1000))
      previous=now
      if(!locked()){
        pending+=delta
        while(pending>=dt){
          if(!sim.hold.events)w.step()
          pending-=dt
        }
        const [title,result]=status()
        w.draw(delta)
        const end=!!sim.hold.events,pose=orbit.read(),stamp=[pose.view,pose.canBack,pose.panMode,end].join('/')
        if(stamp!==lastView){
          lastView=stamp
          for(const id of ['#in','#out','#pan'])el<HTMLButtonElement>(id).disabled=end
          for(const b of views){
            b.disabled=end||(b.dataset.view==='back'&&!pose.canBack)
            b.setAttribute('aria-pressed',String(b.dataset.view===pose.view))
          }
          pan.setAttribute('aria-pressed',String(!!pose.panMode))
        }
        if(input.partNotice&&notice!==input.partNotice)notify(input.partNotice)
        notice=input.partNotice
        if(now>until)flash.hidden=true
        const delay=Math.max(key==='f3'?1.16:.65,level.onWin[0].motion?.seconds??0)
        if(end&&w.elapsed>=delay&&el('#win').hidden){
          complete.add(key)
          el('#play').hidden=true
          el('#win').hidden=false
          put('#win h2',title);put('#win p',result)
        }
        if(end&&w.elapsed>=delay+1){
          const resize=new ResizeObserver(()=>{if(!signal.aborted)w.draw()})
          resize.observe(canvas)
          signal.addEventListener('abort',()=>resize.disconnect(),{once:true})
          return
        }
      }
      raf=requestAnimationFrame(frame)
    }catch(err){if(!signal.aborted)report(err)}
  }
  signal.addEventListener('abort',()=>cancelAnimationFrame(raf),{once:true})
  frame(performance.now())
}
function report(err:unknown){
  current?.abort();effects.pause()
  console.error(err)
  host.innerHTML='<main><h2>场景未能打开</h2><p></p><button class="action">重新加载</button></main>'
  el('main p').textContent=err instanceof Error?err.message:'请检查 WebGL 2 支持。'
  el('main button').onclick=()=>location.reload()
}
async function open(){
  if(sheet.open)sheet.close()
  current?.abort()
  effects.reset()
  const {signal}=current=new AbortController()
  try{
    const data=await assets
    signal.throwIfAborted()
    const id=location.hash.slice(1) as Key
    if(Object.hasOwn(data.games,id))await play(data,id,signal)
    else menu(data,signal)
  }catch(err){if(!signal.aborted)report(err)}
}
touchActions()
window.addEventListener('hashchange',open)
window.addEventListener('pagehide',()=>{current?.abort();effects.pause()})
window.addEventListener('pageshow',e=>{if(e.persisted)void open()})
void open()
