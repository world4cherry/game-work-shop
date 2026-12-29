import * as T from 'three'
import { Parts } from './rig-geometry'
import { boxFinish, machineryFinish, side, roof, door, rear, enamel, chevrons, craneId, rating, vent, glass } from './rig-paint'

const signs=[-1,1]
const rubber=0x20282e, iron=0x46525b, steel=0x88959d, zinc=0xd6d9d2, safety=0xffba18
const alloy=()=>new T.MeshStandardMaterial({vertexColors:true,metalness:.61,roughness:.42})

/** Twenty-foot dry box. All fittings lie inside the 2.44 × 2.59 × 6.06 m envelope. */
export function container(code:string,color:number) {
  const root=new T.Group()
  root.name='ISO 22G1 · '+code
  const coat=new Parts(), hardware=new Parts()
  const edge=new T.Color(color).multiplyScalar(.71).getHex()
  const seam=new T.Color(color).multiplyScalar(.38).getHex()
  coat.box(seam,0,0,0,2.318,2.442,5.856)
  coat.panel([0,1.237,0],[0,0,-5.74],[-2.292,0,0],roof,18,.024)
  coat.panel([0,0,-2.934],[-2.146,0,0],[0,2.322,0],rear,8,.042)
  for(let i=0;i<14;i++)hardware.box(iron,0,-1.242,-2.68+i*.41,2.32,.075,.063)
  for(const s of signs){
    coat.panel([1.163*s,0,0],[0,0,-5.734*s],[0,2.36,0],side,22,.041)
    for(const t of signs){
      coat.box(edge,1.17*s,t*1.212,0,.091,.145,5.704)
      coat.box(color,1.203*s,t*1.255,0,.023,.034,5.7)
      coat.box(edge,0,1.217*s,2.947*t,2.12,.136,.132)
      coat.box(color,0,1.27*s,2.99*t,2.12,.024,.044)
      coat.box(edge,1.148*s,0,2.929*t,.136,2.342,.167)
      coat.box(color,1.206*s,0,3.005*t,.018,2.342,.023)
      for(const r of signs){
        const x=s*1.135,y=r*1.2315,z=t*2.94
        hardware.box(rubber,x,y,z,.157,.114,.167)
        coat.socket(edge,[x,y,3.03*t],[.17*t,0,0],[0,.127,0],.5,.46)
        coat.socket(edge,[1.22*s,y,z],[0,0,-.18*s],[0,.127,0],.58,.46)
        coat.socket(edge,[x,1.295*r,z],[.17,0,0],[0,0,-.18*r],.4,.66)
      }
    }
    // Fork pockets and keeper plates set into the bottom side rail.
    for(const z of [-1.025,1.025]){
      hardware.box(iron,1.214*s,-1.21,z,.008,.133,.397)
      hardware.box(rubber,1.219*s,-1.21,z,.002,.09,.35)
    }
    const left=door[0]+(s>0?244:0)
    coat.panel([s*.534,0,2.935],[1.042,0,0],[0,2.302,0],[left,door[1],244,door[3]],5,.024,true)
    coat.box(seam,s*.534,-.003,2.932,1.047,2.31,.004)
    for(const x of [.04,1.028])coat.box(edge,x*s,0,2.966,.047,2.304,.043)
    for(const y of [-.955,-.407,.347,.978]){
      hardware.box(steel,1.053*s,y,2.995,.176,.085,.023)
      hardware.rod(zinc,[1.094*s,y-.072,3.005],[1.094*s,y+.072,3.005],.022)
      hardware.rod(iron,[.992*s,y,3.004],[.992*s,y,3.016],.014,true)
    }
    for(const u of [.132,.937]){
      const x=u*s
      hardware.rod(zinc,[x,-1.183,2.997],[x,1.183,2.997],.018)
      for(const t of signs){
        hardware.box(iron,x,t*1.146,2.991,.115,.062,.052)
        hardware.box(steel,x,t*1.121,3.01,.052,.085,.039)
      }
      for(const y of [-1.008,-.24,.348,.994]){
        hardware.box(steel,x,y,2.983,.089,.068,.055)
        hardware.box(zinc,x,y,3.009,.045,.069,.027)
      }
      const inner=u<.5, run=(inner?1:-1)*s, y=inner?-.644:-.691
      hardware.box(steel,x,y,3.002,.052,.094,.04)
      hardware.box(zinc,x+.158*run,y,3.018,.318,.035,.02)
      hardware.box(iron,x+.247*run,y,3.003,.055,.113,.054)
    }
  }
  hardware.box(rubber,0,0,2.985,.027,2.31,.034)
  hardware.box(safety,.375,-.71,3.017,.033,.097,.023)
  coat.finish(root,boxFinish(code,color))
  hardware.finish(root,alloy())
  return root
}

const gold=0xf5ab20, amber=0xd97d0b, shade=0x885021, white=0xffffff
type Finish=T.MeshStandardMaterial

function tower(parent:T.Group,paint:Finish,metal:Finish) {
  const frame=new Parts(), kit=new Parts()
  for(const s of signs){
    const x=s*9.3
    // Sill beam and knee braces carry the travelling load down to two bogies.
    frame.box(amber,x,1.126,0,.51,.36,7.6,enamel)
    frame.box(gold,x,1.345,0,.61,.086,7.6)
    frame.box(shade,x,.927,0,.59,.063,7.6)
    for(const t of signs){
      const z=t*3.8
      for(const dz of [-.64,.64]){
        const a=z+dz
        kit.rod(iron,[x-.23,.301,a],[x+.23,.301,a],.316)
        kit.rod(steel,[x-.263,.301,a],[x+.263,.301,a],.224)
        kit.rod(rubber,[x-.308,.301,a],[x+.308,.301,a],.14)
        kit.rod(zinc,[x-.328,.301,a],[x+.328,.301,a],.09,true)
      }
      frame.box(amber,x,.717,z,.82,.316,2.084,enamel)
      frame.box(gold,x,.893,z,.844,.055,2.123)
      frame.box(shade,x,.547,z,.835,.063,2.114)
      kit.box(rubber,x,.617,z+1.093*t,.49,.236,.116)
      frame.box(white,x,.732,z+1.05*t,.773,.275,.026,chevrons)
      for(const v of signs){
        frame.box(white,x+.415*v,.715,z,.026,.297,2.06,chevrons)
        kit.box(iron,x+.334*v,.404,z,.108,.427,.572)
      }
      frame.box(gold,x,1.285,z,.73,.704,.842,enamel)
      frame.box(shade,x,1.665,z,.767,.077,.894)
      for(const v of signs)for(const u of signs){
        const b=x+v*.32,c=z+u*.375
        kit.rod(steel,[b,1.698,c],[b,1.761,c],.041,true)
      }
      frame.box(gold,x,5.599,z,.479,7.792,.562,enamel)
      for(const u of signs){
        frame.box(amber,x,5.599,z+.283*u,.531,7.79,.044)
        frame.box(gold,x,5.599,z+.309*u,.518,7.79,.017,enamel)
      }
      for(const y of [2.65,7.607,9.396]){
        frame.box(shade,x,y-.03,z,.555,.038,.679)
        frame.box(gold,x,y+.028,z,.588,.079,.695)
      }
      frame.box(white,x,2.152,z+.324*t,.49,.752,.025,chevrons)
      frame.beam(amber,[x,7.142,z],[x,9.504,1.668*t],.338,.31,enamel)
      frame.beam(gold,[x,8.02,z],[7.821*s,9.637,z],.277,.428,enamel)
      frame.beam(gold,[x,1.371,z-1.473*t],[x,3.08,z],.211,.302,enamel)
      frame.box(gold,x,9.41,z,.728,.24,.827,enamel)
    }
  }
  // Ladder, external service platform, guardrails and power cabinets.
  for(const x of [-9.58,-9.02])kit.box(steel,x,5.167,4.293,.055,9.885,.063)
  for(let i=0;i<31;i++)kit.box(zinc,-9.3,.41+.31*i,4.293,.575,.036,.043)
  for(const y of [.479,2.657,5.065,7.583,9.438])for(const x of [-9.52,-9.08])
    kit.box(iron,x,y,4.153,.063,.099,.301)
  // Safety cage starts above the access step.
  for(const y of [2.652,3.75,4.848,5.946,7.044,8.142,9.24]){
    for(const s of signs){
      const x=-9.3+s*.328
      kit.box(steel,x,y,4.474,.038,.035,.412)
      kit.beam(steel,[x,y,4.681],[-9.3+s*.184,y,4.882],.036)
    }
    kit.box(steel,-9.3,y,4.88,.38,.037,.039)
  }
  for(const s of signs)kit.box(steel,-9.3+s*.184,5.946,4.882,.031,6.593,.038)
  frame.box(amber,-9.343,5.691,0,.252,.286,7.392,enamel)
  for(const z of [-2.522,-.922,1.695])frame.beam(amber,[-9.32,5.691,z],[-10.59,6.94,z],.135)
  frame.box(amber,-9.966,6.948,-.441,1.784,.204,6.112,enamel)
  kit.box(steel,-9.966,7.067,-.441,1.767,.061,6.101)
  for(let i=0;i<7;i++)kit.box(gold,-10.81,7.544,-3.419+i,.046,.917,.046)
  for(const y of [7.566,7.982])kit.box(gold,-10.81,y,-.419,.048,.048,6.05)
  for(const z of [-2.382,-1.11,.177]){
    kit.box(steel,-9.747,7.862,z,1.048,1.501,1.204)
    kit.box(zinc,-9.747,8.655,z,1.125,.109,1.282)
    frame.box(white,-10.278,8.101,z,.031,.49,.962,vent)
    frame.box(white,-9.218,8.105,z,.036,.436,.951,vent)
    kit.box(zinc,-9.216,7.594,z-.362,.028,.314,.04)
    kit.box(iron,-10.282,7.55,z+.405,.064,.191,.058)
  }
  frame.box(white,-9.734,7.613,.792,.724,.25,.036,vent)
  frame.box(white,-9.741,8.147,.793,.647,.161,.036,craneId)
  frame.finish(parent,paint)
  kit.finish(parent,metal)
}

function bridge(parent:T.Group,paint:Finish,metal:Finish) {
  const frame=new Parts(), kit=new Parts()
  for(const s of signs){
    const z=s*3.8
    frame.box(gold,0,9.959,z,19.739,.827,.582,enamel)
    frame.box(shade,0,9.559,z,19.814,.089,.698)
    frame.box(gold,0,9.62,z,19.815,.074,.699)
    frame.box(amber,0,10.365,z,19.823,.078,.714)
    frame.box(gold,0,10.425,z,19.836,.068,.721)
    // Rail seats on the inboard webs keep the trolley behind the front fascia.
    frame.box(amber,0,9.717,z-.466*s,18.936,.156,.476,enamel)
    kit.box(iron,0,9.834,z-.52*s,18.967,.14,.134)
    kit.box(steel,0,9.91,z-.52*s,18.967,.036,.161)
    for(const x of [-9.38,-8.048,-6.767,-3.482,-1.746,0,1.746,3.482,6.767,8.048,9.38]){
      frame.box(amber,x,10.008,z,.086,.714,.693)
      for(const y of [9.762,10.224])kit.rod(iron,[x,y,z+.335*s],[x,y,z+.369*s],.026,true)
    }
    frame.box(white,-5.124*s,10.008,z+.304*s,2.775,.683,.04,craneId)
    frame.box(white,5.124*s,10.008,z+.304*s,2.473,.665,.04,rating)
    for(const t of signs){
      frame.box(white,t*8.71,10,z+.305*s,1.225,.648,.04,chevrons)
      kit.box(rubber,t*8.867,10.061,z-.54*s,.329,.429,.33)
      kit.box(iron,t*7.991,9.395,z,.461,.217,.426)
      kit.box(0xfff4cf,t*7.991,9.284,z,.408,.038,.393)
    }
    frame.box(gold,9.3*s,9.907,0,.643,.732,7.009,enamel)
    frame.box(amber,9.3*s,9.557,0,.717,.106,7.031)
    frame.box(gold,9.3*s,10.332,0,.716,.143,7.034)
  }
  kit.box(iron,0,9.927,-4.471,19.711,.127,.877)
  for(let i=0;i<18;i++)kit.box(gold,-9.676+1.138*i,10.408,-4.831,.046,.876,.046)
  for(const y of [10.382,10.803])kit.box(gold,0,y,-4.831,19.415,.045,.045)
  frame.finish(parent,paint)
  kit.finish(parent,metal)
}

function carriage(parent:T.Group,paint:Finish,metal:Finish) {
  const frame=new Parts(), kit=new Parts()
  for(const s of signs){
    frame.box(amber,s*1.158,9.694,0,.279,.504,5.846,enamel)
    frame.box(gold,s*1.158,9.444,0,.311,.072,5.885)
    frame.box(gold,0,10.174,s*2.981,2.932,.419,.386,enamel)
    frame.box(white,0,10.208,s*3.178,1.171,.335,.029,chevrons)
    // Winch drums, end flanges, wire grooves and electric reduction motors.
    const x=s*.731
    kit.rod(iron,[x,9.733,-2.104],[x,9.733,2.104],.243)
    for(const z of [-2.011,-1.23,1.23,2.011])kit.rod(steel,[x,9.733,z-.061],[x,9.733,z+.061],.283)
    for(const t of signs){
      kit.rod(iron,[1.144*t,10.136,3.179*s],[1.144*t,10.136,3.38*s],.218)
      kit.box(steel,1.144*t,10.165,3.159*s,.325,.339,.19)
      for(let i=0;i<8;i++){
        const z=t*(1.294+i*.085)
        kit.rod(steel,[x,9.733,z],[x,9.733,z+.05*t],.256)
      }
    }
    kit.box(iron,x,9.78,-2.467,.67,.652,.688)
    kit.rod(steel,[x,9.776,2.074],[x,9.776,2.866],.333)
    for(let i=0;i<6;i++)kit.rod(iron,[x,9.776,2.21+.088*i],[x,9.776,2.248+.088*i],.35)
    frame.box(amber,0,9.526,s*2.528,2.841,.327,.646,enamel)
    for(const t of signs)kit.box(iron,x,9.414,1.652*t,.622,.175,.337)
    for(const z of [-2.68,-1.353,0,1.353,2.68])kit.box(gold,1.374*s,10.458,z,.045,.85,.045)
    for(const y of [10.385,10.828])kit.box(gold,1.374*s,y,0,.046,.046,5.469)
  }
  frame.box(gold,0,10.128,0,2.906,.177,5.767,enamel)
  // Rear ballast pack and inspection cover.
  for(let i=0;i<3;i++)kit.box(iron,0,10.305+i*.159,-1.873,2.234,.14,1.147)
  frame.box(gold,0,10.445,.963,1.907,.475,2.18,enamel)
  frame.box(white,0,10.451,2.06,1.497,.337,.043,vent)
  // Side-slung operator cabin. Dark, sloping glazing above a steel kick plate.
  const cx=1.392
  frame.box(gold,cx,9.369,1.327,.907,.125,1.606,enamel)
  frame.box(amber,cx,8.123,1.23,.851,.214,1.331,enamel)
  frame.box(gold,cx,8.298,1.224,.864,.16,1.369)
  kit.box(0x244054,cx,8.843,1.197,.787,.951,1.296)
  frame.quad(white,[.999,8.353,1.868],[1.786,8.353,1.868],[1.786,9.309,2.081],[.999,9.309,2.081],glass)
  for(const s of signs){
    const x=cx+s*.404
    frame.box(gold,x,8.844,.549,.061,1.015,.078)
    frame.box(amber,x,8.844,1.237,.062,1.015,.058)
    frame.beam(gold,[x,8.353,1.868],[x,9.309,2.081],.061)
    const back=s>0?1.835:1.868,front=s>0?1.868:1.835
    kit.quad(0x244054,[x,8.353,front],[x,8.353,back],[x,9.309,s>0?1.835:2.081],[x,9.309,s>0?2.081:1.835])
  }
  kit.beam(rubber,[1.392,8.366,1.897],[1.684,9.038,2.048],.018)
  frame.finish(parent,paint)
  kit.finish(parent,metal)
}

function spreader(parent:T.Group,paint:Finish,metal:Finish) {
  const frame=new Parts(),kit=new Parts(),lamps=new Parts()
  for(const s of signs){
    frame.box(amber,.777*s,.252,0,.283,.304,5.695,enamel)
    frame.box(gold,.777*s,.418,0,.317,.057,5.764)
    frame.box(shade,.777*s,.091,0,.319,.048,5.789)
    frame.box(gold,0,.261,2.878*s,2.566,.371,.347,enamel)
    frame.box(white,0,.262,3.061*s,1.833,.28,.036,chevrons)
    kit.box(iron,0,.457,2.878*s,2.388,.064,.424)
    frame.box(amber,0,.279,.424*s,1.622,.26,.189,enamel)
    for(const t of signs){
      const x=.731*s,z=1.65*t
      // The two strands feed either side of a running sheave.
      kit.rod(steel,[x,.573,z-.085],[x,.573,z+.085],.185)
      for(const u of signs){
        kit.rod(iron,[x,.573,z+.078*u],[x,.573,z+.093*u],.204)
        frame.box(amber,x,.522,z+.119*u,.281,.352,.063,enamel)
        kit.rod(zinc,[x,.573,z+.15*u],[x,.573,z+.181*u],.069,true)
      }
      frame.box(gold,1.135*s,.262,2.94*t,.304,.494,.342,enamel)
      kit.box(iron,1.135*s,.042,2.94*t,.247,.084,.28)
      kit.box(iron,1.135*s,.255,3.119*t,.214,.252,.042)
      kit.box(iron,1.135*s,.527,2.94*t,.299,.058,.307)
      lamps.box(white,1.135*s,.26,3.152*t,.151,.193,.029)
      // Repeat the lock indication on the upper face for the top camera.
      lamps.box(white,.773*s,.503,2.878*t,.347,.033,.157)
      frame.beam(amber,[x,.219,2.241*t],[1.087*s,.219,2.824*t],.119,.133,enamel)
      kit.rod(steel,[x,.47,.602*t],[x,.47,1.299*t],.054)
      // A hydraulic line returns from each actuator to the valve block.
      for(let i=0;i<5;i++) {
        const u=i/5,v=(i+1)/5
        kit.rod(rubber,[x*(.58+.42*u),.455+.168*Math.sin(u*Math.PI),t*(.221+.47*u)],
          [x*(.58+.42*v),.455+.168*Math.sin(v*Math.PI),t*(.221+.47*v)],.023,true)
      }
    }
  }
  kit.box(iron,0,.362,0,1.322,.219,.768)
  frame.box(gold,0,.486,0,1.224,.077,.708,enamel)
  frame.box(white,0,.535,0,.989,.021,.407,vent)
  frame.finish(parent,paint)
  kit.finish(parent,metal)
  const beacon=new T.MeshStandardMaterial({roughness:.33,emissiveIntensity:1.45})
  lamps.finish(parent,beacon).castShadow=false

  const pin=new Parts()
  pin.rod(steel,[0,-.064,0],[0,.592,0],.025)
  pin.box(iron,0,-.074,0,.056,.04,.101)
  pin.box(safety,0,.592,0,.057,.063,.208)
  const twists=new T.InstancedMesh(pin.geometry(),metal,4)
  const flap=new Parts()
  flap.box(iron,0,0,0,.083,.129,.214)
  flap.box(amber,.024,-.177,0,.056,.307,.216)
  flap.beam(gold,[.024,-.33,0],[.143,-.49,0],.056,.216)
  const guides=new T.InstancedMesh(flap.geometry(),paint,4)
  for(const mesh of [twists,guides]){
    mesh.castShadow=mesh.receiveShadow=true
    mesh.frustumCulled=false
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    parent.add(mesh)
  }
  const transform=new T.Object3D()
  let previous=-1
  return (engagement:number,elapsed:number)=>{
    beacon.emissiveIntensity=engagement===1?.84:.81+.43*Math.sin(elapsed*6)
    if(engagement===previous)return
    previous=engagement
    let i=0
    for(const s of signs)for(const t of signs){
      // Insert first, then turn ninety degrees inside the corner casting.
      const plunge=Math.min(1,engagement*2),turn=Math.max(0,engagement*2-1)
      transform.position.set(1.135*s,.099*(1-plunge),2.94*t)
      transform.rotation.set(0,turn*Math.PI/2,0)
      transform.updateMatrix()
      twists.setMatrixAt(i,transform.matrix)
      transform.position.set(1.31*s,.198,2.919*t)
      transform.rotation.set(0,s<0?Math.PI:0,.955*(1-engagement))
      transform.updateMatrix()
      guides.setMatrixAt(i++,transform.matrix)
    }
    guides.instanceMatrix.needsUpdate=twists.instanceMatrix.needsUpdate=true
    beacon.color.setHex(engagement===1?0x82ceff:0xff9714)
    beacon.emissive.copy(beacon.color)
  }
}

// The sleeve is woven around hinged rings. Its mouth is mounted to the
// left leg outside the cable path. Every stripe follows the same gust that
// acts on the box, with more sag and flutter near the loose end.
export function windsock(scene:T.Scene){
  const support=new Parts()
  support.rod(iron,[-9.15,7.2,3.88],[-7.98,7.2,4.62],.045)
  support.rod(steel,[-9.15,6.76,3.88],[-8.25,7.2,4.42],.034)
  support.rod(iron,[-7.98,7.2,4.62],[-7.98,7.49,4.62],.035)
  support.finish(scene,alloy())
  const geometry=new T.CylinderGeometry(.21,.089,1,12,10,true)
  const pos=geometry.getAttribute('position') as T.BufferAttribute
  const origin=pos.clone()
  const texture=document.createElement('canvas')
  texture.width=16;texture.height=128
  const ctx=texture.getContext('2d')!
  ctx.fillStyle='#ff5317';ctx.fillRect(0,0,16,128)
  ctx.fillStyle='#fff6d7'
  for(const y of [28,79])ctx.fillRect(0,y,16,22)
  const cloth=new T.CanvasTexture(texture)
  cloth.colorSpace=T.SRGBColorSpace
  const sleeve=new T.Mesh(geometry,new T.MeshStandardMaterial({
    map:cloth,side:T.DoubleSide,roughness:.91,emissive:0x2d1308
  }))
  sleeve.position.set(-7.98,7.49,4.62)
  sleeve.frustumCulled=false
  scene.add(sleeve)
  const center=new T.Vector3(),axis=new T.Vector3()
  return (wind:number,time:number)=>{
    const lean=Math.atan(wind*1.95)
    center.set(0,0,0)
    for(let ring=0;ring<=10;ring++){
      const u=ring/10
      const theta=lean*(1-.135*u)+.085*u*Math.sin(7*time-4*u)
      const sn=Math.sin(theta),cs=Math.cos(theta)
      if(ring)center.addScaledVector(axis.set(sn,-cs,.047*u*Math.sin(time*8-6*u)),.169)
      for(let side=0;side<=12;side++){
        const k=ring*13+side,x=origin.getX(k)
        pos.setXYZ(k,center.x+cs*x,center.y+sn*x,center.z+origin.getZ(k))
      }
    }
    pos.needsUpdate=true
    geometry.computeVertexNormals()
  }
}

// Only the overhead machinery obstructs the top view. Keep the legs,
// cables and spreader visible throughout the camera's entire travel.
function fade(materials:Finish[],alpha:number){
  for(const m of materials){
    const transparent=alpha<1
    if(transparent!==m.transparent){
      m.transparent=transparent
      m.needsUpdate=true
    }
    m.opacity=alpha
  }
}

/** hookY is the underside of the level spreader, in metres. */
export function crane(scene:T.Scene) {
  const paint=machineryFinish(),metal=alloy()
  const uprights=new T.Group(),upper=new T.Group(),trolley=new T.Group(),hook=new T.Group()
  uprights.name='RMG 03 · legs'
  upper.name='RMG 03 · bridge'
  trolley.name='RMG 03 · trolley'
  hook.name='RMG 03 · spreader'
  tower(uprights,paint,metal)
  const beams=[paint.clone(),metal.clone()],motor=[paint.clone(),metal.clone()]
  bridge(upper,beams[0],beams[1])
  carriage(trolley,motor[0],motor[1])
  const lock=spreader(hook,paint,metal)
  const cables=new T.InstancedMesh(new T.CylinderGeometry(.023,.023,1,7,1,true),
    new T.MeshStandardMaterial({color:0x343f46,metalness:.57,roughness:.53}),8)
  cables.frustumCulled=false
  cables.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(uprights,upper,trolley,cables,hook)
  const axis=new T.Vector3(0,1,0),direction=new T.Vector3(),strand=new T.Object3D()
  let last:number|undefined,engagement=0,dirty=true
  return (trolleyX:number,hookX:number,hookY:number,engaged:boolean,elapsed:number,pitch=0)=>{
    const dt=last===undefined||elapsed<last?1:elapsed-last
    last=elapsed
    engagement=T.MathUtils.clamp(engagement+(engaged?1:-1)*dt/.13,0,1)
    lock(engagement,elapsed)
    const above=T.MathUtils.smoothstep(pitch,37,60)
    fade(beams,1-.94*above)
    fade(motor,1-.85*above)
    if(trolley.position.x!==trolleyX||hook.position.x!==hookX||hook.position.y!==hookY){
      trolley.position.x=trolleyX
      hook.position.set(hookX,hookY,0)
      dirty=true
    }
    if(!dirty)return
    dirty=false
    direction.set(trolleyX-hookX,9.331-hookY-.573,0)
    strand.scale.y=direction.length()
    strand.quaternion.setFromUnitVectors(axis,direction.normalize())
    let i=0
    for(const s of signs)for(const t of signs)for(const r of signs){
      const x=.731*s+.182*r
      strand.position.set((trolleyX+hookX)*.5+x,(9.331+hookY+.573)*.5,t*1.65)
      strand.updateMatrix()
      cables.setMatrixAt(i++,strand.matrix)
    }
    cables.instanceMatrix.needsUpdate=true
  }
}
