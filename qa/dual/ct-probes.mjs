// Isolated inputs for additional controller checks. These never enter the scored matrix.
import assert from 'node:assert/strict'
import {movingTargets} from '../../workshop/engine/motion.fixture.ts'
import {anchor} from '../../workshop/engine/mechanisms.fixture.ts'
import {lanes} from '../../workshop/engine/guides.fixture.ts'

export const turns=[[331,28],[626,33],[918,38]]
export const modes=['mouse','touch']
const samples={
  motion:movingTargets,
  'single-anchor':()=>{
    const level=anchor()
    level.scene.camera='orthographic'
    level.scene.orbit={minPitch:30,maxPitch:85,minZoom:.75,maxZoom:1.8}
    return level
  },
  guides:lanes
}
export const navigation={schemaVersion:1,defaultKey:'motion@1',
  entries:Object.keys(samples).map(id=>({id,revision:1,label:id}))}

export function fixture({level,seed}){
  assert(Object.hasOwn(samples,level)&&Number.isSafeInteger(seed),'E_CT_SAMPLE')
  const data=samples[level]()
  assert.deepEqual([data.id,data.revision],[level,1])
  data.seed=seed
  if(level==='motion'&&turns.some(([s])=>s===seed)){
    // A 0.035 m step. Length to the first turn is 0.40 + 1.55 * uniform[0].
    data.objects[0].position=[-2.4,.65,-.5]
    Object.assign(data.objects[0].behaviors[0],{min:[-2,.65,-.5],max:[-.45,.65,-.5],speed:2.1})
  }
  return data
}

// Position sampling happens on the same controlled ticks on both devices.
export const solution={kind:'solution',id:'solve',observeMs:0,timeoutMs:2500,
  steps:[{type:'click',target:'target-1',durationMs:0,timeoutMs:1000},
    {type:'wait',durationMs:200,timeoutMs:1000},
    {type:'click',target:'target-2',durationMs:0,timeoutMs:1000}],
  expected:{raw:{},tolerance:0,settlements:1}}
export const probeJob=mode=>({key:'motion@1',mode,seed:42,group:'normal-1',variant:'C',
  offset:0,caseId:'solve',test:structuredClone(solution),viewport:mode==='mouse'?'1280x720':'390x844'})
