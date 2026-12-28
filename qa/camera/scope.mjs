import assert from 'node:assert/strict'
import {requireProduction} from '../../scripts/paths.mjs'

// Isolated fixture exercises do not sign off a production version.
const development=['geometry','browser','scenarios','budget']
const production=['compat','cover','full']
export function cameraScope(suite){
  const choices=[...development,...production]
  assert(choices.includes(suite),'camera: '+choices.join(' | '))
  if(production.includes(suite))return requireProduction()
  return null
}

// Keep the expected ledger independent of which processes actually returned.
const presentation=['public','private','interaction','ride','desk','scenes','g10','album','reader','scene-proof']
const pictures=['g10-audit','landmarks']
const expectations={
  geometry:['check','stress'], browser:['fixture'], budget:['budget'],
  cover:['cover-cross','cover-audit'], compat:['control','compat','targets'],
  scenarios:['fixture','control','reference','compat','targets',...presentation,...pictures],
  full:['check','stress','fixture','control','compat','targets',...presentation,'recapture',...pictures]
}
export function checkCameraSteps(suite,steps){
  assert(Object.hasOwn(expectations,suite),'unknown camera suite')
  assert.deepEqual(steps.map(s=>s.step),expectations[suite],'E_CAMERA_STEPS')
  return steps.filter(s=>s.status!==0).map(s=>s.step)
}
