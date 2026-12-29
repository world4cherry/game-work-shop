import type { CaseID } from './scene'
const paths:Record<string,string> = {
 home:'M3 10 12 3l9 7v10H15v-6H9v6H3Z',
 arrow:'M4 12h16m-6-6 6 6-6 6',
 check:'m4 12 5 5L20 6',
 reset:'M4 4v6h6M5 9a8 8 0 1 1 .4 7.3',
 orbit:'M5.4 8c-2.1 1-3.4 2.5-3.4 4 0 3 4.5 5.5 10 5.5S22 15 22 12c0-1.5-1.3-3-3.4-4M3 4.5 6 8l-4 2M9.5 12c0-6 1-10 2.5-10s2.5 4 2.5 10-1 10-2.5 10c-.6 0-1.1-.7-1.5-1.9',
 help:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM9 9a3 3 0 1 1 5 2.2c-1.4 1-2 1.5-2 2.8m0 3v.2',
 close:'M6 6l12 12M18 6 6 18',
 sound:'M3 9h4l5-4v14l-5-4H3ZM16 8q4 4 0 8m3-11q7 7 0 14',
 muted:'M3 9h4l5-4v14l-5-4H3Zm13 1 5 5m0-5-5 5',
 play:'M6 3l14 9L6 21Z',
 pause:'M6 4v16M17 4v16',
 eject:'M4 15 12 5l8 10ZM4 19h16',
 dot:'M19 12a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z',
 stop:'M5 5h14v14H5z',
 rew:'M12 5 3 12l9 7ZM21 5l-9 7 9 7Z',
 ff:'m3 5 9 7-9 7Zm9 0 9 7-9 7Z',
 mic:'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0Zm-4 6a7 7 0 0 0 14 0M12 18v4m-4 0h8',
 radio:'M2 9h20v12H2zM3 9l16-6M9 15a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm3-2h7m-7 4h6',
 tape:'M2 5h20v14H2zM7 9a2 2 0 1 1-.01 0M17 9a2 2 0 1 1-.01 0M7 13h10M6 19l1-3h10l1 3',
 focus:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6m12-3a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
 bulb:'M10 21h4m-5-4c0-3-4-3-4-8a7 7 0 1 1 14 0c0 5-4 5-4 8Z'
}
export function icon(id:string){
  return '<svg aria-hidden="true" viewBox="0 0 24 24" class="icon ico-'+id+'" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round" fill="none"><path d="'+paths[id]+'"/></svg>'
}
export const mark='<svg class="logo" viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" rx="12" fill="#204f45"/><path d="M9 14h22M9 26h22" stroke="white" stroke-width="2.4" stroke-linecap="round"/><circle cx="17" cy="14" r="5" fill="#ffc578" stroke="#204f45" stroke-width="1.6"/><circle cx="24" cy="26" r="5" fill="#8cd4be" stroke="#204f45" stroke-width="1.6"/></svg>'
export const list: CaseID[]=['c1','c2','c3']
export const cards = {
  c1:{title:'双泵配方',tag:'按压与回弹',summary:'高瓶两次，矮瓶一次。',intro:'按高粉瓶两次、矮青瓶一次，等泵头弹回。',success:'取样完成',final:'两只泵头都已回位，配方刚刚好。',tips:['从黑色泵头起手，轻点或按住往下拖，松手计一次。','同一只泵要等它弹回再按。两瓶的顺序可以互换。','按住不放不会连续取样。向侧面移出泵头后松手可取消。']},
  c2:{title:'合盖再通电',tag:'开合与互锁',summary:'合好壶盖，点亮底座红灯。',intro:'拖动壶盖合严，松手后点一下手柄上的黑色开关。',success:'红灯亮了',final:'合盖、松手、通电。现在可以近看底座的红灯。',tips:['拖住壶盖外缘沿弧线合上，试着向壶嘴方向画弧。','松手合严后，换到手柄特写，再点顶部开关。','稳住 0.6 秒即可。通电时壶盖锁住，断电会解锁。']},
  c3:{title:'给电台的声音来信',tag:'收听与录音',summary:'听预告、找电台，给明天留句话。',intro:'从一盘预告带开始，找到电台，再录下你的回答。',success:'声音来信已回听',final:'',tips:['拉开磁带仓的上框，点桌上橙色预告带，合好仓门，按播放。','在「音源」近景按住 FUNCTION 拨片，拨到 RADIO 再松手。也可直接点面板上的音源。','抬天线，转动右边的调谐旋钮。面板微调同样会带动模型。','听完问题，切回 TAPE。按播放可以从原带位继续。换上绿色带，按红圈选择录音或示例。录音时先按停止才能切换音源。','按停止，再按倒带。回到开头后播放。只有你同意后才请求麦克风，留言仅保存在本局。']}
}
export const el=<T extends HTMLElement=HTMLElement>(q:string)=>document.querySelector<T>(q)!
export function put(q:string,text:string) {
  const n=el(q)
  if(n.textContent!==text)n.textContent=text
}
export function setPressed(node:HTMLElement,on:boolean){
  if(node.getAttribute('aria-pressed')!==String(on))node.setAttribute('aria-pressed',String(on))
}
export const button=(id:string,name:string,img:string)=>'<button id="'+id+'" class="tool" aria-label="'+name+'" title="'+name+'">'+icon(img)+'</button>'
export function brand(){return '<a href="#" class="brand">'+mark+'小小物境</a>'}

// Chromium can omit the first synthetic click immediately after a pinch.
// Identify a single stationary tap on the same button. Keep native scroll,
// cancellation, mouse and keyboard activation, and never count a tap twice.
export function cameraAction(button:HTMLElement,signal:AbortSignal,run:()=>void){
  let touch:{id:number,x:number,y:number}|undefined
  let lastTap=-Infinity
  button.addEventListener('pointerdown',e=>{
    touch=e.pointerType==='touch'&&e.isPrimary?{id:e.pointerId,x:e.clientX,y:e.clientY}:undefined
  },{signal})
  button.addEventListener('pointercancel',()=>{touch=undefined},{signal})
  button.addEventListener('pointerup',e=>{
    const start=touch
    touch=undefined
    if(!start||start.id!==e.pointerId||Math.hypot(e.clientX-start.x,e.clientY-start.y)>9)return
    if(!button.contains(document.elementFromPoint(e.clientX,e.clientY)))return
    lastTap=e.timeStamp
    run()
  },{signal})
  button.addEventListener('click',e=>{
    if(e.detail&&e.timeStamp-lastTap<650&&(!('pointerType' in e)||e.pointerType!=='mouse'))return
    run()
  },{signal})
}
