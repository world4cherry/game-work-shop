import {expect,it} from 'vitest'
import {inflateRawSync,crc32} from 'node:zlib'
import {archive,auditPublicFile} from './author-archive.mjs'
import {registry,regular} from './project-paths.mjs'

it('writes a sorted ZIP32 with fixed fields and matching CRC and offsets',()=>{
  const a=Buffer.from('笔记'),b=Buffer.from('🎮\n')
  const entries=[['说明.md',a],['assets/test.txt',b]]
  const zip=archive(new Map(entries))
  expect(archive(new Map(entries.reverse()))).toEqual(zip)
  const end=zip.length-22
  expect(zip.readUInt32LE(end)).toBe(0x06054b50)
  expect(zip.readUInt16LE(end+10)).toBe(2)
  let i=zip.readUInt32LE(end+16),start=0
  for(const [name,content] of entries){
    expect(zip.readUInt32LE(i)).toBe(0x02014b50)
    expect(zip.readUInt32LE(i+42)).toBe(start)
    expect(zip.readUInt32LE(start)).toBe(0x04034b50)
    expect(zip.readUInt16LE(start+12)).toBe(33)
    expect(zip.readUInt32LE(i+16)).toBe(crc32(content))
    const size=zip.readUInt32LE(i+20),n=zip.readUInt16LE(i+28)
    expect(zip.subarray(i+46,i+46+n).toString()).toBe(name)
    start+=30+n
    expect(inflateRawSync(zip.subarray(start,start+size))).toEqual(content)
    start+=size
    i+=46+n
  }
  expect(i).toBe(end)
  expect(start).toBe(zip.readUInt32LE(end+16))
})
it('rejects directory traversal, aliases, drive names and duplicate case',()=>{
  for(const p of ['.','../x','/x','x/../y','C:/x','x\\y','x.','a//b','x/','X'])
    expect(()=>archive(new Map([['x',Buffer.alloc(0)],[p,Buffer.alloc(0)]]))).toThrow('E_PATH')
})
it('rejects embedded attempts and private values without rejecting protocol descriptions',()=>{
  for(const value of ['{"steps":[{"type":"down"}]}','{steps: [{target:"a"}]}',
    'Z87@16','../production/levels','file:///C:/Users/guest','sourceMappingURL=data:text/plain,',
    JSON.stringify({path:'C:\\Users\\guest\\private'}),'/home/runner/work/result.json','hidden-17@3'])
    expect(()=>auditPublicFile('examples.txt',Buffer.from(value))).toThrow()
  auditPublicFile('Solution.schema.json',Buffer.from('{"steps":{"type":"array"}}'))
  auditPublicFile('catalog/assets.json',Buffer.from('{"id":"cozy-home/apple@1"}'))
})

const inspect=value=>auditPublicFile('runtime/tools/kit.mjs',Buffer.from(value))
it('reserves every registered revision, URL and identity without rejecting public examples',()=>{
  const {revisions}=JSON.parse(regular(registry))
  expect(revisions.length).toBeGreaterThan(0)
  for(const {key} of revisions){
    const [id,v]=key.split('@')
    for(const text of [key,'?id='+id+'&v='+v,'/LeVeLs/'+id+'/'+v+'/level.json',
      JSON.stringify({revision:Number(v),levelId:id}),id+'%40'+v])
      expect(()=>inspect(text)).toThrow('E_PRIVATE')
    inspect('my-'+key)
  }
  for(const text of ['node tools/level.mjs compose my-game@1','toggle@1','cozy-home/apple@1',
    'nvidia-simready/appliance-toaster-a01@1', 'expected: { raw: {}, tolerance: 0, settlements: 1 }',
    'const empty = {steps: [], cases: []}', '{"cases":{"type":"array","items":{"type":"object"}}}'])
    inspect(text)
})
it('rejects protected paths even when the extension resembles a model',()=>{
  for(const path of ['QA/unit.txt','runtime/Controlled/client.mjs','private\\notes.md',
    'tools/solution.JSON','runtime/proofs/x.FRAMES.json','tmp/bundle.MAP','output/shape.glb','runtime/other.glb'])
    expect(()=>auditPublicFile(path,Buffer.alloc(0))).toThrow('E_PRIVATE')
})
it('rejects escaped answer structures, controlled contexts and credential markers',()=>{
  for(const value of ['{cases:[{id:"synthetic-rejection"}]}','{"st\\u0065ps":[{"type":"sample"}]}',
    JSON.stringify('{"steps":\n[{"value":7}]}'),'{winCondition:{durationMs:20,type:"hold"}}',
    'caseId = "synthetic-alpha"', '{"payload":{"expected":{"settlements":1}}}', 'expected:{raw:{probe:7}}'])
    expect(()=>inspect(value)).toThrow('E_EMBEDDED')
  for(const value of ['window [ "ct" ]','globalThis?.ct.start()', 'self["\\u0063t"]',
    'controlledSession','qa\\ct-drive','WORKSHOP_APPROVED_NAV','__AUTHOR_KIT__','taskHash',
    'WORKSHOP_KIT_HASH','-----BEGIN TEST PRIVATE KEY-----','Authorization: Bearer synthetic-only',
    '{"apiKey":"sample-only"}'])
    expect(()=>inspect(value)).toThrow('E_PRIVATE')
})
