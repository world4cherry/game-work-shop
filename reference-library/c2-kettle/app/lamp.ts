import * as T from 'three'

// kettle-x01@1 的红窗属于壶身，和开关、壶盖的交互区域无关。
// 只改本实例的材质副本。先给固定发光色，逐帧调发光强度，避免被工坊的拾取高亮覆盖。
export function kettleLamp(model: T.Object3D) {
  const materialName = 'm_trans__plastic__kettle_x01'
  const lenses: T.MeshStandardMaterial[] = []
  model.traverse(node => {
    if (!(node instanceof T.Mesh)) return
    for (const material of [node.material].flat()) {
      if (material.name === materialName && material instanceof T.MeshStandardMaterial) lenses.push(material)
    }
  })
  if (lenses.length !== 1) throw Error('壶身红窗材质与样例不匹配，请检查模型版本')
  const lens = lenses[0]
  lens.emissive.setHex(0xff0301)
  const light = new T.PointLight(0xff2405, 0, .26, 2)
  light.position.set(.0675, .009, -.0003)
  model.add(light)
  let last: boolean | undefined
  function setPower(on: boolean) {
    if (on === last) return
    last = on
    lens.color.setScalar(on ? .36 : .088)
    lens.emissiveIntensity = on ? .97 : 0
    light.intensity = on ? .022 : 0
  }
  setPower(false)
  return setPower
}
