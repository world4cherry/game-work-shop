// Offline re-extraction from the six reviewed GLBs. No short-name splitting:
// identify nodes by their full path in the selected scene, compare to the pinned
// descriptor before release. These hints are not gameplay actions.
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {partModel} from './part-glb'
type Point=[number,number,number]
type Probe=[Point,Point]
const front:Point=[0,0,1],top:Point=[0,1,0]
const selected:Record<string,Record<string,Probe|null>>={
  'cozy-home/spray-bottle@1':{'spray-bottle_trigger':[[0,-.042,0],front]},
  'cozy-home/doorbell@1':{doorbell_push_1:[[0,0,0],front],doorbell_push_2:[[0,0,0],front]},
  'cozy-bathroom/pump-bottle@1':{'pump-bottle_press':[[0,.02,.002],top]},
  'cozy-home/oven@1':{oven_door:[[0,.535,.01],front],oven_window_glass:null,oven_drawer:[[0,.07,0],front]},
  'cozy-home/thermostat@1':{thermostat_dial:[[.037,0,.015],front]},
  'nvidia-simready/appliance-radio-old-a01@1':{
    button1:[[0,0,0],[0,1,1]], button2:[[0,0,0],[0,1,1]],button3:[[0,0,0],[0,1,1]],
    button4:[[0,0,0],[0,1,1]], button5:[[0,0,0],[0,1,1]],button6:[[0,0,0],[0,1,1]],
    knob1:[[.003,0,0],top],knob2:[[.005,0,0],top],knob3:[[.004,0,0],top],
    knob4:[[.004,0,0],top],knob5:[[.004,0,0],top],knob6:[[.009,0,0],top],
    antenna:[[-.17,0,0],[0,1,-2]],switch1:[[0,.015,0],top],switch2:[[0,.015,0],top],
    switch3:[[0,.015,0],top],handle:[[0,-.087,-.054],[0,0,-1]],
    door:[[0,.07,0],front],screen:null,monitor:null,manipulator:null
  }
}

export function extractObservations(catalog:string){
  const rows=JSON.parse(readFileSync(join(catalog,'assets.json'),'utf8')).assets
  return Object.entries(selected).map(([id,probes])=>{
    const {sha256,source,proof,license,inputHash,bytes,version,conversion}=rows.find((r:{id:string})=>r.id===id)
    const {nodes,hit}=partModel(readFileSync(join(catalog,'objects',sha256+'.glb')),sha256)
    const parts=Object.entries(probes).map(([name,probe])=>{
      const matches=nodes.filter(n=>n.name===name)
      if(matches.length!==1)throw Error('E_PART_NODE '+name)
      const {path,offset,extras}=matches[0]
      const point=probe&&hit(path,...probe)
      if(probe&&!point)throw Error('E_PART_OCCLUDED '+name)
      const anchor=probe&&point?{point:point.map(v=>Number(v.toFixed(9))),eye:probe[1]}:null
      return {name,path,offset,anchor,...(extras?{extras}:{})}
    })
    return {id,version,sha256,inputHash,license,source,proof,conversion,bytes,parts}
  })
}
