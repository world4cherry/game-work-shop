import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'

// Log and package readers must not need a deployment, roster or test plan.
export const project=fileURLToPath(new URL('../../',import.meta.url))
export const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
