import * as THREE from 'three'

type ToastFrame = {
  depth:number, latched:boolean, returning:boolean, heat:number, dial:number, cycle:number, dt:number
}

// 两片共享一张纹理。用独立种子生成斑驳的外皮、松软切面和带亮边的气孔。
function crumb() {
  const size = 512, data = new Uint8ClampedArray(size * size * 4)
  let seed = 491
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 223 + 39 * random()
    data[i + 3] = 255
  }
  for (let i = 0; i < 5600; i++) {
    const pore = i >= 480
    const x = random() * size, y = random() * size
    const w = pore ? .7 + 3.7 * random() ** 5 : 5 + 21 * random()
    const h = w * (.6 + random() * .7)
    const depth = pore ? 26 + random() * 57 : 32 * (random() - .44)
    for (let j = Math.floor(y - h); j <= y + h; j++) {
      const row = (j + size) % size
      if (pore && row < .2 * size) continue
      for (let k = Math.floor(x - w); k <= x + w; k++) {
        const dy = (j - y) / h, d = ((k - x) / w) ** 2 + dy ** 2
        if (d >= 1) continue
        const pixel = (row * size + (k + size) % size) * 4
        data[pixel] -= (1 - d) * (depth + (pore ? 128 * dy : 0))
      }
    }
  }
  for (let i = 0; i < data.length; i += 4) data[i + 1] = data[i + 2] = data[i]
  const map = new THREE.DataTexture(new Uint8Array(data.buffer), size, size)
  map.colorSpace = THREE.SRGBColorSpace
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.magFilter = THREE.LinearFilter
  map.anisotropy = 4
  map.needsUpdate = true
  return map
}

// 按毫米从一侧切面沿外皮绕到另一侧。每圈依次给出轮廓比例、厚度方向坐标、生色和烤色。
function sliceGeometry() {
  const edge = new THREE.Shape()
  edge.moveTo(-44, 0)
  edge.lineTo(44, 0)
  edge.bezierCurveTo(52, 0, 51, 7, 51, 15)
  edge.bezierCurveTo(51, 30, 49, 56, 51, 61)
  edge.bezierCurveTo(62, 75, 56, 86, 40, 91)
  edge.bezierCurveTo(19, 98, 11, 93, 0, 95)
  edge.bezierCurveTo(-30, 101, -70, 85, -51, 62)
  edge.bezierCurveTo(-48, 57, -51, 19, -51, 9)
  edge.quadraticCurveTo(-51, 0, -44, 0)
  const n = 128, points = edge.getSpacedPoints(n).slice(0, n)
  const face = [
    [.02, 9.6, 0xfff0c9, 0xbe6923], [.47, 9.4, 0xffefd0, 0xda832c],
    [.78, 9.3, 0xffefd0, 0xf0a744], [.90, 9.2, 0xffecbf, 0xffca74],
    [.94, 9.3, 0xffdda0, 0xe99330], [.96, 9.4, 0xc37b38, 0x864417],
    [.97, 9.3, 0xc47b35, 0x7a3911], [.99, 8.8, 0xca8136, 0x874317],
    [1, 6.7, 0xd68b41, 0x9d5118]
  ]
  const rings = [...face, [1, 0, 0xd38b3c, 0x914217],
    ...face.slice().reverse().map(([r,z,a,b]) => [r, -z, a, b])]
  const position:number[] = [], uv:number[] = [], indices:number[] = []
  const raw:number[] = [], golden:number[] = []
  for (const [j,[radius,z,a,b]] of rings.entries()) {
    const pale = new THREE.Color(a), baked = new THREE.Color(b)
    for (const [i,p] of points.entries()) {
      const r = radius * (1 + .004 * Math.sin(2.34 * i))
      const x = p.x * r, y = Math.max(0, 46 + (p.y - 46) * r)
      position.push(x, y, z + .19 * Math.cos(x * .17 + y * .27))
      // 外皮按周长展开到纹理底部无气孔的区域，避免切面纹理在弧边拉长。
      if (radius >= .97) uv.push(3 * i / n, .1 + z / 125)
      else uv.push((x + z) / 126, (y + 26) / 126)
      const tone = 1 + radius * (.09 * Math.sin(i * .63) + .07 * Math.cos(i * 1.89))
      raw.push(pale.r * tone, pale.g * tone, pale.b * tone)
      golden.push(baked.r * tone, baked.g * tone, baked.b * tone)
      if (!j) continue
      const k = j * n + i, next = j * n + (i + 1) % n
      indices.push(k - n, k, next, k - n, next, next - n)
    }
  }
  const last = (rings.length - 1) * n
  for (let i = 1; i < n - 1; i++) indices.push(0, i, i + 1, last, last + i + 1, last + i)
  const geometry = new THREE.BufferGeometry()
  const color = new THREE.Float32BufferAttribute(raw, 3).setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('color', color)
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geometry.setIndex(indices)
  geometry.scale(.001, .001, .001)
  geometry.computeVertexNormals()
  let previous = 0
  function brown(amount:number) {
    if (amount === previous) return
    previous = amount
    const mix = Math.min(1, amount), gain = 1 - Math.max(0, amount - 1)
    for (let i = 0; i < raw.length; i++)
      color.array[i] = gain * THREE.MathUtils.lerp(raw[i], golden[i], mix)
    color.needsUpdate = true
  }
  return {geometry, brown}
}

export function createToast(model:THREE.Object3D) {
  // appliance-toaster-a01@1 的托架支承面高 139.46 mm。两组导丝中心在
  // Z = ±25.5 mm，净空约 28 mm。托架只随动，不注册为原生控件。
  const tray = model.getObjectByName('tray_obj_01')
  if (!tray) throw Error('找不到面包托架，请检查烤面包机模型版本')
  const trayPosition = tray.position, rest = trayPosition.y, support = .1395
  const shades = [0, .18, .36, .59, 1, 1.48]
  const {geometry, brown} = sliceGeometry()
  const map = crumb()
  const material = new THREE.MeshStandardMaterial({
    map, bumpMap:map, bumpScale:.00018, roughness:.91, vertexColors:true
  })
  const slices = [-1, 1].map(side => {
    const slice = new THREE.Mesh(geometry, material)
    slice.raycast = () => {}
    slice.castShadow = slice.receiveShadow = true
    slice.position.set(-.0079 + side * .001, support, side * .0255)
    if (side < 0) {
      slice.rotation.y = Math.PI
      slice.scale.set(.99, .978, 1)
    }
    model.add(slice)
    return slice
  })

  let lastCycle = -1, setting = 3, landing = 1, wasReturning = false, disposed = false
  function update({depth, latched, returning, heat, dial, cycle, dt}:ToastFrame) {
    if (disposed) return
    if (cycle !== lastCycle) {
      lastCycle = cycle
      setting = dial
      wasReturning = false
      landing = 1
    }
    if (latched) setting = dial
    // 出炉后再转旋钮不能改变这一轮的烤色。
    brown(heat * shades[setting])
    const travel = .059 * depth
    trayPosition.y = rest - travel
    if (wasReturning && !returning) landing = 0
    else landing += Math.max(0, dt)
    wasReturning = returning
    const done = heat >= 1 && setting === 4
    slices.forEach((slice, i) => {
      const height = (done ? .026 : .004) * (i ? 1 : .78)
      // 回程末段才离开托架。回顶后按重力下落，在托架上短暂回弹一次。
      const up = Math.sqrt(2 * height / 9.81)
      const phase = returning ? Math.max(0, 1 - depth / .15) : 1 + landing / up
      const hop = phase <= 2 ? phase * (2 - phase) : Math.max(0, .09 - (phase - 2.3) ** 2)
      const lift = latched || (!returning && depth > 0) ? 0 : height * hop
      slice.position.y = support - travel + lift
      slice.rotation.z = (i ? 1.8 : 2) * lift
    })
  }
  function dispose() {
    if (disposed) return
    disposed = true
    trayPosition.y = rest
    model.remove(...slices)
    geometry.dispose()
    material.dispose()
    map.dispose()
  }
  return {update, dispose}
}
