import type {Level} from '../engine/types'
import {compileSignals} from '../contracts/signals'
import {Matrix4,Vector3} from 'three'
import {project} from './input-proof'
import {surfaceProfile,visibleAnchor} from './replay-parts'
import {observePressGroups} from './observe-press'
import {observeLatches} from './observe-latch'
import {verifyViewObservations} from './observe-view'

// Public structural checks only. No condition tree, derived progress or QA expectations.
function check(ok:unknown,path:string):asserts ok{
  if(!ok)throw Error('E_TRACE '+path+' missing or inconsistent raw observation')
}
const finite=Number.isFinite
const bool=(v:unknown)=>typeof v==='boolean'
const list=(v:unknown,n:number)=>Array.isArray(v)&&v.length===n
const vector=(v:any,n=3)=>list(v,n)&&v.every(finite)
const quat=(v:any)=>vector(v,4)&&Math.abs(Math.hypot(...v)-1)<1e-4

function measure(o:any,path:string,zones:Level['zones'],parts:number){
  for(const k of ['position','velocity','angularVelocity','rotation','size','worldCom'])
    check(vector(o[k]),path+'/'+k)
  for(const k of ['present','enabled','alive','on','dragging','locked','resetting','sleeping'])
    check(bool(o[k]),path+'/'+k)
  check(o.present&&finite(o.mass)&&o.mass>=0,path+'/mass')
  check(quat(o.orientation),path+'/orientation')
  check(o.resetting?vector(o.escapePosition):o.escapePosition===null,path+'/escapePosition')
  check(list(o.colliders,parts),path+'/colliders')
  for(const [i,c] of o.colliders.entries()){
    const p=path+'/colliders/'+i
    check(c?.index===i&&c.present===true&&bool(c.enabled)&&c.sensor===false,p)
    check(['ball','box','cylinder'].includes(c.shape)&&vector(c.size),p+'/shape')
    check(vector(c.position)&&quat(c.orientation)&&vector(c.offset)&&quat(c.localOrientation),p+'/pose')
  }
  check(list(o.zoneParts,zones.length),path+'/zoneParts')
  const hits:string[]=[]
  for(const [i,z] of zones.entries()){
    const row=o.zoneParts[i]
    check(list(row,parts)&&row.every(bool),path+'/zoneParts/'+z.id)
    if(row.some(Boolean))hits.push(z.id)
  }
  check(list(o.zones,hits.length)&&hits.every((id,i)=>id===o.zones[i]),path+'/zones')
}

function verifyFrames(frames:any[],level:Level,ids:string[],switches:Map<string,boolean>){
  const toggles:{tick:number,id:string,after:Record<string,boolean>}[]=[]
  for(const [tick,f] of frames.entries()){
    const p='/frames/'+tick
    check(f?.tick===tick&&finite(f.time)&&(!tick||frames[tick-1].time<=f.time),p+'/tick')
    check(Number.isSafeInteger(f.events)&&f.events>=0,p+'/events')
    check(list(f.objects,ids.length),p+'/objects')
    check(list(f.sensors,level.zones.length),p+'/sensors')
    for(const [i,z] of level.zones.entries()){
      const s=f.sensors[i]
      check(s?.id===z.id&&s.sensor===true&&s.enabled===true&&vector(s.center)&&vector(s.size)&&quat(s.orientation),
        p+'/sensors/'+z.id)
    }
    for(const [i,id] of ids.entries()){
      const o=f.objects[i],path=p+'/objects/'+id
      check(o?.id===id,path)
      measure(o,path,level.zones,level.objects[i]?.physics.parts?.length??1)
    }
    check(list(f.contacts,f.contactCount),p+'/contacts')
    for(const [i,c] of f.contacts.entries()){
      const path=p+'/contacts/'+i
      check(vector(c?.point)&&vector(c.normal)&&finite(c.gap)&&finite(c.solverGap)&&finite(c.pairGap),path)
      for(const side of ['from','to']){
        const part=c[side+'Part']
        check(Number.isSafeInteger(part)&&f.objects[ids.indexOf(c[side])]?.colliders[part]?.enabled,path+'/'+side)
      }
    }
    check(list(f.inputs,f.actionCount),p+'/inputs')
    for(const a of f.inputs){
      check(ids.includes(a?.id)&&typeof a.type==='string',p+'/inputs')
      if(a.type!=='toggle')continue
      check(switches.has(a.id),p+'/toggle/'+a.id)
      for(const [id,on] of switches){
        check(a.before?.[id]===on&&a.after?.[id]===(a.id===id?!on:on),p+'/toggle/'+id)
        switches.set(id,a.after[id])
      }
      toggles.push({tick,id:a.id,after:a.after})
    }
    for(const [id,on] of switches)check(f.objects[ids.indexOf(id)].on===on,p+'/objects/'+id+'/on')
  }
  return toggles
}

function verifyInput(input:any[],ids:string[],frames:any[],dispatch?:{type:string}[]){
  for(const [i,e] of input.entries()){
    const p='/input/'+i
    check(e?.seq===i+1&&Number.isSafeInteger(e.tick)&&frames[e.tick]?.time<=e.receivedAt&&
      (i===0||input[i-1].receivedAt<=e.receivedAt)&&finite(e.receivedAt)&&finite(e.time),p+'/time')
    check(Number.isInteger(e.pointerId)&&['mouse','touch','pen'].includes(e.pointerType)&&
      ['pointerdown','pointerup','pointermove','pointercancel','lostpointercapture'].includes(e.type),p+'/pointer')
    check(finite(e.x)&&finite(e.y)&&bool(e.visible),p+'/point')
    check(e.hitId===null?e.center===null&&!e.visible:ids.includes(e.hitId)&&vector(e.center,2),p+'/hitId')
    check(e.capturedId===null?e.captured===null:e.capturedPart!=null?ids.includes(e.capturedId)&&
      (e.captured===null||vector(e.captured?.center,2)&&bool(e.captured.visible)):
      ids.includes(e.capturedId)&&vector(e.captured?.center,2)&&bool(e.captured.visible),p+'/captured')
  }
  if(dispatch){
    const sent=dispatch.filter(e=>e.type==='down'||e.type==='up')
    const received=input.filter(e=>e.type==='pointerdown'||e.type==='pointerup')
    check(received.length===sent.length&&sent.every((e,i)=>received[i].type==='pointer'+e.type),'/input/dispatch')
  }
}

// Independently transform the calibrated local point on each recorded pose.
// A matching screen coordinate alone could have come from the old centre.
function verifySurfaces(row:any,projection:any,path:string){
  if(row.partProfile===undefined){
    check(!row.surfaces&&!row.anchors?.rim&&!row.anchors?.face,path+'/partProfile')
    return
  }
  const profile=surfaceProfile(row)
  check(profile&&vector(row.matrix,16)&&row.surfaces&&
    Object.keys(row.surfaces).length===Object.keys(profile.anchors).length,path+'/partProfile')
  const transform=new Matrix4().fromArray(row.matrix)
  for(const name of ['rim','face'] as const){
    const local=profile.anchors[name],surface=row.surfaces[name],p=path+'/surfaces/'+name
    if(!local){
      check(!surface&&!row.anchors?.[name],p)
      continue
    }
    const world=new Vector3().fromArray(local).applyMatrix4(transform).toArray()
    check(vector(surface?.world)&&world.every((v,i)=>Math.abs(v-surface.world[i])<=1e-9),p+'/world')
    check(bool(surface.visible)&&vector(surface.point,2)&&
      (surface.visible?visibleAnchor(row,name)!==undefined:
        !row.anchors?.[name]&&['outside','occluded','stale'].includes(surface.reason)),p+'/visible')
    if(surface.visible||surface.reason==='occluded'){
      let pixel:number[]|undefined
      try{pixel=project(world,projection)}catch{ /* Reject a clipped or invalid point below. */ }
      check(pixel&&pixel.every((v,i)=>Math.abs(v-surface.point[i])<=1e-6),p+'/point')
    }
  }
}

// A part receipt names the hover surface and persistent owner separately.
// The first simulation step after reception consumes exactly that record.
export function verifyPartTrace(input:any[],frames:any[],draws:any[],ids:string[],level?:Pick<Level,'objects'>){
  const observations=draws[0]?.parts
  const profiles=new Map<string,string>()
  const levers=new Map<string,string>()
  for(const body of level?.objects??[])for(const spec of body.controls??[]){
    if(spec.latch){
      const key=body.id+'/'+spec.part
      check(observations?.[body.id]?.[spec.part]?.controlId===spec.id,'/draws/0/parts/'+key+'/controlId')
      levers.set(key,spec.id)
    }
    if(!spec.partProfile)continue
    const row=observations?.[body.id]?.[spec.part]
    check(row?.partProfile===spec.partProfile&&row.controlId===spec.id,
      '/draws/0/parts/'+body.id+'/'+spec.part+'/partProfile')
    profiles.set(body.id+'/'+spec.part,spec.partProfile)
  }
  const active:any[]=[null],scheduled=new Map<number,any[]>()
  let owner:any=null
  for(const e of input){
    const p='/input/'+(e.seq-1)
    const head=e.ray?.hits?.[0]
    if(e.hitPart!=null||head?.part!=null){
      const observed=observations?.[e.hitId]?.[e.hitPart]
      check(observed&&head?.id===e.hitId&&head.part===e.hitPart&&head.partId===e.hitPartId&&
        observed.partId===e.hitPartId&&head.nodePath===observed.nodePath&&e.nodePath===head.nodePath&&
        vector(e.partCenter,2)&&bool(e.partVisible)&&e.partProfile===observed.partProfile,p+'/hitPart')
    }
    if(e.gesture==='part'||e.capturedPart!=null){
      if(e.type==='pointerdown'){
        check(!owner&&e.hitPart!=null&&Number.isSafeInteger(e.gestureId)&&e.gestureId>0,p+'/part down')
        owner={objectId:e.hitId,part:e.hitPart,partId:e.hitPartId,pointerId:e.pointerId,gestureId:e.gestureId}
      }
      check(owner&&e.gesture==='part'&&e.pointerId===owner.pointerId&&e.gestureId===owner.gestureId&&
        e.capturedId===owner.objectId&&e.capturedPart===owner.part&&e.capturedPartId===owner.partId&&
        bool(e.moved),p+'/capturedPart')
      const ends=e.type!=='pointerdown'&&e.type!=='pointermove'
      check(ends?(e.type==='pointerup'?e.termination==='pointerup':typeof e.termination==='string'):e.termination===null,
        p+'/termination')
      if(e.tick+1<frames.length){
        const next=scheduled.get(e.tick+1)??[]
        next.push(e)
        scheduled.set(e.tick+1,next)
      }
      if(ends)owner=null
    }else check(!owner||e.pointerId!==owner.pointerId,p+'/missing capture')
    active.push(owner)
  }
  for(const frame of frames){
    const expected=scheduled.get(frame.tick)??[],rows=frame.partInputs??[]
    const path='/frames/'+frame.tick+'/partInputs'
    check(list(rows,expected.length),path)
    for(const [i,e] of expected.entries()){
      const a=rows[i]
      check(a&&a.id===e.capturedId&&a.part===e.capturedPart&&a.partId===e.capturedPartId&&
        ['seq','type','pointerId','gestureId','moved','termination'].every(k=>a[k]===e[k]),path+'/'+i)
    }
  }
  if(!observations)return
  for(const d of draws){
    const p='/draws/'+(d.seq-1)
    const capture=active[d.received]
    check(capture?Object.keys(capture).every(k=>d.capture?.[k]===capture[k]):d.capture===null,p+'/capture')
    for(const id of Object.keys(observations)){
      check(ids.includes(id),p+'/parts/'+id)
      for(const role of Object.keys(observations[id])){
        const r=d.parts?.[id]?.[role],base=observations[id][role]
        check(r&&typeof r.partId==='string'&&r.partId===base.partId&&r.nodePath===base.nodePath&&r.partProfile===base.partProfile&&
          (!r.partProfile||r.controlId===base.controlId&&(!level||profiles.get(id+'/'+role)===r.partProfile))&&
          vector(r.center,2)&&bool(r.visible)&&(!r.visible||vector(r.anchors?.center,2)&&
          r.center.every((n:number,i:number)=>n===r.anchors.center[i])),p+'/parts/'+id+'/'+role)
        verifySurfaces(r,d.projection,p+'/parts/'+id+'/'+role)
        const lever=levers.get(id+'/'+role)
        if(lever){
          const s=frames[d.tick]?.controls?.[id]?.[lever]
          // A drawing can include newer input than its fixed-step snapshot.
          const current=!d.received||input[d.received-1].tick<d.tick
          check(r.controlId===lever&&bool(r.latched)&&bool(r.returning)&&Number.isSafeInteger(r.cycle)&&
            (!current||s&&['latched','returning','cycle','returnSource','q','committed','active'].every(k=>r[k]===s[k])),
            p+'/parts/'+id+'/'+role+'/latch')
        }
      }
    }
  }
}

// Input transactions are ordered by receipt. A fixed step may then post
// autonomous arrivals and newly arbitrated releases without a pointerup.
export function verifyControlTrace(frames:any[],input:any[],level:Level|Pick<Level,'objects'|'signals'>){
  const bodies=level.objects.filter(o=>o.controls?.length)
  if(!bodies.length)return
  const press=observePressGroups(level,input)
  const latch=observeLatches(level,input)
  const byRole=new Map(bodies.flatMap(o=>o.controls!.map(c=>[o.id+'/'+c.part,c] as const)))
  for(const e of input){
    const rejected=e.termination==='degraded'
    const spec=rejected?byRole.get(e.hitId+'/'+e.hitPart):
      e.gesture==='part'?byRole.get(e.capturedId+'/'+e.capturedPart):undefined
    const p='/input/'+(e.seq-1)+'/controlId'
    check(e.controlId===spec?.id&&spec?.driver!=='link',p)
    if(rejected)check(e.type==='pointerdown'&&spec?.strict&&e.gesture!=='part'&&e.capturedPart==null&&
      e.gestureId==null&&e.degraded&&['center','projection'].includes(e.dragIssue),p+'/rejected')
    if(spec)check(finite(e.deltaRatio)&&bool(e.fallback)&&bool(e.degraded)&&
      (e.type!=='pointerup'||bool(e.inside)||spec.latch&&e.detached&&e.inside===undefined),p)
    if(e.type==='pointerdown'&&e.termination==='locked'&&byRole.get(e.hitId+'/'+e.hitPart)?.latch)
      check(e.gesture!=='part'&&e.capturedPart==null&&e.gestureId==null&&e.pressSequence===undefined,p+'/locked')
    if(spec?.strict){
      check(e.partGesture===spec.gesture&&!e.fallback,p+'/gesture')
      check(e.degraded?e.deltaRatio===0&&['center','crossing','projection','rebase'].includes(e.dragIssue):
        e.dragIssue===undefined,p+'/dragIssue')
    }
  }
  for(const f of frames){
    const p='/frames/'+f.tick+'/controls'
    check(f.controls&&Object.keys(f.controls).length===bodies.length&&Array.isArray(f.controlEvents),p)
    let next=0
    const counts=new Map<string,number>()
    for(const row of f.partInputs??[]){
      const key=row.id+'/'+row.part
      const spec=byRole.get(key)
      if(!spec)continue
      const lever=latch.reconcile(row.id,spec,input[row.seq-1],'/input/'+(row.seq-1))
      if(lever){
        for(const expected of lever){
          const event=f.controlEvents[next++]
          check(event?.object===row.id&&event.control===expected.control&&event.kind===expected.kind&&
            event.sequence===expected.sequence&&event.cycle===expected.cycle&&event.source===expected.source&&
            event.group===undefined,'/frames/'+f.tick+'/controlEvents/'+(next-1)+'/'+key)
          if(expected.kind==='activate')counts.set(key,(counts.get(key)??0)+1)
        }
        continue
      }
      const batch=press.reconcile(row.id,spec,input[row.seq-1],'/input/'+(row.seq-1))
      if(batch){
        for(const expected of batch){
          const event=f.controlEvents[next++]
          check(event?.object===row.id&&event.control===expected.control&&event.kind===expected.kind&&
            event.sequence===expected.sequence&&event.group===expected.group&&event.source===expected.source,
            '/frames/'+f.tick+'/controlEvents/'+(next-1)+'/'+key)
          if(expected.kind==='activate')counts.set(key,(counts.get(key)??0)+1)
        }
        continue
      }
      if(row.type!=='pointerup')continue
      const tap=spec.type==='press'||spec.type==='toggle'
      if(tap&&!input[row.seq-1]?.inside)continue
      const consume=(kind:string)=>{
        const event=f.controlEvents[next++]
        check(event?.kind===kind&&event.object===row.id&&event.control===spec.id,
          '/frames/'+f.tick+'/controlEvents/'+(next-1)+'/'+key)
      }
      if(tap){
        consume('activate')
        counts.set(key,(counts.get(key)??0)+1)
      }
      if(spec.type==='toggle'||!tap&&f.controlEvents[next]?.kind==='changed')consume('changed')
      consume('released')
    }
    next=latch.settle(f,frames[f.tick-1],next)
    check(next===f.controlEvents.length,'/frames/'+f.tick+'/controlEvents')
    for(const body of bodies){
      const row=f.controls[body.id]
      check(row&&Object.keys(row).length===body.controls!.length,p+'/'+body.id)
      for(const spec of body.controls!){
        const s=row[spec.id],path=p+'/'+body.id+'/'+spec.id
        const before=frames[f.tick-1]?.controls?.[body.id]?.[spec.id]
        check(s&&[s.q,s.committed].every(v=>finite(v)&&v>=spec.min&&v<=spec.max)&&
          [s.active,s.enabled,s.on].every(bool)&&finite(s.value)&&finite(s.ratio)&&s.ratio>=0&&s.ratio<=1&&
          Number.isSafeInteger(s.index)&&s.index>=0&&s.index<=(spec.stops?spec.stops.length-1:spec.steps??1),path)
        press.pose(body.id,spec,s,path,f.tick)
        latch.pose(body.id,spec,s,path,f)
        if(spec.stops){
          const stop=spec.stops[s.index]
          check(s.q===stop.q&&s.value===stop.value&&Math.abs(s.ratio-(s.q-spec.min)/(spec.max-spec.min))<=1e-9,
            path+'/stops')
          check(s.active||s.q===s.committed,path+'/committed')
          if(before){
            // A changed commit is written on release. Several releases can
            // occur in the same tick and leave the original value in place.
            const changes=f.controlEvents.filter((e:any)=>e.kind==='changed'&&e.object===body.id&&e.control===spec.id)
            check(s.committed===before.committed?changes.length!==1:
              changes.length>0&&spec.stops.some(v=>v.q===s.committed),path+'/committed')
          }
        }
        if(spec.strict&&before?.active&&s.active&&s.q!==before.q){
          const rows=(f.partInputs??[]).filter((e:any)=>e.id===body.id&&e.part===spec.part)
          check(rows.some((e:any)=>e.type!=='pointermove'||input[e.seq-1]?.deltaRatio!==0),path+'/drag')
        }
        check(s.activations===(before?.activations??0)+(counts.get(body.id+'/'+spec.part)??0),path+'/activations')
        if(!f.tick)check(!s.active&&(spec.driver==='link'||s.q===spec.initial&&s.committed===spec.initial),path+'/initial')
      }
    }
  }
}

// Reconcile the public port identities, primitive types and write receipts.
// The independent assessment additionally recomputes values and timing.
export function verifySignalTrace(frames:any[],level:Level){
  if(!level.signals?.length)return
  const {info,drives,enables}=compileSignals(level)
  const timers=level.signals.filter(s=>s.kind==='stable')
  const definitions=new Map(level.signals.map(s=>[s.id,s]))
  const mechanical=level.signals.filter(s=>s.kind==='input'&&(s.property==='latched'||s.property==='returning'))
  const subscriptions=level.links?.flatMap((link,index)=>
    'on' in link&&['latched','unlatched','returned'].includes(link.on.event)?[{index,on:link.on,write:link.write}]:[])??[]
  const memory=new Map(level.signals.filter(s=>s.kind==='counter'||s.kind==='flag').map(s=>[s.id,s]))
  const ports=level.objects.flatMap(o=>o.controls?.map(c=>({id:o.id,c}))??[])
  for(const f of frames){
    const p='/frames/'+f.tick
    check(f.signals&&Object.keys(f.signals).length===info.size,p+'/signals')
    check(f.windows&&Object.keys(f.windows).length===timers.length,p+'/windows')
    for(const [id,meta] of info){
      const value=f.signals[id]
      check(Object.hasOwn(f.signals,id)&&(meta.unit===null?bool(value):finite(value)),p+'/signals/'+id)
    }
    for(const timer of timers){
      const w=f.windows[timer.id]
      check(w&&Number.isSafeInteger(w.ticks)&&w.ticks>=0&&Number.isSafeInteger(w.epoch)&&w.epoch>=0&&
        bool(w.qualified)&&w.ready===f.signals[timer.id]&&typeof w.reason==='string',p+'/windows/'+timer.id)
    }
    for(const s of mechanical){
      const control=f.controls?.[s.object!]?.[s.control!]
      check(control&&control[s.property!]===f.signals[s.id],p+'/signals/'+s.id)
    }
    for(const {id,c} of ports){
      const s=f.controls[id][c.id],source=drives.get(c),enabled=enables.get(c)
      const path=p+'/controls/'+id+'/'+c.id
      if(enabled)check(s.enabled===f.signals[enabled]&&(s.enabled||!s.active),path+'/enabled')
      if(source){
        const t=f.signals[source]
        const target=c.steps?Math.round(t*c.steps)/c.steps:t
        const q=c.min+target*(c.max-c.min)
        check(!s.active&&s.committed===s.q&&Math.abs(s.q-q)<=1e-9*Math.max(1,Math.abs(q)),path+'/drive')
      }
    }
    check(Array.isArray(f.writes),p+'/writes')
    const seen=new Set<string>()
    const pending=new Set<string>()
    const writes=new Map<string,number|boolean>()
    if(subscriptions.length)for(const e of f.controlEvents??[]){
      for(const {index,on} of subscriptions){
        if(on.object===e.object&&on.control===e.control&&on.event===e.kind){
          const key=index+'/'+e.sequence
          check(!pending.has(key),p+'/controlEvents/sequence')
          pending.add(key)
        }
      }
    }
    for(const [i,w] of f.writes.entries()){
      const link=level.links?.[w?.index],path=p+'/writes/'+i
      check(link&&'on' in link&&Number.isSafeInteger(w.index)&&link.write===w.write&&
        Number.isSafeInteger(w.sequence)&&w.sequence>0&&bool(w.accepted),path)
      const key=w.index+'/'+w.sequence
      if(['latched','unlatched','returned'].includes(link.on.event)){
        check(w.qualification==='mechanical'&&!Object.hasOwn(w,'qualifiedOnDown')&&
          (w.accepted?w.reason==='committed':!!link.when&&w.before===w.after&&w.reason==='condition'),path+'/qualification')
        check(pending.delete(key),path+'/source')
        const gate=link.when&&definitions.get(link.when)
        if(gate&&gate.kind==='constant')check(w.accepted===gate.initial,path+'/when')
        if(gate&&gate.kind==='input'&&gate.object===link.on.object&&gate.control===link.on.control){
          if(gate.property==='latched')check(w.accepted===(link.on.event==='latched'),path+'/when')
          if(gate.property==='returning')check(w.accepted===(link.on.event==='unlatched'),path+'/when')
        }
        const cell=memory.get(link.write)!
        const before=writes.get(link.write)??frames[f.tick-1]?.signals[link.write]??cell.initial
        const after=!w.accepted?before:link.op==='toggle'?!before:link.op==='increment'?
          Math.min(cell.max!,Math.max(cell.min!,Number(before)+(link.by??1))):link.op==='set'
        check(w.before===before&&w.after===after,path+'/after')
        writes.set(link.write,after)
        continue
      }
      check(bool(w.qualifiedOnDown)&&(w.accepted?w.qualifiedOnDown&&w.reason==='committed':
        w.before===w.after&&w.reason===(w.qualifiedOnDown?'interrupted':'early')),path)
      check(!seen.has(key)&&f.controlEvents?.some((e:any)=>e.object===link.on.object&&
        e.control===link.on.control&&e.kind===link.on.event&&
        (e.sequence===undefined||e.sequence===w.sequence)),path+'/source')
      seen.add(key)
    }
    check(!pending.size,p+'/writes/missing')
    // The contract allows one writer per cell. Its value must be conserved
    // even on frames without receipts, especially before a return arrives.
    for(const {write:id} of subscriptions){
      const value=writes.get(id)??frames[f.tick-1]?.signals[id]??memory.get(id)!.initial
      check(f.signals[id]===value,p+'/signals/'+id)
    }
  }
}

export function verifyObservation(state:any,level:Level,dispatch?:{type:string}[]){
  const {raw,frames,draws,input}=state
  check(raw?.schemaVersion===1&&raw.id===level.id&&raw.revision===level.revision&&
    state.seed===level.seed&&state.dt===1/60,'/raw')
  const ids=level.objects.map(o=>o.id)
  if(!level.objects.some(o=>o.physics.type==='fixed'))ids.push('$base')
  check(list(raw.subjects,ids.length),'/raw/subjects')
  const switches=new Map<string,boolean>()
  for(const [i,id] of ids.entries()){
    const o=level.objects[i],s=raw.subjects[i]
    check(s?.id===id&&s.prefab===(o?.prefab??'box@1')&&
      JSON.stringify(s.tags)===JSON.stringify(o?.tags??[]),'/raw/subjects/'+id)
    const click=o?.behaviors?.find(b=>b.type==='click')
    if(click?.action==='toggle')switches.set(id,click.initial??false)
  }
  check(list(frames,state.tick+1)&&frames.length>0,'/frames')
  const toggles=verifyFrames(frames,level,ids,switches)
  check(list(input,raw.received),'/input')
  verifyInput(input,ids,frames,dispatch??state.dispatch)
  check(list(draws,state.rendered)&&draws.length>0&&draws[0]?.tick===0&&draws.at(-1)?.tick===state.tick,'/draws')
  // Whole-object toggles take effect at pointerup, but their before/after
  // snapshots belong to the next fixed frame. Pair each validated change
  // with its own release, even if more events arrive before the next step.
  let prior=0
  const changes=toggles.map(({tick,id,after})=>{
    const up=input.find((e:any)=>e.seq>prior&&e.tick===tick-1&&e.type==='pointerup'&&e.capturedId===id&&e.hitId===id)
    const path='/frames/'+tick+'/toggle/'+id
    check(up&&input.some((e:any)=>e.seq>prior&&e.seq<up.seq&&e.pointerId===up.pointerId&&e.hitId===id&&e.type==='pointerdown'),path+'/input')
    prior=up.seq
    return {tick,after,seq:up.seq as number,path}
  })
  let applied=0
  const materialCount=new Map<string,number>()
  for(const [i,d] of draws.entries()){
    const p='/draws/'+i
    check(d?.seq===i+1&&Number.isInteger(d.tick)&&frames[d.tick]?.time<=d.time&&finite(d.time)&&
      (!i||draws[i-1].tick<=d.tick&&draws[i-1].time<=d.time),p+'/tick')
    check(Number.isInteger(d.received)&&d.received>=0&&d.received<=input.length&&
      (!i||draws[i-1].received<=d.received)&&(!d.received||input[d.received-1].receivedAt<=d.time)&&
      (!input[d.received]||d.time<=input[d.received].receivedAt),p+'/received')
    check(vector(d.projection?.matrix,16)&&[d.projection.left,d.projection.top,d.projection.width,d.projection.height].every(finite),p+'/projection')
    for(const id of ids){
      check(vector(d.screen?.[id],2)&&bool(d.visible?.[id]),p+'/screen/'+id)
      check(vector(d.scales?.[id]),p+'/scales/'+id)
    }
    while(applied<changes.length&&changes[applied].seq<=d.received)applied++
    const released=changes[applied-1]
    check((!released||released.tick<=d.tick+1)&&
      (applied===changes.length||changes[applied].tick>d.tick),p+'/toggleOrder')
    for(const id of switches.keys()){
      const lamp=d.lamps?.[id],path=p+'/lamps/'+id
      check(bool(lamp?.on)&&bool(lamp.highlighted)&&vector(lamp.position)&&vector(lamp.scale),path)
      const expected=released?.tick===d.tick+1?released.after[id]:frames[d.tick].objects[ids.indexOf(id)].on
      check(lamp.on===expected,path+'/on')
      const n=lamp.emissive?.length
      check(n>0&&vector(lamp.emissive,n)&&vector(lamp.colors,n)&&vector(lamp.intensity,n)&&
        (!i||materialCount.get(id)===n),path+'/emissive')
      materialCount.set(id,n)
      // Compare the actual material only once the temporary press highlight has ended.
      if(!lamp.highlighted)check(lamp.emissive.every((v:number)=>v===(lamp.on?0xffbc43:0))&&
        lamp.intensity.every((v:number)=>v>0),path+'/emissive')
    }
  }
  check(draws.at(-1).received===input.length,'/draws/received')
  verifyViewObservations(input,draws,level)
  verifyPartTrace(input,frames,draws,ids,level)
  verifyControlTrace(frames,input,level)
  verifySignalTrace(frames,level)
  for(const {seq,after,path} of changes){
    const first=draws.find((d:any)=>d.received>=seq)
    check(first&&[...switches.keys()].every(key=>!first.lamps[key].highlighted&&first.lamps[key].on===after[key]),
      path+'/firstDraw')
  }
}
