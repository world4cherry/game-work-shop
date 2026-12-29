import * as T from 'three'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

type TapeId = 'intro' | 'message'
const tau = Math.PI * 2
const colors = {
  intro:   {ink: '#a73919', stripe: ['#ffb237', '#ff882e', '#f05a24'], shell: '#e8d6b1', edge: '#a78a65'},
  message: {ink: '#075247', stripe: ['#efdb75', '#8dcf99', '#36a78b'], shell: '#174c46', edge: '#072f2c'}
}

function paint(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const c = canvas.getContext('2d')!
  draw(c)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}

function label(id: TapeId) {
  const {ink, stripe} = colors[id]
  const first = id === 'intro'
  return paint(900, 450, c => {
    c.beginPath()
    c.roundRect(0, 0, 900, 450, 22)
    c.clip()
    c.fillStyle = '#fff4d9'
    c.fillRect(0, 0, 900, 450)
    c.fillStyle = ink
    c.fillRect(0, 0, 900, 164)
    c.save()
    c.transform(1, 0, -.46, 1, 0, 0)
    stripe.forEach((color, i) => {
      c.fillStyle = color
      c.fillRect(660 + i * 91, 0, 92, 166)
    })
    c.restore()
    c.fillStyle = '#fff8e3'
    c.textBaseline = 'middle'
    c.font = '900 136px Arial, sans-serif'
    c.fillText(first ? '01' : '02', 26, 92, 147)
    c.fillRect(199, 35, 5, 94)
    c.font = 'bold 110px "Microsoft YaHei", "PingFang SC", sans-serif'
    c.fillText(first ? '预告带' : '留言带', 229, 92, 344)
    c.fillStyle = '#41352d'
    c.beginPath()
    c.roundRect(74, 193, 752, 215, 112)
    c.fill()
    c.fillStyle = '#171d1b'
    c.beginPath()
    c.roundRect(83, 201, 734, 199, 100)
    c.fill()
    for (const [x, radius] of [[230, 97], [670, 83]]) {
      for (let r = radius; r > 72; r -= 4) {
        c.strokeStyle = r % 8 < 4 ? '#806044' : '#503f31'
        c.lineWidth = 3
        c.beginPath()
        c.arc(x, 301, r, 0, tau)
        c.stroke()
      }
    }
    c.fillStyle = '#b4ac8d'
    c.fillRect(353, 281, 194, 40)
    c.fillStyle = '#525546'
    for (let i = 0; i <= 12; i++) c.fillRect(364 + i * 14, 281, 4, i % 3 ? 12 : 25)
    c.strokeStyle = ink
    c.lineWidth = 4
    c.beginPath()
    c.roundRect(3, 3, 894, 444, 20)
    c.stroke()
  })
}

// A raised nylon hub with six teeth around the central cutout.
function hubGeometry() {
  const hub = new T.Shape()
  hub.absarc(0, 0, .069, 0, tau, false)
  const hole = new T.Path()
  for (let i = 0; i < 6; i++) {
    const angle = i * tau / 6
    hole.absarc(0, 0, .034, angle - .14, angle + .14, false)
    hole.absarc(0, 0, .053, angle + .14, angle + tau / 6 - .14, false)
  }
  hub.holes.push(hole)
  return new T.ExtrudeGeometry(hub, {depth: .008, curveSegments: 8, bevelSegments: 1,
    bevelSize: .0012, bevelThickness: .001})
}

/**
 * C3 only. The radio is scaled at 10 scene units per metre. Its actual slot
 * spans 90 × 48 mm. The door's local origin is on its bottom edge.
 * Keep the printed insert between the fixed spindles and the glass.
 */
export function createCassettes(scene: T.Scene, door: T.Object3D) {
  const owned = new Set<{dispose(): void}>()
  const own = <A extends {dispose(): void}>(value: A) => { owned.add(value); return value }
  const plastic = (color: string) => own(new T.MeshStandardMaterial({color, roughness: .55}))
  const root = new T.Group()
  scene.add(root)
  function place<G extends T.BufferGeometry, M extends T.Material>(
    parent: T.Group, geometry: G, material: M, x = 0, y = 0, z = 0
  ) {
    const mesh = new T.Mesh(geometry, material)
    // Workshop input always reaches the original control surfaces. Application
    // input is separately tested against the two oriented shells in pick().
    mesh.raycast = () => {}
    mesh.position.set(x, y, z)
    parent.add(mesh)
    return mesh
  }
  function detail(parent: T.Group, geometry: T.BufferGeometry, material: T.Material,
    points: [number, number, number, number?][]) {
    const pieces = own(new T.InstancedMesh(geometry, material, points.length))
    pieces.raycast = () => {}
    parent.add(pieces)
    const pose = new T.Matrix4()
    points.forEach(([x, y, z, turn], i) =>
      pieces.setMatrixAt(i, pose.makeRotationZ(turn ?? 0).setPosition(x, y, z)))
  }
  const shadowMap = own(paint(320, 220, c => {
    c.shadowBlur = 15
    c.shadowColor = '#000'
    c.fillStyle = '#000'
    c.beginPath()
    c.roundRect(35, 32, 250, 156, 12)
    c.fill()
  }))
  const halo = own(new T.PlaneGeometry(1.47, 1.01))
  const shellHalf = own(new RoundedBoxGeometry(1.16, .72, .062, 2, .025))
  const seam = own(new RoundedBoxGeometry(1.15, .71, .012, 1, .006))
  const plate = own(new T.PlaneGeometry(.892, .446))
  const hub = own(hubGeometry())
  const ivory = plastic('#f5edda')
  const charcoal = plastic('#28312f')
  const mark = own(new T.BoxGeometry(.008, .015, .002))
  const screw = own(new T.CylinderGeometry(.022, .024, .005, 16).rotateX(Math.PI / 2))
  const screwSlot = own(new T.BoxGeometry(.032, .006, .002))
  const metal = own(new T.MeshStandardMaterial({metalness: .76, roughness: .32, color: '#e7dcc1'}))
  const guide = new T.Shape()
  guide.moveTo(-.47, -.35)
  guide.lineTo(-.406, -.206)
  guide.lineTo(.406, -.206)
  guide.lineTo(.47, -.35)
  guide.closePath()
  const rim = own(new T.ExtrudeGeometry(guide, {depth: .008, bevelSegments: 2, bevelSize: .005, bevelThickness: .004}))
  const pin = own(new T.CircleGeometry(.024, 22))
  const bevel = own(new T.RingGeometry(.023, .03, 22))
  const ridge = own(new T.BoxGeometry(.043, .006, .005))
  const slots = own(new T.BoxGeometry(.14, .009, .056))
  const normal = new T.Quaternion()
  function cassette(id: TapeId) {
    const side = id === 'intro' ? -1 : 1
    const tone = colors[id]
    const shell = plastic(tone.shell), edge = plastic(tone.edge)
    const assembly = new T.Group(), body = new T.Group()
    root.add(assembly)
    assembly.add(body)
    for (const sign of [-1, 1]) place(body, shellHalf, shell, 0, 0, sign * .034).castShadow = true
    place(body, seam, edge)
    place(body, rim, shell, 0, 0, .063)
    const guides = [-.325, -.235, .235, .325]
    detail(body, pin, charcoal, guides.map(x => [x, -.28, .076]))
    detail(body, bevel, edge, guides.map(x => [x, -.28, .077]))
    detail(body, slots, charcoal, [-.33, 0, .33].map(x => [x, -.357, 0]))
    const ribs: [number, number, number][] = []
    const corners: [number, number][] = []
    for (const x of [-.515, .515]) {
      for (let i = -5; i <= 5; i++) ribs.push([x, i * .027, .066])
      for (const y of [-.303, .303]) corners.push([x, y])
    }
    detail(body, ridge, edge, ribs)
    detail(body, screw, metal, corners.map(([x, y]) => [x, y, .066]))
    detail(body, screwSlot, charcoal, corners.map(([x, y]) => [x, y, .069, .46 + x + y]))
    const sticker = own(new T.MeshStandardMaterial({map: own(label(id)), roughness: .76, alphaTest: .5}))
    place(assembly, plate, sticker, 0, .056, .067)
    const hubs = [-.218, .218].map(x => {
      const spindle = new T.Group()
      spindle.position.set(x, -.019, .068)
      assembly.add(spindle)
      place(spindle, hub, ivory)
      place(spindle, mark, charcoal, 0, .06, .01)
      return spindle
    })

    const home = new T.Vector3(side * .84, .065, 1.36)
    const yaw = side * -.113
    const orientation = new T.Quaternion().setFromEuler(new T.Euler(-Math.PI / 2, yaw, 0, 'YXZ'))
    const shadow = place(root, halo, own(new T.MeshBasicMaterial({map: shadowMap, color: '#452715',
      transparent: true, depthWrite: false, opacity: .32})), home.x + .019, .003, home.z - .013)
    shadow.quaternion.copy(orientation)
    assembly.position.copy(home)
    assembly.quaternion.copy(orientation)
    return {id, assembly, body, home, shadow, orientation, hubs, progress: 0}
  }
  const pair = [cassette('intro'), cassette('message')]
  const slot = new T.Vector3()
  const offset = new T.Vector3()
  function update(installed: TapeId | null, motion: number, dt: number) {
    if (!root.parent) return
    const step = Math.max(0, Math.min(dt, 1))
    door.getWorldQuaternion(normal)
    door.localToWorld(slot.set(0, .0383, .0112))
    slot.add(offset.set(0, -.056, -.067).applyQuaternion(normal))
    for (const tape of pair) {
      const {assembly, body, shadow, orientation, home, hubs} = tape
      const entering = installed === tape.id
      const wait = entering && pair.some(t => t !== tape && t.progress > .62)
      const p = tape.progress = T.MathUtils.clamp(tape.progress + (entering ? wait ? 0 : step / .55 : -step / .46), 0, 1)
      const t = T.MathUtils.smoothstep(p, 0, 1)
      const lift = Math.sin(Math.PI * t)
      if (p !== 1 || assembly.parent !== door) {
        if (assembly.parent === door) root.attach(assembly)
        assembly.position.lerpVectors(home, slot, t)
        assembly.position.y += lift * .48
        assembly.position.z += lift * .21
        assembly.quaternion.slerpQuaternions(orientation, normal, T.MathUtils.smoothstep(t, .08, .84))
        // The workshop applies this frame's door pose just before drawing.
        // Parenting keeps the reels and the glass aligned on that very frame.
        if (p === 1) door.attach(assembly)
      }
      // Once seated, keep only the label and hubs within the existing window.
      body.visible = t < .955
      shadow.visible = t < .4
      shadow.material.opacity = .32 * Math.max(0, 1 - t * 3)
      if (entering && p === 1 && motion) {
        hubs[0].rotation.z -= 4.1 * motion * step
        hubs[1].rotation.z -= 4.6 * motion * step
      }
    }
  }

  const local = new T.Ray(), inverse = new T.Matrix4(), point = new T.Vector3()
  const box = new T.Box3(new T.Vector3(-.58, -.36, -.065), new T.Vector3(.58, .36, .078))
  function pick(ray: T.Raycaster): TapeId | null {
    if (!root.parent) return null
    let nearest = ray.far, choice: TapeId | null = null
    for (const {assembly, progress, id} of pair) {
      if (progress !== 0) continue
      assembly.updateWorldMatrix(true, false)
      local.copy(ray.ray).applyMatrix4(inverse.copy(assembly.matrixWorld).invert())
      if (!local.intersectBox(box, point)) continue
      const distance = point.applyMatrix4(assembly.matrixWorld).distanceTo(ray.ray.origin)
      if (distance >= ray.near && distance < nearest) { nearest = distance; choice = id }
    }
    if (!choice) return null
    // Looking from the rear must not select a tape through the cabinet.
    const blocker = ray.intersectObject(door.parent ?? door, true)[0]
    return blocker && blocker.distance < nearest ? null : choice
  }

  function seated(target:TapeId|null){
    return pair.every(tape=>tape.progress===(tape.id===target?1:0))
  }
  return {pick, update, seated, dispose() {
    for (const {assembly} of pair) assembly.removeFromParent()
    root.removeFromParent()
    for (const resource of owned) resource.dispose()
    owned.clear()
  }}
}
