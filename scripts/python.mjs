import {spawnSync} from 'node:child_process'
const [script,...args] = process.argv.slice(2)
const result = spawnSync(process.env.WORKSHOP_PYTHON || 'python',
  ['-I','-B','-X','utf8',script,...args],{stdio:'inherit',windowsHide:true})
if (result.error) throw result.error
process.exitCode = result.status ?? 1
