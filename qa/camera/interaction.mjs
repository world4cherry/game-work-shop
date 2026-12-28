// One entry for the comparison pair. Run from workshop/ with node --import tsx.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {run,hash,store} from './browser.mjs'
import {choice,controls,lenses} from './actions.mjs'
import {layout} from './layout.mjs'
import {reach} from './far-touch.mjs'
import {switches} from './switch.mjs'
import {play,replay} from './play.mjs'
import {checkPublic,publicPage,offline} from './offline.mjs'

assert.equal(process.argv.length,5,'interaction.mjs <observe.html> <release.html> <newOut>')
const [observe,release,output]=process.argv.slice(2).map(path=>resolve(path))
const digests=()=>({observe:hash(readFileSync(observe)),release:hash(readFileSync(release))})
const sizes=[[1280,720,1],[360,800,2],[390,844,2],[430,932,1],[844,390,2]]
const plan=[]
function add(task,[width,height,dpr],code='C'){
  const id=['play','offline','replay'].includes(task)?'gallery':'interaction'
  const edition=['offline','replay'].includes(task)?'release':'observe'
  const touch=width!==1280,key=[task,code,width].join('-')
  plan.push({key,task,id,edition,code,width,height,dpr,touch})
}
assert.deepEqual(lenses,['A','B','C'])
for(const size of sizes.slice(0,2)){
  for(const task of ['play','reach'])for(const code of lenses)add(task,size,code)
  add('offline',size)
  for(const code of lenses)add('replay',size,code)
}
for(const size of sizes)add('switches',size)
add('layout',sizes[0],'A')
assert.equal(new Set(plan.map(r=>r.key)).size,26)

await run(output,async({browser,dir,info,open})=>{
  const result={ok:false,status:'failed',inputs:digests(),planned:plan.length,cases:info.cases}
  const gestures=new Map()
  try{
    assert.notEqual(result.inputs.observe,result.inputs.release)
    store(dir,'plan.json',{inputs:result.inputs,plan})
    for(const row of plan){
      const {key,edition,task,touch,width,code}=row
      const record={...row,inputs:[],errors:[]}
      const match=width+'-'+code
      let page,gesture
      const shot=name=>page.screenshot({path:join(dir,key+'-'+name+'.png'),timeout:4500})
      try{
        if(edition==='release')page=await publicPage(browser,release,record)
        else{
          const host=await open({...row,file:observe})
          page=host.page
          record.errors=host.errors
        }
        const control=await controls(page,touch,record.inputs)
        const context={page,control,record,shot,dir}
        if(task==='replay'){
          await control.button(choice(code))
          await checkPublic(page,'gallery',code,true,true)
          await replay(context,gestures.get(match))
        }else gesture=await ({play,reach,switches,layout,offline})[task](context)
        await shot('passed')
        assert.deepEqual(record.errors,[])
        if(task==='play')gestures.set(match,gesture)
        record.pass=true
      }catch(error){
        record.failure=error.stack
        record.pass=false
        if(page)await shot('failure').catch(e=>record.errors.push(e.message))
      }finally{
        if(page)await page.close()
        store(dir,key+'.json',record)
        info.cases.push({key,pass:record.pass,error:record.failure})
        console.log(key,record.pass?'PASS':'FAIL '+record.failure?.slice(0,350))
      }
    }
    assert.deepEqual(result.endInputs=digests(),result.inputs)
    assert.equal(info.cases.length,plan.length)
    const failed=info.cases.filter(c=>!c.pass)
    assert.equal(failed.length,0,failed.map(c=>c.key).join(', '))
    result.status='passed'
    result.ok=true
  }finally{
    store(dir,'result.json',result)
  }
})
