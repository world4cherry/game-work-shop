import * as T from 'three'
import {simulate} from '../../workshop/engine/world'
import {bindView,setup,disposeTrees} from '../../workshop/player/stage'
import {controls} from '../../workshop/player/input'
import {buildEffects} from '../../workshop/player/effects'
import {readOutputs} from '../../workshop/player/signal-outputs'
import {assemble,templates,lighting,library,type Library as Bundle,type Lesson} from '../d-series/models'
import {hockey} from './art/hockey'
import {garden} from './art/garden'
import {lights} from './art/lights'
import {roundLevel,observeMatch} from './match'

export type Key='e1'|'e2'|'e3'
export type Library=Omit<Bundle,'games'>&{games:Partial<Record<Key,Lesson>>}
export async function read():Promise<Library>{
  const {games,...meta}=await library()
  const lessons:Library['games']={}
  for(const [name,value] of Object.entries(games)){
    if(name!=='e1'&&name!=='e2'&&name!=='e3')throw Error('未知关卡 '+name)
    lessons[name]=value
  }
  return {games:lessons,...meta}
}

const button=document.createElement('button')
export const effects=buildEffects(button,document.createElement('div'))
export const sound=()=>button.click()
type Rows=Awaited<ReturnType<typeof templates>>
function models(scene:T.Scene,gl:T.WebGLRenderer,lesson:Lesson,rows:Rows,key:Key,round:number) {
  const parts=assemble(scene,lesson,rows)
  const map=new Map(parts.bodies.map((b,i)=>[lesson.level.objects[i].id,b] as const))
  const table=key==='e3'?hockey(scene,map,round):undefined
  const plants=key==='e2'?garden(scene,map,parts.instances):undefined
  const lampBox=key==='e1'?lights(scene,map,parts.instances):undefined
  if(table)for(const mesh of scene.children)if(mesh instanceof T.Mesh&&mesh.material instanceof T.ShadowMaterial)mesh.position.y=-.55
  lighting(scene,gl,parts.span)
  return {...parts,table,plants,lampBox,map}
}

export async function mount(key:Key,source:Lesson,canvas:HTMLCanvasElement,signal:AbortSignal,locked:()=>boolean,round:number){
  const lesson=key==='e3'?{...source,level:roundLevel(source.level,round)}:source
  const rows=await templates(lesson,signal)
  signal.throwIfAborted()
  const {level}=lesson
  const stage=setup(canvas,level,signal,Array.from(rows.values(),r=>r.scene))
  const sim=simulate(level)
  const {gl,scene}=stage
  signal.addEventListener('abort',()=>{sim.dispose();gl.forceContextLoss()},{once:true})
  stage.framing?.select(level.scene.framing!.profile,{insets:{top:10,bottom:10,left:10,right:10}})
  const art=models(scene,gl,lesson,rows,key,round)
  const {bodies,visuals,targets,table}=art
  const ui=bindView(stage,sim,bodies,table?bodies:visuals,[],targets)
  const input=controls(canvas,signal,sim,ui,{...effects,burst(){}},()=>locked()||!!sim.hold.events)
  const match=table?observeMatch(sim):undefined
  const mist={attempt:'0',count:0,message:'',until:0,interrupted:false}
  const trigger=sim.controls.get('bottle','trigger')
  const materials=new Map(level.objects.map(o=>[o.id,o.physics.material]))
  let elapsed=0
  function step(){
    input.cancelStale()
    // Inspect both sides of the fixed step. The twelfth valid tick can
    // raise ready, but cannot retroactively qualify an earlier press.
    if(trigger)mist.interrupted=trigger.active&&(mist.interrupted||!sim.signals.values.ready)
    sim.step()
    if(trigger?.active&&!sim.signals.values.ready)mist.interrupted=true
    input.sync()
    match?.tick()
    for(const e of sim.impacts)effects.impact(materials.get(e.from),materials.get(e.to),e.speed)
    if(sim.hold.events){
      if(key!=='e3'||stage.orbit!.read().view==='shot')stage.orbit!.select('whole',ui.resolveFocus)
      effects.play('win')
    }
  }
  function draw(delta=0) {
    if(!ui.drawable())return
    if(sim.hold.events)elapsed+=delta
    table?.update(delta,!!sim.hold.events)
    art.plants?.update(delta,sim.signals.values)
    art.lampBox?.update(delta,sim.signals.values,!!sim.hold.events)
    const readings=key==='e2'?readOutputs(level.outputs??[],sim.signals.values):undefined
    ui.render(undefined,elapsed,input.pressed,input.carryPointer,input.activePart,readings)
  }
  function select(view:string){
    if(!input.selectView(view))return false
    if(view==='whole')stage.orbit!.pose({...stage.orbit!.read(),saved:null})
    draw()
    return true
  }
  draw()
  select('whole')
  return {draw,step,sim,input,stage,match,select,level,art,ui,mist,get elapsed(){return elapsed}}
}
export type World=Awaited<ReturnType<typeof mount>>

const images=new Map<Key,string>()
export async function covers(data:Library,signal:AbortSignal){
  const canvas=document.createElement('canvas')
  const gl=new T.WebGLRenderer({canvas,antialias:true,alpha:true})
  gl.setSize(860,610,false)
  const resources:T.Object3D[]=[]
  try {
    for(const key of Object.keys(data.games) as Key[]){
      const image=document.querySelector<HTMLImageElement>('[data-cover="'+key+'"]')!
      if(!images.has(key)){
        const lesson=data.games[key]!,rows=await templates(lesson,signal)
        const scene=new T.Scene()
        resources.push(scene,...Array.from(rows.values(),r=>r.scene))
        const {span,bodies,targets}=models(scene,gl,lesson,rows,key,1)
        for(const t of targets){
          const o=lesson.level.objects.find(o=>o.id===t.objectId)!
          t.motion?.apply(o.controls!.find(c=>c.part===t.part)!.initial)
        }
        const box=new T.Box3()
        for(const b of bodies)box.expandByObject(b,true)
        const center=box.getCenter(new T.Vector3())
        const camera=new T.PerspectiveCamera(26,860/610,.001*span,span*20)
        const [angle,yaw]=key==='e3'?[49,-23]:key==='e1'?[61,10]:[18,-12]
        const eye=new T.Vector3().setFromSphericalCoords(1,(90-angle)*Math.PI/180,yaw*Math.PI/180)
        camera.position.copy(center).add(eye)
        camera.lookAt(center)
        const back=camera.quaternion.clone().invert(),p=new T.Vector3()
        let distance=0
        scene.updateMatrixWorld(true)
        for(const b of bodies)b.traverseVisible(mesh=>{
          if(!(mesh instanceof T.Mesh))return
          const pos=mesh.geometry.attributes.position
          for(let k=0;k<pos.count;k++){
            p.fromBufferAttribute(pos,k).applyMatrix4(mesh.matrixWorld).sub(center).applyQuaternion(back)
            distance=Math.max(distance,p.z+Math.max(Math.abs(p.x)/camera.aspect,Math.abs(p.y))/.217)
          }
        })
        camera.position.copy(center).addScaledVector(eye,distance)
        gl.render(scene,camera)
        images.set(key,canvas.toDataURL('image/webp',.94))
      }
      signal.throwIfAborted()
      image.src=images.get(key)!
      image.hidden=false
    }
  }finally{disposeTrees(resources);gl.dispose();gl.forceContextLoss()}
}
