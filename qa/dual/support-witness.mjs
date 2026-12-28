// Independent stack witness. Intersect two footprints by collecting contained
// corners and segment crossings. No renderer, solver or product rule imports.
const cross=([x,z],[u,v])=>x*v-z*u
const sub=([x,z],[u,v])=>[x-u,z-v]
const edges=p=>p.map((a,i)=>[a,p[(i+1)%p.length]])
const contains=(p,x,eps=0)=>edges(p).every(([a,b])=>cross(sub(b,a),sub(x,a))>=-eps)

function area(p,q){
  const hits=[...p.filter(x=>contains(q,x)),...q.filter(x=>contains(p,x))]
  for(const [a,b] of edges(p))for(const [c,d] of edges(q)){
    const r=sub(b,a),s=sub(d,c),v=sub(c,a),det=cross(r,s)
    if(!det)continue
    const t=cross(v,s)/det,u=cross(v,r)/det
    if(t>=0&&t<=1&&u>=0&&u<=1)hits.push([a[0]+t*r[0],a[1]+t*r[1]])
  }
  if(hits.length<3)return 0
  const center=[0,1].map(j=>hits.reduce((sum,x)=>sum+x[j],0)/hits.length)
  const angle=x=>Math.atan2(x[1]-center[1],x[0]-center[0])
  hits.sort((a,b)=>angle(a)-angle(b))
  return edges(hits).reduce((sum,[a,b])=>sum+cross(sub(a,center),sub(b,center)),0)/2
}

function surfaces(o,free){
  if(!o?.alive||!o.enabled||o.dragging||o.resetting||o.colliders?.length!==1)return
  const [box]=o.colliders
  if(!box.present||!box.enabled||box.shape!=='box'||!box.size.every(n=>Number.isFinite(n)&&n>0))return
  const [w,h,d]=box.size,[cx,cy,cz]=box.position,[rx,ry,rz,rw]=box.orientation
  if(![cx,cy,cz,rx,ry,rz,rw].every(Number.isFinite)||Math.abs(Math.hypot(rx,ry,rz,rw)-1)>1e-5)return
  if(!free&&Math.hypot(rx,rz)>1e-5)return
  const q=free?[rx,ry,rz,rw]:[0,ry,0,rw],length=Math.hypot(...q)
  const [a,b,c,t]=q.map(v=>v/length)
  const axes=[[1-2*(b*b+c*c),2*(a*b+c*t),2*(a*c-b*t)],
    [2*(a*b-c*t),1-2*(a*a+c*c),2*(b*c+a*t)],
    [2*(a*c+b*t),2*(b*c-a*t),1-2*(a*a+b*b)]]
  const up=axes.findIndex((v,i)=>box.size[i]===h&&Math.abs(v[1])>=Math.cos(Math.PI/180))
  if(up<0)return
  const [u,v]=axes.map((dir,i)=>dir.map(n=>n*box.size[i]/2)).filter((_,i)=>i!==up)
  const vertical=axes[up].map(n=>n*Math.sign(axes[up][1])*h/2)
  const face=sign=>{
    const points=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>[0,2].map(k=>
      (k?cz:cx)+i*u[k]+j*v[k]+sign*vertical[k]))
    return cross(sub(points[1],points[0]),sub(points[2],points[0]))>0?points:points.reverse()
  }
  return {o,cy,w,h,d,top:cy+vertical[1],bottom:cy-vertical[1],above:face(1),below:face(-1)}
}

export function supported(floor,blocks,contacts,free){
  if(blocks.length<2||blocks.some(b=>b.locked)||!Array.isArray(contacts))return false
  let support=surfaces(floor,false)
  const levels=blocks.map(b=>surfaces(b,free))
  if(!support||levels.includes(undefined))return false
  levels.sort((p,q)=>p.cy-q.cy)
  const {w,h,d}=levels[0]
  if((levels.at(-1).top-support.top)/h<blocks.length-.2)return false
  for(const [i,layer] of levels.entries()){
    if(layer.w!==w||layer.h!==h||layer.d!==d||layer.cy<=support.cy||
      Math.abs(layer.bottom-support.top)>.02*h+1e-9)return false
    const from=support.o.id,to=layer.o.id
    if(!contacts.some(c=>c.fromPart===0&&c.toPart===0&&Math.abs(c.gap)<=.02*h&&
      (c.from===from&&c.to===to&&c.normal[1]>=.9||c.to===from&&c.from===to&&c.normal[1]<=-.9)))return false
    if(area(support.above,layer.below)/(w*d)+1e-10<.25)return false
    if(free){
      const load=levels.slice(i).map(x=>x.o)
      if(load.some(o=>!(o.mass>0&&Number.isFinite(o.mass)&&o.worldCom?.length===3&&o.worldCom.every(Number.isFinite))))return false
      const mass=load.reduce((sum,o)=>sum+o.mass,0)
      const com=[0,2].map(j=>load.reduce((sum,o)=>sum+o.mass*o.worldCom[j],0)/mass)
      if(![layer.below,support.above].every(p=>contains(p,com,1e-10*w*d)))return false
    }
    support=layer
  }
  return true
}
