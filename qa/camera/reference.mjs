// Formal modes only. Refuse to compare a fixture capture to an unidentified
// directory, even if a copied plan and its adjacent log agree with each other.
import assert from 'node:assert/strict'
import {readFileSync,realpathSync} from 'node:fs'
import {join} from 'node:path'
import {verifyCheckout} from '../../scripts/verify-clean.mjs'
import {registration,verifyFiles,verifyOpening,bindCT,bindCandidate} from '../dual/rt-registration.mjs'
import {sha} from './geometry.mjs'

export function cameraReference(project,input){
  const src=join(input,'src'),work=join(src,'workshop')
  assert.equal(realpathSync.native(src),src)
  assert.notEqual(src,realpathSync.native(project),'E_INDEPENDENT')
  const reg=registration()
  const a=verifyCheckout(project),b=verifyCheckout(src)
  assert.deepEqual([a.commit,a.tree,a.content],[b.commit,b.tree,b.content])
  const read=p=>readFileSync(join(input,p))
  const pinned=read('logs/pin.json')
  verifyFiles(JSON.parse(pinned),a.entries,b.entries)
  const record=read('logs/planCT.log').toString().trim().split(/\r?\n/).at(-1)
  const pin=bindCT(reg,work,record)
  const candidate=bindCandidate(reg,work)
  const seal=read('review/seal.json')
  verifyOpening(reg,JSON.parse(read('opened.json')),seal,candidate,pin,sha(pinned))
  const raw=readFileSync(join(work,record.split(' ')[0],'plan.json'))
  assert.equal(sha(raw),pin,'E_CT_PIN')
  const build=JSON.parse(raw).source.build
  assert.match(build,/^evidence\/controlled-[\w-]+$/)
  const reference=join(work,build)
  assert.equal(realpathSync.native(reference),reference)
  return {commit:a.commit,content:a.content,seal:sha(seal),candidate,pin,reference}
}
