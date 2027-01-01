import test from 'node:test'
import assert from 'node:assert/strict'
import {resolve} from 'node:path'
import {root} from '../catalog.mjs'
import {file,sha} from '../delivery/files.mjs'
import {workbookFiles,classify,installedParts,connect} from '../delivery/resources.mjs'

const assets=JSON.parse(file(resolve(root,'../art-review/catalog'),'assets.json')).assets
const byId=id=>assets.find(a=>a.id===id)

test('选材只使用本次独立登记的原表，按来源核对编号和数量',()=>{
  const workbooks=workbookFiles()
  const sources=JSON.parse(file(root,'art-resources/sources.json'))
  const {sources:expected}=JSON.parse(file(root,'checks/art-inventory.json'))
  assert.equal(workbooks.size,Object.keys(expected).length)
  assert.deepEqual(Object.fromEntries(sources.map(s=>[s.id,[s.prefix,s.count]])),
    Object.fromEntries(Object.entries(expected).map(([id,r])=>[id,[r.prefix,Object.values(r.statuses).reduce((a,b)=>a+b,0)]])))
  for(const s of sources){
    const data=workbooks.get(s.file)
    assert.equal(data.subarray(0,8).toString('hex'),'d0cf11e0a1b11ae1')
    assert.equal(sha(data),s.sha256)
  }
})
test('GLB 不能自动安装，许可冲突或未知先拦截',()=>{
  const row={id:'RC-1515',license:'CC BY 4.0',format:'GLB'}
  assert.equal(classify(row),'external-glb')
  assert.equal(classify({...row,format:'USD'}),'convert')
  assert.equal(classify({...row,license:'Apache 2.0\n授权待核实'}),'review')
  assert.equal(classify({...row,license:null}),'review')
  assert.throws(()=>classify({...row,license:''},{}),/E_ART_LICENSE/)
})
test('同名、同一母件和旧版来源不能代替确定的安装身份',()=>{
  const book=byId('cozy-parts/book-red@1')
  const row={id:'CZ-0481',source:'grab3d-cozy',name:'红色书本',sourceUrl:book.source,
    modelSha256:book.sha256,sourceBytes:book.bytes,license:book.license,format:'GLB'}
  const other={...row,id:'sibling',modelSha256:'0'.repeat(64)}
  const [first,second]=connect([row,other],[book])
  assert.equal(first.builtIn.id,book.id)
  assert.equal(second.builtIn,null)
  assert.throws(()=>connect([row,row],[book]),/E_ART_AMBIGUOUS/)
  assert.throws(()=>connect([other],[book]),/E_ART_UNMATCHED/)
  assert.throws(()=>connect([{...row,sourceUrl:'https://grab3d.com/'}],[book]),/E_ART_IDENTITY/)
  const toaster=byId('nvidia-simready/appliance-toaster-a01@1')
  const sr={source:'nvidia-simready',id:'SR-0039',format:'USD',license:'CC BY 4.0',
    directory:'appliance_toaster_a01',sourceUrl:toaster.source}
  const [match]=connect([sr],[toaster])
  assert.equal(match.builtIn.parts.filter(p=>p.actions.length).length,3)
  assert.throws(()=>connect([{...sr,sourceUrl:sr.source.replace(/\/tree\/\w+/,'/tree/main')}],[toaster]),/E_ART_UNMATCHED/)
})
test('驱动必须同时满足标定、访问权限和同版动作',()=>{
  const p={partId:'p',access:'drive',status:'verified',supports:['press@1','press@9']}
  const rec={status:'verified',installed:['press@1'],parts:[p,{...p,status:'pending'},{...p,access:'readOnly'}]}
  assert.deepEqual(installedParts(rec).map(p=>p.actions),[['press@1'],[],[]])
  assert.throws(()=>installedParts({...rec,status:'forbidden'}),/E_ART_PARTS/)
})
