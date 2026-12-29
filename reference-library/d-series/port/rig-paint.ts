import * as T from 'three'
import type {Rect} from './rig-geometry'

type Brush=CanvasRenderingContext2D
const ink='#152637', paper='#fff9df', yellow='#ffbb23'

function paint() {
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=1024
  const c=canvas.getContext('2d')!
  c.fillStyle='white'
  c.fillRect(0,0,1024,1024)
  return c
}

function finish(c:Brush) {
  const map=new T.CanvasTexture(c.canvas)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=4
  return new T.MeshStandardMaterial({map,vertexColors:true,roughness:.69,metalness:.25})
}

function print(c:Brush,text:string,x:number,y:number,w:number,h:number,color=paper) {
  c.save()
  c.translate(x,y)
  c.fillStyle=color
  c.font='900 100px "Arial Black", Arial, sans-serif'
  const bounds=c.measureText(text)
  c.scale(w/bounds.width,h/(bounds.actualBoundingBoxAscent+bounds.actualBoundingBoxDescent))
  c.fillText(text,0,bounds.actualBoundingBoxAscent)
  c.restore()
}

function field(c:Brush,[x,y,w,h]:Rect,color:string) {
  c.fillStyle=color
  c.fillRect(x-3,y-3,w+6,h+6)
}

// Fading, specks, scratches and rust runoff are stable across replays.
function weather(c:Brush,[x,y,w,h]:Rect,seed:number,clean=false) {
  const next=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  c.save()
  c.beginPath()
  c.rect(x,y,w,h)
  c.clip()
  const shade=c.createLinearGradient(0,y,0,y+h)
  shade.addColorStop(0,'#16161665')
  shade.addColorStop(.065,'#efddbf21')
  shade.addColorStop(.72,'#68635508')
  shade.addColorStop(1,'#1b141067')
  c.fillStyle=shade
  c.fillRect(x,y,w,h)
  for(let i=0;i<120;i++){
    const u=x+w*next(),v=y+h*next()**5
    c.fillStyle=i%3?'#451c1025':'#fcf5dc18'
    c.fillRect(u,v,next()*4,next()*h*.32)
    c.fillRect(u,v,next()*7,next()*2.8)
  }
  for(let i=0;i<1950;i++){
    const u=x+next()*w,v=y+next()*h
    c.fillStyle=i%3?'#341f1761':'#fff1cf68'
    c.fillRect(u,v,next()*(i%25===0?16:2.3),next()*1.8)
  }
  if(!clean)for(let i=0;i<150;i++){
    const u=x+next()*w,v=y+(i%2===0?next()**4:1-next()**4)*h
    c.fillStyle=i%3?'#6d391a99':'#49332896'
    c.fillRect(u,v,next()*11,next()*5)
    c.fillStyle='#ebc49750'
    c.fillRect(u,v+3,next()*7,1)
  }
  c.restore()
}

export const side:Rect=[8,508,1000,242], roof:Rect=[8,760,1000,232]
export const door:Rect=[8,8,488,488], rear:Rect=[520,8,488,488]

function risingBars(c:Brush,x:number,y:number,w:number,h:number,color:string) {
  c.fillStyle=color
  for(let i=0;i<3;i++) {
    const a=x+w*.26*i
    c.beginPath()
    c.moveTo(a,y+h)
    c.lineTo(a+w*.18,y+h)
    c.lineTo(a+w*.47,y)
    c.lineTo(a+w*.29,y)
    c.fill()
  }
}

export function boxFinish(code:string,color:number) {
  const c=paint()
  const base='#'+new T.Color(color).getHexString()
  const seed=parseInt(code,10)+284
  for(const rect of [side,roof,door,rear])field(c,rect,base)
  // Each digit sits between its two lock rods. Leave room for the cams,
  // centre seals, lower latches and the customs seal on the right door.
  for(let i=0;i<2;i++) {
    const x=8+244*i
    print(c,code[i],x+34,70,176,218)
    print(c,i?'22G1':'EISU  6154'+code,x+49,25,146,19)
    for(const u of [x+26,x+217]){
      c.fillStyle='#11192554'
      c.fillRect(u-4,9,12,485)
    }
  }
  field(c,[65,319,118,45],yellow)
  print(c,'CAUTION',70,322,108,18,ink)
  print(c,'2.6 m   8\'6"',74,347,99,12,ink)
  field(c,[65,421,125,45],'#bbc3ba')
  print(c,'CSC APPROVED',69,424,116,10,ink)
  for(let i=0;i<5;i++){
    c.fillStyle=ink
    c.fillRect(71,439+5*i,108-i*3,1.2)
  }
  for(const [i,t] of ['MAX. GR.   30 480 KG','TARE           2 220 KG','NET           28 260 KG','CU. CAP.       33.2 M³'].entries()){
    print(c,t,300,312+i*17,150,12)
  }
  print(c,'EISU  6154'+code,299,436,157,20)
  risingBars(c,574,50,104,62,paper)
  print(c,'INTERMODAL',691,68,245,41)
  print(c,code,570,155,375,250)
  print(c,'22G1',862,449,92,22)
  risingBars(c,108,72+508,121,75,paper)
  print(c,'INTERMODAL',253,88+508,344,45)
  print(c,'INTERNATIONAL  FREIGHT',257,146+508,198,10)
  print(c,code,693,560,218,145)
  print(c,'EISU  6154'+code,865,523,110,13)
  // On the roof, the long texture axis runs along -Z.
  c.save()
  c.translate(241,876)
  c.rotate(Math.PI/2)
  print(c,code,-56,-98,112,196)
  c.restore()
  print(c,'EISU  6154'+code,550,855,295,41)
  for(const [i,rect] of [side,roof,door,rear].entries())weather(c,rect,seed+i)
  return finish(c)
}

export const enamel:Rect=[8,8,480,488], chevrons:Rect=[512,8,504,176]
export const craneId:Rect=[512,198,504,120], rating:Rect=[512,328,504,132]
export const vent:Rect=[8,520,1008,224], glass:Rect=[8,760,480,232]

export function machineryFinish() {
  const c=paint()
  field(c,chevrons,yellow)
  c.save()
  c.beginPath()
  c.rect(...chevrons)
  c.clip()
  for(let i=-2;i<6;i++)risingBars(c,512+i*312,5,400,182,ink)
  c.restore()
  field(c,craneId,ink)
  risingBars(c,535,226,103,61,yellow)
  print(c,'RMG   03',660,221,328,73)
  field(c,rating,yellow)
  print(c,'SWL  40 t',531,352,465,82,ink)
  field(c,vent,'#293338')
  for(let i=0;i<13;i++){
    c.fillStyle='#768181'
    c.fillRect(14,524+i*17,996,6)
    c.fillStyle='#131b1e'
    c.fillRect(14,530+i*17,996,8)
  }
  const glazing=c.createLinearGradient(0,760,0,992)
  glazing.addColorStop(0,'#203746')
  glazing.addColorStop(.16,'#7694a4')
  glazing.addColorStop(.63,'#365468')
  glazing.addColorStop(.66,'#2a4553')
  glazing.addColorStop(1,'#132737')
  c.fillStyle=glazing
  c.fillRect(...glass)
  c.fillStyle='#ecfeff1c'
  c.beginPath()
  c.moveTo(160,760)
  c.lineTo(251,760)
  c.lineTo(94,992)
  c.lineTo(8,992)
  c.fill()
  for(const [i,rect] of [enamel,chevrons,craneId,rating,vent].entries())weather(c,rect,391+i,true)
  return finish(c)
}
