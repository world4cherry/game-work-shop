import R from '@dimforge/rapier3d-compat'
import { dt } from '../../workshop/engine/world'
import { library, license, type Key, type Library } from './models'
import { effects, mount, covers, soundSwitch } from './scene'
import { cards, el, put, icon, button, brand, touchActions } from './ui'
import { bindPanel, panel } from './panel'
import './styles.css'
import { harborLayout } from './port/hud'
import { dispatch } from './dispatch'

const doc=el('#shell'), dialog=el<HTMLDialogElement>('#sheet')
const assets=library()
let physics:Promise<void>
let current:AbortController|undefined
const completed=new Set<Key>()
const keys=(data:Library)=>Object.keys(data.games) as Key[]
const keypad='<footer><span>'+icon('orbit')+'拖空白处转动视角　·　滚轮或双指缩放</span><button id="credit">作品与素材</button></footer>'
const close='<form method="dialog"><button type="submit" class="tool" id="dismiss" aria-label="关闭">'+icon('close')+'</button></form>'

function showInfo(data:Library) {
  dialog.innerHTML='<div class="line"><h2 id="sheet-title">作品与素材</h2>'+close+'</div>'+
    '<p>互动工坊负责刚体碰撞、控件、信号和判定。试玩应用制作了吐司，以及港口的吊机、货箱、卡车、码头与吊运动作。港口使用原创程序模型。下列资源库模型保留原始几何，调整了摆放、光照、关节姿态与材质显示。</p>'+
    '<ul class="credits">'+data.models.map(m=>'<li><a rel="noopener noreferrer" target="_blank" href="'+m.source+'">'+m.id+'</a><br>'+m.author+' · '+m.license+'</li>').join('')+'</ul>'+
    '<p><a target="_blank" rel="noreferrer" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>　' +
    '<a target="_blank" rel="noreferrer" href="https://creativecommons.org/publicdomain/zero/1.0/">CC0 1.0</a></p>'+
    '<details><summary>运行库许可</summary><div class="licenses">'+data.licenses.map(lib=>'<button>'+lib+'</button>').join('')+'</div><pre></pre></details>'
  const text=el('dialog pre')
  for(const b of dialog.querySelectorAll('div.licenses button'))b.addEventListener('click',async()=>{
    try{text.textContent=await license(b.textContent!)}catch{text.textContent='请确认许可文件与页面放在一起。'}
  })
  dialog.showModal()
}
function help(key:Key) {
  const c=cards[key]
  dialog.innerHTML='<div class="line"><h2 id="sheet-title">'+c.name+' · 操作提示</h2>'+close+'</div><ol>'+
    c.tips.map(t=>'<li>'+t+'</li>').join('')+'</ol><p>在画面下方选特写。点「返回」回到进入特写之前，点「全景」再次看清全局。缩放与转镜都保留进度。</p>'+
    '<form method="dialog"><button class="primary">继续试玩</button></form>'
  dialog.showModal()
}
function menu(data:Library, signal:AbortSignal) {
  document.title='小小物境 · D 系列'
  doc.innerHTML='<main class="home"><header>'+brand+'<span>互动工坊　/　系列 D</span></header>'+
    '<section class="intro"><h1>刚刚好的一刻</h1><p>寻台、烤面包、吊货箱。仔细看，找到松手的时机。</p></section>'+
    '<div class="library">'+keys(data).map(key=>{
      const c=cards[key]
      return '<a href="#'+key+'" class="cover '+key+'"><div class="art"><b>'+key.toUpperCase()+'</b>'+
        '<img data-cover="'+key+'" hidden alt="'+c.tag+'"></div><div class="copy"><h2>'+c.name+'</h2><p>'+
        c.intro+'</p><strong>'+(completed.has(key)?'再玩一次':'开始试玩')+icon('arrow')+'</strong></div></a>'
    }).join('')+'</div>'+keypad+'</main>'
  el('#credit').onclick=()=>showInfo(data)
  void covers(data.games,signal).catch(err=>{if(!signal.aborted)console.warn('封面加载失败',err)})
}

function layout(data:Library,id:Key) {
  const c=cards[id],next=keys(data)[keys(data).indexOf(id)+1]
  document.title=c.name+' · 小小物境'
  if(id==='d3'){
    doc.innerHTML=harborLayout(keys(data))
    return
  }
  doc.innerHTML='<main class="game '+id+'"><header>'+brand+
    '<nav aria-label="切换关卡">'+keys(data).map(k=>'<a href="#'+k+'" '+(k===id?'aria-current="page"':'')+'><b>'+k.toUpperCase()+'</b><span>'+cards[k].short+'</span></a>').join('')+'</nav>'+
    '<div class="tools">'+button('sound','开启声音','mute')+button('help','操作提示','help')+button('restart','重新开始','reset')+'</div></header>'+
    '<section class="workspace"><div class="theatre"><div id="stage"><canvas id="world" aria-label="'+c.name+' 三维操作区"></canvas>'+
      '<div class="stamp">'+c.tag+'</div><div class="lens">'+button('zoom-in','放大','plus')+button('zoom-out','缩小','minus')+button('pan','平移镜头','pan')+'</div>'+
      c.pins.map(x=>'<i hidden class="pin" data-pin="'+x+'"></i>').join('')+
      '<div id="loading" class="loading">正在布置场景…</div><div id="notice" role="status" hidden></div></div>'+
      '<div id="views" aria-label="观察视角" role="group"></div></div>'+
    '<aside><div class="ticket"><div class="tag">'+icon(c.icon)+id.toUpperCase()+'　/　今日任务</div>'+
    '<h1>'+c.name+'</h1><p>'+c.brief+'</p></div>'+
    '<section id="status">'+panel(id)+'</section>'+
    '<section id="success" aria-live="polite" hidden><div class="seal">'+icon('check')+'</div><h2>'+c.success+'</h2><p>'+c.receipt+'</p>'+
    '<a class="primary" href="#'+(next??'')+'">'+(next?'下一关 · '+cards[next].name:'回到选关')+icon('arrow')+'</a>'+
    '<button id="again">再玩一次</button></section></aside></section>'+keypad+'</main>'
}

async function play(data:Library,key:Key,signal:AbortSignal) {
  layout(data,key)
  const canvas=el<HTMLCanvasElement>('#world')
  const locked=()=>dialog.open||signal.aborted||document.hidden
  el('#restart').onclick=el('#again').onclick=()=>void open()
  el('#credit').onclick=()=>showInfo(data)
  el('#help').onclick=()=>help(key)
  const sound=el<HTMLButtonElement>('#sound')
  function syncSound() {
    const on=effects.audioState().enabled
    sound.innerHTML=icon(on?'sound':'mute')
    sound.title=on?'关闭声音':'开启声音'
    sound.setAttribute('aria-label',sound.title)
    sound.setAttribute('aria-pressed',String(on))
  }
  sound.onclick=()=>{soundSwitch();syncSound()}
  syncSound()
  await (physics??=R.init())
  signal.throwIfAborted()
  const lesson=data.games[key]
  if(key==='d3'){
    dispatch(lesson,canvas,signal,locked,()=>completed.add('d3'),report)
    return
  }
  const world=await mount(key,lesson,canvas,signal,locked)
  signal.throwIfAborted()
  const {sim,stage,input}=world
  const opts=lesson.level.scene.orbit!
  const views=[...world.views].sort((a,b)=>Number(b.id==='whole')-Number(a.id==='whole'))
  el('#views').innerHTML=views.map(v=>'<button data-view="'+v.id+'">'+(v.id==='whole'?icon('focus'):'')+v.label+'</button>').join('')+
    '<button data-view="back" title="回到特写前">'+icon('undo')+'返回</button>'
  const shots=Array.from(document.querySelectorAll<HTMLButtonElement>('[data-view]'))
  const pins=Array.from(document.querySelectorAll<HTMLElement>('[data-pin]'))
  const notice=el('#notice'),pan=el<HTMLButtonElement>('#pan')
  let until=0
  function notify(line:string){
    put('#notice',line)
    notice.hidden=false
    until=performance.now()+1700
  }
  function change(view:string) {
    if(locked()||sim.hold.events)return
    if(!world.select(view))return notify(input.partNotice||'请先松手，再切换视角。')
    // A moving part can be refocused without changing the active view ID.
    // Publish its new hit guide together with the camera, before the next input.
    world.draw()
    updateView()
  }
  for(const b of shots)b.onclick=()=>change(b.dataset.view!)
  pan.hidden=!opts.pan
  pan.onclick=()=>change('pan')
  for(const [id,factor] of [['zoom-in',1.23],['zoom-out',1/1.23]] as const){
    el('#'+id).onclick=()=>{if(!locked()&&!input.busy()&&!sim.hold.events)stage.orbit!.scale(factor)}
  }
  const status=bindPanel(key,world,signal,locked)
  el('#loading').hidden=true
  let last=performance.now(), pending=0, raf=0, announced=false, partNotice=''
  function suspend() {
    input.cancel()
    if(locked())effects.pause()
    else effects.resume()
    last=performance.now()
    pending=0
  }
  document.addEventListener('visibilitychange',suspend,{signal})
  dialog.addEventListener('close',suspend,{signal})
  for(const selector of ['#help','#credit'])el(selector).addEventListener('click',suspend,{signal})
  let lastView=''
  function updateView() {
    const pose=stage.orbit!.read()
    const current=[pose.view,pose.canBack,pose.panMode,!!sim.hold.events].join('/')
    if(lastView!==current){
      lastView=current
      for(const b of shots){
        b.disabled=!!sim.hold.events||(b.dataset.view==='back'&&!pose.canBack)
        b.setAttribute('aria-pressed',String(b.dataset.view===pose.view))
      }
      pan.setAttribute('aria-pressed',String(!!pose.panMode))
    }
    if(input.partNotice&&input.partNotice!==partNotice)notify(input.partNotice)
    partNotice=input.partNotice
    if(!notice.hidden&&performance.now()>until)notice.hidden=true
    const focus=pose.view==='mast'?'antenna':pose.view
    for(const pin of pins) {
      const part=pin.dataset.pin!
      const outOfView=key==='d1'&&focus&&focus!=='whole'&&focus!==part
      const p=sim.hold.events||input.busy()||outOfView?undefined:world.marker(part)
      if(pin.hidden!==!p)pin.hidden=!p
      if(p){
        const offset='translate('+p.x+'px,'+p.y+'px)'
        if(pin.dataset.offset!==offset){
          pin.dataset.offset=offset
          pin.style.transform=offset
        }
      }
    }
  }
  function frame(now:number) {
    if(signal.aborted)return
    const delta=Math.min(.18,Math.max(0,(now-last)/1000))
    last=now
    try {
      if(!locked()){
        pending+=delta
        while(pending>=dt) {
          if(!sim.hold.events)world.step()
          pending-=dt
        }
        world.draw(delta)
        status()
        updateView()
        if(world.finished&&!announced) {
          announced=true
          el('#status').hidden=true
          el('#success').hidden=false
          el('.lens').hidden=true
          el('#notice').hidden=true
          completed.add(key)
          const redraw=new ResizeObserver(()=>{if(!locked())world.draw()})
          redraw.observe(canvas)
          signal.addEventListener('abort',()=>redraw.disconnect(),{once:true})
          return
        }
      }
      raf=requestAnimationFrame(frame)
    }catch(err) {if(!signal.aborted)report(err)}
  }
  signal.addEventListener('abort',()=>cancelAnimationFrame(raf),{once:true})
  frame(performance.now())
}
function report(err:unknown) {
  current?.abort()
  effects.pause()
  console.error(err)
  doc.innerHTML='<main class="error"><h2>场景未能打开</h2><p></p><button class="primary">重新加载</button><a href="#">回到选关</a></main>'
  put('.error p',err instanceof Error?err.message:'请检查浏览器对 WebGL 2 的支持。')
  el('.error button').onclick=()=>location.reload()
}
async function open(){
  if(dialog.open)dialog.close()
  current?.abort()
  effects.reset()
  const {signal}=current=new AbortController()
  try{
    const data=await assets
    signal.throwIfAborted()
    const id=location.hash.slice(1) as Key
    if(Object.hasOwn(data.games,id))await play(data,id,signal)
    else menu(data,signal)
  }catch(err){ if(!signal.aborted)report(err) }
}
touchActions()
window.addEventListener('hashchange',open)
window.addEventListener('pagehide',()=>{current?.abort();effects.pause()})
window.addEventListener('pageshow',e=>{if(e.persisted)void open()})
void open()
