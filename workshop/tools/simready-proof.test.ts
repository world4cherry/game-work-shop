import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {expect,it} from 'vitest'
import {approvedCatalog,checkSimReady} from './intake-assets'

const catalog='../art-review/catalog'
const read=(file:string)=>JSON.parse(readFileSync(file,'utf8'))

it('keeps the original radio, licence, packaging evidence and joint tree pinned even after a catalogue edit',()=>{
  const id='nvidia-simready/appliance-radio-old-a01@1'
  const rows=approvedCatalog(catalog).entries.filter(row=>row.pack==='nvidia-simready')
  for(const change of ['model','revision','package','bom','physics','material','self','cycle','orphan']){
    const sim=structuredClone(rows)
    const proof=read(join(catalog,'simready.json'))
    const radio=proof.records.find((row:{id:string})=>row.id===id)
    const entry=sim.find(row=>row.id===id)!
    const [a,b]=radio.converter.nodes
    if(change==='model')radio.sha256=entry.sha256='0'.repeat(64)
    if(change==='revision'){
      const wrong='0'.repeat(40)
      radio.source=entry.source=entry.source.replace(radio.revision,wrong)
      radio.original=entry.original=entry.original.replace(radio.revision,wrong)
      radio.revision=wrong
    }
    if(change==='package')radio.packageHash='1'.repeat(64)
    if(change==='bom'||change==='physics'||change==='material'){
      const remove=change==='bom'?/packaging\.bom\.json$/:change==='physics'?/physics\.usda$/:/\.mdl$/
      radio.files=radio.files.filter((f:{path:string})=>!remove.test(f.path))
    }
    if(change==='self')a.parent=a.usdBody
    if(change==='cycle'){a.parent=b.usdBody;b.parent=a.usdBody}
    if(change==='orphan')delete a.parent
    expect(()=>checkSimReady(sim,proof),change).toThrow('E_PROOF')
  }
})
