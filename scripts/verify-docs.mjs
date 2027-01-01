import assert from 'node:assert/strict'
import {readFileSync,readdirSync,realpathSync,statSync} from 'node:fs'
import {resolve,dirname,relative,isAbsolute} from 'node:path'
import {root} from './paths.mjs'

const read=file=>readFileSync(resolve(root,file),'utf8')
const json=file=>JSON.parse(read(file))
const docs=readdirSync(resolve(root,'docs')).sort()
assert.deepEqual(docs,[
  '01-产品需求规格.md','02-验收标准.md','03-系统架构设计.md','04-功能模块设计.md',
  '05-数据协议设计.md','06-测试与验证方案.md','07-构建与发布规范.md',
  '10-已知问题及后续计划.md','11-研发团队及协作规范.md'
])
const indices=n=>Array.from({length:n},(_,i)=>String(i+1).padStart(2,'0'))
// Author-package links target its assembled directory and are checked there.
const files=['README.md','AGENTS.md',...docs.map(x=>'docs/'+x),
  ...['qa/trials','qa/author','qa/camera','qa/dual','qa/foundation','qa/foundation/bench',
      'art-review/catalog','art-review/author','art-review/simready','workshop/workbench','workshop/workbench/catalog',
      'workshop/contracts','workshop/tools'].flatMap(dir=>
    readdirSync(resolve(root,dir)).filter(name=>name.endsWith('.md')).map(name=>dir+'/'+name))]
const base=realpathSync.native(root)
let links=0
for(const file of files){
  const md=read(file)
  assert(/^# [^\r\n]+/.test(md)&&!md.includes('\uFFFD'),file)
  for(const [,url] of md.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)){
    if(/^https?:\/\//.test(url))continue
    const name=decodeURIComponent(url.split('#')[0])
    assert(name&&!isAbsolute(name),'non-portable link in '+file)
    const to=realpathSync.native(resolve(root,dirname(file),name))
    const rel=relative(base,to).replaceAll('\\','/')
    assert(!isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('../')&&!rel.startsWith('.git/'),file+' -> '+url)
    assert(statSync(to).isFile()||statSync(to).isDirectory())
    links++
  }
}
const spec=read('docs/'+docs[0]),accept=read('docs/'+docs[1])
for(const id of indices(11)){
  assert(spec.includes('| F'+id+' |')&&accept.includes('| F'+id+' |'),'unmapped requirement F'+id)
}
for(const id of indices(20))assert(accept.includes('| N'+id+' |'),'missing N'+id)
const matrix=accept.split('\n').filter(s=>/^\| \w+ \| \x60\w+@\d+\x60 \| /.test(s))
const registry=json('workshop/contracts/registry.json')
assert.equal(matrix.length,38)
assert.equal(new Set(registry.map(row=>row.category)).size,9)
assert.deepEqual(matrix.map(line=>{
  const [,cat,ref,source,test,rule]=line.split('|').map(s=>s.trim())
  assert(source.startsWith('[')&&test.startsWith('[')&&rule,ref)
  return cat+'/'+ref.replaceAll('\x60','')
}).sort(),registry.map(r=>r.category+'/'+r.id+'@'+r.version).sort())
const schemas=readdirSync(resolve(root,'workshop/contracts')).filter(x=>x.endsWith('.schema.json'))
assert.equal(schemas.length,5)
const data=read('docs/'+docs[4])
const example=data.replaceAll('\r','').split('## 最小关卡示例\n')[1]?.split('```json\n')[1]?.split('```')[0]
assert.equal(example,read('workshop/contracts/examples/level.json').replaceAll('\r',''),'protocol example differs')
for(const schema of schemas)assert(data.includes('contracts/'+schema+')'),'missing '+schema)
const scripts=json('package.json').scripts
// The first source recipe for game authors must yield the catalogue it asks
// them to search. The stand-alone author component has no outer library.
const intro=read('README.md')
const recipe=intro.match(/^.*--candidate --version (\S+) --out (\S+)$/m)
assert(recipe?.[0].startsWith('node reference-library/delivery/build.mjs '),
  'The default game recipe must build the complete workshop')
const archive=recipe[2]+'/AI-Workshop-v'+recipe[1]+'.zip'
const unpack=intro.indexOf('Expand-Archive -LiteralPath '+archive+' ')
const search=intro.indexOf("require('./art-resources/catalog.json')")
assert(unpack>recipe.index&&search>unpack&&search<intro.indexOf('node tools/level.mjs assets '),
  'Open the outer ZIP and search its catalogue before checking installed assets')
for(const entry of ['README.md','AGENTS.md','reference-library/delivery/AGENTS.md.template',
  'reference-library/delivery/README.md.template','workshop/author/AGENTS.md.template',
  'workshop/author/README.md','workshop/author/docs/QUICKSTART.md','workshop/author/docs/ASSETS.md']){
  assert(read(entry).includes('art-resources/catalog.json'),'Missing cross-library selection path in '+entry)
  assert(!/六库|六份资源清单|7,464|\b7464\b/.test(read(entry)),'Use the packaged catalogue for scope in '+entry)
  const first=read(entry).match(/node tools\/level\.mjs assets [^`\n]+/)
  assert(first&&first[0].includes(' --workshop ..'),'First asset command must search the full workshop in '+entry)
}
// A copied introductory plan must not silently hard-code a style or supplier.
const examples=read('workshop/author/docs/ASSETS.md').matchAll(/^\x60{3}json\n([\s\S]*?)^\x60{3}/gm)
const plans=Array.from(examples,match=>JSON.parse(match[1]))
const choice=plans.find(example=>Array.isArray(example.slots))
assert(choice?.slots.length&&!('style' in choice)&&!('pack' in choice),
  'Keep the first choose example open to all installed sources')
const project=plans.find(p=>p.slots?.some(slot=>slot.keywords?.[0]?.startsWith('project/')))
assert(project&&project.slots.length===2&&project.slots.every(s=>s.exact)&&
  project.maxBytes>=10119880&&!project.style&&!project.pack&&project.slots[1].bind==='tripod','External selection example')
for(const [file,terms] of Object.entries({
  'reference-library/art-resources/README.md':['catalog-only','results[0]','GAME@1','upstreamJointHints','runtimeBytes','sources[].file'],
  'reference-library/delivery/README.md.template':['author/','图形','v1','备份'],
  'workshop/author/AGENTS.md.template':['author/','单独作者包','v1','图形'],
  'workshop/author/README.md':['author/','单独作者包','--offline','v1'],
  'workshop/author/docs/QUICKSTART.md':['author/','--project my-game@1','E_LOCK','v1'],
  'workshop/author/docs/ASSETS.md':['--workshop ..','--project my-game@1','projectMatches','whole-object','E_ACTION_UNAVAILABLE','标准错误','matched: 0','catalog-only','unclassified'],
  'workshop/author/docs/VISUAL-QUALITY.md':['processorSha256','reduction.recipe','同机位','assets/objects','project/nw-1193@1'],
  'workshop/author/docs/EXPORT.md':['E_TRANSFER_ASSET','assets/locks','单文件','回环','外网请求','重开','成品'],
  'workshop/author/docs/TROUBLESHOOTING.md':['E_WORKSHOP','E_OFFLINE','E_APPROVAL','E_RECIPE','E_LOCK','E_NO_MATCH','E_TRANSFER_ASSET','E_ORIGIN']
})){
  const doc=read(file)
  for(const term of terms)assert(doc.includes(term),'Missing '+term+' in '+file)
}
for(const id of ['setup','check','build','test','test:acceptance','verify:author','release:author',
                 'release:workshop','verify:workshop','workbench','preview']){
  assert(scripts[id]&&read('README.md').includes('npm '+(id==='test'?'':'run ')+id),'missing command '+id)
}
const trials=json('qa/trials/questions.json').tasks
let specialist=0
for(const [domain,prefix,count] of [['dual','AT',20],['camera','CA',18],['author','AU',32]]){
  const keys=read('qa/'+domain+'/README.md').split('\n').filter(row=>row.startsWith('| '+prefix))
  assert.deepEqual(keys.map(row=>row.split('|')[1].trim()),indices(count).map(n=>prefix+n))
  assert(keys.every(row=>row.split('|').slice(2,5).every(cell=>cell.trim())))
  specialist+=count
}
assert.deepEqual(trials.map(t=>t.id),['selection','transfer','repair','create','reopen'])
assert(trials.every(q=>q.text.trim().length>=20))
console.log(JSON.stringify({documents:docs.length,links,requirements:11,criteria:20,capabilities:matrix.length,
  schemas:schemas.length,trials:trials.length,specialist}))
