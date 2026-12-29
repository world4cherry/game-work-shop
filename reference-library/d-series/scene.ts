import * as T from 'three'
import { portCover } from './port/view'
import { simulate, dt } from '../../workshop/engine/world'
import { bindView, setup, disposeTrees } from '../../workshop/player/stage'
import { controls } from '../../workshop/player/input'
import { buildEffects } from '../../workshop/player/effects'
import { readOutputs, signalLevels } from '../../workshop/player/signal-outputs'
import { assemble, lighting, templates, type Lesson, type Key } from './models'
import { createToast } from '../d2-toaster/app/toast'

const soundButton = document.createElement('button')
export const effects = buildEffects(soundButton,document.createElement('div'))
export function soundSwitch() { soundButton.click() }

export async function mount(key:Exclude<Key,'d3'>, lesson:Lesson, canvas:HTMLCanvasElement, signal:AbortSignal, suspended:()=>boolean) {
  const rows=await templates(lesson,signal)
  const {level}=lesson
  const stage=setup(canvas,level,signal,Array.from(rows.values(),r=>r.scene))
  const sim=simulate(level)
  const {scene,gl}=stage
  stage.framing?.select(level.scene.framing!.profile,{insets:{top:8,bottom:8,left:8,right:8}})
  const {bodies,targets,visuals,instances,span}=assemble(scene,lesson,rows)
  lighting(scene,gl,span)
  const ui=bindView(stage,sim,bodies,visuals,[],targets)
  // This player has no particle layer. Keep the sound callbacks without
  // retaining nodes that wait forever for a CSS animation to finish.
  const input=controls(canvas,signal,sim,ui,{...effects,burst(){}},()=>suspended()||!!sim.hold.events)
  const bread=key==='d2'?createToast(instances.get('toaster')!):undefined
  signal.addEventListener('abort',()=>{
    bread?.dispose()
    sim.dispose()
    gl.forceContextLoss()
  },{once:true})

  const lever=sim.controls.get('toaster','lever')
  const dial=sim.controls.get('toaster','dial')
  const duration=level.signals?.find(s=>s.id==='baked')?.seconds??1
  const materials=new Map(level.objects.map(o=>[o.id,o.physics.material]))
  const motion=level.onWin[0].motion
  const views=level.scene.orbit!.views!
  function select(view:string) {
    const orbit=stage.orbit!
    // Player input is already locked during the exit animation. Use the
    // declared overview there so the whole trip, including its start, is visible.
    if(won) {
      if(view!=='whole'||!orbit.select(view,ui.resolveFocus))return false
    }else if(!input.selectView(view))return false
    // Treat an explicit overview as home. The next detail shot then keeps
    // the player's actual pan and angle for Back, even on the very first visit.
    if(view==='whole')orbit.pose({...orbit.read(),saved:null})
    return true
  }
  let heat=0, grade=0, cycle=0, elapsed=0, won=false, revealed=false
  function step() {
    input.cancelStale()
    sim.step()
    input.sync()
    for(const {from,to,speed} of sim.impacts)effects.impact(materials.get(from),materials.get(to),speed)
    if (lever?.latched) {
      cycle=lever.cycle!
      grade=dial!.value
      heat=Math.min(1,sim.signals.windows.baked.ticks*dt/duration)
    } else if (lever?.returning && lever.returnSource==='complete') heat=1
    if (!won&&sim.hold.events) {
      won=true
      // A second, shallow grip may have kept the close-up busy during the
      // whole return. The result should still show both slices at the top.
      if(!motion)revealed=select('whole')
      effects.signal(0,0)
      effects.play('win')
    }
  }
  function draw(delta=0) {
    if(!ui.drawable())return
    if(won&&(!motion||revealed))elapsed+=delta
    if(bread&&lever)bread.update({
      depth:1-lever.ratio,latched:!!lever.latched,returning:!!lever.returning,
      heat,dial:grade||dial!.value,cycle,dt:delta
    })
    const readings=readOutputs(level.outputs??[],sim.signals.values)
    if (!won && key==='d1') {
      const {gain,noise}=signalLevels(readings)
      effects.signal(gain,noise)
    }
    if(won&&motion&&!revealed){
      ui.render(undefined,0,undefined,undefined,undefined,readings)
      revealed=select('whole')
    }
    ui.render(won?motion:undefined,elapsed,input.pressed,input.carryPointer,input.activePart,readings)
    // Reveal both slices on a successful return, even if the player pulled
    // the lever in a close-up. An aborted cycle keeps its shot for retrying.
    if (bread && !won && !revealed && sim.signals.values.qualified && !input.busy()) {
      revealed=select('whole')
    }
  }
  draw()
  if (views.some(v=>v.id==='whole')) select('whole')
  draw()

  // Only draw a guide if the actual part is reachable at this projection.
  // Rings themselves are outside the raycast scene and do not capture input.
  const last=new Map<string,{x:number;y:number;z:number;shown:boolean}>()
  function marker(part:string) {
    const t=targets.find(t=>t.part===part)
    if(!t)return
    const rim=t.profile?.anchors?.rim
    // The calibrated replay point is on the opposite side from the red
    // index. Mark the same radius towards the dot, if it is actually visible.
    const local=part==='antenna'?[-.072,0,0]
      :key==='d2'&&part==='dial'&&rim?[rim[0],rim[1],-rim[2]]
      :rim??t.profile?.anchors?.face??t.descriptor.anchor!.point
    const p=t.node.localToWorld(new T.Vector3().fromArray(local)).project(stage.camera)
    const r=canvas.getBoundingClientRect()
    const x=(p.x+1)*r.width*.5,y=(1-p.y)*r.height*.5
    if(p.z< -1||p.z>1||x<0||x>r.width||y<0||y>r.height)return
    const prev=last.get(part)
    if(prev?.x===x&&prev.y===y&&prev.z===p.z)return prev.shown?prev:undefined
    let shown=false
    ui.pick({clientX:r.left+x,clientY:r.top+y},undefined,undefined,hit=>{shown=hit.target===t})
    const next={x,y,z:p.z,shown}
    last.set(part,next)
    return shown?next:undefined
  }
  return {
    sim,stage,input,views,step,draw,marker,level,select,
    get heat(){return heat},
    get finished(){return won&&elapsed>=(motion?.seconds??(bread ? .28:0))}
  }
}
export type World=Awaited<ReturnType<typeof mount>>

// Menu images use the actual artwork of each level, without
// creating a second simulation or keeping a hidden level alive.
const thumbnails=new Map<Key,string>()
export async function covers(games:Record<Key,Lesson>,signal:AbortSignal) {
  const canvas=document.createElement('canvas')
  const gl=new T.WebGLRenderer({canvas,alpha:true,antialias:true})
  gl.setSize(860,574,false)
  // The shared shadow pass can keep the previous cover's alpha map until
  // the next draw. Close its ImageBitmap only after the last GL upload.
  const resources:T.Object3D[]=[]
  try {
    for (const key of Object.keys(games) as Key[]) {
      const image=document.querySelector<HTMLImageElement>('[data-cover="'+key+'"]')!
      if(key==='d3'&&!thumbnails.has(key)){
        const mode=gl.toneMapping,exposure=gl.toneMappingExposure
        thumbnails.set(key,portCover(gl))
        gl.toneMapping=mode
        gl.toneMappingExposure=exposure
      }else if(!thumbnails.has(key)) {
        const lesson=games[key],rows=await templates(lesson,signal),scene=new T.Scene()
        resources.push(scene,...Array.from(rows.values(),t=>t.scene))
        let toast:ReturnType<typeof createToast>|undefined
        try {
          const {span,instances,targets}=assemble(scene,lesson,rows)
          lighting(scene,gl,span)
          for(const t of targets) {
            const body=lesson.level.objects.find(o=>o.id===t.objectId)!
            const c=body.controls!.find(c=>c.part===t.part)!
            t.motion?.apply(c.initial)
          }
          if(key==='d2') {
            toast=createToast(instances.get('toaster')!)
            toast.update({depth:0,latched:false,returning:false,heat:0,dial:3,cycle:0,dt:0})
          }
          const box=new T.Box3()
          for (const child of scene.children)if(child instanceof T.Group)box.expandByObject(child,true)
          const camera=new T.PerspectiveCamera(23,860/574,span*.002,span*16)
          const center=box.getCenter(new T.Vector3())
          const [pitch,yaw]=key==='d2'?[20,34]:[16,-16]
          const forward=new T.Vector3().setFromSphericalCoords(1,T.MathUtils.degToRad(90-pitch),T.MathUtils.degToRad(yaw))
          camera.position.copy(center).add(forward)
          camera.lookAt(center)
          const inverse=camera.quaternion.clone().invert(),point=new T.Vector3()
          let distance=0
          scene.traverse(o=>{
            if(!(o instanceof T.Mesh)||o.material instanceof T.ShadowMaterial)return
            const pos=o.geometry.attributes.position
            for(let i=0;i<pos.count;i++){
              point.fromBufferAttribute(pos,i).applyMatrix4(o.matrixWorld).sub(center).applyQuaternion(inverse)
              distance=Math.max(distance,point.z+Math.max(Math.abs(point.x)/camera.aspect,Math.abs(point.y))/(.91*Math.tan(camera.fov*Math.PI/360)))
            }
          })
          camera.position.copy(center).addScaledVector(forward,distance)
          gl.render(scene,camera)
          thumbnails.set(key,canvas.toDataURL('image/webp',.93))
        } finally {
          toast?.dispose()
        }
      }
      signal.throwIfAborted()
      image.src=thumbnails.get(key)!
      image.hidden=false
    }
  }finally{disposeTrees(resources);gl.dispose();gl.forceContextLoss()}
}
