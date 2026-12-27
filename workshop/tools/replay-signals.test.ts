import {expect,it} from 'vitest'
import {assess,rawValidator} from './replay-core'
import {verifySignalTrace} from './observe-r10'
import sample from '../contracts/examples/level.json'
import type {Level} from '../engine/types'

it('keeps dotted signal, object and control IDs separate and rejects unknown or mistyped raw values',()=>{
  const level=structuredClone(sample) as Level
  level.objects[0].id='panel.a'
  level.objects[0].controls=[{id:'needle.b',type:'slide',part:'meter',driver:'link',min:0,max:2,initial:0}]
  level.signals=[{id:'meter.v',kind:'constant',initial:.5,unit:'1'},{id:'ack',kind:'flag',initial:false}]
  level.links=[{type:'link',source:'meter.v',target:{object:'panel.a',control:'needle.b'},op:'drive'}]
  const check=rawValidator(level)
  const raw={'signals/meter.v':.5,'signals/ack':false,'controls/panel.a/needle.b/q':1}
  check(raw,'/raw')
  for(const key of ['signals/meter/v','signals/missing','controls/panel.a/meter/q','controls/panel.a/needle.b/ghost'])
    expect(()=>check({[key]:0},'/raw')).toThrow('E_REF')
  expect(()=>check({'signals/ack':1},'/raw')).toThrow('E_TYPE')
  expect(()=>check({'controls/panel.a/needle.b/active':0},'/raw')).toThrow('E_TYPE')
  const frame={tick:0,events:0,signals:{'meter.v':.5,ack:false},windows:{},writes:[],
    controls:{'panel.a':{'needle.b':{active:false,q:1,committed:1}}}}
  verifySignalTrace([frame],level)
  expect(assess([frame],{raw,tolerance:0,settlements:0}).failures).toEqual([])
  frame.controls['panel.a']['needle.b'].q=0
  expect(()=>verifySignalTrace([frame],level)).toThrow('E_TRACE')
})
