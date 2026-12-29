// Synthetic independent witnesses. A surface is a known local point in
// a unit projection, a button is an explicit CSS rectangle and two receipts.
import assert from 'node:assert/strict'
import test from 'node:test'
import {partHit,viewClick} from './ct-input.mjs'
import {anchorPoint,panGesture} from './input-geometry.mjs'

const matrix=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]
const projection={matrix,left:0,top:0,width:400,height:200}
const level={objects:[{id:'board',controls:[
  {id:'temp',part:'knob',partProfile:'thermostat-dial@1'},
  {id:'push',part:'handle',partProfile:'toaster-lever@1'}
]}]}
function surface(anchor){
  const rim=anchor==='rim'
  const [part,partId,controlId,partProfile,world,point]=rim?
    ['knob','dial','temp','thermostat-dial@1',[.03281,.00488,.0259999987],[206.562,99.512]]:
    ['handle','lever','push','toaster-lever@1',[.0175965608,.0014893122,.01043],[203.51931216,99.85106878]]
  const step={anchor,part,target:'board'}
  const item={partId,controlId,partProfile,nodePath:'/nodes/1',matrix,center:[200,100],world:[0,0,0],visible:false,
    surfaces:{[anchor]:{world,point,reason:null,visible:true}},anchors:{center:[200,100],[anchor]:point}}
  return {step,item,point}
}

test('centre is independently projected and cannot borrow visibility from a named point',()=>{
  const {item,step}=surface('rim')
  step.anchor='center'
  assert.throws(()=>anchorPoint(level,step,item,projection),/PART_HIDDEN/)
  item.visible=true
  assert.deepEqual(anchorPoint(level,step,item,projection),[200,100])
  item.world[1]=.1
  assert.throws(()=>anchorPoint(level,step,item,projection),/PART_ANCHOR/)
})
for(const name of ['rim','face'])test(name+' requires matching local, world, screen and profile evidence',()=>{
  const {item,step,point}=surface(name)
  const aim=(sample)=>anchorPoint(level,step,sample,projection)
  assert.deepEqual(aim(item),point)
  for(const mutate of [
    x=>x.matrix[12]+=.1,x=>x.surfaces[name].world[0]+=.01,x=>x.anchors[name][1]+=4,
    x=>x.partProfile='another',x=>x.partId='another',x=>x.controlId='another'
  ]){
    const other=structuredClone(item)
    mutate(other)
    assert.throws(()=>aim(other),/PART_ANCHOR/)
  }
  item.surfaces[name].visible=false
  assert.throws(()=>aim(item),/PART_HIDDEN/)
})
test('four pixel touch shift starts at the visible surface and still requires the first hit',()=>{
  const {item,step,point}=surface('rim')
  const {partId,controlId,partProfile,nodePath}=item
  const hit={id:'board',part:'knob',partId,nodePath}
  const e={nodePath,controlId,partProfile,gestureId:1,ray:{hits:[hit]},hitId:'board',hitPart:'knob',
    hitPartId:partId,partVisible:false,partCenter:item.center,partAnchors:item.anchors,partSurfaces:item.surfaces,
    x:Math.fround(210.562),y:Math.fround(99.512)}
  partHit(step,item,e,point,4)
  assert.throws(()=>partHit(step,item,{...e,x:204},point,4),/OFFSET/)
  assert.throws(()=>partHit(step,item,{...e,ray:{hits:[{id:'cover'},hit]}},point,4),/PART_HIT/)
  assert.throws(()=>partHit(step,item,{...e,partAnchors:{}},point,4),/PART_HIT/)
})

const pose={yaw:0,pitch:0,zoom:1,panMode:false,center:[0,0,0],base:[0,0,0]}
const start={...pose,eye:[0,0,5],view:null,canBack:false,saved:null}
const near={...start,zoom:1.4,center:[1,0,0],base:[1,0,0],eye:[1,0,5],view:'near',canBack:true,saved:pose}
const cfg={pan:{limit:.5},views:[{id:'near',label:'局部',focus:{object:'board',part:'knob'},zoom:1.4}]}
function toolbar(view='near',before=start,after=near){
  const rect={left:40.25,top:1,width:44,height:44},xy=[62.25,23]
  const r={...rect,label:'局部',enabled:true,visible:true}
  const button={seq:2,tick:0,received:0,drawMs:10,selectedMs:11,viewport:[400,200],
    xy,rect,orbit:before,view,topHit:view}
  const draws=[start,before,before,after].map((orbit,i)=>({
    seq:i+1,tick:0,received:Math.max(0,i-1),time:i*10,viewButtons:{[view]:r},projection,orbit,
    parts:{board:{knob:{world:i===2?[1,0,0]:[0,0,0]}}}
  }))
  const dispatch=[{view,draw:2,sampleDraw:2,button},{view,draw:3,sampleDraw:2}]
  const input=[before,after].map((orbit,i)=>({
    seq:i+1,tick:0,receivedAt:12+10*i,orbit,drawSeq:i+2,view,viewBefore:before,viewButton:r,
    x:xy[0],y:xy[1],gesture:'view',isTrusted:true,hitId:null,capturedId:null,captured:null,
    visible:false,center:null,button:0,...(i?{viewAccepted:true}:{})
  }))
  // Serialize so that tampering with a receipt cannot change its witness.
  return JSON.parse(JSON.stringify({draws,input,dispatch}))
}
const check=t=>viewClick(t,0,t.dispatch[0].view,[400,200],cfg)
test('a named view focuses the release-time part, preserves the saved pose and paints',()=>{
  assert.deepEqual(check(toolbar()),[62.25,23])
  for(const change of [
    t=>t.draws[2].parts.board.knob.world=[0,0,0],
    t=>t.input[1].orbit.saved.zoom=t.draws[3].orbit.saved.zoom=1.4,
    t=>t.input[1].orbit.eye[2]=t.draws[3].orbit.eye[2]=6
  ]){
    const t=toolbar()
    change(t)
    assert.throws(()=>check(t),/VIEW_POSE/)
  }
})
test('stale, obscured, clipped and mistimed button samples fail',()=>{
  for(const change of [
    t=>t.dispatch[0].sampleDraw=1,t=>t.dispatch[0].button.topHit='reset',
    t=>t.draws[1].viewButtons.near.left=-1,t=>t.draws[1].viewButtons.near.enabled=false,
    t=>t.dispatch[0].button.xy[0]+=1,t=>t.dispatch[0].button.selectedMs=13
  ]){
    const t=toolbar()
    change(t)
    assert.throws(()=>check(t),/VIEW_SAMPLE/)
  }
})
test('camera clicks cannot carry a canvas action or lose acknowledgement or next paint',()=>{
  for(const change of [
    t=>t.input[1].viewAccepted=false,t=>t.input[0].hitId='board',t=>t.input[1].actionIndex=0,
    t=>t.input[0].ray={},t=>t.input[0].isTrusted=false,t=>t.input[1].view='reset'
  ]){
    const t=toolbar()
    change(t)
    assert.throws(()=>check(t),/VIEW_RECEIPT/)
  }
  const t=toolbar()
  t.draws[3].orbit=start
  assert.throws(()=>check(t),/VIEW_PAINT/)
})
test('back restores the first saved pose while reset returns to the initial camera',()=>{
  const panned={...start,panMode:true}
  const focused={...near,saved:{...pose,panMode:true}}
  check(toolbar('back',focused,panned))
  check(toolbar('reset',focused,start))
  assert.throws(()=>check(toolbar('back',focused,start)),/VIEW_POSE/)
  assert.throws(()=>check(toolbar('reset',focused,panned)),/VIEW_POSE/)
})
test('pan mode toggles without moving the camera',()=>{
  const panned={...start,panMode:true}
  check(toolbar('pan',start,panned))
  check(toolbar('pan',panned,start))
  assert.throws(()=>check(toolbar('pan',start,start)),/VIEW_POSE/)
})
test('pan stays in the screen plane within its limit and cannot transfer ownership',()=>{
  const initial={...start,panMode:true}
  const drag=(dx,dz=0)=>['down','move','up'].map((type,i)=>({
    type:'pointer'+type,isTrusted:true,gesture:'camera',capturedId:null,hitId:null,
    orbit:i?{...initial,center:[dx,0,dz],eye:[dx,0,5+dz]}:initial
  }))
  panGesture(drag(.5),initial,.5)
  for(const events of [drag(0),drag(.51),drag(.1,.1)])assert.throws(()=>panGesture(events,initial,.5),/PAN/)
  const events=drag(.1)
  events[1].capturedId='board'
  assert.throws(()=>panGesture(events,initial,.5),/PAN/)
})
