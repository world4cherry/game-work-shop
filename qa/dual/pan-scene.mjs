import assert from 'node:assert/strict'
import {fixture} from '../foundation/q04-q05-scene.mjs'

// The button must remain usable after a pan, a fixed view, back and reset.
// The identical sequence without the last press must never settle.
export function panScene(){
  const {level,art}=fixture('q04')
  level.id='panning'
  const orbit=level.scene.orbit
  orbit.pan={limit:.6}
  orbit.views=[{id:'desk',label:'总览',center:[0,.8,0],zoom:1,yaw:15,pitch:12}]
  const click=fields=>({type:'click',...fields,durationMs:0,timeoutMs:4000})
  const view=view=>click({view})
  const drag=(type,x,durationMs=0)=>({type,x,y:190,durationMs,timeoutMs:4000})
  const wait=durationMs=>({type:'wait',durationMs,timeoutMs:4000})
  const base={schemaVersion:1,levelId:level.id,revision:1,seed:level.seed}
  const steps=[click({target:'left',part:'top'}),wait(200),view('pan'),
    drag('down',35),drag('move',94,360),drag('up',94),
    view('pan'),view('desk'),view('back'),view('reset')]
  const solution={...base,steps:[...steps,click({target:'win'}),wait(600)],timeoutMs:30000}
  const acceptance={...base,cases:[{id:'camera-only',source:'author',initial:'reset',steps,observeMs:240,
    expected:{settlements:0,raw:{'objects/win/on':false},tolerance:0}}]}
  function check(job,trace){
    const events=trace.input,views=events.filter(e=>e.type==='pointerup'&&e.view)
    assert.deepEqual(views.map(e=>e.view),['pan','pan','desk','back','reset'])
    assert(views.every(e=>e.viewAccepted===true))
    const [before,after,,back,reset]=views.map(e=>e.orbit)
    assert(before.panMode&&!after.panMode)
    assert.notDeepEqual(after.center,before.center)
    assert.deepEqual(back.center,after.center)
    assert.deepEqual(reset.center,before.center)
    assert.equal(events[0].hitPart,'top')
    assert.equal(events.at(-2).hitId==='win',job.test.kind==='solution')
  }
  return {level,art,solution,acceptance,check}
}
