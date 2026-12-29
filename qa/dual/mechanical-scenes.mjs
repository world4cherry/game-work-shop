// Standalone browser probes. The dimensions, end stops and expected actions
// are fixed here, independently of a replay or an existing author project.
import assert from 'node:assert/strict'
import {bell} from '../foundation/q03-scene.mjs'

const thermostat={id:'cozy-home/thermostat@1',bytes:320072,license:'CC0-1.0',
  sha256:'c9e2f0683e226993b5d353e01aae0b3de9abb0a2a70e872be7fe394240cabba8'}
const toaster={id:'nvidia-simready/appliance-toaster-a01@1',bytes:2381028,license:'CC-BY-4.0',
  sha256:'34a9c63cd93e7694c952c828c19696796ad42fce10c91bac0b0e8503c854c9c2'}
const step=(type,fields,durationMs=0)=>({type,...fields,durationMs,timeoutMs:4000})
const wait=ms=>step('wait',{},ms)
const state=(source,value=true)=>({type:'state',source,op:'==',value})
const input=(id,control,property,unit)=>({id,kind:'input',object:'device',control,property,...(unit?{unit}:{})})
const view=name=>step('click',{view:name})
function drag(part,anchor,dy){
  const role={target:'device',part}
  const goal={...role,deltaView:[0,dy]}
  return [step('down',{...role,anchor}),step('move',goal,250),step('up',goal)]
}
function fixture(id,title,task,model,size,rotation,partBindings,controls){
  const level={schemaVersion:1,id,revision:1,seed:7371,
    scene:{template:'studio@1',title,task,art:'art@1',gravity:[0,0,0],camera:'orthographic',
      framing:{profile:'parallel@1',min:[-.97,-.2,-.9],max:[.97,1.7,.9]},
      orbit:{center:[0,.75,0],minPitch:12,maxPitch:12,minZoom:.8,maxZoom:1.6,yawLimit:55}},
    objects:[{id:'device',prefab:'box@1',position:[0,.75,0],physics:{type:'fixed'},size,rotation,controls}],
    zones:[],onWin:[{type:'showSuccess',message:'操作完成'}]}
  const partRequirements=Object.fromEntries(controls.map(c=>[c.part,c.type+'@1']))
  const art={schemaVersion:1,title,task,credit:model===toaster?'NVIDIA · CC BY 4.0':'Grab3D · CC0',
    palette:{sky:'#F6EFE7',base:'#BFDFDE',accent:'#205E6E'},navigation:[{revision:1,label:title}],
    placements:[{bind:'device',asset:model.id,position:[0,0,0],pivot:'center',extent:Math.max(...size),yaw:0,
      partBindings,partRequirements}],assets:[{...model}]}
  return {level,art}
}
function script(scene,steps,id,negative,raw,check){
  const base={schemaVersion:1,levelId:scene.level.id,revision:1,seed:scene.level.seed}
  const solution={...base,steps,timeoutMs:20000}
  const acceptance={...base,cases:[{id,source:'author',initial:'reset',steps:negative,observeMs:500,
    expected:{raw,tolerance:0,settlements:0}}]}
  return {...scene,solution,acceptance,check}
}

function bellScene(){
  const controls=['top','bottom'].map((part,i)=>({id:i?'b':'a',part,type:'press',
    min:0,max:.003,initial:0,pressed:.003,returnSteps:6}))
  const scene=fixture('bell','双键切换','按上键，查看局部后改按下键。',bell,
    [.86,1.46,.558],[0,0,0],{top:'upper',bottom:'lower'},controls)
  const {level}=scene
  level.scene.orbit.views=[
    {id:'near',label:'局部',zoom:1.4,focus:{object:'device',part:'top'}},
    {id:'body',label:'整机',zoom:1.1,focus:{object:'device'}}
  ]
  level.objects[0].pressGroups=[{id:'choice',modes:[{key:'a',repeat:'release'},{key:'b',repeat:'release'}]}]
  level.signals=[input('count','a','activations','count'),input('selected','b','latched')]
  level.winCondition={type:'all',children:[{...state('count',1),unit:'count'},state('selected')]}
  const click=part=>step('click',{target:'device',part,anchor:'center'},50)
  const first=[click('top'),wait(150),view('near'),view('body'),view('back'),view('near'),view('reset')]
  return script(scene,[...first,click('bottom')],'first-only',first,
    {'controls/device/a/latched':true,'controls/device/b/latched':false,'signals/count':1},(job,t)=>{
      const solved=job.test.kind==='solution'
      const buttons=t.input.filter(e=>e.viewAccepted)
      assert.deepEqual(buttons.map(e=>e.view),['near','body','back','near','reset'])
      for(const e of buttons){
        if(e.view==='near'){
          assert.equal(e.orbit.zoom,1.4)
          assert.deepEqual(e.orbit.center,t.draws[e.drawSeq-1].parts.device.top.world)
        }else if(e.view==='body'){
          assert.equal(e.orbit.zoom,1.1)
          assert.deepEqual(e.orbit.center,[0,.75,0])
          assert.deepEqual(e.orbit.saved,buttons[0].orbit.saved)
        }else assert.deepEqual(e.orbit,t.draws[0].orbit)
        assert.equal(t.frames[e.tick].controls.device.a.latched,true)
      }
      const activations=t.frames.flatMap(f=>f.controlEvents??[]).filter(e=>e.kind==='activate')
      assert.deepEqual(activations.map(e=>e.control),solved?['a','b']:['a'])
      const {a,b}=t.frames.at(-1).controls.device
      assert.deepEqual([a.latched,b.latched],[!solved,solved])
    })
}

function rimScene(){
  const scene=fixture('rim','温控旋钮','从右侧外缘向上转动旋钮并放手。',thermostat,
    [1.2,1.14,.78],[0,0,0],{knob:'dial'},[{id:'temp',part:'knob',type:'rotate',
      initial:0,min:-90,max:90,strict:true,gesture:'arcDrag',partProfile:'thermostat-dial@1'}])
  scene.level.signals=[input('angle','temp','committed','deg')]
  scene.level.winCondition={type:'state',source:'angle',op:'>=',value:15,unit:'deg'}
  const tap=step('click',{target:'device',part:'knob',anchor:'rim'},50)
  return {...script(scene,drag('knob','rim',-.15),'no-turn',[tap],
    {'controls/device/temp/committed':0,'signals/angle':0},(job,t)=>{
      const start=t.input[0],target=start.partAnchors.rim
      assert.deepEqual([start.x,start.y],[Math.fround(target[0]+job.offset),Math.fround(target[1])])
      assert.notDeepEqual(target,start.partCenter)
      const last=t.frames.at(-1).controls.device.temp
      assert.equal(last.active,false)
      if(job.test.kind==='solution')assert(last.committed>=15&&last.committed<=90)
      else assert.equal(last.committed,0)
    }),offset:true}
}

function leverScene(){
  const rest=-.0004939734935760498
  const scene=fixture('lever','两段压杆','下压锁定后再次下压并松手，让手柄弹回顶部并保持一秒。',toaster,
    [1.53284589,.89519564,.774432195],[0,-90,0],{handle:'lever'},
    [{id:'lever',part:'handle',type:'slide',partProfile:'toaster-lever@1',gesture:'axisDrag',strict:true,
      min:-.05949397385120392,max:rest,initial:rest,latch:{catchAt:.7,tripAt:.94,returnSteps:21}}])
  const {level}=scene
  level.signals=[{id:'arrivals',kind:'counter',initial:0,min:0,max:2,unit:'count'},
    input('position','lever','committed','m')]
  level.links=[{type:'link',on:{object:'device',control:'lever',event:'returned'},op:'increment',write:'arrivals'}]
  // A detached latch returns independently of the finger. Score a stable
  // end position and separately prove that the physical pointer was lifted.
  level.winCondition={type:'hold',seconds:1,child:{type:'all',children:[
    {...state('arrivals',1),unit:'count'},{...state('position',rest),unit:'m'}
  ]}}
  const lock=[...drag('handle','face',.21),wait(150)]
  return script(scene,[...lock,...drag('handle','face',.13)],'pull-up',[...lock,...drag('handle','face',-.13)],
    {'controls/device/lever/latched':true,'controls/device/lever/returning':false,'signals/arrivals':0},(job,t)=>{
      const downs=t.input.filter(e=>e.type==='pointerdown')
      assert.deepEqual(downs.map(e=>e.wasLatched),[false,true])
      assert(downs[1].y>downs[0].y)
      const events=t.frames.flatMap(f=>(f.controlEvents??[]).map(e=>({...e,tick:f.tick})))
        .filter(e=>['latched','unlatched','returned'].includes(e.kind))
      const solved=job.test.kind==='solution'
      assert.deepEqual(events.map(e=>e.kind),solved?['latched','unlatched','returned']:['latched'])
      if(solved){
        const [lock,release,returned]=events
        assert.equal(release.cause,'manual')
        assert.deepEqual([release.cycle,returned.cycle],[lock.cycle,lock.cycle])
        assert.equal(returned.tick-release.tick,21)
        const ups=t.input.filter(e=>e.type==='pointerup')
        assert.deepEqual(ups.map(e=>e.gestureId),downs.map(e=>e.gestureId))
        const win=t.frames.find(f=>f.events)
        assert(ups[1].tick<win.tick)
        assert.equal(win.tick-returned.tick+1,60)
        assert.equal(t.frames.at(-1).controls.device.lever.q,rest)
      }
    })
}
export function mechanicalScenes(){
  return [bellScene(),rimScene(),leverScene()]
}
