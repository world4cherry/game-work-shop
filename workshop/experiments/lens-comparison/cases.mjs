// Only the trial harness knows which authored data to load. Keep this out
// of production and leave both the frozen Level and the generated art intact.
export const bounds = {
  gallery: [[-4, -.5, -3.5], [4, 3.5, 3.5]],
  interaction: [[-4, -.5, -3.5], [4, 3.5, 3.5]]
}
export const revision={gallery:1,interaction:3}
export const navigation={
  schemaVersion:1,defaultKey:'gallery@1',
  entries:[{id:'gallery',revision:revision.gallery,label:'静物'},
    {id:'interaction',revision:revision.interaction,label:'积木'}]
}
export const profiles = {A:'parallel@1', B:'mild@1', C:'natural@1'}

export function trial(source, code) {
  if (!Object.hasOwn(bounds,source.id) || source.revision !== revision[source.id] || !Object.hasOwn(profiles,code))
    throw new Error('Unknown sample or lens')
  const [min,max]=bounds[source.id]
  return {...source,scene:{...source.scene,
    camera:code==='A'?'orthographic':'perspective',
    framing:{profile:profiles[code], min, max}}}
}
