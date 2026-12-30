import * as T from 'three'
import type {Sim} from '../../../workshop/engine/world'

// The four thermostats belong to the workshop. The etched legends, hot
// elements, browning and pull-out tray are purely presentational.
export function bakery(scene:T.Scene,bodies:Map<string,T.Group>,pie:T.Object3D){
  const label=(text:string,x:number,y:number,z:number,w:number,h:number,ink='#174744')=>{
    const c=document.createElement('canvas')
    c.width=512;c.height=Math.round(c.width*h/w)
    const ctx=c.getContext('2d')!
    ctx.fillStyle=ink
    ctx.beginPath();ctx.roundRect(0,0,c.width,c.height,c.height*.21);ctx.fill()
    ctx.fillStyle='#fff5da';ctx.font='bold '+Math.round(c.height*.77)+'px "Microsoft YaHei",sans-serif'
    ctx.textAlign='center';ctx.textBaseline='middle'
    ctx.fillText(text,256,c.height*.54,471)
    const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace
    const plate=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map,transparent:true}))
    plate.position.set(x,y,z);scene.add(plate)
  }
  label('总火力',.474,.194,.358,.204,.052)
  label('上火占比',.756,.194,.358,.217,.052)
  label('上火',.474,.759,.321,.148,.037,'#933e1e')
  label('底火',.474,.515,.342,.148,.037,'#933e1e')
  label('换档',.756,.515,.342,.148,.037)
  // The glass face sits at local Z=.0461. Draw on its face only, clear of
  // the interactive outer ring. The hand tracks the actual joint angle.
  const pointers=['power','share','top','bottom'].map((id,i)=>{
    const body=bodies.get(id)!,scale=i<2?1.25:.74
    const needle=new T.Group()
    const ink=new T.MeshStandardMaterial({color:i<2?0x134946:0x932d12})
    const stem=new T.Mesh(new T.BoxGeometry(.018,.003,.001),ink)
    stem.position.x=.009
    const hub=new T.Mesh(new T.SphereGeometry(.0039,16,8),ink)
    needle.add(stem,hub);needle.scale.setScalar(scale)
    needle.position.copy(body.position).add(new T.Vector3(0,.017,.0475).multiplyScalar(scale))
    scene.add(needle)
    return {id,needle,initial:[38.8,28,60.4,60.4][i]}
  })
  const lamps=[.84,.611,.727].map((y,i)=>{
    const light=new T.Mesh(new T.SphereGeometry(i===2?.014:.012,16,12),new T.MeshBasicMaterial())
    light.position.set(i===2?.756:.572,i===2?.855:y,i===2?.254:.268)
    scene.add(light)
    return light
  })
  const coils=[.583,.365].map(y=>{
    const metal=new T.MeshStandardMaterial({color:0x4a3026,emissive:0xff4509,roughness:.3})
    for(const z of [.13,.024,-.09]){
      const wire=new T.Mesh(new T.CylinderGeometry(.006,.006,.422,12),metal)
      wire.position.set(0,y,z);wire.rotation.z=Math.PI/2;scene.add(wire)
    }
    const light=new T.PointLight(0xff9d47,0,.5,2)
    light.position.set(0,y,.055);scene.add(light)
    return {metal,light}
  })
  const toasted:{mat:T.MeshStandardMaterial,color:T.Color}[]=[]
  pie.traverse(node=>{
    if(node instanceof T.Mesh)for(const m of [node.material].flat()){
      if(m instanceof T.MeshStandardMaterial)toasted.push({mat:m,color:m.color.clone()})
    }
  })
  const tray=bodies.get('pizza')!.children[0]
  const baseZ=tray.position.z
  const rack=new T.Group()
  const steel=new T.MeshStandardMaterial({color:0x52565d,metalness:.58,roughness:.36})
  const surface=new T.Mesh(new T.CylinderGeometry(.186,.18,.008,56),steel)
  surface.receiveShadow=true;rack.add(surface)
  const rim=new T.Mesh(new T.TorusGeometry(.184,.005,8,56),steel)
  rim.rotation.x=Math.PI/2;rim.position.y=.003;rack.add(rim)
  for(const x of [-.12,.12]){
    const rail=new T.Mesh(new T.BoxGeometry(.016,.014,.52),steel)
    rail.position.set(x,-.011,-.105);rack.add(rail)
  }
  scene.add(rack)
  const amber=new T.Color(0xffbd72)
  const dial=new T.Color(0xff5c1e)
  function show(sim:Sim|undefined,t:number){
    const s=sim?.signals.values
    for(const {id,needle,initial} of pointers){
      needle.rotation.z=T.MathUtils.degToRad(62+(sim?.controls.get(id,'dial')?.q??initial))
    }
    const progress=Math.min(1,t/1.12)
    const extension=.488*progress*progress*(3-2*progress)
    rack.position.set(0,.4083,-.022+extension)
    tray.position.z=baseZ+extension
    for(let i=0;i<2;i++){
      const power=s?Number(s[i?'bottomHeat':'topHeat']):20
      const ready=Math.abs(power-(s?.crust?(i?15:45):(i?60:20)))<=2
      const {light,metal}=coils[i]
      light.intensity=power*.0012
      metal.emissiveIntensity=power*.055
      lamps[i].material.color.setHex(s?.off?0x38352b:ready?0x5cfeae:0x512c18)
      if(!ready&&!s?.off)lamps[i].material.color.lerp(dial,Math.min(1,power*.025))
    }
    lamps[2].material.color.setHex(s?.canConfirm?0x68ff95:0x413631)
    for(const {mat,color} of toasted){
      mat.color.copy(color)
      if(s?.off||s?.crust)mat.color.multiply(amber).lerp(color,s.off ? .24 : .56)
    }
  }
  show(undefined,0)
  return show
}
