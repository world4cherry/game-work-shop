import * as T from 'three'
import { Parts, rubber, iron, alloy, ivory, amber } from './lorry-parts'
import { markings } from './lorry-paint'

const trim=0x1f4356,gasket=0x111d26,tint=0x244258,sky=0x688797
const sides=[-1,1]

function glazing(body:Parts,glass:Parts) {
  // 迎风面内倾，侧窗下沿向前下探，后窗从车架上方保持可视。
  body.box(gasket,[0,2.211,-6.057],[2.316,1.054,.246],.092,[.138,0,0])
  glass.pane(tint,sky,[1.037,1.776,-6.245],[-1.037,1.776,-6.245],
    [-1.043,2.652,-6.123],[1.043,2.652,-6.123])
  body.box(gasket,[0,2.267,-4.027],[1.396,.676,.064],.03)
  glass.pane(tint,sky,[-.646,1.982,-3.99],[.646,1.982,-3.99],[.646,2.55,-3.99],[-.646,2.55,-3.99])
  for(const s of sides) {
    const x=s*1.205
    body.box(gasket,[x,2.244,-5.222],[.048,1,1.551],.024)
    const z1=s>0?-4.517:-5.956,z2=s>0?-5.956:-4.517
    glass.pane(tint,sky,[s*1.232,s>0?1.918:1.806,z1],[s*1.232,s>0?1.806:1.918,z2],
      [s*1.232,2.682,z2],[s*1.232,2.682,z1])
    body.box(gasket,[s*1.238,2.235,-5.654],[.024,.969,.049])
    // 双节外后视镜及其上下支臂。
    for(const y of [1.944,2.632]) {
      body.line(rubber,[[s*1.217,y,-5.945],[s*1.437,y,-5.964],[s*1.458,y,-5.798]],.026,5)
    }
    body.box(rubber,[s*1.453,2.27,-5.807],[.235,.778,.158],.057)
    glass.box(0x9bb2bb,[s*1.454,2.385,-5.723],[.189,.455,.027],.013)
    glass.box(0x8099a8,[s*1.454,2.035,-5.723],[.187,.177,.027],.013)
    const pivot=s*.514
    body.rod(rubber,[pivot+.201,1.741,-6.268],[pivot-.162,1.875,-6.246],.013,6)
    body.rod(rubber,[pivot-.389,1.858,-6.251],[pivot+.317,1.912,-6.244],.017,6)
  }
}

function fascia(body:Parts,metal:Parts,glass:Parts) {
  body.box(0x384954,[0,.8,-5.122],[1.446,.725,1.921],.075)
  body.box(ivory,[0,1.378,-5.118],[2.429,.668,2.215],.084)
  body.box(ivory,[0,2.217,-5.035],[2.406,1.23,2.009],.106)
  body.box(iron,[0,.581,-6.071],[2.451,.477,.365],.072)
  body.box(ivory,[0,.914,-5.874],[2.43,.358,.678],.052)
  body.box(gasket,[0,1.069,-6.237],[1.608,1.059,.089],.044)
  for(let i=0;i<7;i++) {
    const y=.629+i*.142
    body.box(i<3?iron:trim,[0,y,-6.291],[1.428,.074,.042],.016)
    metal.box(alloy,[0,y+.029,-6.319],[1.384,.012,.028])
  }
  body.box(rubber,[0,.436,-6.257],[.521,.159,.029],.011)
  body.box(trim,[0,1.372,-6.324],[.326,.231,.056],.022)
  for(const s of sides) {
    metal.box(ivory,[s*.056,1.364,-6.359],[.142,.044,.029],0,[0,0,s*.645])
    body.box(iron,[s*1.022,.815,-6.222],[.364,.411,.102],.039)
    glass.box(0xd7e7e9,[s*1.021,.83,-6.274],[.294,.184,.049],.02)
    body.box(amber,[s*1.023,.966,-6.277],[.301,.049,.039],.012)
    glass.box(0xadbfc8,[s*.988,.496,-6.26],[.253,.101,.039],.013)
    body.box(trim,[s*.998,1.42,-6.226],[.381,.145,.022])
    body.box(amber,[s*.998,1.538,-6.226],[.381,.061,.021])
    for(let i=0;i<2;i++) {
      const y=.387+i*.291
      metal.box(alloy,[s*1.013,y,-5.832],[.426,.067,.398],.022)
      for(let j=0;j<4;j++)body.box(iron,[s*1.041,y+.037,-5.976+j*.091],[.294,.012,.033])
    }
    body.box(iron,[s*.963,.765,-4.2],[.446,.569,.315],.046)
    body.box(ivory,[s*1.221,1.411,-5.201],[.023,.572,1.648])
    body.box(trim,[s*1.238,1.42,-5.14],[.016,.145,1.952])
    body.box(amber,[s*1.238,1.538,-5.14],[.016,.061,1.952])
    body.box(gasket,[s*1.249,1.65,-4.603],[.041,.085,.253],.02)
    metal.box(alloy,[s*1.278,1.653,-4.604],[.026,.028,.169])
    for (const z of [-4.362,-6.046])body.box(iron,[s*1.219,1.394,z],[.009,.535,.016])
    for (let i=0;i<5;i++)body.box(iron,[s*1.203,2.427-i*.076,-4.251],[.024,.026,.186])
  }
}

function rooftop(body:Parts,metal:Parts,beacon:Parts) {
  body.box(iron,[0,2.796,-5.133],[2.394,.09,2.182],.044)
  body.box(ivory,[0,2.877,-5.122],[2.416,.242,2.209],.113)
  body.box(trim,[0,2.712,-6.218],[2.323,.119,.282],.046,[.146,0,0])
  for(let i=-2;i<=2;i++)body.box(0xffda87,[i*.44,2.73,-6.359],[.124,.051,.03],.015)
  // 低顶短途牵引车，车顶通风设备、加强筋及警示灯座。
  body.box(0xaab8b6,[0,3.034,-5.003],[1.216,.115,1.078],.056)
  body.box(ivory,[0,3.106,-5.003],[1.17,.123,1.024],.054)
  for(let i=-3;i<=3;i++)body.box(iron,[i*.093,3.166,-4.914],[.042,.016,.604])
  for(const s of sides) {
    for(const x of [.768,.945])body.box(0xcdd6d5,[s*x,3,-4.976],[.06,.046,1.438],.022)
    body.rod(iron,[s*.91,2.962,-5.917],[s*.91,3.079,-5.917],.126,16)
    beacon.rod(0xff9914,[s*.91,3.077,-5.917],[s*.91,3.214,-5.917],.1,16)
    metal.rod(alloy,[s*.91,3.214,-5.917],[s*.91,3.229,-5.917],.076,16)
    body.box(rubber,[s*.854,2.832,-4.035],[.339,.146,.099],.032)
    body.box(0xf5edc9,[s*.854,2.831,-3.984],[.286,.101,.028])
  }
  body.rod(rubber,[-.72,2.991,-5.63],[-.72,3.428,-5.475],.012,6)
}

function cabBack(body:Parts,metal:Parts) {
  for(let i=-3;i<=3;i++)body.box(0xc2cecc,[i*.2,1.437,-3.985],[.064,.562,.097],.032)
  body.box(trim,[0,1.751,-3.985],[1.529,.176,.139],.026)
  body.box(iron,[-.936,2.08,-3.937],[.278,1.58,.253],.051)
  body.box(rubber,[-.936,2.583,-3.898],[.307,.62,.285],.053)
  for(let i=0;i<6;i++)body.box(0x47525a,[-.936,2.374+i*.078,-3.751],[.26,.029,.025])
  metal.rod(0x8d9697,[.952,.89,-3.869],[.952,2.904,-3.869],.082,16)
  metal.rod(alloy,[.952,1.369,-3.869],[.952,2.545,-3.869],.121,16)
  for(let i=0;i<9;i++)body.rod(iron,[.952,1.447+i*.123,-3.869],[.952,1.474+i*.123,-3.869],.123,12)
  body.rod(iron,[.952,2.898,-3.869],[.952,3.138,-3.869],.087,16)
  body.rod(gasket,[.952,3.138,-3.869],[.952,3.14,-3.869],.072,16)
  const lines=[0xbb3322,amber,rubber]
  for(let i=0;i<lines.length;i++) {
    const x=(i-1)*.39
    metal.rod(alloy,[x,1.765,-3.923],[x,1.765,-3.8],.059)
    body.line(lines[i],[[x,1.765,-3.8],[x+.116,1.728,-3.59],[x+.069,1.25,-3.55],
      [x-.103,1.172,-3.481],[x-.202,1.226,-3.375],[x-.205,1.162,-3.258]],.027,16)
  }
}

export function tractor(root:T.Group) {
  const cab=new T.Group(),body=new Parts(),metal=new Parts(),glass=new Parts(),beacon=new Parts()
  cab.name='Cab'
  root.add(cab)
  fascia(body,metal,glass)
  glazing(body,glass)
  cabBack(body,metal)
  rooftop(body,metal,beacon)
  const amberLights=beacon.mesh(cab,.24,.09,0xff7405)
  for(const mesh of [body.mesh(cab,.43,.14),metal.mesh(cab,.33,.56),glass.mesh(cab,.2,.31),amberLights,markings(root,cab)]){
    mesh.geometry.translate(0,-1.036,5.12)
  }
  return (z:number,time:number)=>{
    // 悬置绕驾驶室底座转动，路面起伏取决于里程，停车后保持稳定。
    cab.position.set(0,1.036+.011*Math.sin(z*3.9),-5.12)
    cab.rotation.x=.006*Math.sin(z*2.4)
    amberLights.material.emissiveIntensity=.26+1.25*Math.pow(.5+.5*Math.cos(time*7),4)
  }
}
