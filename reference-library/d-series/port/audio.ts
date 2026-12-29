import { noiseSamples } from '../../../workshop/player/effects'
import type { Shift } from './shift'

// Two filtered motor bands and short pneumatic/metal transients. No audio
// files, autoplay, microphone or music. Close the context on scene change.
export function machinery(signal:AbortSignal,enabled:()=>boolean) {
  let bus:ReturnType<typeof build>|undefined
  let failed=false
  function build(){
    const audio=new AudioContext()
    const bed=audio.createGain()
    bed.gain.value=.44
    bed.connect(audio.destination)
    const sample=audio.createBuffer(1,2*audio.sampleRate,audio.sampleRate)
    noiseSamples(sample.getChannelData(0))
    const source=audio.createBufferSource()
    source.buffer=sample
    source.loop=true
    source.start()
    function band(freq:number,q:number){
      const f=audio.createBiquadFilter(),gain=audio.createGain()
      gain.gain.value=0
      f.type='bandpass';f.frequency.value=freq;f.Q.value=q
      source.connect(f).connect(gain).connect(bed)
      return (speed:number,level:number)=>{
        f.frequency.setTargetAtTime(freq*speed,audio.currentTime,.06)
        gain.gain.setTargetAtTime(level,audio.currentTime,.045)
      }
    }
    const motor=band(245,14),engine=band(92,1.2),air=band(1150,.65)
    function knock(freq:number,volume:number,decay:number,delay=0){
      const oscillator=audio.createOscillator(),gain=audio.createGain(),now=audio.currentTime+delay
      oscillator.type='triangle'
      oscillator.frequency.setValueAtTime(freq,now)
      oscillator.frequency.exponentialRampToValueAtTime(freq*.58,now+decay)
      gain.gain.setValueAtTime(0,now)
      gain.gain.linearRampToValueAtTime(volume,now+.008)
      gain.gain.exponentialRampToValueAtTime(.0001,now+decay)
      oscillator.connect(gain).connect(bed)
      oscillator.start(now)
      oscillator.stop(now+decay)
      oscillator.onended=()=>{oscillator.disconnect();gain.disconnect()}
    }
    return {motor,engine,air,knock,audio}
  }
  function sync(){
    if(failed||signal.aborted)return
    try{
      if(!enabled()){
        if(bus){void bus.audio.close();bus=undefined}
        return
      }
      bus??=build()
      if(bus.audio.state==='suspended')void bus.audio.resume().catch(()=>{})
    }catch{failed=true}
  }
  signal.addEventListener('abort',()=>{if(bus)void bus.audio.close();bus=undefined},{once:true})
  return {sync,cue(name:string){
    if(!bus)return
    const {knock}=bus
    if(name==='grip'||name==='land'){
      knock(name==='land'?89:155,.54,.31)
      knock(415,.11,.14,.022)
      knock(283,.19,.21,.089)
    }else if(name==='miss')knock(114,.21,.47)
    else if(name==='go'||name==='next')knock(137,.21,.16)
  },update(q:Shift){
    if(!bus)return
    const moving=Math.min(1,Math.abs(q.speed)/5)
    const winch=['lock','raise','lower'].includes(q.phase)||(q.carrying&&Math.abs(q.request-q.line)>.03)
    const driving=q.phase==='depart'
    bus.motor(.8+moving*1.5,winch?.69:moving*.76)
    bus.engine(1+(driving?Math.min(1,q.age)*.63:0),driving?.97:.2)
    bus.air(.97+.03*Math.abs(q.wind),(driving&&q.age<.27?.18:.018)+.007*Math.abs(q.wind))
  }}
}
