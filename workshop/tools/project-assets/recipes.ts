// Keys are immutable processing versions. Declarations are shared by the
// offline join and both author tools, never selected from a model's name.
const recipes={
  'png-data-2048-v1':{
    module:'project-reducer.mjs',
    summary:'仅将法线、粗糙度与各向异性数据贴图缩至 2048，近看细纹会减弱。',
    changes:'保留原始几何、材质与节点。将法线、粗糙度及各向异性数据贴图缩至 2048 像素。只展示整物初始姿态。'
  }
}
export function recipeFor(key:string){
  if(!Object.hasOwn(recipes,key))throw Error('E_RECIPE 未核定的减量方法 '+key)
  return recipes[key as keyof typeof recipes]
}
