import * as T from 'three'
import { Parts, rubber, iron, alloy, ivory, amber } from './lorry-parts'
import { flatbed, underbody } from './lorry-paint'
import { tractor } from './lorry-tractor'

const axles=[-4.98,-1.92,1.12,2.35]
const radius=.49
const sides=[-1,1]

function rollingStock(root:T.Group) {
  const tyres=new Parts(), rims=new Parts()
  const turn=(profile:number[][])=>new T.LatheGeometry(
    profile.map(([r,x])=>new T.Vector2(r,x)),24
  ).rotateZ(-Math.PI/2)
  tyres.shape(0x23282d,turn([
    [.275,-.125],[.412,-.16],[radius,-.126],
    [radius,-.07],[.471,-.061],[radius,-.052],
    [radius,.052],[.471,.061],[radius,.07],[radius,.126],
    [.455,.151],[.372,.163],[.275,.125]
  ]))
  rims.shape(0xc5cbd0,turn([
    [0,-.135],[.289,-.135],[.289,.158],[.283,.17],
    [.265,.168],[.236,.068],[.145,.081],[.111,.121],[0,.121]
  ]))
  rims.rod(iron,[.115,0,0],[.177,0,0],.092,16)
  rims.rod(alloy,[.177,0,0],[.187,0,0],.075,16)
  for(let i=0;i<10;i++) {
    const t=i*Math.PI/5, y=Math.cos(t), z=Math.sin(t)
    rims.shape(0x222831,new T.CircleGeometry(.034,9),[.082,y*.196,z*.196],[0,Math.PI/2,0])
    rims.rod(i===1?0xffbb19:0x728490,[.094,y*.122,z*.122],[.133,y*.122,z*.122],.017,6)
  }
  rims.rod(rubber,[.091,.056,.231],[.148,.056,.231],.012,6)
  tyres.box(0xb4afa2,[.164,.373,.008],[.006,.018,.052])
  // 前桥单胎，后三桥双胎。轮毂和胎皮分别实例化，整套轮组共两次绘制。
  function repeat(batch:Parts,count:number,roughness:number,metalness:number) {
    const mesh=new T.InstancedMesh(batch.geometry(),
      new T.MeshStandardMaterial({vertexColors:true,roughness,metalness}),count)
    mesh.castShadow=mesh.receiveShadow=true
    root.add(mesh)
    return mesh
  }
  const tread=repeat(tyres,14,.91,0), hubs=repeat(rims,8,.36,.62)
  const pose=new T.Matrix4(), reverse=new T.Matrix4().makeRotationY(Math.PI)
  return (z:number)=>{
    let i=0,j=0
    for (const axle of axles)for(const side of sides) {
      pose.makeRotationX(z/radius)
      if (side<0) pose.multiply(reverse)
      pose.setPosition(side*(axle===axles[0]?1.02:1.069),radius,axle)
      tread.setMatrixAt(i++,pose)
      hubs.setMatrixAt(j++,pose)
      if(axle!==axles[0]) {
        pose.setPosition(side*.725,radius,axle)
        tread.setMatrixAt(i++,pose)
      }
    }
    tread.instanceMatrix.needsUpdate=hubs.instanceMatrix.needsUpdate=true
  }
}

function runningGear(frame:Parts,steel:Parts) {
  for(const z of axles) {
    frame.rod(iron,[-1,radius,z],[1,radius,z],.095)
    frame.rod(iron,[-.17,radius,z],[.17,radius,z],.18)
    for(const s of sides) {
      // 纵向板簧、空气弹簧及覆在两条后胎上的半圆挡泥板。
      frame.box(iron,[s*.452,.596,z],[.14,.068,1.05])
      for(const dz of [-.33,.33]) {
        frame.rod(rubber,[s*.45,.615,z+dz],[s*.45,.81,z+dz],.115)
        steel.rod(0x7e8a91,[s*.45,.68,z+dz],[s*.45,.701,z+dz],.12)
      }
      const steer=z===axles[0]
      const width=steer?.43:.708
      const arch=new T.CylinderGeometry(.547,.547,width,18,1,true,-Math.PI+.075,Math.PI-.15)
      frame.shape(rubber,arch,[s*(steer?1.033:.899),radius,z],[0,0,-Math.PI/2])
      const lip=new T.TorusGeometry(.546,.028,4,14,Math.PI-.15)
      lip.rotateZ(.075).rotateY(Math.PI/2)
      frame.shape(steer?0x455863:iron,lip,[s*1.242,radius,z])
      if(z!==axles[2]) {
        frame.box(rubber,[s*(steer?1.024:.92),.38,z+.548],[steer?.418:.677,.54,.05])
      }
    }
  }
  for(const s of sides) {
    frame.box(iron,[s*.425,.825,-3.6],[.158,.225,4.84])
    frame.box(iron,[s*.454,.976,0],[.105,.305,6.35])
    steel.box(0x58636e,[s*.454,.812,0],[.195,.038,6.36])
    // 牵引车油箱、压带和半挂两侧的防钻护栏。
    steel.rod(alloy,[s*.878,.637,-4.005],[s*.878,.637,-2.584],.293,18)
    for(const z of [-3.773,-2.835]) {
      frame.rod(iron,[s*.878,.637,z-.041],[s*.878,.637,z+.041],.3,18)
    }
    steel.rod(iron,[s*1.036,.818,-3.53],[s*1.069,.924,-3.53],.078)
    for(const z of [-1.055,.246])frame.box(iron,[s*1.078,.775,z],[.086,.69,.086])
    for(const y of [.509,.759])steel.box(alloy,[s*1.134,y,-.416],[.063,.123,1.739])
  }
  frame.rod(0x172029,[0,.932,-2.07],[0,1.051,-2.07],.465,18)
  steel.box(0x73828c,[0,.997,-3.638],[1.172,.077,.71])
  for(let i=0;i<9;i++)frame.box(iron,[0,1.038,-3.955+.072*i],[1.05,.015,.026])
}

function trailer(frame:Parts,steel:Parts,stop:Parts) {
  frame.box(0x283843,[0,1.175,0],[2.65,.148,6.55])
  for(let i=0;i<10;i++)frame.box(iron,[0,1.07,-2.925+i*.65],[2.52,.071,.081])
  for(const s of sides) {
    steel.box(0x64717b,[s*1.292,1.064,0],[.065,.046,6.53])
    for(let i=0;i<11;i++) {
      const z=-2.945+i*.589
      frame.box(i%2?0xd73929:ivory,[s*1.328,1.182,z],[.012,.067,.494])
      frame.box(iron,[s*1.269,1.043,z],[.109,.168,.055])
      if(i%2===0)frame.box(amber,[s*1.33,1.081,z],[.018,.049,.124])
    }
    for(const end of [-1,1]) {
      frame.box(amber,[s*1.232,1.156,end*3.154],[.206,.185,.251])
      frame.box(rubber,[s*1.241,1.143,end*3.287],[.099,.071,.019],.01)
    }
    frame.box(iron,[s*.651,.727,3.107],[.135,.698,.172])
    frame.box(rubber,[s*.842,.861,3.228],[.841,.268,.153],.045)
    // 后灯组外侧转向，中间双制动灯，内侧白色倒车灯。
    frame.box(0xf58915,[s*1.136,.861,3.305],[.164,.174,.044],.021)
    for(const x of [.735,.936]) {
      frame.box(0x951525,[s*x,.861,3.305],[.176,.174,.044],.021)
      for(const y of [.81,.861,.912])stop.box(0xe21217,[s*x,y,3.33],[.139,.034,.009])
    }
    frame.box(0xe9edea,[s*.544,.861,3.305],[.15,.174,.044],.021)
    for(const x of [.394,.834,1.085])steel.rod(alloy,[s*x,1.144,3.274],[s*x,1.144,3.298],.019,6)
    frame.box(0xb52022,[s*.945,1.203,3.28],[.312,.055,.014])
  }
  frame.box(iron,[0,.845,3.155],[2.584,.443,.168])
  frame.box(rubber,[0,.77,3.263],[.615,.217,.041],.018)
  steel.box(alloy,[0,.901,3.285],[.38,.038,.064])
  steel.box(0xb9c2be,[0,.44,3.225],[2.495,.198,.148],.025)
  for(let i=0;i<12;i++) {
    const x=-1.099+i*.2
    const dx=x<0?.041:-.041
    frame.pane(0xb12322,0xe8382e,[x-.053-dx,.36,3.302],[x+.053-dx,.36,3.302],
      [x+.053+dx,.52,3.302],[x-.053+dx,.52,3.302])
  }
}

/** 局部原点在货板中心正下方，驾驶室朝 -Z。停靠和驶离共用同一辆车。 */
export function lorry(scene:T.Scene) {
  const root=new T.Group()
  root.name='Port tractor & flatbed'
  root.position.x=5.6
  scene.add(root)
  const frame=new Parts(),steel=new Parts(),stop=new Parts()
  runningGear(frame,steel)
  trailer(frame,steel,stop)
  frame.mesh(root,.69,.13)
  steel.mesh(root,.4,.54)
  const brakes=stop.mesh(root,.24,.09,0xff0205).material
  const roll=rollingStock(root),suspension=tractor(root)
  underbody(root,axles)
  flatbed(root)
  let previous=NaN
  function update(z:number,braking:boolean,elapsed:number) {
    root.position.z=z
    if(z!==previous)roll(z)
    previous=z
    brakes.emissiveIntensity=braking?1.26:.035
    suspension(z,elapsed)
  }
  update(0,true,0)
  return {root,update}
}
