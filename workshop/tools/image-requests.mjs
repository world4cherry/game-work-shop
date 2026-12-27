// A GLB can contain textures. Their blob: URLs go through the browser loader,
// but they are not HTTP assets. Audit their bytes and lifetime separately.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'

export function imageDigests(models, paths) {
  const expected=new Set()
  for(const path of new Set(paths)){
    const match=/^\/models\/([a-f0-9]{64})\.glb$/.exec(path)
    if(!match)continue
    const data=readFileSync(resolve(models,match[1]+'.glb'))
    assert.equal(createHash('sha256').update(data).digest('hex'),match[1],'E_GLB '+path)
    const end=20+data.readUInt32LE(12)
    const doc=JSON.parse(data.subarray(20,end).toString('utf8'))
    for(const image of doc.images??[]){
      const view=doc.bufferViews[image.bufferView]
      assert(view?.buffer===0&&view.byteLength>0&&!image.uri,'E_EMBEDDED_SOURCE')
      const offset=end+8+(view.byteOffset??0)
      const bytes=data.subarray(offset,offset+view.byteLength)
      assert.equal(bytes.length,view.byteLength)
      expected.add(image.mimeType+' '+createHash('sha256').update(bytes).digest('hex'))
    }
  }
  return expected
}

export function auditImages(origin,{created,revoked,requests},expected) {
  const active=new Set()
  for(const {url,type,hash} of created) {
    assert(url.startsWith('blob:'+origin+'/')&&new URL(url).origin===origin&&
      /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(url.slice(origin.length+6)), 'E_BLOB_ORIGIN '+url)
    assert(/^image\/(?:png|jpeg|webp|avif)$/.test(type)&&expected.has(type+' '+hash),'E_BLOB_SOURCE '+url)
    assert(!active.has(url),'E_BLOB_DUPLICATE')
    active.add(url)
  }
  for(const {url,method,resource} of requests) {
    assert(active.has(url)&&method==='GET'&&['image','fetch','xhr'].includes(resource),'E_BLOB_REQUEST '+url)
  }
  for(const url of revoked)assert(active.delete(url),'E_BLOB_REVOKE '+url)
  assert.equal(active.size,0,'E_BLOB_LEAK')
  if(expected.size)assert(created.length,'E_BLOB_MISSING')
  return {images:created.length,revoked:revoked.length,requests:requests.length}
}

export async function trackImages(page,origin) {
  const requests=[]
  await page.addInitScript(()=>{
    const create=URL.createObjectURL.bind(URL)
    const revoke=URL.revokeObjectURL.bind(URL)
    const created=[],revoked=[]
    URL.createObjectURL=blob=>{
      const url=create(blob)
      created.push((async()=>{
        const hash=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())
        return {url,type:blob.type,hash:Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')}
      })())
      return url
    }
    URL.revokeObjectURL=url=>{revoke(url);revoked.push(url)}
    Object.defineProperty(window,'readEmbeddedImageAudit',{
      value:async()=>({created:await Promise.all(created),revoked})
    })
  })
  return {
    isBlob(req){
      if(!req.url().startsWith('blob:'))return false
      requests.push({url:req.url(),method:req.method(),resource:req.resourceType()})
      return true
    },
    async check(models,paths){
      const observed=await page.evaluate(()=>window.readEmbeddedImageAudit())
      const counts=auditImages(origin,{...observed,requests},imageDigests(models,paths))
      return {...counts,hashes:observed.created.map(item=>item.hash)}
    }
  }
}
