// Record each subprocess once. Keep console output separate from diagnostic stderr.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {openSync,closeSync,writeFileSync,readFileSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import {sha} from './matrix.mjs'

export function recorder(run) {
  const logs=join(run,'logs'), jobs=join(logs,'steps')
  const log=name=>join(logs,name+'.log')
  const lines=name=>readFileSync(log(name),'utf8').trimEnd().split(/\r?\n/)
  const entry=name=>join(jobs,name+'.json')
  const status=name=>JSON.parse(readFileSync(entry(name)))
  function ledger(){
    const rows=readdirSync(jobs).sort().map(name=>JSON.parse(readFileSync(join(jobs,name))))
    rows.sort((a,b)=>a.start.localeCompare(b.start)||a.step.localeCompare(b.step))
    writeFileSync(join(logs,'steps.jsonl'),rows.map(r=>JSON.stringify(r)+'\n').join(''),{flag:'wx'})
    return rows
  }
  async function step(name,cwd,args,options={}){
    assert(/^[\w-]+$/.test(name))
    const stderr=join(logs,name+'.stderr')
    const out=openSync(log(name),'wx'),err=openSync(stderr,'wx')
    const start=new Date().toISOString()
    let code=1,reason
    console.log(start,name)
    try{
      const proc=spawn(args[0],args.slice(1),{cwd,windowsHide:true,stdio:['ignore',out,err],
        env:{...process.env,NO_COLOR:'1',...options.env}})
      code=await new Promise((ok,fail)=>{
        proc.once('error',fail)
        proc.once('close',v=>ok(v??1))
      })
    }catch(e){reason=String(e)}
    finally{closeSync(out);closeSync(err)}
    const end=new Date().toISOString()
    writeFileSync(entry(name),JSON.stringify({step:name,start,end,status:code,command:args,reason,
      stdout:sha(readFileSync(log(name))),stderr:sha(readFileSync(stderr))})+'\n',{flag:'wx'})
    if(code){
      console.error(name,reason??readFileSync(stderr,'utf8').slice(-1300),lines(name).at(-1)?.slice(-300))
      if(!options.collect)throw Error('E_STEP '+name+' ('+code+')')
    }
    return code
  }
  return {logs,log,lines,step,ledger,status}
}
