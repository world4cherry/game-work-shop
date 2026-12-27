import type {PredicatePackage} from './predicates'
import registry from './registry.json'

// A model's support list describes geometry. Installed controllers are
// enumerated independently from the package's compiled registry.
export const installedControls=Object.freeze(registry.filter(row=>row.category==='control')
  .map(row=>row.id+'@'+row.version))

// Signal declarations are Level fields. These four behaviours are the
// versioned references consumed by the author tools and the runtime.
export const installedSignalCapabilities=Object.freeze(registry.filter(row=>
  row.category==='link'||row.category==='rule'&&row.id==='state'||
  row.category==='feedback'&&['indicator','signalAudio'].includes(row.id))
  .map(row=>row.id+'@'+row.version))

// Append reviewed, statically imported packages here. No module paths come from level data.
export const trustedPredicates: readonly PredicatePackage[] = []
