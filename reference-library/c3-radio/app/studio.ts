import type { Sim } from '../../../workshop/engine/world'
import type { AudioDeck } from './audio'
import { caption, Passage, reception } from './programs'

export type Tape='intro'|'message'
type Event=NonNullable<ReturnType<Sim['snapshot']>['controlEvents']>[number]
type Postcard='recording'|'sample'
type RecordMode='choose'|'mic'|null
const clamp=(x:number)=>Math.max(0,Math.min(x,1))

/** 录音与媒体逻辑属于应用。每个物理步只消费一次已生效的事件。
 * 读到 play.latched 并不代表播放命令；不能用录音联动冒充回听。
 */
export class Studio {
  installed:Tape|null=null
  private target:Tape|null=null
  message:Postcard|null=null
  readonly position={intro:0,message:0}
  readonly completed=[false,false,false]
  readonly session:AudioDeck
  private arm:RecordMode=null
  private seeking=0
  private rewindDone=false
  private playedFromStart=false
  private autoStops=0
  private pendingStop=false
  private suspended=false
  private dismissed=false
  private readonly heardIntro=new Passage()
  private readonly heardStation=new Passage()
  private readonly sim:Sim
  private readonly say:(s:string)=>void
  private recordingError=''
  private recordingGeneration=0
  constructor(sim:Sim,session:AudioDeck,notify:(s:string)=>void,private readonly seated:(t:Tape|null)=>boolean) {
    this.sim=sim
    this.session=session
    this.say=notify
  }
  get step(){const next=this.completed.indexOf(false);return next<0?3:next}
  get result(){return this.message==='sample'?'你用示例留言完成了回听。':'你已经听到了自己录下的留言。'}
  part(id:string){return this.sim.controls.byId('radio',id)!}
  // FUNCTION is a detented mechanical switch. During a grip value follows
  // the lever, while committed stays at the last accepted joint angle.
  // Only the detent at that angle may route audio or change the panel.
  get source(){
    const {committed,spec}=this.part('source')
    const stop=spec.stops?.find(slot=>slot.q===committed)
    if(!stop)throw Error('当前音源角度未对应到已标定档位')
    return stop.value
  }
  get candidateSource(){
    const lever=this.part('source')
    return lever.active?lever.value:undefined
  }
  get destination(){return this.target}
  get changing(){return this.target!==this.installed}
  get open(){return this.part('door').ratio>=.82&&!this.part('door').active}
  get closed(){return this.part('door').ratio<=.08&&!this.part('door').active}
  get paused(){return this.part('pause').latched===true}
  get recording(){return this.arm==='mic'}
  get choosing(){return this.arm==='choose'}
  get error(){return this.recordingError}
  get speed(){
    if(this.suspended||this.paused)return 0
    return this.seeking || (this.session.transport.playing||this.session.recording.state==='recording'?1:0)
  }
  get track(){return this.installed==='intro'?'intro':this.installed==='message'?this.message:null}
  get cursor(){return this.installed?this.position[this.installed]:0}
  get duration(){return this.track?this.session.duration(this.track):0}
  get reception(){return reception(this.part('tuning').value,this.part('antenna').q)}
  get caption(){
    if(this.suspended||this.source===0)return ''
    if(this.source===1) {
      const {station,gain}=this.reception
      return gain>.68?caption(station.key,this.session.stationPosition):gain>.16?'杂音中传来断续的人声。':'沙沙……试着转动调谐旋钮。'
    }
    const t=this.session.transport
    return t.key&&!t.ended?caption(t.key,t.position):''
  }
  get advice(){
    if(this.changing)return this.target?'等磁带放稳，再合仓。':'等磁带回到桌上，再换一盘。'
    if(this.choosing)return '选择麦克风，或用主持人的示例练习回听。'
    if(this.recording){
      const input=this.session.recording
      if(input.state==='requesting')return '等候麦克风授权。按停止可以取消。'
      if(this.paused)return '暂停键已按下。点「继续」后再说话。'
      if(input.state==='starting')return '麦克风已授权，正在等待音频输入。'
      if(this.part('mic').value===0)return '麦克风音量为零，请调高麦克风滑条。'
      if(!input.heard&&input.seconds>=1)return '没有检测到声音。请说句话，或检查麦克风是否静音。'
      return '对着麦克风说一句话，说完按停止。'
    }
    if(this.recordingError&&this.source===2&&this.installed==='message')return this.recordingError+' 按红圈重试。'
    if(this.paused&&this.source===2)return this.session.transport.key||this.seeking?
      '暂停键按下了，再按一次继续走带。':'暂停仍保持。按一次暂停键解除。'
    if(this.seeking)return this.seeking<0?'正在倒带，回到开头会自动停下。':'正在快进，按停止可留在当前位置。'
    if(this.step===3)return '可以继续收听，或按录音键换一条新留言。'
    if(this.step===1) {
      if(this.source!==1)return '切到 RADIO，寻找预告里的 FM 87.6。'
      if(Math.abs(this.part('antenna').q+90)>38)return '抬起天线，试着让它接近竖直。'
      if(!this.reception.tuned||this.reception.station.key!=='letter')return '转到 FM 87.6，松手后保持信号清晰。'
      return '保持当前频道，听完主持人今天的提问。'
    }
    if(this.source!==2)return this.step===0?'先切回 TAPE 模式，听预告带。':'把音源切回 TAPE，准备录下你的回答。'
    if(this.installed!==(this.step===0?'intro':'message')){
      const title=this.step===0?'橙色预告带':'绿色留言带'
      return this.open?'点击桌上的'+title+'，把它放进仓里。':'打开磁带仓，放入'+title+'。'
    }
    if(!this.closed)return '推回仓门，或点「合仓」关严。'
    if(this.session.transport.key)return this.installed==='intro'?'听预告，记下主持人说的频率。':'正在回听。让这条留言播到最后。'
    if(this.installed==='intro')return this.cursor>4.27?'先倒带到开头，再听一遍预告。':'按播放键，听听这盘预告带。'
    if(!this.message)return '按红圈录音，给明天的自己留一句话。'
    if(!this.rewindDone&&!this.playedFromStart)return '按倒带键，回到留言开头。'
    return '按播放键，回听你刚刚存下的留言。'
  }

  // The auxiliary controls go through the same input ports as a 3D gesture.
  tap(id:string){
    if(!this.sim.controls.down('radio',id))return false
    this.sim.controls.up('radio',id,true)
    return true
  }
  adjust(id:string, value:number){
    const part=this.part(id)
    if(!this.sim.controls.down('radio',id))return false
    const {min,max,stops,reverse,map}=part.spec
    const ratio=stops?(stops.find(x=>x.value===value)!.q-min)/(max-min):
      map?Math.abs(Number(!!reverse)-(value-map[0])/(map[1]-map[0])):(value-min)/(max-min)
    this.sim.controls.drag('radio',id,clamp(ratio)-part.ratio)
    this.sim.controls.up('radio',id,true)
    return true
  }
  toggleDoor(){
    if(this.changing){this.say('等磁带就位后再合仓。');return}
    if(this.arm||this.session.transport.key||this.seeking){this.say('先按停止，再打开磁带仓。');return}
    this.adjust('door',this.open?0:this.part('door').spec.max)
  }
  insert(t:Tape|null){
    if(this.changing){this.say('请等这次换带完成。');return}
    if(!this.open){this.say('请先拉开磁带仓。');return}
    if(this.arm||this.session.transport.key||this.seeking){this.say('先停止走带。');return}
    if(t===this.installed)return
    this.recordingError=''
    this.target=t
    this.sim.controls.setEnabled('radio','door',false)
  }
  private confirmChange(){
    if(!this.changing||!this.seated(this.target))return
    const t=this.installed=this.target
    this.heardIntro.clear()
    this.say(t?(t==='intro'?'预告带已装好，合仓后按播放。':'留言带已装好，请合仓。'):'磁带已取出。')
  }
  private releaseKeys(){
    // A physical key may still own this group when a tape runs out. Retry
    // once that grip ends, unless a new transport has actually started.
    this.pendingStop=!!(this.part('rec').latched||this.part('play').latched)
    if(this.pendingStop&&this.tap('stop')){
      this.autoStops++
      this.pendingStop=false
    }
  }
  private stopTape(){
    const reading=this.session.transport
    if(this.installed&&reading.key)this.position[this.installed]=reading.position
    this.session.stop()
    this.seeking=0
  }
  // Only a successful overwrite invalidates a previous playback receipt.
  // Cancelling, a denied permission or an empty recording keeps the old tape.
  private writeMessage(kind:Postcard,duration:number){
    this.message=kind
    this.position.message=duration
    this.rewindDone=false
    this.playedFromStart=false
    this.completed[2]=false
  }
  private finishRecording(){
    ++this.recordingGeneration
    this.recordingError=''
    if(this.arm==='mic'){
      const duration=this.session.stopRecording()
      if(duration>0) {
        this.writeMessage('recording',duration)
        this.say('已录好 '+duration.toFixed(1)+' 秒。倒带后可以回听。')
      } else if(this.session.recording.state==='error'){
        this.recordingError=this.session.recording.error
        this.say(this.recordingError)
      }
    }
    this.arm=null
  }
  private halt(){
    this.stopTape()
    if(this.arm)this.finishRecording()
  }
  async choose(mode:'sample'|'mic'|'cancel',deviceId?:string){
    if(!this.choosing||this.dismissed)return
    this.recordingError=''
    if(mode==='cancel'){this.arm=null;this.releaseKeys();return}
    if(mode==='sample'){
      this.arm=null
      this.session.clearRecording()
      this.writeMessage('sample',this.session.duration('sample'))
      this.releaseKeys()
      this.say('已写入主持人的示例留言。请倒带。')
      return
    }
    const turn=++this.recordingGeneration
    this.arm='mic'
    try {
      await this.session.startRecording(deviceId,this.paused)
    } catch {
      if(this.dismissed||turn!==this.recordingGeneration)return
      this.arm='choose'
      this.recordingError=this.session.recording.error||'麦克风不可用。可以允许访问后再试，也可以选示例留言。'
    }
  }

  private command(key:string) {
    const audio=this.session
    if(key==='stop'){
      this.halt()
      return
    }
    if(key==='pause'){
      if(this.recording)audio.pauseRecording(this.paused)
      if(audio.transport.key){
        if(this.paused)audio.pause()
        else if(!this.suspended)audio.resume()
      }
      return
    }
    if(!['play','rec','rew','ff'].includes(key))return
    if(this.arm){this.say('正在准备或录制留言，请先按停止。');return}
    if(this.changing){
      this.say('正在换带，请等磁带就位后合严仓门。')
      this.releaseKeys()
      return
    }
    if(this.source!==2||!this.closed||!this.installed) {
      this.say(this.source!==2?'请先切换到 TAPE。':!this.installed?'请先打开仓门，放入磁带。':'先把磁带仓合严。')
      this.releaseKeys()
      return
    }
    this.recordingError=''
    if(key==='rec'){
      this.stopTape()
      if(this.installed!=='message'||!this.completed[1]){
        this.say(this.installed!=='message'?'预告带只读，请换一盘留言带。':'先听完电台的提问，再录下回答。')
        this.releaseKeys()
        return
      }
      this.arm='choose'
      return
    }
    if(!this.track){this.say('这盘留言带还是空的。');this.releaseKeys();return}
    if(key==='rew'||key==='ff'){
      this.stopTape()
      this.releaseKeys()
      this.heardIntro.clear()
      if(this.installed==='message'){this.playedFromStart=false;this.rewindDone=false}
      this.seeking=key==='rew'?-5:5
      return
    }
    this.seeking=0
    if(this.cursor>=this.duration-.002) {
      this.say('已经到带尾了，先倒带。')
      this.releaseKeys()
      return
    }
    if(this.installed==='message'&&this.rewindDone&&this.cursor===0)this.playedFromStart=true
    if(!audio.play(this.track,this.cursor)){
      this.releaseKeys()
      this.say('未能开始播放。请检查音频是否已加载。')
    }
    if(this.paused)audio.pause()
  }
  private radio(){
    const audio=this.session
    const {gain,noise,station,tuned}=this.reception
    const radio=this.source===1&&!this.suspended
    if(!radio){audio.station(null,0,0);this.heardStation.clear();return}
    audio.station(gain>.001?station.key:null,gain,noise)
    // A cancelled source preview never interrupted this programme. Only
    // changing its actual reception or leaving RADIO breaks the passage.
    const settled=['tuning','antenna'].every(k=>!this.part(k).active)
    if(!this.completed[0]||this.completed[1]||station.key!=='letter'||!tuned||!settled) {
      this.heardStation.clear()
      return
    }
    if(this.heardStation.hear(audio.stationPosition,4.6,8.96)){
      this.completed[1]=true
      this.say('收到提问。换上绿色留言带吧。')
    }
  }
  // dt is a fixed workshop step. Tape and station playback read their own
  // audio clocks. Only the rewind mechanism uses simulated time.
  tick(events:Event[],dt:number){
    if(this.dismissed||this.suspended)return
    const a=this.session
    this.confirmChange()
    a.setVolume(this.part('volume').value/100)
    a.setMicGain(this.part('mic').value/100)
    if(this.source!==2||this.part('door').committed>this.part('door').spec.max*.08){
      if(this.arm||a.transport.key||this.seeking){this.halt();this.releaseKeys()}
    }
    for(const e of events)if(e.kind==='activate'&&e.object==='radio'){
      if(e.control==='stop'&&this.autoStops){this.autoStops--;continue}
      this.command(e.control)
    }
    if(this.recording&&a.recording.state==='done'){this.finishRecording();this.releaseKeys()}
    if(this.recording&&a.recording.state==='error'){
      this.arm='choose'
      this.recordingError=a.recording.error
    }
    if(this.seeking&&this.installed&&!this.paused) {
      const next=Math.max(0, Math.min(this.duration,this.cursor+dt*this.seeking))
      this.position[this.installed]=next
      if(next===0||next===this.duration){
        this.seeking=0
        if(next===0&&this.installed==='message')this.rewindDone=true
        this.say(next===0?'已倒回开头，可以播放。':'已到带尾，请倒带。')
      }
    }
    const t=a.transport
    if(this.installed&&t.key){
      this.position[this.installed]=t.position
      if(t.key==='intro'&&!t.paused&&!this.completed[0]&&this.heardIntro.hear(t.position,4.3,6.16)){
        this.completed[0]=true
        this.say('频率线索已记下 · FM 87.6')
      }
      if(t.ended) {
        if(t.key===this.message&&this.installed==='message'&&this.completed[1]&&this.rewindDone&&this.playedFromStart)
          this.completed[2]=true
        this.stopTape()
        this.releaseKeys()
      }
    }
    if(this.pendingStop){
      if(this.arm||a.transport.key)this.pendingStop=false
      else this.releaseKeys()
    }
    this.radio()
    this.sim.controls.setEnabled('radio','door',!this.changing&&!this.arm&&!a.transport.key&&!this.seeking)
    this.sim.controls.setEnabled('radio','source',!this.arm)
  }
  pause(value:boolean){
    if(this.suspended===value)return
    this.suspended=value
    if(value){
      if(this.recording){
        if(this.session.recording.state==='done')this.finishRecording()
        else{
          ++this.recordingGeneration
          this.session.cancelRecording()
          this.arm=null
          this.recordingError='录音已取消，未改写留言带。'
        }
        this.releaseKeys()
      }
      this.session.station(null,0,0)
      if(this.session.transport.playing)this.session.pause()
    }else if(this.session.transport.paused&&!this.paused)this.session.resume()
  }
  dispose(){
    this.dismissed=true
    ++this.recordingGeneration
    this.session.dispose()
  }
}
