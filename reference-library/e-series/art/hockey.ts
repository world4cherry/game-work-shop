import * as T from 'three'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

// Printed markings, drilled air holes and end grain are generated locally.
// No decals, shadows or light strips participate in the scoring rules.
function print(width:number,height:number,draw:(c:CanvasRenderingContext2D)=>void) {
  const canvas=document.createElement('canvas')
  canvas.width=width
  canvas.height=height
  draw(canvas.getContext('2d')!)
  const tex=new T.CanvasTexture(canvas)
  tex.colorSpace=T.SRGBColorSpace
  tex.anisotropy=4
  return tex
}

function rink() {
  return print(1024,1024,c=>{
    c.fillStyle='#bdd3d1'
    c.fillRect(0,0,1024,1024)
    c.translate(512,505.5)
    // The near end and the far end are different distances from the beam.
    c.scale(256,1024/3.95)
    function ring(x:number,z:number,r:number,line:number) {
      c.beginPath()
      c.arc(x,z,r,0,2*Math.PI)
      c.lineWidth=line
      c.stroke()
    }
    for(const side of [-1,1]){
      c.save()
      c.scale(1,side)
      const end=side===1?2:1.95
      c.strokeStyle=side===1?'#c34d38':'#11658b'
      c.fillStyle=side===1?'#d6c6ae':'#80bdca'
      c.fillRect(-2,1.72,4,.32)
      c.beginPath()
      c.arc(0,end,.795,0,Math.PI*2)
      c.fill()
      c.lineWidth=.023
      c.stroke()
      c.fillStyle=c.strokeStyle
      c.fillRect(-2,.69,4,.033)
      c.fillRect(-2,1.72,4,.013)
      for(const sign of [-1,1]){
        const x=1.19*sign
        ring(x,1.13,.255,.016)
        ring(x,1.13,.042,.04)
        for(const offset of [-.083,.083]){
          c.fillRect(x+offset,1.13-.3,.014,.09)
          c.fillRect(x+offset,1.13+.21,.014,.09)
        }
        for(let j=0;j<9;j++)c.fillRect(1.88*sign-.058,.15+j*.18,.116,.016)
      }
      c.restore()
    }
    c.strokeStyle='#327581'
    ring(0,0,.48,.025)
    ring(0,0,.435,.009)
    c.fillStyle='#327581'
    c.fillRect(-2,-.014,4,.028)
    for(let x=-22;x<=22;x++)for(let z=-21;z<=22;z++) {
      c.fillStyle='#e4f9ed'
      c.beginPath()
      c.arc(x*.0875,z*.0875+.004,.008,0,Math.PI*2)
      c.fill()
      c.fillStyle='#536e76'
      c.beginPath()
      c.arc(x*.0875,z*.0875,.007,0,Math.PI*2)
      c.fill()
    }
    c.resetTransform()
    for(let i=0;i<4;i++){
      const shade=c.createLinearGradient(0,0,0,40)
      shade.addColorStop(0,'rgba(8,34,46,.36)')
      shade.addColorStop(1,'rgba(8,34,46,0)')
      c.fillStyle=shade
      c.fillRect(0,0,1024,40)
      c.translate(1024,0)
      c.rotate(Math.PI/2)
    }
  })
}

function walnut(){
  return print(512,128,c=>{
    c.fillStyle='#945035'
    c.fillRect(0,0,512,128)
    for(let j=-6;j<148;j++){
      const grain=Math.sin(j*59.8)*.5+.5
      c.strokeStyle=Math.sin(j*67.32)>0?'rgba(255,179,100,.23)':'rgba(52,20,10,.33)'
      c.lineWidth=.35+grain*1.6
      c.beginPath()
      for(let x=0;x<520;x+=4) {
        const z=j+Math.sin(x*.029+j*.12)*1.2+Math.cos(x*.009+j*.08)*4
        c.lineTo(x,z+Math.sin(x*.53+j*.7)*.21)
      }
      c.stroke()
    }
  })
}

function mesh(parent:T.Object3D,geometry:T.BufferGeometry,m:T.Material,x:number,y:number,z:number) {
  const node=new T.Mesh(geometry,m)
  node.position.set(x,y,z)
  node.castShadow=!m.transparent
  node.receiveShadow=true
  parent.add(node)
  return node
}
function box(parent:T.Object3D,m:T.Material,w:number,h:number,d:number,x:number,y:number,z:number,r=.012) {
  return mesh(parent,new RoundedBoxGeometry(w,h,d,2,r),m,x,y,z)
}
function disc(parent:T.Object3D,m:T.Material,r:number,h:number,y:number,x=0,z=0){
  return mesh(parent,new T.CylinderGeometry(r,r,h,48),m,x,y,z)
}
function ring(parent:T.Object3D,m:T.Material,r:number,width:number,y:number){
  return mesh(parent,new T.TorusGeometry(r,width,8,64).rotateX(-Math.PI/2),m,0,y,0)
}
function turn(parent:T.Object3D,m:T.Material,profile:[number,number][]){
  const path=profile.map(([r,y])=>new T.Vector2(r,y))
  return mesh(parent,new T.LatheGeometry(path,64),m,0,0,0)
}
const paint=(color:number,roughness=.38,metalness=.04)=>new T.MeshStandardMaterial({color,roughness,metalness})

/** The rigid bodies keep their original transforms, owners and collision shapes. */
export function hockey(scene:T.Scene,bodies:Map<string,T.Group>,round:number) {
  const get=(id:string)=>bodies.get(id)!
  // Suppress the simple author-kit solids only in the application. Keep them
  // attached so the standard scene disposal path frees their resources.
  for(const body of bodies.values())for(const child of body.children)child.visible=false
  const rail=paint(0x123450),vinyl=paint(0x132230,.65),nickel=paint(0xaac4c9,.29,.83)
  const amber=paint(0xffa717),carbon=paint(0x232d36),rim=paint(0xe7e1c3)
  const wood=new T.MeshStandardMaterial({map:walnut(),roughness:.47})
  const goalLight=new T.MeshBasicMaterial({color:0x57dbff})
  const ice=new T.MeshStandardMaterial({map:rink(),roughness:.48})
  const floor=get('floor')
  box(scene,rail,4.26,.4,4.22,0,-.281,.032,.068)
  box(scene,vinyl,4.14,.063,4.11,0,-.48,.032,.03)
  box(floor,rim,4,.137,3.95,0,-.0015,0)
  mesh(floor,new T.PlaneGeometry(4,3.95).rotateX(-Math.PI/2),ice,0,.07,0)

  // The near and far rails are sealed with dark rubber. The outside only
  // carries the walnut veneer, leaving the playable face exactly at ±2 m.
  for(const sign of [-1,1]){
    const side=get(sign<0?'wallA':'wallB'),end=get(sign<0?'farA':'farB')
    box(side,rail,.1,.55,4.1,0,0,0)
    box(side,wood,4.22,.662,.09,sign*.09,-.17,0,.024).rotation.y=Math.PI/2
    box(side,nickel,.055,.023,4.15,sign*.083,.179,0,.009)
    box(side,vinyl,.157,.099,4.2,sign*.029,.227,0,.034)
    for(const half of [-1,1]){
      box(side,half===1?rim:goalLight,.034,.01,1.55,sign*.029,.278,half*1.025,.005)
      for(const pos of [.13,1.94])disc(side,nickel,.025,.008,.277,sign*.029,half*pos)
    }
    box(end,rail,1.2,.6,.1,0,0,0)
    box(end,vinyl,1.207,.09,.148,0,.257,-.024,.025)
    box(end,wood,1.2,.585,.082,0,-.081,-.084,.021)
    box(end,goalLight,.857,.012,.031,0,.304,-.024,.005)
  }
  const near=get('near')
  box(near,rail,4,.55,.1,0,0,0)
  box(near,wood,4,.705,.081,0,-.155,.082,.024)
  box(near,nickel,3.99,.023,.06,0,.179,.089,.009)
  box(near,vinyl,4,.09,.158,0,.231,.029,.027)
  box(near,rim,3.36,.01,.03,0,.277,.029,.005)

  const beam=get('beam')
  const acrylic=new T.MeshStandardMaterial({
    color:0x83dff7,transparent:true,opacity:.21,roughness:.19,depthWrite:false
  })
  box(beam,acrylic,4,.12,.09,0,0,0)
  for(const s of [-1,1]){
    box(beam,nickel,4,.009,.009,0,.056,s*.041,.004)
    box(beam,rail,.1,.126,.111,s*1.95,.002,0)
  }
  const post=get('post')
  disc(post,carbon,.21,.32,0)
  disc(post,amber,.211,.18,.016)
  ring(post,nickel,.18,.013,.155)
  disc(post,amber,.157,.013,.158)
  disc(post,carbon,.1,.015,.164)
  disc(post,nickel,.041,.015,.171)
  const block=bodies.get('block')
  if(block){
    box(block,carbon,.88,.3,.25,0,0,0,.025)
    box(block,amber,.881,.133,.251,0,.008,0,.023)
    for(let n=-2;n<=2;n++){
      const stripe=box(block,amber,.081,.008,.173,n*.143,.151,0,.004)
      stripe.rotation.y=-.48
    }
  }

  // The drop is real. The rack stays open so the disk remains visible after scoring.
  const tray=get('tray'),end=get('end')
  box(tray,rail,1.6,.12,.96,0,0,0)
  for(let n=-6;n<=6;n++)box(tray,vinyl,.06,.012,.804,n*.118,.056,0,.006)
  for(const name of ['trayA','trayB']){
    const side=get(name)
    box(side,rail,.1,.86,.815,0,0,0,.02)
    box(side,goalLight,.044,.01,.71,0,.432,0,.005)
  }
  box(end,vinyl,1.6,.86,.1,0,0,0,.022)
  box(end,rail,1.58,.149,.183,0,.359,-.042,.035)
  const lamps=Array.from({length:3},(_,i)=>{
    const light=new T.MeshBasicMaterial()
    box(end,light,.32,.015,.087,(i-1)*.421,.435,-.042,.007)
    return light
  })

  const hand=get('hand'),resin=paint(0xe44f18,.24),red=paint(0x992511,.39)
  turn(hand,resin,[[0,-.15],[.199,-.15],[.219,-.141],[.225,-.128],[.225,-.085],
    [.215,-.066],[.14,-.06],[.113,-.051],[.095,-.024],[.09,.006],[.088,.078],
    [.102,.099],[.105,.123],[.094,.141],[.078,.15],[0,.15]])
  ring(hand,red,.195,.01,-.063)
  ring(hand,rim,.207,.006,-.066)
  for(const y of [.01,.031,.052,.073])ring(hand,red,.087,.004,y)
  disc(hand,red,.073,.005,.15)
  ring(hand,resin,.057,.005,.154)
  const puck=get('puck'),blue=paint(0x0b234e,.3),aqua=paint(0x00bde0,.21)
  turn(puck,blue,[[0,-.04],[.125,-.04],[.14,-.028],[.14,.029],[.129,.04],[0,.04]])
  ring(puck,aqua,.107,.015,.034)
  disc(puck,rail,.065,.004,.04)
  box(puck,rim,.017,.004,.045,0,.043,-.045,.002)
  let elapsed=0
  function update(dt:number,scored:boolean){
    elapsed=scored?elapsed+dt:0
    goalLight.color.setHex(scored?0x40ffc2:0x57dbff)
    if(scored)goalLight.color.lerp(white,.55*Math.exp(-elapsed*4))
    for(const [i,lamp] of lamps.entries()){
      lamp.color.setHex(i<round-1+Number(scored)?0x40ffc2:i===round-1?0xffaf34:0x47667a)
    }
  }
  const white=new T.Color(0xffffff)
  update(0,false)
  return {update}
}
