import * as T from 'three'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'

const tau=2*Math.PI
const polar=(index:number,radius:number)=>{
  const angle=(index-1)*tau/8
  return new T.Vector2(radius*Math.sin(angle),-radius*Math.cos(angle))
}

function print(size:number,draw:(c:CanvasRenderingContext2D)=>void){
  const tile=document.createElement('canvas')
  tile.width=tile.height=size
  draw(tile.getContext('2d')!)
  const texture=new T.CanvasTexture(tile)
  texture.colorSpace=T.SRGBColorSpace
  texture.anisotropy=4
  return texture
}

// The veneer, wiring and badges are visual only. No part of the wood grain
// depends on the puzzle seed or advances the workshop's simulation.
function walnut(){
  return print(1024,c=>{
    let noise=31
    const sample=()=>((noise=Math.imul(1664525,noise)+1013904223>>>0)/4294967296)
    const finish=c.createRadialGradient(550,440,60,512,512,565)
    finish.addColorStop(0,'#a6613a')
    finish.addColorStop(.63,'#854427')
    finish.addColorStop(1,'#51291d')
    c.fillStyle=finish
    c.fillRect(0,0,1024,1024)
    c.translate(512,512)
    c.rotate(-.24)
    for(let i=-780;i<780;i++){
      c.lineWidth=.25+sample()*2.3
      c.strokeStyle=sample()>.32?'rgba(50,16,2,.17)':'rgba(255,197,108,.11)'
      c.beginPath()
      for(let x=-780;x<=780;x+=12){
        const grain=12*Math.sin(i*.016+x*.005)+8*Math.cos(i*.031-x*.009)
        const knot=Math.exp(-(((x+240)/135)**2+((i+200)/80)**2))
        c.lineTo(x,i+grain+65*knot+sample()*1.8)
      }
      c.stroke()
    }
  })
}

function badge(index:number){
  return print(128,c=>{
    c.fillStyle=index===1||index===5?'#813417':'#133439'
    c.fillRect(0,0,128,128)
    c.textAlign='center'
    c.textBaseline='middle'
    c.font='bold 94px Georgia, serif'
    c.fillStyle='#fff3cd'
    c.fillText(String(index),64,70)
  })
}

function glow(){
  return print(128,c=>{
    const ramp=c.createRadialGradient(64,64,0,64,64,63)
    ramp.addColorStop(0,'rgba(255,247,177,1)')
    ramp.addColorStop(.23,'rgba(255,206,87,.53)')
    ramp.addColorStop(.63,'rgba(255,147,26,.12)')
    ramp.addColorStop(1,'rgba(240,75,2,0)')
    c.fillStyle=ramp
    c.fillRect(0,0,128,128)
  })
}

const surface=(color:number,metalness=.65,roughness=.34)=>
  new T.MeshStandardMaterial({color,metalness,roughness})

function mesh(parent:T.Object3D,shape:T.BufferGeometry,mat:T.Material,x:number,y:number,z:number){
  const item=new T.Mesh(shape,mat)
  item.position.set(x,y,z)
  item.receiveShadow=true
  parent.add(item)
  return item
}

function disc(parent:T.Object3D,mat:T.Material,r:number,h:number,x:number,y:number,z:number){
  return mesh(parent,new T.CylinderGeometry(r,r,h,48),mat,x,y,z)
}

function bezel(parent:T.Object3D,mat:T.Material,r:number,tube:number,x:number,y:number,z:number){
  return mesh(parent,new T.TorusGeometry(r,tube,10,72).rotateX(-Math.PI/2),mat,x,y,z)
}

// One mesh per circuit. Each trace stops at a glass bezel and runs under the
// rim of the switch plate. The two dashed runs leave the lock face clear.
function circuit(parent:T.Object3D,slot:number,center:T.Vector2){
  const traces:T.BufferGeometry[]=[]
  function strip(a:T.Vector2,b:T.Vector2,width:number){
    const d=b.clone().sub(a)
    const mid=a.clone().lerp(b,.5)
    traces.push(new T.BoxGeometry(width,.001,d.length())
      .rotateY(Math.atan2(d.x,d.y)).translate(mid.x,0,mid.y))
  }
  for(const lamp of [slot-1,slot]){
    const delta=polar(lamp,.208).sub(center)
    const end=1-.016/delta.length()
    strip(center.clone().addScaledVector(delta,.043/delta.length()),center.clone().addScaledVector(delta,end),.0042)
  }
  const cross=slot===1||slot===5
  if(cross){
    const path=[[-.0773,-.141],[-.0773,-.125],[-.047,-.109],[.038,-.109],[.09,-.067],
      [.109,-.015],[.108,.045],[.099,.084],[.137,.137]].map(([x,z])=>new T.Vector2(x,z).multiplyScalar(slot===1?1:-1))
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i]
      const steps=Math.max(1,Math.round(a.distanceTo(b)/.014))
      for(let n=0;n<steps;n++)strip(a.clone().lerp(b,(n+.1)/steps),a.clone().lerp(b,(n+.83)/steps),.0043)
    }
  }
  const mat=surface(cross?0xf58d43:0xf2ce89,.38)
  mesh(parent,mergeGeometries(traces)!,mat,0,.0824,0)
  for(const shape of traces)shape.dispose()
  return mat
}

function lock(parent:T.Object3D,gold:T.Material,bronze:T.Material,ink:T.Material){
  const latch=new T.Group()
  parent.add(latch)
  const face=surface(0x11454b,.47,.28)
  disc(parent,ink,.078,.006,0,.086,0)
  bezel(parent,gold,.079,.002,0,.09,0)
  disc(parent,face,.073,.006,0,.091,0)
  bezel(parent,bronze,.060,.002,0,.094,0)
  const notches=[]
  for(let i=0;i<32;i++){
    const angle=i*tau/32
    notches.push(new T.BoxGeometry(i%4===0?.004:.0014,.001,i%4===0?.011:.005)
      .translate(0,.0945,-.0665).rotateY(angle))
  }
  mesh(parent,mergeGeometries(notches)!,gold,0,0,0)
  for(const part of notches)part.dispose()
  const bolts=[-1,1].map(side=>mesh(parent,new RoundedBoxGeometry(.046,.011,.017,2,.003),gold,side*.048,.098,0))
  disc(latch,bronze,.048,.009,0,.101,0)
  disc(latch,gold,.043,.007,0,.106,0)
  bezel(latch,bronze,.034,.0015,0,.109,0)
  disc(latch,ink,.011,.001,0,.110,-.006)
  mesh(latch,new T.BoxGeometry(.009,.001,.02),ink,0,.11,.009)
  const light=surface(0x6bb8ac,.26)
  bezel(parent,light,.054,.0022,0,.095,0)
  return (age:number)=>{
    const slide=T.MathUtils.smoothstep(age,.23,.68)
    latch.rotation.y=-Math.PI/2*T.MathUtils.smoothstep(age,0,.4)
    latch.position.y=.007*T.MathUtils.smoothstep(age,.45,.78)
    bolts[0].position.x=-.048+.022*slide
    bolts[1].position.x=.048-.022*slide
    light.emissive.setHex(0x41ffd0).multiplyScalar(slide)
  }
}

export function lights(scene:T.Scene,bodies:Map<string,T.Group>,instances:Map<string,T.Object3D>){
  const root=new T.Group()
  root.name='lamp-cabinet'
  scene.add(root)
  const gold=surface(0xeeb66b,.7,.26),bronze=surface(0x9f622c),ink=surface(0x192a32,.46)
  const brass=surface(0xffdb8a,.59,.24)
  const wood=new T.MeshStandardMaterial({map:walnut(),roughness:.52})
  mesh(root,new T.CircleGeometry(.274,144).rotateX(-Math.PI/2),wood,0,.0804,0)
  bezel(root,gold,.278,.0025,0,.081,0)
  bezel(root,bronze,.289,.003,0,.074,0)
  bezel(root,gold,.288,.002,0,.044,0)
  bezel(root,bronze,.288,.002,0,.013,0)
  const reveal=lock(root,gold,bronze,ink)
  const bloom=glow()
  const fixtures=Array.from({length:8},(_,k)=>{
    const i=k+1,id='s'+i
    const plate=bodies.get(id)!
    // Covers are drawn before the first physics render sets the body pose.
    plate.rotation.set(-Math.PI/2,-Math.PI/2,0)
    const center=new T.Vector2(plate.position.x,plate.position.z)
    const trace=circuit(root,i,center)
    const pedestal=surface(0xb58856,.69)
    bezel(root,pedestal,.046,.0023,center.x,.083,center.y)
    const marker=polar(i-.5,.261)
    const serial=new T.MeshStandardMaterial({map:badge(i),roughness:.48})
    const position=marker.y
    disc(root,bronze,.0152,.003,marker.x,.082,position)
    bezel(root,gold,.0143,.0013,marker.x,.084,position)
    mesh(root,new T.CircleGeometry(.0136,36).rotateX(-Math.PI/2),serial,marker.x,.0841,position)
    // Retain the original rocker geometry, pivot, travel and hit surface.
    const plastic:T.MeshStandardMaterial[]=[]
    instances.get(id)?.getObjectByName('switcher_01_obj_00')?.traverse(node=>{
      if(node instanceof T.Mesh)for(const m of [node.material].flat()){
        if(m instanceof T.MeshStandardMaterial)plastic.push(m)
      }
    })
    const goal=[1,2,3,7].includes(i)
    const {x,y:z}=polar(i,.208)
    disc(root,ink,.018,.008,x,.086,z)
    bezel(root,goal?brass:bronze,.0168,.0019,x,.090,z)
    if(goal)bezel(root,brass,.0116,.0012,x,.090,z)
    const lens=surface(0x18323c,.12,.18)
    const dome=mesh(root,new T.SphereGeometry(.0096,24,12),lens,x,.0896,z)
    dome.scale.y=.68
    const aura=new T.MeshBasicMaterial({map:bloom,transparent:true,opacity:0,depthWrite:false,
      blending:T.AdditiveBlending,toneMapped:false})
    mesh(root,new T.PlaneGeometry(.083,.083).rotateX(-Math.PI/2),aura,x,.0965,z)
    return {i,trace,pedestal,plastic,lens,aura,active:0,lit:0}
  })
  let age=0
  function update(dt:number,values:Readonly<Record<string,boolean|number>>,won:boolean){
    age=won?age+dt:0
    reveal(age)
    for(const slot of fixtures){
      const {i,trace,pedestal,lens,aura,plastic}=slot
      const on=!!values['lamp'+i]
      slot.active=values['active'+i]?1:Math.max(0,slot.active-dt*4)
      slot.lit=on?1:Math.max(0,slot.lit-dt*10)
      for(const mat of plastic)mat.color.setHex(values['switch'+i]?0x20908a:0x625850)
      trace.emissive.setHex(0xff8922).multiplyScalar(.12+slot.active*1.8)
      pedestal.emissive.setHex(0xff9b2e).multiplyScalar(slot.active*.95)
      lens.color.setHex(on?0xffe28b:0x18323c)
      lens.emissive.setHex(0xffbc22).multiplyScalar(slot.lit*1.3)
      aura.opacity=slot.lit*(won?.96:.73)
    }
  }
  update(0,{},false)
  return {update}
}
