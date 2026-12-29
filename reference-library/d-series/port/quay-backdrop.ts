import * as T from 'three'
import { Stacks } from './quay-stacks'

type XYZ = [number, number, number]

// Static structures share vertex colours and a single indexed buffer per
// lighting group. Nothing here needs a per-frame matrix or a picking volume.
class Structure {
  private cube = new T.BoxGeometry()
  private round = new T.CylinderGeometry(.5, .5, 1, 10)
  private point = new T.Vector3()
  private paint = new T.Color()
  private pos: number[] = []
  private norm: number[] = []
  private rgb: number[] = []
  private triangles: number[] = []

  box(color: number, x: number, y: number, z: number, w: number, h: number, d: number,
      rotation?: T.Quaternion, shape: T.BufferGeometry = this.cube) {
    const offset = this.pos.length / 3
    const { position, normal } = shape.attributes
    this.paint.setHex(color)
    for (let i = 0; i < position.count; i++) {
      const p = this.point.fromBufferAttribute(position, i)
      p.set(p.x * w, p.y * h, p.z * d)
      if (rotation) p.applyQuaternion(rotation)
      this.pos.push(x + p.x, y + p.y, z + p.z)
      p.fromBufferAttribute(normal, i)
      if (rotation) p.applyQuaternion(rotation)
      this.norm.push(p.x, p.y, p.z)
      this.rgb.push(this.paint.r, this.paint.g, this.paint.b)
    }
    for (const index of shape.index!.array) this.triangles.push(offset + index)
  }

  post(color: number, x: number, y: number, z: number, width: number, h: number) {
    this.box(color, x, y, z, width, h, width, undefined, this.round)
  }

  beam(color: number, a: XYZ, b: XYZ, w: number, d = w) {
    const delta = new T.Vector3(...b).sub(new T.Vector3(...a))
    const h = delta.length()
    const angle = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), delta.normalize())
    this.box(color, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, w, h, d, angle)
  }

  plate(color: number, a: XYZ, b: XYZ, c: XYZ, d?: XYZ) {
    const offset = this.pos.length / 3
    const normal = T.Triangle.getNormal(new T.Vector3(...a), new T.Vector3(...b), new T.Vector3(...c), this.point)
    this.paint.setHex(color)
    for (const p of d ? [a, b, c, d] : [a, b, c]) {
      this.pos.push(...p)
      this.norm.push(normal.x, normal.y, normal.z)
      this.rgb.push(this.paint.r, this.paint.g, this.paint.b)
    }
    this.triangles.push(offset, offset + 1, offset + 2)
    if (d) this.triangles.push(offset, offset + 2, offset + 3)
  }

  build(scene: T.Scene, near: boolean) {
    const geo = new T.BufferGeometry()
    geo.setIndex(this.triangles)
    geo.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3))
    geo.setAttribute('normal', new T.Float32BufferAttribute(this.norm, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(this.rgb, 3))
    const material = near
      ? new T.MeshStandardMaterial({ vertexColors: true, metalness: .22, roughness: .68 })
      : new T.MeshLambertMaterial({ vertexColors: true })
    const mesh = new T.Mesh(geo, material)
    mesh.castShadow = mesh.receiveShadow = near
    scene.add(mesh)
    this.cube.dispose()
    this.round.dispose()
  }
}

const steel = 0x435560, black = 0x20282c, paint = 0xebb342, chalk = 0xd8dad4

function fittings(s: Structure) {
  s.box(0x545859, -47, -1.45, -11.42, 98, 2.88, .32)
  s.box(0x545859, 2.15, -1.45, -75.5, .3, 2.88, 128)
  for (let i = -58; i < 2; i++) {
    s.box(i % 2 ? black : paint, i + .5, .085, -11.37, .995, .17, .25)
    if (i % 6 === 0) {
      s.box(black, i, -.9, -11.76, .71, 1.55, .5)
      s.box(black, i, .065, -10.83, .72, .13, .68)
      s.post(black, i, .28, -10.83, .33, .46)
      s.post(paint, i, .49, -10.83, .53, .12)
    }
  }
  for (let z = -12; z > -70; z--) {
    s.box(z % 2 ? black : paint, 2.14, .085, z, .27, .17, .997)
    if (z % 6 === 0) {
      s.box(black, 1.83, -.9, z, .44, 1.55, .74)
      s.post(steel, 2.68, .4, z, .15, .8)
      s.post(paint, 2.68, .8, z, .16, .18)
    }
  }
  for (const x of [-9.3, 9.3]) {
    const start = x < 0 ? -10.2 : -65
    s.box(0x979897, x, -.023, (start + 65) / 2, .106, .053, 65 - start)
    if (x < 0) {
      s.box(steel, x, .18, start, .68, .36, .44)
      s.box(paint, x, .4, start, .67, .12, .45)
    }
  }
}

function freighter(s: Structure, cargo: Stacks) {
  const hull = 0x263e50, red = 0x853722, z = -43
  // Successive waterlines taper towards the keel. The bow rises above the
  // deck while the transom angles in at the stern.
  const rail = [[-49.7, 0], [-47, 2.22], [-44.8, 3.57], [-41.6, 4.2],
    [-14.1, 4.2], [-11.2, 3.94], [-9.5, 3.38], [-9.22, 2.72]]
  const outline = [...rail, ...rail.slice(1).reverse().map(([a, b]) => [a, -b])]
  const ring = (a: number, b: number, y: number): XYZ[] =>
    outline.map(([x, w]) => [-29 + (x + 29) * a, y, z + w * b])
  const keel = ring(.89, .77, -2.45), stripe = ring(.962, .98, -1.07), deck = ring(1, 1, 1.62)
  const guard = deck.map(([x, y, z]): XYZ => [x, y + .24 + Math.max(0, -42 - x) * .13, z])
  for (let i = 0; i < deck.length; i++) {
    const j = (i + 1) % deck.length
    s.plate(red, keel[i], keel[j], stripe[j], stripe[i])
    s.plate(hull, stripe[i], stripe[j], deck[j], deck[i])
    s.plate(steel, [-29, 1.62, z], deck[i], deck[j])
    s.plate(hull, deck[i], deck[j], guard[j], guard[i])
    s.beam(0x9eaaa4, guard[i], guard[j], .074)
  }
  for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++)
    for (let h = 0; h < (i === 0 || i === 3 ? 1 : 2); h++)
      cargo.add(i * 6.19 - 38.08, 1.62 + 2.57 * h, z + (k - 1) * 2.55, i + k * 3 + h)
  for (let i = 0; i < 30; i++) {
    const x = -42.14 + i * 1.01
    s.box(steel, x, 2.15, z + 4.14, .048, .68, .048)
    if (i % 3 === 0) {
      s.box(black, x, 1.23, z + 4.2, .59, .22, .1)
      s.box(0xa3a7a3, x, 1.39, z + 4.2, .76, .07, .14)
    }
  }
  for (const y of [2.14, 2.51]) s.box(0xb4b6aa, -27.44, y, z + 4.14, 29.52, .054, .054)
  for (const x of [-40.65, -15.2]) {
    for (let i = 0; i < 10; i++) s.box(chalk, x, -.88 + i * .19, z + 4.21, i % 5 ? .14 : .28, .07, .14)
  }
  s.box(steel, -14.1, 1.86, z, 6.94, .48, 7.6)
  s.box(chalk, -14.1, 4.54, z, 4.7, 5.81, 6.4)
  s.box(chalk, -14.6, 7.8, z, 4.47, 1.6, 8.67)
  s.box(hull, -14.6, 7.99, z, 4.56, .67, 8.71)
  s.box(chalk, -14.6, 8.64, z, 4.93, .23, 9.03)
  for (let i = 0; i < 5; i++) {
    s.box(chalk, -16.35 + i * .86, 8, z + 4.38, .11, .86, .13)
    for (const y of [3.6, 5.7]) s.box(hull, -15.88 + i * .89, y, z + 3.22, .47, .51, .14)
  }
  for (const y of [2.9, 4.97, 6.92]) {
    s.box(steel, -14.12, y, z, 5.67, .14, 7.74)
    s.box(chalk, -14.12, y + .11, z, 5.67, .09, 7.74)
    s.box(chalk, -14.12, y + .81, z + 3.83, 5.65, .04, .06)
    for (let i = 0; i < 6; i++) s.box(chalk, -16.81 + 1.09 * i, y + .48, z + 3.83, .04, .69, .06)
  }
  for (let i = 0; i < 7; i++) s.box(chalk, -12.31, 8, z - 3.74 + 1.25 * i, .13, .77, .095)
  s.post(chalk, -13.54, 9.44, z + 2.38, .1, 1.6)
  s.post(0xece9df, -13.54, 10.13, z + 2.38, .65, .52)
  s.post(black, -11.89, 8.48, z - 1.3, 1.48, 3.92)
  s.post(red, -11.89, 9.18, z - 1.3, 1.54, 1.48)
  for (const x of [-15.3, -42.7]) {
    const h = x < -30 ? 8 : 12.2
    s.post(chalk, x, h / 2 + 1, z, .16, h - 1.9)
    s.box(steel, x, h - 1.23, z, 2.12, .13, .14)
    s.post(red, x, h + .05, z, .24, .23)
  }
  s.beam(steel, [-42.7, 7.61, z], [-48.5, 2.8, z], .049)
  s.beam(steel, [-42.7, 7.61, z], [-15.3, 11.87, z], .041)
}

function gantry(s: Structure, x: number, z: number, tint: number) {
  // Shoreside portal, raised A-frame, boom suspension and descending falls.
  for (const side of [-1, 1]) {
    const a = x + side * 4.5
    for (const front of [-1, 1]) {
      s.beam(tint, [a, 0, z + front * 3.7], [x + side * 3.64, 12, z + front * 1.4], 1.04, 1.06)
      s.beam(tint, [x + side * 3.64, 12, z + front * 1.4], [x - 1, 24, z + front * 1.4], .53)
    }
    s.box(tint, a, 4.7, z, .72, .63, 7.2)
    s.beam(steel, [x - 1, 24, z + side * 1.4], [x - 12, 12, z + side * 1.4], .126)
    for (const dx of [9, 20]) s.beam(steel, [x - 1, 24, z + side * 1.4], [x + dx, 12, z + side * 1.4], .128)
    s.box(tint, x + 4, 12, z + side * 1.4, 33, 1.28, .7)
    s.box(steel, x + 12 + side * 1.08, 9, z, .1, 6, .1)
  }
  s.box(tint, x, 6, z, 8.24, .7, 1)
  s.box(chalk, x - 8, 14.07, z, 5.34, 3.07, 4.16)
  s.box(steel, x + 12, 5.99, z, 3.7, .53, 1.64)
  s.box(tint, x - 1, 24, z, 1.6, .91, 3.7)
}

function outerYard(s: Structure) {
  // The line of floodlights follows the road, keeping its far end legible
  // when a loaded truck disappears into the mist.
  for (const z of [-31, -53, -75]) {
    s.box(0x626767, 11.64, .18, z, 1.17, .36, 1.17)
    s.box(black, 11.64, .4, z, .84, .08, .84)
    s.post(steel, 11.64, 6.7, z, .22, 13.4)
    s.post(black, 11.64, .8, z, .48, 1.6)
    s.post(paint, 11.64, 1.38, z, .49, .18)
    s.box(steel, 11.64, 13.5, z, 3.24, .18, .72)
    for (let j = 0; j < 4; j++) {
      const x = 10.36 + j * .84
      s.box(black, x, 13.98, z, .75, .87, .37)
      s.box(chalk, x, 13.98, z + .19, .59, .69, .05)
    }
  }
  for (const z of [-52, -18, 17]) {
    s.box(0x76858a, 50, 6.28, z, 28, 12.56, 29)
    s.box(0x434f54, 50, 12.67, z, 29, .34, 30)
    s.box(steel, 35.85, 9.23, z, .34, 2.17, 27)
    for (let i = -3; i <= 3; i++) {
      s.box(0x30424c, 35.89, 3.06, z + 4 * i, .32, 6.12, 3.2)
      s.box(0x718086, 35.74, 3.82, z + 4 * i, .39, 4.5, 3.1)
      for (let k = 0; k < 6; k++) s.box(0x596e75, 35.52, 1.68 + k * .78, z + 4 * i, .055, .085, 3.1)
      s.box(0x99acac, 35.5, 9.23, z + 4 * i, .28, 1.91, 3.66)
    }
    for (const x of [40, 51, 60]) {
      s.box(chalk, x, 13.42, z - 2.33, 2.93, 1.36, 2.76)
      s.post(black, x, 14.38, z - 2.33, 1.01, 1.64)
    }
  }
  // Silos beyond the breakwater, seen only from an oblique angle.
  s.box(steel, -79, -.86, -39, 34, 2.34, 13)
  for (let i = 0; i < 4; i++) {
    const x = -91 + i * 7.45
    s.post(0xc3c8c5, x, 6.61, -39, 6.8, 12.68)
    s.post(0x6e858c, x, 11.81, -39, 6.91, .92)
    s.post(steel, x, 13.44, -39, 1.34, 1.86)
  }
  s.box(steel, -80, 14.24, -39, 24, .47, 1.53)
}

export function backdrop(scene: T.Scene) {
  const quay = new Structure(), distant = new Structure()
  const cargo = new Stacks()
  fittings(quay)
  freighter(distant, cargo)
  outerYard(distant)
  for (let i = 0; i < 8; i++) {
    const z = -10 - i * 2.64
    for (let h = 0; h < 1 + (i % 3); h++) {
      cargo.add(16.6, h * 2.57, z, i + h * 2, true)
      if (i < 6) cargo.add(-20.8, h * 2.57, -7.5 + 2.64 * i, i * 2 + h, true)
    }
  }
  for (let i = 0; i < 12; i++) for (const side of [-1, 1]) {
    for (let h = 0; h < (i % 4) + 1; h++) {
      const n = i + h * 3
      cargo.add(side * 28, h * 2.57, 2.61 * i - 8, n)
      const x = i * 6.24 - 37
      if (Math.abs(x) > 13) cargo.add(x, h * 2.57, 41 + side * 1.3, n)
      cargo.add(i * 6.18 - 73, .4 + h * 2.57, -68 + side * 1.3, n)
    }
  }
  distant.box(steel, -55, -1.4, -83, 118, 3.6, 39)
  for (const x of [-75, -49, -20, 19, 45]) gantry(distant, x, -72 + x * .13, x < -40 ? 0x5c6f76 : 0xa64d33)
  for (let i = 0; i < 25; i++) {
    const h = 8 + (i * 17) % 24
    distant.box(steel, 8.7 * i - 142, h / 2, -117 - i % 5, 7 + i % 9, h, 8)
  }
  quay.build(scene, true)
  distant.build(scene, false)
  cargo.build(scene)
}
