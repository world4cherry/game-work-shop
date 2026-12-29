import {expect,it} from 'vitest'
import type {Page} from 'playwright'
import type {Level} from '../engine/types'
import sample from '../contracts/examples/level.json'
import {checkInput} from './input-proof'
import {diagnoseInput,inputPreflight} from './input-diagnosis'
import {verifyPanGesture,verifyViewObservations,verifyViewPair} from './observe-view'
import {aimViewButton,readViewButton,viewCenter} from './replay-view'
import {checkFormalOffset,requireInteraction,type Step,type Trial} from './replay-core'
import {checkPress} from './trace-audit'

const projection={width:390,height:844,left:0,top:0}
const rect={left:22.25,top:9,width:60,height:42}
const button={...rect,label:'近景',enabled:true,visible:true}
const [x,y]=viewCenter(rect)
const pose={center:[0,0,0],base:[0,0,0],panMode:false,yaw:0,pitch:45,zoom:1}
const initial={...pose,eye:[0,10,10],canBack:false,saved:null,view:null}
const center=[1,.5,1]
const after={...initial,eye:[1,10.5,11],center,base:center,zoom:2,canBack:true,saved:pose,view:'near'}
const step:Step={type:'click',view:'near',durationMs:0,timeoutMs:500}
const test:Trial={steps:[step],kind:'author',id:'watch',observeMs:80,timeoutMs:1000,
  expected:{settlements:0,raw:{},tolerance:0}}
const level=structuredClone(sample) as Level
level.scene.orbit={maxZoom:3,views:[{id:'near',label:'近景',focus:{object:level.objects[0].id},zoom:2}]}

function fixture(mode='touch'){
  const view='near'
  const draw={seq:1,time:8,tick:0,received:0,projection,orbit:initial,
    viewButtons:{near:button},focusOrigins:{[level.objects[0].id]:center}}
  const sample={seq:1,tick:0,received:0,drawMs:8,selectedMs:9,topHit:view,view,rect,
    xy:[x,y],viewport:[390,844],orbit:initial}
  const paint={before:1,after:2,down:1,up:2,orbit:after}
  const receipt={x,y,gesture:'view',view,button:0,viewBefore:initial,drawSeq:1,viewButton:button,
    isTrusted:true,pointerType:mode,pointerId:7,tick:0,captured:null,capturedId:null,hitId:null,center:null,visible:false}
  const input=[{...receipt,seq:1,time:10,receivedAt:10,type:'pointerdown',orbit:initial},
    {...receipt,seq:2,time:13,receivedAt:13,type:'pointerup',orbit:after,viewAccepted:true}]
  return structuredClone({projection,tick:2,ready:true,paused:false,pauses:[],input,frames:[],
    timing:[{step:0,touch:mode==='touch',offset:0,view,sample,paint,scrolls:[]}],
    timeline:[{start:0,end:15},{start:16,end:102,tick:0}],
    dispatch:['down','up'].map((type,i)=>({x,y,type,step:0,view,seq:i+1,visible:true,ms:10+i*3})),
    draws:[draw,{...draw,seq:2,time:14,tick:1,received:2,orbit:after}]})
}

it.each(['mouse','touch'])('binds the actual visible button, both trusted receipts and next paint for %s',mode=>{
  const state=fixture(mode)
  checkInput(state,mode,0,test,104,projection)
  checkPress(state,mode,0,test.steps)
  verifyViewObservations(state.input,state.draws,level)
  const diagnosis=diagnoseInput(state,test,projection)
  expect(diagnosis.risks.map(r=>r.reason)).not.toContain('no-hit')
  expect(diagnosis.gestures[0]).toMatchObject({view:'near',viewAccepted:true,changed:true})
  expect(()=>checkPress(state,mode,4,test.steps)).toThrow('实收偏移')
  expect(()=>requireInteraction([{inputs:[]}],state.input.map(e=>({...e,hitId:'fake'})),1,level)).toThrow('E_INTERACTION')
  const pending=inputPreflight(level,{steps:[step]},{cases:[]}).pending
  expect(pending).toHaveLength(2)
  expect(pending[0]).toMatchObject({reason:'requires-view-button',view:'near'})
})

it('rejects stale draws, false acknowledgements, missing ownership and dispatch substitutions independently',()=>{
  const reject=(tamper:(s:any)=>void,reason:string)=>{
    const state=fixture()
    tamper(state)
    expect(()=>checkInput(state,'touch',0,test,104,projection)).toThrow('/steps/0/view/'+reason)
  }
  reject(s=>s.input[1].viewAccepted=false,'pair')
  reject(s=>s.input[0].isTrusted=false,'down/receipt')
  reject(s=>s.input[0].capturedId='body','down/receipt')
  reject(s=>s.input[0].controlId='lever','down/receipt')
  reject(s=>s.input[1].view='other','up/receipt')
  reject(s=>s.input[0].drawSeq=2,'down/draw')
  reject(s=>s.input[1].pointerId=8,'pair')
  reject(s=>s.dispatch[1].seq=7,'dispatch')
  reject(s=>s.dispatch[0].target='body','dispatch')
  reject(s=>s.input[0].x+=1,'dispatch')
  reject(s=>s.timing[0].sample.topHit='covered','sample')
  reject(s=>s.timing[0].sample.viewport=[844,390],'sample')
  reject(s=>s.timing[0].paint.after=1,'paint')
  reject(s=>s.draws[0].viewButtons.near.enabled=false,'button')
  reject(s=>s.draws[1].orbit=s.draws[0].orbit,'paint')
  reject(s=>s.input[1].orbit.saved={...pose,zoom:1.2},'saved')
  reject(s=>s.input[1].orbit.eye=[1,10.5,10],'eye')
  const state=fixture()
  state.draws[0].focusOrigins[level.objects[0].id]=[1,1,1]
  expect(()=>verifyViewObservations(state.input,state.draws,level)).toThrow('/focus')
})

it('requires a separate click and leaves old first-press offset cases unchanged',()=>{
  const state=fixture()
  for(const patch of [{x:0},{target:'body'},{repeat:true},{type:'wait'},{type:'down'}]){
    const steps=[{...step,...patch} as Step]
    expect(()=>checkInput(state,'touch',0,{...test,steps},104,projection)).toThrow('/steps/0/view')
  }
  const wait:Step={type:'wait',durationMs:10,timeoutMs:500}
  const object:Step={type:'click',target:'body',durationMs:0,timeoutMs:500}
  expect(()=>checkFormalOffset([wait,step,object])).toThrow('E_OFFSET /steps/1/view')
  checkFormalOffset([wait,object,step])
  checkFormalOffset([wait,{...object,type:'down',part:'dial',anchor:'rim'}])
  const unbound:Partial<Step>[]=[{x:21,y:12},{world:[0,0,0]},{repeat:true}]
  for(const first of unbound){
    const click:Step={type:'click',durationMs:0,timeoutMs:500,...first}
    expect(()=>checkFormalOffset([wait,click,object])).toThrow('E_OFFSET /steps/1/target')
  }
  expect(()=>checkFormalOffset([wait])).toThrow('E_OFFSET /steps')
})

it('preserves the original snapshot across a switch and clears it on back',()=>{
  const pair=(view:string,before:any,after:any)=>{
    const s=fixture()
    const [a,b]=s.input
    const first={...s.draws[0],viewButtons:{[view]:button},orbit:before}
    verifyViewPair({...a,view,orbit:before,viewBefore:before},{...b,view,orbit:after,viewBefore:before},
      [first],view,'/button')
  }
  pair('other',after,{...after,view:'other'})
  expect(()=>pair('other',after,{...after,view:'other',saved:{...pose,zoom:2}})).toThrow('/saved')
  pair('back',after,initial)
  expect(()=>pair('back',after,{...initial,zoom:2})).toThrow('/back')
  expect(()=>pair('back',initial,initial)).toThrow('/back')
  pair('pan',after,{...after,panMode:true})
  expect(()=>pair('pan',after,after)).toThrow('/pan')
})

it('requires empty canvas ownership and real translation without rotating or zooming',()=>{
  const down={gesture:'camera',isTrusted:true,hitId:null,capturedId:null,orbit:{...initial,panMode:true}}
  const moved={...down,orbit:{...down.orbit,center:[.2,0,0],eye:[.2,10,10]}}
  verifyPanGesture(down,[moved],moved,'/input')
  for(const hit of [{...down,hitId:'body'},{...down,gesture:'part'}])
    expect(()=>verifyPanGesture(hit,[moved],moved,'/input')).toThrow('/input/pan')
  for(const move of [down,{...moved,orbit:{...moved.orbit,zoom:2}},
    {...moved,orbit:{...moved.orbit,eye:initial.eye}},{...moved,isTrusted:false}])
    expect(()=>verifyPanGesture(down,[move],move,'/input')).toThrow('/input/pan')
})

it('waits for an already released canvas pointer to be drawn and never retries a hidden or disabled button',async()=>{
  const s=fixture()
  const ready={sample:s.timing[0].sample,projection,drawProjection:projection}
  const poll=async(...data:object[])=>{
    const page={evaluate:async(fn:unknown)=>fn===readViewButton?data.shift():null} as unknown as Page
    return aimViewButton(page,'near',true,projection,'/steps/2',p=>p)
  }
  const released={draw:2,seq:3}
  expect(await poll({released},ready)).toMatchObject({released})
  for(const error of ['covered','disabled','missing','duplicate','hidden','outside','stale']){
    await expect(poll({error},ready)).rejects.toThrow('E_INPUT /steps/2/view '+error)
    await expect(poll({released},{error},ready)).rejects.toThrow('E_INPUT /steps/2/view '+error)
  }
})
