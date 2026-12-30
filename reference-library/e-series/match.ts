import type { Level, Sim } from '../../workshop/engine/world'

// Only the play app knows there are multiple serves. All rounds retain the
// exact native win condition, including the release and quiet-time checks.
export function roundLevel(source:Level, round:number):Level {
  if(![1,2,3].includes(round))throw Error('不存在的球局')
  const level=structuredClone(source)
  if(round>1){
    const x=round===2?-1.57:1.57
    level.objects.push({
      id:'block',prefab:'box@1',position:[x,.15,-.48],size:[.88,.3,.25],
      physics:{type:'fixed',material:'rubber',friction:.025,restitution:.25}
    })
    if(round===3)level.objects.find(o=>o.id==='puck')!.position[2]=.59
  }
  return level
}

export const tableNames=['中路挡柱','左侧加挡','右侧加挡']
export const tableTips=[
  '门前有挡柱。击打球饼侧面，试试借边反弹。',
  '左边多了一块挡板，看看右侧的空隙。',
  '挡板换到右侧，球也近了一点。留意出手角度。'
]
export function observeMatch(sim:Sim) {
  const puck=sim.items.find(i=>i.s.id==='puck')!
  const hand=sim.items.find(i=>i.s.id==='hand')!
  let idle=0,strokes=0,detached=10,started=false,restX=0,restZ=0
  function tick(){
    // A rebound can touch a stationary mallet many times. Count only an
    // impulse sent by the moving hand, merging adjacent contact steps.
    const pushed=sim.pushes.some(e=>e.from==='hand'&&e.to==='puck')
    if(pushed&&detached>=6)strokes++
    detached=pushed?0:detached+1
    const p=puck.body.translation(),v=puck.body.linvel()
    const speed=Math.hypot(v.x,v.y,v.z)
    started ||= pushed||speed>.12
    const spin=puck.body.angvel()
    // A disk can straddle the lip with its centre beyond the goal line.
    // Require a supported height and sustained rest, not a particular Z.
    const onTable=p.y>.02&&!sim.signals.values.inSlot&&!hand.dragging&&!sim.hold.events
    if(!started||!onTable||speed>.08||Math.hypot(spin.x,spin.y,spin.z)>.4){idle=0;return}
    if(!idle||Math.hypot(p.x-restX,p.z-restZ)>.003){restX=p.x;restZ=p.z;idle=0}
    idle++
  }
  return {
    tick,
    get shots(){return strokes},
    get inTray(){return sim.signals.values.inSlot===true},
    get held(){return hand.dragging},
    get canServe(){return idle>=21&&!hand.dragging&&!sim.hold.events},
    get distant(){return puck.body.translation().z<-.08},
    get moving(){const v=puck.body.linvel();return Math.hypot(v.x,v.y,v.z)>.08}
  }
}
