import * as T from 'three'

// One texel per 15.6 mm. Draw everything in metres so stripes and tyre marks
// still meet the truck wheels when viewed from straight above.
const span = 32, scale = 64, size = span * scale, edge = -11.5

function pavement() {
  let seed = 5413
  const rand = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const c = canvas.getContext('2d')!
  c.setTransform(scale, 0, 0, scale, size / 2, -edge * scale)
  function line(x: number, z: number, a: number, b: number, w: number, color: string) {
    c.strokeStyle = color
    c.lineWidth = w
    c.beginPath()
    c.moveTo(x, z)
    c.lineTo(a, b)
    c.stroke()
  }
  function stain(x: number, z: number, radius: number, stretch: number, strength: number) {
    c.save()
    c.translate(x, z)
    c.scale(radius, radius * stretch)
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 1)
    g.addColorStop(0, 'rgba(37,30,21,' + strength + ')')
    g.addColorStop(1, 'rgba(41,29,18,0)')
    c.fillStyle = g
    c.fillRect(-1, -1, 2, 2)
    c.restore()
  }
  // Poured slabs, expansion gaps, settling cracks.
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
    const x = i * 4 - 16, z = edge + j * 4
    const b = Math.round(rand() * 13) + 133
    c.fillStyle = 'rgb(' + b + ',' + (b + 1) + ',' + (b - 2) + ')'
    c.fillRect(x, z, 4, 4)
    for (let k = 0; k < 2; k++) {
      const a = k ? x : x + 4, h = k ? z + 4 : z
      line(x, z, a, h, .095, '#26231e2a')
      line(x, z, a, h, .023, '#373d3fc9')
      line(x + .025, z + .025, a + .025, h + .025, .018, '#dbd8c693')
    }
    if (rand() < .5) {
      let px = x + rand() * 4, pz = z
      const slope = rand() * .16 - .08
      for (let s = 0, n = 5 + rand() * 24; s < n; s++) {
        const a = px + slope + (rand() - .5) * .15, h = pz + rand() * .12
        line(px, pz, a, h, .012 + rand() * .02, '#30282070')
        px = a
        pz = h
      }
    }
  }
  // Slightly darker resurfaced traffic lane.
  c.fillStyle = '#27343870'
  c.fillRect(3.34, edge, 4.52, span)
  const yellow = '#f8be48', white = '#e1e0d1'
  for (const x of [3.48, 7.72]) {
    line(x, edge, x, edge + span, .13, white)
    line(x + (x < 5 ? -.16 : .16), edge, x + (x < 5 ? -.16 : .16), edge + span, .055, yellow)
  }
  for (const z of [-8.5, 7.5, 15.5]) {
    c.fillStyle = white
    c.beginPath()
    c.moveTo(5.6, z - 1.1)
    for (const [x, h] of [[.59, .02], [.14, -.22], [.14, 1.1], [-.14, 1.1], [-.14, -.22], [-.59, .02]])
      c.lineTo(x + 5.6, z + h)
    c.fill()
  }
  // The only guides directly under the movable containers are worn corners.
  for (const x of [-6, -2.5, 1]) for (const s of [-1, 1]) for (const d of [-1, 1]) {
    const a = x + 1.35 * s, b = 3.21 * d
    line(a, b, a - s * .53, b, .095, white)
    line(a, b, a, b - d * .7, .095, white)
    stain(a, b, .19, 1.45, .24)
  }
  // Recessed crane rails. The bright strips pick up the sun on polished steel.
  for (const x of [-9.3, 9.3]) {
    line(x, edge, x, edge + span, .72, '#53585bc2')
    line(x, edge, x, edge + span, .33, '#2c2a27')
    line(x, edge, x, edge + span, .105, '#8c9292')
    for (let z = edge; z < edge + span; z += .5) {
      for (const dx of [-.19, .19]) {
        stain(x + dx, z, .26, .9, .38)
        line(x + dx, z, x + dx, z + .07, .068, '#433529')
      }
    }
    const inside = x - Math.sign(x)
    line(inside, edge, inside, edge + span, .085, yellow)
    for (let z = edge; z < edge + span; z += .5)
      line(inside, z, inside + Math.sign(x) * .47, z + .32, .138, '#f6b745dd')
  }
  for (const z of [-5.7, 5.7]) {
    c.setLineDash([.65, .33])
    line(-8.3, z, 3.2, z, .086, '#e8e1c5ce')
    c.setLineDash([])
  }
  // Grilles, drains, repaired potholes and spills outside the loading spots.
  for (const x of [-12.5, 2.83, 11.4]) for (const z of [-8.7, -4.5, 4.45, 10.8, 16.2]) {
    c.fillStyle = '#424747'
    c.fillRect(x - .22, z - .42, .44, .84)
    c.fillStyle = '#242c2b'
    c.fillRect(x - .18, z - .38, .36, .76)
    for (let i = -.35; i < .38; i += .0625) line(x - .18, z + i, x + .18, z + i, .027, '#86867e')
    stain(x, z, .75, 1.56, .45)
  }
  for (let i = 0; i < 126; i++) {
    const x = rand() * span - 16, z = rand() * span + edge, r = .08 + rand() * .53
    stain(x, z, r, 1.42, .08 + rand() * .26)
    for (let j = 0; j < 25; j++) {
      const h = rand() * r * .16
      c.fillStyle = 'rgba(41,32,25,' + rand() * .19 + ')'
      c.beginPath()
      c.arc(x + (rand() - .5) * r * 1.17, z + (rand() - .5) * r * 1.4, h, 0, Math.PI * 2)
      c.fill()
    }
  }
  // Dual tyres. Worn strips extend through the markings, with a few turns
  // where previous vehicles pulled into the apron.
  for (const x of [-6, -2.5, 1, 5.6, 13.2]) for (const side of [-1, 1]) {
    const lane = x === 5.6
    for (let i = 0; i < (lane ? 18 : 6); i++) {
      const a = x + side * (i % 2 ? .83 : 1.1) + (rand() - .5) * .4
      const start = lane ? edge - 2 : -5 + rand() * 6
      c.strokeStyle = i < 2 ? '#23201c19' : '#23201c0b'
      c.lineWidth = .13 + rand() * .15
      c.beginPath()
      c.moveTo(a, start)
      c.bezierCurveTo(a, 6, a + rand() * .3, 7 + rand() * 4, a + (lane ? 0 : -8 + rand() * 10), 22)
      c.stroke()
      if (i < 3) {
        c.setLineDash([.033, .056])
        c.strokeStyle = '#1516171c'
        c.stroke()
        c.setLineDash([])
      }
    }
  }
  // Camera-scale grain and paint loss. Build multiple spatial frequencies
  // once on load, leaving just a normal texture fetch during play.
  const grain = document.createElement('canvas')
  const noise = grain.getContext('2d')!
  c.globalCompositeOperation = 'overlay'
  for (const [n, amount] of [[16, .26], [64, .28], [256, .29], [1024, .33]]) {
    grain.width = grain.height = n
    const pixels = noise.createImageData(n, n)
    for (let i = 0; i < pixels.data.length; i += 4) {
      const v = 77 + rand() * 100
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = v
      pixels.data[i + 3] = 255
    }
    noise.putImageData(pixels, 0, 0)
    c.globalAlpha = amount
    c.drawImage(grain, -16, edge, span, span)
  }
  const pix = c.getImageData(0, 0, size, size)
  for (let i = 0; i < pix.data.length; i += 4) {
    const v = (rand() - .5) * 49
    const chip = pix.data[i] > 178 && rand() < .17
    for (let k = i; k < i + 3; k++) pix.data[k] = (chip ? 126 : pix.data[k]) + v
  }
  c.putImageData(pix, 0, 0)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  map.wrapS = map.wrapT = T.RepeatWrapping
  return map
}

export function apron(scene: T.Scene) {
  const map = pavement()
  const concrete = new T.MeshStandardMaterial({ map, roughness: .91, bumpMap: map, bumpScale: .009 })
  // L-shaped quay. Its right arm carries the road past the water.
  function pad(x: number, z: number, width: number, depth: number) {
    const geo = new T.PlaneGeometry(width, depth)
    const uv = geo.attributes.uv
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (x + 16 + uv.getX(i) * width) / span, (edge - z - depth + uv.getY(i) * depth) / span)
    }
    const floor = new T.Mesh(geo, concrete)
    floor.rotation.x = -Math.PI / 2
    floor.position.set(x + width / 2, 0, z + depth / 2)
    floor.receiveShadow = true
    scene.add(floor)
  }
  pad(-96, edge, 192, 128)
  pad(2, edge - 128, 94, 128)
}
