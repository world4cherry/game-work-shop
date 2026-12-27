import {it,expect} from 'vitest'
import {auditImages} from './image-requests.mjs'

const origin='http://127.0.0.1:4183'
const url='blob:'+origin+'/12345678-aaaa-bbbb-cccc-123456789012'
const image={url,type:'image/png',hash:'a'.repeat(64)}
const request={url,method:'GET',resource:'fetch'}
const expected=new Set([image.type+' '+image.hash])
const events={created:[image],requests:[request],revoked:[url]}
it('accounts for a same-origin model texture separately from HTTP',()=>{
  expect(auditImages(origin,events,expected)).toEqual({images:1,requests:1,revoked:1})
})
it.each([
  {created:[{...image,url:url.replace(':4183',':4184')}]},
  {created:[{...image,url:'blob:null/fake'}]},
  {created:[{...image,type:'text/html'}]},
  {created:[{...image,hash:'b'.repeat(64)}]},
  {created:[image,image]},
  {requests:[{...request,method:'POST'}]},
  {requests:[{...request,resource:'script'}]},
  {requests:[{...request,url:url.slice(5)}]},
  {requests:[{...request,url:url+'?unregistered'}]},
  {revoked:[]},
  {revoked:[url,url]},
  {created:[],requests:[],revoked:[]}
])('rejects substitution, unregistered access and leaked URLs %#',change=>{
  expect(()=>auditImages(origin,{...events,...change},expected)).toThrow(/E_BLOB/)
})
