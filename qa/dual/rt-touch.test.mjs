// Hand-built draws and receipts. The eye, model matrix and projected
// points are fixed independently of the replay engine.
import test from 'node:test'
import assert from 'node:assert/strict'
import {touchProof,offsetCheck} from './rt-touch.mjs'
import {calcHit} from './rt-observe.mjs'

const matrix=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]
const projection={matrix,left:0,top:0,width:400,height:200}
const pose={yaw:0,pitch:0,zoom:1,center:[0,0,0],base:[0,0,0],panMode:false}
const initial={...pose,eye:[0,0,5],view:null,saved:null,canBack:false}
const near={...initial,zoom:2,view:'near',saved:pose,canBack:true}
const copy=obj=>JSON.parse(JSON.stringify(obj))
const verify=({raw,solution,offset,level})=>touchProof(raw,solution,offset,level)
function refusals(witness,changes){
  verify(witness)
  for(const change of changes){
    const changed=copy(witness)
    change(changed.raw,changed.solution)
    assert.throws(()=>verify(changed),{code:'ERR_ASSERTION'},String(change))
  }
  verify(witness)
}

function surface(anchor='rim',offset=4){
  const [part,partId,partProfile,world,point]=anchor==='rim'?
    ['dialRole','dial','thermostat-dial@1',[.03281,.00488,.0259999987],[206.562,99.512]]:
    ['rod','lever','toaster-lever@1',[.0175965608,.0014893122,.01043],[203.51931216,99.85106878]]
  const target='unit',controlId='turn',nodePath='/nodes/7',center=[200,100]
  const level={scene:{orbit:{views:[{id:'near',label:'近景',zoom:2,center:[0,0,0]}]}},
    objects:[{id:target,controls:[{id:controlId,part,partProfile}]}]}
  const role={target,part,anchor},solution={steps:[{type:'wait',durationMs:10},{type:'click',...role,durationMs:20}]}
  const item={partId,partProfile,controlId,nodePath,matrix,visible:false,world:[0,0,0],center,
    anchors:{center,[anchor]:point},surfaces:{[anchor]:{visible:true,reason:null,world,point}}}
  const draws=[{seq:1,time:10,tick:0,received:0,projection,orbit:initial,parts:{unit:{[part]:item}}}]
  const dispatch=['down','up'].map((type,i)=>({type,step:1,...role,x:point[0]+offset,y:point[1],visible:true,ms:13+i*20}))
  const input=dispatch.map(({type,x,y},i)=>({
    seq:i+1,type:'pointer'+type,pointerId:8,pointerType:'touch',x:Math.fround(x),y:Math.fround(y),
    tick:0,time:14+i*20,receivedAt:15+i*20,gesture:'part',gestureId:6,termination:i?'pointerup':null,
    hitId:target,hitPart:part,hitPartId:partId,capturedId:target,capturedPart:part,capturedPartId:partId,
    partProfile,partAnchors:item.anchors,partSurfaces:item.surfaces,partCenter:center,partVisible:false,
    ray:{hits:[{id:target,part,partId,nodePath}],projection},controlId,nodePath,center
  }))
  const timing=[{step:1,...role,touch:true,offset,receivedTick:0,eventMs:14,receivedMs:15,
    receivedSeq:1,receivedAnchor:point,receivedProfile:partProfile,transport:{driverGotMs:12,sendBefore:55,limitMs:800},
    sample:{tick:0,seq:1,drawMs:10,selectedMs:11,part,partId,anchor,xy:point,center,viewport:[400,200],
      reason:'part-anchor',lead:0,visible:true,partProfile,surface:item.surfaces[anchor]}}]
  const frames=[{objects:[{id:target,present:true,enabled:true,alive:true,position:[0,0,0]}]}]
  return copy({level,solution,offset,raw:{dispatch,input,timing,draws,frames,presentation:{history:[{pageShown:true}]}}})
}

for(const anchor of ['rim','face'])test('RT projects a visible '+anchor+' independently of the hidden centre',()=>{
  const example=surface(anchor)
  refusals(example,[
    raw=>raw.input[0].partSurfaces[anchor].visible=false,
    raw=>raw.input[0].partAnchors[anchor]=[200,100],
    raw=>raw.input[0].ray.hits.unshift({id:'blocker'}),
    raw=>raw.timing[0].receivedAnchor=[200,100],
    raw=>raw.timing[0].sample.partProfile='different',
    raw=>raw.draws[0].parts.unit[raw.timing[0].part].matrix[12]=.02,
    raw=>raw.dispatch[0].anchor='center'
  ])
  const {raw}=example,hit=raw.input[0]
  const [dx,dy]=calcHit(raw,hit,anchor)
  assert(Math.abs(dx-4)<.00001&&Math.abs(dy)<.00001)
  assert.throws(()=>calcHit(raw,{...hit,center:[201,100]},anchor),/reprojection/)
})

test('RT rejects even a sub-ULP change to a receipt, an expired sample or the wrong shift',()=>{
  const example=surface(),q=example.raw.input[0]
  for(const key of ['x','y'])assert.throws(()=>offsetCheck({...q,[key]:q[key]+1e-9},4,'rim'),/offset/)
  refusals(example,[
    raw=>raw.timing[0].transport.sendBefore=13,
    raw=>raw.timing[0].sample.selectedMs=16,
    raw=>raw.timing[0].offset=0,
    raw=>raw.draws.push({seq:2,time:10.5,received:0})
  ])
})

function withView(){
  const example=surface(),{raw,solution}=example
  const view='near',rect={left:20,top:5,width:50,height:40},xy=[45,25]
  const button={...rect,label:'近景',visible:true,enabled:true}
  solution.steps.push({type:'click',view,durationMs:0},{type:'click',target:'goal',durationMs:50})
  raw.draws.push({seq:2,time:40,tick:1,received:2,orbit:initial,projection,viewButtons:{near:button}},
    {seq:3,time:50,tick:2,received:4,orbit:near,projection,visible:{goal:true},screen:{goal:[306,110]}})
  raw.timing.push({step:2,view,touch:true,offset:0,sample:{seq:2,tick:1,received:2,view,topHit:view,rect,
    xy,drawMs:40,selectedMs:41,viewport:[400,200],orbit:initial},paint:{before:2,down:3,up:4,after:3,orbit:near}},
    {step:3,target:'goal',touch:true,offset:0,receivedTick:2,eventMs:54,receivedMs:55,
      sample:{seq:3,tick:2,drawMs:50,selectedMs:51,lead:0,center:[306,110]}})
  for(const [i,type] of ['down','up','down','up'].entries()){
    const toolbar=i<2,seq=i+3,x=toolbar?45:306,y=toolbar?25:110
    raw.dispatch.push({type,x,y,seq,step:toolbar?2:3,visible:true,...toolbar?{view}:{target:'goal'}})
    raw.input.push({type:'pointer'+type,pointerType:'touch',pointerId:toolbar?3:4,seq,x,y,tick:toolbar?1:2,
      time:toolbar?42+i:52+i,receivedAt:toolbar?43+i:53+i,...toolbar?{
        view,gesture:'view',orbit:i?near:initial,viewBefore:initial,viewButton:button,drawSeq:2,
        isTrusted:true,hitId:null,capturedId:null,captured:null,visible:false,center:null,button:0,
        ...(i?{viewAccepted:true}:{})}:{hitId:'goal',visible:true,center:[306,110]}})
  }
  return copy(example)
}

test('a toolbar click must be accepted, painted and followed by a fresh target without a second shift',()=>{
  refusals(withView(),[
    raw=>raw.timing[1].offset=4,
    raw=>raw.input[3].viewAccepted=false,
    raw=>raw.timing[1].paint.after=2,
    raw=>raw.timing[1].sample.rect.width++,
    raw=>raw.draws[1].viewButtons.near.visible=false,
    raw=>raw.input[2].hitId='unit',
    raw=>raw.input[2].actionIndex=0,
    raw=>raw.input[3].orbit.saved.zoom=2,
    raw=>raw.timing[2].sample.seq=2,
    raw=>raw.timing[2].sample.center[1]++,
    raw=>raw.timing[2].offset=4
  ])
})

test('a formal shift cannot jump over a view or a blank press',()=>{
  for(const start of [{view:'near'},{x:5,y:8},{world:[1,0,0]}]){
    const e=withView()
    e.solution.steps[1]={type:'click',durationMs:0,...start}
    assert.throws(()=>verify(e),/E_OFFSET/)
  }
})

test('a captured surface keeps its owner across all ten samples, world, screen and delta coordinates',()=>{
  const example=surface(),{raw,solution}=example
  solution.steps[1].type='down'
  solution.steps.push({type:'move',x:300,y:100,durationMs:300},{type:'up',world:[.5,0,0],durationMs:0})
  raw.timeline=[{},{},{start:35},{draw:1,selectedMs:345}]
  const [a]=raw.dispatch,[q]=raw.input
  raw.dispatch.length=raw.input.length=1
  for(let i=1;i<=11;i++){
    const release=i===11,f=Math.min(i,10)/10,x=a.x+(300-a.x)*f,y=a.y+(100-a.y)*f,ms=35+i*30
    raw.dispatch.push({step:release?3:2,type:release?'up':'move',x,y,ms})
    raw.input.push({...q,seq:i+1,type:release?'pointerup':'pointermove',termination:release?'pointerup':null,
      x:Math.fround(x),y:Math.fround(y),time:ms+1,receivedAt:ms+2})
  }
  refusals(example,[
    raw=>raw.input[5].capturedPart='neighbor',
    raw=>raw.input[8].gestureId++,
    raw=>{raw.dispatch[4].x+=1;raw.input[4].x=Math.fround(raw.dispatch[4].x)},
    raw=>raw.timeline[3].selectedMs=9,
    raw=>raw.dispatch[10].ms--
  ])
  // A delta is relative to the *received*, rounded, already shifted point,
  // even if the preceding command used absolute coordinates.
  const release={target:'unit',part:'dialRole',deltaView:[.125,-.25]}
  const origin=[q.x,q.y],xy=[q.x+25,q.y-50]
  solution.steps[3]={type:'up',durationMs:0,...release}
  raw.dispatch.pop()
  raw.input.pop()
  for(const [j,type] of ['move','up'].entries()){
    raw.dispatch.push({step:3,type,...release,x:xy[0],y:xy[1],visible:false,ms:350+j})
    raw.input.push({...q,seq:12+j,type:'pointer'+type,termination:j?'pointerup':null,
      x:Math.fround(xy[0]),y:Math.fround(xy[1]),time:355+j,receivedAt:360+j})
  }
  raw.timing.push({step:3,touch:true,offset:0,...release,sample:{
    seq:1,tick:0,drawMs:10,selectedMs:345,part:release.part,partId:'dial',center:[200,100],
    reason:'part-delta',lead:0,origin,xy,short:200,visible:false,viewport:[400,200]
  }})
  refusals(example,[
    raw=>raw.timing[1].sample.origin[0]-=4,
    raw=>raw.timing[1].sample.short++,
    raw=>raw.timing[1].offset=4,
    raw=>raw.dispatch[11].deltaView[0]=0,
    raw=>raw.input[12].capturedPartId='other'
  ])
})
