import R from '@dimforge/rapier3d-compat'
import {dt} from '../../workshop/engine/world'
import {license} from '../d-series/models'
import {el,put,icon,button,brand,touchActions} from '../d-series/ui'
import {effects,sound,read,covers,mount,type Library,type Key,type World} from './scene'
import {tableNames,tableTips} from './match'
import {bindTrigger} from './trigger'
import {bindPlates} from './plates'
import './styles.css'

const pages={
  e1:{name:'环灯谜盒',tag:'解谜',intro:'循着线路，点亮指定的四盏灯。',task:'双圈灯全亮，单圈灯全灭。',
    tips:['点一下摇臂，会同时翻转两端灯的明暗。再点一次即可拨回。','1 号和 5 号还各连着一条跨线，多影响一盏灯。','看清双圈刻线。即使双圈全亮，只要还有单圈灯亮着，锁就不会开。']},
  e2:{name:'晨雾苗圃',tag:'时机',intro:'推着喷瓶，避开蜂儿照料三盆香草。',task:'拖动星标瓶身，避开蜜蜂，为三盆香草各喷一次水。',
    tips:['拖瓶身左右移动，让喷口对准一盆香草。松手等扳机亮，再按下并松开。','可以直接按瓶上的扳机，也可以使用放大的「按动扳机」。两处都要在可喷时按下，直到松开都不能有蜜蜂闯入。','已喷水的香草会留下水珠。重复喷同一盆不会多记。']},
  e3:{name:'桌上气垫球',tag:'技巧',intro:'偏一点，借边板绕过门前的挡柱。',task:'拖动橙色击槌，把蓝色球饼打入对面球门。连过三局。',
    tips:['手机可先选「开球」放大。按住橙色击槌，先横移约半个槌身，再快速向前推。蹭球的右侧会把球打向左边。','中梁拦住球槌，球饼可以穿过去。击出后松手，等球落槽停稳计分。','没进可以接着打。球停稳后能重新发本局的球，已得分和击数保留。换局后注意挡板的位置。']}
}
const host=el('#shell'),sheet=el<HTMLDialogElement>('#sheet')
const assets=read(),complete=new Set<Key>()
const best=new Map<Key,number>()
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
  dialog('作品与素材','<p>互动工坊提供物理交互、模型部件、信号与单关判定。小小物境制作了球台、连续三局、灯阵、喷雾和场景装饰。目录模型保留原始几何，根据场景调整摆放、比例、光照和关节姿态。</p><ul>'+
    data.models.map(m=>'<li><a href="'+m.source+'" rel="noopener noreferrer" target="_blank">'+m.id+'</a><br>'+m.author+' · '+m.license+'</li>').join('')+
    '</ul><p><a href="https://creativecommons.org/licenses/by/4.0/" rel="noreferrer" target="_blank">CC BY 4.0</a>　<a href="https://creativecommons.org/publicdomain/zero/1.0/" rel="noreferrer" target="_blank">CC0 1.0</a></p><details><summary>运行库许可</summary>'+
    data.licenses.map(n=>'<button data-license="'+n+'">'+n+'</button>').join('')+'<pre></pre></details>')
  for(const btn of sheet.querySelectorAll<HTMLButtonElement>('[data-license]')){
    btn.onclick=async()=>{const p=el('pre');p.textContent=await license(btn.dataset.license!)}
  }
}
function menu(data:Library,signal:AbortSignal){
  document.title='小小物境 · E 系列'
  host.innerHTML='<main class="home"><header>'+brand+'<span>互动工坊　/　系列 E</span></header>'+
    '<section class="hero"><h1>巧手小挑战</h1><p>一只谜盒，三盆香草，还有一张等你开球的球台。</p></section><div class="covers">'+
    keys(data).map(k=>'<a class="tile '+k+'" href="#'+k+'"><div class="picture"><b>'+k.toUpperCase()+'</b><img hidden data-cover="'+k+'" alt="'+pages[k].name+'"></div><div class="words"><h2>'+pages[k].name+'</h2><p>'+pages[k].intro+'</p><span>'+(complete.has(k)?'再玩一次':'开始试玩')+icon('arrow')+'</span></div></a>').join('')+
    '</div>'+footer+'</main>'
  el('#credits').onclick=()=>credits(data)
  void covers(data,signal).catch(e=>{if(!signal.aborted)console.error(e)})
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
    (key==='e2'?'<button id="trigger" class="action">按动扳机</button>':'')+
    '<button id="serve" class="action" hidden>重新发球 '+icon('reset')+'</button></div>'+
    '<div id="win" hidden aria-live="polite"><h2></h2><p></p><a href="#'+(next??'')+'" class="action">'+(next?'下一关 · '+pages[next].name:'回到选关')+icon('arrow')+'</a><button id="again">再玩一次</button></div></aside></div>'+footer+'</main>'
}

function status(key:Key,w:World,round:number,shots:number){
  const {sim,match}=w,done=!!sim.hold.events,meters=el('#meters')
  let title='',tip='',markup='',result='',actions=0
  if(key==='e3'&&match){
    const goals=round-1+Number(done),current=shots+match.shots
    markup='<div class="score"><b>进球 '+goals+' / 3</b><span>'+current+' 次击球</span></div><div class="dots">'+tableNames.map((label,i)=>
      '<div class="'+(i<goals?'ok':i===goals?'now':'')+'"><i>'+(i<goals?icon('check'):i+1)+'</i>'+label+'</div>').join('')+'</div>'
    title=done?(goals<3?'进球！准备下一局':'三球全部入槽'):match.inTray?(match.held?'球已入槽，请松开击槌':'球已入槽，等待停稳'):
      match.moving?'球在运动中':match.canServe?(match.distant?'够不到球时可重发':'再试一击，或重新发球'):'第 '+round+' 局 · '+tableNames[round-1]
    tip=done?'':match.inTray?'停稳后自动计分。':tableTips[round-1]
    actions=current
    result='三局共击球 '+current+' 次。'+(current===3?'三击全中！':'')
    el('#serve').hidden=!match.canServe
  }
  if(key==='e2'){
    const s=sim.signals.values,n=Number(s.activations)
    const names=['左盆','中盆','右盆'],pots=[1,2,3]
    const count=pots.filter(i=>s['wet'+i]).length,at=pots.find(i=>s['aligned'+i])
    const trigger=el<HTMLButtonElement>('#trigger'),lever=sim.controls.get('bottle','trigger')!
    const active=lever.active,returning=!active&&lever.q!==lever.spec.initial
    markup='<div class="score"><b>已喷 '+count+' / 3</b><span>扣动 '+n+' 次</span></div><div class="dots">'+pots.map(i=>{
      const wet=s['wet'+i],bee=s['blocked'+i]
      return '<div class="'+(wet?'ok':bee?'bee':i===at?'now':'')+'"><i>'+(wet?icon('check'):bee?'蜂':i)+'</i>'+names[i-1]+'</div>'
    }).join('')+'</div>'
    title=done?'三盆香草都浇好了':returning?'扳机回弹中':active&&w.mist.interrupted?'时机已过，松开后再试':
      !at?'沿木架移动喷瓶':s.dragging?'已对准'+names[at-1]+'，松开瓶身':
      s['wet'+at]?names[at-1]+'已经喷过了':s['blocked'+at]?'蜜蜂正经过'+names[at-1]:
      !s.ready?'等喷瓶停稳':active?'松开扳机喷水':names[at-1]+'可喷，按下再松开'
    tip=!at?'把星标移到花盆正上方。':s['wet'+at]?'拖动瓶身，换一盆试试。':s['blocked'+at]?'等它飞走，或先照顾另一盆。':'扳机亮时可喷水，按住时也要避开蜜蜂。'
    const stamp=String(n)
    if(w.mist.attempt!==stamp){
      if(n&&w.mist.count===count){
        w.mist.message=at&&s['wet'+at]?'这一盆已经喷过了':'未记入 · 等扳机亮后再按放'
        w.mist.until=sim.tick+82
      }else w.mist.until=0
      w.mist.count=count;w.mist.attempt=stamp
    }
    if(w.mist.until>sim.tick)tip=w.mist.message
    trigger.classList.toggle('ready',s.ready===true&&!returning&&!w.mist.interrupted)
    trigger.disabled=done||returning
    actions=n
    result='扣动扳机 '+n+' 次，三盆都已完成。'+(n===3?'每次都喷准了！':'')
  }
  if(key==='e1'){
    const s=sim.signals.values
    const count=(ids:number[])=>ids.filter(i=>s['lamp'+i]).length
    const hits=count([1,2,3,7]),extra=count([4,5,6,8])
    const steps=w.art.targets.reduce((sum,t)=>sum+sim.controls.get(t.objectId,t.part)!.activations,0)
    const pressed=w.art.targets.find(t=>sim.controls.get(t.objectId,t.part)?.active)
    markup='<div class="score"><b>灯阵</b><span>拨动 '+steps+' 次</span></div><div class="lights"><span>双圈亮 '+hits+' / 4</span><span>单圈亮 '+extra+' / 4</span></div>'
    title=done?'谜盒打开了':pressed?'松开拨片，查看灯光变化':hits===4?'还有 '+extra+' 盏单圈灯要熄灭':'点一下拨片，翻转相邻灯'
    tip='铜色虚线连接远端灯。1 和 5 号拨片各会改变三盏灯。'
    actions=steps
    result='共拨动 '+steps+' 次。'+(steps===5?'达成最少步数！':'')
  }
  if(meters.dataset.markup!==markup){meters.innerHTML=markup;meters.dataset.markup=markup}
  put('#prompt',title);put('#tip',tip)
  if(done&&w.elapsed>=.9&&(key!=='e3'||round===3)&&el('#win').hidden){
    el('#win').hidden=false;el('#play').hidden=true
    const fewest=Math.min(actions,best.get(key)??Infinity)
    best.set(key,fewest)
    put('#win h2',title);put('#win p',result+' 本次试玩最佳 '+fewest+' 次。')
    complete.add(key)
  }
}

async function play(data:Library,key:Key,signal:AbortSignal){
  layout(data,key)
  const master=signal
  let local:AbortController|undefined,shots=0,round=1
  const locked=()=>master.aborted||document.hidden||sheet.open
  el('#restart').onclick=el('#again').onclick=()=>void open()
  el('#credits').onclick=()=>credits(data)
  el('#help').onclick=()=>dialog(pages[key].name+' · 玩法','<ol>'+pages[key].tips.map(s=>'<li>'+s+'</li>').join('')+'</ol><form method="dialog"><button class="action">继续试玩</button></form>')
  const toggle=el('#sound')
  function refresh(){
    const on=effects.audioState().enabled
    toggle.innerHTML=icon(on?'sound':'mute')
    toggle.title=on?'关闭声音':'开启声音'
    toggle.setAttribute('aria-label',toggle.title)
    toggle.setAttribute('aria-pressed',String(on))
  }
  toggle.onclick=()=>{sound();refresh()}
  refresh()
  master.addEventListener('abort',()=>local?.abort(),{once:true})
  await (physics??=R.init())
  master.throwIfAborted()
  async function serve(){
    local?.abort()
    const {signal}=local=new AbortController()
    const old=el<HTMLCanvasElement>('#world')
    const canvas=old.cloneNode(false) as HTMLCanvasElement
    old.replaceWith(canvas)
    el('#loading').hidden=false;el('#serve').hidden=true
    let assist:ReturnType<typeof bindTrigger>|undefined
    const blocked=()=>locked()||!!assist?.held
    const w=await mount(key,data.games[key]!,canvas,signal,blocked,round)
    signal.throwIfAborted()
    const {sim,stage,input,level}=w
    const available=()=>!locked()&&!input.busy()
    if(key==='e2')assist=bindTrigger(el<HTMLButtonElement>('#trigger'),sim,signal,available)
    if(key==='e1')assist=bindPlates(canvas,sim,w.ui,signal,available)
    const orbit=stage.orbit!,opts=level.scene.orbit!
    el('#views').innerHTML=opts.views!.map(v=>'<button data-view="'+v.id+'">'+v.label+'</button>').join('')+'<button data-view="back" aria-label="返回之前视角">'+icon('undo')+'</button>'
    const views=Array.from(document.querySelectorAll<HTMLButtonElement>('[data-view]'))
    const pan=el('#pan'),flash=el('#flash')
    flash.hidden=true
    let until=0,lastView='',notice=''
    function notify(s:string){
      put('#flash',s);flash.hidden=false;until=performance.now()+1900
    }
    function change(view:string){
      if(!locked()&&!sim.hold.events&&(assist?.held||!w.select(view)))notify(input.partNotice||'请先松手，再切换视角。')
    }
    for(const b of views)b.onclick=()=>change(b.dataset.view!)
    pan.hidden=!opts.pan
    pan.onclick=()=>change('pan')
    for(const [id,factor] of [['in',1.22],['out',1/1.22]] as const)el('#'+id).onclick=()=>{
      if(!blocked()&&!input.busy()&&!sim.hold.events){orbit.scale(factor);w.draw()}
    }
    el('#loading').hidden=true
    let previous=performance.now(),pending=0,raf=0
    function restart(next:boolean){
      if(signal.aborted||locked())return
      if(next){if(!sim.hold.events||round===3)return;round++}
      else if(!w.match?.canServe||input.busy())return
      shots+=w.match!.shots
      void serve().catch(e=>{if(!master.aborted)report(e)})
    }
    el('#serve').onclick=()=>restart(false)
    function suspend(){
      assist?.cancel()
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
          w.draw(delta)
          status(key,w,round,shots)
          if(key==='e3'&&sim.hold.events&&round<3&&w.elapsed>=1){restart(true);return}
          const pose=orbit.read(),stamp=[pose.view,pose.canBack,pose.panMode,!!sim.hold.events].join('/')
          if(stamp!==lastView){
            lastView=stamp
            for(const id of ['#in','#out','#pan'])el<HTMLButtonElement>(id).disabled=!!sim.hold.events
            for(const b of views){
              b.disabled=!!sim.hold.events||(b.dataset.view==='back'&&!pose.canBack)
              b.setAttribute('aria-pressed',String(b.dataset.view===pose.view))
            }
            pan.setAttribute('aria-pressed',String(!!pose.panMode))
          }
          if(input.partNotice&&notice!==input.partNotice)notify(input.partNotice)
          notice=input.partNotice
          if(now>until)flash.hidden=true
          if(!el('#win').hidden&&w.elapsed>=1.6){
            const resize=new ResizeObserver(()=>{if(!signal.aborted)w.draw()})
            resize.observe(canvas)
            signal.addEventListener('abort',()=>resize.disconnect(),{once:true})
            return
          }
        }
        raf=requestAnimationFrame(frame)
      }catch(err){if(!master.aborted)report(err)}
    }
    signal.addEventListener('abort',()=>cancelAnimationFrame(raf),{once:true})
    frame(performance.now())
  }
  await serve()
}
function report(err:unknown){
  current?.abort();effects.pause()
  console.error(err)
  host.innerHTML='<main><h2>场景未能打开</h2><p></p><button class="action">重新加载</button></main>'
  put('main p',err instanceof Error?err.message:'请检查 WebGL 2 支持。')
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
