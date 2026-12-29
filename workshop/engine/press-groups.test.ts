import {expect,it} from 'vitest'
import {createControls} from './controls'
import type {Control,PressGroup,Spec} from './types'

const keys=['go','fast','rewind','record','stop','pause']
const transport:PressGroup={id:'transport',release:'stop',modes:[
  {key:'go',from:[null,'fast','rewind']},{key:'fast',from:[null,'go','rewind']},
  {key:'rewind',from:[null,'go','fast']},{key:'record',also:['go'],from:[null,'go']}
]}
const pause:PressGroup={id:'independent',modes:[{key:'pause',repeat:'release'}]}
function button(id:string,i:number):Control{
  const min=-(10+i)/1000,max=(i+1)/1000
  return {id,part:id+'-face',type:'press',min,max,initial:max,pressed:min,returnSteps:3,requireReturn:true}
}
const body=(id:string,pressGroups=[transport,pause]):Spec=>({
  id,prefab:'box@1',position:[0,1,0],physics:{type:'fixed'},controls:keys.map(button),pressGroups
})
const setup=()=>createControls({objects:[body('a')]})
type Controls=ReturnType<typeof setup>
function click(g:Controls,key:string,id='a'){
  expect(g.down(id,key+'-face')).toBe(true)
  g.up(id,key+'-face',true)
}
function held(mode:string,paused:boolean){
  const main=mode==='idle'?[]:mode==='record'?['go','record']:[mode]
  return paused?[...main,'pause']:main
}
function inspect(g:Controls,id:string,expected:string[],preview?:string){
  for(const key of keys){
    const s=g.byId(id,key)!,latched=expected.includes(key)
    const committed=latched?s.spec.pressed:s.spec.initial
    expect(s).toMatchObject({committed,q:key===preview?s.spec.pressed:committed,active:key===preview})
    if(key==='stop')expect(s).not.toHaveProperty('latched')
    else expect(s.latched).toBe(latched)
  }
}

// Columns are the six physical inputs in "keys" order. Pause is independent.
const outcomes={
  idle:  ['go','fast','rewind','record','idle','idle'],
  go:    ['go','fast','rewind','record','idle','go'],
  fast:  ['go','fast','rewind','fast',  'idle','fast'],
  rewind:['go','fast','rewind','rewind','idle','rewind'],
  record:['record','record','record','record','idle','record']
}
const cases=Object.entries(outcomes).flatMap(([before,row])=>[false,true].flatMap(paused=>
  keys.map((key,i)=>({before,paused,key,after:row[i]}))))
it.each(cases)('commits one group from $before with pause=$paused via $key',({before,paused,key,after})=>{
  const g=setup()
  if(before!=='idle')click(g,before)
  if(paused)click(g,'pause')
  g.step()
  const start=held(before,paused),end=held(after,key==='pause'?!paused:paused)
  inspect(g,'a',start)
  const counts=keys.map(k=>g.byId('a',k)!.activations)
  expect(g.down('a',key+'-face')).toBe(true)
  inspect(g,'a',start,key)
  expect(g.step()).toEqual([])
  g.up('a',key+'-face',true)
  g.up('a',key+'-face',true)
  const valid=before!==after||key==='stop'||key==='pause'
  expect(keys.map(k=>g.byId('a',k)!.activations)).toEqual(counts.map((n,i)=>n+Number(valid&&keys[i]===key)))
  const events=g.step()
  expect(events.map(e=>e.control+' '+e.kind)).toEqual([
    ...valid?[key+' activate']:[],
    ...start.filter(k=>!end.includes(k)).map(k=>k+' unlatched'),
    ...end.filter(k=>!start.includes(k)).map(k=>k+' latched'),
    key+' released'
  ])
  if(key==='stop'){
    const s=g.byId('a',key)!
    expect(s.q).toBeCloseTo((s.spec.initial+2*s.spec.pressed!)/3,12)
    expect(g.down('a','stop-face')).toBe(false)
  }
  for(let i=0;i<3;i++)expect(g.step()).toEqual([])
  inspect(g,'a',end)
})

it.each(keys)('restores the old combination on cancellation or release outside %s',key=>{
  const g=setup()
  click(g,'go');click(g,'pause');g.step()
  for(const cancel of [false,true]){
    const before=g.snapshot()
    expect(g.down('a',key+'-face')).toBe(true)
    for(let i=0;i<120;i++)expect(g.step()).toEqual([])
    if(cancel)g.cancel('a',key+'-face')
    else g.up('a',key+'-face',false)
    g.up('a',key+'-face',true)
    for(let i=0;i<3;i++)expect(g.step()).toEqual([])
    expect(g.snapshot()).toEqual(before)
  }
  click(g,key)
  expect(g.step().at(-1)?.kind).toBe('released')
})

it('keeps two bodies and simultaneous captures independent and discards old events on restart',()=>{
  const make=()=>createControls({objects:[body('b'),body('a')]})
  const g=make()
  expect(g.down('a','record-face')).toBe(true)
  expect(g.down('a','fast-face')).toBe(false)
  click(g,'fast','b')
  click(g,'pause')
  g.up('a','record-face',true)
  inspect(g,'a',['record','go','pause'])
  inspect(g,'b',['fast'])
  expect(g.step().filter(e=>e.kind==='released').map(e=>e.sequence)).toEqual([2,3,1])
  click(g,'stop')
  expect(g.step().every(e=>e.object==='a')).toBe(true)
  g.step();g.step()
  inspect(g,'a',['pause'])
  inspect(g,'b',['fast'])
  click(g,'record')
  g.down('b','rewind-face')
  g.dispose()
  g.up('b','rewind-face',true)
  expect(g.step()).toEqual([])
  const fresh=make()
  inspect(fresh,'a',[])
  inspect(fresh,'b',[])
  click(fresh,'go')
  expect(fresh.step()[0].sequence).toBe(1)
})

it('does not cascade also or treat a companion as the current mode',()=>{
  const g=createControls({objects:[body('a',[{id:'layers',release:'stop',modes:[
    {key:'go',also:['fast']},{key:'fast',also:['rewind'],from:[null]},{key:'rewind'}
  ]}])]})
  click(g,'go')
  expect(g.byId('a','fast')).toMatchObject({latched:true,activations:0})
  expect(g.byId('a','rewind')!.latched).toBe(false)
  g.step()
  click(g,'fast')
  expect(g.step().map(e=>e.kind)).toEqual(['released'])
  expect(g.byId('a','go')!.latched).toBe(true)
})

it('uses the same part ungrouped, in a one-key group and in an exclusive group',()=>{
  const modes=[{key:'go',repeat:'release' as const}]
  const g=createControls({objects:[body('a',[]),body('b',[{id:'solo',modes}]),body('c')]})
  for(const id of ['a','b','c'])click(g,'go',id)
  g.step();g.step();g.step()
  expect(g.byId('a','go')).not.toHaveProperty('latched')
  expect(g.byId('a','go')!.q).toBe(button('go',0).initial)
  for(const id of ['b','c'])expect(g.byId(id,'go')!.q).toBe(button('go',0).pressed)
  click(g,'go','b')
  click(g,'go','c')
  expect(g.byId('b','go')).toMatchObject({latched:false,activations:2})
  expect(g.byId('c','go')).toMatchObject({latched:true,activations:1})
})
