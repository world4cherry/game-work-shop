// Build source-identical and mutated simulation modules in separate in-memory bundles.
// No player, no browser, no production writes, no credit towards input coverage.
import {dir,o,hash,eq,root,save,json,identity,fs} from './rt-base.mjs'
import {runFaults,faults} from './fault-probe.mjs'

const seal=json(dir+'/seal.json')
eq(identity(o),seal.identities)
const out=fs.mkdtempSync(dir+'/fault-'),results=[]
save(out+'/intent.json',{at:new Date().toISOString(),seal:hash(dir+'/seal.json'),
  script:hash(root+'/rt-fault.mjs'),probe:hash(root+'/fault-probe.mjs'),faults})
try{
  await runFaults(o.work,out,results)
  eq(identity(o),seal.identities)
  save(out+'/pass.json',{at:new Date().toISOString(),results})
  console.log(out,results.map(row=>[row.id,row.valid,row.verdict]))
}catch(e){
  save(out+'/failure.json',{results,error:String(e.message),stack:String(e.stack).slice(-1500)})
  console.error(out,String(e.message),String(e.stack).slice(-600));process.exitCode=1
}
