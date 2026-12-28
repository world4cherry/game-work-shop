import {crc32,deflateRawSync,inflateRawSync} from 'node:zlib'
import {join,posix} from 'node:path'
import assert from 'node:assert/strict'
import {registry,regular,root,sha} from './project-paths.mjs'

// Small, flat ZIP32 writer. No host paths, platform metadata, extras, comments
// or clock values. Verify compressed bytes before publishing the staging root.
export function archive(files){
  const data=[],index=[],seen=new Set()
  let offset=0
  assert(files.size>0&&files.size<65535,'E_COUNT')
  for(const name of [...files.keys()].sort()){
    const key=name.toLowerCase()
    assert(!seen.has(key)&&!/[\\:\x00-\x1f]/.test(name)&&!name.startsWith('/')&&
      posix.normalize(name)===name&&!name.split('/').some(p=>!p||/[. ]$/.test(p)),'E_PATH '+name)
    seen.add(key)
    const bytes=files.get(name),filename=Buffer.from(name)
    assert(filename.length<65535&&bytes.length<0xffffffff,'E_SIZE')
    const compressed=deflateRawSync(bytes,{level:9})
    assert(inflateRawSync(compressed).equals(bytes),'E_DEFLATE')
    const head=Buffer.alloc(30)
    head.writeUInt32LE(0x04034b50)
    head.writeUInt16LE(20,4)
    head.writeUInt16LE(0x800,6)
    head.writeUInt16LE(8,8)
    head.writeUInt16LE(33,12) // 1980-01-01
    head.writeUInt32LE(crc32(bytes),14)
    head.writeUInt32LE(compressed.length,18)
    head.writeUInt32LE(bytes.length,22)
    head.writeUInt16LE(filename.length,26)
    const entry=Buffer.alloc(46)
    entry.writeUInt32LE(0x02014b50)
    entry.writeUInt16LE(20,4)
    head.copy(entry,6,4,30)
    entry.writeUInt32LE(offset,42)
    index.push(entry,filename)
    data.push(head,filename,compressed)
    offset+=head.length+filename.length+compressed.length
  }
  const central=Buffer.concat(index),end=Buffer.alloc(22)
  assert(offset+central.length+end.length<0xffffffff,'E_ZIP64')
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(files.size,8)
  end.writeUInt16LE(files.size,10)
  end.writeUInt32LE(central.length,12)
  end.writeUInt32LE(offset,16)
  return Buffer.concat([...data,central,end])
}

// Issuer-side input only. Never take the list from the author's working tree
// or the package under inspection. Reserve each registered namespace, including
// aliases that point at an as-yet unpublished revision.
let protectedReference
function registeredReferences(){
  if(protectedReference)return protectedReference
  try{
    const raw=regular(registry)
    const {dataRef}=JSON.parse(regular(join(root,'workshop/tools/review-scope.json')))
    assert.equal(dataRef,'content-v1-'+sha(raw))
    const {schemaVersion,revisions}=JSON.parse(raw)
    assert(schemaVersion===1&&Array.isArray(revisions)&&revisions.length)
    const keys=new Set()
    for(const {key,location} of revisions){
      assert(typeof key==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}@[1-9]\d*$/.test(key))
      assert(['fixture','production'].includes(location)&&!keys.has(key))
      keys.add(key)
    }
    const ids=new Set([...keys].map(key=>key.split('@')[0].replaceAll('.','\\.')))
    const id='(?:'+[...ids,'[a-z]\\d{2,}'].join('|')+')'
    protectedReference=new RegExp([
      '(?<![\\w.-])'+id+'@\\d+',
      '(?:[?&](?:levelId|id)=|\\blevels/|\\b(?:levelId|id)["\']?\\s*:\\s*["\'])'+id+'(?![\\w.-])'
    ].join('|'),'i')
    return protectedReference
  }catch(cause){throw Error('E_REGISTRY missing or invalid trusted content manifest',{cause})}
}
const restrictedPath=/(?:^|\/)(?:qa|fixtures|controlled|ct-browser|private|\.git|\.cache|\.author-check|projects|production|levels|reports|experiments|evidence|selfcheck|output|workbench|\.env(?:\.[^/]*)?|[^/]*\.(?:frames\.json|map)|(?:task|level|solution|acceptance|layout|plan|art|approval)\.json|preview\.webp)(?:\/|$)/i
const controlled=/\b(?:CT_(?:INTERNAL|CLOSED|TIME|TIMER|COMMAND|UNCONFIRMED)|controlledSession|ControlledTime|H10_COMPOSE|taskHash)\b|(?:window|globalThis|self)\s*(?:\??\.\s*ct\b|(?:\?\.)?\s*\[\s*["']ct["']\s*\])|qa\/ct-(?:plan|drive)/i
const authorization=/WORKSHOP_APPROVED_\w+|WORKSHOP_KIT_HASH|__AUTHOR_KIT__|BEGIN [A-Z ]*PRIVATE KEY|(?:authorization["']?\s*[:=]\s*["']?bearer\s+|(?:api[_-]?key|access[_-]?token|auth[_-]?token)["']?\s*[:=]\s*["'])[a-z0-9._~-]{8,}/i
// Replay constructs an empty raw object for the generic completion check.
// Only an actual raw witness, or an explicit settlement answer, is private.
const embedded=/sourceMappingURL\s*=\s*data:|\b(?:steps|cases)["']?\s*:\s*\[\s*\{|\bwinCondition["']?\s*:\s*\{[^{}]{0,2048}?\btype["']?\s*:\s*["']|\b(?:answer|actionId|caseId|solutionId)["']?\s*[:=]\s*["'][\w.-]+["']|\bexpected["']?\s*:\s*\{\s*["']?(?:raw["']?\s*:\s*\{\s*[^\s}]|settlements["']?\s*:\s*\d)/i

export function auditPublicFile(name,data){
  const registered=registeredReferences()
  if(restrictedPath.test(name.replaceAll('\\','/')))throw Error('E_PRIVATE '+name)
  if(name.endsWith('.glb')){
    assert.equal(name,'runtime/catalog/objects/'+sha(data)+'.glb','E_PRIVATE unpinned model path')
    return // the catalogue verifier also pins every permitted model hash
  }
  const text=data.toString('utf8').replace(/(?:\\+(?:u00|x)|%)([a-f\d]{2})/gi,
    (_,hex)=>String.fromCharCode(parseInt(hex,16))).replace(/\\+(["'])/g,'$1')
  const normalized=text.replace(/[\\/]+/g,'/')
  // The two upstream packages contain documented Linux installation examples.
  // Their complete, reviewed file trees are digest-pinned before this scan.
  const vendor=name.startsWith('node_modules/')
  if(!vendor&&/\/(?:home|Users|tmp)\/[^/\s]+\/|(?<![\w/-])[a-z]+-\d{2}@\d/i.test(normalized))
    throw Error('E_PRIVATE '+name)
  if(registered.test(normalized)||controlled.test(normalized)||authorization.test(normalized)||
    /(?:[a-z]:\/Users\/|[a-z]:\/AI项目|\.gamelevel-review|\.\.\/(?:production|art-review)\/|(?:^|\/)qa\/fixtures\/|\.git\/objects|\.cache\/author-build)/i.test(normalized))
    throw Error('E_PRIVATE '+name)
  // A schema describing steps as an array is public. A populated array
  // containing author actions is not an example we can distribute.
  if(!vendor&&embedded.test(text.replace(/\\+[rnt]/g,' ')))
    throw Error('E_EMBEDDED '+name)
}
