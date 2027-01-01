// Run on a fresh detached full kit with a trusted restoration ZIP.
// Use only public CLI operations after staging explicit old project inputs.
import {readFileSync,writeFileSync,mkdirSync,readdirSync,existsSync,renameSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'

const [path,archive,trusted,...args]=process.argv.slice(2)
assert(path&&archive&&/^[a-f0-9]{64}$/.test(trusted)&&!args.length,'edition.mjs <kit> <archive> <sha256>')
const root=resolve(path),author=join(root,'author'),catalog=join(author,'runtime/catalog')
const sha=b=>createHash('sha256').update(b).digest('hex')
const read=p=>JSON.parse(readFileSync(p))
const save=(p,v)=>writeFileSync(p,JSON.stringify(v,null,2)+'\n')
const id='edition-check',key=id+'@1',work=join(author,'projects',id)
assert(!existsSync(work)&&!existsSync(join(author,'optional-models')))
const env={...process.env,Path:'',PATH:'',NODE_OPTIONS:'',NODE_PATH:'',npm_config_offline:'true'}
function cli(argv,error){
  const r=spawnSync(process.execPath,['tools/level.mjs',...argv],{cwd:author,env,windowsHide:true,
    encoding:'utf8',timeout:600000,maxBuffer:24*1024*1024})
  console.log(argv.join(' '),r.status)
  if(r.error)throw r.error
  assert.equal(r.status,error?1:0,(r.stderr+r.stdout).slice(-1800))
  if(error)assert.match(r.stderr+r.stdout,error)
  else return JSON.parse(r.stdout)
}
const rows=read(join(catalog,'assets.json')).assets,old=read(join(catalog,'legacy.json')).assets
assert.deepEqual(cli(['doctor','--static']).audit,{assets:65,models:65,bytes:85771544})
assert.deepEqual([rows.length,old.length],[65,470])
const objects=readdirSync(join(catalog,'objects')).sort()
assert.deepEqual(objects,rows.map(r=>r.sha256+'.glb').sort())
assert.equal(old.some(r=>objects.includes(r.sha256+'.glb')),false)
const find=(q,...options)=>cli(['assets',q,'--workshop','..',...options])
const tea=find('杯')
assert(tea.matched>12&&tea.nextPage===2)
assert(tea.results.some(r=>r.source==='nvidia-simready'&&r.asset))
assert(new Set(tea.results.map(r=>r.source)).size>=2)
assert(['SR-0786','SR-0809'].includes(tea.results[0].id))
const phones=find('手机').results
assert(['NW-0351','NW-0365','NW-0366','NW-0367'].includes(phones[0].id))
assert(phones.some(r=>r.asset)&&phones.some(r=>r.add))
const ids=tea.results.map(r=>r.id)
for(let page=tea.nextPage;page;){
  const next=find('杯','--page',String(page))
  ids.push(...next.results.map(r=>r.id));page=next.nextPage
}
assert.equal(ids.length,tea.matched)
assert.equal(new Set(ids).size,tea.matched)
const lens=find('相机').results
assert(lens.some(r=>r.id==='NW-1199'&&r.add?.includes('--optimize')))
assert.equal(find('NW-1199','--drivable').matched,0)
const appearance=find('写实')
assert.equal(appearance.counts.installed,36)
assert.deepEqual(new Set(appearance.results.filter(r=>r.asset).map(r=>r.source)),new Set(['neoworld-10k','nvidia-simready']))
assert.equal(find('写实 手机').results[0].asset,'neoworld-10k/nw-0365@1')
const phone=find('NW-0365').results[0],mug=find('SR-0809').results[0]
assert.equal(phone.asset,'neoworld-10k/nw-0365@1')
assert(!phone.add&&phone.status==='installed'&&phone.drivable.length===0)
assert.equal(mug.asset,'nvidia-simready/dishware-mug-a01@1')
const prior=find('CZ-0009').results[0]
assert(!prior.add&&!prior.asset&&prior.route==='catalog-only'&&prior.next.includes('cozy-home/apple@1'))
const start=cli(['create',id,'4413'])
const dir=join(author,start.path),source=join(root,'reference-library/d3-harbor')
for(const name of ['level','layout','solution','acceptance']){
  const data=read(join(source,['level','layout'].includes(name)?'example':'verification',name+'.json'))
  if(name==='level')data.id=id
  else if(name!=='layout')data.levelId=id
  else{
    data.navigation[0].id=id
    data.credit='素材兼容复核'
    data.placements=['cozy-home/apple@1','cozy-parts/saucer@1',mug.asset,phone.asset,'project/nw-0045@1']
      .map((asset,i)=>({asset,position:[-2+i,.1,-1.45],extent:.36,yaw:0,pivot:'base'}))
  }
  save(join(dir,name+'.json'),data)
}
const keyboard=rows.find(r=>r.id==='neoworld-10k/nw-0045@1')
const object=keyboard.sha256+'.glb'
const add=['asset','add',key,'NW-0045','--workshop','..','--offline']
cli(add,/E_OFFLINE/)
mkdirSync(join(work,'assets/objects'),{recursive:true})
writeFileSync(join(work,'assets/objects',object),readFileSync(join(catalog,'objects',object)),{flag:'wx'})
const added=cli(add)
assert.equal(added.asset,'project/nw-0045@1')
assert.equal(added.downloadedBytes,0)
assert.equal(cli(add).reused,true)
const lock=join(work,'assets/locks/1.json'),original=readFileSync(lock)
cli(['compose',key],/E_MISSING .*apple/)
const extract=spawnSync(process.env.WORKSHOP_PYTHON||'python',['-I','-B','-X','utf8','-c',
  String.raw`import sys,json,hashlib,zipfile
from pathlib import Path
p,a,pin=Path(sys.argv[1]),Path(sys.argv[2]),sys.argv[3]
def sha(b):return hashlib.sha256(b).hexdigest()
assert sha(p.read_bytes())==pin
old=json.loads((a/'runtime/catalog/legacy.json').read_bytes())['assets']
with zipfile.ZipFile(p) as z:
 assert len(z.namelist())==len(set(z.namelist()))==len(old)==470
 for r in old:
  key='optional-models/'+r['sha256']+'.glb'
  assert z.getinfo(key).file_size==r['bytes'] and sha(z.read(key))==r['sha256']
  if r['id'] in ('cozy-home/apple@1','cozy-parts/saucer@1'):z.extract(key,a)`,
  resolve(archive),author,trusted],{encoding:'utf8',windowsHide:true})
assert.equal(extract.status,0,extract.stderr)
const apple=old.find(r=>r.id==='cozy-home/apple@1')
const pathFor=row=>join(work,'data/models',row.sha256+'.glb')
writeFileSync(pathFor(apple),Buffer.from('wrong model'),{flag:'wx'})
cli(['compose',key],/E_HASH/)
writeFileSync(pathFor(apple),readFileSync(join(author,'optional-models',apple.sha256+'.glb')))
for(const op of ['compose','draft','layout','cover','check','verified','export'])cli([op,key])
const art=read(join(dir,'art.json')),output=join(author,'output',id,'1')
const expected=art.assets.map(r=>r.sha256+'.glb').sort()
assert.equal(expected.length,5)
assert.deepEqual(readdirSync(join(output,'site/models')).sort(),expected)
const html=readFileSync(join(output,'game.html'),'utf8')
for(const row of art.assets){
  assert.equal(sha(readFileSync(pathFor(row))),row.sha256)
  assert(html.includes(readFileSync(pathFor(row)).toString('base64')))
}
for(const text of [html,readFileSync(join(output,'site/index.html'),'utf8')]){
  for(const field of ['NVIDIA','Doxi-AI','Grab3D','CC-BY-4.0','素材署名','creativecommons.org/licenses/by/4.0/'])
    assert(text.includes(field),field)
  // The offline page embeds unmodified licensing documents, including
  // textual instructions to consult the author's licence evidence.
  const content=text.replace(/<script type="application\/json" id="licenses">([\s\S]*?)<\/script>/,(_,body)=>{
    assert.equal(JSON.parse(body)['ASSETS.md'],readFileSync(join(author,'licenses/ASSETS.md'),'utf8'))
    return ''
  })
  assert(!content.includes('optional-models/')&&!content.includes('runtime/catalog/'))
  assert(!content.includes(author)&&!content.includes(process.cwd()))
}
// The detached project must remain usable after removing the temporary
// restoration medium. Keep the original media and the old project untouched.
const media=join(author,'optional-models'),detached=join(root,'restored-inputs')
assert(!existsSync(detached))
renameSync(media,detached)
assert.equal(cli(['revise',key]).key,id+'@2')
cli(['compose',id+'@2'])
assert(readFileSync(lock).equals(original))
assert.deepEqual(read(join(work,'assets/locks/2.json')).assets,JSON.parse(original).assets)
// Open an isolated copy. Fail even a successfully handled remote request.
const single=join(root,'isolated.html')
writeFileSync(single,html,{flag:'wx'})
const {chromium}=createRequire(join(author,'package.json'))('playwright')
const browser=await chromium.launch({channel:'msedge',args:['--mute-audio']})
try{
  const page=await browser.newPage({offline:true,serviceWorkers:'block'})
  const errors=[],url=pathToFileURL(single).href
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if(r.url()!==url&&!/^(blob|data):/.test(r.url()))errors.push(r.url())})
  await page.goto(url)
  await page.waitForSelector('#pause:enabled')
  assert(await page.locator('canvas').first().isVisible())
  await page.locator('#reset').click()
  await page.waitForSelector('#pause:enabled')
  await page.waitForTimeout(350)
  assert.doesNotMatch(await page.innerText('#status'),/失败/)
  assert.deepEqual(errors,[])
}finally{await browser.close()}
console.log({old:old.length,installed:rows.length,locked:added.asset,output,models:expected.length})
