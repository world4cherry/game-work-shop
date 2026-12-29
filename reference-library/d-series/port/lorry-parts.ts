import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

type XYZ=[number,number,number]
const v=(p:XYZ)=>new T.Vector3(...p)

// 同一运动部件按漆面、拉丝钢、橡胶等表面合并。静态零件不单独上传或绘制。
export class Parts {
  private shapes:T.BufferGeometry[]=[]

  shape(tint:number,geo:T.BufferGeometry,at:XYZ=[0,0,0],angle?:XYZ) {
    geo.deleteAttribute('uv')
    if(angle)geo.applyQuaternion(new T.Quaternion().setFromEuler(new T.Euler(...angle)))
    geo.translate(...at)
    const count=geo.getAttribute('position').count
    if(!geo.index)geo.setIndex(Array.from({length:count},(_,i)=>i))
    const color=new T.Color(tint)
    const values=new Float32Array(count*3)
    for(let i=0;i<count;i++)color.toArray(values,i*3)
    geo.setAttribute('color',new T.BufferAttribute(values,3))
    this.shapes.push(geo)
  }

  box(tint:number,at:XYZ,size:XYZ,bevel=0,angle?:XYZ) {
    const geo=bevel?new RoundedBoxGeometry(...size,1,bevel):new T.BoxGeometry(...size)
    this.shape(tint,geo,at,angle)
  }

  rod(tint:number,a:XYZ,b:XYZ,radius:number,sides=10) {
    const axis=v(b).sub(v(a))
    const geo=new T.CylinderGeometry(radius,radius,axis.length(),sides)
    geo.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize()))
    this.shape(tint,geo,v(a).lerp(v(b),.5).toArray())
  }

  line(tint:number,points:XYZ[],radius:number,segments=12) {
    const curve=new T.CatmullRomCurve3(points.map(v))
    this.shape(tint,new T.TubeGeometry(curve,segments,radius,6))
  }

  // 四边形由外侧逆时针排列。上下色差保留玻璃的天空倒影。
  pane(bottom:number,top:number,...corners:[XYZ,XYZ,XYZ,XYZ]) {
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(corners.flat(),3))
    geo.setIndex([0,1,2,0,2,3])
    geo.computeVertexNormals()
    this.shape(bottom,geo)
    const colors=geo.getAttribute('color')
    const tint=new T.Color(top)
    for(const index of [2,3])colors.setXYZ(index,tint.r,tint.g,tint.b)
  }

  geometry() {
    const geometry=mergeGeometries(this.shapes)
    this.shapes.length=0
    return geometry
  }

  mesh(parent:T.Group,roughness:number,metalness:number,emissive=0) {
    const material=new T.MeshStandardMaterial({vertexColors:true,roughness,metalness,emissive})
    const mesh=new T.Mesh(this.geometry(),material)
    mesh.castShadow=mesh.receiveShadow=true
    parent.add(mesh)
    return mesh
  }
}

export const rubber=0x171d25,iron=0x303d46,alloy=0xb2b9bd,ivory=0xe7ece8,amber=0xffab14
