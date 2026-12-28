import fs from 'node:fs'
import {resolve,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
export {assert,fs}
export const root=dirname(fileURLToPath(import.meta.url)).replaceAll('\\','/'),repo=root+'/../..',eq=assert.deepStrictEqual
export const sha=b=>createHash('sha256').update(b).digest('hex'),read=f=>fs.readFileSync(f),hash=f=>sha(read(f))
export const data=f=>read(f).toString().replace(/^\uFEFF/,''),json=f=>JSON.parse(data(f)),lines=f=>data(f).trimEnd().split(/\r?\n/),jsonl=f=>lines(f).map(x=>JSON.parse(x))
export const save=(f,x)=>fs.writeFileSync(f,typeof x==='string'?x:JSON.stringify(x,null,2)+'\n',{flag:'wx'})
export function list(path,parent=''){
 return fs.readdirSync(path+'/'+parent).flatMap(name=>{
 const rel=parent+name,info=fs.lstatSync(path+'/'+rel);assert(!info.isSymbolicLink()&&!/[\n\r\t:\\]/.test(rel));if(info.isDirectory())return list(path,rel+'/');assert(info.isFile());return rel})
}
export const tree=(p,keys=list(p))=>[...keys].sort((a,b)=>Buffer.compare(Buffer.from(a),Buffer.from(b))).map(n=>{const b=read(p+'/'+n);return [sha(b),b.length,n].join('\t')+'\n'}).join('')
export const filed=(p,k)=>{assert(/^[\w.-]+$/.test(k)&&k!=='.'&&k!=='..');return p+'/'+k}
