import {expect,it} from 'vitest'
import {createControls} from './controls'
import type {Control} from './types'

const rest=-.0004939734935760498,full=-.05949397385120392
const L=.7,D=.94,epsilon=.0024
const port={object:'machine',control:'lever'}
function setup(direction=-1,returnSteps=21){
  const initial=direction<0?rest:full,end=direction<0?full:rest
  const q=(d:number)=>initial+(end-initial)*d
  const lever:Control={id:'lever',part:'handle',type:'slide',min:full,max:rest,initial,
    gesture:'axisDrag',strict:true,latch:{catchAt:L,tripAt:D,returnSteps,cancelControl:'reset'}}
  const button:Control={id:'reset',part:'button',type:'press',min:0,max:1,initial:0,pressed:1}
  const c=createControls({objects:[{id:port.object,prefab:'box@1',position:[0,1,0],
    physics:{type:'fixed'},controls:[lever,button]}]})
  const down=()=>c.down(port.object,'handle')
  const drag=(distance:number)=>c.drag(port.object,'handle',direction*distance)
  const up=()=>c.up(port.object,'handle',false)
  const reset=()=>{c.down(port.object,'button');c.up(port.object,'button',true)}
  const lock=()=>{down();drag(L);up()}
  return {c,s:c.byId(port.object,port.control)!,q,down,drag,up,reset,lock}
}

for(const direction of [-1,1]){
  it.each([L-epsilon,L,L+epsilon,1])('tests the first release at travel %s on axis '+direction,d=>{
    const {c,s,q,down,drag,up}=setup(direction)
    expect(s).toMatchObject({q:q(0),latched:false,returning:false,cycle:0})
    down();drag(d)
    for(let i=0;i<90;i++)expect(c.step()).toEqual([])
    expect(s).toMatchObject({active:true,latched:false,committed:q(0)})
    expect(s.q).toBeCloseTo(q(d),14)
    up()
    const caught=d>=L,at=caught?L:0
    expect(s).toMatchObject({active:false,latched:caught,cycle:caught?1:0,committed:q(at),q:q(at)})
    expect(s.ratio).toBeCloseTo(direction>0?at:1-at,14)
    expect(c.step()).toEqual([
      ...caught?[{...port,kind:'changed',sequence:1},{...port,kind:'latched',sequence:1,cycle:1,source:'lever'}]:[],
      {...port,kind:'released',sequence:1}
    ])
    expect(c.step()).toEqual([])
  })

  it('returns to the proper committed position after reversals and interruptions on axis '+direction,()=>{
    const {c,s,q,down,drag,up,lock}=setup(direction)
    down();drag(1.5);drag(L-epsilon-1);up()
    expect(s).toMatchObject({q:q(0),latched:false})
    expect(c.step().map(e=>e.kind)).toEqual(['released'])
    down();drag(1);c.cancel();up()
    expect(c.step()).toEqual([])
    expect(s.q).toBe(q(0))
    lock();c.step()
    for(const d of [0,-1,D-L-epsilon]){
      down();drag(d)
      expect(s.q).toBeCloseTo(q(L+Math.max(0,d)),14)
      up()
      expect(c.step().map(e=>e.kind)).toEqual(['released'])
      expect(s).toMatchObject({q:q(L),committed:q(L),latched:true,returning:false,cycle:3})
    }
    down();drag(.1);c.cancel();up()
    expect(c.step()).toEqual([])
    expect(s.q).toBe(q(L))
  })

  it.each([D,D+epsilon,1])('detaches on the second press at travel %s on axis '+direction,d=>{
    const {c,s,q,down,drag,up,lock}=setup(direction)
    lock();c.step()
    down();drag(-1);drag(d-L)
    expect(c.detached(port.object,'handle',2)).toBe(true)
    expect(c.detached(port.object,'handle',1)).toBe(false)
    expect(s.active).toBe(false)
    drag(-1);up();c.cancel()
    expect(down()).toBe(false)
    const start=c.step()
    expect(start).toHaveLength(1)
    expect(start[0]).toMatchObject({...port,kind:'unlatched',sequence:1,cycle:1,source:'lever',
      cause:'manual',causes:['manual'],manualSequence:2})
    expect(s).toMatchObject({latched:false,returning:true,returnSource:'manual',committed:q(L)})
    const from=s.q
    expect(from).toBeCloseTo(q(d),14)
    for(let k=1;k<=21;k++){
      expect(down()).toBe(false)
      up();c.cancel()
      const events=c.step()
      expect(s.q).toBeCloseTo(from+(q(0)-from)*k/21,14)
      if(k<21){
        expect(s.q).not.toBe(q(0))
        expect(s).toMatchObject({returning:true,committed:q(L)})
        expect(events).toEqual([])
      }else expect(events).toEqual([{...start[0],kind:'returned'}])
    }
    expect(s).toMatchObject({q:q(0),committed:q(0),latched:false,returning:false,returnSource:'manual'})
    for(let i=0;i<42;i++)expect(c.step()).toEqual([])
    expect(down()).toBe(true)
    expect(c.detached(port.object,'handle',2)).toBe(false)
    expect(s.returnSource).toBeUndefined()
  })
}

it.each([1,600])('starts a return at the held position for exactly %s steps',steps=>{
  const {c,s,q,down,drag,up,reset,lock}=setup(-1,steps)
  reset()
  expect(c.step().map(e=>e.kind)).toEqual(['activate','released'])
  lock();c.step()
  c.down(port.object,'button');c.up(port.object,'button',false)
  expect(c.step()).toEqual([])
  down();drag(.14);reset()
  const events=c.step()
  expect(events.map(e=>e.kind)).toEqual(['activate','released','unlatched'])
  expect(events[2]).toMatchObject({cycle:2,sequence:2,cause:'cancel',source:'reset',cancelSequence:5})
  expect(s.q).toBeCloseTo(q(.84),14)
  expect(c.detached(port.object,'handle',4)).toBe(true)
  up()
  for(let i=1;i<steps;i++){
    expect(c.step()).toEqual([])
    expect(s.q).not.toBe(q(0))
  }
  expect(c.step().map(e=>e.kind)).toEqual(['returned'])
  expect(s.q).toBe(q(0))
})
