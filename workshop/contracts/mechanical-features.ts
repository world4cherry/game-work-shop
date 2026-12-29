// These are optional fields of existing capabilities. Keep the allowlist
// independent of the schema, part records and author-supplied declarations.
export type MechanicalFeature =
  | 'partProfile' | 'strict' | 'stops'
  | 'pressGroups' | 'latch' | 'mechanicalEvents'
  | 'pan' | 'views' | 'viewClick'

export type MechanicalVersions = Readonly<Partial<Record<MechanicalFeature,1>>>

// Add a version here only after validation, runtime, observation and replay
// all support it. Unknown and missing versions must stay unavailable.
export const installedMechanicalFeatures:MechanicalVersions=Object.freeze({
  partProfile:1,strict:1,stops:1,
  pressGroups:1,mechanicalEvents:1,latch:1,
  pan:1,views:1,viewClick:1
})
