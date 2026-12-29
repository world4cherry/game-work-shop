import * as T from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// Distant scenery only. The playable boxes have their own geometry and art.
// Pre-shade the corrugations in an atlas: no extra draw or shadow caster per rib.
const colours = ['#536b79', '#a35138', '#3f6668', '#a7aca9', '#814d41', '#344f60', '#4c635c']
const width = 1280, height = 256 * colours.length

function weatheredSteel() {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const c = canvas.getContext('2d')!
  let seed = 1643
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  function rect(colour: string, x: number, y: number, w: number, h: number) {
    c.fillStyle = colour
    c.fillRect(x, y, w, h)
  }
  colours.forEach((colour, i) => {
    c.save()
    c.translate(0, i * 256)
    rect(colour, 0, 0, width, 256)
    for (const [x, w] of [[16, 492], [532, 200], [756, 492]]) {
      c.save()
      c.translate(x, 20)
      for (let j = 12; j < w - 10; j += 18) {
        rect('#171d234d', j, 12, 9, 189)
        rect('#0b11143d', j, 12, 3, 189)
        rect('#fcf4ce47', j + 9, 12, 2, 189)
      }
      rect('#14171992', 1, 5, w - 1, 4)
      rect('#e3ead055', 1, 2, w - 1, 3)
      rect('#10131098', 2, 208, w - 3, 5)
      rect('#d4dac233', 1, 203, w - 2, 3)
      for (const a of [0, w - 8]) {
        rect('#ede5cd44', a, 0, 4, 213)
        rect('#070909a8', a + 4, 0, 3, 213)
        for (const b of [1, 205]) rect('#161e20', a + 1, b, 6, 6)
      }
      if (x === 532) {
        rect('#1d2425ce', 95, 8, 10, 196)
        for (const a of [25, 76, 125, 176]) {
          rect('#0b111497', a - 2, 7, 9, 194)
          rect('#999f9c', a, 8, 4, 191)
          rect('#e6ead6', a, 8, 1, 191)
          for (const b of [15, 61, 170, 197]) rect('#797e79', a - 3, b, 10, 4)
          rect('#d7d4bf', a, 147, 15, 3)
        }
      }
      if (x === 16) {
        c.fillStyle = '#dfddc5df'
        c.font = 'bold 13px monospace'
        c.fillText('UDLU  ' + (652251 + 13 * i) + '  ' + i, 329, 33)
        c.fillText('22G1', 329, 51)
        rect('#dfddd1ce', 24, 25, 52, 8)
        rect('#e3c264bd', 24, 36, 36, 4)
        rect('#c8c5af', 431, 60, 26, 20)
        rect('#e9a825', 431, 84, 23, 7)
        for (let j = 0; j < 4; j++) rect('#414039', 433, 63 + 4 * j, 17, 2)
      }
      // Baked occlusion under the upper lip, flakes and vertical rust runs.
      const shadow = c.createLinearGradient(0, 0, 0, 213)
      shadow.addColorStop(0, '#070a0fa0')
      shadow.addColorStop(.19, '#12131008')
      shadow.addColorStop(.68, '#12131006')
      shadow.addColorStop(1, '#080e1694')
      c.fillStyle = shadow
      c.fillRect(0, 0, w, 213)
      for (let j = 0; j < w; j++) {
        const a = random() * w
        rect('#632c1c36', a, random() * 8, random() * 2.2, Math.pow(random(), 8) * 95)
        rect('#39180035', a, random() * 213, random() * 4.6, random() * 2.8)
      }
      c.restore()
    }
    c.restore()
  })
  const atlas = new T.CanvasTexture(canvas)
  atlas.colorSpace = T.SRGBColorSpace
  atlas.anisotropy = 2
  return atlas
}

export class Stacks {
  private close: T.BufferGeometry[] = []
  private distant: T.BufferGeometry[] = []
  private feet: T.BufferGeometry[] = []

  add(x: number, y: number, z: number, paint: number, close = false) {
    const section = new T.BoxGeometry(6.045, 2.57, 2.44)
    const uv = section.attributes.uv
    for (let k = 0; k < uv.count; k++) {
      const offset = k < 8 ? 532 : k < 16 ? 756 : 16
      const x = offset + 1 + uv.getX(k) * (k < 8 ? 198 : 490)
      const y = 256 * (paint % colours.length) + 21 + (1 - uv.getY(k)) * 211
      uv.setXY(k, x / width, 1 - y / height)
    }
    const sections = close ? this.close : this.distant
    sections.push(section.translate(x, y + 1.285, z))
    if (y === 0) {
      this.feet.push(new T.PlaneGeometry(7.8, 3.9).rotateX(-Math.PI / 2).translate(x + .19, .012, z - .09))
    }
  }

  build(scene: T.Scene) {
    const metal = new T.MeshStandardMaterial({ map: weatheredSteel(), roughness: .81, metalness: .18 })
    for (const sections of [this.close, this.distant]) {
      const mesh = new T.Mesh(mergeGeometries(sections), metal)
      mesh.castShadow = mesh.receiveShadow = sections === this.close
      scene.add(mesh)
      for (const part of sections) part.dispose()
    }
    // Ground contact outside the travelling crane's high-resolution shadow map.
    const shade = document.createElement('canvas')
    shade.width = 128
    shade.height = 64
    const c = shade.getContext('2d')!
    c.fillStyle = '#101924'
    c.filter = 'blur(4px)'
    c.fillRect(11, 9, 106, 46)
    scene.add(new T.Mesh(mergeGeometries(this.feet), new T.MeshBasicMaterial({
      map: new T.CanvasTexture(shade), transparent: true, opacity: .6, depthWrite: false
    })))
    for (const part of this.feet) part.dispose()
  }
}
