// Four displays × four lenses × (one fixed and four orbit views).
// Additional limits are counted separately. Keep the ordinary G10 evidence separate.
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {run,hash,sizes,store,sample} from './browser.mjs'
import {checkRadius} from './scene-lens.mjs'
import {inputs} from './scene-inputs.mjs'

import {trial} from '../../workshop/experiments/lens-comparison/cases.mjs'
const pose=p=>p.evaluate(()=>{
  const {raw,seed,tick,frames,visuals,projection,orbit,gesture,framing,viewReady,resources}=window.observe(-2)
  return {raw,seed,tick,frames,visuals,projection,orbit,gesture,framing,viewReady,resources}
})
const extra=[
  ['low',-45,30,1],['high',-45,85,1],['out',-90,30,.75],['in',-90,85,1.8]
]
const [folder,only]=process.argv.slice(2)
await run(folder,async({open,dir,info})=>{
  info.inputs=inputs()
  const scales=new Map()
  for(const id of ['gallery','interaction'])for(const [width,height] of sizes){
    if(only&&only!==id+'-'+width)continue
    for(const code of ['legacy','A','B','C']){
      const name=[id,width,code].join('-')
      const {page,errors}=await open({id,code,width,height,visual:true})
      try{
        await page.evaluate(()=>{document.querySelector('main').style.transition='none'})
        const start=await pose(page)
        assert.equal(start.raw.id,id)
        assert.equal(start.raw.revision,id==='gallery'?1:3)
        assert.equal(start.tick,0)
        assert.equal(start.frames.length,1)
        assert.equal(!!start.orbit,id!=='gallery')
        store(dir,name+'-before.json',start)
        const rows=start.orbit?[0,-45,-90,-180].map(y=>['main',y,start.orbit.pitch,1]):[['main',0,null,1]]
        if(start.orbit&&(width===360||width===1280)&&code!=='legacy')rows.push(...extra)
        for(const [group,yaw,p,zoom] of rows){
          const pitch=p
          const key=[name,group,Math.abs(yaw)].join('-')
          const shot={objectId:null,view:'scene',matchCenter:code!=='legacy',
            angle:start.orbit?{yaw,pitch,zoom}:undefined,viewport:{width,height}}
          const seen=await page.evaluate(shot=>window.captureVisual(shot),shot)
          const {camera,colliderCount}=seen
          assert.equal(seen.tick,0)
          assert(colliderCount>0&&camera.matrix.every(Number.isFinite))
          assert.equal(camera.type,code==='B'||code==='C'?'perspective':'orthographic')
          if(shot.angle){
            for(const k of Object.keys(shot.angle))assert(Math.abs(camera.orbit[k]-shot.angle[k])<1e-6,key+' '+k)
          }else assert.equal(camera.orbit,null)
          if(shot.matchCenter){
            const groupKey=id+width
            if(!scales.has(groupKey))scales.set(groupKey,seen.centerScale)
            assert(seen.centerScale>0&&Math.abs(seen.centerScale-scales.get(groupKey))<1e-6)
            // Use the first two row vectors as an independent scale reading.
            const m=camera.matrix
            const r=checkRadius(id,code,camera.position)
            const factor=camera.type==='perspective'?r:1
            const sr=[width*Math.hypot(m[0],m[4],m[8]),height*Math.hypot(m[1],m[5],m[9])].map(v=>v/(factor*2*zoom))
            assert(sr.every(v=>Math.abs(v-seen.centerScale)<1e-6),JSON.stringify({key,sr,seen}))
          }
          const photo=async suffix=>{
            const path=key+suffix+'.png'
            const png=await page.screenshot({path:join(dir,path)})
            assert.equal(png.readUInt32BE(16),width)
            assert.equal(png.readUInt32BE(20),height)
            return {path,bytes:png.length,sha256:hash(png)}
          }
          const raw=await photo('')
          await page.evaluate(()=>{document.querySelector('#visual-overlay').hidden=false})
          const overlay=await photo('-overlay')
          assert.notEqual(raw.sha256,overlay.sha256)
          info.cases.push({key,id,width,height,code,group,shot,seen,raw,overlay})
        }
        await page.evaluate(()=>window.captureVisual(null))
        const end=await pose(page)
        store(dir,name+'-after.json',end)
        assert.deepEqual({...end,resources:null},{...start,resources:null})
        assert.deepEqual(errors,[])
        console.log(name,rows.length,'pairs')
      }finally{await page.close()}
    }
  }
  // The authored sample has an explicit support. Exercise creation of the
  // implicit support as a separate test input, outside the comparison album.
  if(!only)for(const [width,height] of sizes)for(const code of ['legacy','A','B','C']){
    const level=sample('gallery'),art=sample('gallery','art')
    level.objects=level.objects.filter(o=>o.id!=='floor')
    const table=art.placements.find(p=>p.bind==='floor')
    delete table.bind
    table.position=[0,0,0]
    const name=['support',width,code].join('-')
    const {page,errors}=await open({id:'gallery',width,height,visual:true,art,
      level:code==='legacy'?level:trial(level,code)})
    try{
      store(dir,name+'-before.json',await pose(page))
      const seen=await page.evaluate(viewport=>window.captureVisual({
        objectId:null,view:'scene',matchCenter:false,viewport}),{width,height})
      assert.equal(seen.colliderCount,2,name)
      await page.evaluate(()=>window.captureVisual(null))
      store(dir,name+'-after.json',await pose(page))
      assert.deepEqual(errors,[])
    }finally{await page.close()}
  }
  const main=info.cases.filter(c=>c.group==='main').length
  assert.equal(main,only?only.startsWith('gallery')?4:16:80)
  if(!only)assert.equal(info.cases.length-main,24)
  assert.deepEqual(inputs(),info.inputs,'capture inputs changed')
  console.log({main,extra:info.cases.length-main})
})
