// Keep exercising the real empty-production entry points with any registered roster.
// Use a separate source tree. No changes to the live checkout or module mocks.
import {cpSync, mkdirSync, mkdtempDisposableSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {root, regular, registry, sha} from '../scripts/paths.mjs'
import {foundationBytes} from './fixture-manifest.mjs'

export function emptyView(t) {
  const cache = join(root, 'workshop/.cache')
  mkdirSync(cache, {recursive:true})
  const tmp = mkdtempDisposableSync(join(cache, 'empty-production-'))
  t.after(() => tmp.remove())
  const dir = tmp.path
  for (const name of ['scripts','qa/retired-plan.mjs','qa/camera','qa/dual','qa/fixture-manifest.mjs',
    ...['tools','workbench','contracts','engine','player','capabilities','qa','experiments/lens-comparison',
      'package.json','tsconfig.json'].map(n=>'workshop/'+n)]) {
    cpSync(join(root,name), join(dir,name), {recursive:true})
  }
  const fixture = foundationBytes(regular(registry))
  mkdirSync(join(dir,'qa/fixtures'), {recursive:true})
  writeFileSync(join(dir,'qa/fixtures/manifest.json'), fixture)
  const write = (p,data) => writeFileSync(join(dir,p), JSON.stringify(data))
  write('scripts/source-policy.json', {mode:'foundation'})
  const tool = (name,data) => write('workshop/tools/'+name+'.json',data)
  const {lab, gallery, interaction, sample} = JSON.parse(regular(join(root,'workshop/tools/suites.json')))
  tool('suites',{current:[],history:[],lab,gallery,interaction,sample})
  tool('review-scope',{schemaVersion:1,defaultKey:null,entries:[],dataRef:'content-v1-'+sha(fixture)})
  tool('candidate-cases',{})
  tool('review-policy',{})
  return {workshop:join(dir,'workshop'), load:name => import(pathToFileURL(join(dir,name)).href)}
}
