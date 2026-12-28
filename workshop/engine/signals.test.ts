import {afterEach,beforeAll,it,expect} from 'vitest'
import R from '@dimforge/rapier3d-compat'
import type {Level,Control,Signal} from './types'
import {simulate} from './world'
import {capabilityReferences,validate} from '../contracts/validate'
import {compileSignals} from '../contracts/signals'

beforeAll(async()=>{await R.init()})
const live:ReturnType<typeof simulate>[]=[]
afterEach(()=>{for(const g of live)g.dispose();live.length=0})
const button=(id:string):Control=>({type:'press',id,part:id,min:0,max:.003,initial:0,pressed:.003})
const input=(id:string,control:string,property:Signal['property'],unit?:string):Signal=>({
  id,kind:'input',object:'a.b',control,property,...unit?{unit}:{}
})
const port=(control:string)=>({object:'a.b',control})
const confirm={...port('key'),event:'activate' as const}
const spec=():Level=>({
  schemaVersion:1,id:'signals',revision:1,seed:48,
  scene:{template:'studio@1',gravity:[0,0,0],art:'art@1'},
  objects:[{id:'a.b',prefab:'box@1',position:[0,1,0],physics:{type:'fixed'},controls:[
    {type:'toggle',min:0,max:1,initial:1,id:'switch',part:'switch'},button('key'),button('count'),
    {type:'rotate',min:-90,max:90,initial:0,id:'turn',part:'turn',map:[0,100],unit:'%'},
    {type:'slide',driver:'link',min:0,max:.1,initial:0,id:'dial',part:'dial'}
  ]}],zones:[],
  signals:[
    {id:'ready',kind:'stable',sources:['ok'],seconds:1,released:[port('turn')]},
    {id:'valid',kind:'flag',initial:false},
    {id:'amount',kind:'counter',initial:0,min:0,max:3,unit:'count'},
    {id:'ok',kind:'and',sources:['inside','power']},
    input('power','switch','on'),input('used','turn','value','%'),input('indicator','dial','q','m'),
    {id:'ratio',kind:'map',sources:['used'],range:[0,100],map:[0,1],unit:'1'},
    {id:'inside',kind:'between',sources:['used'],range:[49,51]}
  ],
  links:[
    {type:'link',on:confirm,when:'ready',op:'set',write:'valid'},
    {type:'link',source:'ratio',target:port('dial'),op:'drive'},
    {type:'link',on:{...port('count'),event:'activate'},op:'increment',write:'amount'}
  ],
  outputs:[
    {type:'indicator',mode:'lamp',source:'ready',...port('key')},
    {type:'indicator',mode:'progress',source:'ratio',label:'状态',range:[0,1]},
    {type:'signalAudio',mode:'gain',source:'ratio',label:'强度',range:[0,1]}
  ],
  winCondition:{type:'state',source:'valid',op:'==',value:true},onWin:[{type:'showSuccess',message:'完成'}]
})
function setup(level=spec()){
  validate('Level',level)
  const g=simulate(level)
  live.push(g)
  const down=(key='key')=>g.controls.down('a.b',key)
  const up=(key='key',inside=true)=>g.controls.up('a.b',key,inside)
  const click=(k='key')=>{down(k);up(k)}
  const steps=(n:number)=>{for(let i=0;i<n;i++)g.step()}
  return {g,down,up,click,steps,w:g.signals.windows.ready,v:g.signals.values}
}
function assertNoCountDuringReturn(){
  const level=spec()
  level.objects[0].controls!.find(c=>c.id==='count')!.requireReturn=true
  const {v,g,click,down,up,steps}=setup(level)
  click('count')
  click('count')
  steps(1)
  expect(v.amount).toBe(1)
  expect(g.signals.snapshot().writes).toHaveLength(1)
  steps(4)
  expect(down('count')).toBe(false)
  steps(1)
  up('count')
  expect(g.signals.snapshot().writes).toHaveLength(0)
  expect(v.amount).toBe(1)
  click('count');steps(1)
  expect(v.amount).toBe(2)
}
it('orders inputs and driven control feedback at min, middle and max independent of declaration order',()=>{
  const {v,g,down,up}=setup()
  expect(v.indicator).toBe(.05)
  for(const [delta,q] of [[-1,0],[.5,.05],[.5,.1]]){
    down('turn');g.controls.drag('a.b','turn',delta);up('turn')
    expect(v.indicator).toBeCloseTo(q,10)
    expect(g.controls.byId('a.b','dial')!.q).toBeCloseTo(q,10)
    expect(v.ratio).toBeCloseTo(q*10,10)
  }
  expect(capabilityReferences(spec()).find(v=>v.ref==='link@1')?.paths).toHaveLength(3)
})
it('locks qualification on down at step 59 until a fresh press after 60',()=>{
  const {g,w,v,steps,down,up,click}=setup()
  steps(59)
  expect(w).toMatchObject({ticks:59,ready:false})
  down();steps(40);up();up();steps(1)
  expect(w).toMatchObject({ticks:60,ready:true})
  expect(v.valid).toBe(false)
  expect(g.signals.snapshot().writes).toMatchObject([{reason:'early',accepted:false}])
  click();up();steps(1)
  expect(v.valid).toBe(true)
  expect(g.signals.snapshot().writes).toHaveLength(1)
  expect(g.hold.events).toBe(1)
  const tick=g.tick
  steps(12)
  expect(g.tick).toBe(tick)
})
it('succeeds once on the first new down after the sixtieth complete step',()=>{
  const {g,steps,click}=setup()
  steps(60);click();steps(1)
  expect([g.hold.events,g.tick]).toEqual([1,61])
})
it('invalidates the old qualification even when it is recovered before the physical step',()=>{
  const {g,w,v,steps,down,up,click}=setup()
  steps(60);down();click('switch');click('switch');steps(1)
  expect(w).toMatchObject({epoch:1,ticks:0,ready:false})
  steps(60);up();steps(1)
  expect(v.valid).toBe(false)
  expect(g.signals.snapshot().writes[0]).toMatchObject({reason:'interrupted',epoch:0,accepted:false})
  click();steps(1)
  expect(g.hold.events).toBe(1)
})
it('ignores preview reads and cancels, holds zero while adjusting, resets on restart',()=>{
  const {g,w,v,steps,down,up}=setup()
  steps(31)
  for(let i=0;i<90;i++){g.readFeedback();g.signals.snapshot();g.snapshot()}
  expect(w.ticks).toBe(31)
  down('turn');steps(80);up('turn')
  expect(w.ticks).toBe(0)
  steps(60);down();g.controls.cancel();up()
  down();up('key',false);steps(1)
  expect(v.valid).toBe(false)
  expect(g.signals.snapshot().writes).toEqual([])
  expect(setup().w.ticks).toBe(0)
})
it('saturates an event counter without replaying it on hold, repeated up or idle ticks',()=>{
  const {steps,down,up,click,v}=setup()
  down('count');steps(120)
  expect(v.amount).toBe(0)
  up('count');up('count');steps(4)
  expect(v.amount).toBe(1)
  for(let i=0;i<9;i++)click('count')
  expect(v.amount).toBe(3)
  assertNoCountDuringReturn()
})
it('cancels a disabled capture before a same-tick re-enable',()=>{
  const l=spec()
  l.links!.push({type:'link',op:'enable',source:'power',target:port('turn')})
  const {g,down,click,up}=setup(l)
  down('turn');g.controls.drag('a.b','turn',.2);click('switch')
  expect(g.controls.byId('a.b','turn')).toMatchObject({enabled:false,active:false,q:0})
  expect(down('turn')).toBe(false)
  click('switch');up('turn')
  expect(g.controls.byId('a.b','turn')!.committed).toBe(0)
})
it('checks hold and state trees without settling during an active control gesture',()=>{
  const l=spec()
  l.winCondition={type:'hold',seconds:.5,child:{type:'all',children:[
    {type:'state',source:'amount',op:'>=',unit:'count',value:1},
    {type:'not',child:{type:'state',source:'power',op:'==',value:false}}]}}
  const {steps,click,down,g,up}=setup(l)
  click('count');down('key');steps(40)
  expect(g.hold.events).toBe(0)
  up();steps(1)
  expect(g.hold.events).toBe(1)
})
it('applies unit-aware arithmetic, choice and memory without an expression interpreter',()=>{
  const l=spec()
  l.signals!.push({id:'inv',kind:'not',sources:['power']},{id:'both',kind:'or',sources:['inv','ready']},
    {id:'small',kind:'clamp',sources:['ratio'],range:[0,.3]},
    {id:'scaled',kind:'product',sources:['small','used']},
    {id:'gap',kind:'difference',sources:['scaled','used']},
    {id:'chosen',kind:'select',sources:['inv','used','gap']},
    {id:'latched',kind:'flag',initial:false})
  l.links!.push({type:'link',op:'toggle',on:{...port('switch'),event:'changed'},write:'latched'})
  const {v,click}=setup(l)
  expect(v.chosen).toBe(35)
  click('switch')
  expect(v.chosen).toBe(50)
  expect(v.latched).toBe(true)
  click('switch')
  expect(v.latched).toBe(false)
})
const invalid:[string,(l:Level)=>void][]=[
  ['E_CYCLE',l=>l.signals![3].sources=['ready','power']],
  ['E_CYCLE',l=>l.signals![7].sources=['indicator']],
  ['E_CYCLE',l=>l.links!.push({type:'link',op:'enable',source:'ok',target:port('turn')})],
  ['E_CONFLICT',l=>l.links!.push(l.links![0])],
  ['E_CONFLICT',l=>l.outputs!.push(l.outputs![0])],
  ['E_CONFLICT',l=>l.outputs!.push(l.outputs![2])],
  ['E_DEPENDENCY',l=>l.links!.splice(1,1)],
  ['E_UNIT',l=>l.signals![5].unit='m'],
  ['E_UNIT',l=>l.signals![7].unit='deg'],
  ['E_RANGE',l=>l.signals![7].map=[0,2]],
  ['E_RANGE',l=>l.signals![7].range=[1,1]],
  ['E_RANGE',l=>l.outputs![2].range=[0,0]],
  ['E_TYPE',l=>l.winCondition={type:'state',source:'valid',op:'==',value:1}],
  ['E_REF',l=>l.signals![3].sources=['unknown','power']],
  ['E_REF',l=>l.signals![5].property='x'],
  ['E_DUPLICATE',l=>l.signals!.push(l.signals![0])],
  ['E_REQUIRED',l=>delete l.signals![0].seconds],
  ['E_REQUIRED',l=>delete (l.links![0] as any).on]
]
it.each(invalid)('rejects invalid signal #%# %s before simulation',(code,edit)=>{
  const level=spec()
  edit(level)
  expect(()=>compileSignals(level)).toThrow(code)
})

it('rejects reciprocal enable dependencies even through derived booleans',()=>{
  const l=spec()
  l.signals!.push(input('first','count','active'),input('second','key','active'),
    {id:'negated',kind:'not',sources:['second']})
  l.links!.push({type:'link',source:'first',op:'enable',target:port('key')},
    {type:'link',source:'negated',op:'enable',target:port('count')})
  expect(()=>validate('Level',l)).toThrow('E_CYCLE')
})
