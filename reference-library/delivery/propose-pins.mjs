// Maintenance only. Emit a reviewable proposal without touching the trusted
// file. Packaging checks an independently reviewed copy and never updates it.
import {readFileSync} from 'node:fs'
import {catalogBytes} from './resources.mjs'
import {pinProposal} from './intake.mjs'

const inventory=new URL('../../art-review/catalog/assets.json',import.meta.url)
const bytes=catalogBytes(JSON.parse(readFileSync(inventory)).assets)
const {catalog,entries}=pinProposal(bytes)
const lines=Object.keys(entries).sort().map(key=>'    "'+key+'": '+JSON.stringify(entries[key]))
process.stdout.write('{\n  "catalog": "'+catalog+'",\n  "entries": {\n'+lines.join(',\n')+'\n  }\n}\n')
