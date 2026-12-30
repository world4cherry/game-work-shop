import test from 'node:test'
import assert from 'node:assert/strict'
import {resolve} from 'node:path'
import {root,index} from '../catalog.mjs'
import {materials,guide} from '../delivery/library.mjs'
import {readKit} from '../delivery/audit.mjs'
import {file} from '../delivery/files.mjs'

const bytes=materials()
const prefix='reference-library/'
const json=path=>JSON.parse(bytes.get(path))
const serial=obj=>Buffer.from(JSON.stringify(obj))
const catalog=json('case-index.json')
function draft(){
  const files=new Map([...bytes].map(([path,data])=>[prefix+path,data]))
  for(const doc of ['AGENTS.md','README.md'])files.set(doc,file(root,'delivery/'+doc+'.template'))
  const registry='runtime/contracts/registry.json'
  files.set('author/'+registry,file(resolve(root,'../workshop'),'contracts/registry.json'))
  return files
}

test('发行只取登记修订及父链，教学解法与原件逐字节一致',()=>{
  for(const e of catalog.examples){
    assert(!('engineering' in e))
    for(let rev=1;rev<=e.revision;rev++)for(const name of ['example/level','example/layout','verification/acceptance','verification/solution']){
      const p=e.id+'/'+(rev===e.revision?'':'revisions/'+rev+'/')+name+'.json'
      assert.deepEqual(bytes.get(p),file(root,p))
    }
  }
  for(const [p] of bytes)assert(!/(?:checks\/|\.mjs$|\.ts$|\.log$)/.test(p))
  assert.equal(Object.keys(catalog.byCapability).length,38)
  assert.deepEqual(catalog.byCapability['rock@1'],['F2-rock'])
  const variant=catalog.supplements.find(e=>e.code==='F2-rock')
  const find=e=>json(e.level).objects.find(o=>o.id==='blueL').prefab
  assert.equal(find(variant),'rock@1')
  assert.equal(find(catalog.examples.find(e=>e.code==='F2')),'ball@1')
  assert.equal(json(variant.verification.cases).levelId,'f2-rock')
  assert(index.applications.examples.every(e=>e.source.endsWith('.ts')))
  assert(catalog.applications.examples.every(e=>e.source.endsWith('.js')))
})
test('发行版拒绝漏掉别名示例、串版、缺失父版及导航错绑',()=>{
  const path=prefix+'case-index.json'
  const f=draft()
  // These checks are deliberately before browser-site checks.
  assert.throws(()=>readKit(f),/E_MISSING .*demo\/lessons.json/)
  f.set(path,serial({...catalog,supplements:[]}))
  assert.throws(()=>readKit(f),/E_COVERAGE rock@1/)
  const e=catalog.examples.find(e=>e.revision>1)
  const sol=prefix+e.verification.solution
  const v=draft()
  v.set(sol,serial({...json(e.verification.solution),revision:e.revision-1}))
  assert.throws(()=>readKit(v),/deep-equal/)
  const a=draft()
  a.delete(prefix+e.parentDirectory+'example/level.json')
  assert.throws(()=>readKit(a),/E_MISSING .*revisions/)
  const g=draft(),layout=json(e.layout)
  layout.navigation[0].id='not-this-project'
  g.set(prefix+e.layout,serial(layout))
  assert.throws(()=>readKit(g),/布局导航/)
})
test('发行说明保留原生操作与跨系列的应用代码，丢弃源码专用命令',()=>{
  const doc=guide('e-series/README.md','[模型](../d-series/models.ts)\n<!-- source -->\nnpm run check\n<!-- /source -->\nnode tools/level.mjs list')
  assert.match(doc,/demo\/code\/d-series\/models.js/)
  assert.match(doc,/node tools\/level.mjs list/)
  assert(!doc.includes('npm run'))
  assert.throws(()=>guide('README.md','<!-- source -->\nnode reference-library/checks/library.mjs'),/E_GUIDE/)
  assert.throws(()=>guide('README.md','node reference-library/a-series/play.mjs'),/E_GUIDE/)
  assert.throws(()=>file(root,'../workshop/package.json'),/E_PATH/)
  for(const [name,data] of bytes)if(name.endsWith('.md')){
    assert(!/\.ts\b|\.test\.mjs|\/checks\/|--offline|\.cache\/|127\.0\.0\.1:\d/.test(data.toString()),name)
  }
})
