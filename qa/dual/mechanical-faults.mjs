// Challenge independently verified browser recordings. Only the in-memory copy
// of a single event or draw is changed. A rejection for the wrong reason fails.
import {join} from 'node:path'
import {gunzipSync} from 'node:zlib'
import {assert,json,read,sha} from './rt-files.mjs'
import {verify} from './ct-review.mjs'

export function challengeMechanical(root){
  const jobs=json(join(root,'plan.json')),summary=json(join(root,'summary.json'))
  const rejected=[]
  function challenge(session,checks){
    const job=jobs.find(j=>j.session===session)
    const level=json(join(root,'levels',...job.key.split('@'),'level.json'))
    const digest=summary.results.find(r=>r.session===session).trace
    function original(){
      const bytes=read(join(root,session+'.json.gz'))
      assert.equal(sha(bytes),digest)
      const {job:recorded,trace}=JSON.parse(gunzipSync(bytes))
      assert.deepEqual(recorded,job)
      verify(trace,job,level)
      return trace
    }
    const trace=original()
    for(const [fault,code,mutate] of checks){
      const t=structuredClone(trace)
      mutate(t)
      assert.throws(()=>verify(t,job,level),code,fault)
      rejected.push({session,fault,code:code.source})
    }
    original()
  }
  const surface=t=>t.draws[t.dispatch[0].sampleDraw-1].parts.device.knob.surfaces.rim
  challenge('rim-touch-solve-4',[
    ['offset omitted',/POINT/,t=>{t.dispatch[0].x-=4}],
    ['wrong target',/TARGET/,t=>{t.dispatch[0].target='neighbour'}],
    ['occluding first hit',/PART_HIT/,t=>{t.input[0].ray.hits[0].id='cover'}],
    ['invisible surface',/PART_HIDDEN/,t=>{surface(t).visible=false}],
    ['unregistered calibration',/PART_ANCHOR/,t=>{surface(t).world[0]+=.1}],
    ['transferred capture',/CAPTURE/,t=>{t.input[1].capturedPart='other'}]
  ])
  challenge('lever-touch-solve',[
    ['stale handle after latching',/STALE_PART/,t=>{t.dispatch.findLast(e=>e.type==='down').sampleDraw--}]
  ])
  const button=t=>t.dispatch.find(e=>e.button).button
  const accepted=t=>t.input.find(e=>e.viewAccepted)
  challenge('bell-touch-solve',[
    ['neighbour pressed',/PART_HIT/,t=>{t.input[0].ray.hits[0].part='bottom'}],
    ['old toolbar sample',/VIEW_SAMPLE/,t=>{button(t).seq--}],
    ['covered toolbar',/VIEW_SAMPLE/,t=>{button(t).topHit='cover'}],
    ['ignored view',/VIEW_RECEIPT/,t=>{accepted(t).viewAccepted=false}],
    ['pose not painted',/VIEW_PAINT/,t=>{t.draws[accepted(t).drawSeq].orbit.zoom+=.1}],
    ['accepted without changing pose',/VIEW_POSE/,t=>{
      const up=accepted(t)
      up.orbit=t.draws[up.drawSeq].orbit=up.viewBefore
    }]
  ])
  challenge('panning-touch-solve',[
    ['pan on object',/PAN/,t=>{t.input.find(e=>e.gesture==='camera'&&e.type==='pointerdown').hitId='cover'}]
  ])
  return rejected
}
