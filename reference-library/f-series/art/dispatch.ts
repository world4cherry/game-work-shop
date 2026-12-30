import * as T from 'three'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type {Level,Sim} from '../../../workshop/engine/world'

// Short extensions support the vehicles after they leave the game board.
function lane(scene:T.Scene,length:number,x:number,z:number){
  const rail=new T.Group()
  const road=new T.Mesh(new RoundedBoxGeometry(length,.11,.91,2,.03),
    new T.MeshStandardMaterial({color:0x385467}))
  road.position.set(length/2,-.052,0)
  road.receiveShadow=true
  rail.add(road)
  const cream=new T.MeshStandardMaterial({color:0xffe6a4})
  for(const side of [-1,1])for(let i=.16;i<length-.1;i+=.38){
    const stripe=new T.Mesh(new T.BoxGeometry(.218,.005,.038),cream)
    stripe.position.set(i,.005,side*.411)
    rail.add(stripe)
  }
  rail.position.set(x,0,z)
  rail.visible=false
  scene.add(rail)
  return rail
}

export function garage(level:Level,scene:T.Scene,bodies:Map<string,T.Group>,visuals:T.Object3D[]){
  const lanes=[lane(scene,2.13,3.26,-.8),lane(scene,1.71,0,2.46)]
  lanes[1].rotation.y=-Math.PI/2
  const emergency:T.PointLight[]=[]
  const fleet=level.objects.map(o=>{
    const id=o.id,root=bodies.get(id)!,[w,,d]=o.size!
    const deck=new T.Group()
    deck.add(...root.children)
    root.add(deck)
    const accent=id==='A'?0xe34521:id==='B'?0x1e84f1:0x627583
    const paint=new T.MeshStandardMaterial({color:accent,roughness:.42})
    // Keep wide models proportional and show their full collider footprint.
    const plate=new T.Mesh(new RoundedBoxGeometry(w,.04,d,2,.02),paint)
    plate.position.y=-.24;plate.receiveShadow=true
    deck.add(plate);visuals.push(plate)
    const stripe=new T.MeshStandardMaterial({color:id==='A'||id==='B'?0xfff3bb:0x99b1bb})
    if(id==='B'){
      const blue=new T.MeshStandardMaterial({color:0x1264b3,roughness:.56})
      for(const angle of [0,Math.PI/2]){
        const mark=new T.Mesh(new T.BoxGeometry(.31,.006,.095),blue)
        mark.rotation.y=angle;mark.position.set(0,.441,-.205)
        deck.add(mark)
      }
    }
    if(id==='A'||id==='B'){
      const lamp=new T.PointLight(id==='A'?0xff3417:0x2087ff,0,1.35)
      lamp.position.set(0,.83,0)
      deck.add(lamp);emergency.push(lamp)
    }
    for(const dir of [-1,1]){
      if(id==='A'){
        for(const dz of [-1,1]){
          const strip=new T.Mesh(new T.BoxGeometry(.058,.009,.28),stripe)
          strip.rotation.y=-dz*.55
          strip.position.set(1.036*dir,.022,.108*dz)
          plate.add(strip)
        }
      }else{
        const strip=new T.Mesh(new T.BoxGeometry(w>d ? .02 : .42,.007,w>d ? .42 : .02),stripe)
        strip.position.set(w>d?dir*(w/2-.022):0,.021,d>w?dir*(d/2-.022):0)
        plate.add(strip)
      }
    }
    return {deck,paint,accent,id,w,d}
  })
  const ambulance=fleet.find(r=>r.id==='B')!
  return (sim:Sim,t:number,stop?:{item:Sim['items'][number],direction:number})=>{
    const last=stop?.item
    const p=last?.body.translation()
    const alongX=last?.s.physics.translations?.[0]
    for(const r of fleet){
      r.paint.color.setHex(r.accent)
      if(!stop||!last||!p||r.id===last.s.id)continue
      const q=bodies.get(r.id)!.position
      if((alongX?q.x-p.x:q.z-p.z)*stop.direction<=0)continue
      const dx=Math.abs(p.x-q.x)-(r.w+last.size[0])/2
      const dz=Math.abs(p.z-q.z)-(r.d+last.size[2])/2
      if(alongX?Math.abs(dx)<.08&&dz<-.05:Math.abs(dz)<.08&&dx<-.05)r.paint.color.setHex(0xffa324)
    }
    if(!sim.hold.events)return
    for(const rail of lanes){
      rail.visible=t>0
      rail.scale.x=Math.min(1,t/.26)
    }
    // Workshop animates A. B moves only inside its presentation group.
    const u=Math.min(1,t/1.35)
    ambulance.deck.position.z=2.06*u*u
    emergency.forEach((light,i)=>light.intensity=u<1&&Math.floor(t*7)%2===i?2:0)
  }
}
