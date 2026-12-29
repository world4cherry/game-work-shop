import {afterEach,expect,it,vi} from 'vitest'
import {OrthographicCamera,Vector3} from 'three'
import {controls} from './input'
import {orbitCamera} from './orbit'
import {connectViewButtons} from './view-buttons'
import {mountViewToolbar} from './view-toolbar'

// Model browser event order with Node EventTargets. Use the real orbit,
// selection and observation code so a duplicate pan toggle is observable.
vi.mock('./view-toolbar',()=>({mountViewToolbar:vi.fn()}))
afterEach(()=>vi.unstubAllGlobals())
function setup(){
  const w=new EventTarget()
  const flags={busy:false,covered:false}
  const b=Object.assign(new EventTarget(),{
    disabled:false,contains:(node:unknown)=>node===b,getAttribute:()=>'Pan',
    getBoundingClientRect:()=>({left:0,top:0,width:48,height:48})
  }) as unknown as HTMLButtonElement
  const dom=Object.assign(new EventTarget(),{elementFromPoint:()=>flags.covered?null:b,activeElement:b})
  vi.stubGlobal('window',w)
  vi.stubGlobal('document',dom)
  vi.mocked(mountViewToolbar).mockImplementation((_,signal,select)=>{
    b.addEventListener('click',e=>select('pan',e),{signal})
    return {buttons:new Map([['pan',b]]),update:vi.fn()}
  })
  const signal=new AbortController().signal
  const camera=new OrthographicCamera()
  camera.position.set(0,13,10)
  const options={pan:{limit:1}},orbit=orbitCamera(camera,new Vector3(),options)
  const ui={orbit,viewReady:()=>true,partsReady:()=>true}
  const input=controls(new EventTarget() as HTMLCanvasElement,signal,{tick:42} as Parameters<typeof controls>[2],
    ui as Parameters<typeof controls>[3],{} as Parameters<typeof controls>[4],()=>flags.busy)
  const select=vi.spyOn(input,'selectView')
  connectViewButtons(options,signal,input,orbit,()=>8,()=>true)
  const pointer={pointerId:7,pointerType:'touch',isPrimary:true,button:0,clientX:24,clientY:24}
  const finger={identifier:3,clientX:24,clientY:24}
  function fire(target:EventTarget,type:string,at:number,fields:object={},trusted=true){
    const e=Object.assign(new Event(type,{cancelable:true}),{composedPath:()=>[b,w]},fields)
    Object.defineProperties(e,{timeStamp:{value:at},isTrusted:{value:trusted}})
    target.dispatchEvent(e)
  }
  function start(){
    fire(w,'pointerdown',0,pointer)
    fire(b,'pointerdown',0,pointer)
    fire(w,'touchstart',0,{touches:[finger],changedTouches:[finger]})
  }
  function end(ms:number){
    fire(w,'pointerup',ms,pointer)
    fire(w,'touchend',ms,{touches:[],changedTouches:[finger]})
  }
  const click=(ms:number,fields:object={},trusted=true)=>fire(b,'click',ms,{...pointer,detail:1,...fields},trusted)
  return {w,b,dom,orbit,input,select,pointer,finger,flags,fire,start,end,click}
}

it.each([100,499,500,650,1500])('confirms one touch receipt for a stationary %i ms view press',ms=>{
  const {start,end,click,select,input,orbit}=setup()
  start()
  end(ms)
  expect(select).toHaveBeenCalledTimes(ms<500?1:0)
  click(ms)
  click(ms+1)
  expect(select).toHaveBeenCalledExactlyOnceWith('pan')
  expect(orbit.read().panMode).toBe(true)
  if(import.meta.env.MODE==='observe'){
    expect(input.received).toBe(2)
    expect(input.samples).toMatchObject([
      {type:'pointerdown',view:'pan',pointerId:7,orbit:{panMode:false}},
      {type:'pointerup',view:'pan',pointerId:7,time:ms,viewAccepted:true,orbit:{panMode:true}}
    ])
  }
})

it.each(['touchcancel','pointercancel','blur','resize','orientationchange','visibilitychange','scroll','move','second','covered'])(
  'disarms a touch interrupted by %s, even if a compatibility click follows',reason=>{
    const {w,dom,flags,start,end,click,fire,select,finger}=setup()
    start()
    if(reason==='move')fire(w,'touchmove',50,{touches:[{...finger,clientX:33}]})
    else if(reason==='second')fire(w,'touchstart',50,{touches:[finger,{...finger,identifier:4}],changedTouches:[finger]})
    else if(reason==='covered')flags.covered=true
    else fire(reason==='visibilitychange'?dom:w,reason,50)
    end(100)
    flags.covered=false
    click(100)
    expect(select).not.toHaveBeenCalled()
  })

it.each(['untrusted','wrong pointer','busy','new pose','new press','scroll','blur','late'])(
  'does not reuse a long touch release after %s',reason=>{
    const {w,flags,start,end,click,fire,select,orbit}=setup()
    start()
    end(650)
    if(reason==='busy')flags.busy=true
    if(reason==='new pose')orbit.rotate(10,0)
    if(reason==='new press')fire(w,'pointerdown',680,{pointerId:9})
    if(reason==='scroll'||reason==='blur')fire(w,reason,680)
    click(reason==='late'?5000:700,reason==='wrong pointer'?{pointerId:9}:{},reason!=='untrusted')
    expect(select).not.toHaveBeenCalled()
    flags.busy=false
    start()
    end(100)
    expect(select).toHaveBeenCalledOnce()
  })

it('preserves mouse confirmation and keyboard activation on the focused button',()=>{
  const {w,b,pointer,fire,click,select}=setup()
  const mouse={...pointer,pointerType:'mouse',pointerId:1}
  fire(b,'pointerdown',0,mouse)
  fire(w,'pointerup',650,mouse)
  click(650,mouse)
  expect(select).toHaveBeenCalledOnce()
  click(700,{detail:0,pointerId:-1,pointerType:''})
  expect(select).toHaveBeenCalledTimes(2)
})
