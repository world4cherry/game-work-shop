import {resolve} from 'node:path'
import {windowArgs as argumentsFor} from './matrix.mjs'
import {registration as loadRegistration,bindCandidate,bindCT,verifyOpening} from './rt-registration.mjs'
import {assert,fs,eq,read,json,hash,lines,tree,sha} from './rt-files.mjs'
export * from './rt-files.mjs'
const [platform,logs,registration,output]=process.argv.slice(2)
assert(platform&&logs&&registration&&output,'Pass candidate parent, log root, QA plan directory and new review directory')
export const dir=resolve(output),o={platformRoot:resolve(platform),src:resolve(platform,'src'),work:resolve(platform,'src/workshop'),log:resolve(logs),win:resolve(platform,'touch-independent'),probe:resolve(platform,'touch-check-env')}
export const reg=loadRegistration(resolve(registration))
export const {planHash,protocol,expected,commit:expectedCommit}=reg
export const candidate=bindCandidate(reg,o.work)
export const ctPlan=bindCT(reg,o.work,lines(o.log+'/planCT.log').at(-1))
if(fs.existsSync(dir+'/seal.json')||fs.existsSync(o.platformRoot+'/opened.json')){
 verifyOpening(reg,json(o.platformRoot+'/opened.json'),read(dir+'/seal.json'),candidate,ctPlan,hash(o.log+'/pin.json'))
}
export const refs=protocol.currentRTplans
export const reviewFiles=['rt-base','rt-files','rt-oracle','support-witness','rt-seal','rt-registration','digest','matrix',
  'input-contract','input-geometry','ct-input','ct-expect','ct-review',
  'rt-observe','rt-touch','rt-probes','rt-challenge','rt-fault','fault-probe','rt-controls','rt-review']
export const expList=[...Object.keys(refs).map(k=>[k,k]),['independent','current']]
export const stepLogs={current:'audit-current',history:'audit-history',lab:'audit-lab',gallery:'audit-gallery',independent:'review-independent'}
export const identityKeys=['production','qa/fixtures','scripts','workshop/engine','workshop/contracts','workshop/player','workshop/capabilities','workshop/workbench','workshop/tools','workshop/experiments','workshop/qa']
export function sourceManifests({src,work}){
 const core=['package.json','package-lock.json','index.html','tsconfig.json']
 const result={root:tree(work,core)}
 for(const key of identityKeys)result[key]=tree(src+'/'+key)
 for(const d of ['dist','dist-test','dist-desk'])result[d]=tree(work+'/'+d)
 return result
}
export function identity({src,work}){
 const m=sourceManifests({src,work})
 return Object.fromEntries(Object.entries(m).map(([k,s])=>[k,sha(s)]))
}
export const key=row=>[row.key,row.group,row.mode,row.seed,row.caseId,row.offset,row.expectedSettlements].join('/')
export function windowArgs(seed,offset){return argumentsFor(protocol.focus,seed,offset)}
