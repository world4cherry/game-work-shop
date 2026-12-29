declare const __AUTHOR_KIT__: boolean
import {parseArgs} from 'node:util'
import {readdirSync} from 'node:fs'
import {resolve} from 'node:path'
import {validate} from '../contracts/validate'
import {compileSignals} from '../contracts/signals'
import {checkMechanicalSupport,checkViewSteps} from '../contracts/mechanical-support'
import type {Control,Level,PressGroup} from '../engine/types'

export type Step = {
  type:'click'|'down'|'move'|'up'|'wait', target?:string, x?:number, y?:number,
  part?:string,anchor?:string,deltaView?:[number,number],view?:string,
  durationMs:number, timeoutMs:number, world?:[number,number,number],repeat?:true
}
type Raw = Record<string,number|boolean>
type Expected = {raw:Raw,tolerance:number,settlements:number}
export type Trial = {
  kind:'solution'|'author'|'probe', id:string, steps:Step[], timeoutMs:number,
  observeMs:number, expected:Expected
}
export type Selection = {id:string,revision:number}
const idPattern=/^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$/
function integer(name:string,value:string,min:number,max:number){
  const n=Number(value)
  if(!/^(0|[1-9]\d*)$/.test(value)||n<min||n>max) throw Error('E_RANGE /'+name+' '+value)
  return n
}
function select(id:string,v:string):Selection{
  if(!idPattern.test(id)) throw Error('E_ID /id '+id)
  return {id,revision:integer('revision',v,1,2147483647)}
}
function folders(path:string){
  return readdirSync(path,{withFileTypes:true}).filter(f=>f.isDirectory()).map(f=>f.name).sort()
}
export function options(args:string[]){
  uniqueOptions(args)
  const str={type:'string'} as const
  const {values:v,positionals}=parseArgs({args,allowPositionals:true,options:{
    id:str,revision:str,seed:str,mode:str,levels:str,case:str,viewport:str,'timeout-ms':str,'offset-x':str,all:{type:'boolean'}
  }})
  const levels=resolve(v.levels??process.env.LEVELS??(typeof __AUTHOR_KIT__!=='undefined'&&__AUTHOR_KIT__?'data/levels':'../production/levels'))
  const mode=v.mode??'touch',kind=v.case??'all'
  if(v.viewport!==undefined&&v.viewport!=='390x844')throw Error('E_RANGE /viewport')
  if(!['touch','mouse','both'].includes(mode)) throw Error('E_MODE /mode '+mode)
  if(!['solution','author','all'].includes(kind)) throw Error('E_CASE /case '+kind)
  const named=v.id!==undefined||v.revision!==undefined
  if(Number(!!v.all)+Number(named)+Number(positionals.length>0)>1)
    throw Error('E_CONFLICT /all /id /revision /positionals')
  const selections=v.all ? folders(levels).flatMap(id=>{
    const revisions=folders(resolve(levels,id))
    if(!revisions.length) throw Error('E_EMPTY /revision '+id)
    return revisions.map(rev=>select(id,rev))
  }) : named ? [select(v.id??'',v.revision??'')] :
    typeof __AUTHOR_KIT__!=='undefined'&&__AUTHOR_KIT__?[]:(positionals.length?positionals:['1','2']).map(rev=>select('lab',rev))
  if(!selections.length) throw Error('E_EMPTY /levels '+levels)
  return {levels,selections,kind,modes:mode==='both'?['mouse','touch']:[mode],viewport:v.viewport,
    legacy:typeof __AUTHOR_KIT__!=='undefined'&&__AUTHOR_KIT__?false:args.every(arg=>!arg.startsWith('-')),
    seed:v.seed===undefined?undefined:integer('seed',v.seed,0,4294967295),
    timeout:v['timeout-ms']===undefined?undefined:integer('timeout-ms',v['timeout-ms'],1,3600000),
    offset:integer('offset-x',v['offset-x']??'0',0,65535)}
}
export function uniqueOptions(args:string[]){
  const seen=new Set<string>()
  for(const arg of args)if(arg.startsWith('--')){
    const key=arg.split('=')[0]
    if(seen.has(key))throw Error('E_DUPLICATE /'+key.slice(2))
    seen.add(key)
  }
}
export type Options=ReturnType<typeof options>

// Only the formal offset job must prove a visible target at the very
// first press. Single author runs can select a view before aiming.
export function checkFormalOffset(steps:Step[]){
  const i=steps.findIndex(s=>s.type!=='wait'),first=steps[i]
  if(!first)throw Error('E_OFFSET /steps 正式偏移测试需要至少一次按下')
  if(!['click','down'].includes(first.type)||!first.target||first.view!==undefined){
    const field=first.view!==undefined?'view':'target'
    throw Error('E_OFFSET /steps/'+i+'/'+field+' 正式偏移测试首个按下须指定可见目标')
  }
}

// A fixed step may contain several releases. Only the primary key has an
// activate/released pair; companion changes carry its sequence and source.
function acceptedGroupPress(group:PressGroup,spec:Control,start:any,end:any,events:any[]){
  const sequence=start.pressSequence
  if(start.pressGroup!==group.id||end.pressGroup!==group.id||!Number.isSafeInteger(sequence)||sequence<1||
    sequence!==end.pressSequence||start.termination!==null||start.activated!==false||
    end.tap!==true||end.moved!==false||end.activated!==true||
    typeof start.wasLatched!=='boolean'||end.wasLatched!==start.wasLatched||start.latched!==start.wasLatched||
    typeof end.latched!=='boolean'||start.pressQ!==end.pressQ||!Number.isFinite(start.pressQ)||
    start.pressQ<spec.min||start.pressQ>spec.max)return false
  const batch=events.filter(event=>event.sequence===sequence)
  const primary=(event:any,kind:string)=>event?.object===start.capturedId&&event.control===spec.id&&
    event.kind===kind&&event.group===undefined&&event.source===undefined
  if(!primary(batch[0],'activate')||!primary(batch.at(-1),'released'))return false
  const changed=new Set<string>()
  for(const event of batch.slice(1,-1)){
    if(event.object!==start.capturedId||event.group!==group.id||event.source!==spec.id||
      !['latched','unlatched'].includes(event.kind)||changed.has(event.control)||
      !group.modes.some(mode=>mode.key===event.control))return false
    if(event.control===spec.id&&end.latched!==(event.kind==='latched'))return false
    changed.add(event.control)
  }
  return changed.has(spec.id)===(start.wasLatched!==end.latched)
}

// A lock is committed by the first release. A later detached grip can
// outlive the entire return and has no second release transaction.
function acceptedLock(spec:Control,start:any,end:any,events:any[]){
  const sequence=start.pressSequence
  if(!Number.isSafeInteger(sequence)||sequence<1||start.termination!==null||
    start.pressQ!==spec.initial||end.pressQ!==start.pressQ||start.latched!==false||
    end.latched!==true||end.cycle!==sequence||[start,end].some(e=>e.detached!==false||
      e.activated!==false||e.wasLatched!==false||e.returning!==false||e.cancelFor!==undefined))return false
  const batch=events.filter(e=>e.sequence===sequence&&e.kind!=='unlatched'&&e.kind!=='returned')
  return batch.length===3&&batch.every((e,i)=>e.object===start.capturedId&&e.control===spec.id&&
    e.kind===['changed','latched','released'][i]&&e.group===undefined)&&
    batch[1].cycle===sequence&&batch[1].source===spec.id
}

// A raw pointerdown on the background, or a hit on a decoration, is not a game
// action. Require an accepted action by the first settlement, on the same object.
export function requireInteraction(frames:any[],samples:any[],settled:number|null,level?:Pick<Level,'objects'>){
  const hits=new Map<string,number>()
  let down:any
  for(const e of samples){
    if(e.gesture==='view'||e.view!==undefined)continue
    if(e.gesture!=='part'){
      if(e.type==='pointerdown'&&e.hitId!=null&&!hits.has(e.hitId))hits.set(e.hitId,e.tick)
      continue
    }
    // Match the actual owner to a configured control. A geometric hit or a
    // release without a committed change cannot satisfy a solution alone.
    if(e.type==='pointerdown'){
      down=e
      continue
    }
    if(!down||e.pointerId!==down.pointerId)continue
    if(!['gestureId','controlId','capturedId','capturedPart','capturedPartId','pressGroup','pressSequence'].every(k=>down[k]===e[k])||
      e.type!=='pointermove'&&e.type!=='pointerup'){
      down=undefined
      continue
    }
    if(e.type!=='pointerup')continue
    const start=down
    down=undefined
    if(settled===null||e.tick+1>settled||start.tick>e.tick||start.seq>=e.seq||e.termination!=='pointerup'||
       !start.hitPartId||start.hitId!==start.capturedId||start.hitPart!==start.capturedPart||
       start.hitPartId!==start.capturedPartId)continue
    const body=level?.objects.find(o=>o.id===e.capturedId)
    const spec=body?.controls?.find(c=>c.id===e.controlId&&c.part===e.capturedPart)
    if(!body||!spec||spec.driver==='link')continue
    const consumed=(s:any)=>frames[s.tick+1]?.partInputs?.some((p:any)=>
      p.seq===s.seq&&p.type===s.type&&p.id===s.capturedId&&p.part===s.capturedPart&&p.partId===s.capturedPartId&&
      p.gestureId===s.gestureId&&p.pointerId===s.pointerId&&p.termination===s.termination)
    if(!consumed(start)||!consumed(e))continue
    const activate=spec.type==='press'||spec.type==='toggle'
    if(activate&&e.inside!==true)continue
    const events=frames[e.tick+1].controlEvents??[]
    const group=body.pressGroups?.find(g=>g.release===spec.id||g.modes.some(m=>m.key===spec.id))
    if(group){
      if(acceptedGroupPress(group,spec,start,e,events))return
      continue
    }
    if(start.pressGroup!==undefined)continue
    if(spec.latch){
      if(acceptedLock(spec,start,e,events))return
      continue
    }
    const owner=body.controls?.find(c=>c.latch?.cancelControl===spec.id)
    if(owner){
      if(start.cancelFor!==owner.id||e.cancelFor!==owner.id||!Number.isSafeInteger(start.pressSequence)||
        start.pressSequence<1||start.activated!==false||e.activated!==true||e.moved!==false||e.tap!==true)continue
    }else if(start.pressSequence!==undefined||start.cancelFor!==undefined||e.cancelFor!==undefined)continue
    if(events.some((a:any)=>a.object===e.capturedId&&a.control===spec.id&&
      a.kind===(activate?'activate':'changed')))return
  }
  for(const frame of frames){
    if(settled===null||frame.tick>settled) break
    for(const action of frame.inputs??[]){
      const tick=hits.get(action.id)
      if(tick!==undefined&&tick<frame.tick&&['push','grab','toggle','eliminate'].includes(action.type)) return
    }
  }
  throw Error('E_INTERACTION /steps no accepted input before first settlement at tick '+settled)
}

const booleanFields=new Set(['active','enabled','on','latched','returning'])
const fields=new Set(['q','committed','ratio','value','index','activations',...booleanFields])
function signalPath(parts:string[]){
  return parts.length===2&&idPattern.test(parts[1])
}
function controlPath(parts:string[]){
  return parts.length===4&&idPattern.test(parts[1])&&idPattern.test(parts[2])&&fields.has(parts[3])
}

// Check names against the validated Level, never against the last observed
// frame. Dots are ordinary ID characters. A role cannot stand in for a control.
export function rawValidator(level:Level){
  const objects=new Map(level.objects.map(o=>[o.id,new Set(o.controls?.map(c=>c.id))]))
  const modes=new Set(level.objects.flatMap(o=>o.pressGroups?.flatMap(g=>g.modes.map(m=>o.id+'/'+m.key))??[]))
  const latches=new Set(level.objects.flatMap(o=>o.controls?.filter(c=>c.type==='slide'&&c.latch).map(c=>o.id+'/'+c.id)??[]))
  const signals=level.signals&&compileSignals(level).info
  return (raw:Raw,path:string)=>{
    for(const [key,value] of Object.entries(raw)){
      const parts=key.split('/')
      const [group,id,control,field]=parts
      const at=path+'/'+key.replaceAll('~','~0').replaceAll('/','~1')
      if(group==='objects'&&!objects.has(id))throw Error('E_REF '+at+' '+key)
      if(group!=='signals'&&group!=='controls')continue
      if(group==='signals'?(!signalPath(parts)||!signals?.has(id)):(!controlPath(parts)||!objects.get(id)?.has(control)||
        field==='latched'&&!modes.has(id+'/'+control)&&!latches.has(id+'/'+control)||
        field==='returning'&&!latches.has(id+'/'+control)))
        throw Error('E_REF '+at+' '+key+' 核对 signals/信号ID 或 controls/机身ID/控件ID/字段')
      const boolean=group==='signals'?signals?.get(id)?.unit===null:booleanFields.has(field)
      if(typeof value!==(boolean?'boolean':'number'))throw Error('E_TYPE '+at+' '+key+' 预期'+(boolean?'布尔值':'数值'))
    }
  }
}

// Cross-validate the supplied documents before creating the per-run seeded copies.
export function plan(selection:Selection,opts:Options,source:Level,solution?:any,acceptance?:any){
  validate('Level',source)
  checkMechanicalSupport(source)
  if(source.id!==selection.id) throw Error('E_REF Level /id '+selection.id)
  if(source.revision!==selection.revision) throw Error('E_REF Level /revision '+selection.revision)
  const seed=opts.seed??source.seed,level={...source,seed}
  const trials:Trial[]=[]
  const documents:Record<string,unknown>={level}
  if(opts.kind!=='solution'){
    validate('Acceptance',acceptance,source)
    if(acceptance.cases[0].source!=='author') throw Error('E_SOURCE Acceptance /cases/0/source author only')
    documents.acceptance={...acceptance,seed}
    const checkRaw=rawValidator(source)
    for(const [i,c] of acceptance.cases.entries()){
      checkViewSteps(c.steps,'/cases/'+i+'/steps','Acceptance')
      checkRaw(c.expected.raw,'Acceptance /cases/'+i+'/expected/raw')
      const budget=c.steps.reduce((sum:number,s:Step)=>sum+s.timeoutMs,c.observeMs+1000)
      trials.push({...c,kind:'author',timeoutMs:Math.min(opts.timeout??budget,budget)})
    }
  }
  if(opts.kind!=='author'){
    validate('Solution',solution,source)
    checkViewSteps(solution.steps,'/steps','Solution')
    documents.solution={...solution,seed}
    const solve:Trial={kind:'solution',id:'solve',steps:solution.steps,observeMs:0,
      timeoutMs:Math.min(opts.timeout??solution.timeoutMs,solution.timeoutMs),
      expected:{raw:{},tolerance:0,settlements:1}}
    if(opts.legacy&&selection.revision===1) trials.unshift({...solve,kind:'probe',id:'timeout',timeoutMs:50})
    trials.push(solve)
  }
  return {level,documents,trials}
}

// Slash-delimited paths address a scalar on the last physical frame. Objects use
// IDs (including dots and numeric IDs), never an array index or an expression.
function scalar(frame:any,key:string){
  let value=frame
  const parts=key.split('/')
  if(parts[0]==='signals'&&!signalPath(parts)||parts[0]==='controls'&&!controlPath(parts))return
  if(parts[0]==='objects'){
    parts.shift()
    const id=parts.shift()
    value=frame.objects?.find((o:any)=>o.id===id)
  }
  for(const part of parts){
    if(!value||typeof value!=='object'||!Object.hasOwn(value,part)) return
    value=value[part]
  }
  if(parts[0]==='controls'&&['latched','returning'].includes(parts[3])&&typeof value!=='boolean')return
  if(typeof value==='boolean'||Number.isFinite(value)) return value as boolean|number
}
export function assess(frames:any[],expected:Expected){
  if(!Array.isArray(frames)||!frames.length) throw Error('E_TRACE /frames')
  let settlements=0,firstSettlementTick:number|null=null
  for(const [tick,f] of frames.entries()){
    if(f?.tick!==tick||!Number.isSafeInteger(f.events)||f.events<0)
      throw Error('E_TRACE /frames/'+tick+' tick or events missing')
    if(f.events) firstSettlementTick??=tick
    settlements+=f.events
  }
  const failures:string[]=[],raw:Raw=Object.create(null)
  for(const [key,want] of Object.entries(expected.raw)){
    const got=scalar(frames.at(-1),key)
    const path='/expected/raw/'+key.replaceAll('~','~0').replaceAll('/','~1')
    if(got===undefined) failures.push(path+' missing or invalid')
    else {
      raw[key]=got
      if(typeof want==='number'&&typeof got==='number' ? Math.abs(got-want)>expected.tolerance : got!==want)
        failures.push(path+' expected '+want+', got '+got)
    }
  }
  if(settlements!==expected.settlements)
    failures.push('/expected/settlements expected '+expected.settlements+', got '+settlements)
  return {actual:{raw,settlements,firstSettlementTick,tick:frames.at(-1).tick},failures}
}
