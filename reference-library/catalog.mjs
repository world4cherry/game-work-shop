// The author-facing index is the roster. A case keeps its code when a neighbour
// is retired. No directory scan chooses a level, a revision or the next lesson.
import assert from 'node:assert/strict'
import {existsSync,readFileSync,readdirSync} from 'node:fs'
import {join} from 'node:path'

export const root=import.meta.dirname
export const readJSON=path=>JSON.parse(readFileSync(join(root,path),'utf8'))
export const index=readJSON('case-index.json')

export function roster(catalog=index){
  const cases=new Map(),ids=new Set(),apps=new Set()
  const add=e=>{
    assert(!cases.has(e.code)&&!ids.has(e.id),'重复案例代码或 ID '+e.code)
    assert(Number.isSafeInteger(e.revision)&&e.revision>0&&Number.isSafeInteger(e.seed),'修订或种子无效 '+e.code)
    cases.set(e.code,e)
    ids.add(e.id)
  }
  for(const e of catalog.examples){
    assert(/^[A-Z][1-9]\d*$/.test(e.code)&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(e.id)
      &&e.id.startsWith(e.code.toLowerCase()+'-'),'案例代码与目录不符 '+e.code)
    add(e)
    const base=e.id+'/'
    assert.deepEqual([e.level,e.layout,e.verification.solution,e.verification.cases,e.guide],
      ['example/level.json','example/layout.json','verification/solution.json','verification/acceptance.json','README.md']
        .map(p=>base+p),e.code+' 原生文件位置')
  }
  for(const app of catalog.applications.examples){
    assert(cases.has(app.code)&&!apps.has(app.code)&&catalog.applications.bySeries[app.code[0]],
      '试玩登记无效 '+app.code)
    assert([app.title,app.guide,app.source,app.scope].every(v=>typeof v==='string'&&v.trim()),
      '试玩标题、教材、入口或说明缺失 '+app.code)
    apps.add(app.code)
  }
  for(const e of cases.values()){
    assert.equal(apps.has(e.code),Object.hasOwn(catalog.applications.bySeries,e.code[0]),e.code+' 试玩登记不匹配')
  }
  for(const key of Object.keys(catalog.applications.bySeries)){
    assert([...apps].some(code=>code[0]===key),'系列没有可装配案例 '+key)
  }
  for(const s of catalog.supplements){
    const parent=cases.get(s.base)
    assert(parent&&!parent.base&&s.baseRevision===parent.revision&&s.seed===parent.seed,
      '变体必须指定确切的基准案例、修订和种子 '+s.code)
    assert(/^[A-Z][1-9]\d*-[a-z0-9]+$/.test(s.code)&&s.id===s.code.toLowerCase()&&s.revision===1,'变体编号无效')
    add(s)
  }
  return cases
}

// Scan solely for omissions. Never infer a code or select a revision from disk.
export function checkInventory(catalog=index,directory=root){
  const folders=readdirSync(directory,{withFileTypes:true}).filter(d=>d.isDirectory()&&
    (/^[a-z]\d+-/.test(d.name)||existsSync(join(directory,d.name,'example')))).map(d=>d.name)
  assert.deepEqual(folders.sort(),catalog.examples.map(e=>e.id).sort(),'案例目录与登记不符')
  const apps=readdirSync(directory).filter(dir=>/^[a-z]-series$/.test(dir)).map(dir=>dir[0].toUpperCase())
  assert.deepEqual(apps.sort(),Object.keys(catalog.applications.bySeries).sort(),'试玩系列与登记不符')
}

export function selectSeries(series,only,catalog=index){
  const cases=roster(catalog)
  const entries=catalog.applications.examples.filter(a=>a.code[0]===series).map(a=>cases.get(a.code))
  const chosen=entries.filter(e=>only===undefined||only===e.code.toLowerCase())
  assert(chosen.length,'无可装配案例 '+(only??series)+'。可选 '+entries.map(e=>e.code.toLowerCase()).join('、'))
  return chosen
}

export function lesson(entry,read=readJSON){
  const {id,revision,seed}=entry
  const level=read(entry.level),layout=read(entry.layout)
  assert.deepEqual([level.id,level.revision,level.seed],[id,revision,seed],entry.code+' 规则身份')
  assert(layout.navigation.length,entry.code+' 布局缺少导航')
  for(const nav of layout.navigation){
    assert(nav.revision===revision&&(nav.id===undefined||nav.id===id),entry.code+' 布局导航与规则不符')
  }
  return {level,layout}
}
