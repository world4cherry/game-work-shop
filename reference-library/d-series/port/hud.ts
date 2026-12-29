import { el, put, icon, button, cards } from '../ui'
import type { Key } from '../models'
import { deck, height, bedTop, orders, limit, type Shift } from './shift'
import type { PortView } from './view'

export function harborLayout(keys:Key[]) {
  const tools=button('sound','开启声音','mute')+button('help','操作提示','help')+button('restart','重新开始','reset')
  const colors=['#df522e','#158884','#3261a8']
  const shots=[['whole','全景'],['front','正面'],['top','俯看'],['bed','车板'],['back','返回']]
  return '<main class="game d3 port"><header><a href="#" class="quay-name" aria-label="返回选关">'+icon('back')+
    '<span><i></i>港口吊装</span></a><nav aria-label="切换关卡">'+keys.map(k=>'<a href="#'+k+'" '+
    (k==='d3'?'aria-current="page"':'')+'>'+k.toUpperCase()+'<span>'+cards[k].short+'</span></a>').join('')+
    '</nav><div class="tools">'+tools+'</div></header>'+
    '<section id="stage"><canvas id="world" tabindex="0" aria-label="港口吊装。按住货箱拖到平板车，落点变绿松手。也可空格起吊，方向键横移，空格下放。"></canvas>'+
    '<div class="manifest"><span>装车顺序</span><div>'+orders.map((o,i)=>'<strong style="--paint:'+colors[i]+'" data-slot="'+i+'">'+o.code+icon('check')+'</strong>').join('')+'</div></div>'+
    '<div class="telemetry"><div id="wind"></div><time id="clock">00:00.0</time></div>'+
    '<div id="markers" aria-hidden="true"><i id="hook" hidden></i><i id="trailer" hidden></i></div>'+
    '<div id="cue"><div id="sight" hidden><em>落点</em><div><i></i><b></b></div><strong></strong></div><span role="status" id="advice"></span></div>'+
    '<div id="success" hidden aria-live="polite"><section><div class="seal">'+icon('check')+'</div><h2>三车发运完成</h2>'+
    '<p></p><ol></ol><div class="awards"></div><button id="again" class="primary">再跑一班'+icon('reset')+'</button><a href="#">回到选关</a></section></div>'+
    '<div id="loading" class="loading">正在布置码头…</div></section>'+
    '<footer><div id="views" aria-label="观察视角" role="group">'+shots.map(([id,title])=>'<button data-view="'+id+'">'+
      (id==='whole'?icon('focus'):id==='back'?icon('undo'):'')+title+'</button>').join('')+'</div>'+
    '<span class="gestures">下拉缓降 · 拖空白处转镜 · 滚轮或双指缩放</span>'+
    '<div class="lens">'+button('zoom-in','放大','plus')+button('zoom-out','缩小','minus')+button('pan','平移镜头','pan')+
    '<button id="credit" title="作品与素材" aria-label="作品与素材">'+icon('cube')+'</button></div></footer></main>'
}

const pad=(n:number)=>String(n).padStart(2,'0')
function time(seconds:number){
  const ticks=Math.ceil(seconds*10-1e-7)
  return pad(Math.floor(ticks/600))+':'+pad(Math.floor(ticks/10)%60)+'.'+ticks%10
}
function feedback(q:Shift,canLetGo:boolean,pressed:boolean){
  if(q.message)return q.message
  if(q.queued)return '小车到位后下放'
  switch(q.phase){
    case 'idle':return q.tries?'重吊 '+q.order.code+' 号箱，向'+(q.x>deck?'左':'右')+'微调，绿时松手':'按住 '+q.order.code+' 号箱拖向吊机下的车板，绿时松手'
    case 'lock':return q.tries?'吊具正在落锁':'吊具落锁 · 向右拖到车板'
    case 'raise':return q.tries?'重新起吊，横拖调整位置':'正在起吊 · 横拖控制小车'
    case 'carry':
      if(canLetGo)return pressed?'现在松手！':'现在点一下箱子，下放！'
      if(Math.abs(q.target-deck)>1.05)return '横拖到车板上方，下拉可缓降'
      if(Math.abs(q.speed)>1.1)return '小车还在移动，先别松手'
      // The motor may look centred while crosswind and the remaining swing
      // both carry the load away. Never tell players to steer with the error.
      const error=q.releaseOffset,command=q.target-deck
      const correct='向'+(error>0?'左':'右')+'微调'
      if(error*command>0&&Math.abs(command)>q.greenLimit)return correct+'，对准车板中央'
      if(q.index&&Math.abs(error)>q.greenLimit){
        if(error*command>0)return correct+'，抵消风偏'
        if(error*command<0)return '等风缓，观察落点'
        return '等风缓，或'+correct
      }
      if(error*command<0)return '箱子还在摆动'
      return pressed?'稳住，等落点变绿再松手':'横拖微调，绿时点箱子下放'
    case 'lower':return '下放中'
    case 'settle':return q.aligned?'正在落稳':'检查四角'
    case 'depart':{
      const r=q.receipts[q.index]
      return r.code+' 号已装车　'+(Math.abs(r.offset)<.04?'精准落位':r.tries===1?'一吊到位':'已发车')
    }
    case 'done':return ''
  }
}

export function headsUp(q:Shift,view:PortView) {
  const aim=el('#sight'),needle=el('#sight b'),cue=el('#cue')
  const slots=Array.from(document.querySelectorAll<HTMLElement>('[data-slot]'))
  const hook=el('#hook'),trailer=el('#trailer')
  const shots=Array.from(document.querySelectorAll<HTMLButtonElement>('[data-view]'))
  function marker(node:HTMLElement,x:number,y:number,z:number,visible:boolean){
    const p=view.project(x,y,z)
    node.hidden=!visible||!p.visible
    if(!node.hidden)node.style.transform='translate('+p.x.toFixed(1)+'px,'+p.y.toFixed(1)+'px)'
  }
  let camera='',order=''
  return (pressed:boolean)=>{
    const vc=[view.pan,view.id,view.canBack].join(' ')
    if(vc!==camera){
      camera=vc
      el('#pan').setAttribute('aria-pressed',String(view.pan))
      for(const b of shots){
        b.disabled=b.dataset.view==='back'&&!view.canBack
        b.setAttribute('aria-pressed',String(view.id===b.dataset.view))
      }
    }
    const now=q.index+'-'+q.receipts.length
    if(now!==order){
      order=now
      slots.forEach((s,i)=>{s.className=i<q.receipts.length?'sent':i===q.index?'current':''})
    }
    const green=view.canLand()
    const departing=q.phase==='depart'||q.phase==='done'
    const moving=q.phase==='carry'||q.phase==='lower'
    marker(hook,q.x,q.y+height/2+.04,2.68,q.ready)
    marker(trailer,deck,bedTop+.08,0,!departing&&q.phase!=='settle')
    put('#clock',time(q.secondsPlayed))
    const strength=Math.abs(q.wind)
    const direction=q.wind<0?'←':'→'
    const wind=strength<.24?' 微弱':' '+direction.repeat(1+Number(strength>1.5)+Number(strength>2.85))
    put('#wind',q.index===0?'无风':(q.index===1?'侧风':'阵风')+wind)
    aim.hidden=!moving
    if(moving){
      const offset=q.releaseOffset
      const n=Math.round(Math.abs(offset)*100)
      const mark=limit(offset/(q.greenLimit*9.6),-1,1)
      put('#sight em',q.line>.2?'缓降':'落点')
      needle.style.left=(50+mark*48)+'%'
      put('#sight strong',n===0?'正中':(offset<0?'左':'右')+'偏 '+(n>99?(n/100).toFixed(1)+' m':n+' cm'))
    }
    cue.className=green||departing?'go':q.message?'miss':''
    const lost=q.ready&&!view.inFrame(q.x,q.y)
    put('#advice',view.pan?'平移镜头中，点平移键退出':lost?'点「全景」找 '+q.order.code+' 号箱':feedback(q,green,pressed))
    if(q.phase==='done'&&el('#success').hidden){
      const total=q.receipts.reduce((n,row)=>n+row.tries,0)
      put('#success p',time(q.secondsPlayed)+'　·　'+(total===3?'全部一吊到位':'共下放 '+total+' 次'))
      el('#success ol').innerHTML=q.receipts.map(r=>'<li><b>'+r.code+' 号</b><span>偏差 '+(Math.ceil(Math.abs(r.offset)*1000)/10).toFixed(1)+' cm</span><strong>'+
        (r.tries===1?'一次到位':r.tries+' 次下放')+'</strong></li>').join('')
      const awards:[string,boolean][]=[['零返工',total===3],['20 秒内',q.secondsPlayed<=20+1e-8],
        ['每车 ≤ 5 cm',q.receipts.every(r=>Math.abs(r.offset)<=.05)]]
      el('.awards').innerHTML=awards.map(([name,ok])=>'<span class="'+(ok?'earned':'')+'" aria-label="'+
        name+(ok?'，已达成':'，未达成')+'">'+(ok?'★':'☆')+' '+name+'</span>').join('')
      el('#success').hidden=false
      el('#again').focus({preventScroll:true})
    }
  }
}
