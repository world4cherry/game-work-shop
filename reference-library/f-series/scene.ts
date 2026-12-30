import * as T from 'three'
import {simulate,type Sim} from '../../workshop/engine/world'
import {setup,bindView,disposeTrees} from '../../workshop/player/stage'
import {controls} from '../../workshop/player/input'
import {buildEffects} from '../../workshop/player/effects'
import {readOutputs} from '../../workshop/player/signal-outputs'
import {library,templates,assemble,lighting,type Lesson,type Library as Bundle} from '../d-series/models'
import {dispenser} from './beads'
import {beadMachine} from './art/beads'
import {bakery} from './art/pizza'
import {garage} from './art/dispatch'

export type Key='f1'|'f2'|'f3'
export type Library=Omit<Bundle,'games'>&{games:Partial<Record<Key,Lesson>>}
export async function read():Promise<Library>{
  const {games,...details}=await library()
  const lessons:Library['games']={}
  for(const [id,data] of Object.entries(games)){
    if(id!=='f1'&&id!=='f2'&&id!=='f3')throw Error('未知的关卡 '+id)
    lessons[id]=data
  }
  return {games:lessons,...details}
}
const speaker=document.createElement('button')
export const effects=buildEffects(speaker,document.createElement('div'))
export const toggleSound=()=>speaker.click()

type Rows=Awaited<ReturnType<typeof templates>>
function decorate(key:Key,lesson:Lesson,scene:T.Scene,gl:T.WebGLRenderer,rows:Rows){
  const parts=assemble(scene,lesson,rows)
  const bodies=new Map(parts.bodies.map((b,i)=>[lesson.level.objects[i].id,b]))
  const machine=key==='f2'?beadMachine(scene,bodies):undefined
  const oven=key==='f3'?bakery(scene,bodies,parts.instances.get('pizza')!):undefined
  const lot=key==='f1'?garage(lesson.level,scene,bodies,parts.visuals):undefined
  lighting(scene,gl,parts.span)
  if(lot)for(const light of scene.children)if(light instanceof T.DirectionalLight)light.intensity*=.78
  return {...parts,machine,oven,lot}
}

export async function mount(key:Key,lesson:Lesson,canvas:HTMLCanvasElement,signal:AbortSignal,paused:()=>boolean){
  const rows=await templates(lesson,signal)
  signal.throwIfAborted()
  const {level}=lesson
  const stage=setup(canvas,level,signal,Array.from(rows.values(),r=>r.scene))
  const sim=simulate(level)
  signal.addEventListener('abort',()=>{sim.dispose();stage.gl.forceContextLoss()},{once:true})
  stage.framing?.select(level.scene.framing!.profile,{insets:{top:10,bottom:10,left:10,right:10}})
  const art=decorate(key,lesson,stage.scene,stage.gl,rows)
  // A lesson without fixed objects gets a physical $base. Its artwork is
  // already in the layout and the extra physics body has no pickable surface.
  const rendered=sim.items.map((item,i)=>{
    if(item.s.id==='$base')return new T.Group()
    if(art.bodies[i]?.userData.item!==item.s.id)throw Error('未找到实体 '+item.s.id)
    return art.bodies[i]
  })
  const ui=bindView(stage,sim,rendered,art.visuals,[],art.targets)
  const feed=key==='f2'?dispenser(sim):undefined
  // Observe the actual clamped move so that only the car on the blocked
  // side lights up, including when the camera faces the opposite direction.
  let stop:{item:Sim['items'][number],direction:number}|undefined
  const track:Sim['move']=(item,pos,...args)=>{
    const actual=sim.move(item,pos,...args)
    if(item.drag?.rail&&actual){
      const [lo,hi,pitch]=item.drag.rail,axis=item.s.physics.translations?.[0]?0:2
      const delta=T.MathUtils.clamp(pos[axis],lo,hi)-actual.getComponent(axis)
      if(Math.abs(delta)>pitch*.04)stop={item,direction:Math.sign(delta)}
    }
    return actual
  }
  // The dispenser gate interlock applies only to the app's pointer events.
  const driver:Sim=feed?Object.create(sim,{click:{value:feed.click}}):
    art.lot?Object.create(sim,{move:{value:track}}):sim
  const input=controls(canvas,signal,driver,ui,{...effects,burst(){}},()=>paused()||!!sim.hold.events)
  const sounds=new Map(level.objects.map(o=>[o.id,o.physics.material]))
  let elapsed=0
  function step(){
    input.cancelStale()
    sim.step()
    input.sync()
    feed?.tick()
    for(const event of sim.impacts)effects.impact(sounds.get(event.from),sounds.get(event.to),event.speed)
    if(sim.hold.events){
      stage.orbit!.select(key==='f3'?'door':'whole',ui.resolveFocus)
      effects.play('win')
    }
  }
  function draw(delta=0){
    if(!ui.drawable())return
    if(sim.hold.events)elapsed+=delta
    if(feed)art.machine!(feed,delta)
    art.oven?.(sim,elapsed)
    art.lot?.(sim,elapsed,input.railNotice==='blocked'?stop:undefined)
    const readings=readOutputs(level.outputs??[],sim.signals.values)
    ui.render(sim.hold.events?level.onWin[0].motion:undefined,elapsed,input.pressed,input.carryPointer,input.activePart,readings)
  }
  function select(name:string){
    if(!input.selectView(name))return false
    if(name==='whole'){
      const orbit=stage.orbit!,pose=orbit.read()
      const magnification=key==='f3'?1.31:key==='f1'?1.11:1
      orbit.pose({...pose,zoom:pose.zoom*magnification,saved:null})
    }
    draw()
    return true
  }
  draw()
  select('whole')
  return {sim,level,stage,ui,art,draw,step,select,feed,input,get elapsed(){return elapsed}}
}
export type World=Awaited<ReturnType<typeof mount>>

// The menu photographs each assembled lesson once. No preview images or
// browser capture files are part of the player package.
const photos=new Map<Key,string>()
export async function covers(data:Library,signal:AbortSignal){
  const canvas=document.createElement('canvas')
  const gl=new T.WebGLRenderer({canvas,antialias:true,alpha:true})
  gl.setSize(820,650,false)
  try{
    for(const key of Object.keys(data.games) as Key[]){
      const node=document.querySelector<HTMLImageElement>('[data-cover="'+key+'"]')!
      if(!photos.has(key)){
        const lesson=data.games[key]!,rows=await templates(lesson,signal)
        const scene=new T.Scene(),resources=[scene,...Array.from(rows.values(),r=>r.scene)]
        try{
          const {targets,span,bodies}=decorate(key,lesson,scene,gl,rows)
          lesson.level.objects.forEach((o,i)=>{
            if(o.rotation)bodies[i].rotation.set(...o.rotation.map(T.MathUtils.degToRad) as [number,number,number])
          })
          for(const t of targets){
            const o=lesson.level.objects.find(o=>o.id===t.objectId)!
            t.motion?.apply(o.controls!.find(c=>c.part===t.part)!.initial)
          }
          scene.updateMatrixWorld(true)
          const box=new T.Box3()
          for(const obj of scene.children)if(obj instanceof T.Group)box.expandByObject(obj,true)
          const focus=box.getCenter(new T.Vector3())
          const camera=new T.PerspectiveCamera(28,820/650,span*.001,span*24)
          const [pitch,yaw]=key==='f2'?[10,11]:key==='f3'?[20,-16]:[56,12]
          const direction=new T.Vector3().setFromSphericalCoords(1,(90-pitch)*Math.PI/180,yaw*Math.PI/180)
          camera.position.copy(focus).add(direction);camera.lookAt(focus)
          const back=camera.quaternion.clone().invert(),p=new T.Vector3()
          let distance=0
          for(const obj of scene.children)if(obj instanceof T.Group)obj.traverseVisible(m=>{
            if(!(m instanceof T.Mesh))return
            const pos=m.geometry.attributes.position
            for(let j=0;j<pos.count;j++){
              p.fromBufferAttribute(pos,j).applyMatrix4(m.matrixWorld).sub(focus).applyQuaternion(back)
              distance=Math.max(distance,p.z+Math.max(Math.abs(p.x)/camera.aspect,Math.abs(p.y))/.216)
            }
          })
          camera.position.copy(focus).addScaledVector(direction,distance)
          gl.render(scene,camera)
          photos.set(key,canvas.toDataURL('image/webp',.94))
        }finally{disposeTrees(resources)}
      }
      signal.throwIfAborted()
      node.src=photos.get(key)!
      node.hidden=false
    }
  }finally{gl.dispose();gl.forceContextLoss()}
}
