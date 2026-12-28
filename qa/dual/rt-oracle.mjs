// Recompute the registered rule against fixed-step measurements. This verifier
// consumes neither the evaluator's tree, elapsed counters nor HUD assertions.
import assert from 'node:assert/strict'
import {supported} from './support-witness.mjs'

const eq=assert.deepStrictEqual
const norm=a=>Math.hypot(...a)
const axis=x=>'xyz'.indexOf(x)
const angle=x=>Math.abs(((x%360+540)%360)-180)
const near=(x,max)=>x<=max||x-max<=Math.min(8,128*Math.abs(max))*Number.EPSILON
const inBounds=([x,y,z])=>Math.abs(x)<=4&&y>=-3&&y<=10&&Math.abs(z)<=3.5
const click=s=>s.behaviors?.find(x=>x.type==='click')

function compare(x,{value:v,op,tolerance}){
  assert(typeof x==='boolean'||Number.isFinite(x),'missing value')
  switch(op){
    case '==':return x===v
    case '!=':return x!==v
    case '>=':return x>=v
    case '<=':return x<=v
    case '>':return x>v
    case '<':return x<v
    case 'approx':return near(Math.abs(x-v),tolerance)
    case 'between':return v[0]<=x&&x<=v[1]
    default:assert.fail('unknown comparison '+op)
  }
}
function aligned(items,specs,n){
  const set=items.toSorted((a,b)=>a.position[0]-b.position[0])
  const depth=set.map(b=>b.position[2])
  if(set.length<2||!near(Math.max(...depth)-Math.min(...depth),n.tolerance))return false
  return set.every((b,i)=>{
    if(!b.alive||!near(Math.abs(b.position[1]-n.centerY),.04)||!b.rotation.every(x=>angle(x)<=n.angle))return false
    if(!i)return true
    const a=set[i-1]
    const gap=b.position[0]-a.position[0]-(specs.get(a.id).size[0]+specs.get(b.id).size[0])/2
    return near(-gap,.015)&&near(gap,n.maxGap)
  })
}

// A body click can change an input signal and its dependents between two
// snapshots. Carry unrelated measurements forward, without advancing time.
function clickSignals(level,previous,objects){
  if(!level.signals?.length)return previous
  const signals=new Map(level.signals.map(s=>[s.id,s]))
  const values={...previous},seen=new Set()
  function read(id){
    if(seen.has(id))return values[id]
    const s=signals.get(id)
    assert(s,'missing signal '+id)
    seen.add(id)
    if(s.kind==='input'&&!s.control&&['on','alive'].includes(s.property)){
      values[id]=objects.get(s.object)[s.property]
    }else if(s.sources){
      const args=s.sources.map(read),[a,b,c]=args
      switch(s.kind){
        case 'and':values[id]=args.every(Boolean);break
        case 'or':values[id]=args.some(Boolean);break
        case 'not':values[id]=!a;break
        case 'select':values[id]=a?b:c;break
        case 'stable':values[id]=a&&previous[id];break
        case 'difference':values[id]=Math.abs(a-b);break
        case 'product':values[id]=a*b;break
        case 'between':values[id]=s.range[0]<=a&&a<=s.range[1];break
        case 'clamp':values[id]=Math.max(s.range[0],Math.min(a,s.range[1]));break
        case 'map':{
          const [lo,hi]=s.range,[from,to]=s.map
          values[id]=a<=lo?from:a>=hi?to:from+(to-from)*((a-lo)/(hi-lo))
          break
        }
        default:assert.fail('unreviewed derived signal '+s.kind)
      }
    }
    return values[id]
  }
  for(const id of signals.keys())read(id)
  return values
}

function inspect(level,specs){
  const targets=new Set(),groups=new Map(),timers=new Map()
  const bind=n=>{
    if(n.target){assert(specs.has(n.target),'missing target');targets.add(n.target)}
    if(n.floor)assert(specs.has(n.floor),'missing floor')
    if(n.tag){
      const group=level.objects.filter(s=>s.tags?.includes(n.tag))
      assert(group.length,'empty tag')
      groups.set(n.tag,group)
      for(const s of group)targets.add(s.id)
    }
    if(n.zone)assert(level.zones.some(z=>z.id===n.zone),'missing zone')
    assert(n.version===undefined||n.version===1,'unreviewed version')
    if(n.child)bind(n.child)
    n.children?.forEach(bind)
  }
  bind(level.winCondition)
  return (f,byId,advance=true)=>{
    if(f.objects.some(o=>o.resetting||(o.alive&&!o.enabled)||(targets.has(o.id)&&!inBounds(o.position)))){
      timers.clear()
      return false
    }
    if(advance&&f.inputs.some(a=>['grab','push','undo'].includes(a.type)))timers.clear()
    const held=f.objects.some(o=>o.dragging)
    const active=level.objects.some(s=>s.controls?.some(c=>f.controls[s.id][c.id].active))
    const test=n=>{
      const o=byId.get(n.target),spec=groups.get(n.tag)
      const items=spec?.map(s=>byId.get(s.id))
      switch(n.type){
        case 'all':return n.children.map(test).every(Boolean)
        case 'any':return n.children.map(test).some(Boolean)
        case 'not':return !test(n.child)
        case 'hold':{
          const elapsed=test(n.child)&&!held?(timers.get(n)??0)+Number(advance):0
          timers.set(n,elapsed)
          return elapsed/60>=n.seconds
        }
        case 'at':return o.alive&&near(norm(o.position.map((v,i)=>
          v===Math.fround(n.position[i])?0:v-n.position[i])),n.tolerance)
        case 'angle':{
          const [x,,z]=o.orientation
          const a=n.axis==='up'?Math.acos(Math.max(-1,1-2*(x*x+z*z)))*180/Math.PI:o.rotation[axis(n.axis)]
          return o.alive&&angle(a-n.value)<=n.tolerance+(n.axis==='up'?1e-10:0)
        }
        case 'compare':{
          const p=n.property
          const x=p==='speed'?norm(o.velocity):p==='angularSpeed'?norm(o.angularVelocity):
            axis(p)>=0?o.position[axis(p)]:o[p]
          return compare(x,n)
        }
        case 'state':return compare(f.signals[n.source],n)
        case 'targetsValid':return items.every(p=>p.alive&&p.enabled&&inBounds(p.position))
        case 'allReleased':return items.every(p=>!p.dragging)
        case 'still':return items.every(p=>p.alive&&near(norm(p.velocity),n.linear??.05)&&near(norm(p.angularVelocity),n.angular??.1))
        case 'row':return aligned(items,specs,n)
        case 'stack':
          assert(Array.isArray(f.contacts),'missing contacts')
          return supported(byId.get(n.floor),items,f.contacts,spec.some(s=>
            s.behaviors?.some(b=>b.type==='drag'&&b.gesture==='pushLift')))
        case 'countInZone':return compare(items.filter(p=>p.alive&&p.zones.includes(n.zone)).length,n)
        case 'eliminated':return compare(items.filter(p=>!p.alive).length,n)
        default:assert.fail('unreviewed condition '+n.type)
      }
    }
    return test(level.winCondition)&&!held&&!active
  }
}

function geometry(level,f){
  eq(f.sensors.map(s=>s.id),level.zones.map(z=>z.id),'sensor IDs')
  for(const [i,s] of f.sensors.entries()){
    assert(s.enabled&&s.sensor,'invalid sensor')
    for(const k of ['center','size'])eq(s[k],level.zones[i][k].map(Math.fround),'sensor '+k)
    eq(s.orientation,[0,0,0,1])
  }
  for(const p of f.objects){
    assert(p.present&&p.colliders.length&&p.colliders.every(c=>c.present),'missing body')
    for(const name of ['position','velocity','angularVelocity','orientation','rotation'])
      assert(p[name].length===(name==='orientation'?4:3)&&p[name].every(Number.isFinite),'invalid pose')
    assert(Math.abs(norm(p.orientation)-1)<1e-5,'invalid orientation')
    for(const k of ['enabled','alive','resetting','dragging','locked','on'])assert.equal(typeof p[k],'boolean')
    eq(p.zoneParts.length,f.sensors.length)
    const zones=f.sensors.filter((s,i)=>{
      const checks=p.zoneParts[i]
      eq(checks.length,p.colliders.length)
      for(const [j,c] of p.colliders.entries()){
        const yes=checks[j]
        assert.equal(typeof yes,'boolean')
        if(!p.enabled)assert(!yes)
        // Independently check the separating axes for unrotated boxes.
        // Leave solver-sized boundary contacts to the collider evidence.
        if(p.enabled&&c.shape==='box'&&c.orientation.slice(0,3).every(x=>x===0)){
          const gap=Math.max(...s.center.map((x,k)=>Math.abs(c.position[k]-x)-(s.size[k]+c.size[k])/2))
          if(Math.abs(gap)>1e-5)eq(yes,gap<0,'box sensor geometry')
        }
      }
      return checks.some(Boolean)
    })
    eq(p.zones,zones.map(z=>z.id),'zone membership')
  }
}

function checkPresentation(level,raw,actual,hits){
  const history=raw.presentation.history,last=history.at(-1)
  eq(history.filter(h=>h.pageShown).length,Number(actual!==null),'success page count')
  if(actual===null)return
  assert(last.pageShown&&history.every(v=>v.tick===actual),'page tick')
  if(hits.size){
    const counts=raw.draws.map(x=>x.eliminated)
    eq(counts[0],0)
    eq(counts.at(-1),hits.size)
    assert(counts.every((n,i)=>Number.isInteger(n)&&n>=(counts[i-1]??0)))
  }
  const m=level.onWin.find(x=>x.motion)?.motion
  if(!m)return
  assert(last.elapsed>0&&last.elapsed<=m.seconds+1/60,'motion duration')
  if(m.finish){
    const {axis:k,direction,line}=m.finish
    const bound=last.bounds[direction===1?'min':'max'][axis(k)]
    assert((bound-line)*direction>0,'motion finish')
  }
}

export function oracle(level,raw,expectedSettlements,{logic=false}={}){
  assert([0,1].includes(expectedSettlements)&&raw.frames.length>1)
  const specs=new Map(level.objects.map(s=>[s.id,s]))
  eq(specs.size,level.objects.length)
  if(!level.objects.some(s=>s.physics.type==='fixed'))specs.set('$base',{id:'$base'})
  const evaluate=inspect(level,specs),hits=new Set(),used=new Set()
  const switches=Object.fromEntries(level.objects.filter(s=>click(s)?.action==='toggle').map(s=>[s.id,click(s).initial??false]))
  let tick=null,streak=0
  for(const [i,f] of raw.frames.entries()){
    eq(f.tick,i,'step sequence')
    eq(f.objects.map(o=>o.id),[...specs.keys()],'object identity')
    geometry(level,f)
    const byId=new Map(f.objects.map(o=>[o.id,o]))
    let between
    for(const a of f.inputs.filter(x=>x.type==='eliminate'||x.type==='toggle')){
      assert(i&&byId.has(a.id)&&!hits.has(a.id),'invalid target')
      eq(click(specs.get(a.id))?.action,a.type,'wrong action')
      const prev=raw.frames[i-1].objects.find(o=>o.id===a.id)
      assert(prev.alive&&prev.enabled&&prev.present&&!prev.resetting,'inactive target')
      if(!logic){
        const up=raw.input.find(e=>!used.has(e.seq)&&e.tick===i-1&&e.type==='pointerup'&&e.hitId===a.id&&e.capturedId===a.id)
        const down=up&&raw.input.findLast(e=>e.seq<up.seq&&e.pointerId===up.pointerId&&e.type!=='pointermove')
        assert(down?.type==='pointerdown'&&down.hitId===a.id&&down.visible,'unpaired hit')
        used.add(up.seq)
      }
      if(a.type==='eliminate')hits.add(a.id)
      else{
        eq(a.before,switches,'switch before')
        switches[a.id]=!switches[a.id]
        eq(a.after,switches,'switch after')
      }
      // Use the previous physics pose. Each receipt can break a continuous
      // condition but must not advance a sibling clock or issue a win.
      between??={...raw.frames[i-1],objects:raw.frames[i-1].objects.slice()}
      const j=between.objects.findIndex(o=>o.id===a.id)
      const patch=a.type==='toggle'?{on:switches[a.id]}:{alive:false,enabled:false,zones:[]}
      between.objects[j]={...between.objects[j],...patch}
      const interim=new Map(between.objects.map(o=>[o.id,o]))
      between.signals=clickSignals(level,between.signals,interim)
      evaluate(between,interim,false)
    }
    for(const p of f.objects){
      eq(p.alive,!hits.has(p.id),'unexpected disappearance')
      if(Object.hasOwn(switches,p.id))eq(p.on,switches[p.id],'unexpected switch')
    }
    streak=i&&evaluate(f,byId)?streak+1:0
    if(streak&&tick===null)tick=i
  }
  const actual=raw.frames.find(f=>f.events>0)?.tick??null
  assert(actual===null||tick!==null&&actual>=tick,'T01 early settlement '+level.id+' expected '+tick+' observed '+actual)
  assert(tick===null||actual!==null&&actual<=tick+1,'T01 late settlement')
  for(const f of raw.frames)eq(f.events,Number(f.tick===actual),'settlement count')
  if(actual!==null)eq(raw.frames.at(-1).tick,actual,'steps after settlement')
  eq(Number(tick!==null),expectedSettlements,'unexpected oracle result')
  if(!logic)checkPresentation(level,raw,actual,hits)
  return {tick,actual,streak,hits:[...hits]}
}
