import * as T from 'three'

export type Point = [number,number,number]
export type Rect = [number,number,number,number]
const cube = new T.BoxGeometry()
const round = new T.CylinderGeometry(1,1,1,10)
const hex = new T.CylinderGeometry(1,1,1,6)
const up = new T.Vector3(0,1,0)
const white:Rect = [1004,1004,1,1]

// Bake rigid parts together. A covered spreader and a rack of 100 bolts
// cost one submission per finish, independent of the number of pieces.
export class Parts {
  private positions:number[] = []
  private normals:number[] = []
  private colors:number[] = []
  private texcoords:number[] = []
  private indices:number[] = []
  private tint = new T.Color()
  private pos = new T.Vector3()
  private dir = new T.Vector3()
  private q = new T.Quaternion()

  private vertex(p:T.Vector3,n:T.Vector3,u:number,v:number,rect:Rect) {
    this.positions.push(p.x,p.y,p.z)
    this.normals.push(n.x,n.y,n.z)
    this.colors.push(this.tint.r,this.tint.g,this.tint.b)
    this.texcoords.push((rect[0]+u*rect[2])/1024,1-(rect[1]+(1-v)*rect[3])/1024)
  }

  private put(shape:T.BufferGeometry,color:number,x:number,y:number,z:number,
    w:number,h:number,d:number,rect:Rect) {
    const {position,normal,uv}=shape.attributes
    const start=this.positions.length/3
    this.tint.setHex(color)
    for(let i=0;i<position.count;i++) {
      const p=this.pos.set(position.getX(i)*w,position.getY(i)*h,position.getZ(i)*d).applyQuaternion(this.q)
      p.x+=x; p.y+=y; p.z+=z
      // Box normals are axial and round stock is scaled equally on both radii.
      const n=this.dir.fromBufferAttribute(normal,i).applyQuaternion(this.q)
      this.vertex(p,n,uv.getX(i),uv.getY(i),rect)
    }
    for(const idx of shape.index!.array)this.indices.push(start+idx)
  }

  box(color:number,x:number,y:number,z:number,w:number,h:number,d:number,rect=white) {
    this.q.identity()
    this.put(cube,color,x,y,z,w,h,d,rect)
  }

  private align(a:Point,b:Point) {
    this.dir.set(b[0]-a[0],b[1]-a[1],b[2]-a[2])
    const length=this.dir.length()
    this.q.setFromUnitVectors(up,this.dir.normalize())
    return length
  }

  beam(color:number,a:Point,b:Point,width:number,depth=width,rect=white) {
    const length=this.align(a,b)
    this.put(cube,color,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,width,length,depth,rect)
  }

  rod(color:number,a:Point,b:Point,r:number,six=false) {
    const length=this.align(a,b)
    this.put(six?hex:round,color,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,r,length,r,white)
  }

  // Bottom-left corner followed counterclockwise as seen from outside.
  quad(color:number,a:Point,b:Point,c:Point,d:Point,rect=white) {
    const start=this.positions.length/3
    const p=new T.Vector3().fromArray(a)
    const normal=new T.Vector3().fromArray(b).sub(p).cross(new T.Vector3().fromArray(d).sub(p)).normalize()
    this.tint.setHex(color)
    this.vertex(p,normal,0,0,rect)
    this.vertex(p.fromArray(b),normal,1,0,rect)
    this.vertex(p.fromArray(c),normal,1,1,rect)
    this.vertex(p.fromArray(d),normal,0,1,rect)
    this.indices.push(start,start+1,start+2,start,start+2,start+3)
  }

  // Face of a corner casting. Cut out the slot instead of laying a dark
  // decal on top of the steel, which flickers at long camera distances.
  socket(color:number,center:Point,across:Point,vertical:Point,u:number,v:number) {
    const at=(x:number,y:number):Point=>new T.Vector3().fromArray(center)
      .addScaledVector(this.pos.fromArray(across),x/2).addScaledVector(this.dir.fromArray(vertical),y/2).toArray()
    const ring=(a:number,b:number,k:number)=>[at(-a*k,-b),at(a*k,-b),at(a,-b*k),at(a,b*k),
      at(a*k,b),at(-a*k,b),at(-a,b*k),at(-a,-b*k)]
    const edge=ring(1,1,.96),cut=ring(u,v,.6)
    for(let i=0;i<8;i++){
      const j=(i+1)%8
      this.quad(color,edge[i],edge[j],cut[j],cut[i])
    }
  }

  // Preserve the printed markings across the folds of the stamped steel.
  panel(center:Point,across:Point,vertical:Point,rect:Rect,count:number,depth:number,rows=false) {
    const n=new T.Vector3().fromArray(across).cross(new T.Vector3().fromArray(vertical)).normalize().multiplyScalar(depth)
    const at=(u:number,v:number,h:number):Point=>new T.Vector3().fromArray(center)
      .addScaledVector(this.pos.fromArray(across),u-.5).addScaledVector(this.dir.fromArray(vertical),v-.5)
      .addScaledVector(n,h).toArray()
    const profile=[[0,0],[.25,0],[.36,1],[.64,1],[.75,0],[1,0]]
    for(let i=0;i<count;i++)for(let j=1;j<profile.length;j++) {
      const [x,a]=profile[j-1], [y,b]=profile[j]
      const u=(i+x)/count,v=(i+y)/count
      const [left,top,w,h]=rect
      const occlusion=rows?0xffffff:a+b===0?0xdfdfdf:a+b===1?0xf2f2f2:0xffffff
      if(rows)this.quad(occlusion,at(0,u,a),at(1,u,a),at(1,v,b),at(0,v,b),[left,top+h*(1-v),w,h*(v-u)])
      else this.quad(occlusion,at(u,0,a),at(v,0,b),at(v,1,b),at(u,1,a),[left+w*u,top,w*(v-u),h])
    }
  }

  geometry() {
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(this.positions,3))
    geo.setAttribute('normal',new T.Float32BufferAttribute(this.normals,3))
    geo.setAttribute('color',new T.Float32BufferAttribute(this.colors,3))
    geo.setAttribute('uv',new T.Float32BufferAttribute(this.texcoords,2))
    geo.setIndex(this.indices)
    return geo
  }

  finish(parent:T.Object3D,material:T.Material) {
    const mesh=new T.Mesh(this.geometry(),material)
    mesh.castShadow=mesh.receiveShadow=true
    parent.add(mesh)
    return mesh
  }
}
