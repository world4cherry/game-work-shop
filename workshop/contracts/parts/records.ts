import observations from './observations.json'
import imported from './imported.json'

export type Joint={
  kind:'prismatic'|'revolute',unit:'m'|'deg',axis:number[],range:number[]|'unknown'|'unbounded',
  initial:number,parentPivot:number[],pivot:number[]
}
export type Part={
  partId:string,node:string,path:string,sourcePath:string,parent:string|null,
  tags:string[],rest:number[],anchor:{point:number[],eye:number[]}|null,
  joint:Joint|null,endpoints:Record<string,number>,supports:string[],
  access:'readOnly'|'drive',status:'verified'|'pending'|'forbidden',
  evidence:{method:'manual'|'imported',basis:string}
}
type Observed=typeof observations[number]['parts'][number]
export type PartsRecord=Omit<typeof observations[number],'parts'> & {
  schemaVersion:1,up:'Y',unit:'m',converterVersion:string,parts:Part[]
}

// Only translation-only GLB frames are admitted by partModel. The pivot has
// already been baked into each mesh, in its own coordinates. An absolute
// coordinate from USD therefore uses T(rest) * T(axis * q) or T(rest) * R(q),
// never a second translation by parentPivot.
function calibrated(n:Observed):Part{
  const {name:node,path,offset:rest,anchor}=n
  const extras='extras' in n?n.extras:undefined
  const sourcePath=extras?'/RootNode/Geometry/'+node+'_01_obj_00':path
  const method=extras?'imported':'manual'
  function base(partId:string,label:string,basis:string,parent:string|null=null):Part{
    return {partId,node,path,sourcePath,parent,rest,anchor,tags:label==='按钮'?[label,'button',node]:[label,node],
      evidence:{method,basis},joint:null,endpoints:{},supports:[],access:'readOnly',status:'verified'}
  }
  function motion(part:Part,kind:Joint['kind'],axis:number[],range:Joint['range'],
                  endpoints:Part['endpoints'],...supports:string[]):Part{
    const initial=endpoints.rest
    return {...part,access:'drive',status:range!=='unknown'&&anchor?'verified':'pending',endpoints,supports,
      joint:{kind,axis,range,unit:kind==='revolute'?'deg':'m',initial,parentPivot:rest,pivot:[0,0,0]}}
  }
  const x=[1,0,0],z=[0,0,1]
  if(!extras){
    switch(node){
      case 'spray-bottle_trigger':
        return motion(base('trigger','扳机','GLB 根节点说明给出局部 +X 与 12°，轴心在扳机上端。'),
          'revolute',x,[0,12],{rest:0,pressed:12},'press@1')
      case 'doorbell_push_1': case 'doorbell_push_2':
        return motion(base(node.endsWith('1')?'upper':'lower','按钮','说明给出向墙内 3 mm。两枚按钮正面均朝 +Z。'),
          'prismatic',[0,0,-1],[0,.003],{rest:0,pressed:.003},'press@1','toggle@1')
      case 'pump-bottle_press':
        return motion(base('pumpHead','泵头','说明给出沿瓶身下压约 7 mm。源说明为 Z 向上，成品的竖轴是 Y。'),
          'prismatic',[0,-1,0],[0,.007],{rest:0,pressed:.007},'press@1')
      case 'oven_door':
        return motion(base('door','炉门','说明给出下缘局部 +X 轴与 90°。玻璃随门一起旋转。'),
          'revolute',x,[0,90],{rest:0,open:90},'hinge@1')
      case 'oven_window_glass':return base('glass','玻璃','GLB 子节点，仅跟随炉门。','door')
      case 'oven_drawer':
        return motion(base('drawer','抽屉','说明给出向前滑出，未声明安全行程，不能从抽屉长度推导。'),
          'prismatic',z,'unknown',{rest:0})
      case 'thermostat_dial':
        return motion(base('dial','旋钮','说明给出垂直墙面的轴心。圆环平行 XY，采用工坊标定的 ±90° 展示范围，非原厂限位。'),
          'revolute',z,[-90,90],{rest:0,min:-90,max:90},'rotate@1')
      default:throw Error('E_PART_NODE '+path)
    }
  }
  // Pinned scene only. The original physics layer has explicit +/-inf for
  // knobs. Null bounds alone in a GLB never prove that a range was unlimited.
  const {axis,lo,hi,type,pivot}=extras
  if(JSON.stringify(rest)!==JSON.stringify(pivot))throw Error('E_PART_TRANSFORM '+path)
  const fixed=type==='PhysicsFixedJoint'
  if(fixed)return base(node,node==='monitor'?'面板':'窗片',
    '原始固定连接，转换后的 GLB 为平级节点。',node==='screen'?'door':null)
  const direction=axis==='x'?x:axis==='y'?[0,1,0]:axis==='z'?z:[]
  if(node.startsWith('knob')&&lo===null&&hi===null)
    return motion(base(node,'旋钮','原始 physics.usda 明确为负无穷到正无穷。没有经过标定的有限操作范围。'),
      'revolute',direction,'unbounded',{rest:0},'rotate@1')
  if(lo==null||hi==null||!Number.isFinite(lo)||!Number.isFinite(hi))throw Error('E_PART_RANGE '+path)
  const basis='组合 USD 的关节局部坐标按 YZX 转入 GLB，保留两端原值。'
  if(node.startsWith('button'))
    return motion(base(node,'按钮',basis+'上限是松开位置，不能一律以零代替。'),
      'prismatic',direction,[lo,hi],{rest:hi,pressed:lo},'press@1')
  const slide=type==='PhysicsPrismaticJoint'
  const label=node.startsWith('switch')?'拨杆':node==='door'?'滑门':node==='antenna'?'天线':node==='handle'?'提手':'指针'
  const part=base(node,label,basis+(anchor?'':'未标定可见取点。'))
  return motion(part,slide?'prismatic':'revolute',direction,[lo,hi],{rest:0,min:lo,max:hi},
    ...(anchor&&node.startsWith('switch')?['toggle@1']:[]),
    ...(anchor?[slide?'slide@1':node==='handle'?'hinge@1':'rotate@1']:[]))
}

export function records():PartsRecord[]{
  const base=observations.map(({parts,...model}):PartsRecord=>({...model,schemaVersion:1,up:'Y',unit:'m',
    converterVersion:model.proof==='simready.json'?'simready@1':'texture-resize@1',parts:parts.map(calibrated)}))
  // Keep the original six calibrations byte-stable. New imports carry the
  // actual mixed-case USD node path and the measured signed rest position.
  // JSON imports infer a union with missing endpoint keys typed as undefined.
  // validatePartRecord checks the full record and seal before any binding.
  return base.concat(structuredClone(imported) as unknown as PartsRecord[])
}
