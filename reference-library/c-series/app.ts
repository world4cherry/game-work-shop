import R from '@dimforge/rapier3d-compat'
import { dt } from '../../workshop/engine/world'
import { createScene, covers, type Data, type CaseID } from './scene'
import { Studio } from '../c3-radio/app/studio'
import { createAudio } from '../c3-radio/app/audio'
import { checkMicrophone } from '../c3-radio/app/mic-check'
import { panel, hookRadio } from '../c3-radio/app/panel'
import { tracks } from '../c3-radio/app/programs'
import { brand, button, cards, el, icon, put, setPressed, cameraAction } from './ui'
import './styles.css'

const doc=el('#shell'),sheet=el<HTMLDialogElement>('#sheet')
const info=fetch('./lessons.json').then(r=>r.json() as Promise<Data>)
let physics:Promise<void>
let current:AbortController|undefined
let silent=false
let quickCheck=location.hash==='#c3'&&new URLSearchParams(location.search).get('mic')==='1'
const finished=new Set<CaseID>()
const keys=(data:Data)=>Object.keys(data.games) as CaseID[]

function report(error:unknown){
  console.error(error)
  doc.innerHTML='<section class="loading"><h2>未能打开场景</h2><p></p><a href="#">返回选关</a> · <button id="retry">重新加载</button></section>'
  put('.loading p',error instanceof Error?error.message:'请检查 WebGL 和本地资源。')
  el('#retry').onclick=()=>location.reload()
}
function credits(data:Data) {
  sheet.innerHTML='<form method="dialog"><h2>作品与素材</h2>'+button('dismiss','关闭','close')+'</form>'+
    '<p>收录机采用工坊的部件和镜头控制。应用提供磁带、广播、录音与回听。</p>'+
    '<ul>'+data.models.map(m=>'<li><a rel="noreferrer" target="_blank" href="'+m.source+'">'+m.id+'</a><br>'+m.author+' · '+m.license+'</li>').join('')+'</ul>'+
    '<p><a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>　·　<a href="https://creativecommons.org/publicdomain/zero/1.0/" target="_blank" rel="noreferrer">CC0 1.0</a></p>'+
    '<p>六段节目为本作原创，由 Sound 生成中文配音。四个模拟电台均使用本地音轨。本局麦克风录音仅存在当前页面内存中。</p>'+
    '<p>运行库声明</p><div class="links">'+data.licenses.map(s=>'<a target="_blank" rel="noreferrer" href="./licenses/'+s+'.txt">'+s+'</a>').join(' · ')+'</div>'
  sheet.showModal()
}
function help(id:CaseID,check?:()=>void){
  sheet.innerHTML='<form method="dialog"><h2>'+cards[id].title+'</h2>'+button('dismiss','关闭','close')+'</form>'+
    '<ol>'+cards[id].tips.map(t=>'<li>'+t+'</li>').join('')+'</ol>'+
    '<p>拖空白转动视角，滚轮或双指缩放。点「全景」还原视角，点右上角的圆箭头重新开始。</p>'+
    (check?'<button id="mic-check">'+icon('mic')+'试录麦克风</button>':'')+
    '<form method="dialog"><button class="solid">继续试玩</button></form>'
  if(check)el('#mic-check').onclick=check
  sheet.showModal()
}

function home(data:Data,signal:AbortSignal) {
  doc.innerHTML='<main class="home"><header>'+brand()+'<button id="credit">作品与素材</button></header>'+
    '<section class="cover-title"><div class="kicker"><i></i>互动工坊　/　C 系列</div><h1>声音工作室</h1><p>转动调谐旋钮，听听电台的问题，再用磁带留下一段回答。</p></section>'+
    '<div class="library">'+keys(data).map(id=>'<a href="#'+id+'" class="cover '+id+'"><div class="picture"><b class="tag">'+id.toUpperCase()+'</b><span>'+cards[id].tag+'</span><img hidden data-cover="'+id+'" alt="'+cards[id].title+'的模型"></div>'+
      '<div class="caption"><h2>'+cards[id].title+'</h2><p>'+cards[id].summary+'</p><div>'+(finished.has(id)?'再玩一次':'开始试玩')+icon('arrow')+'</div></div></a>').join('')+'</div>'+
    '<footer>'+icon('orbit')+'<span>拖动空白转镜　·　滚轮或双指缩放　·　点击场景中的实物操作</span></footer></main>'
  el('#credit').onclick=()=>credits(data)
  void covers(data,signal).catch(e=>{if(!signal.aborted)console.warn('封面加载失败',e)})
}

function layout(id:CaseID) {
  const card=cards[id]
  doc.innerHTML='<main class="lesson '+id+'"><header>'+brand()+
    '<nav><a href="#" aria-label="返回选关">'+icon('home')+'<span>选关</span></a></nav>'+
    '<div class="tools">'+button('sound','关闭声音','sound')+button('guide','操作帮助','help')+button('reset','重新开始','reset')+'</div></header>'+
    '<div class="pitch"><div><b class="tag">'+id.toUpperCase()+'</b><h1>'+card.title+'</h1></div><p>'+card.intro+'</p></div>'+
    '<section class="desk"><div class="theatre"><div id="stage"><canvas id="world" aria-label="'+card.title+' 三维操作区"></canvas>'+
    '<div id="source-preview" hidden role="status"></div>'+
    ['antenna','source'].map(x=>'<i hidden class="pin" data-anchor="'+x+'"></i>').join('')+
    '<div class="veil">正在布置场景…</div><div id="notice" hidden role="status"></div>'+
    '<div class="zoom-controls">'+button('plus','放大','focus')+'<button id="minus" aria-label="缩小" class="tool">−</button></div>'+
    '</div>'+'<div id="screen"><b id="signal-badge">TAPE</b><span id="transcript"></span><i><u></u><u></u><u></u><u></u><u></u></i></div>'+
    '<div id="views" role="group" aria-label="切换视角"></div></div>'+
    '<aside id="panel">'+panel()+
    '<section id="success" hidden aria-live="polite"><b>'+icon('check')+card.success+'</b><p></p><a class="solid" href="#">回到选关'+icon('arrow')+'</a></section>'+
    '</aside></section><footer><span>'+icon('orbit')+'拖空白转镜 · 滚轮或双指缩放</span><button id="credit">作品与素材</button></footer></main>'
}

async function play(id:CaseID,data:Data,signal:AbortSignal) {
  layout(id)
  document.title=cards[id].title+' · 小小物境'
  const canvas=el<HTMLCanvasElement>('#world')
  let win=false, toastUntil=0, raf=0
  const notice=el('#notice'), success=el('#success')
  function dismiss(){toastUntil=0;notice.hidden=true}
  function notify(line:string) {
    put('#notice',line);el('#notice').hidden=false
    toastUntil=performance.now()+2200
  }
  const locked=()=>sheet.open||document.hidden||signal.aborted
  // Hints explain the last gesture. A new one supersedes them immediately.
  doc.addEventListener('pointerdown',dismiss,{signal,capture:true})
  doc.addEventListener('keydown',dismiss,{signal,capture:true})
  el('#reset').onclick=()=>void start()
  el('#credit').onclick=()=>credits(data)
  const audio=createAudio(tracks)
  let studio:Studio|undefined
  const check=()=>checkMicrophone(sheet,signal,audio)
  el('#guide').onclick=()=>help(id,check)
  const refresh=()=>{
    const b=el('#sound')
    audio.setMuted(silent)
    b.innerHTML=icon(silent?'muted':'sound')
    b.title=silent?'开启声音':'关闭声音'
    b.setAttribute('aria-label',b.title)
  }
  refresh()
  el('#sound').onclick=()=>{silent=!silent;refresh()}
  const unlock=()=>void audio.unlock()
  window.addEventListener('pointerdown',unlock,{signal,capture:true})
  window.addEventListener('keydown',unlock,{signal,capture:true})
  signal.addEventListener('abort',()=>studio?studio.dispose():audio.dispose(),{once:true})
  await Promise.all([physics??=R.init(),audio.load()])
  signal.throwIfAborted()
  const world=await createScene(data.games[id],canvas,signal,tape=>studio?.insert(tape),locked)
  signal.throwIfAborted()
  const {sim,stage,input}=world
  const radio=new Studio(sim,audio,notify,world.deck.seated)
  studio=radio
  const drawRadio=hookRadio(radio,()=>locked()||input.busy(),signal)
  const order=['wide','tapes','door','keys','source','dial','audio','mast','antenna']
  el('#views').innerHTML=order.map(k=>world.views.find(v=>v.id===k)).filter(Boolean)
    .map(v=>'<button data-view="'+v!.id+'">'+(v!.id==='wide'?icon('focus'):'')+v!.label+'</button>').join('')
  const views=Array.from(document.querySelectorAll<HTMLButtonElement>('[data-view]'))
  const tips:Record<string,string>={
    source:'按住 FUNCTION 拨片中央，拨到目标档再松手。',
    mast:'从细横杆的圆圈处起手，沿弧线抬起天线。',
    antenna:'拖动天线，让它接近竖直。',
    dial:'沿旋钮的边缘画弧，也能用面板微调。',
    audio:'左边小旋钮调麦克风，大旋钮调音量。',
    keys:'单三角是播放，红圈是录音。',
    door:'拖动仓门上框开合，打开后可以换带。'
  }
  const shown=new Set<string>()
  for(const b of views)cameraAction(b,signal,()=>{
    const view=b.dataset.view!
    if(!world.select(view)){notify('先松开当前部件，再切换视角。');return}
    b.scrollIntoView({inline:'nearest',block:'nearest'})
    if(tips[view]&&!shown.has(view)&&!(view==='mast'&&radio.part('antenna').q<-45)){
      shown.add(view)
      notify(tips[view])
      toastUntil+=1300
    }
  })
  el('#plus').textContent='+'
  for(const [k,factor] of [['plus',1.25],['minus',.8]] as const){
    cameraAction(el('#'+k),signal,()=>{if(!input.busy())stage.orbit!.scale(factor)})
  }
  let last=performance.now(),pending=0,partNotice='',previousState='',lastToast=0
  function suspend(){
    input.cancel()
    radio.pause(locked())
    last=performance.now()
    pending=0
  }
  document.addEventListener('visibilitychange',suspend,{signal})
  sheet.addEventListener('close',suspend,{signal})
  for(const k of ['#guide','#credit'])el(k).addEventListener('click',suspend,{signal})
  function frame(now:number) {
    if(signal.aborted)return
    const delta=Math.min(.16,Math.max(0,(now-last)/1000))
    last=now
    if(!locked()){
      pending+=delta
      while(pending>=dt){
        input.cancelStale()
        sim.step()
        input.sync()
        radio.tick(sim.snapshot().controlEvents??[],dt)
        pending-=dt
      }
      world.deck.update(radio.destination,radio.speed,delta)
      world.draw()
      drawRadio()
      const name=stage.orbit!.read().view??'wide'
      for(const tag of ['antenna','source']){
        const n=el('[data-anchor="'+tag+'"]')
        const p=(tag==='antenna'?name==='mast'||name==='antenna':name==='source')?world.tab(tag):undefined
        n.hidden=!p?.visible||!radio.part(tag).enabled
        if(p){n.classList.add('highlight');n.style.left=p.x+'px';n.style.top=p.y+'px'}
      }
      for(const b of views)setPressed(b,b.dataset.view===name)
      const state=[radio.open,radio.closed,radio.source,radio.choosing,radio.recording].join('/')
      if(previousState!==state&&toastUntil===lastToast)dismiss()
      previousState=state
      lastToast=toastUntil
      const note=input.partNotice||''
      if(note&&partNotice!==note){
        const recordingLock=name==='source'&&radio.recording&&note==='部件已锁定，暂不可操作'
        notify(recordingLock?'请先停止录音，再切换音源。':note)
      }
      partNotice=note
      if(now>toastUntil)notice.hidden=true
      const done=radio.step===3
      if(win&&!done){
        win=false
        success.hidden=true
        finished.delete(id)
      }
      if(!win&&done){
        win=true
        dismiss()
        finished.add(id)
        success.hidden=false
        put('#success p',radio.result)
        if(innerWidth<=870)notify(cards[id].success)
      }
    }
    raf=requestAnimationFrame(frame)
  }
  signal.addEventListener('abort',()=>cancelAnimationFrame(raf),{once:true})
  frame(performance.now())
  canvas.dataset.ready='1'
  el('.veil').hidden=true
  if(quickCheck){quickCheck=false;check();suspend()}
}

async function start(){
  current?.abort()
  if(sheet.open)sheet.close()
  current=new AbortController()
  const {signal}=current
  document.title='小小物境 · 声音工作室'
  window.scrollTo(0,0)
  try {
    const data=await info
    if(signal.aborted)return
    const active=keys(data).find(id=>location.hash==='#'+id)
    if(active)await play(active,data,signal)
    else home(data,signal)
  }catch(e){if(!signal.aborted){current?.abort();report(e)}}
}
window.addEventListener('hashchange',start)
window.addEventListener('pagehide',()=>current?.abort())
window.addEventListener('pageshow',e=>{if(e.persisted)void start()})
void start()
