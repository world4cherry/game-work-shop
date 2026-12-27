import {join,resolve} from 'node:path'
import {verifyCheckout} from '../../scripts/verify-clean.mjs'
import {dir,o,hash,assert,eq,protocol,planHash,fs,save,identity,root,repo,read,sha,candidate,ctPlan,reg,lines} from './rt-base.mjs'
import {verifyFiles,verifySeal} from './rt-registration.mjs'

const main=verifyCheckout(repo), copy=verifyCheckout(o.src)
const bytes=read(join(o.log,'pin.json')),pin=sha(bytes)
verifyFiles(JSON.parse(bytes),main.entries,copy.entries)
eq([main.commit,main.tree],[reg.commit,reg.tree])
eq([copy.commit,copy.content],[main.commit,main.content])
eq(resolve(o.log),resolve(o.platformRoot,'logs'))
eq(dir,resolve(o.platformRoot,'review'))
const [where]=lines(o.log+'/planCT.log').at(-1).split(' ')
eq(fs.readdirSync(join(o.work,where)),['plan.json'],'CT already started')
const identities=identity(o)
for(const [p,h] of Object.entries(protocol.inputs))eq(hash(join(o.src,p)),h)
const preexisting=fs.readdirSync(join(o.work,'evidence'))
const build=JSON.parse(read(join(o.work,where,'plan.json'))).source.build
eq(preexisting.sort(),[where.slice(9),build.slice(9)].sort(),'fresh build and plan only')
assert(!fs.existsSync(o.win)&&!fs.existsSync(o.probe))
for(const name of ['current','history','independent41','runCT','delay','parallel18'])
  assert(!fs.existsSync(join(o.log,name+'.log')),'already started '+name)
const checks=['base','oracle','seal','registration'].map(k=>[k,hash(join(root,'rt-'+k+'.mjs'))])
const seal={at:new Date().toISOString(),planHash,pin,candidate,ctPlan,identities,preexisting,
  commit:reg.commit,tree:reg.tree,node:reg.node,dirty:false,edge:protocol.environment.version,
  suites:protocol.currentRTplans,checks}
verifySeal(reg,candidate,seal)
fs.mkdirSync(dir)
save(join(dir,'seal.json'),seal)
console.log(seal.at,hash(join(dir,'seal.json')))
