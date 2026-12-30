// Materialize a separate author project. Never change the registered revision.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {index,lesson,readJSON,roster} from './catalog.mjs'

export function makeVariant(code,catalog=index){
  const entries=roster(catalog)
  const s=entries.get(code)
  assert(s?.base,'未登记的兼容变体 '+code)
  const base=entries.get(s.base)
  const {level,layout}=lesson(base)
  const solution=readJSON(base.verification.solution),acceptance=readJSON(base.verification.cases)
  const item=level.objects.find(o=>o.id===s.object)
  assert(item&&item.prefab===s.from&&s.from!==s.to,'变体源物体或预制体不匹配')
  item.prefab=s.to
  level.id=s.id
  level.revision=s.revision
  for(const nav of layout.navigation){
    nav.id=s.id
    nav.revision=s.revision
  }
  for(const file of [solution,acceptance]){
    assert.deepEqual([file.levelId,file.revision,file.seed],[base.id,base.revision,base.seed])
    file.levelId=s.id
    file.revision=s.revision
  }
  return {level,layout,solution,acceptance}
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const [code,out,...rest]=process.argv.slice(2)
  assert(code&&out&&!rest.length,'node variant.mjs <变体代码> <新目录>')
  const files=makeVariant(code)
  const dest=resolve(out)
  mkdirSync(dest)
  for(const dir of ['example','verification'])mkdirSync(join(dest,dir))
  for(const [name,data] of Object.entries(files)){
    const dir=['solution','acceptance'].includes(name)?'verification':'example'
    writeFileSync(join(dest,dir,name+'.json'),JSON.stringify(data,null,2)+'\n',{flag:'wx'})
  }
  console.log(files.level.id+'@'+files.level.revision,dest)
}
