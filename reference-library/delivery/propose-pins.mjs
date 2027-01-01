// Maintenance only. Emit a reviewable proposal without touching the trusted
// file. Packaging checks an independently reviewed copy and never updates it.
import {installed} from '../../art-review/author/edition.mjs'
import {catalogBytes} from './resources.mjs'
import {pinProposal} from './intake.mjs'

const bytes=catalogBytes(installed)
const {catalog,entries}=pinProposal(bytes)
const lines=Object.keys(entries).sort().map(key=>'    "'+key+'": '+JSON.stringify(entries[key]))
process.stdout.write('{\n  "catalog": "'+catalog+'",\n  "entries": {\n'+lines.join(',\n')+'\n  }\n}\n')
