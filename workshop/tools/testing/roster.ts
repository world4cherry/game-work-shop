// Synthetic operator deliveries for protocol tests only. Keep the fixture's
// real cover, author negatives and solution. No production content is read.
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {fixtureLevels} from '../project-paths.mjs'
import {verifyDelivery} from '../production'

export function makeProbe(base:string,id:string,revision:number) {
  const source=resolve(fixtureLevels,'lab','1')
  const dir=resolve(base,id,String(revision))
  mkdirSync(dir,{recursive:true})
  for(const name of ['level','solution','acceptance']){
    const doc=JSON.parse(readFileSync(resolve(source,name+'.json'),'utf8'))
    doc[name==='level'?'id':'levelId']=id
    doc.revision=revision
    if(name==='level')doc.scene.title='目录测试 '+id+' '+revision
    writeFileSync(resolve(dir,name+'.json'),JSON.stringify(doc))
  }
  writeFileSync(resolve(dir,'preview.webp'),readFileSync(resolve(source,'preview.webp')))
  const {resources}=verifyDelivery(dir,{draft:true})
  writeFileSync(resolve(dir,'resources.json'),JSON.stringify(resources))
  return dir
}
