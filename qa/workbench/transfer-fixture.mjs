// Batch-only fixture based on tools/transfer.test.mjs. Use real data validators
// and the batch CLI without preparing a release ZIP or using an existing delivery.
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {copyFileSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {dirname,join} from 'node:path'
import {buildTools} from '../../workshop/tools/release-tools.mjs'

export const id='probe',revision=7,key=id+'@'+revision,seed=35
const prefix='data/levels/'+id+'/'+revision+'/'
export const sha=data=>createHash('sha256').update(data).digest('hex')
export const save=(file,data)=>{
  mkdirSync(dirname(file),{recursive:true})
  writeFileSync(file,typeof data==='string'?data:JSON.stringify(data)+'\n')
}
// Compile the actual standalone validators. Stubs for display-only modules
// make an accidental attempt to open a browser fail in this static test.
export async function kit(root){
  const out=join(root,'runtime')
  await buildTools(out)
  const put=(path,data)=>save(join(root,path),data)
  for(const name of ['package.json','runtime/package.json'])put(name,{type:'module',version:'1.2.0-rc.2'})
  put('runtime/kit.json',{players:{release:sha('release'),observe:sha('observe')},budget:{}})
  mkdirSync(join(out,'catalog'),{recursive:true})
  for(const file of Object.keys(JSON.parse(readFileSync('tools/intake-pins.json','utf8'))))
    copyFileSync(join('../art-review/catalog',file),join(out,'catalog',file))
  put('node_modules/playwright-core/package.json',{})
  put('node_modules/playwright/package.json',{type:'module',main:'index.mjs'})
  put('node_modules/playwright/index.mjs','export const chromium={}')
  put('licenses/test.txt','test')
  mkdirSync(join(root,'tools'))
  copyFileSync('author/tools/files.mjs',join(root,'tools/files.mjs'))
  copyFileSync('tools/transfer.mjs',join(root,'tools/transfer.mjs'))
  copyFileSync('tools/batch.mjs',join(root,'tools/batch.mjs'))
  copyFileSync('author/tools/level.mjs',join(root,'tools/level.mjs'))
  const inventory=createRequire(import.meta.url)(join(root,'tools/files.mjs')).inventory()
  put('runtime-manifest.json',inventory)
  put('CONTENTS.sha256',[...Object.keys(inventory),'package.json','runtime-manifest.json'].sort()
    .map(n=>sha(readFileSync(join(root,n)))+'  '+n+'\n').join(''))
}
export function draft(project){
  const put=(name,data)=>save(join(project,prefix+name+'.json'),data)
  const common={schemaVersion:1,revision,seed},levelId=id
  put('level',{...common,id,scene:{template:'studio@1',gravity:[0,-9.81,0],art:'art@1'},
    objects:[{id:'item',prefab:'box@1',position:[0,0,0],physics:{type:'fixed'},
      behaviors:[{type:'click',action:'toggle'}]}],zones:[],
    winCondition:{type:'compare',target:'item',property:'on',op:'==',value:true},onWin:[{type:'showSuccess'}]})
  put('solution',{...common,levelId,timeoutMs:3000,steps:[{type:'click',target:'item',durationMs:50,timeoutMs:1000}]})
  put('acceptance',{...common,levelId,cases:[{id:'initial',source:'author',initial:'reset',steps:[],observeMs:220,
    expected:{settlements:0,tolerance:0,raw:{'objects/item/on':false}}}]})
  put('layout',{schemaVersion:1,title:'测试',task:'合成数据',credit:'测试',palette:{sky:'#112233',base:'#333333',accent:'#777777'},
    navigation:[],placements:[],models:[{bind:'item',parts:[{shape:'box',at:[0,0,0],size:[1,1,1],color:'#AABBCC'}]}]})
  save(join(project,'selfcheck',key+'.input.json'),{...common,levelId,intents:[{kind:'solution',caseId:'solve',step:0,object:'item'}]})
  save(join(project,'selfcheck',key+'.visual.json'),{schemaVersion:1,id,revision,stage:'graybox',samples:[],instances:[]})
  save(join(project,'budget.json'),'\uFEFF{"level": 999999}\r\n')
  for(const n of ['art.json','resources.json','preview.webp'])save(join(project,prefix+n),'OLD_RENDER')
  save(join(project,'selfcheck',key+'.capture.json'),'OLD_CAPTURE')
  save(join(project,'evidence','run.json'),'OLD_RUN')
}
