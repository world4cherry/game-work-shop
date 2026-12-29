import { el, put, icon, setPressed } from '../../c-series/ui'
import { Studio } from './studio'
import { updateInputs } from './mic-check'

const sourcesInOrder=['LINE IN','RADIO','TAPE']
const sliders = [
  ['tuning','调谐',76,90,.1],['antenna','天线',0,200,1],
  ['mic','麦克风',0,100,1],['volume','音量',0,100,1]
] as const
const keys=[['pause','暂停','pause'],['rec','录音','dot'],['rew','倒带','rew'],['play','播放','play'],['stop','停止','stop'],['ff','快进','ff']]

export function panel(){
  return '<section class="tasks" aria-label="任务进度">'+
    ['听预告','找电台','留一句话'].map((s,i)=>'<span data-task="'+i+'"><b>'+(i+1)+'</b>'+s+'</span>').join('')+
    '</section><p id="advice" role="status"></p>'+
    '<div id="recording" hidden><span></span><meter min="0" max="1" aria-label="输入电平"></meter><button id="resume-voice" hidden>继续</button><button id="stop-voice">停止录音</button></div>'+
    '<div class="headrow"><span>音源</span><div class="selector" role="group" aria-label="切换音源">'+
      sourcesInOrder.map((s,i)=>'<button data-source="'+i+'">'+s+'</button>').join('')+'</div></div>'+
    '<div class="source-controls"><div id="tape-slots"><div class="bay"><button data-tape="intro"><i></i><span>预告带</span></button><button data-tape="message"><i></i><span>留言带</span></button>'+
    '<button id="door">'+icon('eject')+'<span>开仓</span></button></div>'+
    '<div class="tape-position"><span id="cassette">未装带</span><span id="counter"></span></div>'+
    '<div class="rail"><div id="playhead"></div></div>'+
    '<div class="transport" role="group" aria-label="录放按键">'+keys.map(([id,label,ico])=>'<button data-key="'+id+'" aria-label="'+label+'">'+icon(ico)+'<small>'+label+'</small></button>').join('')+'</div></div>'+
    '<div id="frequency" hidden><div class="fm-line"><b>FM</b><span id="fm-number"></span><span>MHz</span><small id="station-name"></small></div><div class="scale"><i id="needle"></i></div><div class="fm-limits"><span>76</span><span>83</span><span>90</span></div></div>'+
    '<p hidden id="line-note">'+icon('muted')+'<b>LINE IN 没有接入外部信号</b>选择 RADIO 收音或 TAPE 走带。</p>'+
    '<div class="knobs">'+sliders.map(([id,name,min,max,step])=>
    '<label data-slider="'+id+'"><span>'+name+'</span><input id="'+id+'" type="range" min="'+min+'" max="'+max+'" step="'+step+'" aria-label="'+name+'"><output for="'+id+'"></output></label>').join('')+'</div></div>'+
    '<div class="choice" role="group" aria-labelledby="choice-title" hidden><b id="choice-title">想留下什么声音？</b>'+
    '<p>最长 20 秒，只留在本局，不上传。录制中切到后台或打开帮助会取消本次录音。重开或离开后清除。</p><p id="mic-info" role="status" hidden></p>'+
    '<label class="input-options" hidden>输入设备<select id="input-device"></select></label>'+
    '<button id="voice">'+icon('mic')+'允许麦克风并录音</button><button id="sample">用示例留言练习</button><button id="cancel-mic">取消</button></div>'
}

export function hookRadio(s:Studio,locked:()=>boolean,signal:AbortSignal) {
  const on=(sel:string,fn:(btn:HTMLButtonElement)=>void)=>{
    document.querySelectorAll<HTMLButtonElement>(sel).forEach(b=>{
      b.addEventListener('click',()=>{if(!locked())fn(b)},{signal})
    })
  }
  on('[data-source]',b=>s.adjust('source',Number(b.dataset.source)))
  on('[data-key]',b=>s.tap(b.dataset.key!))
  on('#door',()=>s.toggleDoor())
  on('[data-tape]',b=>s.insert(b.dataset.tape===s.installed?null:b.dataset.tape as 'intro'|'message'))
  const devices=el<HTMLSelectElement>('#input-device')
  let options=s.session.inputs
  on('#voice',()=>void s.choose('mic',devices.value))
  on('#resume-voice',()=>{if(s.recording&&s.paused)s.tap('pause')})
  on('#sample',()=>void s.choose('sample'))
  on('#cancel-mic',()=>void s.choose('cancel'))
  on('#stop-voice',()=>s.tap('stop'))
  for(const [key] of sliders){
    const node=el<HTMLInputElement>('#'+key)
    node.addEventListener('input',()=>{
      if(!locked())s.adjust(key,node.valueAsNumber*(key==='antenna'?-1:1))
    },{signal})
  }
  function clock(value:number,precise=false){
    const ss=precise?value.toFixed(1).padStart(4,'0'):String(Math.floor(value)).padStart(2,'0')
    return '0:'+ss
  }
  const buttons=(selector:string)=>Array.from(document.querySelectorAll<HTMLButtonElement>(selector))
  const sources=buttons('[data-source]'), tapes=buttons('[data-tape]'), actions=buttons('[data-key]')
  const tasks=Array.from(document.querySelectorAll<HTMLElement>('[data-task]'))
  const choice=el('.choice'),recorder=el('#recording')
  const preview=el('#source-preview')
  let prompt:HTMLElement|undefined
  return ()=>{
    const a=s.session,r=a.recording
    put('#advice',s.advice)
    tasks.forEach((n,i)=>{
      n.classList.toggle('done',s.completed[i]);n.classList.toggle('current',s.step===i)
      const digit=s.completed[i]?'✓':String(i+1)
      if(n.firstElementChild!.textContent!==digit)n.firstElementChild!.textContent=digit
    })
    const source=s.source, candidate=s.candidateSource
    preview.hidden=candidate===undefined
    if(candidate!==undefined)put('#source-preview',candidate===source?
      '当前音源 · '+sourcesInOrder[source]:'松手切到 '+sourcesInOrder[candidate])
    sources.forEach(b=>{
      const value=Number(b.dataset.source)
      setPressed(b,value===source)
      b.classList.toggle('candidate',candidate!==source&&value===candidate)
      b.disabled=s.recording||s.choosing
    })
    el('#frequency').hidden=s.source!==1
    el('#tape-slots').hidden=s.source!==2
    el('#line-note').hidden=s.source!==0
    const {gain,station,tuned}=s.reception
    if(s.source===1){
      const freq=s.part('tuning').value
      put('#fm-number',freq.toFixed(1))
      put('#station-name',tuned?station.name:gain>.2?'信号较弱':'寻找信号')
      el('#needle').style.left=((freq-76)/14*100)+'%'
    }
    tapes.forEach(b=>{
      setPressed(b,b.dataset.tape===s.installed)
      b.disabled=s.changing||s.recording||s.choosing
      b.title=b.dataset.tape===s.installed?'开仓后点此取出':'开仓后点此装入'
    })
    put('#door span',s.open?'合仓':'开仓')
    const name=s.changing?'正在换带…':s.installed==='intro'?'预告带':s.installed==='message'?
      s.message==='sample'?'留言带 · 示例':s.message?'留言带 · 本局录音':'空白留言带':'未装带'
    const writing=s.recording&&(r.state==='recording'||r.state==='paused')
    const time=writing?r.seconds:s.cursor, total=writing?r.limit:s.duration
    const label=writing?'留言带 · '+(s.paused?'已暂停':'录制中'):name
    put('#cassette',(s.open?'仓门打开 · ':s.closed?'':'仓门未合 · ')+label)
    const shortClip=!writing&&total<1
    put('#counter',total?clock(time,writing||shortClip)+' / '+clock(total,shortClip):'–:––')
    el('#playhead').style.width=(total?time/total*100:0)+'%'
    actions.forEach(b=>{
      const key=b.dataset.key!
      setPressed(b,!!s.part(key).latched||(key==='rew'&&s.speed<0)||(key==='ff'&&s.speed>1))
      b.disabled=(s.recording||s.choosing)&&!['pause','stop'].includes(key)
    })
    el<HTMLButtonElement>('#door').disabled=s.changing||s.recording||s.choosing
    for(const [key] of sliders){
      const n=el<HTMLInputElement>('#'+key)
      const item=s.part(key),angle=key==='antenna'
      const v=angle?-item.q:item.value
      if(!item.active&&Math.abs(n.valueAsNumber-v)>.001)n.value=String(v)
      if(item.active)n.value=String(v)
      const text=key==='tuning'?v.toFixed(1):Math.round(v)+(angle?'°':'%')
      if(n.nextElementSibling!.textContent!==text)n.nextElementSibling!.textContent=text
      n.parentElement!.hidden=(key==='tuning'||angle)?s.source!==1:key==='mic'&&(s.source!==2||s.installed!=='message')
    }

    choice.hidden=!s.choosing
    el('#panel').classList.toggle('choosing',s.choosing)
    put('#choice-title',s.message?'要重新写入这盘留言带吗？':'想留下什么声音？')
    if(options!==a.inputs){
      options=a.inputs
      updateInputs(devices,options)
    }
    put('#mic-info',s.error)
    el('#mic-info').hidden=!s.error
    recorder.hidden=!s.recording
    if(s.recording){
      const pending=r.state==='requesting',paused=r.state==='paused'
      const status=pending?'等待麦克风许可':paused?'暂停中 '+r.seconds.toFixed(1)+' 秒':
        r.state==='starting'||r.seconds<.05?'正在接收音频':'录制中 '+r.seconds.toFixed(1)+' 秒'
      put('#recording span',status)
      const meter=el<HTMLMeterElement>('#recording meter')
      meter.hidden=paused||!writing
      meter.value=r.level
      el('#resume-voice').hidden=!paused
      put('#stop-voice',pending?'取消请求':'停止录音')
    }
    const next=s.choosing?choice:s.recording?recorder:undefined
    if(next!==prompt){
      prompt=next
      if(next){
        if(next===choice){
          choice.tabIndex=-1
          choice.focus({preventScroll:true})
        }else el('#stop-voice').focus({preventScroll:true})
        next.scrollIntoView({block:'nearest',inline:'nearest'})
      }else if(document.activeElement===document.body||choice.contains(document.activeElement)||recorder.contains(document.activeElement)){
        el('[data-key="rec"]').focus({preventScroll:true})
      }
    }
    const badge=s.source===1?'FM '+s.part('tuning').value.toFixed(1):s.source===0?'LINE IN':
      s.recording?(r.state==='paused'?'PAUSE':writing?'REC':'MIC'):s.speed<0?'REW':s.speed>1?'FF':s.paused?'PAUSE':s.speed?'PLAY':'TAPE'
    put('#signal-badge',badge)
    const hint=source===0?'未接入外部信号。':source===1?'拨动旋钮，寻找频道':
      s.choosing?'选择留言方式':s.recording?(writing&&!s.paused?'给明天的自己留一句话。':s.advice):name
    put('#transcript',s.caption||hint)
    el('#screen').classList.toggle('live',writing&&!s.paused)
    el('#screen').classList.toggle('moving',!!s.speed||s.source===1)
  }
}
