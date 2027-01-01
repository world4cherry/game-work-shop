import {crc32,deflateSync,inflateSync} from 'node:zlib'

// The author may reduce *data maps* in the registered GLB profile. Never
// resample a colour map in gamma space or silently drop an alpha channel.
const signature=Buffer.from([137,80,78,71,13,10,26,10])
function invalid(detail:string):never {throw Error('E_TEXTURE '+detail)}
const size=(width:number,height:number)=>{
  if(!width||!height||width>8192||height>8192||width*height>16_777_216)invalid('dimensions')
  return {width,height}
}
export function textureInfo(bytes:Buffer,mime:string){
  if(mime==='image/png'&&bytes.length>=33&&bytes.subarray(0,8).equals(signature)&&
     bytes.readUInt32BE(8)===13&&bytes.toString('ascii',12,16)==='IHDR'){
    return size(bytes.readUInt32BE(16),bytes.readUInt32BE(20))
  }
  if(mime==='image/jpeg'&&bytes.length>10&&bytes.readUInt16BE(0)===0xffd8){
    for(let at=2;at+9<bytes.length;){
      if(bytes[at++]!==255)break
      while(bytes[at]===255)at++
      const marker=bytes[at++],length=bytes.readUInt16BE(at)
      if(length<2||at+length>bytes.length||marker===0xda)break
      if([0xc0,0xc1,0xc2].includes(marker)&&length>=8)
        return size(bytes.readUInt16BE(at+5),bytes.readUInt16BE(at+3))
      at+=length
    }
  }
  return invalid('expected embedded PNG or JPEG')
}
function chunk(name:string,data:Buffer){
  const b=Buffer.alloc(data.length+12)
  b.writeUInt32BE(data.length)
  b.write(name,4,'ascii')
  data.copy(b,8)
  b.writeUInt32BE(crc32(b.subarray(4,-4)),b.length-4)
  return b
}
function paeth(a:number,b:number,c:number){
  const da=Math.abs(b-c),db=Math.abs(a-c),dc=Math.abs(a+b-2*c)
  return da<=db&&da<=dc?a:db<=dc?b:c
}

// PNG 8-bit RGB/RGBA, non-interlaced. Limit inflated output before
// allocating it. Use integer box averages for exact power-of-two scales.
export function reduceMap(input:Buffer,normal:boolean,limit:number){
  const {width,height}=textureInfo(input,'image/png')
  if(Math.max(width,height)<=limit)return input
  const header=Buffer.from(input.subarray(16,29))
  if(header[8]!==8||![2,6].includes(header[9])||header[10]||header[11]||header[12])
    invalid('unsupported PNG profile')
  const idat:Buffer[]=[]
  let ended=false
  for(let pos=8;pos<input.length;){
    if(pos+12>input.length||ended)invalid('chunk')
    const n=input.readUInt32BE(pos),end=pos+8+n
    if(end+4>input.length||crc32(input.subarray(pos+4,end))!==input.readUInt32BE(end))invalid('CRC')
    const type=input.toString('ascii',pos+4,pos+8)
    if(type==='IDAT')idat.push(input.subarray(pos+8,end))
    else if(type==='IEND'&&!n)ended=true
    else if(!(pos===8&&type==='IHDR')&&!['pHYs','eXIf','oFFs','tEXt','iTXt','tIME'].includes(type))
      invalid('unhandled PNG chunk '+type)
    pos=end+4
  }
  if(!ended||!idat.length)invalid('truncated PNG')
  const channels=header[9]===2?3:4,span=1+channels*width
  const raw=inflateSync(Buffer.concat(idat),{maxOutputLength:span*height})
  if(raw.length!==span*height)invalid('row size')
  for(let start=0;start<raw.length;start+=span){
    const kind=raw[start]
    if(kind===0)continue
    if(kind>4)invalid('filter')
    for(let i=start+1;i<start+span;i++){
      const a=i>start+channels?raw[i-channels]:0,b=start?raw[i-span]:0
      const c=i>start+channels&&start?raw[i-span-channels]:0
      raw[i]+=kind===1?a:kind===2?b:kind===3?(a+b)>>1:paeth(a,b,c)
    }
  }
  const factor=2**Math.ceil(Math.log2(Math.max(width,height)/limit))
  if(!Number.isInteger(factor)||width%factor||height%factor)invalid('expected divisible data map')
  const w=width/factor,h=height/factor,stride=w*channels+1,area=factor*factor
  const small=Buffer.alloc(h*stride)
  for(let y=0;y<h;y++){
    const row=y*stride
    for(let x=0;x<w;x++){
      const out=row+1+x*channels
      for(let k=0;k<channels;k++){
        let sum=0
        for(let dy=0;dy<factor;dy++){
          let i=(y*factor+dy)*span+1+x*factor*channels+k
          for(let dx=0;dx<factor;dx++,i+=channels)sum+=raw[i]
        }
        small[out+k]=Math.round(sum/area)
      }
      if(normal){
        const x=small[out]*2-255,y=small[out+1]*2-255,z=small[out+2]*2-255
        const length=Math.sqrt(x*x+y*y+z*z)
        if(length>0)for(let c=0;c<3;c++)small[out+c]=Math.round(127.5*(1+(2*small[out+c]-255)/length))
      }
    }
    // Apply Sub from right to left, leaving the previous pixel unfiltered.
    small[row]=1
    for(let i=row+stride-1;i>row+channels;i--)small[i]-=small[i-channels]
  }
  header.writeUInt32BE(w)
  header.writeUInt32BE(h,4)
  return Buffer.concat([signature,chunk('IHDR',header),chunk('IDAT',deflateSync(small,{level:6})),chunk('IEND',Buffer.alloc(0))])
}
