import type {Level,Spec,XYZ} from './types'

// Numeric targets for input and fixed-step checks. The first two cross in
// projection but stay at different heights. The third moves across both paths.
export function movingTargets(count=2):Level{
  if(!Number.isInteger(count)||count<1||count>3)throw new RangeError('Expected one to three motion targets')
  function target(index:number,position:XYZ,min:XYZ,max:XYZ,speed:number,lastSpeed:number):Spec{
    return {
      id:'target-'+index,tags:['target'],prefab:'box@1',size:[.42,.24,.28],
      position,physics:{type:'kinematic'},behaviors:[
        {type:'wander',min,max,speed,lastSpeed},
        {type:'click',action:'eliminate'}
      ]
    }
  }
  const objects=[
    target(1,[-3.15,.65,-.5],[1.45,.63,-.52],[3,.67,-.48],.8,2.4),
    target(2,[3.15,1.3,0],[-3,1.28,-.02],[-1.45,1.32,.02],.95,2.1),
    target(3,[0,2,-2.4],[-.55,1.9,1.5],[.55,2.1,2.9],1.2,2.7)
  ].slice(0,count)
  return {
    schemaVersion:1,id:'motion',revision:1,seed:42,
    scene:{title:'运动校准',task:'逐个点选移动目标',template:'studio@1',gravity:[0,-9.81,0],camera:'orthographic'},
    objects,zones:[],winCondition:{type:'eliminated',tag:'target',op:'==',value:count},
    onWin:[{type:'showSuccess'}]
  }
}
