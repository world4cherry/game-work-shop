import {it,expect,vi} from 'vitest'
import {mkdtempDisposableSync,readFileSync,realpathSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {png,prepareCover} from '../../qa/art-fixture'
import {auditAuthorCover,readAuthorCover} from '../../tools/kit-inspection'
import {measure,settings} from '../../tools/author-quality'
import * as views from '../../tools/visual-views-audit'
import {sha} from '../catalog/manifest'
import {createReview,openArt} from './review'

it('refuses a same-size swapped cover pair before sample review, even without an instance check',()=>{
  using tmp=mkdtempDisposableSync(join(realpathSync.native(tmpdir()),'art-frame-'))
  const {project,build,home,key,work,dir,doc,identity,put,submitted,id,revision,players,hash,first,
    capture,captures,files,get}=prepareCover(tmp.path)
  expect(files.size).toBe(16)
  for(const name of ['colliders.png','colliders.json','requests.json']){
    expect(()=>auditAuthorCover(doc,capture,k=>k===name?undefined:get(k),'author'),name).toThrow(/E_STALE.*capture/)
  }
  // Even when generating the digest, reject aliases from a different view.
  for(const [name,bad] of [['colliders.png',png(390,844,93)],['colliders.json',Buffer.from(JSON.stringify({
    initial:first!.frames[0],current:first!.frames.at(-1),projection:{...first!.projection,left:6}
  }))]] as const){
    expect(()=>readAuthorCover(doc,identity,k=>k===name?bad:get(k),'author'),name).toThrow(/E_STALE.*capture/)
  }
  expect(captures).toMatch(/^[0-9a-f]{64}$/)
  for(const change of [{captures:undefined},{hash:sha('previous')},{kitHash:sha('other')},{attempt:'1234567890122-OldRun'}])
    expect(()=>auditAuthorCover(doc,{...capture,...change},get,'author')).toThrow(/E_STALE.*capture/)
  // An extra newline leaves the parsed inspection unchanged. Its source
  // bytes must still match. Exchange whole PNG roles to retain valid files.
  for(const [name,data] of files){
    const changed=name==='colliders.png'?files.get('layout-390x844.png')!:
      name.endsWith('.png')?files.get(name.replace(/^(layout|overlay)/,s=>s==='layout'?'overlay':'layout'))!:
      Buffer.concat([data,Buffer.from('\n')])
    expect(()=>auditAuthorCover(doc,capture,k=>k===name?changed:get(k),'author'),name).toThrow(/E_STALE.*capture/)
  }
  expect(auditAuthorCover(doc,capture,get,'author').tick).toBe(31)
  put(join(work,key+'.capture.json'),capture)
  put(join(work,key+'.visual.json'),{schemaVersion:1,id,revision,stage:'sample',instances:[{id:'orb',sample:'ball'}],
    samples:[{id:'ball',category:'sphere',size:[1.2,1.2,1.2],version:1,axes:['x','y','z'],tolerance:.08,
      fit:'procedural',purpose:'test',reference:'geometry',unit:'m',proxyTolerance:.05}]})
  const {plan,binding}=settings(project,key,doc)
  const qualityHash=sha(put(join(submitted,'visual.json'),measure(doc,plan,players,first)))
  // The separate object view audit has its own matrix and PNG tests.
  using mocked=vi.spyOn(views,'auditVisualViews').mockReturnValue({views:[]} as unknown as views.VisualManifest)
  const viewHash=sha(put(join(submitted,'visual-views.json'),{}))
  const stdout=put(join(submitted,'submission.json'),{schemaVersion:1,key,hash,binding,stage:'sample',
    objects:['orb'],kitHash:capture.kitHash,players,capture,qualityHash,viewHash})
  put(join(submitted,'command.json'),{op:'review-art',args:[key]})
  put(join(submitted,'result.json'),{exitCode:0,stdout})
  const session=openArt({home,mode:'演练',key,build,project})
  const original=session.state().proof
  for(const [tag,tint] of [['layout',21],['overlay',22]] as const){
    const path=join(dir,tag+'-430x932.png'),saved=readFileSync(path)
    writeFileSync(path,png(430,932,tint))
    expect.soft(()=>session.state(),tag).toThrow(/E_STALE.*capture/)
    writeFileSync(path,saved)
    expect(session.state().proof).toBe(original)
  }
})

function fixture(home:string,mode:'演练'|'正式'='演练'){
  const version={zip:'archive',players:{release:'a',observe:'b'},version:'candidate'}
  const sample={id:'table',version:1}
  const object={id:'desk',sampleHash:'s',specimenHash:'geometry',fingerprint:'one'}
  const value={proof:'sample-proof',quality:{objects:[object],issues:[] as any[],checks:[],status:'review'},
    submission:{hash:'data'},plan:{stage:'sample',samples:[sample],instances:[{id:'desk',sample:'table'}]},
    manifest:{views:[]}}
  const open=()=>createReview(home,mode,'desk@1',version,()=>value as any)
  const session=open()
  function request(action='confirm'){
    return {target:'desk',action,proof:value.proof,seq:session.state().seq,reviewer:'复核',note:'核对四脚'}
  }
  return {value,object,session,open,request,version}
}

it('uses the latest actual proof and refuses an obsolete page or a second write',()=>{
  using tmp=mkdtempDisposableSync(join(tmpdir(),'art-review-'))
  const {value,object,session,request,open}=fixture(tmp.path)
  const page=request()
  expect(session.decide(page).complete).toBe(true)
  expect(()=>session.decide(page)).toThrow(/变化/)
  expect(open().state().history).toHaveLength(1)
  value.proof='changed'
  expect(open().state().rows[0].status).toBe('单件已核，场景待审')
  expect(open().state().complete).toBe(false)
  object.fingerprint='two'
  expect(open().state().rows[0].status).toBe('变更待复核')
  expect(()=>session.decide({...request(),proof:page.proof})).toThrow(/变化/)
  expect(()=>session.decide({...request(),note:' '})).toThrow(/依据/)
  session.decide(request('return'))
  value.proof=page.proof
  expect(session.state().complete).toBe(false)
  expect(session.state().history).toHaveLength(2)
})

it('keeps instance decisions separate from sample confirmation and invalidates them on return',()=>{
  using tmp=mkdtempDisposableSync(join(tmpdir(),'art-return-'))
  const {value,object,session,request,version}=fixture(tmp.path,'正式')
  const instance=()=>{value.plan.stage='instance';value.proof='instance'}
  instance()
  expect(()=>session.decide(request())).toThrow(/不能确认/)
  value.plan.stage='sample';value.proof='sample'
  session.decide(request())
  instance()
  expect(session.decide(request()).eligible).toBe(true)
  object.sampleHash='new-definition'
  expect(session.state().eligible).toBe(false)
  object.sampleHash='s'
  object.specimenHash='changed-shape'
  expect(session.state().rows[0].blocked).toBe(true)
  object.specimenHash='geometry'
  version.zip='other-build'
  expect(session.state().rows[0].blocked).toBe(true)
  version.zip='archive'
  const unrelated=createReview(tmp.path,'正式','different@1',version,()=>value as any)
  expect(unrelated.state().rows[0].blocked).toBe(true)
  version.players.release='new'
  expect(session.state().eligible).toBe(false)
  version.players.release='a'
  value.plan.stage='sample';value.proof='sample'
  session.decide(request('return'))
  instance()
  expect(session.state().eligible).toBe(false)
  expect(session.state().rows[0].blocked).toBe(true)
})

it('blocks hard defects, ignores author approval and cannot promote rehearsal or miss missing objects',()=>{
  using tmp=mkdtempDisposableSync(join(tmpdir(),'art-defect-'))
  const {value,session,request}=fixture(tmp.path)
  value.quality.issues.push({id:'desk',code:'contact',status:'fail'})
  expect(()=>session.decide({...request(),approved:true})).toThrow(/不能确认/)
  value.quality.issues=[]
  session.decide(request())
  value.plan.stage='instance';value.proof='instance'
  const done=session.decide(request())
  expect(done.complete).toBe(true)
  expect(done.eligible).toBe(false)
  value.quality.objects.push({id:'extra',sampleHash:'none',specimenHash:'extra',fingerprint:'other'})
  expect(session.state().missing).toEqual(['extra'])
  const path=join(tmp.path,'00000001.json')
  const first=JSON.parse(readFileSync(path,'utf8'))
  writeFileSync(path,JSON.stringify({...first,note:'changed'}))
  expect(()=>session.state()).toThrow(/记录/)
})
