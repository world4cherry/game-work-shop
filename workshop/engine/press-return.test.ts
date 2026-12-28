import {expect,it} from 'vitest'
import {createControls} from './controls'
import type {Control,Spec} from './types'

const body=(id:string,...controls:Control[]):Spec=>({id,controls,prefab:'box@1',position:[0,0,0],physics:{type:'fixed'}})
const ids={id:'switch',part:'top'}
const press:Control={...ids,type:'press',min:-.008315280079841614,max:.00045572221279144287,
  initial:.00045572221279144287,pressed:-.008315280079841614,returnSteps:6}
const game=(...controls:Control[])=>createControls({objects:[body('a',...controls),body('b',...controls)]})
const trigger:Control={...press,min:0,max:12,initial:0,pressed:12,returnSteps:3}

it.each([press,trigger,{...press,returnSteps:1},{...press,returnSteps:undefined}])(
  'requires an uninterrupted return of $returnSteps steps only on the selected press',spec=>{
    const g=game({...spec,requireReturn:true},{...trigger,id:'other',part:'side',requireReturn:true})
    const phases:string[]=[]
    g.listen((phase,id,state)=>phases.push([id,state.spec.part,phase].join('/')))
    const steps=spec.returnSteps??6
    for(const end of ['valid','outside','cancel']){
      const s=g.get('a','top')!
      expect(g.down('a','top')).toBe(true)
      if(end==='cancel')g.cancel('a','top')
      else g.up('a','top',end==='valid')
      phases.length=0
      for(let i=0;i<steps;i++){
        const before=g.snapshot()
        expect(g.down('a','top')).toBe(false)
        g.drag('a','top',.5)
        g.up('a','top',true)
        g.cancel('a','top')
        expect(g.snapshot()).toEqual(before)
        expect(g.active()).toEqual([])
        expect(phases).toEqual([])
        const events=g.step()
        expect(events.map(e=>e.kind)).toEqual(i===0&&end==='valid'?['activate','released']:[])
        expect(s.q).toBeCloseTo(spec.pressed!+(spec.initial-spec.pressed!)*(i+1)/steps,13)
      }
      expect(s.q).toBe(spec.initial)
      expect(s.activations).toBe(1)
    }
    expect(g.down('a','top')).toBe(true)
    g.up('a','top',true)
    expect(g.down('a','top')).toBe(false)
    expect(g.down('b','top')).toBe(true)
    expect(g.down('a','side')).toBe(true)
  })

it('allows an immediate second press when requireReturn is absent or false',()=>{
  for(const spec of [press,{...press,requireReturn:false}]){
    const g=game(spec)
    for(let i=0;i<2;i++){
      expect(g.down('a','top')).toBe(true)
      g.up('a','top',true)
    }
    expect(g.step().map(e=>e.kind)).toEqual(['activate','released','activate','released'])
  }
})
