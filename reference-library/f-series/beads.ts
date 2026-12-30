import type {Sim} from '../../workshop/engine/world'

export const recipe=['蓝','金','红','蓝','金','白']
export const chutes=[
  {label:'左匣',prefix:'left',ids:['blueL','red'],colors:['蓝','红']},
  {label:'中匣',prefix:'mid',ids:['blueM','white'],colors:['蓝','白']},
  {label:'右匣',prefix:'right',ids:['gold1','gold2'],colors:['金','金']}
]

const speed=(p:{x:number,y:number,z:number})=>Math.hypot(p.x,p.y,p.z)
type Item=Sim['items'][number]

// A gate disappears on click. A bead is credited only after it reaches its
// physical layer. No queued click, fixed travel time or prescribed ID sequence.
export function dispenser(sim:Sim){
  const items=new Map(sim.items.map(o=>[o.s.id,o]))
  const columns=chutes.map(c=>c.ids.map((id,i)=>({
    gate:items.get(c.prefix+(i+1))!,ball:items.get(id)!,color:c.colors[i]
  })))
  const rows=columns.flat()
  const next=(i:number)=>columns[i].find(p=>p.gate.alive)
  const levels:string[]=[]
  let dropped=0,stable=0,last=0,warn='',until=0
  function reason(){
    const wrong=levels.findIndex((c,i)=>recipe[i]!==c)
    if(wrong>=0)return '第 '+(wrong+1)+' 层需要'+recipe[wrong]+'珠，落下的是'+levels[wrong]+'珠'
    const want=recipe[levels.length]
    if(want&&!columns.some((_,i)=>next(i)?.color===want)){
      const column=columns.findIndex(col=>col.some(r=>r.gate.alive&&r.color===want))
      if(column>=0)return want+'珠被'+chutes[column].label+'的'+next(column)?.color+'珠挡住了'
    }
    return ''
  }
  const busy=()=>dropped>levels.length
  function click(item:Item){
    const row=rows.find(p=>p.gate===item)
    if(!row||sim.hold.events||!item.alive||reason())return false
    if(busy()||!columns.some((_,i)=>next(i)===row)){
      warn=busy()?'等上一颗落稳':'从同一匣的下层开始'
      until=sim.tick+56
      return false
    }
    if(!sim.click(item))return false
    warn='';stable=0;last=sim.tick;dropped++
    return true
  }
  function tick(){
    if(!dropped)return
    const released=rows.filter(r=>!r.gate.alive)
      .sort((a,b)=>a.ball.body.translation().y-b.ball.body.translation().y)
    const ok=released.length===dropped&&released.every(({ball},i)=>{
      const p=ball.body.translation()
      return ball.alive&&Math.hypot(p.x,p.y-(.18+i*.36),p.z)<=.07&&
        speed(ball.body.linvel())<=.06&&speed(ball.body.angvel())<=.45
    })
    stable=ok?stable+1:0
    if(!ok)levels.length=Math.min(levels.length,dropped-1)
    // Feedback and permission for the next choice only. The workshop checks
    // all six layers for its full hold duration and owns the sole win event.
    if(stable===8)levels.splice(0,levels.length,...released.map(p=>p.color))
  }
  return {tick,click,next,levels,reason,busy,columns,
    get stuck(){return busy()&&sim.tick-last>300},
    get warning(){return sim.tick<until?warn:''},
    get count(){return dropped}}
}
export type Dispenser=ReturnType<typeof dispenser>
