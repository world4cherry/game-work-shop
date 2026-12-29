import {expect,it} from 'vitest'
import type {Level} from '../engine/types'
import sample from '../contracts/examples/level.json'
import {verifyControlTrace,verifySignalTrace} from './observe-r10'

function example(){
  const level=structuredClone(sample) as Level
  const object=level.objects[0].id
  level.objects[0].controls=['left','pair'].map(id=>({
    id,type:'press',part:id+'Key',min:-1,max:0,initial:0,pressed:-1
  }))
  level.objects[0].pressGroups=[{id:'bank',modes:[
    {key:'left',repeat:'release'},{key:'pair',also:['left'],repeat:'release'}
  ]}]
  level.signals=[
    {kind:'input',object,id:'down',control:'left',property:'latched'},
    {kind:'counter',id:'tally',initial:0,min:0,max:8,unit:'count'}
  ]
  level.links=[{type:'link',op:'increment',on:{object,control:'left',event:'latched'},write:'tally'}]
  const input:any[]=[]
  function button(held:boolean,active=false,activations=0){
    const q=active||held?-1:0
    return {active,activations,latched:held,q,committed:held?-1:0,enabled:true,value:q,on:false,index:0,ratio:q+1}
  }
  const frames:any[]=[false,false,true].map((held,tick)=>({tick,windows:{},writes:[],partInputs:[],controlEvents:[],
    signals:{down:held,tally:Number(held)},controls:{[object]:{left:button(held),pair:button(held,tick===1,Number(held))}}}))
  const down={type:'pointerdown',seq:1,gesture:'part',gestureId:11,capturedId:object,capturedPart:'pairKey',
    controlId:'pair',pressGroup:'bank',pressSequence:1,wasLatched:false,latched:false,activated:false,
    pressQ:0,deltaRatio:0,fallback:false,degraded:false,moved:false}
  input.push(down,{...down,seq:2,type:'pointerup',inside:true,restRelease:false,tap:true,latched:true,activated:true})
  input.forEach(row=>frames[row.seq].partInputs.push({id:object,part:'pairKey',seq:row.seq,type:row.type}))
  const base={object,control:'pair',sequence:1}
  const mechanical={...base,kind:'latched',source:'pair',group:'bank'}
  frames[2].controlEvents=[{...base,kind:'activate'},{...mechanical,control:'left'},mechanical,{...base,kind:'released'}]
  frames[2].writes=[{index:0,sequence:1,write:'tally',before:0,after:1,accepted:true,
    reason:'committed',qualification:'mechanical'}]
  return {input,frames,level,object}
}
function verify({frames,input,level}:ReturnType<typeof example>){
  verifyControlTrace(frames,input,level)
  verifySignalTrace(frames,level)
}

it('matches a simultaneous two-key hold with just one physical click and one mechanical subscription',()=>{
  verify(example())
})
it('matches the disabled pose to the cancellation at that tick, without accepting a late or unrelated cut',()=>{
  const {frames,input,level,object}=example()
  const cut={...input[0],seq:2,type:'pointercancel',tick:2,termination:'locked'}
  input[1]=cut
  for(const tick of [2,3]){
    const frame=structuredClone(frames[0])
    frame.tick=tick
    frame.controls[object].pair.enabled=tick===3
    if(tick===3)frame.partInputs.push({id:object,part:'pairKey',type:cut.type,seq:2})
    frames[tick]=frame
  }
  verifyControlTrace(frames,input,level)
  for(const change of [{tick:3},{gestureId:14},{pressSequence:3},{termination:'blur'}])
    expect(()=>verifyControlTrace(frames,[input[0],{...cut,...change}],level)).toThrow('E_TRACE')
})
it('checks the whole group, the initiating press and the mechanical write, even when the end count is correct',()=>{
  for(const corrupt of [
    ({input})=>{input[1].pressSequence++},
    ({input})=>{input[1].pressGroup='other'},
    ({input})=>{input[1].tap=false},
    ({input})=>{input.forEach(e=>{e.pressQ=-.5})},
    ({input})=>{input[1].activated=false},
    ({input})=>{input[1].pressQ=-1},
    ({input})=>{input[1].wasLatched=true},
    ({frames,object})=>{frames[1].controls[object].pair.q=0},
    ({frames,object})=>{frames[2].controls[object].left.latched=false},
    ({frames,object})=>{frames[2].controls[object].left.activations=1},
    ({frames})=>{frames[2].controlEvents[1].source='left'},
    ({frames})=>{frames[2].controlEvents[2].sequence=2},
    ({frames})=>{frames[2].controlEvents.reverse()},
    ({frames})=>{frames[2].signals.down=false},
    ({frames})=>{frames[2].writes=[]},
    ({frames})=>{frames[2].writes[0].qualification='physical'},
    ({frames})=>{frames[2].writes[0].qualifiedOnDown=true},
    ({frames})=>{frames[2].writes[0].sequence=2},
    ({frames})=>{frames[2].writes[0].after=2},
    ({frames})=>{frames[2].writes.push(frames[2].writes[0])}
  ] satisfies ((run:ReturnType<typeof example>)=>void)[]){
    const run=example()
    corrupt(run)
    expect(()=>verify(run)).toThrow('E_TRACE')
  }
})
