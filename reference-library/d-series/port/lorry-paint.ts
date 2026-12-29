import * as T from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

type Brush = CanvasRenderingContext2D

function paint(width:number, height:number, draw:(ctx:Brush)=>void) {
  const canvas=document.createElement('canvas')
  canvas.width=width
  canvas.height=height
  draw(canvas.getContext('2d')!)
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=4
  return map
}

// 整块钢板和定位漆共用一个面，货物落下时不额外垫高。
function steel(ctx:Brush) {
  let seed=517
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  const fill=(color:string,x:number,y:number,w:number,h:number)=>{
    ctx.fillStyle=color
    ctx.fillRect(x,y,w,h)
  }
  fill('#354351',0,0,512,1280)
  for (let row=0;row<8;row++) {
    const y=row*160
    fill(row%2?'#596370':'#55606b',2,y+2,508,157)
    fill('#89919a',2,y+2,508,1)
    for(const x of [17,41,471,495])for (const dy of [14,146]) {
      fill('#26313e',x-3,y+dy-3,7,7)
      fill('#89949c',x-2,y+dy-2,5,5)
    }
  }
  // 两条受磨轨迹，边缘积灰，横向焊缝。
  for(const x of [0,89,423,512]){
    const shade=ctx.createLinearGradient(x-60,0,x+60,0)
    shade.addColorStop(0,'#181e2a00')
    shade.addColorStop(.5,x===0||x===512?'#111321aa':'#141e292e')
    shade.addColorStop(1,'#181e2a00')
    ctx.fillStyle=shade
    ctx.fillRect(x-60,0,120,1280)
  }
  for(let i=0;i<2000;i++) {
    fill(random()>.5?'#e4f3fd12':'#11172324',random()*512,random()*1280,random()*2,random()*100)
  }
  ctx.strokeStyle='#fcf3cd'
  ctx.lineWidth=6
  ctx.setLineDash([34,24])
  ctx.strokeRect(24,54,464,1172)
  ctx.setLineDash([])
  for(const end of [1,-1]) {
    ctx.save()
    if(end<0) {ctx.translate(512,1280);ctx.rotate(Math.PI)}
    for(let i=0;i<10;i++) {
      ctx.save()
      ctx.translate(22+i*48,0)
      ctx.transform(1,0,-.63,1,0,0)
      fill('#131d27',0,3,48,29)
      fill('#ffae24',0,3,24,29)
      ctx.restore()
    }
    for (const x of [16,496]) {
      const side=x===16?1:-1
      fill('#ffbc2a',x,42,147*side,25)
      fill('#ffbc2a',x,42,25*side,189)
    }
    ctx.strokeStyle='#ffca46'
    ctx.lineWidth=18
    ctx.beginPath()
    ctx.moveTo(183,458)
    ctx.lineTo(256,512)
    ctx.lineTo(329,458)
    ctx.stroke()
    ctx.restore()
  }
  ctx.strokeStyle='#fcf5db'
  ctx.lineWidth=10
  ctx.beginPath()
  ctx.arc(256,640,60,0,2*Math.PI)
  ctx.stroke()
  fill('#fcf5db',168,635,176,10)
  fill('#fcf5db',251,552,10,176)
  for(let i=0;i<4600;i++) {
    fill(random()>.5?'#87909688':'#24313c8a',random()*512,random()*1280,1+random()*3,random()*9)
  }
}

export function flatbed(root:T.Group) {
  const deck=new T.Mesh(new T.PlaneGeometry(2.65,6.55),
    new T.MeshStandardMaterial({map:paint(512,1280,steel),roughness:.68,metalness:.22}))
  deck.name='Flatbed'
  deck.rotation.x=-Math.PI/2
  deck.position.y=1.25
  deck.receiveShadow=true
  root.add(deck)
}

export function markings(root:T.Group,cab:T.Group) {
  // 前后牌照、车门标志和前照灯反光杯共用图集。
  const sheet=paint(512,512,ctx=>{
    ctx.fillStyle='#ffb819'
    ctx.fillRect(0,0,512,128)
    ctx.strokeStyle=ctx.fillStyle='#1c2630'
    ctx.lineWidth=4
    ctx.strokeRect(8,8,496,112)
    ctx.font='900 108px Arial, sans-serif'
    ctx.textAlign='center'
    ctx.fillText('PT·8275',256,102,447)
    ctx.fillStyle='#24485b'
    ctx.font='900 75px Arial, sans-serif'
    ctx.fillText('PORT OPS',275,218,403)
    ctx.fillStyle='#e19212'
    ctx.beginPath()
    ctx.moveTo(21,218)
    ctx.lineTo(47,164)
    ctx.lineTo(71,164)
    ctx.lineTo(45,218)
    ctx.fill()
    const glass=ctx.createLinearGradient(0,256,0,512)
    glass.addColorStop(0,'#344c5a')
    glass.addColorStop(.5,'#d7e6ed')
    glass.addColorStop(1,'#798f9e')
    ctx.fillStyle=glass
    ctx.fillRect(0,256,512,256)
    for(const x of [132,380]) {
      const light=ctx.createRadialGradient(x,400,5,x,384,116)
      light.addColorStop(0,'#fffee4')
      light.addColorStop(.32,'#ecf5fb')
      light.addColorStop(.7,'#9eb5c3')
      light.addColorStop(.92,'#f4fcff')
      light.addColorStop(1,'#435665')
      ctx.fillStyle=light
      ctx.beginPath()
      ctx.arc(x,384,116,0,2*Math.PI)
      ctx.fill()
    }
    ctx.fillStyle='#1f273134'
    for(let i=0;i<512;i+=12)ctx.fillRect(i,256,3,256)
  })
  const material=new T.MeshStandardMaterial({map:sheet,alphaTest:.45,roughness:.36,metalness:.2})
  function sticker(v:number,h:number,w:number,d:number,x:number,y:number,z:number,yaw=0) {
    const geo=new T.PlaneGeometry(w,d)
    const uv=geo.attributes.uv
    for(let i=0;i<4;i++)uv.setY(i,v+.004+(h-.008)*uv.getY(i))
    return geo.rotateY(yaw).translate(x,y,z)
  }
  const rear=new T.Mesh(sticker(.75,.25,.55,.165,0,.768,3.288),material)
  rear.receiveShadow=true
  root.add(rear)
  const labels=[sticker(.75,.25,.487,.136,0,.436,-6.274,Math.PI)]
  for(const s of [-1,1]){
    labels.push(sticker(.5,.25,.686,.182,s*1.237,1.233,-5.147,s*Math.PI/2))
    labels.push(sticker(0,.5,.267,.154,s*1.021,.83,-6.302,Math.PI))
  }
  const decals=new T.Mesh(mergeGeometries(labels),material)
  decals.receiveShadow=true
  cab.add(decals)
  return decals
}

/** 车底遮蔽和每条轮胎落地处的接触影随车移动，兼容未开启实时阴影的视图。 */
export function underbody(root:T.Group, axles:readonly number[]) {
  const map=paint(320,896,ctx=>{
    ctx.translate(160,568)
    ctx.scale(80,80)
    function patch(x:number,z:number,width:number,depth:number,alpha:number) {
      ctx.save()
      ctx.translate(x,z)
      ctx.scale(width,depth)
      const penumbra=ctx.createRadialGradient(0,0,0,0,0,1)
      penumbra.addColorStop(0,'#0c121c')
      penumbra.addColorStop(.5,'#0c121cab')
      penumbra.addColorStop(1,'#0c121c00')
      ctx.globalAlpha=alpha
      ctx.fillStyle=penumbra
      ctx.fillRect(-1,-1,2,2)
      ctx.restore()
    }
    for(let z=-5.4;z<=2.85;z+=.75)patch(0,z,1.88,1.52,.24)
    for(const z of axles)for(const side of [-1,1]) {
      patch(side*.94,z,.76,.9,.49)
      patch(side*1.04,z,.36,.36,.92)
    }
  })
  const shadow=new T.Mesh(new T.PlaneGeometry(4,11.2),
    new T.MeshBasicMaterial({map,transparent:true,depthWrite:false}))
  shadow.rotation.x=-Math.PI/2
  shadow.position.set(0,.009,-1.5)
  root.add(shadow)
}
