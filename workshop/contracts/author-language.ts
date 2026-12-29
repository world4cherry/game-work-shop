declare const __AUTHOR_KIT__:boolean
export const command=(args:string)=>(typeof __AUTHOR_KIT__!=='undefined'&&__AUTHOR_KIT__?'node tools/level.mjs author ':'author ')+args

// Action aliases are separate from component names. A button is not
// interchangeable with every part that can be pressed.
export const controlVerbs=new Map([
  ['press@1',['按压','按下']],['toggle@1',['切换','拨动']],['rotate@1',['旋转','转动']],
  ['slide@1',['滑动','推拉']],['hinge@1',['开合','铰接','铰链']]
])

export const separationGap='当前未装配 detach 或 attach。真实拆装缺少部件分离、独立刚体转换和安装插槽对准。显隐、消灭与整物拖动都不能证明拆装成功。'
export function requiresSeparation(text:string){
  return text.split(/[。！？；，,;\n]/).some(s=>
    !/(?:不(?:要求|支持|涉及|需要|做|含|用|允许)|无须|无需|禁止|排除|without|no\s+)(?:真实|真|实际|物理)?/i.test(s)&&
    /拆[卸下装解]|卸下|拧下|取下|拔出|装回|重新安装|(?:部件|零件|配件|螺丝|电池|插头).{0,10}(?:分离|取走|取出|装入)|(?:分离|取出|取走|安装)(?:部件|零件|配件|螺丝|电池|插头)|\b(?:detach|attach|unscrew|disassemble|reassemble)\b/i.test(s))
}
