import type {Spec} from '../engine/types'

type Sound='grab'|'drop'|'hit'|'win'
type Material=NonNullable<Spec['physics']['material']>
const profiles:Record<Material,[number,number,OscillatorType]>={
  wood:[355,.085,'triangle'], paper:[149,.058,'triangle'], ceramic:[1264,.31,'sine'],
  metal:[862,.38,'sine'], plastic:[520,.073,'triangle'], stone:[105,.12,'triangle'], rubber:[205,.16,'sine']
}

// A bounded, repeatable broadband hiss. No recording or network resource.
export function noiseSamples(samples:Float32Array){
  let seed=0x735af
  for(let i=0;i<samples.length;i++){
    seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5
    samples[i]=(seed>>>0)/2147483648-1
  }
}

export function impactTone(a:Material|undefined,b:Material|undefined,speed:number){
  if((!a&&!b)||!Number.isFinite(speed)||speed<.12)return
  const left=profiles[a??'wood'],right=profiles[b??'wood']
  const primary=left[1]>right[1]?left:right
  const [hz,duration,wave]=primary
  const secondary=primary===left?right:left
  return {hz,duration,wave,partial:secondary[0]*1.61,volume:Math.min(.115,.022+.037*Math.sqrt(speed))}
}

export function buildEffects(mute:HTMLButtonElement,layer:HTMLElement){
  let audio:AudioContext|undefined
  let tone:OscillatorNode|undefined
  let enabled=false
  let paused=false
  const ringing=new Set<OscillatorNode>()
  let generation=0
  let gainValue=0,noiseValue=0
  let buffer:AudioBuffer|undefined
  let loop:{voice:AudioBufferSourceNode,volume:GainNode,level:number}|undefined
  function stopSignal(){
    if(!loop)return
    const {voice,volume}=loop
    loop=undefined
    voice.stop()
    voice.disconnect()
    volume.disconnect()
  }
  function syncSignal(){
    const level=.08*gainValue*noiseValue
    if(!enabled||paused||!audio||audio.state!=='running'||!Number.isFinite(level)||level<=0)return stopSignal()
    if(loop?.level===level)return
    try{
      const now=audio.currentTime
      if(!loop){
        if(!buffer){
          buffer=audio.createBuffer(1,audio.sampleRate,audio.sampleRate)
          noiseSamples(buffer.getChannelData(0))
        }
        const voice=audio.createBufferSource(),volume=audio.createGain()
        voice.buffer=buffer
        voice.loop=true
        volume.gain.setValueAtTime(0,now)
        voice.connect(volume).connect(audio.destination)
        voice.start(now)
        loop={voice,volume,level}
      }
      loop.volume.gain.setTargetAtTime(level,now,.015)
      loop.level=level
    }catch{unavailable()}
  }
  function signal(gain:number,noise:number){
    gainValue=Math.max(0,Math.min(1,gain))
    noiseValue=Math.max(0,Math.min(1,noise))
    syncSignal()
  }
  function audioState(){
    const sources=Number(!!loop),voices=Number(!!tone)+ringing.size
    return {enabled,paused,playing:!!loop,sources,voices,totalSources:sources+voices,
      gain:gainValue,noise:noiseValue,level:loop?.level??0}
  }
  function stop(){
    generation++
    stopSignal()
    tone?.stop()
    tone=undefined
    for(const voice of ringing)voice.stop()
    ringing.clear()
  }
  function impact(a:Material|undefined,b:Material|undefined,speed:number){
    const note=impactTone(a,b,speed)
    if(!note||!enabled||paused||!audio||audio.state!=='running'||ringing.size>=8)return false
    const now=audio.currentTime
    for(const [hz,volume,length] of [[note.hz,note.volume,note.duration],[note.partial,note.volume*.38,note.duration*.5]]){
      const voice=audio.createOscillator(),gain=audio.createGain()
      voice.type=note.wave
      voice.frequency.setValueAtTime(hz,now)
      voice.frequency.exponentialRampToValueAtTime(hz*(note.duration<.2?.68:.996),now+length)
      gain.gain.setValueAtTime(0,now)
      gain.gain.linearRampToValueAtTime(volume,now+.003)
      gain.gain.exponentialRampToValueAtTime(.0001,now+length)
      voice.connect(gain).connect(audio.destination)
      ringing.add(voice)
      voice.onended=()=>{ringing.delete(voice);voice.disconnect();gain.disconnect()}
      voice.start(now)
      voice.stop(now+length)
    }
    return true
  }
  function play(event:Sound){
    if(!enabled||paused||!audio||audio.state==='closed') return
    tone?.stop()
    const start=audio.currentTime, duration=event==='win'?.26:.115
    const hz={grab:330,drop:294,hit:523,win:659}[event]
    const voice=audio.createOscillator(),gain=audio.createGain()
    voice.frequency.setValueAtTime(hz,start)
    voice.frequency.exponentialRampToValueAtTime(hz*(event==='win'?1.5:1.12),start+duration)
    gain.gain.setValueAtTime(0,start)
    gain.gain.linearRampToValueAtTime(.11,start+.012)
    gain.gain.exponentialRampToValueAtTime(.0001,start+duration)
    voice.connect(gain).connect(audio.destination)
    voice.onended=()=>{voice.disconnect(); gain.disconnect(); if(tone===voice) tone=undefined}
    voice.start()
    voice.stop(start+duration)
    tone=voice
  }
  function update(){
    mute.setAttribute('aria-label',enabled?'关闭声音':'开启声音')
    mute.setAttribute('aria-pressed',String(enabled))
  }
  function unavailable(){
    stop()
    enabled=false
    update()
    mute.disabled=true
    mute.setAttribute('aria-label','声音不可用')
  }
  mute.onclick=()=>{
    enabled=!enabled
    update()
    if(!enabled){stop();return}
    try{
      audio??=new AudioContext()
      const ticket=++generation
      void audio.resume().then(()=>{
        if(ticket===generation&&enabled&&!paused){syncSignal();play('hit')}
      }).catch(()=>{if(ticket===generation)unavailable()})
    }catch{unavailable()}
  }
  update()

  function burst(x:number,y:number){
    for(let k=0;k<10;k++){
      const part=document.createElement('i')
      const a=k*Math.PI/5, r=k%2?32:46
      part.style.left=x+'px'
      part.style.top=y+'px'
      part.style.setProperty('--dx',r*Math.cos(a)+'px')
      part.style.setProperty('--dy',r*Math.sin(a)+'px')
      part.onanimationend=()=>part.remove()
      layer.append(part)
    }
  }
  function pause(){
    paused=true
    stop()
    layer.classList.add('frozen')
  }
  function resume(){paused=false;layer.classList.remove('frozen');syncSignal()}
  function reset(){
    stop()
    gainValue=noiseValue=0
    resume()
    layer.replaceChildren()
  }
  return {play,impact,burst,pause,resume,reset,signal,audioState}
}
