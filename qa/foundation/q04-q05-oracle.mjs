// Independent V09/V11 witness. There are no imports from player, controls,
// Three, descriptors or the fixture generator. Coordinates use the P0 GLB
// reference (q=0), meters and degrees. Each parent has one principal rotation.
import assert from 'node:assert/strict'

export const limits={meters:.000001,angleDeg:.001,relativeScale:.000001,projectionPx:.5}
const basis=[[1,0,0],[0,1,0],[0,0,1]]
const add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i])
const mul=(a,k)=>a.map(x=>x*k)
const norm=a=>Math.hypot(...a)
const unit=a=>mul(a,1/norm(a))
const diff=(a,b)=>norm(sub(a,b))
const bell=[0,.18250000476837158,0]
const radio=[-.00000000055879925,.13232105303904973,.002820489564328455]
const fixtures={
  left:[bell,4,2,0],right:[bell,1,2,90],
  spray:[[0,.13539062440395355,0],4.8,1,15],
  case:[[0,.5224999785423279,-.000000007450580596923828],2,1,-14],
  set:[radio,2,1,0]
}
// [source node, role-specific control, translation, axis index, linear sign,
// rest q, anchor in mesh space, optional fixed descendant]
const sources={
  top:['upper','push',[.024,.16099999845,.031249996275],2,-1,0,[0,0,.006500002]],
  bottom:['lower','latch',[.024,.09300000221,.031249996275],2,-1,0,[0,0,.006500002]],
  trigger:['trigger','push',[0,.23600000143,.0273500029],0,0,0,[0,-.042,.013974141]],
  front:['door','swing',[0,.208000004292,.296499967575],0,0,0,[0,.535,.043904658],'glass'],
  key:['button4','push',[.008764009923,.191315278411,.044261828065],1,1,.00045572221279144287,[0,.002111,.002111]],
  a:['knob2','coarse',[-.123225927353,.249873608351,-.011023302563],1,0,0,[.005,.001273369,0]],
  b:['knob6','fine',[.216691061854,.257026106119,-.007394960616],1,0,0,[.009,.00715,0]],
  panel:['door','tray',[-.000000006357354,.072669252753,.053328998387],2,1,0,[0,.07,.014961475],'screen']
}
function spin(p,axis,degrees){
  const t=degrees*Math.PI/180,c=Math.cos(t),s=Math.sin(t)
  const u=(axis+1)%3,v=(axis+2)%3,r=[...p]
  r[u]=c*p[u]-s*p[v]
  r[v]=s*p[u]+c*p[v]
  return r
}
const matrix=(r,t)=>[...basis.flatMap(p=>[...r(p),0]),...t,1]
const column=(m,j)=>m.slice(4*j,4*j+3)
const project=({matrix:m,left,top,width,height},[x,y,z])=>{
  const a=i=>m[i]*x+m[i+4]*y+m[i+8]*z+m[i+12],w=a(3)
  assert(w>0)
  return [left+width*(1+a(0)/w)/2,top+height*(1-a(1)/w)/2]
}
function metrics(m,n,scale){
  assert.equal(m.length,16)
  assert(m.every(Number.isFinite))
  for(const i of [3,7,11,15])assert.equal(m[i],n[i])
  const meters=diff(column(m,3),column(n,3))
  let angleDeg=0,relativeScale=0
  for(let j=0;j<3;j++){
    const actual=column(m,j),predicted=column(n,j)
    relativeScale=Math.max(relativeScale,Math.abs(norm(actual)/scale-1))
    // Angle from chord length is stable near zero and avoids acos rounding.
    angleDeg=Math.max(angleDeg,360/Math.PI*Math.asin(Math.min(1,diff(unit(actual),unit(predicted))/2)))
  }
  return {meters,angleDeg,relativeScale}
}
export function checkPose(snapshot,object,role,q){
  const [center,scale,parentAxis,degrees]=fixtures[object]
  const [id,controlId,origin,axis,sign,rest,anchor,child]=sources[role]
  const row=snapshot.parts[object][role]
  const body=snapshot.objects.find(o=>o.id===object)
  assert.equal(row.partId,id)
  assert.equal(row.controlId,controlId)
  assert(diff(body.rotation,mul(basis[parentAxis],degrees))<=limits.angleDeg)
  const rotate=(v,value)=>spin(v,axis,sign?0:value)
  const local=value=>add(origin,mul(basis[axis],sign*value))
  const parent=p=>mul(spin(p,parentAxis,degrees),scale)
  const world=p=>add(body.position,parent(sub(p,center)))
  const location=local(q),position=world(location)
  const axisInWorld=v=>parent(rotate(v,q))
  const expected={
    localMatrix:matrix(v=>rotate(v,q),location),
    restMatrix:matrix(v=>rotate(v,rest),local(rest)),
    matrix:matrix(axisInWorld,position),pivotWorld:position,
    world:world(add(location,rotate(anchor,q)))
  }
  const checks=['localMatrix','restMatrix','matrix'].map(key=>metrics(row[key],expected[key],key==='matrix'?scale:1))
  if(child){
    // The glazed oven pane is a genuine GLB child. The screen is a flat GLB
    // sibling coupled to the sliding panel by an authored fixed relationship.
    const translation=child==='glass'?position:world([0,0,.00000046193599700927734+q])
    expected.child={id:child,matrix:matrix(axisInWorld,translation)}
    checks.push(metrics(row.descendants[child].matrix,expected.child.matrix,scale))
  }
  const errors={
    meters:Math.max(...checks.map(c=>c.meters),diff(row.pivotWorld,position),diff(row.world,expected.world)),
    relativeScale:Math.max(...checks.map(c=>c.relativeScale)),angleDeg:Math.max(...checks.map(c=>c.angleDeg)),
    projectionPx:diff(row.center,project(snapshot.projection,expected.world))}
  for(const [key,n] of Object.entries(errors))
    assert(n<=limits[key],object+'/'+role+' '+key+' '+n+' at '+q)
  return {object,role,q,expected,errors}
}
