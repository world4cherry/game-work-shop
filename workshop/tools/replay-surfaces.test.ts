import {expect,it} from 'vitest'
import type {Control,Level} from '../engine/types'
import type {Step,Trial} from './replay-core'
import {partAim,partPress,checkPartView,verifyOwner,verifyPartReceipt} from './replay-parts'
import {checkInput} from './input-proof'
import {checkPress} from './trace-audit'
import {verifyControlTrace,verifyPartTrace} from './observe-r10'
import {diagnoseInput} from './input-diagnosis'

const matrix=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]
const view={width:400,height:300,left:0,top:0,matrix}
const path='/steps/0'
const press:Step={type:'down',target:'left',part:'dial',anchor:'rim',durationMs:0,timeoutMs:1000}
const profile='toaster-dial@1'
// Calibrated point in the zero-pose node. With identity transforms its
// independent projection is CSS (200*(1+x),150*(1-y)).
const world=[.0159000884,-.000535,-.01249]
const rim=[203.18001768,150.08025]
const center=[178,155]
function fixture(){
  const item={partId:'dial',nodePath:'/nodes/2',controlId:'heat',partProfile:profile,matrix,visible:false,center,
    anchors:{rim},surfaces:{rim:{visible:true,reason:null,point:rim,world}}}
  const parts={left:{dial:item},right:{dial:structuredClone(item)}}
  const draw={tick:0,seq:1,time:10,parts,projection:view,received:0,capture:null,screen:{left:[200,150]}}
  const live={startedMs:11,selectedMs:12,tick:0,projection:view,current:item,previous:item,rendered:1,
    capture:null,received:0,lastDown:undefined,draw}
  const head={id:'left',part:'dial',partId:'dial',nodePath:item.nodePath}
  const down={type:'pointerdown',seq:1,tick:0,time:15,receivedAt:16,gesture:'part',gestureId:2,
    pointerId:4,pointerType:'touch',hitId:'left',hitPart:'dial',hitPartId:'dial',partCenter:center,partVisible:false,
    capturedId:'left',capturedPart:'dial',capturedPartId:'dial',partProfile:profile,partAnchors:item.anchors,
    partSurfaces:item.surfaces,ray:{hits:[head],projection:view},moved:false,nodePath:head.nodePath,termination:null,
    x:Math.fround(rim[0]+4),y:Math.fround(rim[1]),center:draw.screen.left}
  return {item,draw,live,down,head}
}

it('uses the visible rim with an occluded centre and rejects unpainted poses, wrong views and substitutions',()=>{
  const {item,draw,live}=fixture()
  checkPartView(press,live,path)
  expect(partAim(press,draw,undefined,path).xy).toEqual(rim)
  expect(()=>partAim({...press,anchor:'center'},draw,undefined,path)).toThrow('occluded')
  const blocked={...item,visible:true,anchors:{center},surfaces:{rim:{...item.surfaces.rim,visible:false,reason:'occluded'}}}
  const aim=(row:object)=>partAim(press,{...draw,parts:{left:{dial:row}}},undefined,path)
  expect(()=>aim(blocked)).toThrow('occluded rim')
  for(const patch of [{partProfile:undefined},{partProfile:'toaster-dial@2'},{partId:'knob2'},
    {anchors:{rim:center}},{surfaces:{}},{anchors:{center}}]){
    expect(()=>aim({...item,...patch})).toThrow('missing anchor')
  }
  for(const patch of [{rendered:2},{projection:{...view,left:1}},{current:{...item,partProfile:'thermostat-dial@1'}},
    {current:{...item,matrix:[...matrix.slice(0,-1),2]}},{current:{...item,surfaces:{}}}])
    expect(()=>checkPartView(press,{...live,...patch},path)).toThrow('stale projection')
})

it('keeps offsets relative to the actual press while crossing another surface and after losing rim visibility',()=>{
  const {down,draw,item,head}=fixture()
  const begin=(patch:object={})=>partPress(press,{...down,...patch},'dial',view,path,4,profile)
  const held=begin()
  const hidden={...item,anchors:{},surfaces:{rim:{...item.surfaces.rim,visible:false,reason:'occluded'}}}
  const next={...draw,parts:{left:{dial:hidden}}}
  for(const x of [.2,-.1,0]){
    const move:Step={...press,type:'move',anchor:undefined,deltaView:[x,.1]}
    expect(partAim(move,next,held,path).xy).toEqual([down.x+300*x,down.y+30])
    expect(()=>partAim(move,{...draw,projection:{...view,width:401}},held,path)).toThrow('E_CAPTURE')
    expect(()=>partAim({...move,target:'right'},draw,held,path)).toThrow('E_CAPTURE')
  }
  expect(()=>partAim({...press,type:'up'},next,held,path)).toThrow('occluded')
  const crossed={...down,type:'pointermove',hitPart:'sibling',hitPartId:'knob6'}
  verifyPartReceipt(crossed,held,path)
  for(const change of [{pointerId:1},{gestureId:3},{capturedId:'right'},{termination:'lostpointercapture'}])
    expect(()=>verifyPartReceipt({...crossed,...change},held,path)).toThrow('E_CAPTURE')
  expect(()=>verifyOwner({objectId:'left',part:'dial',partId:'dial',pointerId:4},held,path)).toThrow('E_CAPTURE')
  for(const change of [{hitId:'right'},{hitPart:'sibling'},{partProfile:'thermostat-dial@1'},
    {x:center[0]+4},{ray:{...down.ray,hits:[{...head,id:'right'},head]}},
    {ray:{...down.ray,projection:{...view,top:1}}}])expect(()=>begin(change)).toThrow()
  expect(begin()).toEqual(held)
})

it('reprojects each named surface and refuses fabricated world positions, pixels or an undeclared profile',()=>{
  const {draw,item}=fixture()
  const level={objects:[{id:'left',controls:[{id:'heat',part:'dial',partProfile:profile}]}]} as Pick<Level,'objects'>
  const audit=(patch:object={})=>verifyPartTrace([],[],[{...draw,parts:{left:{dial:{...item,...patch}}}}],['left'],level)
  audit()
  expect(()=>audit({partProfile:'thermostat-dial@1'})).toThrow('/partProfile')
  expect(()=>audit({controlId:'other'})).toThrow('/partProfile')
  expect(()=>audit({surfaces:{rim:{...item.surfaces.rim,world:[0,0,0]}}})).toThrow('/world')
  expect(()=>audit({surfaces:{rim:{...item.surfaces.rim,point:center}},anchors:{rim:center}})).toThrow('/point')
  expect(()=>audit({surfaces:{rim:{...item.surfaces.rim,visible:false,reason:'occluded'}}})).toThrow('/visible')
})

function clickProof(){
  const {draw,item,down}=fixture()
  const step:Step={...press,type:'click'}
  const trial:Trial={id:'negative',kind:'author',steps:[step],observeMs:100,timeoutMs:1000,
    expected:{raw:{},settlements:0,tolerance:0}}
  const dispatch=['down','up'].map((type,i)=>({step:0,type,target:'left',part:'dial',anchor:'rim',
    x:rim[0]+4,y:rim[1],visible:true,ms:8+i}))
  const input=[down,{...down,type:'pointerup',seq:2,time:17,receivedAt:18,termination:'pointerup'}]
  const timing=[{step:0,part:'dial',target:'left',anchor:'rim',touch:true,offset:4,transport:{sendBefore:20},
    sample:{tick:0,seq:1,drawMs:10,selectedMs:12,viewport:[400,300],lead:0,part:'dial',partId:'dial',center,
      visible:true,anchor:'rim',xy:rim,reason:'part-anchor',partProfile:profile,surface:item.surfaces.rim},
    hitPart:'dial',hitPartId:'dial',capturedId:'left',capturedPart:'dial',capturedPartId:'dial',gestureId:2,
    hitId:'left',receivedMs:16,receivedSeq:1,receivedTick:0,eventMs:15,actual:[down.x,down.y],partCenter:center,
    receivedCenter:down.center,receivedProfile:profile,receivedAnchor:rim}]
  const trace={ready:true,paused:false,pauses:[],tick:3,projection:view,dispatch,input,timing,draws:[draw],
    timeline:[{start:0,end:20},{start:20,end:120,tick:0}],frames:[0,1,2,3].map(tick=>({events:0,tick}))}
  return {trace,trial}
}

it('audits the selected point on dispatch and receipt and diagnoses it separately from the centre',()=>{
  const {trace,trial}=clickProof()
  checkInput(trace,'touch',4,trial,120,view)
  checkPress(trace,'touch',4,trial.steps)
  const diagnostic=diagnoseInput(trace,trial,view)
  expect(diagnostic.issues).toEqual([])
  expect(diagnostic.gestures[0]).toMatchObject({anchor:'rim',anchorVisible:true,centerVisible:false,
    receivedAnchor:rim,partProfile:profile})
  expect(()=>checkPress(trace,'touch',0,trial.steps)).toThrow('偏移')
  const faults:((copy:typeof trace)=>void)[]=[
    c=>{c.timing[0].sample.partProfile='thermostat-dial@1'},
    c=>{c.timing[0].receivedAnchor=center},
    c=>{c.input[0].partAnchors={rim:center}},
    c=>{c.dispatch[0].anchor='center'},
    c=>{c.input[1].gestureId++},
    c=>{c.draws[0].parts.left.dial.surfaces.rim.visible=false}
  ]
  for(const fault of faults){
    const copy=structuredClone(trace)
    fault(copy)
    expect(()=>checkInput(copy,'touch',4,trial,120,view),String(fault)).toThrow()
  }
})

it('checks reversed readouts, actual stop positions and zero displacement during strict crossing',()=>{
  const spec:Control={type:'rotate',id:'heat',part:'dial',min:-40,max:60,initial:60,strict:true,
    gesture:'arcDrag',stops:[{q:-40,value:3},{q:5,value:2},{q:60,value:1}]}
  const level:Pick<Level,'objects'>={objects:[{id:'left',position:[0,0,0],prefab:'box@1',physics:{type:'fixed'},controls:[spec]}]}
  const input={seq:1,gesture:'part',type:'pointermove',capturedId:'left',capturedPart:'dial',controlId:'heat',
    partGesture:'arcDrag',degraded:true,fallback:false,deltaRatio:0,dragIssue:'crossing'}
  const initial={q:60,index:2,committed:60,ratio:1,value:1,active:false,enabled:true,on:false,activations:0}
  const shown={...initial,q:5,index:1,ratio:.45,value:2,active:true}
  const verify=(record:object={},state:object={})=>verifyControlTrace(
    [initial,{...shown,...state}].map((heat,tick)=>({tick,controls:{left:{heat}},controlEvents:[]})),[{...input,...record}],level)
  verify()
  for(const change of [{deltaRatio:1},{fallback:true},{partGesture:'horizontalDrag'},{dragIssue:'unknown'}])
    expect(()=>verify(change)).toThrow('E_TRACE')
  for(const change of [{index:0},{q:6},{value:3},{committed:36},{committed:5},{active:false},{ratio:.5}])
    expect(()=>verify({},change)).toThrow('E_TRACE')
  const crossing=[initial,{...initial,active:true},shown].map((heat,tick)=>({tick,controls:{left:{heat}},
    controlEvents:[],partInputs:tick===2?[{seq:1,type:'pointermove',id:'left',part:'dial'}]:[]}))
  expect(()=>verifyControlTrace(crossing,[input],level)).toThrow('/drag')
  verify({type:'pointerdown',gesture:null,capturedPart:null,hitId:'left',hitPart:'dial',termination:'degraded',dragIssue:'center'})
})
