import assert from 'node:assert/strict'
import {readFileSync,readdirSync,lstatSync} from 'node:fs'
import {sha} from './geometry.mjs'
import {subjects} from './scene-lens.mjs'

// Bind the independently checked projections to a build and its source inputs.
// A proof read on a different build must fail instead of re-labelling old pictures.
export function inputs(){
  const from=path=>new URL(path,import.meta.url)
  const build='../../workshop/dist-test/'
  const bundle=readdirSync(from(build+'assets/')).sort()
  assert(bundle.some(s=>s.endsWith('.js')))
  const paths=[
    'scene-inputs.mjs','scenes.mjs','scene-lens.mjs','browser.mjs','geometry.mjs',
    '../../workshop/experiments/lens-comparison/cases.mjs','../fixtures/manifest.json',
    ...subjects.flatMap(({id,revision})=>['level','art'].map(name=>
      '../fixtures/levels/'+id+'/'+revision+'/'+name+'.json')),
    build+'index.html',...bundle.map(name=>build+'assets/'+name)
  ]
  return Object.fromEntries(paths.map(name=>{
    const file=from(name)
    assert(lstatSync(file).isFile(),name)
    return [name,sha(readFileSync(file))]
  }))
}
