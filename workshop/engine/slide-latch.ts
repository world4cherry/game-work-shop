import type {ControlState} from './controls'
import type {Port} from './types'

export type ReturnSource='complete'|'cancel'|'manual'
export type CompletionPhase='input'|'step'|'mechanical'
type Edge={signal:string,phase:CompletionPhase}
type Cycle=Port&{sequence:number,cycle:number,source:string}
type Return=Cycle&{cause:ReturnSource,causes:ReturnSource[],from:number,
  manualSequence?:number,cancelSequence?:number,completeEdge?:Edge}
export type ReturnEvent=Return&{kind:'unlatched'|'returned'}
export type LatchEvent=Cycle&{kind:'latched'}|ReturnEvent

export function createSlideLatch(object:string,state:ControlState,show:(q:number)=>void){
  const {initial,min,max,id:control,latch}=state.spec
  const {catchAt,tripAt,returnSteps,cancelControl,completeSignal}=latch!
  const end=initial===min?max:min,sign=initial===min?1:-1
  const position=(d:number)=>d===1?end:initial+(end-initial)*d
  const caught=position(catchAt)
  const reaches=(d:number,limit:number)=>d+2*Number.EPSILON>=limit
  let travel=0,correction=0,press=0,detached=0,high=false,elapsed=0
  let manualSequence:number|undefined,cancelSequence:number|undefined,completeEdge:Edge|undefined
  let returning:Return|undefined
  state.latched=state.returning=false
  state.cycle=0

  return {
    blocked:()=>!!returning||manualSequence!==undefined,
    detached:(sequence:number)=>sequence>0&&sequence===detached,
    begin(sequence:number){
      press=sequence
      detached=correction=0
      travel=state.latched?catchAt:0
      delete state.returnSource
    },
    drag(delta:number){
      // Press depth starts at the rest endpoint, which may be the upper limit.
      const minimum=state.latched?catchAt:0
      const increment=sign*delta-correction,next=travel+increment
      correction=next>minimum&&next<1?(next-travel)-increment:0
      travel=Math.min(1,Math.max(minimum,next))
      show(position(travel))
      if(state.latched&&reaches(travel,tripAt)){
        // Stop accepting this gesture now. Other sources may still arrive in this tick.
        manualSequence=detached=press
        state.active=false
      }
    },
    finish(cancelled:boolean){
      const lock=!cancelled&&!state.latched&&reaches(travel,catchAt)
      if(lock){
        state.committed=caught
        state.latched=true
        state.cycle=press
      }
      show(state.committed)
      return lock
    },
    cancel(sequence:number){
      if(state.latched)cancelSequence??=sequence
    },
    sample(values:Readonly<Record<string,number|boolean>>,phase:CompletionPhase){
      if(!completeSignal)return
      const next=values[completeSignal]===true
      if(next&&!high&&state.latched)completeEdge??={signal:completeSignal,phase}
      high=next
    },
    resolve():ReturnEvent|undefined{
      if(!completeEdge&&!cancelSequence&&!manualSequence)return
      const causes:ReturnSource[]=[]
      if(completeEdge)causes.push('complete')
      if(cancelSequence)causes.push('cancel')
      if(manualSequence)causes.push('manual')
      const cause=causes[0],cycle=state.cycle!
      const source=cause==='complete'?completeSignal!:cause==='cancel'?cancelControl!:control
      returning={object,control,sequence:cycle,cycle,source,cause,causes,from:state.q,
        ...completeEdge?{completeEdge}:{},...cancelSequence?{cancelSequence}:{},...manualSequence?{manualSequence}:{}}
      completeEdge=cancelSequence=manualSequence=undefined
      if(state.active)detached=press
      state.active=state.latched=false
      state.returning=true
      state.returnSource=cause
      elapsed=0
      return {...returning,kind:'unlatched'}
    },
    advance():ReturnEvent|undefined{
      if(!returning)return
      if(++elapsed<returnSteps){
        show(returning.from+(initial-returning.from)*(elapsed/returnSteps))
        return
      }
      show(initial)
      state.committed=initial
      state.returning=false
      const completed=returning
      returning=undefined
      return {...completed,kind:'returned'}
    }
  }
}
