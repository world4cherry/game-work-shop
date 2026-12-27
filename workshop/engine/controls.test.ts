import {expect,it} from 'vitest'
import {createControls} from './controls'
import type {Control,Spec} from './types'

const body=(id:string,...controls:Control[]):Spec=>({id,controls,prefab:'box@1',position:[0,0,0],physics:{type:'fixed'}})
const ids={id:'switch',part:'top'}
const press:Control={...ids,type:'press',min:-.008315280079841614,max:.00045572221279144287,
  initial:.00045572221279144287,pressed:-.008315280079841614,returnSteps:6}
const rotation:Control={...ids,type:'rotate',min:-720,max:720,initial:0,map:[0,100],reverse:true}
const other={...rotation,id:'second',part:'dial',steps:8}
const game=(...controls:Control[])=>createControls({objects:[body('a',...controls),body('b',...controls)]})
const trigger:Control={...press,min:0,max:12,initial:0,pressed:12,returnSteps:3}

for(const [kind,spec] of [['linear',press],['lever',trigger]] as const){
  for(const action of ['short','hold','repeat','leave','cancel','hundred']){
    it(kind+' '+action+' returns to its own endpoint and emits only on valid release',()=>{
      const g=game(spec),s=g.get('a','top')!,n=action==='hundred'?100:action==='repeat'?4:1
      expect(s.q).toBe(spec.initial)
      const good=!['leave','cancel'].includes(action)
      for(let cycle=1;cycle<=n;cycle++){
        expect(g.down('a','top')).toBe(true)
        expect(g.down('a','top')).toBe(false)
        for(let j=0;j<(action==='hold'?240:1);j++)expect(g.step()).toEqual([])
        expect(s.q).toBe(spec.pressed)
        if(action==='cancel')g.cancel()
        else g.up('a','top',good)
        g.up('a','top',true)
        const steps=spec.returnSteps!
        for(let i=1;i<=steps;i++){
          const events=g.step()
          expect(events.map(e=>e.kind)).toEqual(good&&i===1?['activate','released']:[])
          expect(s.q).toBeCloseTo(spec.pressed!+(spec.initial-spec.pressed!)*i/steps,13)
          if(action==='repeat'&&cycle<n)break
        }
        expect(s.activations).toBe(good?cycle:0)
      }
      expect(s.q).toBe(spec.initial)
      expect(s.active).toBe(false)
      expect(g.get('b','top')?.activations).toBe(0)
    })
  }
}
it('retains a two-position switch, rejects outside and duplicate releases, resets with a new world',()=>{
  const t:Control={...ids,type:'toggle',min:-38,max:38,initial:38}
  const g=game(t),s=g.byId('a','switch')!
  for(const valid of [false,true,true]){
    const before=s.on
    g.down('a','top');g.up('a','top',valid);g.up('a','top',true)
    expect(s.on).toBe(valid?!before:before)
    expect(s.committed).toBe(s.on?38:-38)
    expect(g.step().map(e=>e.kind)).toEqual(valid?['activate','changed','released']:[])
  }
  g.down('a','top');g.dispose()
  expect(g.snapshot()).toEqual({})
  expect(game(t).byId('a','switch')).toMatchObject({q:38,on:true,activations:0})
})
it('independently clamps multiple turns, consumes overshoot and reverses value only',()=>{
  const g=game(rotation,other)
  g.down('a','top')
  for(const [delta,q,value] of [[.25,360,25],[3,720,0],[-.125,540,12.5],[-10,-720,100],[.125,-540,87.5]]){
    g.drag('a','top',delta)
    expect(g.get('a','top')).toMatchObject({q,value,committed:0})
    expect(g.get('a','dial')!.q).toBe(0)
    expect(g.get('b','top')!.q).toBe(0)
  }
  g.up('a','top',false)
  expect(g.byId('a','switch')!.committed).toBe(-540)
  expect(g.step().map(e=>e.kind)).toEqual(['changed','released'])
})
it('preserves fractional deltas at detents and rolls back cancelled previews',()=>{
  const g=game(other),s=g.get('a','dial')!
  g.down('a','dial');g.drag('a','dial',.03125)
  expect(s.index).toBe(4)
  g.drag('a','dial',.03125)
  expect(s.index).toBe(5)
  g.drag('a','dial',NaN)
  expect(s.q).toBe(180)
  g.cancel('a','dial')
  expect(s.q).toBe(0)
  expect(g.step()).toEqual([])
})
it('snaps a hinge at release and leaves the middle free',()=>{
  const g=game({...rotation,type:'hinge',min:0,max:90,initial:0,snap:.1})
  for(const [delta,q] of [[.93,90],[-.5,45],[-.42,0]]){
    g.down('a','top');g.drag('a','top',delta);g.up('a','top',true)
    expect(g.get('a','top')!.committed).toBe(q)
  }
})
it('only passive sliders take normalised driven values and reject pointer down',()=>{
  const g=game({...rotation,type:'slide',min:0,max:.025,initial:0,driver:'link'},other)
  expect(g.down('a','top')).toBe(false)
  expect(g.drive('a','second',.5)).toBe(false)
  for(const [t,x] of [[-.3,0],[.5,.0125],[1.2,.025]]){
    expect(g.drive('a','switch',t)).toBe(true)
    expect(g.get('a','top')!.committed).toBe(x)
  }
})
