import * as T from 'three'
import {chutes,type Dispenser} from '../beads'

// Decorative surfaces are deliberately outside the pick list. Each tear-off
// copy follows its own original pose and cannot continue supporting a bead.
export function beadMachine(scene:T.Scene,bodies:Map<string,T.Group>){
  const tube=new T.Mesh(new T.CylinderGeometry(.244,.244,2.36,64,1,true),
    new T.MeshStandardMaterial({color:0xb7f5f8,transparent:true,opacity:.105,depthWrite:false,roughness:.16,metalness:.35}))
  tube.position.set(0,1.185,0)
  scene.add(tube)
  const sheen=new T.MeshBasicMaterial({color:0xf6ffff,transparent:true,opacity:.5,depthWrite:false})
  for(const [angle,width] of [[-.82,.08],[.95,.025],[-.64,.018]]){
    const glint=new T.Mesh(new T.CylinderGeometry(.246,.246,2.16,36,1,true,angle,width),sheen)
    glint.position.copy(tube.position)
    scene.add(glint)
  }
  const strips=chutes.flatMap((col,i)=>col.ids.map((name,j)=>{
    const body=bodies.get(col.prefix+(j+1))!
    const pearl=bodies.get(name)!
    pearl.traverse(mesh=>{
      if(mesh instanceof T.Mesh&&mesh.material instanceof T.MeshStandardMaterial){
        mesh.material.roughness=.21
        mesh.material.metalness=.13
      }
    })
    const copy=body.clone(true)
    copy.visible=false
    scene.add(copy)
    const mats:T.MeshStandardMaterial[]=[]
    body.traverse(node=>{
      if(node instanceof T.Mesh&&node.material instanceof T.MeshStandardMaterial){
        mats.push(node.material)
        node.material.metalness=.28
        node.material.roughness=.34
      }
    })
    return {body,copy,mats,i,j,age:-1}
  }))
  function draw(d:Dispenser,dt:number){
    const locked=d.busy()||!!d.reason()
    for(const r of strips){
      const {gate}=d.columns[r.i][r.j]
      if(!gate.alive&&r.age<0)r.age=0
      if(r.age>=0&&r.age<.25){
        r.age+=dt
        const u=Math.min(1,r.age/.25)
        r.copy.visible=u<1
        r.copy.position.z=r.body.position.z+.6*u
        r.copy.position.y=r.body.position.y-.19*u*u
        r.copy.rotation.x=u*.68
        r.copy.scale.setScalar(1-u*u*u)
      }
      const lit=!locked&&gate.alive&&d.next(r.i)?.gate===gate
      for(const m of r.mats)m.color.setScalar(lit?1.15:.42)
    }
  }
  return draw
}
