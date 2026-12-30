import * as T from 'three'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

type Values=Readonly<Record<string,boolean|number>>

// The bee is a static catalogue object, not a mechanical control. Its wings
// are separate shells within one mesh. Find each shell from its outboard tip,
// including coincident vertices split at UV seams, without editing the GLB.
function flight(model:T.Object3D){
  const body=model.getObjectByName('cute-bee_body') as T.Mesh
  const geometry=body.geometry, p=geometry.getAttribute('position'),index=geometry.getIndex()!
  const groups=Array.from({length:p.count},(_,i)=>i)
  function root(i:number):number{
    while(groups[i]!==i){
      groups[i]=groups[groups[i]]
      i=groups[i]
    }
    return i
  }
  const joined=new Map<string,number>()
  for(let i=0;i<p.count;i++){
    const key=[p.getX(i),p.getY(i),p.getZ(i)].join('/')
    const duplicate=joined.get(key)
    if(duplicate===undefined)joined.set(key,i)
    else groups[i]=duplicate
  }
  for(let i=0;i<index.count;i+=3){
    const first=root(index.getX(i))
    groups[root(index.getX(i+1))]=first
    groups[root(index.getX(i+2))]=first
  }
  // On cute-bee@1 only the wings reach 20 mm from the body at this height.
  const side=new Map<number,number>()
  for(let i=0;i<p.count;i++)if(Math.abs(p.getX(i))>.020&&p.getY(i)>.027)
    side.set(root(i),Math.sign(p.getX(i)))
  const faces:number[][]=[[],[],[]]
  for(let i=0;i<index.count;i++){
    const k=index.getX(i)
    faces[1+(side.get(root(k))??0)].push(k)
  }
  body.geometry=geometry.clone().setIndex(faces[1])
  const wings=[-1,1].map(s=>{
    const hinge=new T.Group()
    hinge.position.set(s*.005,.028,0)
    const wing=new T.Mesh(geometry.clone().setIndex(faces[1+s]),body.material)
    wing.position.copy(hinge.position).negate()
    wing.castShadow=wing.receiveShadow=true
    hinge.add(wing)
    body.add(hinge)
    return hinge
  })
  let yaw=35,previous:number|undefined
  return (t:number,dt:number,x:number)=>{
    const wingbeat=.56*Math.sin(44*t)
    wings[0].rotation.z=-wingbeat
    wings[1].rotation.z=wingbeat
    if(previous!==undefined&&Math.abs(x-previous)>.00001)yaw=Math.sign(x-previous)*53
    previous=x
    model.parent!.rotation.y=T.MathUtils.damp(model.parent!.rotation.y,T.MathUtils.degToRad(yaw),11,dt)
  }
}

// One short-lived cloud per pot. Bake all drops into a single draw call.
// Position is frozen at release even if the player immediately moves on.
function spray(scene:T.Scene){
  const drop=new T.IcosahedronGeometry(1,0)
  const template=drop.getAttribute('position')
  const count=112
  const points=new T.BufferAttribute(new Float32Array(template.count*3*count),3)
  const colors=new T.BufferAttribute(new Float32Array(points.array.length),3)
  const seed=(i:number)=>Math.abs(Math.sin(i*45.39+3.64)*263.32)%1
  const drops=Array.from({length:count},(_,i)=>{
    const tone=new T.Color([0xd7ffff,0x5ccbe2,0x1189cf][i%3])
    for(let k=0;k<template.count;k++)colors.setXYZ(i*template.count+k,tone.r,tone.g,tone.b)
    const angle=i*2.39996
    const radius=Math.sqrt(seed(i))
    return {
      delay:.18*seed(i+44),distance:.24+.14*seed(i+3),size:.002+.0038*seed(i+2),
      dx:Math.cos(angle)*radius*.088,dy:Math.sin(angle)*radius*.102
    }
  })
  drop.dispose()
  const cloud=new T.Mesh(new T.BufferGeometry().setAttribute('position',points).setAttribute('color',colors),
    new T.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.9,depthWrite:false}))
  cloud.visible=false
  cloud.frustumCulled=false
  scene.add(cloud)
  return (t:number,x:number)=>{
    cloud.visible=t>=0&&t<.6
    if(!cloud.visible)return
    cloud.position.set(x,.5615,-.28515)
    let j=0
    for(const d of drops){
      const u=T.MathUtils.clamp((t-d.delay)/.42,0,1)
      const r=d.size*Math.min(1,u*7,(1-u)*4)
      const y=u*d.dy-.244*u*u
      for(let i=0;i<template.count;i++){
        points.setXYZ(j++,u*d.dx+template.getX(i)*r,y+template.getY(i)*r,u*d.distance+template.getZ(i)*r)
      }
    }
    points.needsUpdate=true
  }
}

// Geometry in this function is attached to scene only. It must not intercept
// the rays used to decide between moving the bottle and pressing its trigger.
export function garden(scene:T.Scene,bodies:Map<string,T.Group>,instances:Map<string,T.Object3D>){
  const fly=flight(instances.get('bee')!)
  const brass=new T.MeshStandardMaterial({color:0xc9984d,metalness:.65,roughness:.35})
  const glaze=new T.MeshStandardMaterial({color:0x215c51,roughness:.36})
  const soil=new T.MeshStandardMaterial({color:0x3c1e13,roughness:1})
  const water=new T.MeshStandardMaterial({color:0x62dcff,roughness:.08,metalness:.26,emissive:0x074265})
  const white=new T.MeshBasicMaterial({color:0xfcfdf0})
  const bead=new T.SphereGeometry(.0064,10,8)
  function plank(w:number,h:number,d:number,x:number,y:number,z:number,mat:T.Material){
    const part=new T.Mesh(new RoundedBoxGeometry(w,h,d,2,.004),mat)
    part.position.set(x,y,z)
    part.castShadow=part.receiveShadow=true
    scene.add(part)
  }
  plank(1.249,.014,.012,0,-.018,.29,glaze)
  plank(1.125,.019,.016,0,.318,-.432,brass)
  for(const s of [-1,1]){
    plank(.022,.017,.701,.615*s,.004,-.078,glaze)
    plank(.015,.009,.17,.537*s,.392,-.345,brass)
  }
  const pots=[1,2,3].map(i=>{
    const id='pot'+i
    const herb=instances.get(id)!.getObjectByName('herb-garden-pot_body')!
    herb.updateWorldMatrix(true,false)
    // Anchor droplets in the mesh's *local* coordinates. Each pot is turned
    // differently, so using the same world-space offsets would miss the leaves.
    const wet=new T.Group()
    wet.applyMatrix4(herb.matrixWorld)
    const dirt=new T.Mesh(new T.CylinderGeometry(.13,.13,.003,44),soil)
    dirt.position.y=.207
    dirt.receiveShadow=true
    wet.add(dirt)
    for(const [u,v,w] of [[90,309,-29],[25,305,-27],[104,313,104],[9,317,105],[124,300,25],[-49,429,26],[-18,380,-111]]){
      const dew=new T.Mesh(bead,water),glint=new T.Mesh(bead,white)
      dew.position.set(u*.001,v*.001+.002,w*.001)
      glint.position.set(-.003,.003,.004)
      glint.scale.setScalar(.34)
      dew.add(glint)
      wet.add(dew)
    }
    wet.visible=false
    scene.add(wet)
    const trim=new T.MeshStandardMaterial({color:0xdfa950,roughness:.29})
    const band=new T.Mesh(new T.TorusGeometry(.157,.006,8,60),trim)
    band.position.copy(herb.localToWorld(new T.Vector3(0,.221,0)))
    band.rotation.x=Math.PI/2
    scene.add(band)
    const badge=new T.Group()
    badge.position.copy(herb.localToWorld(new T.Vector3(0,.137,0)))
    badge.position.z+=.163
    badge.rotation.x=-.19
    const plate=new T.Mesh(new T.CylinderGeometry(.04,.04,.012,32),brass)
    const face=new T.Mesh(new T.CylinderGeometry(.034,.034,.014,32),trim)
    plate.rotation.x=face.rotation.x=Math.PI/2
    badge.add(plate,face)
    const check=new T.Group()
    for(const [a,b,len,tilt] of [[-.012,-.005,.023,-.82],[.008,.002,.038,.81]]){
      const stroke=new T.Mesh(new RoundedBoxGeometry(len,.008,.004,2,.002),white)
      stroke.position.set(a,b,.01)
      stroke.rotation.z=tilt
      check.add(stroke)
    }
    check.visible=false
    badge.add(check)
    const mark=new T.Mesh(new T.TorusGeometry(.013,.0036,6,28),white)
    mark.position.z=.01
    badge.add(mark)
    scene.add(badge)
    const puff=spray(scene)
    let age=-1,at=0
    return (dt:number,v:Values)=>{
      const done=!!v['wet'+i]
      if(done&&age<0){
        at=Number(v.bottleX??bodies.get('bottle')!.position.x)
        age=0
      }else if(done)age+=dt
      else age=-1
      const landed=age>=.32
      wet.visible=check.visible=landed
      mark.visible=!landed
      trim.color.setHex(landed?0x10836d:v['blocked'+i]?0xcf6224:v['ready'+i]?0x179fc6:0x85603c)
      puff(age,at)
    }
  })
  let t=0
  return {
    update(dt:number,values:Values){
      t+=dt
      fly(t,dt,Number(values.beeX))
      for(const apply of pots)apply(dt,values)
    }
  }
}
