import type { Key } from './models'

export const el=<T extends HTMLElement=HTMLElement>(q:string)=>document.querySelector<T>(q)!
export const put=(selector:string,line:string)=>{
  const node=el(selector)
  if(node.textContent!==line)node.textContent=line
}
const drawings={
  cube:'<path d="M12 2 21 7v10l-9 5-9-5V7L12 2ZM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5v4"/>',
  arrow:'<path d="M4 12h16m-6-6 6 6-6 6"/>',
  back:'<path d="M4 12h16M10 6l-6 6 6 6"/>',
  undo:'<path d="m9 5-5 5 5 5M4 10h10a6 6 0 0 1 0 12" transform="translate(0,-1)"/>',
  reset:'<path d="M4 10a8.4 8.4 0 1 1 1.2 7.5M4 4v6h6"/>',
  close:'<path d="m5 5 14 14M5 19 19 5"/>',
  help:'<circle cx="12" cy="12" r="9"/><path d="M9.2 9a2.8 2.8 0 1 1 4 2.6c-1 .5-1.2 1.2-1.2 2.2M12 17h.01"/>',
  focus:'<path d="M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5"/><circle cx="12" cy="12" r="3.5"/>',
  mute:'<path d="M11 4 6 9H3v6h3l5 5zM16 10l5 5m0-5-5 5"/>',
  sound:'<path d="M11 4 6 9H3v6h3l5 5zM15 9q3 3 0 6m3-9q6 6 0 12"/>',
  plus:'<path d="M5 12h14M12 5v14"/>',minus:'<path d="M5 12h14"/>',
  orbit:'<ellipse cx="12" cy="12" rx="10" ry="5" transform="rotate(-24 12 12)"/><circle cx="12" cy="12" r="2"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  pan:'<path d="M12 3v18M3 12h18M9 6l3-3 3 3m-6 12 3 3 3-3M6 9l-3 3 3 3m12-6 3 3-3 3"/>',
  hint:'<path d="M8.5 16c0-3-3.1-3-3.1-7.3A6.6 6.6 0 1 1 18.6 9c0 3.5-3.1 4-3.1 7H8.5ZM9 19h6m-5 3h4"/>',
  tune:'<path d="M4 6h5m4 0h7M4 12h10m4 0h2M4 18h2m4 0h10"/><circle cx="11" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>',
  bread:'<path d="M6 20a1.5 1.5 0 0 1-1.5-1.5V11C.5 6 5 3 12 3s11.5 3 7.5 8v7.5A1.5 1.5 0 0 1 18 20H6ZM9 9h.1m5 1h.1M11 14h.1"/>',
  radio:'<rect x="3" y="8" width="18" height="13" rx="2"/><path d="m5 8 13-5m-5 10h5m-5 3h3"/><circle cx="8" cy="14.5" r="2.5"/>'
}
export function icon(name:keyof typeof drawings) {
  return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+drawings[name]+'</svg>'
}
export function button(id:string,label:string,symbol:keyof typeof drawings) {
  return '<button class="tool" type="button" id="'+id+'" aria-label="'+label+'" title="'+label+'">'+icon(symbol)+'</button>'
}
export const brand='<a class="brand" href="#" aria-label="小小物境，返回选关"><i>'+icon('cube')+'</i><span>小小物境</span></a>'

type Card = {name:string;short:string;tag:string;icon:keyof typeof drawings;brief:string;intro:string;success:string;receipt:string;pins:string[];tips:string[]}
export const cards={
  d1:{name:'静夜寻台',short:'寻台',tag:'老街电台',icon:'radio',
    brief:'调到 84.5 MHz，音量 15%–35%。两表合格后松手 1 秒。',
    intro:'转动天线，让老街电台清晰又安静。',
    success:'收听清晰',receipt:'夜间音量刚刚好，已稳定接收老街电台。',
    pins:['tuning','volume','antenna','source'],
    tips:['开局已在 RADIO。点「调频」看特写，按住旋钮外缘沿圆弧扫到 84.5 MHz 附近。音量也沿外缘转动。','在机背沿弧线放低天线，观察本台与串扰。点「近握」放大天线根部。太直容易串台，太低又收不清。静音也能读表，开启声音可以听见模拟杂音。','每次松手后会保留调节值。可以用「精细操作」微调。达到夜间音量，两表都合格，再松开全部控件保持 1 秒。']
  },
  d3:{name:'港口吊装',short:'吊装',tag:'海港货运',icon:'cube',
    brief:'依次把三只集装箱装上平板车。',
    intro:'操作吊机，迎着海风把三只货箱稳稳装车。',
    success:'三车发运完成',receipt:'三只货箱全部发车。',pins:[],
    tips:['按住指定箱子，横拖到吊机下的平板车。按 27、58、04 的顺序装三辆车。','小车急停后箱子会继续摆。看落点条，绿时松手下放。向下拉可缓降减摆，推回去恢复快档。后两车还能逆风微调或等风缓。','点一下也能抓箱。用方向键左右移车、上下调高度，空格起吊或下放。压边可从原处重吊，偏离太远会自动收绳。','装完三车就过关。零返工、20 秒内完成、每车偏差不超过 5 厘米，各得一星。计时从每车首次抓箱到装稳，包含返工，不算卡车离场。']
  },
  d2:{name:'早餐订单',short:'早餐',tag:'烤面包机',icon:'bread',
    brief:'两片吐司，比平时的 3 档再深一档。',
    intro:'拧好档位，压下手柄，等金黄的吐司自己弹起来。',
    success:'早餐做好了',receipt:'两片 4 档吐司，可以上桌了。',
    pins:['dial','lever','cancel'],
    tips:['先看旋钮。按住红点附近的外缘，沿刻度画弧，把红点转到 4。','按住黑色压杆沿槽向下拖，看到松手提示时放开。压杆卡住才开始烤。','烘烤时按 CANCEL 或再向下压到底可以取消。回顶后重新选择档位，再烤一轮。']
  }
} as Record<Key,Card>

// Chromium may omit a synthesized click just after a touch drag on the canvas.
// Accept a stationary tap inside its original DOM control, then discard only
// the matching compatibility click. Canvas gestures and sliders stay native.
export function touchActions() {
  let start:{id:number;x:number;y:number;node:HTMLElement}|undefined
  let tap:{time:number;x:number;y:number}|undefined
  function cancel(){start=undefined}
  document.addEventListener('pointerdown',e=>{
    cancel()
    if(!e.isPrimary||e.pointerType==='mouse'||e.button!==0)return
    const node=(e.target as Element).closest<HTMLElement>('button,a,summary')
    if(node)start={node,id:e.pointerId,x:e.clientX,y:e.clientY}
  },true)
  document.addEventListener('pointermove',e=>{
    if(start?.id===e.pointerId && Math.hypot(start.x-e.clientX,start.y-e.clientY)>9)cancel()
  },true)
  document.addEventListener('pointercancel',cancel,true)
  window.addEventListener('blur',cancel)
  document.addEventListener('pointerup',e=>{
    const first=start
    cancel()
    if(first?.id!==e.pointerId || Math.hypot(first.x-e.clientX,first.y-e.clientY)>9)return
    if(!first.node.contains(document.elementFromPoint(e.clientX,e.clientY)))return
    tap={time:e.timeStamp,x:e.clientX,y:e.clientY}
    first.node.click()
  },true)
  document.addEventListener('click',e=>{
    if(!tap || !e.isTrusted || !e.detail || e.timeStamp-tap.time>650)return
    if(('pointerType' in e && e.pointerType==='mouse')||Math.hypot(tap.x-e.clientX,tap.y-e.clientY)>12)return
    e.preventDefault()
    e.stopImmediatePropagation()
  },true)
}
