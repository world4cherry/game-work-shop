import type {Condition,Control,Level,Port,Signal} from '../engine/types'
import {ContractError} from './errors'

function fail(path:string,code:string,detail:string):never{
  throw new ContractError('Level',path,code,detail)
}
function fields(x:object,path:string,required:string,optional=''){
  const allow=new Set((required+' '+optional).split(' '))
  for(const key of required.split(' '))if(!Object.hasOwn(x,key))fail(path+'/'+key,'E_REQUIRED','缺少必填字段')
  for(const key of Object.keys(x))if(!allow.has(key))fail(path+'/'+key,'E_CONFLICT','此类型不使用该字段')
}
type Info={unit:string|null,lo:number,hi:number,preview:Set<Control>}
const bool=()=>({unit:null,lo:0,hi:1,preview:new Set<Control>()})
const number=(unit:string,lo=-1e6,hi=1e6):Info=>({unit,lo,hi,preview:new Set()})
const arity={map:1,clamp:1,difference:2,product:2,between:1,select:3,not:1,stable:1}
export function compileSignals(level:Level){
  const rows=level.signals??[],links=level.links??[],outputs=level.outputs??[]
  const table=new Map<string,{s:Signal,path:string}>(),info=new Map<string,Info>()
  const objects=new Map(level.objects.map(o=>[o.id,o]))
  const drives=new Map<Control,string>(),enables=new Map<Control,string>()
  const writers=new Set<string>(),ports=new Set<Control>()
  const visiting=new Set<string>(),order:Signal[]=[]
  function port(ref:Port,path:string){
    const body=objects.get(ref.object)
    if(!body)fail(path+'/object','E_REF','缺少机身 '+ref.object)
    const c=body.controls?.find(c=>c.id===ref.control)
    if(!c)fail(path+'/control','E_REF','缺少控件 '+ref.control+'，请检查机身 '+ref.object)
    return c
  }
  const ref=(id:string,path:string)=>{
    const row=table.get(id)
    if(!row)fail(path,'E_REF','未知信号 '+id)
    return row
  }
  for(const [i,s] of rows.entries()){
    const path='/signals/'+i
    if(table.has(s.id))fail(path+'/id','E_DUPLICATE',s.id)
    table.set(s.id,{s,path})
  }
  for(const [i,l] of links.entries()){
    const p='/links/'+i
    if(l.op==='drive'||l.op==='enable'){
      fields(l,p,'type op source target','version')
      const c=port(l.target,p+'/target')
      const map=l.op==='drive'?drives:enables
      if(map.has(c)||((c.driver==='link')!==(l.op==='drive')))fail(p+'/target','E_CONFLICT','控件驱动冲突 '+c.id)
      ref(l.source,p+'/source')
      map.set(c,l.source)
    }else{
      const add=l.op==='increment'
      fields(l,p,'type op on write','version when'+(add?' by':''))
      if(!('on' in l))fail(p+'/on','E_REQUIRED','需要事件')
      const c=port(l.on,p+'/on')
      if(c.driver==='link'||l.on.event==='activate'&&!['press','toggle'].includes(c.type)||
         l.on.event==='changed'&&c.type==='press')fail(p+'/on/event','E_DEPENDENCY','控件不产生该事件')
      if(writers.has(l.write))fail(p+'/write','E_CONFLICT','同一状态只能有一个写入者')
      writers.add(l.write)
      if(ref(l.write,p+'/write').s.kind!==(add?'counter':'flag'))fail(p+'/write','E_TYPE','检查计数器和布尔记忆操作')
    }
  }
  level.objects.forEach((o,i)=>o.controls?.forEach((c,j)=>{
    if(c.driver==='link'&&!drives.has(c))fail('/objects/'+i+'/controls/'+j+'/driver','E_DEPENDENCY','只读部件需要 drive 联动')
  }))
  function expect(v:Info,u:string|null,path:string){
    if(v.unit!==u)fail(path,'E_UNIT','需要 '+(u??'boolean')+'，实际为 '+(v.unit??'boolean'))
  }
  function describe(s:Signal,p:string):Info{
    const shape=(required='',optional='')=>fields(s,p,'id kind'+(required?' '+required:''),optional)
    const invalid=(key:string):never=>fail(p+'/'+key,'E_RANGE',s.id+' 参数范围不成立')
    const range=s.range
    if(range&&(range[0]>range[1]||range[0]===range[1]&&s.kind==='map'))invalid('range')
    if(s.kind==='flag'||s.kind==='constant'){
      shape('initial',s.kind==='constant'?'unit':'')
      if(typeof s.initial==='boolean'&&!s.unit)return bool()
      if(s.kind==='flag'||typeof s.initial!=='number'||!s.unit)fail(p+'/initial','E_TYPE','布尔不填单位，数值常量须有单位')
      return number(s.unit,s.initial,s.initial)
    }
    if(s.kind==='counter'){
      shape('min max initial unit')
      if(s.unit!=='count')fail(p+'/unit','E_UNIT','计数使用 count')
      if(![s.min,s.max,s.initial].every(Number.isSafeInteger)||s.min!>=s.max!||
         (s.initial as number)<s.min!||(s.initial as number)>s.max!)invalid('initial')
      return number('count',s.min,s.max)
    }
    if(s.kind==='input'){
      shape('object property','control unit')
      const key=s.property!,body=objects.get(s.object!)
      if(!body)fail(p+'/object','E_REF','缺少机身')
      let meta:Info
      if(s.control){
        const c=port(s as Port,p)
        const drive=drives.get(c)
        if(drive)visit(drive,p+'/control')
        if(key==='active'||key==='on'&&c.type==='toggle')meta=bool()
        else if(key==='ratio')meta=number('1',0,1)
        else if(key==='index'&&c.steps)meta=number('1',0,c.steps)
        else if(key==='activations'&&(c.type==='press'||c.type==='toggle'))meta=number('count',0,Number.MAX_SAFE_INTEGER)
        else if(key==='value')meta=number(c.unit??'1',Math.min(...(c.map??[c.min,c.max])),Math.max(...(c.map??[c.min,c.max])))
        else if(key==='q'||key==='committed'){
          const u=c.type==='slide'?'m':['rotate','hinge'].includes(c.type)?'deg':s.unit
          if(u!=='m'&&u!=='deg')fail(p+'/unit','E_UNIT','请按模型关节填写 m 或 deg')
          meta=number(u,c.min,c.max)
        }else return fail(p+'/property','E_REF','控件没有该状态')
        if(!['committed','on','activations'].includes(key))meta.preview.add(c)
        if(drive)for(const src of info.get(drive)!.preview)meta.preview.add(src)
      }else if(['x','y','z'].includes(key))meta=number('m')
      else if(key==='alive'||key==='dragging'||key==='on'&&body.behaviors?.some(b=>b.type==='click'&&b.action==='toggle'))meta=bool()
      else return fail(p+'/property','E_REF','请填写合法的机身字段或指定 control')
      expect(meta,s.unit??null,p+'/unit')
      return meta
    }
    shape('sources'+(s.kind==='map'?' range map unit':s.kind==='between'||s.kind==='clamp'?' range':
      s.kind==='stable'?' seconds':''),s.kind==='stable'?'released':'unit')
    const args=s.sources!.map((id,i)=>visit(id,p+'/sources/'+i))
    if(s.kind==='and'||s.kind==='or'?args.length<2:args.length!==arity[s.kind])invalid('sources')
    const [a,b,c]=args
    function numeric(x:Info){
      if(x.unit===null)fail(p+'/sources','E_TYPE','需要数值')
      return x.unit
    }
    function derive():Info{
      switch(s.kind){
        case 'map':numeric(a);return number(s.unit!,Math.min(...s.map!),Math.max(...s.map!))
        case 'clamp':return number(numeric(a),range![0],range![1])
        case 'between':numeric(a);return bool()
        case 'difference':expect(b,numeric(a),p+'/sources/1');return number(a.unit!,0,Math.max(Math.abs(a.lo-b.hi),Math.abs(a.hi-b.lo)))
        case 'product':{
          numeric(a);numeric(b)
          if(a.unit!=='1'&&b.unit!=='1')fail(p+'/sources','E_UNIT','乘积至少需要一个无量纲因子')
          const v=[a.lo*b.lo,a.lo*b.hi,a.hi*b.lo,a.hi*b.hi]
          if(v.some(n=>!Number.isFinite(n)))invalid('sources')
          return number(a.unit==='1'?b.unit!:a.unit!,Math.min(...v),Math.max(...v))
        }
        case 'select':expect(a,null,p+'/sources/0');expect(c,b.unit,p+'/sources/2')
          return {...b,lo:Math.min(b.lo,c.lo),hi:Math.max(b.hi,c.hi),preview:new Set()}
        default:args.forEach((x,i)=>expect(x,null,p+'/sources/'+i));return bool()
      }
    }
    const meta=derive()
    if(s.unit)expect(meta,s.unit,p+'/unit')
    for(const x of args)for(const c of x.preview)meta.preview.add(c)
    for(const [i,t] of (s.released??[]).entries())meta.preview.add(port(t,p+'/released/'+i))
    return meta
  }
  function visit(id:string,path:string):Info{
    const prev=info.get(id)
    if(prev)return prev
    if(visiting.has(id))fail(path,'E_CYCLE','联动环路 '+[...visiting,id].join(' → '))
    visiting.add(id)
    const row=ref(id,path)
    const meta=describe(row.s,row.path)
    visiting.delete(id);order.push(row.s);info.set(id,meta)
    return meta
  }
  for(const [id,{path}] of table)visit(id,path)
  links.forEach((l,i)=>{
    const p='/links/'+i
    if('target' in l){
      const c=port(l.target,p+'/target'),s=visit(l.source,p+'/source')
      if(l.op==='enable'){
        expect(s,null,p+'/source')
        if(s.preview.has(c))fail(p+'/source','E_CYCLE','不能由自身预览决定是否启用')
      }else{
        expect(s,'1',p+'/source')
        if(s.lo<0||s.hi>1)fail(p+'/source','E_RANGE','驱动信号须在 0–1 内')
      }
    }else if(l.when)expect(visit(l.when,p+'/when'),null,p+'/when')
  })
  const resolved=new Set<Control>(),stack=new Set<Control>()
  function enableOrder(c:Control,path:string){
    if(resolved.has(c))return
    if(stack.has(c))fail(path,'E_CYCLE','启用条件互相依赖 '+c.id)
    const source=enables.get(c)
    if(!source)return
    stack.add(c)
    for(const dep of info.get(source)!.preview)enableOrder(dep,path)
    stack.delete(c);resolved.add(c)
  }
  links.forEach((l,i)=>{if(l.op==='enable')enableOrder(port(l.target,'/links/'+i),'/links/'+i+'/source')})
  const sounds=new Set<string>()
  outputs.forEach((o,i)=>{
    const p='/outputs/'+i,m=visit(o.source,p+'/source')
    const lamp=o.mode==='lamp',audio=o.type==='signalAudio'
    if(audio!==(o.mode==='gain'||o.mode==='noise'))fail(p+'/mode','E_TYPE','输出类型不匹配')
    fields(o,p,'type mode source '+(lamp?'object control':'label')+(m.unit!==null?' range':''),
      'version'+(audio?'':' color')+(lamp?' label':''))
    if(o.range&&o.range[0]>=o.range[1])fail(p+'/range','E_RANGE','输出范围必须严格递增')
    if(lamp){
      const c=port(o as Port,p)
      if(ports.has(c))fail(p+'/control','E_CONFLICT','灯光重复写入')
      ports.add(c)
    }
    if(audio&&sounds.has(o.mode))fail(p+'/mode','E_CONFLICT','声音通道重复写入')
    if(audio)sounds.add(o.mode)
  })
  function condition(c:Condition,path:string){
    if('children' in c)c.children.forEach((n,i)=>condition(n,path+'/children/'+i))
    if('child' in c)condition(c.child,path+'/child')
    if(c.type!=='state')return
    const m=visit(c.source,path+'/source')
    if(c.unit)expect(m,c.unit,path+'/unit')
    if((m.unit===null)!==(typeof c.value==='boolean')||m.unit===null&&!['==','!='].includes(c.op)||
      (c.op==='between')!==Array.isArray(c.value)||(c.op==='approx')!==(c.tolerance!==undefined))
      fail(path+'/value','E_TYPE','比较类型、容差或区间不匹配')
  }
  condition(level.winCondition,'/winCondition')
  return {order,info,drives,enables}
}
