import {DataTexture,DataUtils,EquirectangularReflectionMapping,HalfFloatType,
  LinearFilter,LinearSRGBColorSpace,RGBAFormat} from 'three'

// Metal reflects the light field, not the hemisphere's diffuse contribution.
// A lat-long radiance map gives polished surfaces readable highlights without
// changing the model's materials, the background, shadows or pickable scene.
export function studioLight(){
  const w=256,h=w/2
  const pixels=new Uint16Array(w*h*4)
  const {sin,cos,PI,abs,max,min}=Math
  const step=(x:number)=>min(1,max(0,x))
  // Soft edges in angular space avoid seams at the meridian and poles.
  const box=(d:number,span:number)=>step((span+.075-abs(d))/.15)
  const {toHalfFloat:half}=DataUtils
  for(let row=0;row<h;row++){
    const latitude=PI*((row+.5)/h-.5)
    const y=sin(latitude),r=cos(latitude)
    for(let col=0;col<w;col++){
      const longitude=2*PI*((col+.5)/w-.5)
      // Vertical walls seen from above reflect below the horizon. Keep the
      // bands angularly narrow all the way down, fading at the poles.
      const x=cos(longitude),z=sin(longitude)
      const top=.08+.26*step(y+.98)+.72*step((y-.67)/.25)
      const fade=step((r-.23)/.23)
      const key=box(.58*x+.815*z,.27)*step(-x*6)*fade
      const fill=box(.87*x-.493*z,.16)*step(z*6)*fade
      const edge=box(.38*x+.925*z,.095)*step(x*6)*fade
      const soft=top+2.28*key+1.06*fill+1.65*edge
      const i=4*(row*w+col)
      pixels[i]=half(soft+.16*key)
      pixels[i+1]=half(soft)
      pixels[i+2]=half(soft+.14*fill+.04*y)
      pixels[i+3]=half(1)
    }
  }
  const light=new DataTexture(pixels,w,h,RGBAFormat,HalfFloatType)
  light.mapping=EquirectangularReflectionMapping
  light.colorSpace=LinearSRGBColorSpace
  light.minFilter=light.magFilter=LinearFilter
  light.needsUpdate=true
  return light
}
