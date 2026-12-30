import assert from 'node:assert/strict'
import {lstatSync,realpathSync,readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {createHash} from 'node:crypto'

export const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
export function file(dir,path){
  assert(/^[\w.-]+(?:\/[\w.-]+)*$/.test(path)&&!path.split('/').some(p=>/^\.+$|\.$/.test(p)),'E_PATH '+path)
  const f=resolve(dir,path)
  const stat=lstatSync(f)
  assert(stat.isFile()&&stat.nlink===1&&realpathSync.native(f)===f,'E_FILE '+path)
  return readFileSync(f)
}
