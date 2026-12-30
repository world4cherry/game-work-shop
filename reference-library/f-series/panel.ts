import {el,put,icon} from '../d-series/ui'
import {chutes,recipe} from './beads'
import {effects,type Key,type World} from './scene'

const bead=(name:string)=>'<i class="bead" data-color="'+name+'">'+name+'</i>'
const btn=(id:string)=>el<HTMLButtonElement>(id)
const caps=['第一段 · 烤底','第二段 · 上色','开门出炉']

// These aids offer larger targets on a narrow screen. Neither the tap nor the
// buttons can set a rule flag, move a rigid body, or report a win of their own.
function beads(w:World,available:()=>boolean){
  const feed=w.feed!
  el('#meters').innerHTML='<div class="line"><strong>从管底开始</strong><span id="filled"></span></div>'+
    '<div id="pattern">'+recipe.map((name,i)=>'<div>'+bead(name)+'<small>'+(i+1)+'</small></div>').join('')+'</div>'+
    '<div class="bins">'+chutes.map((c,i)=>'<button id="bin'+i+'">'+c.label+' <b></b></button>').join('')+'</div>'+
    '<button class="action" hidden id="reload">整管重装 '+icon('reset')+'</button>'
  const layers=Array.from(el('#pattern').children)
  const bins=chutes.map((_,i)=>{
    const b=btn('#bin'+i)
    b.onclick=()=>{
      const r=feed.next(i)
      if(available()&&r&&feed.click(r.gate))effects.play('hit')
    }
    return b
  })
  btn('#reload').onclick=()=>btn('#restart').click()
  return ()=>{
    const n=feed.levels.length,busy=feed.busy(),problem=feed.reason()
    const locked=!!problem||busy||!!w.sim.hold.events
    put('#filled',n+' / 6 颗')
    for(const [i,node] of layers.entries()){
      node.className=i===n&&!problem?'needed':i<n?feed.levels[i]===recipe[i]?'filled':'wrong':''
    }
    for(const [i,b] of bins.entries()){
      const next=feed.next(i)
      b.disabled=!next||locked
      const color=next?.color??''
      if(b.dataset.color!==color){
        b.querySelector('b')!.innerHTML=next?bead(color):'空'
        b.dataset.color=color
      }
    }
    btn('#reload').hidden=!problem&&!feed.stuck
    put('#prompt',problem||feed.warning||(feed.stuck?'珠子卡在汇入口':busy?'等待珠子落稳':n===6?'检查整管顺序':'下一颗 · '+recipe[n]+'珠'))
    put('#tip',problem?'重装后，先看看两颗蓝珠上面各是什么颜色。':feed.stuck?'请重装珠匣，再试一次。':
      '点金色托片或下方匣名。两颗蓝珠会露出不同的下一颗。')
    return ['花样装好了','六颗珠子各归其位，颜色与样条完全一致。']
  }
}

function pizza(w:World,available:()=>boolean){
  const {sim}=w,c=sim.controls,s=sim.signals.values
  const dials=[['power','总火力'],['share','上火占比']]
  el('#meters').innerHTML='<div class="line"><strong id="phase"></strong><span id="time"></span></div>'+
    '<div id="heat">'+['top','bottom'].map((name,i)=>'<div id="'+name+'"><div class="line"><span>'+(i?'底火':'上火')+' <b></b></span><small></small></div><div class="meter"><i></i><em></em></div></div>').join('')+'</div>'+
    '<div id="fine">'+dials.map(([id,name])=>'<div><span>'+name+'</span><div class="line"><button id="'+id+'-less" aria-label="降低'+name+'">'+icon('minus')+'</button><b id="'+id+'-value"></b><button id="'+id+'-more" aria-label="提高'+name+'">'+icon('plus')+'</button></div></div>').join('')+'</div>'+
    '<button class="action" id="switch"></button><button class="action" id="see-door" hidden>查看炉门 '+icon('focus')+'</button>'
  for(const [id] of dials)for(const dir of ['less','more']){
    btn('#'+id+'-'+dir).onclick=()=>{
      const spec=c.get(id,'dial')!.spec
      if(!available()||!c.down(id,'dial'))return
      c.drag(id,'dial',(dir==='less'?1:-1)/spec.steps!)
      c.up(id,'dial',true)
      effects.play('hit')
    }
  }
  btn('#switch').onclick=()=>{
    if(!available()||!c.down('switch','rocker'))return
    c.up('switch','rocker',true)
    effects.play('hit')
  }
  btn('#see-door').onclick=()=>{if(available())w.select('door')}
  let prior=0
  return ()=>{
    const stage=s.off?2:s.crust?1:0,targets=stage===0?[20,60]:[45,15]
    if(stage!==prior&&available()&&w.select(stage===2?'door':'whole'))prior=stage
    const door=c.get('oven','door')!,active=dials.some(([id])=>c.get(id,'dial')!.active)
    const ready=!!s.canConfirm,match=stage?s.finishMatch:s.crustMatch
    const ticks=sim.signals.windows[stage?'finishReady':'crustReady'].ticks
    put('#phase',caps[stage])
    // Never round a preview up across a qualification boundary.
    put('#time',stage===2?'炉门 '+Math.floor(door.q)+'°':ready?'已稳定':match?'稳定 '+(Math.floor(ticks/6)/10).toFixed(1)+' 秒':'目标 ±2')
    for(const [i,name] of ['top','bottom'].entries()){
      const heat=Math.round(Number(s[name+'Heat'])),selector='#'+name
      put(selector+' b',String(heat))
      put(selector+' small',stage===2?'已停火':'目标 '+targets[i])
      el(selector+' i').style.width=heat+'%'
      el(selector+' em').hidden=stage===2
      el(selector+' em').style.left=targets[i]+'%'
      el(selector).classList.toggle('ok',Math.abs(heat-targets[i])<=2)
    }
    for(const [id] of dials){
      const v=Math.round(Number(s[id+'Level']))
      put('#'+id+'-value',v+(id==='share'?'%':''))
      btn('#'+id+'-more').disabled=active||stage===2||v===100
      btn('#'+id+'-less').disabled=active||stage===2||v===0
    }
    btn('#switch').hidden=stage===2
    btn('#switch').disabled=!ready
    put('#switch',stage?'拨回停火':'拨到上色档')
    btn('#see-door').hidden=stage!==2
    el('#fine').hidden=stage===2
    const handle=door.q>=80?(door.active?'松手，准备出炉':'正在出炉'):door.q<4?'从把手向右下画弧，拉到 80°':'沿弧线继续下拉，开到 80°'
    put('#prompt',stage===2?handle:ready?'双表已达标，拨动开关':active?'对准刻度再松手':match?'保持火力不变':'让上下火同时对准刻线')
    put('#tip',stage===2?'在炉门视角，从把手向右下方画弧，最后向下拉。':'下排左盘调总量，右盘调分配。沿外圈拧动，也可用加减键微调。')
    return ['披萨出炉','烤底、上色都完成了。饼底酥脆，芝士正好。']
  }
}

function dispatch(w:World,available:()=>boolean){
  const {sim,input}=w
  el('#meters').innerHTML='<div class="line"><strong id="steps"></strong><span>最短 9 步</span></div>'+
    '<div class="routes">'+['消防车','救护车'].map((name,i)=>'<div class="route" id="route'+i+'"><i></i>'+name+'<b></b></div>').join('')+
    '</div><button class="action" id="undo">'+icon('undo')+' 撤销一步</button>'
  const cars=['A','B'].map(id=>sim.items.find(o=>o.s.id===id)!)
  const undo=btn('#undo')
  undo.onclick=()=>{
    if(!available()||!sim.undoRail())return
    input.clearRailNotice();effects.play('hit')
  }
  return ()=>{
    const at=cars.map((o,i)=>{
      const p=o.body.translation()
      const arrived=Math.abs(i?p.z-1.2:p.x-1.6)<=.04&&!o.dragging
      const q='#route'+i
      el(q).classList.toggle('ok',arrived)
      put(q+' b',arrived?'就位':i?'蓝十字':'红箭头')
      return arrived
    })
    const n=sim.moves
    put('#steps','已挪 '+n+' 步')
    undo.disabled=!n||input.busy()||!!sim.hold.events
    const cue=input.railNotice
    put('#prompt',cue==='blocked'?'有车挡住了，先给它腾位':cue==='end'?'已到这条车道的尽头':
      at.every(Boolean)?'两车就位，准备出发':at.some(Boolean)?'已就位一辆，再挪另一辆':'沿车身方向拖动')
    put('#tip','底座表示占地，消防车占三格。一次能挪多格，松手后停在最近的空位。')
    return [n===9?'最短路线！':'双车出勤','两辆救援车同时出发，共用 '+n+' 步。'+(n===9?'你走出了一条最短路线。':'试试能不能压到 9 步。')]
  }
}

export function panel(key:Key,w:World,available:()=>boolean){
  return {f1:dispatch,f2:beads,f3:pizza}[key](w,available)
}
