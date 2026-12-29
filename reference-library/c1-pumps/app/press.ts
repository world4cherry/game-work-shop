import {Vector3} from 'three'
import type {Sim} from '../../../workshop/engine/world'
import type {controls} from '../../../workshop/player/input'
import type {Surface} from '../../../workshop/player/part-targets'
import type {bindView} from '../../../workshop/player/stage'

type Input=ReturnType<typeof controls>
type View=ReturnType<typeof bindView>

// A pump can travel only a few millimetres. The hand can keep moving after
// the plunger reaches its stop. Extend the release zone along the stroke,
// never the initial hit zone. Coordinates here are CSS pixels.
export function pumpPress(canvas:HTMLCanvasElement,sim:Sim,view:View,read:()=>Input){
  // The view stays fixed during a captured press. Avoid raycasting the
  // same point (and the original unpressed mesh) every animation frame.
  type Result='tap'|'stroke'|'outside'
  let last:{id:number,x:number,y:number,q:number,moved:boolean,result:Result}|undefined
  function gesture(){
    const input=read(),grip=input.capture,head=input.activePart
    if(!grip||!head||head.part!=='pump'||!head.descriptor.anchor)return
    const state=sim.controls.get(head.objectId,head.part)
    if(!state||state.spec.type!=='press'||state.spec.pressed===undefined)return
    const {q,spec}=state

    const [x,y]=grip.current
    const rect=canvas.getBoundingClientRect()
    if(x<rect.left||x>=rect.right||y<rect.top||y>=rect.bottom)return 'outside'
    const {gestureId:id,moved}=grip
    if(last&&last.id===id&&last.x===x&&last.y===y&&last.q===q&&last.moved===moved)return last.result
    const remember=(result:Result)=>(last={id,x,y,q,moved,result}).result
    const dx=x-grip.start[0],dy=y-grip.start[1]
    const point={clientX:x,clientY:y}
    let hit:Surface|undefined
    const owner=view.pick(point,undefined,undefined,surface=>{hit=surface})
    if(hit?.target===head)return remember('tap')
    if(owner&&owner.s.id!==head.objectId)return remember('outside')
    // Keep the hint in sync with the workshop's small-tap allowance.
    if(!moved&&!hit?.target&&view.releaseAtRest(head,point,spec.initial,hit?.distance??Infinity))
      return remember('tap')

    const anchor=head.node.localToWorld(new Vector3(...head.descriptor.anchor.point))
    const axis=view.partBasisAt(head,anchor).axisDirection
    const sign=Math.sign(state.spec.pressed-spec.initial)
    // In steep views the line of travel can project almost to a point.
    // Both bottles stand upright, so use screen down for a foreshortened axis.
    const [ux,uy]=axis&&axis[1]*sign>.85?[axis[0]*sign,axis[1]*sign]:[0,1]
    const travel=ux*dx+uy*dy
    const sideways=Math.abs(uy*dx-ux*dy)
    // Tolerate a small finger drift, but never grow the corridor all the
    // way across the tray on a long drag.
    return remember(travel>0&&sideways<=Math.min(36,travel,5+travel*.5)?'stroke':'outside')
  }

  // Only pointer input sees this local release policy. The workshop still
  // owns picking, capture, stale-view cancellation and the entire press cycle.
  // The inherited simulation keeps live getters. Neither it nor its controls
  // are mutated. Keyboard presses continue to use the original control port.
  const pointer:Sim=Object.create(sim)
  pointer.controls={...sim.controls,up(body,part,inside){
    const head=read().activePart
    const stroke=!inside&&head?.objectId===body&&head.part===part&&gesture()==='stroke'
    sim.controls.up(body,part,inside||stroke)
  }}
  return {pointer,gesture}
}
