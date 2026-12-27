// Development-only orthographic inspection sheet. Each panel rasterizes the
// actual indexed triangles and depth buffer; controls and game state are absent.
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {crc32,deflateSync} from 'node:zlib'
import {dirname,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {Box3,Matrix4,Mesh,Vector3} from 'three'
import {deepStrictEqual} from 'node:assert'
import {queryParts,partRecord,partsDigest,type Part} from '../contracts/parts'
import observations from '../contracts/parts/observations.json'
import {approvedCatalog} from './intake-assets'
import {partModel} from './part-glb'
import {extractObservations} from './part-observations'

const W=340,H=235
function image(data:Buffer){
  function chunk(name:string,body:Buffer){
    const out=Buffer.alloc(body.length+12)
    out.writeUInt32BE(body.length)
    out.write(name,4)
    body.copy(out,8)
    out.writeUInt32BE(crc32(out.subarray(4,body.length+8)),body.length+8)
    return out
  }
  const header=Buffer.alloc(13)
  header.writeUInt32BE(W)
  header.writeUInt32BE(H,4)
  header[8]=8;header[9]=2
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
    chunk('IDAT',deflateSync(data)),chunk('IEND',Buffer.alloc(0))])
}

function render(meshes:Mesh[],moved:Set<string>,target:string,view:Matrix4,pose:Matrix4){
  const pixels=Buffer.alloc(H*(3*W+1),247)
  for(let y=0;y<H;y++)pixels[y*(3*W+1)]=0
  const depth=new Float64Array(W*H).fill(-Infinity)
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),ab=new Vector3(),ac=new Vector3()
  for(const m of meshes){
    const path=m.userData.path
    const base=path===target?[31,136,195]:moved.has(path)?[238,170,49]:[182,194,204]
    const matrix=view.clone()
    if(moved.has(path))matrix.multiply(pose)
    matrix.multiply(m.matrixWorld)
    const p=m.geometry.attributes.position,index=m.geometry.index
    const projected=new Float64Array(p.count*3)
    for(let i=0;i<p.count;i++)a.fromBufferAttribute(p,i).applyMatrix4(matrix).toArray(projected,i*3)
    const point=(out:Vector3,i:number)=>out.fromArray(projected,3*(index?index.getX(i):i))
    for(let i=0;i<(index?.count??p.count);i+=3){
      point(a,i);point(b,i+1);point(c,i+2)
      const left=Math.max(0,Math.ceil(Math.min(a.x,b.x,c.x))),right=Math.min(W-1,Math.floor(Math.max(a.x,b.x,c.x)))
      const top=Math.max(0,Math.ceil(Math.min(a.y,b.y,c.y))),bottom=Math.min(H-1,Math.floor(Math.max(a.y,b.y,c.y)))
      if(left>right||top>bottom)continue
      ab.subVectors(b,a);ac.subVectors(c,a)
      const area=ab.x*ac.y-ab.y*ac.x
      if(Math.abs(area)<1e-9)continue
      const n=new Vector3().crossVectors(ab,ac).normalize()
      const light=.63+.36*Math.abs(n.z*.8+n.x*.3+n.y*.51)
      for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
        const dx=x-a.x,dy=y-a.y
        const u=(dx*ac.y-dy*ac.x)/area,v=(dy*ab.x-dx*ab.y)/area
        if(u<0||v<0||u+v>1)continue
        const z=a.z+u*ab.z+v*ac.z,k=y*W+x
        if(z<=depth[k])continue
        depth[k]=z
        for(let j=0;j<3;j++)pixels[1+y+3*k+j]=Math.round(base[j]*light)
      }
    }
  }
  return image(pixels)
}

const vec=(p:number[])=>new Vector3().fromArray(p)
export function samples(p:Part){
  const j=p.joint
  if(!j||!p.anchor||p.status!=='verified'||j.range==='unknown')throw Error('E_PART_PENDING '+p.partId)
  const [lo,hi]=j.range==='unbounded'?[-90,90]:j.range,axis=vec(j.axis),origin=vec(j.parentPivot)
  return [lo,(lo+hi)/2,hi].map(value=>{
    const delta=j.kind==='prismatic'?new Matrix4().makeTranslation(axis.clone().multiplyScalar(value)):
      new Matrix4().makeTranslation(origin).multiply(new Matrix4().makeRotationAxis(axis,value*Math.PI/180))
        .multiply(new Matrix4().makeTranslation(origin.clone().negate()))
    const point=vec(p.anchor!.point).add(vec(p.rest)).applyMatrix4(delta)
    return {value,delta:delta.toArray(),point:point.toArray()}
  })
}
function panel(meshes:Mesh[],parts:Part[],p:Part){
  const axis=vec(p.joint!.axis),pivot=vec(p.joint!.parentPivot),poses=samples(p)
  const affected=new Set([p.partId])
  for(let n=0;n<parts.length;n++)for(const child of parts)if(child.parent&&affected.has(child.parent))affected.add(child.partId)
  const paths=new Set(parts.filter(child=>affected.has(child.partId)).map(child=>child.path))
  const eyes=vec(p.anchor!.eye).normalize()
  // Tilt away from a head-on view to expose the direction of a slide.
  if(Math.abs(eyes.dot(axis))>.85)eyes.add(new Vector3(1,0,.35)).normalize()
  // Switches can be picked from straight above. A tilted review view avoids
  // projecting the up vector onto itself and shows the full angular range.
  if(Math.abs(eyes.y)>.95)eyes.add(new Vector3(.25,0,.9)).normalize()
  if(p.node==='spray-bottle_trigger'||p.node==='oven_door')eyes.set(.88,.35,.5).normalize()
  const right=new Vector3().crossVectors(new Vector3(0,1,0),eyes).normalize()
  const up=new Vector3().crossVectors(eyes,right).normalize()
  const camera=new Matrix4().makeBasis(right,up,eyes).transpose()
  const region=new Box3()
  for(const m of meshes)if(paths.has(m.userData.path)){
    m.geometry.computeBoundingBox()
    for(const pose of poses){
      const toEye=camera.clone().multiply(new Matrix4().fromArray(pose.delta)).multiply(m.matrixWorld)
      region.union(m.geometry.boundingBox!.clone().applyMatrix4(toEye))
    }
  }
  region.expandByPoint(pivot.clone().applyMatrix4(camera))
  const size=region.getSize(new Vector3()),c=region.getCenter(new Vector3())
  const scale=.78*Math.min(W/size.x,H/size.y)
  if(!Number.isFinite(scale)||scale<=0)throw Error('E_PART_PROJECTION '+p.path)
  const view=new Matrix4().makeTranslation(W/2,H/2,0).multiply(new Matrix4().makeScale(scale,-scale,scale))
    .multiply(new Matrix4().makeTranslation(c.negate())).multiply(camera)
  const layers=poses.map((sample,i)=>{
    const move=new Matrix4().fromArray(sample.delta)
    const png=render(meshes,paths,p.path,view,move)
    const a=pivot.clone().applyMatrix4(view)
    const b=pivot.clone().addScaledVector(axis,55/scale).applyMatrix4(view)
    const hit=vec(sample.point).applyMatrix4(view)
    const val=p.joint!.unit==='m'?Number((sample.value*1000).toFixed(4))+' mm':Number(sample.value.toFixed(2))+'°'
    return '<g transform="translate('+(12+i*(W+12))+' 48)">'+
      '<image width="'+W+'" height="'+H+'" href="data:image/png;base64,'+png.toString('base64')+'"/>'+
      '<line x1="'+a.x+'" y1="'+a.y+'" x2="'+b.x+'" y2="'+b.y+'" stroke="#df2060" stroke-width="2.6" marker-end="url(#arrow)"/>'+
      '<circle cx="'+a.x+'" cy="'+a.y+'" r="4" fill="#df2060" stroke="white"/>'+
      '<circle cx="'+hit.x+'" cy="'+hit.y+'" r="5" stroke="#123" fill="#87ffcf" stroke-width="2"/>'+
      '<text x="170" y="261" font-size="16" text-anchor="middle">'+(p.joint!.range==='unbounded'?'测试位': ['下限','中点','上限'][i])+'　'+val+'</text></g>'
  })
  return {poses,affected:[...affected],layers:layers.join('')}
}

export function calibrate(catalog:string,out:string){
  const {entries,verify}=approvedCatalog(catalog)
  deepStrictEqual(extractObservations(catalog),observations)
  const panels:string[]=[],manifest=[]
  for(const {id,sha256} of observations){
    const entry=entries.find(r=>r.id===id)!
    verify(entry)
    const snapshot=queryParts(entries,id)
    if(snapshot.status!=='verified')throw Error('E_PART_SOURCE '+id)
    const record=partRecord(id)!
    const model=partModel(readFileSync(join(catalog,'objects',sha256+'.glb')),sha256)
    const rows=[]
    for(const p of record.parts){
      if(p.status!=='verified'||p.access!=='drive')continue
      const {layers,...measure}=panel(model.surfaces,record.parts,p)
      const label=id+'　/　'+p.partId+'　·　'+p.tags[0]+'　·　'+p.joint!.kind+'　'+JSON.stringify(p.joint!.axis)
      panels.push('<g transform="translate(0 '+(106+panels.length*332)+')"><text x="12" y="30" font-weight="600" font-size="18">'+
        label+'</text>'+layers+'</g>')
      rows.push({partId:p.partId,...measure})
    }
    manifest.push({asset:id,sha256,descriptor:partsDigest(record),snapshot,rows})
  }
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="1068" height="'+(112+panels.length*332)+'" font-family="Microsoft YaHei, sans-serif" fill="#142334">'+
    '<defs><marker id="arrow" orient="auto" refX="4" refY="3" markerWidth="6" markerHeight="6"><path d="M0 0L6 3L0 6Z" fill="#df2060"/></marker></defs>'+
    '<rect width="100%" height="100%" fill="white"/><text x="12" y="35" font-weight="700" font-size="24">部件标定复核　·　无界旋钮采用测试角度</text>'+
    '<text x="12" y="65" font-size="16">蓝色为驱动件，金色为跟随件，红色为轴正向，薄荷绿为局部取点。每组固定视角和比例，读数为关节坐标。</text>'+
    '<text x="12" y="90" font-size="14">由核准 GLB 的三角形离线投影。仅复核几何位置，未验证可玩性、碰撞或实机触控。</text>'+panels.join('')+'</svg>'
  mkdirSync(dirname(out),{recursive:true})
  mkdirSync(out)
  writeFileSync(join(out,'poses.svg'),svg,{flag:'wx'})
  writeFileSync(join(out,'measurements.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx'})
  return {assets:manifest.length,controls:panels.length,poses:panels.length*3,out}
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  if(!process.argv[2]||process.argv.length!==3)throw Error('node --import tsx tools/part-calibration.ts <new-output-dir>')
  console.log(JSON.stringify(calibrate('../art-review/catalog',process.argv[2])))
}
