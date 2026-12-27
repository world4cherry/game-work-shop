// Optional isolated diagnosis only. Never enabled by the registered RT runner.
import {constants,getPriority,setPriority} from 'node:os'
import {realpathSync,mkdirSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {resolve,join} from 'node:path'
import assert from 'node:assert/strict'

if(process.platform==='win32' && process.env.TOUCH_CHECK==='touch-dispatch'
    && process.argv[1] && resolve(process.argv[1])===fileURLToPath(new URL('../../workshop/tools/replay.ts',import.meta.url))){
  assert(!process.env.TOUCH_TIMER_LOG,'Never use a diagnostic profile in a registered run')
  const root=fileURLToPath(new URL('../..',import.meta.url))
  const dir=join(root,'.cache','dispatch')
  mkdirSync(dir,{recursive:true})
  assert.equal(realpathSync.native(dir),dir)
  const before=getPriority()
  process.once('exit',()=>setPriority(before))
  setPriority(constants.priority.PRIORITY_ABOVE_NORMAL)
  const during=getPriority()
  assert.equal(during,constants.priority.PRIORITY_ABOVE_NORMAL)
  const at=Date.now(),pid=process.pid
  writeFileSync(join(dir,at+'-'+pid+'.json'),JSON.stringify({at,pid,before,during})+'\n',{flag:'wx'})
}
