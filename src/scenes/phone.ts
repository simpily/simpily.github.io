import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { Reveal } from './interiors/shared'

/*
 * A phone that wakes. In its own space the screen faces +z, the top is +y, the origin is its
 * middle. Opening it lights the screen: from asleep (black glass) to its lock screen; the page laid
 * over it then takes over.
 */

/** The lock screen: night over the harbour, the time, and a little line under it. */
function lockScreen(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 360
  c.height = 760
  const x = c.getContext('2d')!
  const g = x.createLinearGradient(0, 0, 0, 760)
  g.addColorStop(0, '#081325')
  g.addColorStop(0.55, '#123a3a')
  g.addColorStop(1, '#1f6b46')
  x.fillStyle = g
  x.fillRect(0, 0, 360, 760)
  // A skyline along the bottom, its windows lit.
  for (let b = 0; b < 12; b++) {
    const bx = b * 31 - 6
    const top = 520 + ((b * 53) % 110)
    x.fillStyle = '#06101c'
    x.fillRect(bx, top, 28, 760 - top)
    x.fillStyle = 'rgba(255,214,140,0.75)'
    for (let wy = top + 10; wy < 750; wy += 16) for (let wx = bx + 5; wx < bx + 24; wx += 8) if ((wx * 7 + wy * 13) % 5 < 2) x.fillRect(wx, wy, 4, 7)
  }
  x.fillStyle = '#f4f6f8'
  x.textAlign = 'center'
  x.font = '600 22px "Helvetica Neue", "PingFang HK", sans-serif'
  x.fillText('夜遊 · Night Wander', 180, 112)
  x.font = '200 104px "Helvetica Neue", sans-serif'
  x.fillText('00:47', 180, 214)
  x.font = '500 18px "Helvetica Neue", sans-serif'
  x.fillStyle = 'rgba(244,246,248,0.7)'
  x.fillText('Swipe up to open', 180, 712)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

export class Phone implements Reveal {
  readonly root = new THREE.Group()
  private readonly screen: THREE.MeshBasicMaterial
  private amount = 0
  /** The screen's size: a little in from the body all round. */
  private readonly sw: number
  private readonly sh: number

  constructor(
    readonly w = 0.072,
    readonly h = 0.152,
    readonly t = 0.0085,
    body = 0x2b3036,
  ) {
    const frame = new THREE.MeshStandardMaterial({ color: body, roughness: 0.32, metalness: 0.55 })
    const shell = new THREE.Mesh(new RoundedBoxGeometry(w, h, t, 3, 0.0075), frame)
    // The glass, black until it wakes, with rounded corners like the body's.
    this.sw = w - 0.006
    this.sh = h - 0.006
    const shape = new THREE.Shape()
    const r = 0.0065
    shape.moveTo(-this.sw / 2 + r, -this.sh / 2)
    shape.lineTo(this.sw / 2 - r, -this.sh / 2)
    shape.quadraticCurveTo(this.sw / 2, -this.sh / 2, this.sw / 2, -this.sh / 2 + r)
    shape.lineTo(this.sw / 2, this.sh / 2 - r)
    shape.quadraticCurveTo(this.sw / 2, this.sh / 2, this.sw / 2 - r, this.sh / 2)
    shape.lineTo(-this.sw / 2 + r, this.sh / 2)
    shape.quadraticCurveTo(-this.sw / 2, this.sh / 2, -this.sw / 2, this.sh / 2 - r)
    shape.lineTo(-this.sw / 2, -this.sh / 2 + r)
    shape.quadraticCurveTo(-this.sw / 2, -this.sh / 2, -this.sw / 2 + r, -this.sh / 2)
    const glassGeo = new THREE.ShapeGeometry(shape, 6)
    const uv = glassGeo.attributes.uv as THREE.BufferAttribute
    const pos = glassGeo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / this.sw + 0.5, pos.getY(i) / this.sh + 0.5)
    this.screen = new THREE.MeshBasicMaterial({ map: lockScreen(), color: 0x000000 })
    const glass = new THREE.Mesh(glassGeo, this.screen)
    glass.position.z = t / 2 + 0.0003
    // The camera bump on the back, and the buttons down the sides.
    const bump = new THREE.Mesh(new RoundedBoxGeometry(0.03, 0.032, 0.002, 2, 0.006), frame)
    bump.position.set(-w / 2 + 0.021, h / 2 - 0.022, -t / 2 - 0.001)
    const lensMat = new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: 0.15, metalness: 0.4 })
    const lenses = [-0.007, 0.007].map((dy) => {
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.0018, 16), lensMat)
      l.rotation.x = Math.PI / 2
      l.position.set(-w / 2 + 0.017, h / 2 - 0.022 + dy, -t / 2 - 0.0028)
      return l
    })
    const buttons = [0.03, 0.012, -0.004].map((y, i) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.0012, i === 0 ? 0.008 : 0.014, 0.003), frame)
      b.position.set(i === 0 ? w / 2 + 0.0004 : -w / 2 - 0.0004, y, 0)
      return b
    })
    for (const m of [frame, lensMat]) m.userData.flat = true
    this.root.add(shell, glass, bump, ...lenses, ...buttons)
  }

  /** 0 asleep .. 1 awake (the screen comes up in the second half, as it turns to you). */
  get open(): number {
    return this.amount
  }
  set open(f: number) {
    this.amount = f
    const lit = Math.min(1, Math.max(0, f * 1.6 - 0.3))
    this.screen.color.setScalar(lit)
  }

  get shown(): { w: number; h: number } {
    return { w: this.w, h: this.h }
  }
  get swing(): number {
    return 0
  }
  surface(): THREE.Vector3[] {
    const { sw, sh } = this
    const z = this.t / 2 + 0.0003
    return [new THREE.Vector3(-sw / 2, sh / 2, z), new THREE.Vector3(sw / 2, sh / 2, z), new THREE.Vector3(-sw / 2, -sh / 2, z), new THREE.Vector3(sw / 2, -sh / 2, z)]
  }
}
