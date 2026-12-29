import R from '@dimforge/rapier3d-compat'
import { dt } from '../../workshop/engine/world'
import { createScene, covers, type Data, type CaseID, type PlayScene } from './scene'
import { Studio } from '../c3-radio/app/studio'
import { createAudio } from '../c3-radio/app/audio'
import { checkMicrophone } from '../c3-radio/app/mic-check'
import { panel, hookRadio } from '../c3-radio/app/panel'
import { tracks } from '../c3-radio/app/programs'
import { keyboardParts } from './keyboard'
import { brand, button, cards, el, icon, list, put, setPressed, cameraAction } from './ui'
import './styles.css'

const doc=el('#shell'),sheet=el<HTMLDialogElement>('#sheet')
const info=fetch('./lessons.json').then(r=>r.json() as Promise<Data>)
let physics:Promise<void>
let current:AbortController|undefined
let active:CaseID|undefined
let silent=false
let quickCheck=location.hash==='#c3'&&new URLSearchParams(location.search).get('mic')==='1'
const finished=new Set<CaseID>()
const names={c1:'配方',c2:'水壶',c3:'电台'}

function report(error:unknown){
  console.error(error)
  doc.innerHTML='<section class="loading"><h2>未能打开场景</h2><p></p><a href="#">返回选关</a> · <button id="retry">重新加载</button></section>'
  put('.loading p',error instanceof Error?error.message:'请检查 WebGL 和本地资源。')
  el('#retry').onclick=()=>location.reload()
}
function credits(data:Data) {
  sheet.innerHTML='<form method="dialog"><h2>作品与素材</h2>'+button('dismiss','关闭','close')+'</form>'+
    '<p>三关采用互动工坊的物理、部件和镜头控制。模型保持原始资产 ID，应用调整摆放、光照、灯窗材质和机械姿态。</p>'+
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
    '<section class="cover-title"><div class="kicker"><i></i>互动工坊　/　C 系列</div><h1>会动的部件</h1><p>按一按泵头，合上壶盖，再用一盘磁带给明天的自己留句话。</p></section>'+
    '<div class="library">'+list.map(id=>'<a href="#'+id+'" class="cover '+id+'"><div class="picture"><b class="tag">'+id.toUpperCase()+'</b><span>'+cards[id].tag+'</span><img hidden data-cover="'+id+'" alt="'+cards[id].title+'的模型"></div>'+
      '<div class="caption"><h2>'+cards[id].title+'</h2><p>'+cards[id].summary+'</p><div>'+(finished.has(id)?'再玩一次':'开始试玩')+icon('arrow')+'</div></div></a>').join('')+'</div>'+
    '<footer>'+icon('orbit')+'<span>拖动空白转镜　·　滚轮或双指缩放　·　点击场景中的实物操作</span></footer></main>'
  el('#credit').onclick=()=>credits(data)
  void covers(data,signal).catch(e=>{if(!signal.aborted)console.warn('封面加载失败',e)})
}

function c12Panel(id:CaseID) {
  if(id==='c1')return '<div class="kicker">取样配方</div><div class="dose">'+
    ['tall','short'].map((x,i)=>'<div class="amount '+x+'"><i></i><div><b>'+(i?'矮青瓶':'高粉瓶')+'</b><p>'+Array.from({length:i?1:2},(_,k)=>'<em id="'+x+k+'"></em>').join('')+'</p></div><strong id="count-'+x+'">0</strong><span>/ '+(i?1:2)+'</span></div>').join('')+
    '</div><p class="hint" id="advice">轻点泵头或按住向下拖，松手计一次。</p>'
  return '<div class="kicker">水壶状态</div><div class="dose"><div class="statusrow"><i>1</i><b>壶盖</b><span id="ready">已打开</span></div>'+
    '<div class="statusrow"><i>2</i><b>电源</b><span id="power-status">等待合盖</span></div></div>'+
    '<div class="stability"><i id="lamp-led"></i>底座红灯<div class="rail"><div id="steady"></div></div></div><p id="advice" class="hint"></p>'
}

function drawC12(id:CaseID,world:PlayScene){
  const sim=world.sim, values=sim.signals.values
  if(id==='c1'){
    for(const tag of ['short','tall']){
      const n=Number(values[tag+'Count'])
      put('#count-'+tag,String(n))
      for(let i=0;i<(tag==='tall'?2:1);i++)el('#'+tag+i).classList.toggle('filled',n>i)
    }
    const both=values.tallCount===2&&values.shortCount===1
    const bouncing=sim.items.some(o=>{
      const p=sim.controls.get(o.s.id,'pump')!
      return p.q!==p.spec.initial
    })
    const gesture=world.pumps?.gesture()
    put('#advice',gesture==='outside'?'已偏离泵头，松手取消。':gesture?'已压下，松手取样。横向移出可取消。':
      both?'已取足，等两个泵头回弹。':bouncing?'泵头回位后，可以再按。':values.tallCount===2?'高瓶已满，请按矮青瓶。':values.shortCount===1?'矮瓶已满，请按高粉瓶。':'轻点泵头或按住向下拖，松手计一次。')
  }else{
    const lid=sim.controls.get('kettle','lid')!,on=!!values.powerOn,ready=!!values.ready
    put('#ready',on?'已锁定':ready?'已合严':lid.active?'合盖中':lid.committed<=-69?'已打开':'未合严')
    put('#power-status',on?'已通电':ready?'可以通电':'等待合盖')
    el('#ready').closest('.statusrow')!.classList.toggle('done',ready)
    el('#power-status').closest('.statusrow')!.classList.toggle('done',on)
    el('#lamp-led').classList.toggle('lit',on)
    el('#steady').style.width=(on?Math.min(sim.hold.elapsed*dt/.6*100,100):0)+'%'
    put('#advice',on?'灯已亮。保持通电 0.6 秒。':ready?'点手柄顶端的拨片，留意底座红灯。':lid.active?'沿弧线向壶口拖动，接近壶口时松手。':'抓住壶盖外缘，沿弧线拖向壶嘴。')
  }
  for (const key of id==='c1'?['tall','short']:['power','lid']) {
    const n=el('[data-anchor="'+key+'"]'),p=world.tab(key)
    const enabled=id==='c1'?!!values[key+'Available']:key==='power'?values.ready:!values.ready
    n.classList.toggle('highlight',!!enabled&&!!p?.visible&&!sim.hold.events)
    n.hidden=!p
    if(p){n.style.left=p.x+'px';n.style.top=p.y+'px'}
  }
}

function layout(id:CaseID) {
  const card=cards[id]
  doc.innerHTML='<main class="lesson '+id+'"><header>'+brand()+
    '<nav>'+list.map(k=>'<a href="#'+k+'" '+(k===id?'aria-current="page"':'')+'><b>'+k.toUpperCase()+'</b><span>'+names[k]+'</span></a>').join('')+'</nav>'+
    '<div class="tools">'+(id==='c3'?button('sound','关闭声音','sound'):'')+button('guide','操作帮助','help')+button('reset','重新开始','reset')+'</div></header>'+
    '<div class="pitch"><div><b class="tag">'+id.toUpperCase()+'</b><h1>'+card.title+'</h1></div><p>'+card.intro+'</p></div>'+
    '<section class="desk"><div class="theatre"><div id="stage"><canvas id="world" aria-label="'+card.title+' 三维操作区"></canvas>'+
    (id==='c3'?'<div id="source-preview" hidden role="status"></div>':'')+
    (id==='c3'?['antenna','source']:id==='c1'?['tall','short']:['lid','power']).map(x=>'<i hidden class="pin" data-anchor="'+x+'"></i>').join('')+
    '<div class="veil">正在布置场景…</div><div id="notice" hidden role="status"></div>'+
    '<div class="zoom-controls">'+button('plus','放大','focus')+'<button id="minus" aria-label="缩小" class="tool">−</button></div>'+
    '</div>'+(id==='c3'?'<div id="screen"><b id="signal-badge">TAPE</b><span id="transcript"></span><i><u></u><u></u><u></u><u></u><u></u></i></div>':'')+
    '<div id="views" role="group" aria-label="切换视角"></div></div>'+
    '<aside id="panel">'+(id==='c3'?panel():c12Panel(id))+
    '<section id="success" hidden aria-live="polite"><b>'+icon('check')+card.success+'</b><p></p><a class="solid" href="'+(id==='c1'?'#c2':id==='c2'?'#c3':'#')+'">'+(id==='c3'?'回到选关':'下一关')+icon('arrow')+'</a></section>'+
    (id==='c3'?'':'<section class="directions"><div>'+icon('bulb')+'操作提示</div><p>'+card.tips[1]+'</p></section>')+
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
  const audio=id==='c3'?createAudio(tracks):undefined
  let studio:Studio|undefined
  const check=audio?()=>checkMicrophone(sheet,signal,audio):undefined
  el('#guide').onclick=()=>help(id,check)
  if(audio) {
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
  }
  await Promise.all([physics??=R.init(),audio?.load()])
  signal.throwIfAborted()
  const world=await createScene(id,data.games[id],canvas,signal,tape=>studio?.insert(tape),locked)
  signal.throwIfAborted()
  const {sim,stage,input}=world
  studio=audio?new Studio(sim,audio,notify,world.deck!.seated):undefined
  const drawRadio=studio?hookRadio(studio,()=>locked()||input.busy(),signal):undefined
  const updateKeyboard=id==='c3'?undefined:keyboardParts(id,world,signal,locked)
  const order=id==='c3'?['wide','tapes','door','keys','source','dial','audio','mast','antenna']:
    ['wide',...world.views.filter(v=>v.id!=='wide').map(v=>v.id)]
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
    if(studio&&tips[view]&&!shown.has(view)&&!(view==='mast'&&studio.part('antenna').q<-45)){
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
    studio?.pause(locked())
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
        if(studio)studio.tick(sim.snapshot().controlEvents??[],dt)
        pending-=dt
      }
      world.deck?.update(studio!.destination,studio!.speed,delta)
      world.draw()
      if(drawRadio)drawRadio()
      else drawC12(id,world)
      updateKeyboard?.()
      const name=stage.orbit!.read().view??'wide'
      if(studio)for(const tag of ['antenna','source']){
        const n=el('[data-anchor="'+tag+'"]')
        const p=(tag==='antenna'?name==='mast'||name==='antenna':name==='source')?world.tab(tag):undefined
        n.hidden=!p?.visible||!studio.part(tag).enabled
        if(p){n.classList.add('highlight');n.style.left=p.x+'px';n.style.top=p.y+'px'}
      }
      for(const b of views)setPressed(b,b.dataset.view===name)
      const state=studio?[studio.open,studio.closed,studio.source,studio.choosing,studio.recording].join('/'):
        id==='c2'?[sim.signals.values.ready,sim.signals.values.powerOn].join('/'):[sim.signals.values.tallCount,sim.signals.values.shortCount].join('/')
      if(previousState!==state&&toastUntil===lastToast)dismiss()
      previousState=state
      lastToast=toastUntil
      const note=input.partNotice||''
      if(note&&partNotice!==note&&(!win||studio)){
        const recordingLock=name==='source'&&studio?.recording&&note==='部件已锁定，暂不可操作'
        notify(recordingLock?'请先停止录音，再切换音源。':note)
      }
      partNotice=note
      if(now>toastUntil)notice.hidden=true
      const done=studio?studio.step===3:!!sim.hold.events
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
        if(!studio)el('#advice').hidden=true
        document.querySelector('.directions')?.setAttribute('hidden','')
        put('#success p',studio?studio.result:cards[id].final)
        if(studio&&innerWidth<=870)notify(cards[id].success)
      }
    }
    raf=requestAnimationFrame(frame)
  }
  signal.addEventListener('abort',()=>cancelAnimationFrame(raf),{once:true})
  frame(performance.now())
  canvas.dataset.ready='1'
  el('.veil').hidden=true
  if(check&&quickCheck){quickCheck=false;check();suspend()}
}

async function start(){
  current?.abort()
  if(sheet.open)sheet.close()
  current=new AbortController()
  const {signal}=current
  document.title='小小物境 · 会动的部件'
  active=list.find(id=>location.hash==='#'+id)
  window.scrollTo(0,0)
  try {
    const data=await info
    if(signal.aborted)return
    if(active)await play(active,data,signal)
    else home(data,signal)
  }catch(e){if(!signal.aborted){current?.abort();report(e)}}
}
window.addEventListener('hashchange',start)
window.addEventListener('pagehide',()=>current?.abort())
window.addEventListener('pageshow',e=>{if(e.persisted)void start()})
void start()
