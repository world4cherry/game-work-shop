import {button, el, icon, put} from '../../c-series/ui'
import {createAudio, type AudioDeck} from './audio'

export function updateInputs(select:HTMLSelectElement, inputs:AudioDeck['inputs'], choice=select.value) {
  select.replaceChildren(new Option('系统默认麦克风',''),...inputs.map(d=>new Option(d.label,d.id)))
  if(inputs.some(d=>d.id===choice))select.value=choice
  select.parentElement!.hidden=!inputs.length
}

// The game stays paused. A trial has its own buffer and never writes a
// cassette, presses a transport key or advances the player's objectives.
export function checkMicrophone(sheet:HTMLDialogElement, signal:AbortSignal, game:AudioDeck) {
  sheet.innerHTML='<form method="dialog"><h2>试录麦克风</h2>'+button('dismiss','关闭','close')+'</form>'+
    '<p>点「开始试录」后说一句话，再点停止和回听。最长 20 秒，关闭即清除，不上传，也不会改写留言带。</p>'+
    '<section class="mic-test"><div class="test-line"><b id="test-state">准备试录</b><output id="test-length">0.0 秒</output></div>'+
    '<meter id="test-level" min="0" max="1" aria-label="试录电平"></meter>'+
    '<div id="test-tip" role="status">点击开始时才会请求麦克风权限。</div></section>'+
    '<label class="input-options" hidden>输入设备<select id="test-device"></select></label>'+
    '<div class="test-buttons"><button id="test-start" class="solid">'+icon('mic')+'<span>开始试录</span></button>'+
    '<button id="test-play" disabled>'+icon('play')+'<span>回听</span></button></div>'+
    '<form method="dialog"><button id="test-close">返回关卡</button></form>'
  if(!sheet.open)sheet.showModal()
  const start=el<HTMLButtonElement>('#test-start'),play=el<HTMLButtonElement>('#test-play')
  const meter=el<HTMLMeterElement>('#test-level')
  const select=el<HTMLSelectElement>('#test-device')
  const target=el<HTMLSelectElement>('#input-device')
  let options=Array.from(target.options).filter(o=>o.value).map(o=>({id:o.value,label:o.text}))
  if(!options.length)options=game.inputs
  let trial:AudioDeck|undefined
  updateInputs(select,options,target.value)
  // The dialog can become hidden before its close event runs. Share only
  // the selected device with the main deck as soon as the choice changes.
  const syncDevice=()=>{if(!signal.aborted)updateInputs(target,options,select.value)}
  select.onchange=syncDevice
  let seen:AudioDeck['inputs']|undefined
  let timer=0,closed=false
  const busy=()=>trial&&['requesting','starting','recording','paused'].includes(trial.recording.state)
  function render(){
    if(!trial||closed)return
    const r=trial.recording,t=trial.transport
    const active=!!busy()
    if(trial.inputs!==seen&&trial.inputs.length){
      options=seen=trial.inputs
      updateInputs(select,options)
      syncDevice()
    }
    select.disabled=active
    play.disabled=active||!trial.duration('recording')
    meter.value=r.level
    put('#test-length',(t.playing?t.position:r.seconds).toFixed(1)+' 秒')
    put('#test-start span',active?(r.state==='requesting'?'取消请求':'停止试录'):'重新试录')
    put('#test-play span',t.playing?'停止回听':'回听')
    const [state,tip]=t.playing?['正在回听','回听时不会打开麦克风。']:
      r.state==='requesting'?['等待授权','请在浏览器的权限提示中允许使用麦克风。']:
      r.state==='starting'?['已授权','正在等待麦克风送来音频。']:
      r.state==='recording'?['正在试录',!r.heard&&r.seconds>=1?'暂时没有声音，请检查设备是否静音。':'请说句话，观察电平条是否随之变化。']:
      r.state==='done'?['试录完成','点「回听」确认声音。返回关卡后可使用选中的设备。']:
      r.state==='error'?['未完成试录',r.error]:['试录已取消','准备好后可以重新试录。']
    put('#test-state',state)
    put('#test-tip',tip)
    if(!active&&!t.playing){window.clearInterval(timer);timer=0}
  }
  function refresh(){
    if(!timer)timer=window.setInterval(render,80)
    render()
  }
  start.onclick=()=>{
    if(busy())trial!.stopRecording()
    else{
      trial??=createAudio({})
      trial.clearRecording()
      trial.setMicGain(.65)
      void trial.unlock()
      void trial.startRecording(select.value).catch(()=>{/* render shows the capture error */})
    }
    refresh()
  }
  play.onclick=()=>{
    if(!trial)return
    if(trial.transport.playing)trial.stop()
    else{void trial.unlock();trial.play('recording')}
    refresh()
  }
  function close(){
    if(closed)return
    closed=true
    window.clearInterval(timer)
    trial?.dispose()
    signal.removeEventListener('abort',close)
    sheet.removeEventListener('close',close)
    if(sheet.contains(start))sheet.replaceChildren()
  }
  sheet.addEventListener('close',close,{once:true})
  signal.addEventListener('abort',close,{once:true})
  start.focus()
}
