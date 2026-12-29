import { dt, simulate, type Level, type Sim } from '../../../workshop/engine/world'

// Visual metres per simulation unit. Both the outlines and the colliders use
// the dimensions of the same 20 ft load. Only the trolley moves on a rail.
export const scale=2.5, deck=5.6, bedTop=1.25, width=2.44, height=2.59, length=6.06
export const orders=[
  {code:'27',color:0xcc4726,name:'橙红',slot:'cargo',x:1},
  {code:'58',color:0x127f89,name:'青绿',slot:'middle',x:-2.5},
  {code:'04',color:0x345996,name:'深蓝',slot:'west',x:-6}
]
export const limit=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n))
export const ease=(r:number)=>r*r*(3-2*r)
export const carryTop=6.99
const clearance=bedTop+height+.045
const lowerSteps=30
// Pay out at most 1.45 m by hand. Even at full extension the bottom
// clears a neighbouring 2.59 m container by 0.36 m before final lowering.
const upper=(i:number,line:number)=>clearance+(carryTop-1.45*line-clearance)*(1-ease(i/lowerSteps))
const highSpeed=5.25, acceleration=15
type Motion={rail:number;speed:number;x:number;v:number;line:number;request:number}
const atRest=(x:number):Motion=>({rail:x,speed:0,x,v:0,line:0,request:0})
type Phase='idle'|'lock'|'raise'|'carry'|'lower'|'settle'|'depart'|'done'
type Note='pick'|'grip'|'land'|'miss'|'go'|'next'|'finish'
type Delivery={code:string;offset:number;tries:number;seconds:number}

// The wind applies a force to the suspended load only. A cycle has calm
// intervals so a player can either wait for one or steer into the wind.
function gust(order:number,time:number) {
  if(order===0)return 0
  // A sustained crosswind with irregular lulls, then reversing squalls.
  // Changing the interval between gusts keeps the windsock useful.
  if(order===1)return 3.5*Math.abs(Math.sin(time*.88+.27*Math.cos(.54*time)))**1.55
  return 4.05*Math.sin(time*1.18+.39*Math.sin(time*.59))**3
}
function drive(m:Motion,target:number,order:number,tick:number,descent=0) {
  if(!descent)m.line+=limit(m.request-m.line,-dt*2.5,dt*2.5)
  const gap=target-m.rail
  const desired=Math.sign(gap)*Math.min(highSpeed-2.6*m.line,Math.sqrt(2*acceleration*Math.abs(gap)))
  m.speed+=limit(desired-m.speed,-acceleration*dt,acceleration*dt)
  if(Math.sign(m.speed)===Math.sign(gap)&&Math.abs(m.speed*dt)>=Math.abs(gap)){
    m.rail=target
    m.speed=0
  } else m.rail+=m.speed*dt
  // Damped pendulum in one plane with a lengthening cable on the way down.
  // Game time is accelerated. No constraints or forces are added to Rapier.
  const freq=4.9*Math.sqrt(2.6/(2.6+carryTop-upper(descent,m.line)))
  const damping=[.34,.295,.26][order]+.5*m.line
  const a=freq*freq*(m.rail-m.x)+2*freq*damping*(m.speed-m.v)+gust(order,tick*dt)
  m.v+=a*dt
  m.x+=m.v*dt
  if(Math.abs(m.x)>7.58){m.x=limit(m.x,-7.58,7.58);m.v=0}
}

// A new lorry takes over the same landing pad. The remaining stationary
// containers are also real obstacles. Never edit the authored level in place.
export function shipment(source:Level,index:number) {
  const level=structuredClone(source)
  level.objects=level.objects.filter(o=>!orders.slice(1,index+1).some(q=>q.slot===o.id))
  level.objects.find(o=>o.id==='cargo')!.position[0]=orders[index].x/scale
  return level
}

export class Shift {
  readonly receipts:Delivery[]=[]
  private sim!:Sim
  private cargo!:Sim['items'][number]
  private tick=0
  private phaseTick=0
  private arrivalTick=0
  private raisedFrom=height
  private lowerStart=carryTop
  private startTime=0
  private releaseSoon=false
  private attempts=0
  private movement=atRest(1)
  private noteUntil=0
  private active=false
  private exitAt:number[]=[]
  private readonly travel:number
  private readonly finish:number
  private readonly seconds:number
  private readonly radius:number
  private readonly launch:number
  private text=''
  phase:Phase='idle'
  index=0
  target=1
  top=height+1.05
  secondsPlayed=0
  constructor(private source:Level,private sound:(cue:Note)=>void=()=>{}) {
    const motion=source.onWin[0].motion!
    const band=source.signals?.find(s=>s.id==='across')
    if(!band?.range||band.kind!=='between'||!motion.finish||motion.finish.axis!=='z'||motion.finish.direction!==-1)
      throw Error('请核对货台和出库线配置')
    this.radius=(band.range[1]-band.range[0])*scale/2
    this.finish=motion.finish.line*scale
    this.travel=motion.to[2]*scale
    this.seconds=motion.seconds
    // From 20 m back the next cab must never reach its predecessor's
    // bumper, including halfway through the two simultaneous movements.
    this.launch=motion.seconds+1.68
    this.load()
  }
  private load() {
    this.sim=simulate(shipment(this.source,this.index))
    this.cargo=this.sim.items.find(o=>o.s.id==='cargo')!
    this.sim.step()
    this.target=this.order.x
    this.movement=atRest(this.target)
    this.attempts=0
    this.active=this.releaseSoon=false
    this.startTime=this.secondsPlayed
    this.arrivalTick=this.tick
    this.text=''
    this.enter('idle')
  }
  dispose(){this.sim.dispose()}
  get order(){return orders[this.index]}
  get time(){return this.tick*dt}
  get age(){return this.phaseTick*dt}
  get message(){return this.noteUntil>this.tick?this.text:''}
  get ready(){return this.phase==='idle'}
  get carrying(){return this.phase==='lock'||this.phase==='raise'||this.phase==='carry'}
  get queued(){return this.releaseSoon}
  get rail(){
    if(this.phase==='settle'){
      return this.movement.rail+(this.x-this.movement.rail)*ease(limit(this.age/.35,0,1))
    }
    if(this.phase==='depart'&&this.index+1<orders.length){
      const f=ease(limit((this.age-.44)/(this.launch-.5),0,1))
      return this.movement.rail+(orders[this.index+1].x-this.movement.rail)*f
    }
    return this.movement.rail
  }
  get speed(){return this.movement.speed}
  get line(){return this.movement.line}
  get request(){return this.movement.request}
  get hook(){
    if(this.phase==='idle'||this.phase==='lock'||this.phase==='depart'||this.phase==='done')return this.rail
    return this.x
  }
  get x(){return this.cargo.body.translation().x*scale}
  get y(){return this.cargo.body.translation().y*scale}
  get rotation(){return this.cargo.body.rotation()}
  // Each delivery has its own weather. It starts at the vehicle's arrival,
  // not at pickup. Waiting, a miss and a second grip all advance that clock.
  get wind(){return gust(this.index,(this.tick-this.arrivalTick)*dt)}
  get tolerance(){return this.radius}
  get tries(){return this.attempts}
  get hovering(){return this.cargo.dragging}
  get meter(){return this.secondsPlayed-this.startTime}
  get aligned(){return this.sim.signals.values.seated===true}
  get releaseOffset(){return this.predict(0)}
  get greenLimit(){return this.radius-.019}
  get releaseWindow(){
    if(this.phase!=='carry'||this.queued||Math.abs(this.rail-this.target)>=.06)return false
    // Do not flash a green prompt when the only opportunity is a few frames.
    // Reserve 19 mm for quantisation, contact and residual horizontal speed.
    for(const delay of [0,4,8,12,16]){
      if(Math.abs(this.predict(delay))>this.greenLimit)return false
    }
    return true
  }
  private predict(delay:number){
    // This is guidance, never a pass condition. Replay the *same* fixed-step
    // trolley and swing calculation to the end of the winch travel. The
    // engine still resolves contacts, sliding, tilt and the hold afterwards.
    const m={...this.movement}
    if(this.phase==='carry'||this.phase==='lower'){
      let t=this.tick-this.arrivalTick
      for(let i=0;i<delay;i++)drive(m,this.target,this.index,++t)
      for(let i=this.phase==='lower'?this.phaseTick+1:1;i<=lowerSteps;i++)drive(m,this.target,this.index,++t,i)
    }
    // About 60 ms of free fall followed by friction on the grating.
    return m.x-deck+.072*limit(m.v,-.55,.55)
  }
  private enter(phase:Phase){this.phase=phase;this.phaseTick=0}
  private hint(message:string,seconds=1.5){
    this.text=message
    this.noteUntil=this.tick+Math.round(seconds/dt)
  }
  pick(index:number) {
    if(!this.ready)return false
    if(index!==this.index){
      this.hint('这辆车要 '+this.order.code+' 号箱')
      this.sound('miss')
      return false
    }
    this.active=true
    this.text=''
    this.target=this.x
    this.movement=atRest(this.x)
    this.releaseSoon=false
    this.lowerStart=this.top
    this.sound('pick')
    this.enter('lock')
    return true
  }
  aim(x:number) {
    if(!this.carrying||!Number.isFinite(x))return
    this.releaseSoon=false
    this.target=limit(x,-7.1,7.1)
  }
  winch(amount:number){
    if(!this.carrying||!Number.isFinite(amount))return
    this.movement.request=limit(amount,0,1)
  }
  cancelDrop(){this.releaseSoon=false}
  drop(){
    if(!this.carrying)return
    if(this.phase==='carry'&&Math.abs(this.rail-this.target)<.06)this.descend()
    else this.releaseSoon=true
  }
  private descend(){
    this.releaseSoon=false
    this.attempts++
    this.enter('lower')
  }
  // Trucks arrive from the foreground, then carry the real settled pose
  // through the marked plane. The second vehicle can approach during exit.
  truckZ(index:number):number {
    if(index>this.index+1)return this.truckZ(index-1)+20
    if(index>0){
      const previous=this.exitAt[index-1]
      if(previous===undefined)return 20
      const remaining=limit((this.launch-(this.time-previous))/(this.launch-.34),0,1)
      if(remaining>0)return 20*remaining*remaining
    }
    const t=this.exitAt[index]
    if(t===undefined)return 0
    const f=Math.max(0,(this.time-t-.34)/this.seconds)
    return this.travel*(f<1?f*f:2*f-1)
  }
  private move(x:number,top:number) {
    const y=(top-height/2)/scale
    this.sim.move(this.cargo,[x/scale,y,0],undefined,y)
  }
  private hoist(){
    this.raisedFrom=this.y+height/2
    this.enter('raise')
  }
  private miss(text:string,seconds=1.5){
    this.releaseSoon=false
    this.hint(text,seconds)
    this.sound('miss')
  }
  step(){
    if(this.phase==='done')return
    this.tick++
    this.phaseTick++
    if(this.phase==='depart'){
      const last=this.index===orders.length-1
      const high=ease(limit(this.age/.45,0,1))
      this.top=this.lowerStart+(carryTop-this.lowerStart)*high
      if(!last)this.top-=(carryTop-height-1.05)*ease(limit((this.age-this.launch+.48)/.48,0,1))
      const past=this.truckZ(this.index)+length/2<this.finish
      if(past&&this.age>=this.launch+(last?.6:0)){
        if(last){
          this.enter('done')
          this.sound('finish')
        }else{
          this.sim.dispose()
          this.index++
          this.load()
          this.sound('next')
        }
      }
      return
    }
    if(this.active)this.secondsPlayed+=dt
    if(this.phase==='lock'){
      const end=this.y+height/2
      this.top=this.lowerStart+(end-this.lowerStart)*ease(limit(this.age/.32,0,1))
      if(this.age>=.36){
        if(!this.sim.grab(this.cargo))throw Error('吊具未能连接货箱')
        this.sound('grip')
        this.hoist()
      }
    }else if(this.phase==='raise'){
      const r=Math.min(1,this.age/(.36+.068*(carryTop-this.raisedFrom)))
      this.move(this.movement.x,this.raisedFrom+(carryTop-this.raisedFrom)*ease(r))
      if(r===1)this.enter('carry')
    }else if(this.phase==='carry'||this.phase==='lower'){
      const lowering=this.phase==='lower'
      const m=this.movement
      const down=lowering?this.phaseTick:0
      drive(m,this.target,this.index,this.tick-this.arrivalTick,down)
      this.move(m.x,upper(down,m.line))
      if(!lowering&&this.releaseSoon&&Math.abs(m.rail-this.target)<.06){
        this.descend()
      }
    }
    this.sim.step()
    if(this.cargo.dragging){
      this.movement.x=this.x
      this.top=this.y+height/2
    }
    // The retry hint has a time limit, the engine's settling check does
    // not. Honour a late receipt as well as one on the first stable frame.
    if(this.sim.hold.events){
      this.movement.rail=this.x
      this.receipts.push({code:this.order.code,offset:this.x-deck,tries:this.attempts,seconds:this.meter})
      this.exitAt[this.index]=this.time
      this.lowerStart=this.top
      this.text=''
      this.enter('depart')
      this.sound('go')
      return
    }
    if(this.phase==='lower'){
      // Do not open the locks over a worker lane or on the very edge. A
      // lesser miss can actually touch the flatbed and be picked up there.
      const safe=Math.abs(this.x-deck)<.79
      if((!safe&&this.phaseTick>=lowerSteps-5)||this.sim.carryBlocked(this.cargo)){
        this.miss('偏离车板，已收绳。横拖调整后再放。')
        this.movement.line=this.movement.request=0
        this.hoist()
      }else if(this.phaseTick>=lowerSteps){
        this.sim.release(this.cargo)
        this.movement.speed=0
        this.lowerStart=this.top
        this.sound('land')
        this.enter('settle')
      }
    }else if(this.phase==='settle'){
      this.top=this.lowerStart+.86*ease(limit(this.age/.45,0,1))
      if(this.age>.78){
        this.movement.x=this.movement.rail=this.target=this.x
        this.movement.v=0
        this.enter('idle')
        this.miss((this.x>deck?'偏右':'偏左')+'，箱角没对齐。再吊一次。',2.1)
      }
    }
  }
}
