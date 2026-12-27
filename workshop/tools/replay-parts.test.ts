import {it,expect} from 'vitest'
import type {Step} from './replay-core'
import {partAim,partPress,verifyOwner,verifyPartReceipt,checkPartView} from './replay-parts'
import {checkPress} from './trace-audit'
import {verifyPartTrace} from './observe-r10'

const frame={width:390,height:844,left:0,top:0,matrix:[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]}
const path='/steps/0'
const select:Step={type:'down',target:'left',part:'top',durationMs:0,timeoutMs:500}
const track:Step={...select,type:'move',deltaView:[.1,-.2]}
const button=(x:number,y:number,id='upper')=>({partId:id,center:[x,y],visible:true,nodePath:'/nodes/'+id,anchors:{center:[x,y]}})
const item=button(101,220)
const parts={left:{top:item,bottom:button(101,250,'lower')},right:{top:button(260,220)}}
const draw={parts,projection:frame,tick:3,seq:5,time:300}
const live={startedMs:301,selectedMs:302,tick:3,projection:frame,current:item,previous:item,
  capture:null,received:0,lastDown:undefined,draw}
const down={type:'pointerdown',seq:1,tick:0,gesture:'part',gestureId:14,pointerId:5,pointerType:'touch',
  hitId:'left',hitPart:'top',hitPartId:'upper',capturedId:'left',capturedPart:'top',capturedPartId:'upper',
  partVisible:true,partCenter:item.center,x:102,y:222,termination:null,moved:false,nodePath:item.nodePath,
  ray:{hits:[{id:'left',part:'top',partId:'upper',nodePath:item.nodePath}]}}
const held=partPress(select,down,'upper',frame,path)
const owner={objectId:'left',part:'top',partId:'upper',pointerId:5,gestureId:14}

it('V07 samples only the current visible anchor, including a new pose after turning',()=>{
  checkPartView(select,live,path)
  expect(partAim(select,draw,undefined,path).xy).toEqual([101,220])
  const changed={...draw,parts:{left:{top:button(121,227)}}}
  expect(partAim({...select,type:'up'},changed,held,path).xy).toEqual([121,227])
  for(const update of [{projection:{...frame,width:400}},{tick:4},{current:changed.parts.left.top},
    {current:{...item,visible:false}},{selectedMs:299}])
    expect(()=>checkPartView(select,{...live,...update},path)).toThrow('stale projection')
  expect(()=>partAim({...select,anchor:'wrong'},draw,undefined,path)).toThrow('missing anchor')
  const hidden={...draw,parts:{left:{top:{...item,visible:false,anchors:{}}}}}
  expect(()=>partAim(select,hidden,undefined,path)).toThrow('occluded')
  expect(partAim(track,hidden,held,path).xy).toEqual([141,144])
})

it('V08 interprets each normalized displacement from the real down, using the original short side',()=>{
  for(const projection of [frame,{...frame,width:1280,height:720}]){
    const base=partPress(select,down,'upper',projection,path)
    const start={...draw,projection}
    const n=Math.min(projection.width,projection.height)
    for(const type of ['move','up'] as const){
      expect(partAim({...track,type},start,base,path).xy).toEqual([102+.1*n,222-.2*n])
      expect(partAim({...track,type,deltaView:[0,0]},start,base,path).xy).toEqual([102,222])
    }
  }
  expect(()=>partAim(track,draw,undefined,path)).toThrow('E_CAPTURE')
  expect(()=>partAim({...track,part:'bottom'},draw,held,path)).toThrow('E_CAPTURE')
  expect(()=>partAim({...track,target:'right'},draw,held,path)).toThrow('E_CAPTURE')
  expect(()=>partAim(track,{...draw,projection:{...frame,width:391}},held,path)).toThrow('E_CAPTURE')
  for(const update of [{anchor:'center'},{deltaView:[2.001,0] as [number,number]},{type:'down' as const}])
    expect(()=>partAim({...track,...update},draw,held,path)).toThrow('E_INPUT')
})

it('V07 rejects a different first hit even when body, desired outcome or received position match',()=>{
  const pressed={type:'down',target:'left',part:'top',step:0}
  const audit=(e:object)=>checkPress({dispatch:[pressed],input:[e]},'touch',0,[select])
  audit(down)
  for(const change of [{hitPart:'bottom'},{hitId:'right'},{partVisible:false}]){
    expect(()=>partPress(select,{...down,...change},'upper',frame,path)).toThrow('E_HIT')
    expect(()=>audit({...down,...change})).toThrow()
  }
  expect(()=>partPress(select,{...down,hitPartId:'lower'},'upper',frame,path)).toThrow('E_HIT')
  expect(()=>partPress(select,{...down,capturedPart:'bottom'},'upper',frame,path)).toThrow('E_CAPTURE')
})

it('V05/V08 keeps capture while crossing a sibling and rejects a cancelled, substituted or stale grip',()=>{
  const move={...down,type:'pointermove',hitPart:'bottom',hitPartId:'lower'}
  verifyOwner(owner,held,path)
  verifyPartReceipt(move,held,path)
  verifyPartReceipt({...move,type:'pointerup',termination:'pointerup'},held,path)
  for(const capture of [null,{...owner,part:'bottom'},{...owner,objectId:'right'},{...owner,gestureId:15}])
    expect(()=>verifyOwner(capture,held,path)).toThrow('E_CAPTURE')
  for(const change of [{termination:'pointercancel'},{pointerId:2},{gestureId:15},{capturedPart:'bottom'},
    {capturedPartId:'lower'},{capturedId:'right'},{gesture:'drag'}])
    expect(()=>verifyPartReceipt({...move,...change},held,path)).toThrow('E_CAPTURE')
})

it('V07 audits first mesh, stable identity, draw owner and exact next physics step separately',()=>{
  const record={seq:1,type:'pointerdown',id:'left',part:'top',partId:'upper',pointerId:5,gestureId:14,moved:false,termination:null}
  const audit=(event=down,action=record,capture:typeof owner|null=owner)=>{
    verifyPartTrace([event],[{tick:0},{tick:1,partInputs:[action]}],
      [{parts,received:0,capture:null,seq:1},{parts,received:1,capture,seq:2}],['left','right'])
  }
  audit()
  expect(()=>audit({...down,ray:{hits:[{...down.ray.hits[0],part:'bottom'}]}})).toThrow('/hitPart')
  expect(()=>audit(down,{...record,part:'bottom'})).toThrow('/partInputs')
  expect(()=>audit(down,record,null)).toThrow('/capture')
  expect(()=>verifyPartTrace([down],[{tick:0},{tick:1},{tick:2,partInputs:[record]}],
    [{parts,received:0,capture:null,seq:1}],['left','right'])).toThrow('/frames/1/partInputs')
})
