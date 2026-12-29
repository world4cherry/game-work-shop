declare const __AUTHOR_KIT__:boolean
import {capabilities, ContractError} from './validate'
import level from './Level.schema.json'
import {permittedSource} from './parts'
import {installedSignalCapabilities} from './assembly'
import {installedMechanicalFeatures,type MechanicalFeature,type MechanicalVersions} from './mechanical-features'

type RecordOfCapability = ReturnType<typeof capabilities>[number]
const scene=level.properties.scene.properties
const key=(c:RecordOfCapability)=>c.id+'@'+c.version
const isScene=(c:RecordOfCapability)=>c.category==='scene'&&scene.template.enum.includes(key(c))
const command=(args:string)=>(typeof __AUTHOR_KIT__!=='undefined'&&__AUTHOR_KIT__?'node tools/level.mjs author ':'author ')+args
const framing='scene.camera 选投影。可选 scene.framing.profile 取景时须显式指定投影，正交 parallel@1 配 orthographic，弱透视 mild@1 或自然透视 natural@1 配 perspective。min、max 逐轴递增并包含镜头中心，另核操作范围和近远裁剪。省略 framing 沿用旧取景。'
const orbit='scene.orbit 填对象，省略时固定镜头。启用后在空白处拖动环绕，滚轮或双指缩放。与取景分开选择，同时设置 framing 时缩放区间须包含 1。转镜后重新取点，检查重开。'
const rotation='物体初始姿态看 objects[].rotation，刚体各轴能否转动看 physics.rotations 和 physics.lockRotation。判定姿态还要核对目标轴与角度容差。'
const freeTurn='普通刚体默认锁转，pushLift 默认自由转动。可在偏离重心的接触点推动动态体，观察转动与碰撞，用 angle 检查姿态。没有直接扭转整物的手势。'
const gravity='scene.gravity 是世界加速度向量，Y 向上。下落要用负 Y 重力、physics.type=dynamic 和允许 Y 平移的 physics.translations。用固定碰撞体承接，核对落地和静止。'
const collision='碰撞形状可沿用预制体，或二选一填写 physics.collider 和 physics.parts。复合体用 1–16 件带局部 offset 的球、箱或圆柱。美术网格不自动承重。'
const push='drag 的 gesture=pushLift 在触点施加水平冲量，maxPushForce 是每步推力上限，单位 N。短移推动，长按 500 ms 再用 150 ms 提起。普通拖动推开其他物件要搭配 canPush 与对方的 physics.pushable。'
const drop='pushLift 的 carryHeight 是拿起后中心的世界 Y。releaseSpeed 限制释放时保留的水平速度，默认 0，最大 5 m/s。核对松手前的实际移动、下落与反弹。'
const lift='liftMode=vertical 沿世界 Y 提起，必须配合 pushLift 并省略 lift。普通拖动可用 adaptive 获取 physics.stackSurface 标记的支撑面，不能和 pushLift 同用。'
const stack='固定单箱底座上至少两个等尺寸动态单箱，起始正立、重力向下、Y 可动、无锁定吸附。hold 包裹 all，stack 与同标签 targetsValid、allReleased、still 并列。若使用 pushLift，所有块都须自由转动，逐层检查真实接触、支撑面与组合重心。'
const row='按世界 X 排序，检查整行 Z 差 tolerance、相邻净距 maxGap、高度 centerY 与姿态 angle。至少两个有尺寸的动态对象，不允许 snap。assist 另需竖直拖动及顶层 hold 包裹 all。'
const art='scene.art 填 art@1 时须配套 layout.json，再组合并核对模型绑定。素材 ID 另查 author assets。'
type Guide = {terms:string[], note:string}
const guide:Record<string,Guide> = {}
function explain(ref:string, terms:string, note:string){
  guide[ref]={terms:terms.split(' '),note}
}

// Versioned language hints only. Never infer an installed component from a hint.
explain('drag@1','搬运 搬动 拿起 拖动 推提 推动 长按','gesture=pushLift 需要动态刚体、开放旋转与竖向平移、canPush 和 carryHeight。核对短移推动和长按提起。同一对象不能同时启用 drag 和 click。')
explain('box@1','积木 方块 盒子','外形与碰撞体分别声明。承重需另核对 stack@1 的单盒、等尺寸、重力及自由运动约束。')
explain('stack@1','堆叠 叠放 承重 搭建',stack)
explain('row@1','对齐 排齐 成排 横排',row)
explain('click@1','开关 关灯 开灯 切换 轻点','单次点按可触发动作。action=toggle 可读 on，initial 仅用于 toggle。需另核对 compare@1 的状态检查、重置和实际画面同步。')
explain('compare@1','状态检查 属性比较','property=on 要求同目标 click@1 的 action=toggle。布尔值只允许相等或不等。')
explain('wander@1','游走 巡游 随机移动 末速','要求运动学刚体。lastSpeed 需要同对象 click@1 的 action=eliminate，从多个可消灭目标减至最后一个才生效。')
explain('countInZone@1','区域 检测区 标签计数 入区','区域相交按标签及对象 ID 去重。须验证部分相交、错区、重叠多区、移出回退和业务归属，不能由相交直接认定正确投放。')
explain('allReleased@1','释放 放手 松开','只检查标签成员是否已松手。另验目标有效性、位置及稳定性。')
explain('targetsValid@1','有效目标 越界检测','核实同一组初始目标持续有效。')
explain('still@1','静止 稳定','检查线速度与角速度。持续性需另用 hold@1。')
explain('hold@1','保持 持续 计时','核对中断清零及实际连续时间。')
explain('studio@1','取景 相机 镜头',framing+'省略 scene.orbit 时保持固定视角。')
explain('railway@1','取景 相机 镜头','依赖 studio@1，实际场景以 scene.template 为准。'+framing+'省略 scene.orbit 时保持固定视角。')
explain('orbit@1','旋转视角 旋转场景 缩放',orbit)
explain('impact@1','音效 撞击 碰撞声','由 objects[].physics.material 关联，按材质和法向速度验证并核对持续接触去重。不能填入 onWin，结算用 showSuccess。')
explain('snap@1','吸附 归位','需要同对象的 drag@1。核对半径、垂直容差和碰撞。')
const control='在 objects[].controls 填 id 和 part，核对该机身 partBindings、supports 和实际限位。每个角色只允许一个控件。可与机身 drag 分区使用，同机身不允许 click。'
explain('press@1','按压 按键 按钮 扳机 按下 松手回弹 门铃 pushbutton button trigger spring',control+'initial 为松开位置，pressed 为按下位置，按米或度核对。有效释放只触发一次 activate。仅 press 可设 requireReturn=true，须等 returnSteps 个逻辑步回弹后再按。省略或 false 允许提前再按。')
explain('toggle@1','开关 拨动开关 拨杆 两态 切换 开启 关闭 switch lever latch',control+'initial 必须是端点之一。部件在两个位置间切换并保持。整物开关另查 click@1 的 action=toggle。')
explain('rotate@1','旋转 旋钮 转盘 阀门 调节 旋转角度 knob dial valve rotation turn',control+'以度设置有限范围。用 arcDrag 绕中心拖调或 horizontalDrag 水平拖调。机身姿态与相机转镜分开检查。')
explain('slide@1','滑动 滑块 滑轨 推杆 拉杆 抽屉 slider drawer linear',control+'以米设置直线行程。axisDrag 沿投影轴操作，投影退化时按配置回退。')
explain('hinge@1','铰链 开合 转轴 箱盖 提手 炉门 合页 hinge lid door handle',control+'以度设置开合范围。snap 是本控件的端点阈值，整物吸附另查 snap@1。')
explain('link@1','联动 连动 驱动 映射 使能 计数 锁存 翻转 记忆 稳定窗口 事件 触发 控制灯光 link drive enable counter stable increment latch signal',
  '在 links 用控件事件写入 signals 中的 flag 或 counter。也可用布尔信号 enable，或将 0–1 的无量纲信号 drive 到 driver=link 的控件。每个端口只能有一个写入者。')
explain('state@1','状态 信号判定 状态判断 信号比较 通关 达标 判定 目标区间 保持 确认 stable state compare condition',
  '在 winCondition 用 source 引用 signals 中的信号 ID。布尔只用 == 或 !=，数值比较须核对单位。保持后再确认用 stable 和 link 的 when。')
explain('indicator@1','指示灯 亮灯 发光 局部高亮 亮度 文字 提示 进度 进度条 仪表 刻度 lamp light progress text indicator',
  '在 outputs 用 source 引用 signals。lamp 指定单个 object 和 control，progress 或 text 指定 label。数值信号须提供 range，布尔信号省略。')
explain('signalAudio@1','音量 声音 音效 连续增益 程序噪声 噪音 静音 音频 gain noise audio sound volume',
  '在 outputs 用 source 引用 signals。gain 和 noise 各最多一个，均要 label。数值信号须提供 range。保留无声提示，音频不参与判定。')

const separationGap='当前未装配 detach 或 attach。真实拆装缺少部件分离、独立刚体转换和安装插槽对准。显隐、消灭与整物拖动都不能证明拆装成功。'
function requiresSeparation(text:string){
  return text.split(/[。！？；，,;\n]/).some(s=>
    !/(?:不(?:要求|支持|涉及|需要|做|含|用|允许)|无须|无需|禁止|排除|without|no\s+)(?:真实|真|实际|物理)?/i.test(s)&&
    /拆[卸下装解]|卸下|拧下|取下|拔出|装回|重新安装|(?:部件|零件|配件|螺丝|电池|插头).{0,10}(?:分离|取走|取出|装入)|(?:分离|取出|取走|安装)(?:部件|零件|配件|螺丝|电池|插头)|\b(?:detach|attach|unscrew|disassemble|reassemble)\b/i.test(s))
}

// Search for concepts, never map a particular prompt to a level or solution.
const groups=[
  {words:['分类','分拣','归类','投放'], refs:['countInZone@1','targetsValid@1','allReleased@1']},
  {words:['堆叠','积木','承重','叠放'],refs:['box@1','stack@1']},
  {words:['开关','关灯','开灯','切换'],refs:['click@1','compare@1']}
]
const hint=(c:RecordOfCapability)=>guide[key(c)]
function match(c:RecordOfCapability,word:string){
  if(!word)return ['category']
  if(word.includes('@'))return key(c)===word?['id@version']:[]
  const text=word.toLowerCase()
  const hits:string[]=[]
  function test(field:string,value:string){
    if(value.toLowerCase().includes(text))hits.push(field)
  }
  test('id',c.id)
  test('description',c.description)
  for(const alias of hint(c)?.terms??[])test('alias.'+alias,alias)
  for(const name of c.states)test('states.'+name,name)
  for(const name of c.events)test('events.'+name,name)
  for(const [name,p] of Object.entries(c.parameters)){
    test('parameters.'+name,name)
    test('parameters.'+name+'.range',p.range)
  }
  for(const {words,refs} of groups)if(refs.includes(key(c))){
    const concept=words.find(w=>word.endsWith(w))
    if(concept)hits.push('combination.'+concept)
  }
  return hits
}

// Only literal values accepted by this Level schema get a field correction.
// An unrecognised spelling or major must never resolve through a synonym.
function referenceProblem(rows:RecordOfCapability[],ref:string,category?:string){
  if(/^(?:detach|attach)@/i.test(ref))return separationGap+' 请记录缺口并交给维护者。'
  if(/^(?:flag|counter|stable|input|signals?)@/.test(ref))
    return '这是 signals 的字段或类型。请查 '+command('inspect link@1 state@1')+'。'
  if(ref.endsWith('@1')&&!rows.some(c=>key(c)===ref)){
    const name=ref.slice(0,-2)
    if(Object.hasOwn(mechanicalGuide,name)){
      const option=mechanicalGuide[name as MechanicalFeature]
      return '这是配置选项，不能作为能力写入 refs。请查 '+option.path+'，用 '+command('inspect '+option.owners.join(' '))+' 核对已开放版本。'
    }
    const physics=level.properties.objects.items.properties.physics.properties
    const field=name==='gravity'?'scene.gravity':Object.hasOwn(physics,name)?'physics.'+name:
      name==='pushLift'?'drag.gesture=pushLift':rows.some(c=>key(c)==='drag@1'&&Object.hasOwn(c.parameters,name))?'drag.'+name:null
    if(field)return '这是字段或字段值，不能作为能力写入 refs。请查 '+field+'，用 '+command('search "*" '+(field.startsWith('drag.')?name:field))+' 核对所属能力。'
  }
  const profile=scene.framing.properties.profile.enum.includes(ref)
  if(profile||ref===scene.art.const){
    const parents=rows.filter(c=>isScene(c)&&Object.hasOwn(c.parameters,profile?'framing':'art')).map(key)
    const detail=profile?'scene.framing.profile 填 '+ref+'，须显式指定 scene.camera 为 '+
      (ref==='parallel@1'?'orthographic':'perspective')+'，并填写包含镜头中心的 min 和 max。':art
    return '这是字段值，不能作为能力写入 refs。'+detail+
      (parents.length?'父场景按 scene.template 选择 '+parents.join(' 或 ')+'。请查 '+command('search scene '+(profile?'取景':'art')):'没有已装配的父场景。')
  }
  const available=rows.filter(c=>c.id===ref.split('@')[0])
  const exact=available.find(c=>key(c)===ref)
  const reason=exact?'类别不匹配':available.length?'主版本不匹配':'未装配，ID 区分大小写'
  const first=exact??available[0]
  return (category&&category!=='*'&&!rows.some(c=>c.category===category)?'未知类别。':'')+reason+
    '。可查版本 '+(available.map(c=>c.category+' '+key(c)).join('、')||'无')+'。请查 '+
    command(first?'search '+first.category+' '+key(first):'list')
}

function lookup(rows:RecordOfCapability[],category:string,word:string){
  const found=rows.filter(c=>category==='*'||c.category===category)
    .map(entry=>({entry,via:match(entry,word)})).filter(row=>row.via.length)
  if(!found.length&&word.includes('@'))
    throw new ContractError('Capability','/id','E_CAPABILITY',category+' '+word+' '+referenceProblem(rows,word,category))
  return found
}

// Keep the legacy list API schema-valid. Rich results use a separate envelope.
export function findCapabilities(category='*',term=''){
  return lookup(capabilities(),category,term.trim()).map(row=>row.entry)
}

// The old list filter above stays unchanged. A search can also explain an
// ambiguous intent or suggest related, installed entries outside the filter.
type Topic={reason:string, aliases:string[], related:string[], fields:string[], gap?:boolean, feature?:MechanicalFeature}
const mechanicalGuide:Record<MechanicalFeature,{owners:string[],terms:string[],path:string,hint:string}>={
  partProfile:{
    owners:['rotate@1','hinge@1','slide@1','press@1','toggle@1'],
    terms:['部件档案','表面取点','外缘','外缘取点','外缘旋钮','旋钮外缘','rim','anchor=rim','表面点','face','anchor=face'],
    path:'objects[].controls[].partProfile',
    hint:'按资产版本查 author parts，核对角色绑定的部件与档案 ID@版本。回放沿用 center，只有档案列出的旋钮外缘 rim 或表面点 face 才能用作 anchor。转镜后重查可见性。'
  },
  strict:{
    owners:['rotate@1','hinge@1','slide@1'],
    terms:['真实手势','严格手势','真实旋转','跟手旋转','真实绕轴旋转','真实滑动','沿轴拖动'],
    path:'objects[].controls[].strict',
    hint:'仅手动输入可设 strict=true。rotate 和 hinge 明确选 arcDrag 或 axisDrag，slide 选 axisDrag。投影退化时重新取点，不允许水平回退。'
  },
  stops:{
    owners:['rotate@1','slide@1'],
    terms:['非等距','非等距档位','不等距','不等距档位','分档表','刻度表','档位表'],
    path:'objects[].controls[].stops',
    hint:'手动旋钮或滑杆按实测填写 {q,value}。q 严格递增并覆盖两端，initial 在档，value 严格单调可递减。与 steps、map、reverse 互斥。'
  },
  pressGroups:{
    owners:['press@1'],
    terms:['按键组','保持键','按下保持','按住不弹','互锁','互斥按键','联动按下','组合保持','再次按压释放','组释放'],
    path:'objects[].pressGroups',
    hint:'同机身 press 的控件 ID 写入 modes[].key。also 同步压住组内其他键，只有真实按键产生 activate。from 列出允许切入的主键，空闲写 null。repeat 选 release 可再按释放。组 release 引用独立瞬时键。requireReturn 只限制重按时机。'
  },
  latch:{
    owners:['slide@1'],
    terms:['机械锁扣','锁扣','两段压杆','压杆','卡位','脱扣','二次下压','再压一次弹起','自动回位','controls[].latch','slide.latch','catchat','tripat','cancelcontrol','completesignal'],
    path:'objects[].controls[].latch',
    hint:'滑杆用 strict=true 和 axisDrag。从 initial 所在静止端量行程，要求 0 < catchAt < tripAt ≤ 1。首压在 catchAt 或更深处松手才锁住，再次下压至 tripAt 立即脱扣。同一步按 completeSignal 上升沿、同机瞬时键 cancelControl、手动脱扣的顺序裁决。脱扣后经过 returnSteps 个固定步回到静止端。布尔锁存另查 link。'
  },
  mechanicalEvents:{
    owners:['link@1','state@1'],
    terms:['机械事件','机械释放','机械回位','锁定事件','回位事件','latched','unlatched','returning','returned'],
    path:'signals[].property、links[].on.event',
    hint:'布尔状态 latched 适用于保持模式键与锁扣压杆，returning 只适用于锁扣压杆。link 可订阅 latched 和 unlatched，压杆首次回到静止端才发 returned。机械事件按发生时的条件判断，released 仅表示有效松手。'
  },
  pan:{
    owners:['orbit@1'],
    terms:['平移镜头','镜头平移','平移视角','相机平移','双指平移','scene.orbit.pan'],
    path:'scene.orbit.pan',
    hint:'limit 按米限制相对观察基准的偏移。右键拖动、双指移动中点或点击 pan 后单指拖空白处。再次点击 pan 恢复转镜。物体移动另查 physics.translations。'
  },
  views:{
    owners:['orbit@1'],
    terms:['聚焦','聚焦部件','部件聚焦','聚焦对象','特写','部件特写','局部特写','局部放大','预设','预设视角','视角预设','返回','返回原视角','恢复','恢复视角','重置','重置镜头','重置视角','scene.orbit.views','focus','back','reset'],
    path:'scene.orbit.views[]',
    hint:'focus 选 object 和可选的部件角色 part，在当前世界位置按 zoom 聚焦。maxZoom 默认 1.8，有命名视图时可显式设到 8，否则上限为 5。省略方向时保留当前朝向。预设方向成对给出 yaw、pitch，固定 center 也须给出方向。back 恢复首次进入特写前的姿态并清除暂存。reset 恢复初始构图并保留控件状态。'
  },
  viewClick:{
    owners:['orbit@1','pointer@1'],
    terms:['镜头回放','视角回放','镜头按钮','视角按钮','click.view'],
    path:'steps[].view',
    hint:'正解或反例只填 type=click、view、durationMs 和 timeoutMs。view 指向可见的命名按钮或 back、reset、pan。先松手再切换，切换后重新取点。按钮不能代替部件操作。正式首触偏移测试要求首个按下就是指定目标。'
  }
}
const featureNames=Object.keys(mechanicalGuide) as MechanicalFeature[]
function optionHint(name:MechanicalFeature){
  if(name==='mechanicalEvents'&&installedMechanicalFeatures.latch!==1)
    return '按键组模式键的输入状态 latched 为布尔值，组释放键没有此状态。link 订阅 latched 或 unlatched，按整组提交后的状态判断。released 表示真实按键的有效松手。'
  if(name==='stops'&&installedMechanicalFeatures.latch===1)return mechanicalGuide[name].hint+' 也与 latch 互斥。'
  return mechanicalGuide[name].hint
}
function mechanicalOptions(refs:string[]):{features?:MechanicalVersions}{
  const features:Partial<Record<MechanicalFeature,1>>={}
  for(const name of featureNames)
    if(installedMechanicalFeatures[name]===1&&mechanicalGuide[name].owners.some(ref=>refs.includes(ref)))features[name]=1
  return Object.keys(features).length?{features}:{}
}
function mechanicalTopic(text:string,category:string):Topic|undefined{
  if(text==='拧旋钮')return {reason:'按实物轴与限位选择旋钮手势。',aliases:['rotate@1'],related:[],
    fields:['普通旋钮可在 objects[].controls 选 gesture=arcDrag 绕中心拖动。严格手势和命名外缘取点另查已开放的选项版本。']}
  const name=featureNames.find(k=>k.toLowerCase()===text||mechanicalGuide[k].terms.includes(text))
  if(!name)return
  const {owners,path}=mechanicalGuide[name]
  const refs=/外缘|^(?:anchor=)?rim$|^(?:真实|跟手|真实绕轴)旋转$/.test(text)?['rotate@1']:
    /^(?:真实滑动|沿轴拖动)$/.test(text)?['slide@1']:owners
  const needsLatch=name==='mechanicalEvents'&&['机械回位','回位事件','returning','returned'].includes(text)
  if(installedMechanicalFeatures[name]!==1||needsLatch&&installedMechanicalFeatures.latch!==1){
    // Preserve older hits on latch, stackSurface, fallback, reset and 恢复.
    if(text==='latch'||text==='恢复'||text==='face'&&category!=='control'||
       (text==='back'||text==='reset')&&category!=='interaction')return
    const missing=installedMechanicalFeatures[name]===1?'latch':name
    return {gap:true,reason:'当前未开放 '+missing+' 选项。关联项仅说明基础能力。',aliases:[],related:refs,
      fields:[path+' 尚不可用。请先核对所属能力的 features 版本。']}
  }
  return {reason:'按所属能力核对 '+name+' 选项及使用前提。',aliases:refs,related:[],fields:[path+'。'+optionHint(name)],feature:name}
}
// The public list API still filters the original descriptors. Only the richer
// search can explain a field or a multi-capability behaviour in author terms.
function physicalTopic(text:string,bodies:string[],scenes:string[]):Topic|undefined{
  const motion=['drag@1','angle@1','still@1']
  const gap=(reason:string,related:string[],...fields:string[]):Topic=>({
    reason:'当前协议未开放'+reason,aliases:[],related,fields,gap:true
  })
  if(/^(?:双指|手动|直接|自由拖动)(?:扭转|旋转|转动)(?:物体|整物|整个物体|刚体|模型|机身)$/.test(text))
    return gap('直接扭转整个刚体的手势。偏心推动与部件旋转的操作含义不同。', [...motion,'rotate@1'],rotation,freeTurn)
  if(/^(?:任意施力|施加任意力|持续外力|自定义(?:力场|外力|扭矩)|外加扭矩|施加扭矩|力场|applyforce|applytorque)$/.test(text))
    return gap('任意外力或扭矩脚本。现有推动受触点、方向及力上限约束。',['drag@1',...bodies],push)
  if(/^(?:设置|指定|自定义)?(?:初速度|初始速度|初始角速度|发射速度|initialvelocity)$/.test(text))
    return gap('直接指定初始速度。可配置提起后的释放速度上限。',['drag@1'],drop)
  if(/^(?:碰撞次数|碰撞计数|撞击计数|碰撞事件|碰撞力|接触力|碰撞冲量|碰撞触发|碰撞判定)(?:判胜|触发|计分|联动|作为信号)?$/.test(text))
    return gap('将碰撞事件、次数或接触力直接写入信号或胜利条件。可检查碰撞后的位姿与静止。',['impact@1','at@1','angle@1','still@1'],collision)
  if(/^(?:实时|动态|游戏中|双指)(?:缩放|放大|缩小)(?:物体|模型|刚体|场景物件)$/.test(text))
    return gap('游玩中改变刚体尺寸。镜头缩放只改变观察倍率。',['orbit@1',...bodies],orbit)
  if(/^(?:模型|物体|物件|刚体)(?:尺寸|缩放|大小|比例)$/.test(text))
    return {reason:'区分模型与物理尺寸，调整后重新核对碰撞和触达。',aliases:bodies,related:[],
      fields:['objects[].size 与碰撞体使用米。layout.json 的 placements[].extent 控制模型尺寸，带驱动部件的模型只能等比缩放。',collision]}
  if(/^(?:重力|重力加速度|重力方向|地心引力|无重力|(?:scene\.)?gravity)$/.test(text))
    return {reason:'重力是场景字段，影响动态刚体。',aliases:scenes,related:bodies,fields:[gravity]}
  if(/^(?:物体|物件|松手后?|自由|重力)?(?:下落|掉落|坠落|下坠|摔落|落下|落地|落体|掉下来|fall|freefall|drop)$/.test(text))
    return {reason:'下落由重力、动态刚体和承接面组合。松手后还要检查静止与落点。',aliases:[...scenes,...bodies],
      related:['drag@1','allReleased@1','at@1','still@1'],fields:[gravity,collision,drop]}
  if(/^(?:物理受力|受力|施力|作用力|推力|推力上限|推动|推开|推提|偏心推[动力]?|推倒|推箱子|冲量|force|pushlift|maxpushforce|canpush|pushable|physics\.pushable)$/.test(text))
    return {reason:'受力与推移需组合拖动手势、质量和可动轴。推力上限不保证位移。',aliases:['drag@1',...bodies],related:['angle@1','still@1'],fields:[push,freeTurn]}
  if(/^(?:提起|拿起|举起|提拿|竖直提起|长按提起|自适应提起|提起高度|liftmode|carryheight)$/.test(text))
    return {reason:'按手势选择提起方式和高度。',aliases:['drag@1'],related:bodies,fields:[lift,push,drop]}
  if(/^(?:抛出|抛掷|投掷|惯性|松手惯性|松手速度|释放速度|releasespeed)$/.test(text))
    return {reason:'通过移动后释放组合出惯性运动。不能指定发射轨迹。',aliases:['drag@1'],related:bodies,fields:[drop,gravity]}
  if(/^(?:碰撞|撞击|接触|物理碰撞|碰撞检测|碰撞体|碰撞形状|复合碰撞体|碰撞箱|碰撞盒|碰撞音效|碰撞材质|physics\.material|collision|(?:physics\.)?collider|physics\.parts)$/.test(text))
    return {reason:'物体碰撞由形状和物理字段决定，impact 只提供碰撞声。',aliases:text==='碰撞音效'?['impact@1']:bodies,
      related:['impact@1',...bodies],fields:[collision,'physics.material 选择 impact@1 的碰撞声材质，physics.restitution 设置弹性。碰撞声音不参与判胜。']}
  if(/^(?:堆叠|叠放|叠加|叠起来|层叠|堆放|码放|码垛|搭积木|摞起来|支撑|承重|重心|组合重心|堆叠重心|stack|stacking)$/.test(text))
    return {reason:'稳定堆叠需要支撑链与组合规则，不能只比较位置或高度。',aliases:['box@1','stack@1'],
      related:['targetsValid@1','allReleased@1','still@1','all@1','hold@1'],fields:[stack]}
  if(/^(?:排成一行|排列|并排|排齐|横排|成排|一字排开|对齐|row)$/.test(text))
    return {reason:'横排按实际位置判断，不指定成员顺序。',aliases:['row@1'],related:['allReleased@1','still@1','hold@1'],fields:[row]}
  const field=text.replace(/^physics\.(?=[a-z])/,'')
  for(const [names,description] of bodyFields)if(names.includes(field))
    return {reason:'这是刚体的 physics 字段，在实际预制体上设置。',aliases:bodies,related:[],fields:[description]}
}
const bodyFields:[string[],string][]=[
  [['摩擦','摩擦力','摩擦系数','防滑','friction'],'physics.friction 调节接触摩擦，须同时核对两个接触面。'],
  [['弹性','弹力','反弹','弹跳','弹性碰撞','弹性系数','恢复系数','回弹系数','restitution'],'physics.restitution 为 0–1 的恢复系数，核对碰撞后的反弹。按键回弹另查 press。'],
  [['质量','重量','轻重','mass'],'physics.mass 以 kg 计，改变同样推力下的响应，不改变重力加速度。'],
  [['阻尼','线性阻尼','减速','damping'],'physics.damping 调节线速度衰减。physics.angularDamping 缺省沿用此值。'],
  [['角阻尼','角速度阻尼','旋转阻尼','angulardamping'],'physics.angularDamping 调节角速度衰减，缺省沿用 physics.damping。'],
  [['平移','平移约束','锁轴','translations'],'physics.translations 按 XYZ 三轴分别允许或禁止平移。下落和提起须允许 Y 轴平移。'],
  [['自适应支撑面','stacksurface'],lift],
  [['物理','刚体','动态体','动态刚体','运动学','运动学刚体','固定体','physics','type'],'physics.type 可选 fixed、dynamic 或 kinematic。需要重力、自由下落和受力响应时使用 dynamic。']
]
function topicFor(rows:RecordOfCapability[],word:string,category:string):Topic|undefined{
  if(!word||word.includes('@'))return
  const text=word.toLowerCase().replace(/\s+/g,'')
  const scenes=rows.filter(isScene).map(key)
  const bodies=rows.filter(c=>c.category==='object'&&Object.hasOwn(c.parameters,'rotations')).map(key)
  const view=[...scenes,'orbit@1']
  const physical=physicalTopic(text,bodies,scenes)
  if(text==='平移'&&physical&&(category==='interaction'||installedMechanicalFeatures.pan===1)){
    const camera=mechanicalTopic('平移镜头',category)!
    if(category==='interaction')return camera
    return {reason:'区分刚体平移与镜头平移。',aliases:[...physical.aliases,...camera.aliases],
      related:[],fields:[...physical.fields,...camera.fields],feature:camera.feature}
  }
  if(physical)return physical
  const mechanical=mechanicalTopic(text,category)
  if(mechanical)return mechanical
  if(/^(?:防连按|防止连按|等待回弹|完全回弹|回弹后再按|回弹后才能按|回弹锁定|requirereturn)$/.test(text))
    return {reason:'按键可独立要求回弹完成后才接受下一次按下。',aliases:['press@1'],related:[],
      fields:['仅 press 可用 requireReturn。设为 true 时，回弹未满 returnSteps 步的按下不会捕获指针、发出控件事件或打断回弹。默认 false。']}
  if(text==='tap'||/^(?:用)?(?:鼠标|手指|单指|触屏|触摸屏|玩家)?(?:单击|点击|轻点|点按|点触|轻触|轻击|点选|点中|敲击|点)(?:一次|一下)?(?:目标|物体|物品|对象|方块|开关|按钮|切换|消除|消灭)?$/.test(text))
    return {reason:'核对单次点按的目标、动作和结果。画面中的物体可绑定行为，界面控件另核支持范围。',aliases:['click@1'],related:[],fields:[]}
  if(/^(?:(?:物体|模型|画面|桌面|场景|投影|透视|屏幕|图像)?(?:变形|扭曲|压扁|被压扁|拉伸|被拉伸|畸变|变扁)|比例失调)$/.test(text))
    return {reason:'这是待排查的现象。对照原图和碰撞图，分别检查模型 XYZ 三轴缩放和轴向、画布宽高比、相机投影与裁剪。不要改模型比例来补偿透视。',aliases:[],related:scenes,fields:[framing]}
  if(/^(?:广角(?:镜头)?|视场角|视野角|fov|焦距|调焦|变焦)$/.test(text))
    return {reason:'当前协议没有开放任意视场角 fov 或焦距。可比较现有投影和取景预设，再实测近远目标。',aliases:[],related:text==='变焦'?view:scenes,fields:text==='变焦'?[framing,orbit]:[framing]}
  if(/^(?:俯视|俯瞰|鸟瞰|顶视|正上方|垂直俯视|俯拍|俯视角|俯角|俯仰|俯仰角)(?:图|镜头|视角)?$/.test(text))
    return {reason:'先核对俯仰限制。scene.orbit 的 minPitch、maxPitch 均在 5°–89°，不支持 90° 垂直俯视。',aliases:[],related:view,fields:[orbit]}
  if(/^(?:转动|旋转|转向|旋转角度|角度|转一转)$/.test(text))
    return {reason:'请区分物体旋转、相机转镜与模型部件旋转。旋钮用 control 类别，机身姿态和镜头各自配置。',aliases:[],related:[...bodies,'angle@1',...view,'rotate@1'],fields:[rotation,orbit,control]}
  if(/^(?:(?:物体|物件|物品|模型|对象|刚体|方块|整物|整机|机身|整体|整个物体)?(?:的)?(?:自由|物理|受力)?(?:转动|旋转|自转|姿态|朝向|翻滚|滚动)|(?:转动|旋转)(?:物体|物件|物品|模型|对象|刚体|方块|整物|整机)|(?:physics\.)?(?:rotations|lockrotation))$/.test(text))
    return {reason:'核对物体的物理旋转和姿态判定。',aliases:bodies,related:['angle@1','drag@1'],fields:[rotation,freeTurn]}
  const viewAction=/^(?:可|自由|空白处)?(?:转动|旋转|转|环绕|拖动|拖拽|调整|改变|切换|缩放|拉近|拉远)(?:视角|相机|镜头|场景|画面)$/
  const viewProperty=/^(?:视角|相机|镜头|场景|画面)(?:可)?(?:转动|旋转|环绕|缩放|拉近|拉远|控制|调整|转向|角度)$/
  if(viewAction.test(text)||viewProperty.test(text)||/^(?:转镜(?:头)?|环绕|视角|缩放|放大|缩小|拉近|拉远|zoom|orbit|scene\.orbit|双指(?:缩放|捏合)|(?:鼠标)?滚轮(?:缩放)?)$/.test(text))
    return {reason:'玩家转镜查交互，初始投影与取景查场景。两项独立配置，启用一项不会自动开启另一项。',aliases:view,related:[],fields:[orbit,framing]}
  const projection=/^(?:正交|平行|透视|弱透视|自然透视|轻透视|轻微透视|近大远小|远小近大)(?:投影|镜头|视角|相机|效果)?$/
  if(projection.test(text)||/^(?:相机|镜头|取景|构图|取景框|视野|视野范围|投影|投影方式|摄像机|摄影机|固定(?:镜头|视角|相机)|(?:scene\.)?(?:camera|framing(?:\.profile)?)|orthographic|perspective|parallel|natural|mild)$/.test(text))
    return {reason:'在实际场景模板中核对投影和可选取景。未填写 scene.framing 时沿用旧取景。',aliases:scenes,related:[],fields:[framing]}
  if(/^(?:美术|模型布局|美术布局|scene\.art|art)$/.test(text))
    return {reason:'这是场景的美术配置。另查所需的素材与许可。',aliases:scenes,related:[],fields:[art]}
}

export function searchCapabilities(category='*',term=''){
  const rows=capabilities()
  const categories=[...new Set(rows.map(c=>c.category))]
  const valid=category==='*'||categories.includes(category)
  const word=term.trim()
  const topic=valid?topicFor(rows,word,category):undefined
  const found=topic?.gap?[]:lookup(rows,category,word)
  const selected=new Set(found.map(({entry})=>key(entry)))
  const related=[]
  for(const entry of rows){
    const ref=key(entry)
    if(!valid||!word||word.includes('@')||selected.has(ref))continue
    const alias=topic?.aliases.includes(ref)
    const allowed=category==='*'||category===entry.category
    if(allowed&&alias){
      found.push({entry,via:['alias.'+word]})
      continue
    }
    const outside=allowed?[]:match(entry,word)
    if(alias||topic?.related.includes(ref)||!topic&&outside.length){
      related.push({ref,category:entry.category,via:outside.length?outside:['related.'+word],
        reason:topic?.reason??'其他类别中的匹配项',inspect:'author inspect '+ref})
    }
  }
  const results=found.map(({entry,via})=>({
    ...entry, ref:key(entry),via,
    // Ordinary terms and exact ID queries retain their original shape.
    // Only an explicit option search or inspect advertises installed versions.
    ...(topic?.feature&&topic.aliases.includes(key(entry))?mechanicalOptions([key(entry)]):{}),
    installation:'已装配', status:'需验证',
    constraints:hint(entry)?.note??'先核对参数、依赖与同对象冲突，再验证目标实测状态。',
    inspect:'author inspect '+key(entry)
  }))
  const list=command(valid&&category!=='*'?'list '+category:'list')
  const sample=/^[\p{L}\p{N}_.@-]+$/u.test(word||category)?word||category:'取景'
  // A legacy match may precede the installed option's owner. Keep the list
  // order and category boundary, but prefer an inspect that explains it.
  const feature=topic?.feature
  const owner=feature&&results.find(row=>row.features?.[feature]!==undefined)
  const first=owner??results[0]??related[0]
  let reason=topic?.reason??'命中字段见 via，使用限制见 constraints。'
  let next=first?'请查 '+command('inspect '+first.ref)+'，核对依赖、冲突和实际配置。':
    '按类别列举 '+list+'，或换关键词。仍无依据时记录需求、查过的词与替代方案，向维护者反馈缺口。'
  if(!valid){
    reason=word?'未知类别，请核对 categories。':'未识别类别，可能漏写了类别参数。'
    next='按类别查询或用星号查全部类别，例如 '+command('search "*" '+sample)+'。类别见 '+list
  }else if(!word){
    reason='未提供有效关键词，保留无过滤列表。via 为 category 表示列举，不能据此认定命中。'
    next='列举用 '+list+'。按词查找请同时给出类别和关键词，例如 '+command('search scene 取景')
  }else if(!results.length&&categories.includes(word)){
    reason='关键词是类别名，可直接列举该类别。'
    next=command('list '+word)
  }else if(!results.length&&(!topic||!topic.fields.length)){
    reason=related.length?'当前类别没有匹配，其他类别有相关入口。':'可换用其他关键词或按类别列举。'
    if(related.length)next='请按正确类别查询 '+command('search '+related[0].category+' '+related[0].ref)
  }else if(topic&&first){
    const refs=[...new Set([...results,...related].map(r=>r.ref))]
    const camera=refs.filter(r=>r==='orbit@1'||scene.template.enum.includes(r))
    if(camera.length&&topic.fields.includes(framing))next='请查 '+command('inspect '+camera.join(' '))+'。按实际 scene.template 核对场景。'
    if(topic.fields.includes(rotation))next='查物体用 '+command('search object 物体旋转')+'，查姿态判定用 '+command('search rule angle')+
      (topic.fields.includes(orbit)?'，查镜头用 '+command('search "*" 转镜'):'')+
      (topic.fields.includes(control)?'，查旋钮用 '+command('search control rotate@1'):'')
  }
  if(topic?.gap)next='记录所需操作与可接受的替代方案，向维护者反馈能力缺口。'
  else if(!results.length)reason='“缺失”只表示本次检索未命中。'+reason
  if(valid&&requiresSeparation(word)&&!results.length){
    reason=separationGap
    next='记录玩家需要的分离与装回方式，向维护者报告能力缺口。'
  }
  return {category,term,results,categories,
    check:'author refs 检查完整 Level，再执行双输入自检。组合候选需要核对实际状态和反馈。',
    ...(!results.length&&{status:'缺失'}),reason,related,fieldHints:topic?.fields??[],next}
}

// Same-object descriptor closure. Level validation remains authoritative for
// field-dependent rules, the target set and interactions across objects.
export function inspectCombination(refs:string[], declarations: string[]=[]){
  const rows=capabilities()
  const entries=new Map(rows.map(c=>[key(c),c]))
  const selected=new Set<string>(),issues=new Set<string>()
  function visit(ref:string){
    if(selected.has(ref))return
    const entry=entries.get(ref)
    if(!entry){
      const field=scene.framing.properties.profile.enum.includes(ref)||ref===scene.art.const
      const prefix=field?'':declarations.includes(ref)?'仅登记 ':'缺失 '
      issues.add('E_CAPABILITY '+prefix+ref+'。'+referenceProblem(rows,ref))
      return
    }
    selected.add(ref)
    if(!entry.license||!entry.source)issues.add('E_LICENSE 缺授权信息 '+ref)
    for(const dep of entry.requires)visit(dep)
  }
  if(!refs.length)issues.add('E_REQUIRED 需给出 ID@主版本')
  for(const ref of refs)visit(ref)
  for(const ref of selected){
    const entry=entries.get(ref)!
    for(const conflict of entry.conflicts)if(selected.has(conflict))
      issues.add('E_CONFLICT '+[ref,conflict].sort().join(' 与 '))
  }
  const constraints=[...selected].flatMap(ref=>guide[ref]?[guide[ref].note]:[])
  if(rows.some(c=>selected.has(key(c))&&isScene(c)))constraints.push(gravity)
  if(rows.some(c=>selected.has(key(c))&&c.category==='object'))constraints.push(rotation,freeTurn,collision)
  if(selected.has('drag@1'))constraints.push(push,lift,drop)
  if(selected.has('press@1')&&selected.has('toggle@1'))
    constraints.push('分配到不同部件时两者可以共存。同一部件只能有一个控件。需要按下回弹并切换状态时，用 press 的 activate 事件经 link 翻转 flag。')
  if(installedSignalCapabilities.some(ref=>selected.has(ref)))
    constraints.push('信号 ID、机身对象 ID 和控件 ID 分字段引用，不能用点拼路径。执行 author refs 并组合布局以核对来源、单位和绑定。')
  // An implicit pointer dependency must not advertise camera replay on every control.
  const options=mechanicalOptions(refs.filter(ref=>selected.has(ref)))
  for(const name of featureNames)if(options.features?.[name])constraints.push(mechanicalGuide[name].path+'。'+optionHint(name))
  return {refs,closure:[...selected],...options,issues:[...issues],status:issues.size?'受限':'需验证',constraints,
    next:'同对象检查才合并行为。依赖清单不自动补全配置。请用 author refs 检验实际引用与跨字段前提。'}
}

// A planning aid. Never issues tasks, authorizes a package or changes a Level.
export function assessDesign(value:unknown){
  const text=(v:unknown):v is string=>typeof v==='string'&&v.trim().length>0
  function fields(o:unknown,keys:string[],at:string):asserts o is Record<string,unknown>{
    if(!o||typeof o!=='object'||Array.isArray(o))
      throw new ContractError('Capability',at,'E_DESIGN','需要设计记录')
    for(const k of keys)if(!text((o as Record<string,unknown>)[k]))
      throw new ContractError('Capability',at+'/'+k,'E_DESIGN','需要非空说明')
  }
  function strings(v:unknown,at:string):asserts v is string[]{
    if(!Array.isArray(v))throw new ContractError('Capability',at,'E_DESIGN','需要说明列表')
    for(const [i,s] of v.entries())if(!text(s))throw new ContractError('Capability',at+'/'+i,'E_DESIGN','需要非空说明')
  }
  fields(value,['task','key','catalog','challenge','controls','recovery','observation'],'')
  strings(value.questions,'/questions')
  if(!Array.isArray(value.goals)||!value.goals.length)
    throw new ContractError('Capability','/goals','E_DESIGN','至少一项目标')
  const issues=[...value.questions]
  for(const field of ['budget','permission']){
    if(value[field]!==undefined&&typeof value[field]!=='string')
      throw new ContractError('Capability','/'+field,'E_DESIGN','需要文字声明')
  }
  if(value.budget!=='within')issues.push('预算需核定')
  if(value.permission!=='verified')issues.push('权限需核定')
  const seen=new Set<string>()
  let category='A'
  const gaps:{path:string,reason:string}[]=[]
  function gap(path:string){
    gaps.push({path,reason:separationGap})
    issues.push(path+' '+separationGap)
    category='C'
  }
  for(const key of ['task','controls'])if(requiresSeparation(value[key] as string))gap('/'+key)
  const goals=value.goals.map((goal:unknown,i:number)=>{
    const at='/goals/'+i
    fields(goal,['id','requirement','scope','basis','positive','negative','measure','feedback'],at)
    const {id,scope,refs}=goal
    if(!text(id)||seen.has(id))throw new ContractError('Capability',at+'/id','E_DESIGN','编号重复')
    seen.add(id)
    strings(refs,at+'/refs')
    if(requiresSeparation(goal.requirement as string)||refs.some(r=>/^(?:detach|attach)@/i.test(r)))gap(at)
    if(scope==='core')category='C'
    else if(scope==='extension'){if(category!=='C')category='B'}
    else if(scope!=='data')throw new ContractError('Capability',at+'/scope','E_DESIGN','data | extension | core')
    if(!refs.length&&scope==='data')issues.push(id+' 缺能力依据')
    // Objects in the same task may legally use conflicting gestures separately.
    for(const [j,ref] of refs.entries())for(const issue of inspectCombination([ref]).issues)
      issues.push(id+' '+at+'/refs/'+j+' '+issue+'。选型理由写入本目标的 basis。')
    return {id,scope,refs}
  })
  const advice=category==='C'?'停止并报告核心变更':category==='B'?(typeof __AUTHOR_KIT__!=='undefined'&&__AUTHOR_KIT__?'记录能力缺口，向维护者反馈':'提交基座组另审通用扩展'):
    issues.length?'先澄清或补证':(typeof __AUTHOR_KIT__!=='undefined'&&__AUTHOR_KIT__?'可开始数据制关，交付前完成画面检查和双端自测':'纯数据候选，仍需集成者核定')
  return {task:value.task,key:value.key,catalog:value.catalog,goals,...(gaps.length?{gaps}:{}),
    proposal:category==='A'&&issues.length?'待核定':category,issues,
    advice:advice+'。仅核对设计声明与能力引用，实际预算、许可、画面和操作仍须另验。'}
}

type Asset={id:string,source:string,license:string,proof:string,bytes:number,size:number[],center:number[],
  units:string,suggestedCollider:string,tags:string[],roles:string[],sha256:string}

export function searchAssets(rows:Asset[],term:string){
  const text=term.trim().toLowerCase()
  const matches=rows.filter(a=>text&&[a.id,...a.tags,...a.roles].some(v=>v.toLowerCase().includes(text)))
  const authorized=matches.filter(permittedSource)
  return {term,matched:matches.length,restricted:matches.length-authorized.length,
    status:authorized.length?'需验证':matches.length?'受限':'缺失',
    axes:'glTF，Y 向上。size 和 center 按本地 XYZ，center 相对原点。应用缩放和枢轴后复测碰撞。',
    results:authorized.slice(0,12).map(({id,source,license,bytes,size,center,units,suggestedCollider,sha256})=>
      ({id,source,license,bytes,size,center,units,suggestedCollider,sha256})),
    next:'仅列前 12 件。按标签细查，再用 choose 核实预算与模型摘要。素材不提供行为。'}
}
