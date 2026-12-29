import {expect,it} from 'vitest'
import {spawnSync} from 'node:child_process'
import {mkdirSync,mkdtempDisposableSync,readFileSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'

const workshop=resolve(import.meta.dirname,'..')
const source=resolve(workshop,'../art-review/catalog')
const id='cozy-home/thermostat@1'
const sha256='c9e2f0683e226993b5d353e01aae0b3de9abb0a2a70e872be7fe394240cabba8'
const model='objects/'+sha256+'.glb'
const query=['assets','恒温器','--action','rotate']

// Keep the pinned metadata for every row and install a single model.
// This also checks that verification is limited to the selected asset.
function catalog(context,damage){
  const cache=join(workshop,'.cache')
  mkdirSync(cache,{recursive:true})
  const tmp=mkdtempDisposableSync(join(cache,'asset-discovery-'))
  context.onTestFinished(()=>tmp.remove())
  mkdirSync(join(tmp.path,'objects'))
  for(const name of ['assets.json','approved.json','grab3d.json',model]){
    let bytes=readFileSync(join(source,name))
    // Whitespace keeps JSON valid, so only the pinned bytes can reject it.
    // Change the model in place in memory to keep its declared length.
    if(name===damage){
      if(name===model)bytes[bytes.length-1]^=1
      else bytes=Buffer.concat([bytes,Buffer.from(' ')])
    }
    writeFileSync(join(tmp.path,name),bytes,{flag:'wx'})
  }
  return tmp.path
}

function run(root,args,status){
  const child=spawnSync(process.execPath,['--import','tsx','contracts/author.ts',...args],{
    cwd:workshop,encoding:'utf8',windowsHide:true,timeout:15000,
    env:{...process.env,NODE_OPTIONS:'',NODE_PATH:'',CATALOG:root}
  })
  if(child.error)throw child.error
  expect(child.status,child.stderr||child.stdout.slice(0,500)).toBe(status)
  return child
}

it('resolves a single verified thermostat and links the same dial calibration as author parts',context=>{
  const root=catalog(context)
  const found=JSON.parse(run(root,query,0).stdout)
  const full=JSON.parse(run(root,['parts',id],0).stdout)
  expect(full).toMatchObject({asset:id,status:'verified',sha256,bytes:320072,license:'CC0-1.0'})
  const dial=full.parts.find(p=>p.partId==='dial')
  expect(dial).toMatchObject({status:'verified',access:'drive',joint:{unit:'deg',range:[-90,90]}})
  const profile=full.profiles.find(p=>p.partId===dial.partId)
  expect(profile).toMatchObject({id:'thermostat-dial@1',asset:id,modelHash:sha256,
    partsHash:full.descriptor.sha256,range:[-90,90]})
  expect(Object.keys(profile.anchors)).toEqual(['rim'])
  expect(found).toMatchObject({status:'需验证',action:'rotate@1',matched:1,restricted:0,results:[{
    id:full.asset,sha256:full.sha256,bytes:full.bytes,license:full.license,
    parts:[{partId:dial.partId,state:'drivable',actions:['rotate@1'],unit:dial.joint.unit,range:dial.joint.range,
      profiles:[{id:profile.id,anchors:['rim'],range:profile.range}]}]
  }]})
},35000)

for(const [code,file] of [
  ['E_CATALOG','assets.json'],
  ['E_PROOF','grab3d.json'],
  ['E_HASH',model]
])it('rejects '+code+' without returning a fallback model',context=>{
  const child=run(catalog(context,file),query,1)
  expect(JSON.parse(child.stdout)).toMatchObject({
    status:'受限',code:'E_PART_SOURCE',results:[],reason:expect.stringContaining(code)
  })
},20000)

it('rejects an action flag without a value instead of broadening the query',context=>{
  const child=run(catalog(context),['assets','恒温器','--action'],1)
  expect(child.stderr+child.stdout).toContain('E_ASSET_QUERY')
},20000)
