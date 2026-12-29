import {beforeAll,expect,it} from 'vitest'
import R from '@dimforge/rapier3d-compat'
import {validate} from '../contracts/validate'
import {createControls} from './controls'
import {createSignals} from './signals'
import {simulate} from './world'
import type {Control,Level,Signal} from './types'

beforeAll(async()=>{await R.init()})
const port={object:'a',control:'lever'}
const R0=-.0004939734935760498,F=-.05949397385120392
const L=-.04179397374391555,D=-.05595397382974624
const counter=(id:string):Signal=>({id,kind:'counter',unit:'count',initial:0,min:0,max:99})
function level(timed=false):Level{
  const lever:Control={type:'slide',id:'lever',part:'handle',gesture:'axisDrag',strict:true,
    min:F,max:R0,initial:R0,latch:{catchAt:.7,tripAt:.94,returnSteps:21,cancelControl:'cancel',completeSignal:'finished'}}
  return {schemaVersion:1,id:'cycle',revision:1,seed:55,
    scene:{template:'studio@1',gravity:[0,0,0],art:'art@1'},zones:[],
    objects:[{id:'a',prefab:'box@1',position:[0,1,0],physics:{type:'fixed'},controls:[
      lever,{id:'cancel',part:'reset',type:'press',initial:0,min:0,max:1,pressed:1},
      {id:'external',part:'pulse',type:'toggle',initial:0,min:0,max:1},
      {id:'enabled',part:'power',type:'toggle',initial:1,min:0,max:1}
    ]}],
    signals:[
      {id:'held',kind:'input',...port,property:'latched'},
      {id:'moving',kind:'input',...port,property:'returning'},
      {id:'home',kind:'not',sources:['moving']},
      {id:'power',kind:'input',object:'a',control:'enabled',property:'on'},
      timed?{id:'finished',kind:'stable',sources:['held'],seconds:7}:
        {id:'finished',kind:'input',object:'a',control:'external',property:'on'},
      ...['locks','starts','returns','releases'].map(counter)
    ],
    links:[
      {type:'link',op:'enable',target:port,source:'power'},
      {type:'link',op:'increment',write:'locks',on:{...port,event:'latched'},when:'held'},
      {type:'link',op:'increment',write:'starts',on:{...port,event:'unlatched'},when:'moving'},
      {type:'link',op:'increment',write:'returns',on:{...port,event:'returned'},when:'home'},
      {type:'link',op:'increment',write:'releases',on:{...port,event:'released'}}
    ],winCondition:{type:'state',source:'returns',unit:'count',op:'==',value:1},onWin:[{type:'showSuccess'}]}
}
function session(data=level()){
  const c=createControls(data),signals=createSignals(data,c,[])
  const down=()=>c.down('a','handle')
  const drag=(d:number)=>c.drag('a','handle',-d)
  const up=()=>c.up('a','handle',true)
  const click=(part:string)=>{expect(c.down('a',part)).toBe(true);c.up('a',part,true)}
  const lock=()=>{expect(down()).toBe(true);drag(1);up()}
  const step=()=>signals.advance([],c.step)
  return {c,signals,down,drag,up,click,lock,step,state:c.byId('a','lever')!,v:signals.values}
}

function cascade(sources:Record<string,string>,reverse=false){
  const data=level(),controls=data.objects[0].controls!,root=controls[0]
  delete root.latch!.completeSignal
  data.signals!.push({id:'clock',kind:'stable',sources:['power'],seconds:2},
    {id:'started',kind:'flag',initial:false})
  data.links!.push({type:'link',op:'set',write:'started',on:{...port,event:'unlatched'}})
  for(const [id,source] of Object.entries(sources)){
    const latch={catchAt:.7,tripAt:.94,returnSteps:21,...source?{completeSignal:source}:{}}
    controls.push({...root,id,part:id,latch})
    data.signals!.push({id:id+'Moving',kind:'input',object:'a',control:id,property:'returning'})
  }
  if(reverse)controls.reverse()
  return data
}

function arm(data:Level){
  const s=session(data)
  for(const {part,latch} of data.objects[0].controls!)if(latch){
    expect(s.c.down('a',part)).toBe(true)
    s.c.drag('a',part,-1)
    s.c.up('a',part,true)
  }
  s.step()
  const trip=(part:string)=>{
    expect(s.c.down('a',part)).toBe(true)
    s.c.drag('a',part,-.24)
  }
  return {...s,trip}
}

it.each([false,true].flatMap(reverse=>[false,true].map(manual=>({reverse,manual}))))(
  'resolves a completion chain in one tick, reverse=$reverse, concurrent manual=$manual',({reverse,manual})=>{
    const {step,trip,signals}=arm(cascade({second:'moving',third:'secondMoving'},reverse))
    if(manual)trip('second')
    trip('handle')
    const events=step()
    expect(events).toMatchObject([
      {kind:'unlatched',control:'lever',cause:'manual'},
      {kind:'unlatched',control:'second',cause:'complete',causes:manual?['complete','manual']:['complete'],
        completeEdge:{signal:'moving',phase:'mechanical'}},
      {kind:'unlatched',control:'third',cause:'complete',completeEdge:{signal:'secondMoving',phase:'mechanical'}}
    ])
    expect(signals.windows.clock.ticks).toBe(2)
    for(let i=1;i<21;i++)expect(step()).toEqual([])
    const order=['lever','second','third']
    expect(step().map(e=>[e.kind,e.control])).toEqual((reverse?order.reverse():order).map(id=>['returned',id]))
    expect(signals.windows.clock.ticks).toBe(23)
    expect(step()).toEqual([])
  })

it('combines an upstream mechanical write and a direct edge in a diamond without an extra tick',()=>{
  const data=cascade({left:'started',right:'moving',last:'both'},true)
  data.signals!.push({id:'both',kind:'and',sources:['leftMoving','rightMoving']})
  const {step,trip,signals}=arm(data)
  trip('handle')
  expect(step().map(e=>e.control)).toEqual(['lever','right','left','last'])
  expect(signals.windows.clock.ticks).toBe(2)
  expect(signals.values).toMatchObject({started:true,both:true,lastMoving:true})
})

it.each([false,true])('does not sample intermediate dependency states across layers=$0',dependent=>{
  const data=cascade({second:dependent?'moving':'',third:'partial'},true)
  data.signals!.push({id:'still',kind:'not',sources:['secondMoving']},
    {id:'partial',kind:'and',sources:['moving','still']})
  const {step,trip,c}=arm(data)
  if(!dependent)trip('second')
  trip('handle')
  expect(step().map(e=>e.control).sort()).toEqual(['lever','second'])
  for(let i=0;i<22;i++)expect(step().some(e=>e.control==='third')).toBe(false)
  expect(c.byId('a','third')).toMatchObject({latched:true,returning:false})
})

function watch(data:Level,id:string,source:string){
  data.signals!.push({id:id+'Ready',kind:'stable',sources:[source],seconds:.25},
    {id,kind:'not',sources:[id+'Ready']})
}
function settled(data:Level){
  validate('Level',data)
  const s=arm(data)
  for(let i=1;i<14;i++)s.step()
  expect(s.signals.windows.lostReady).toMatchObject({ready:false,ticks:14})
  s.step()
  expect(s.signals.windows.lostReady).toMatchObject({ready:true,ticks:15})
  for(let i=15;i<20;i++)s.step()
  return s
}

it.each(['peers','chain','write','quiet','rejected','absent'])('stable cascade settles a window and its held ticket after %s',mode=>{
  const transient=['peers','chain','write'].includes(mode)
  const useWrite=['write','rejected','absent'].includes(mode)
  const data=cascade({second:mode==='chain'?'moving':mode==='quiet'?'never':'',third:'lost'},true)
  data.signals!.push({id:'never',kind:'and',sources:['moving','held']},
    {id:'together',kind:'or',sources:['home',useWrite?'started':'secondMoving']},
    {id:'accepted',kind:'flag',initial:false})
  watch(data,'lost','together')
  data.signals!.push({id:'again',kind:'stable',sources:['lostReady'],seconds:.05},
    {id:'both',kind:'and',sources:['again','power']})
  for(const when of ['lostReady','lost','both']){
    const write=when+'Passed'
    data.signals!.push({id:write,kind:'flag',initial:false})
    data.links!.push({type:'link',op:'set',when,write,on:{...port,event:'unlatched'}})
  }
  const writer=data.links!.find(l=>'write' in l&&l.write==='started')!
  if('on' in writer){
    if(mode==='rejected')writer.when='held'
    if(mode==='absent')writer.on.control='second'
  }
  const key={object:'a',control:'external'}
  data.links!.push({type:'link',op:'enable',source:'lostReady',target:key},
    {type:'link',op:'set',write:'accepted',when:'lostReady',on:{...key,event:'activate'}})
  const {trip,step,signals,c}=settled(data)
  expect(signals.values.both).toBe(true)
  expect(c.down('a','pulse')).toBe(true)
  if(mode==='peers')trip('second')
  trip('handle')
  const events=step().map(e=>e.control).sort()
  expect(events).toEqual(!transient?['lever','third']:mode==='write'?['lever']:['lever','second'])
  // The event guard sees both peer transitions but no later layers or
  // same-batch writes. A guard's observation must not reset the window.
  expect(signals.values).toMatchObject({lostReadyPassed:mode==='peers',lostPassed:mode!=='peers',bothPassed:mode==='peers'})
  expect(signals.windows.lostReady).toMatchObject({ready:transient,ticks:transient?15:0,epoch:transient?0:1})
  expect(c.byId('a','external')!.active).toBe(transient)
  c.up('a','pulse',true)
  expect(signals.values.accepted).toBe(transient)
  expect(step().filter(e=>e.kind==='unlatched')).toEqual([])
  expect(c.byId('a','third')!.latched).toBe(transient)
})

it.each([14,15])('stable cascade samples time once before resolving a manual release on step %i',tick=>{
  const data=cascade({next:'lost'})
  watch(data,'lost','held')
  data.signals!.push({id:'checked',kind:'flag',initial:false})
  data.links!.push({type:'link',op:'set',on:{...port,event:'unlatched'},write:'checked',when:'lostReady'})
  validate('Level',data)
  const {trip,step,signals}=arm(data)
  for(let i=1;i<tick-1;i++)step()
  trip('handle')
  expect(step().map(e=>e.control)).toEqual(tick===15?['lever','next']:['lever'])
  expect(signals.values.checked).toBe(false)
  expect(step()).toEqual([])
})

it('stable cascade follows enable revocation and keeps complete, cancel and manual together',()=>{
  const data=cascade({next:'lost'}),controls=data.objects[0].controls!
  controls.push({...controls[1],part:'stop',id:'stop'})
  controls.find(c=>c.id==='next')!.latch!.cancelControl='stop'
  data.signals!.push({id:'busy',kind:'input',object:'a',control:'cancel',property:'active'})
  data.links!.push({type:'link',op:'enable',source:'held',target:{object:'a',control:'cancel'}})
  watch(data,'lost','busy')
  validate('Level',data)
  const {trip,step,c,click,signals}=arm(data)
  expect(c.down('a','reset')).toBe(true)
  for(let i=0;i<15;i++)step()
  expect(signals.values.lostReady).toBe(true)
  click('stop')
  trip('next')
  trip('handle')
  expect(step().filter(e=>e.control==='next')).toMatchObject([
    {kind:'unlatched',cause:'complete',causes:['complete','cancel','manual'],completeEdge:{phase:'mechanical'}}
  ])
  expect(signals.values.busy).toBe(false)
  expect(step()).toEqual([])
})

it.each([false,true].flatMap(spare=>[false,true].map(manual=>({spare,manual}))))(
  'stable cascade propagates a window loss once, spare=$spare, manual=$manual',({spare,manual})=>{
    const source=spare?'either':'lost',data=cascade({next:source,idle:''},manual)
    watch(data,'lost','held')
    data.signals!.push({id:'either',kind:'or',sources:['lost','idleMoving']})
    const {trip,step,signals}=settled(data)
    if(manual)trip('next')
    trip('handle')
    expect(step()).toMatchObject([
      {kind:'unlatched',control:'lever',cause:'manual'},
      {kind:'unlatched',control:'next',cause:'complete',causes:manual?['complete','manual']:['complete'],
        completeEdge:{signal:source,phase:'mechanical'}}
    ])
    expect(signals.values).toMatchObject({lost:true,either:true,idleMoving:false})
    expect(signals.windows.clock.ticks).toBe(21)
    for(let i=1;i<21;i++)expect(step()).toEqual([])
    expect(step().map(e=>e.control).sort()).toEqual(['lever','next'])
    expect(step()).toEqual([])
  })

it.each([false,true])('stable cascade traces a window through an event write, reverse=%s',reverse=>{
  const data=cascade({middle:'lost',last:'lostAgain'},reverse)
  data.signals!.push({id:'before',kind:'not',sources:['started']},
    {id:'middleHeld',kind:'input',object:'a',control:'middle',property:'latched'})
  watch(data,'lost','before')
  watch(data,'lostAgain','middleHeld')
  const {trip,step,signals}=settled(data)
  trip('handle')
  expect(step().map(e=>e.control)).toEqual(['lever','middle','last'])
  expect(signals.values).toMatchObject({started:true,lost:true,lostAgain:true})
  expect(step()).toEqual([])
})

it.each([false,true])('stable cascade preserves reciprocal feedback isolation, spare=%s',spare=>{
  const data=cascade({second:spare?'either':'lost',idle:'',outside:'lost'},spare)
  const root=data.objects[0].controls!.find(c=>c.id==='lever')!
  root.latch!.completeSignal='reverseLoss'
  data.signals!.push({id:'secondHeld',kind:'input',object:'a',control:'second',property:'latched'},
    {id:'either',kind:'or',sources:['lost','idleMoving']})
  watch(data,'lost','held')
  watch(data,'reverseLoss','secondHeld')
  const {trip,step}=settled(data)
  trip('handle')
  expect(step().map(e=>e.control)).toEqual(['lever','outside'])
  expect(step()).toMatchObject([{control:'second',cause:'complete',completeEdge:{phase:'step'}}])
  expect(step()).toEqual([])
})

it('stable cascade admits a timed return path and rejects a parallel direct cycle',()=>{
  const data=cascade({second:'moving'},true)
  const root=data.objects[0].controls!.find(c=>c.id==='lever')!
  root.latch!.completeSignal='lost'
  data.signals!.push({id:'secondHeld',kind:'input',object:'a',control:'second',property:'latched'},
    {id:'loop',kind:'or',sources:['lost','secondMoving']})
  watch(data,'lost','secondHeld')
  const {trip,step}=settled(data)
  trip('handle')
  expect(step().map(e=>e.control)).toEqual(['lever','second'])
  root.latch!.completeSignal='loop'
  expect(()=>validate('Level',data)).toThrow('/latch/completeSignal E_CYCLE')
})

it('stable cascade permits external input to and output from the same feedback group',()=>{
  const data=cascade({second:'lost',trigger:'',outside:'lost'},true)
  data.objects[0].controls!.find(c=>c.id==='lever')!.latch!.completeSignal='enter'
  data.signals!.push({id:'secondHeld',kind:'input',object:'a',control:'second',property:'latched'},
    {id:'enter',kind:'or',sources:['reverseLoss','triggerMoving']})
  watch(data,'lost','held')
  watch(data,'reverseLoss','secondHeld')
  const {trip,step}=settled(data)
  trip('trigger')
  expect(step().map(e=>e.control)).toEqual(['trigger','lever','outside'])
  expect(step().map(e=>e.control)).toEqual(['second'])
  expect(step()).toEqual([])
})

const priority=['complete','cancel','manual']
const orders=priority.flatMap(a=>[a,...priority.filter(b=>a!==b).flatMap(b=>[
  [a,b].join('-'),[a,b,priority.find(c=>c!==a&&c!==b)].join('-')
])])
it.each(orders)('resolves one lock and exactly one completion for %s',order=>{
  const {c,signals,down,drag,up,click,lock,step,state,v}=session()
  const requests=order.split('-'),causes=priority.filter(c=>requests.includes(c))
  const source=causes[0]==='complete'?'finished':causes[0]==='manual'?'lever':'cancel'
  lock()
  expect(step().map(e=>e.kind)).toEqual(['changed','latched','released'])
  for(const request of requests){
    if(request==='manual'){expect(down()).toBe(true);drag(.24)}
    else click(request==='cancel'?'reset':'pulse')
  }
  const release=step().filter(e=>e.kind==='unlatched')
  expect(release).toHaveLength(1)
  const common={...port,sequence:1,cycle:1,source,cause:causes[0],causes,from:state.q,
    ...causes.includes('manual')?{manualSequence:requests.indexOf('manual')+2}:{},
    ...causes.includes('cancel')?{cancelSequence:requests.indexOf('cancel')+2}:{},
    ...causes.includes('complete')?{completeEdge:{signal:'finished',phase:'input'}}:{}}
  expect(release[0]).toEqual({...common,kind:'unlatched'})
  expect(state.q).toBeCloseTo(causes.includes('manual')?D:L,14)
  expect(state).toMatchObject({returning:true,latched:false,returnSource:causes[0],active:false})
  expect(v).toMatchObject({held:false,moving:true,locks:1,starts:1,returns:0,releases:1})
  expect(signals.snapshot().writes).toEqual([{index:2,sequence:1,write:'starts',accepted:true,
    before:0,after:1,qualification:'mechanical',reason:'committed'}])
  up();c.cancel();click('reset');click('pulse')
  for(let k=1;k<=21;k++){
    expect(down()).toBe(false)
    const events=step().filter(e=>e.control==='lever')
    if(k<21){
      expect(events).toEqual([])
      expect(v.returns).toBe(0)
      expect(state.q).not.toBe(R0)
    }else expect(events).toEqual([{...common,kind:'returned'}])
  }
  expect(v).toMatchObject({held:false,moving:false,locks:1,starts:1,returns:1,releases:1})
  expect(signals.snapshot().writes).toEqual([{index:3,sequence:1,write:'returns',accepted:true,
    before:0,after:1,qualification:'mechanical',reason:'committed'}])
  for(let i=0;i<42;i++)expect(step()).toEqual([])
  expect(v.returns).toBe(1)
})

it('ignores initial high, remembers a transient edge and consumes further edges during return',()=>{
  const data=level()
  data.objects[0].controls![2].initial=1
  const {click,lock,step,v,state}=session(data)
  lock();step()
  expect(v).toMatchObject({held:true,finished:true,starts:0})
  click('pulse');click('pulse');click('pulse')
  expect(v.finished).toBe(false)
  expect(step().at(-1)).toMatchObject({kind:'unlatched',cause:'complete',completeEdge:{signal:'finished',phase:'input'}})
  click('pulse')
  for(let i=0;i<21;i++)step()
  lock();step()
  expect(v).toMatchObject({held:true,finished:true,starts:1,returns:1})
  expect(state.cycle).toBe(6)
  click('pulse');step();click('pulse')
  expect(step().at(-1)).toMatchObject({kind:'unlatched',cycle:6,sequence:6,cause:'complete'})
})

it.each([false,true])('samples completion after disabling a held key, via companion=%s',companion=>{
  const data=level(),body=data.objects[0],controls=body.controls!
  const latch=controls[0].latch!
  delete latch.cancelControl
  latch.completeSignal='request'
  if(companion){
    controls.push({...controls[1],id:'peer',part:'other'})
    body.pressGroups=[{id:'pair',modes:[
      {key:'cancel',also:['peer'],repeat:'release'},{key:'peer',repeat:'release'}
    ]}]
  }
  data.signals!.push(
    {id:'deadline',kind:'stable',sources:['power'],seconds:1},
    {id:'open',kind:'not',sources:['deadline']},
    {id:'busy',kind:'input',object:'a',control:'cancel',property:'active'},
    {id:'request',kind:'and',sources:['deadline','busy']})
  data.links!.push({type:'link',op:'enable',source:'open',target:{object:'a',control:companion?'peer':'cancel'}})
  const g=simulate(data),c=g.controls
  try{
    c.down('a','handle');c.drag('a','handle',-1);c.up('a','handle',true)
    g.step()
    expect(c.down('a','reset')).toBe(true)
    for(let i=1;i<59;i++)g.step()
    expect(g.snapshot()).toMatchObject({tick:59,signals:{deadline:false,busy:true,request:false}})
    g.step()
    expect(g.snapshot()).toMatchObject({tick:60,controlEvents:[],writes:[],
      signals:{deadline:true,busy:false,request:false,held:true,moving:false}})
    c.up('a','reset',true)
    for(let i=0;i<21;i++)g.step()
    expect(g.snapshot()).toMatchObject({tick:81,controls:{a:{cancel:{activations:0},lever:{q:L,latched:true}}},
      signals:{starts:0,returns:0}})
    expect(g.hold.events).toBe(0)
    expect(c.down('a','handle')).toBe(true)
    c.drag('a','handle',-.24)
    g.step()
    expect(g.snapshot().controlEvents).toMatchObject([{cause:'manual',causes:['manual']}])
    for(let i=0;i<21;i++)g.step()
    expect(g.hold.events).toBe(1)
  }finally{g.dispose()}
})

it('samples completion between two real inputs on a second device in one step',()=>{
  const data=level(),other=structuredClone(data.objects[0])
  other.id='b';other.position=[2,1,0]
  const lever=other.controls![0]
  lever.initial=lever.min
  delete lever.latch!.cancelControl
  lever.latch!.completeSignal='busy'
  data.objects.push(other)
  data.signals!.push({id:'busy',kind:'input',object:'b',control:'cancel',property:'active'})
  const {c,lock,step,v,state}=session(data)
  lock()
  c.down('b','handle');c.drag('b','handle',1);c.up('b','handle',true)
  step()
  expect(c.down('b','reset')).toBe(true)
  expect(v.busy).toBe(true)
  c.up('b','reset',true)
  expect(v.busy).toBe(false)
  expect(step().filter(e=>e.kind==='unlatched')).toMatchObject([
    {object:'b',cause:'complete',causes:['complete'],completeEdge:{signal:'busy',phase:'input'}}
  ])
  expect(state).toMatchObject({latched:true,returning:false})
  expect(step()).toEqual([])
})

it('keeps same-step captures separate and preserves the first valid cancellation per cycle',()=>{
  const {down,drag,up,click,lock,step}=session()
  lock();down();drag(.24);up();click('reset');click('reset')
  const events=step()
  expect(events.map(e=>e.kind)).toEqual([
    'changed','latched','released','activate','released','activate','released','unlatched'
  ])
  expect(events.at(-1)).toMatchObject({cycle:1,cause:'cancel',causes:['cancel','manual'],manualSequence:2,cancelSequence:3})
})

it('disables a preview without releasing a lock and never interrupts a committed return',()=>{
  const {down,drag,up,click,lock,step,v,state}=session()
  lock();step()
  down();drag(.1);click('power')
  expect(down()).toBe(false)
  click('power');up()
  expect(step().filter(e=>e.control==='lever')).toEqual([])
  expect(state).toMatchObject({active:false,latched:true,returning:false})
  down();drag(.24);click('power')
  expect(step().at(-1)).toMatchObject({kind:'unlatched',cause:'manual'})
  for(let i=0;i<21;i++)step()
  expect(v).toMatchObject({locks:1,starts:1,returns:1,releases:1})
  expect(down()).toBe(false)
  click('power')
  expect(down()).toBe(true)
})

it('samples seven seconds once per step and settles on arrival even with a second press still held',()=>{
  const g=simulate(level(true))
  try{
    const c=g.controls,s=c.byId('a','lever')!
    c.down('a','handle');c.drag('a','handle',-1);c.up('a','handle',true)
    for(let i=1;i<420;i++)g.step()
    expect(g.signals.windows.finished).toMatchObject({ticks:419,ready:false})
    expect(s).toMatchObject({latched:true,returning:false,q:L})
    c.down('a','handle');c.drag('a','handle',-.14)
    for(let i=0;i<3;i++)g.readFeedback()
    g.step()
    expect(g.tick).toBe(420)
    expect(c.detached('a','handle',2)).toBe(true)
    expect(s).toMatchObject({active:false,latched:false,returning:true,committed:L})
    expect(s.q).toBeCloseTo(-.05005397379398346,14)
    const frame=g.snapshot()
    expect(frame.controlEvents).toEqual([{...port,kind:'unlatched',cycle:1,sequence:1,from:s.q,
      source:'finished',cause:'complete',causes:['complete'],completeEdge:{signal:'finished',phase:'step'}}])
    expect(frame.signals).toMatchObject({finished:false,moving:true,returns:0,releases:1})
    for(let n=1;n<21;n++){
      g.step()
      expect(g.hold.events).toBe(0)
      expect(s.q).not.toBe(R0)
    }
    g.step()
    expect(g.tick).toBe(441)
    expect(g.hold.events).toBe(1)
    expect(g.snapshot()).toMatchObject({signals:{returns:1,releases:1},controlEvents:[{kind:'returned',cycle:1}],
      writes:[{write:'returns',qualification:'mechanical',sequence:1,after:1}]})
    expect(s).toMatchObject({q:R0,committed:R0,returning:false})
  }finally{g.dispose()}
})

it('starts and completes independent returns on the same tick with identical local names',()=>{
  const data=level()
  const other=structuredClone(data.objects[0])
  other.id='b';other.position=[2,1,0]
  delete other.controls![0].latch!.completeSignal
  data.objects.unshift(other)
  data.signals!.push(counter('arrivals'))
  data.links!.push({type:'link',op:'increment',on:{...port,object:'b',event:'returned'},write:'arrivals'})
  const g=simulate(data)
  try{
    const c=g.controls
    for(const id of ['a','b']){
      c.down(id,'handle');c.drag(id,'handle',-.7);c.up(id,'handle',true)
    }
    g.step()
    c.down('a','handle');c.drag('a','handle',-.24)
    c.down('b','reset');c.up('b','reset',true)
    g.step()
    expect(g.snapshot().controlEvents!.filter(e=>e.kind==='unlatched')).toMatchObject([
      {object:'b',cycle:2,cause:'cancel',cancelSequence:4,from:L},
      {object:'a',cycle:1,cause:'manual',manualSequence:3,from:D}
    ])
    for(let i=0;i<21;i++)g.step()
    expect(g.snapshot()).toMatchObject({tick:23,signals:{returns:1,arrivals:1},
      controlEvents:[{object:'b',kind:'returned',cycle:2},{object:'a',kind:'returned',cycle:1}],
      writes:[{write:'arrivals',sequence:2},{write:'returns',sequence:1}]})
  }finally{g.dispose()}
})

it('drops a partial return, outstanding inputs and signal history on restart',()=>{
  const data=level()
  const old=simulate(data)
  try{
    old.controls.down('a','handle')
    old.controls.drag('a','handle',-.9)
    old.controls.up('a','handle',true)
    old.controls.down('a','reset')
    old.controls.up('a','reset',true)
    for(let i=0;i<11;i++)old.step()
    expect(old.signals.values).toMatchObject({moving:true,locks:1,starts:1,returns:0})
  }finally{old.dispose()}
  const fresh=simulate(data)
  try{
    old.controls.up('a','handle',true)
    for(let i=0;i<44;i++)fresh.step()
    expect(fresh.snapshot()).toMatchObject({controlEvents:[],writes:[],
      controls:{a:{lever:{latched:false,returning:false,active:false,cycle:0,q:R0,committed:R0}}},
      signals:{locks:0,starts:0,returns:0,releases:0}})
    fresh.controls.down('a','handle')
    expect(fresh.controls.sequence('a','handle')).toBe(1)
  }finally{fresh.dispose()}
})
