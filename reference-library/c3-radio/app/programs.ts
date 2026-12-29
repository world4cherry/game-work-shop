export const stations = [
  { key:'weather', frequency:78.5, name:'小镇气象台' },
  { key:'story',   frequency:82.3, name:'故事角' },
  { key:'science', frequency:85.0, name:'科学小问题' },
  { key:'letter',  frequency:87.6, name:'声音来信' },
]
export const tracks = Object.fromEntries(['intro','sample', ...stations.map(s=>s.key)]
  .map(key=>[key,'./programs/'+key+'.mp3']))
const captions:Record<string,[number,string][]> = {
  intro:[[0,'欢迎打开这盘预告带。'],[2.72,'今晚的声音来信，在调频 87.6。'],[6.36,'我们不见不散。']],
  weather:[[0,'这里是小镇气象台。'],[2.4,'午后的阵雨已经停了。'],[4.7,'往桥那边看，能看见一道彩虹。']],
  story:[[0,'欢迎来到故事角。'],[2.15,'小熊在树洞里捡到一封信。'],[5.06,'信封上写着，寄给第一片落叶。']],
  science:[[0,'今天的科学小问题。'],[2.2,'为什么先看见闪电，再听见雷声？'],[6.16,'因为光比声音跑得快。']],
  letter:[[0,'调频 87.6，欢迎收听声音来信。'],[4.72,'如果能给明天的自己留一句话，'],[7.56,'你想说些什么？']],
  sample:[[0,'明天的我，记得早点出门。'],[3.24,'去看看第一班轮渡。']],
}
export function caption(track:string,position:number) {
  if(track==='recording')return '正在回听你在本局录下的留言。'
  let text=''
  for(const [from,line] of captions[track]??[])if(position>=from)text=line
  return text
}
const unit=(value:number)=>Math.max(0,Math.min(1,value))
export function reception(frequency:number,angle:number) {
  const station=stations.reduce((a,b)=>Math.abs(frequency-a.frequency)<Math.abs(frequency-b.frequency)?a:b)
  const error=Math.abs(station.frequency-frequency)
  const strength=unit((1.24-error)/1.02)
  const alignment=unit(1-Math.max(0,Math.abs(angle+90)-25)/70)
  const gain=strength*(.12+.88*alignment)
  return { station, gain, noise:1-gain, tuned:error<=.22 && alignment>.8 }
}

// Track actual, continuous playback. A seek crosses no part of the programme.
export class Passage {
  private continuous = false
  private last?:number
  clear(){this.last=undefined;this.continuous=false}
  hear(position:number,start:number,end:number) {
    if(this.last===undefined || position<this.last-.03) this.continuous=position<=start
    this.last=position
    return this.continuous && position>=end
  }
}
