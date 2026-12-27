import {Matrix4,Quaternion,Vector3} from 'three'
import {clipProjector} from './clip'
import type {Sim} from '../engine/world'
import type {bindView} from './stage'

type Mark={x:number,y:number,width:number}
// Keep labels off every hit tested surface. On narrow screens, use
// separate columns and route leader lines to the upper/lower margins.
export function labelPositions(marks:Mark[],width:number,height:number){
  const narrow=width<650,half=width/2
  const top=Math.min(...marks.map(m=>m.y)),bottom=Math.max(...marks.map(m=>m.y))
  const boxes:{left:number,top:number,width:number}[]=[]
  return marks.map(m=>{
    const w=Math.min(m.width,(narrow?half:width)-12),west=m.x<half
    const column=west?Math.max(6,Math.min(m.x-w/2,half-w-6)):Math.min(width-6-w,Math.max(m.x-w/2,half+6))
    const place=(x:number,y:number)=>{
      if(x<3||x+w>width-3||y<3||y+20>height-3)return
      if(boxes.some(b=>x<b.left+b.width+4&&x+w+4>b.left&&y<b.top+24&&y+24>b.top))return
      if(marks.some(p=>x<p.x+30&&x+w>p.x-30&&y<p.y+30&&y+20>p.y-30))return
      const box={left:x,top:y,width:w}
      boxes.push(box)
      return box
    }
    if(!narrow){
      const side=place(west?m.x-w-35:m.x+35,m.y-10)??place(west?m.x+35:m.x-w-35,m.y-10)
      if(side)return side
    }
    const upper=m.y<=(top+bottom)/2
    const gap=Math.min(126,height*.15)
    for(let row=0;row<marks.length;row++){
      const a=top-gap-20-row*25,b=bottom+gap+row*25
      const label=place(column,upper?a:b)??place(column,upper?b:a)
      if(label)return label
    }
    for(let y=6;y+23<height;y+=25){
      const label=place(column,y)??place(west?width-w-6:6,y)
      if(label)return label
    }
    // Extremely crowded views still retain the measured markers.
    return null
  })
}

// Only referenced in observe builds. Never add collision drawings to the pick list.
export function debugView(sim:Sim,ui:ReturnType<typeof bindView>,signal:AbortSignal){
  const layer=document.createElement('canvas')
  layer.id='physics-overlay'
  layer.style.cssText='position:fixed;inset:0;pointer-events:none;filter:none'
  const button=document.createElement('button')
  button.textContent='显示碰撞'
  button.style.cssText='position:fixed;left:10px;bottom:8px;width:82px;height:30px;font-size:14px;border-radius:12px'
  layer.hidden=!(ui.hasParts&&new URLSearchParams(location.search).get('parts')==='1')
  if(!layer.hidden)button.textContent='隐藏碰撞'
  button.onclick=()=>{
    layer.hidden=!layer.hidden
    button.textContent=layer.hidden?'显示碰撞':'隐藏碰撞'
    draw()
  }
  document.body.append(layer,button)
  signal.addEventListener('abort',()=>{layer.remove();button.remove()},{once:true})
  if(ui.framing||ui.hasParts){
    // A paused player can resize without rendering. Keep the toggle enabled
    // but discard lines from the old canvas until the next matching frame.
    const clearStale=()=>{
      if(!layer.hidden&&!ui.viewReady())layer.getContext('2d')!.clearRect(0,0,layer.width,layer.height)
    }
    window.addEventListener('resize',clearStale,{signal})
    if(typeof ResizeObserver!=='undefined'){
      const resize=new ResizeObserver(clearStale)
      resize.observe(ui.visualSource!().stage.gl.domElement)
      signal.addEventListener('abort',()=>resize.disconnect(),{once:true})
    }
  }
  function draw(){
    if(layer.hidden)return
    if((ui.framing||ui.hasParts)&&!ui.viewReady()){
      layer.getContext('2d')!.clearRect(0,0,layer.width,layer.height)
      return
    }
    const frame=sim.frames.at(-1)
    if(!frame)return
    const {projection,grab,supports,guide,parts}=ui.observe!()
    const project=clipProjector(new Matrix4().fromArray(projection.matrix),projection)
    if(layer.width!==innerWidth)layer.width=innerWidth
    if(layer.height!==innerHeight)layer.height=innerHeight
    const ctx=layer.getContext('2d')!
    ctx.clearRect(0,0,layer.width,layer.height)
    function dot(pos:Vector3,radius:number,color:string,outline=false){
      const p=project.point(pos)
      if(!p)return
      ctx.beginPath();ctx.arc(...p,radius,0,Math.PI*2)
      ctx.fillStyle=color;ctx.fill()
      if(outline){ctx.lineWidth=2;ctx.strokeStyle='#fff';ctx.stroke()}
    }
    function line(a:Vector3,b:Vector3,color:string,width=1){
      const p=project.line(a,b)
      if(!p)return
      ctx.strokeStyle=color
      ctx.lineWidth=width
      ctx.beginPath()
      ctx.moveTo(...p[0]);ctx.lineTo(...p[1]);ctx.stroke()
    }
    for(const o of frame.objects)if(o.enabled&&o.alive){
      collisionLines(o.colliders,line,o.dragging?'#ff4028':'#113a64ab')
      if(o.worldCom&&o.mass)dot(new Vector3(...o.worldCom),3,'#9128d7')
      if(o.dragging&&supports[o.id]){
        const p=new Vector3(...o.position)
        line(p,p.clone().setY(supports[o.id].y),'#ff6c00',3)
      }
    }
    for(const c of frame.contacts){
      const p=new Vector3(...c.point)
      line(p,new Vector3(...c.normal).multiplyScalar(.36).add(p),'#00da94',3)
    }
    if(guide?.landing)dot(new Vector3(...guide.landing.contact),4,'#ff6c00')
    if(grab)dot(new Vector3(...grab.world),6,'#f03320',true)
    if(parts){
      ctx.save()
      ctx.font='bold 12px system-ui'
      ctx.textBaseline='middle'
      const marks:(Mark&{label:string,color:string})[]=[]
      for(const [id,roles] of Object.entries(parts))for(const [role,p] of Object.entries(roles)){
        if(p.reason==='outside'||p.reason==='stale')continue
        const [x,y]=p.center
        const color=p.locked||!p.visible?'#b6384d':p.highlighted?'#0560cc':p.touch44?'#087860':'#a45205'
        const note=p.locked?'锁定':!p.visible?'遮挡':!p.touch44?'触区风险':''
        const position=(q:number)=>String(Number(q.toFixed(6)))
        const motion=p.controlId?' '+position(p.q!)+' / '+position(p.committed!):''
        const label=id+'/'+role+motion+(note?' · '+note:'')+(p.visible&&p.axisDegraded?' · 轴退化':'')
        ctx.fillStyle=ctx.strokeStyle=color
        ctx.lineWidth=2
        ctx.setLineDash(p.highlighted?[]:[3,3])
        ctx.beginPath();ctx.arc(x,y,22,0,Math.PI*2);ctx.stroke()
        ctx.setLineDash([])
        ctx.beginPath();ctx.arc(x,y,4,0,Math.PI*2);ctx.fill()
        if(p.controlId&&p.pivot){
          const [u,v]=p.pivot
          ctx.beginPath()
          ctx.moveTo(u-6,v);ctx.lineTo(u+6,v)
          ctx.moveTo(u,v-6);ctx.lineTo(u,v+6)
          ctx.stroke()
        }
        if(p.visible&&p.axisDirection){
          const [a,b]=p.axisDirection
          ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+28*a,y+28*b)
          for(const side of [-4,4]){
            ctx.moveTo(x+28*a,y+28*b)
            ctx.lineTo(x+21*a-side*b,y+21*b+side*a)
          }
          ctx.stroke()
        }
        marks.push({x,y,label,color,width:ctx.measureText(label).width+10})
      }
      const boxes=labelPositions(marks,layer.width,layer.height)
      for(const [index,box] of boxes.entries()){
        if(!box)continue
        const {x,y,color}=marks[index]
        const tx=Math.max(box.left,Math.min(x,box.left+box.width)),ty=Math.max(box.top,Math.min(y,box.top+20))
        const length=Math.hypot(tx-x,ty-y)
        ctx.strokeStyle=color;ctx.lineWidth=1.5
        ctx.beginPath();ctx.moveTo(x+22*(tx-x)/length,y+22*(ty-y)/length);ctx.lineTo(tx,ty);ctx.stroke()
      }
      for(const [index,box] of boxes.entries()){
        if(!box)continue
        const {color,label}=marks[index],{left,top,width}=box
        ctx.fillStyle=color;ctx.fillRect(left,top,width,20)
        ctx.fillStyle='white'
        ctx.fillText(label,left+5,top+10,width-10)
      }
      ctx.restore()
    }
  }
  return draw
}

type Colliders=Sim['frames'][number]['objects'][number]['colliders']
export function collisionLines(colliders:Colliders,line:(a:Vector3,b:Vector3,color:string)=>void,color:string){
  for(const c of colliders){
    if(!c.present||!c.position||!c.orientation)continue
    const center=new Vector3(...c.position),q=new Quaternion(...c.orientation)
    if(c.shape==='cylinder'){
      const at=(i:number,s:number)=>{
        const a=i*Math.PI/16
        return new Vector3(Math.sin(a)*c.size[0]/2,s*c.size[1]/2,Math.cos(a)*c.size[2]/2)
          .applyQuaternion(q).add(center)
      }
      for(let i=0;i<32;i++){
        for(const s of [1,-1])line(at(i,s),at(i+1,s),color)
        if(i%4===0)line(at(i,-1),at(i,1),color)
      }
    }else if(c.shape==='ball'){
      for(const dir of ['x','y','z'] as const){
        const arc=(i:number)=>{
          const a=i*Math.PI/16,p=new Vector3(Math.sin(a),Math.cos(a),0)
          if(dir==='x')p.set(0,p.y,p.x)
          if(dir==='y')p.set(p.x,0,p.y)
          return p.multiplyScalar(c.size[0]/2).add(center)
        }
        for(let i=0;i<32;i++)line(arc(i),arc(i+1),color)
      }
    }else{
      const points=Array.from({length:8},(_,i)=>new Vector3(...c.size)
        .multiply(new Vector3(i&1?.5:-.5,i&2?.5:-.5,i&4?.5:-.5)).applyQuaternion(q).add(center))
      points.forEach((p,i)=>{for(const j of [1,2,4])if(!(i&j))line(p,points[i+j],color)})
    }
  }
}
