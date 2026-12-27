import type {PredicatePackage} from './predicates'
import registry from './registry.json'

// A model's support list describes geometry. Installed controllers are
// enumerated independently from the package's compiled registry.
export const installedControls=Object.freeze(registry.filter(row=>row.category==='control')
  .map(row=>row.id+'@'+row.version))

// Append reviewed, statically imported packages here. No module paths come from level data.
export const trustedPredicates: readonly PredicatePackage[] = []
