import {expect,it} from 'vitest'
import {createControls} from './controls'
import {createSignals} from './signals'
import type {Control,Level,Spec} from './types'

const positions=[-40,-24,-8,16,40],readings=[20,12,7,4,1],ratios=[0,.2,.4,.7,1]
const dial:Control={id:'setting',part:'rim',type:'rotate',gesture:'arcDrag',strict:true,
  min:-40,max:40,initial:-8,stops:positions.map((q,i)=>({q,value:readings[i]}))}
const body=(id:string,...controls:Control[]):Spec=>({id,controls,prefab:'box@1',position:[0,1,0],physics:{type:'fixed'}})
const setup=(...controls:Control[])=>createControls({objects:[body('left',...controls),body('right',...controls)]})
const at=(index:number)=>({q:positions[index],value:readings[index],ratio:ratios[index],index})

it('previews and commits each mechanical stop in both directions with decreasing readings',()=>{
  const g=setup(dial,{...dial,id:'other',part:'neighbor'})
  const s=g.byId('left','setting')!
  expect(s).toMatchObject({...at(2),committed:-8})
  expect(g.drive('left','setting',1)).toBe(false)
  for(const i of [1,0,1,2,3,4,3,2,1,0]){
    const from=s.q
    expect(g.down('left','rim')).toBe(true)
    g.drag('left','rim',(positions[i]-from)/80)
    expect(s).toMatchObject({...at(i),committed:from,active:true})
    expect(g.step()).toEqual([])
    g.up('left','rim',false)
    g.up('left','rim',true)
    expect(g.snapshot().left.setting).toMatchObject({...at(i),committed:positions[i],active:false,activations:0})
    expect(g.step()).toEqual(['changed','released'].map(kind=>({object:'left',control:'setting',kind})))
    expect(g.get('left','neighbor')).toMatchObject({...at(2),committed:-8})
    expect(g.get('right','rim')).toMatchObject({...at(2),committed:-8})
  }
})

it('selects the higher mechanical index at exact half travel from either side, never by reading',()=>{
  const angles=[-165.2883,-127.9124,-91.7846,-54.009,-19.3291]
  const stops=angles.map((q,i)=>({q,value:5-i}))
  const min=angles[0],max=angles[4]
  for(const [i,half] of [-146.60035,-109.8485,-72.8968,-36.66905].entries()){
    for(const initial of [angles[i],angles[i+1]])for(const offset of [-1e-8,0,1e-8]){
      const g=setup({...dial,min,max,initial,stops})
      g.down('left','rim')
      g.drag('left','rim',(half+offset-initial)/(max-min))
      expect(g.get('left','rim')!.index,JSON.stringify({i,initial,offset})).toBe(offset<0?i:i+1)
    }
  }
})

it('consumes overshoot and keeps sub-detent movement only within one capture',()=>{
  const g=setup(dial),s=g.get('left','rim')!
  g.down('left','rim')
  for(const [delta,index] of [[20,4],[-.15,4],[-.001,3],[-20,0],[.09,0],[.01,1],[NaN,1],[Infinity,1]]){
    g.drag('left','rim',delta)
    expect(s).toMatchObject({...at(index),committed:-8})
  }
  g.cancel('left','rim')
  g.drag('left','rim',2)
  g.up('left','rim',true)
  expect(s).toMatchObject({...at(2),committed:-8,active:false})
  expect(g.step()).toEqual([])
  g.down('left','rim')
  g.drag('left','rim',.14)
  g.up('left','rim',true)
  expect(s).toMatchObject({...at(2),committed:-8})
  expect(g.step().map(e=>e.kind)).toEqual(['released'])
  g.down('left','rim')
  g.drag('left','rim',.15)
  g.up('left','rim',true)
  expect(s).toMatchObject({...at(3),committed:16})
  g.dispose()
  expect(g.snapshot()).toEqual({})
  expect(setup(dial).get('left','rim')).toMatchObject({...at(2),committed:-8})
})

it('keeps a three-position slider in metres on its middle stop without requiring strict projection',()=>{
  const g=setup({id:'mode',part:'selector',type:'slide',gesture:'axisDrag',min:-.006,max:.018,initial:-.006,
    stops:[{q:-.006,value:0},{q:.002,value:10},{q:.018,value:50}]})
  for(const [delta,q,index,value] of [[1/3,.002,1,10],[1,.018,2,50],[-2/3,.002,1,10],[-1,-.006,0,0]]){
    g.down('left','selector')
    g.drag('left','selector',delta)
    g.up('left','selector',true)
    expect(g.byId('left','mode')).toMatchObject({q,index,value,committed:q})
  }
})

it('restores the last committed selector stop on one instance without interrupting the other',()=>{
  const g=setup({...dial,gesture:'axisDrag',min:-24.5827,max:25.9492,initial:0,
    stops:[{q:-24.5827,value:0},{q:0,value:1},{q:25.9492,value:2}]})
  const right=g.get('right','rim')!
  function commit(delta:number,q:number,index:number){
    expect(g.down('right','rim')).toBe(true)
    g.drag('right','rim',delta)
    g.up('right','rim',true)
    expect(right).toMatchObject({q,index,committed:q,value:index})
    expect(g.step().map(e=>e.kind)).toEqual(['changed','released'])
  }
  commit(1,25.9492,2)
  for(const id of ['left','right']){
    g.down(id,'rim')
    g.drag(id,'rim',-1)
  }
  g.cancel('right','rim')
  g.drag('right','rim',-1)
  g.up('right','rim',true)
  expect(right).toMatchObject({q:25.9492,committed:25.9492,index:2,active:false})
  expect(g.get('left','rim')).toMatchObject({q:-24.5827,committed:0,index:0,active:true})
  expect(g.step()).toEqual([])
  g.up('left','rim',true)
  expect(g.step().map(e=>e.object)).toEqual(['left','left'])
  commit(-.5,0,1)
  commit(-1,-24.5827,0)
  commit(.5,0,1)
})

it('publishes live signals, rolls them back on cancellation and counts changed only after commit',()=>{
  const port={object:'left',control:'setting'}
  const level:Level={schemaVersion:1,id:'selector',revision:1,seed:12,
    scene:{template:'studio@1',gravity:[0,0,0],art:'art@1'},objects:[body('left',dial)],zones:[],
    signals:[
      {id:'angle',kind:'input',...port,property:'q',unit:'deg'},
      {id:'held',kind:'input',...port,property:'committed',unit:'deg'},
      {id:'readout',kind:'input',...port,property:'value',unit:'1'},
      {id:'detent',kind:'input',...port,property:'index',unit:'1'},
      {id:'travel',kind:'input',...port,property:'ratio',unit:'1'},
      {id:'changes',kind:'counter',min:0,max:5,initial:0,unit:'count'}
    ],
    links:[{type:'link',op:'increment',on:{...port,event:'changed'},write:'changes'}],
    winCondition:{type:'state',source:'changes',unit:'count',op:'==',value:1},onWin:[{type:'showSuccess'}]}
  const g=createControls(level),signals=createSignals(level,g,[])
  const before={angle:-8,held:-8,readout:7,detent:2,travel:.4,changes:0}
  const preview={angle:16,held:-8,readout:4,detent:3,travel:.7,changes:0}
  expect(signals.values).toEqual(before)
  for(const cancel of [true,false]){
    g.down('left','rim')
    g.drag('left','rim',.3)
    expect(signals.values).toEqual(preview)
    if(cancel)g.cancel()
    else g.up('left','rim',true)
    signals.advance([])
    expect(signals.values).toEqual(cancel?before:{...preview,held:16,changes:1})
    expect(signals.snapshot().writes).toHaveLength(cancel?0:1)
  }
})

it('responds immediately when strict continuous input reverses and preserves equal steps with reverse mapping',()=>{
  const continuous:Control={id:'turn',part:'wheel',min:0,max:100,initial:70,type:'rotate',
    strict:true,gesture:'arcDrag',map:[0,10],reverse:true}
  const g=setup(continuous,{...continuous,id:'equal',part:'notches',steps:10})
  g.down('left','wheel')
  for(const [delta,q,value] of [[2,100,0],[-.01,99,.1],[-2,0,10],[.01,1,9.9]]){
    g.drag('left','wheel',delta)
    expect(g.get('left','wheel')!.q).toBeCloseTo(q,12)
    expect(g.get('left','wheel')!.value).toBeCloseTo(value,12)
  }
  g.up('left','wheel',true)
  g.down('left','notches')
  g.drag('left','notches',-.05)
  expect(g.get('left','notches')).toMatchObject({index:7,q:70})
  g.drag('left','notches',-.00001)
  expect(g.get('left','notches')).toMatchObject({index:6,q:60,value:4})
})

it('requires displacement before snapping a strict hinge but keeps the legacy release behavior',()=>{
  const hinge:Control={id:'door',part:'handle',type:'hinge',min:0,max:90,initial:5,snap:.1,gesture:'arcDrag'}
  const g=setup({...hinge,strict:true},{...hinge,id:'legacy',part:'old'})
  for(const part of ['handle','old']){
    g.down('left',part)
    g.up('left',part,true)
    expect(g.get('left',part)!.committed).toBe(part==='handle'?5:0)
    expect(g.step().map(e=>e.kind)).toEqual(part==='handle'?['released']:['changed','released'])
  }
  g.down('left','handle')
  g.drag('left','handle',.01)
  g.up('left','handle',true)
  expect(g.get('left','handle')!.committed).toBe(0)
})

it('does not emit a change when a strict decimal step rounds back to its initial detent',()=>{
  const g=setup({id:'dial',part:'rim',type:'rotate',strict:true,gesture:'arcDrag',min:.1,max:.4,steps:3,initial:.3})
  for(const path of [[.01],[.3,-.3]]){
    g.down('left','rim')
    for(const delta of path)g.drag('left','rim',delta)
    g.up('left','rim',true)
    expect(g.get('left','rim')).toMatchObject({index:2,q:.3,committed:.3})
    expect(g.step().map(e=>e.kind)).toEqual(['released'])
  }
})

it('resolves the same half stop for one motion and many small samples without carrying overshoot',()=>{
  const g=setup(dial),s=g.get('left','rim')!
  for(const count of [1,100,120,600]){
    g.down('left','rim')
    for(let i=0;i<count;i++)g.drag('left','rim',.15/count)
    expect(s.index,'samples '+count).toBe(3)
    g.drag('left','rim',-1e-8)
    expect(s.index).toBe(2)
    g.drag('left','rim',-2)
    g.drag('left','rim',.1)
    expect(s.index).toBe(1)
    g.cancel()
    expect(s).toMatchObject({...at(2),committed:-8})
  }
})
