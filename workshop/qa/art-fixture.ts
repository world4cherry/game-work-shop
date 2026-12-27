import {cpSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {Group,Mesh,BoxGeometry} from 'three'
import {crc32,deflateSync} from 'node:zlib'
import {viewCamera} from '../player/camera-projection.ts'
import {describe,objectCamera} from '../player/visual-session.ts'
import {paintedCamera} from '../player/camera-frame.ts'
import {verifyDelivery} from '../tools/production.ts'
import {assistLayout} from '../tools/layout-assist.ts'
import {readAuthorCover} from '../tools/kit-inspection.ts'
import {measure,settings,subjects} from '../tools/author-quality.ts'
import {visualBases,visualPlanForViews,type VisualManifest} from '../tools/visual-views-audit.ts'
import {captureLayout} from '../tools/framing-audit.ts'
import {sha,tree} from '../workbench/catalog/manifest.ts'
import {levelDir} from '../tools/project-paths.mjs'

// Valid RGB files of identical dimensions. Their differing first pixel stands
// in for two captures of the same key with different lens profiles.
export function png(width:number,height:number,tint:number){
  function chunk(name:string,data:Buffer){
    const b=Buffer.alloc(data.length+12)
    b.writeUInt32BE(data.length)
    b.write(name,4)
    data.copy(b,8)
    b.writeUInt32BE(crc32(b.subarray(4,-4)),b.length-4)
    return b
  }
  const header=Buffer.alloc(13)
  header.writeUInt32BE(width)
  header.writeUInt32BE(height,4)
  header.set([8,2],8)
  const pixels=Buffer.alloc((3*width+1)*height)
  pixels[1]=tint
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
    chunk('IDAT',deflateSync(pixels,{level:1})),chunk('IEND',Buffer.alloc(0))])
}


// Synthetic cover data, used by the cover tampering tests and by the isolated
// desk HTTP tests. It is intentionally unrelated to any candidate ZIP.
export function prepareCover(base:string){
  const project=join(base,'project'),build=join(base,'build'),home=join(base,'home')
  const key='lab@1',work=join(project,'selfcheck'),level=join(project,'data/levels/lab/1')
  const kit=join(build,'AI-Level-Authoring-v1.2.0'),players={release:sha('release'),observe:sha('observe')}
  const put=(p:string,obj:unknown)=>{const data=JSON.stringify(obj);writeFileSync(p,data);return data}
  for(const d of ['runtime','licenses','tools','node_modules/playwright','node_modules/playwright-core'])
    mkdirSync(join(kit,d),{recursive:true})
  const meta=put(join(kit,'runtime/kit.json'),{players})
  const manifest=put(join(kit,'runtime-manifest.json'),{'runtime/kit.json':[meta.length,sha(meta)]})
  const contents=sha(manifest)+'  runtime-manifest.json\n'
  writeFileSync(join(kit,'CONTENTS.sha256'),contents)
  put(join(build,'build.json'),{version:'1.2.0',origin:{branch:'main'},players,contents:sha(contents),sha256:sha('zip')})
  cpSync(levelDir('lab',1),level,{recursive:true})
  const raw=verifyDelivery(level,{draft:true}).level
  raw.scene.camera='perspective'
  raw.scene.framing={profile:'natural@1',min:[-4,-.5,-3.5],max:[4,3.6,3.5]}
  put(join(level,'level.json'),raw)
  put(join(level,'resources.json'),verifyDelivery(level,{draft:true}).resources)
  const doc=verifyDelivery(level),{hash,id,revision,seed}=doc.info
  const identity={hash,kitHash:sha(manifest),attempt:'1234567890123-aBcDef'}
  const dir=join(work,identity.attempt),submitted=join(work,'1234567890124-gHiJkl')
  mkdirSync(dir,{recursive:true})
  mkdirSync(submitted)
  writeFileSync(join(dir,'release.webp'),doc.data.get('preview.webp')!)
  let first
  for(const size of ['390x844','1280x720','360x800','430x932']){
    const [width,height]=size.split('x').map(Number),viewport={width,height},rect={...viewport,left:0,top:0}
    const rig=viewCamera(doc.level),frame=paintedCamera()
    rig.fit(width,height,false)
    frame.record(rig.camera,rect,31,rig.framing!.read(),1)
    const framing=frame.sample()!,objects=doc.level.objects.map(({id})=>({id}))
    const observation={raw:{id,revision},seed,dt:1/60,tick:31,viewport,visible:{orb:true},
      frames:Array.from({length:32},(_,tick)=>({tick,objects})),orbit:null,framing,viewReady:true,
      projection:{...rect,matrix:framing.matrix},ui:[{label:'test',control:true,width:36,height:36,left:5,top:5}]}
    first??=observation
    put(join(dir,'inspection-'+size+'.json'),{observation,report:assistLayout(doc,undefined,observation,'author')})
    writeFileSync(join(dir,'layout-'+size+'.png'),png(width,height,31))
    writeFileSync(join(dir,'overlay-'+size+'.png'),png(width,height,32))
  }
  writeFileSync(join(dir,'colliders.png'),readFileSync(join(dir,'overlay-390x844.png')))
  put(join(dir,'colliders.json'),{initial:first!.frames[0],current:first!.frames.at(-1),projection:first!.projection})
  put(join(dir,'requests.json'),['dist','dist-test'].map(build=>({build,errors:[],requests:['/levels/'+id+'/'+revision+'/level.json']})))
  const {captures}=readAuthorCover(doc,identity,name=>readFileSync(join(dir,name)),'author')
  const capture={...identity,captures}
  const files=tree(dir),get=(name:string)=>files.get(name)
  return {project,build,home,key,work,dir,doc,identity,put,submitted,id,revision,seed,players,hash,first,
    capture,captures,files,get}
}

export function artSubmission(base:string){
  const {work,key,project,doc,build,id,seed,revision,capture,put,hash,first,players,submitted,dir}=prepareCover(base)
  put(join(work,key+'.capture.json'),capture)
  put(join(work,key+'.visual.json'),{schemaVersion:1,id,revision,stage:'sample',instances:[{id:'orb',sample:'ball'}],
    samples:[{id:'ball',category:'sphere',size:[1.2,1.2,1.2],version:1,axes:['x','y','z'],tolerance:.08,
      fit:'procedural',purpose:'test',reference:'geometry',unit:'m',proxyTolerance:.05}]})
  const {plan,binding}=settings(project,key,doc)
  const quality=measure(doc,plan,players,first)
  const qualityHash=sha(put(join(submitted,'visual.json'),quality))
  const scene=doc.level.scene
  const input={key,hash,seed,kitHash:capture.kitHash,players,objectIds:subjects(quality,plan),
    scene,bases:visualBases(quality.objects,doc.level),...captureLayout(doc)}
  const {groups,angles}=visualPlanForViews(input)
  const views:VisualManifest={...input,schemaVersion:1,browser:'synthetic',status:'已采集',angles,views:[],states:[]}
  const body=new Group().add(new Mesh(new BoxGeometry(1,1,1)))
  for(const {viewport,shots} of groups){
    views.states.push({viewport,before:hash,after:hash})
    for(const shot of shots){
      const n=views.views.length+1
      function save(suffix:string){
        const bytes=png(viewport.width,viewport.height,suffix?1:0)
        const file='view-'+n+suffix+'.png'
        writeFileSync(join(submitted,file),bytes,{flag:'wx'})
        return {file,bytes:bytes.length,sha256:sha(bytes)}
      }
      const {camera,fit,orbit}=viewCamera(doc.level)
      fit(viewport.width,viewport.height,input.collection??false)
      if(shot.angle)orbit!.pose(shot.angle)
      camera.updateMatrixWorld()
      const pose=shot.objectId===null?describe(camera,orbit?.read()):
        describe(objectCamera(camera,body,[],shot.view,shot.basisRotation))
      views.views.push({...shot,tick:0,colliderCount:1,image:save(''),overlay:save('-overlay'),camera:pose})
    }
  }
  const viewHash=sha(put(join(submitted,'visual-views.json'),views))
  const stdout=put(join(submitted,'submission.json'),{schemaVersion:1,key,hash,binding,stage:'sample',
    objects:['orb'],kitHash:capture.kitHash,players,capture,qualityHash,viewHash})
  put(join(submitted,'command.json'),{op:'review-art',args:[key]})
  put(join(submitted,'result.json'),{exitCode:0,stdout})
  return {project,build,key,submitted,dir}
}
