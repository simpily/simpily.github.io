import * as THREE from 'three'
import type { Reveal } from './interiors/shared'

/*
 * A trophy that comes off its shelf. In its own space it faces +z, up is +y, and the origin is its
 * middle. Opening it brings a black plaque out from behind it (beside it on a wide screen, under
 * it on a tall one) for the page to be laid over; once it's out, the cup turns slowly on its base.
 */

/** A cup's profile, [radius, height] from the top of its base: the foot, a knotted stem, the bowl
 *  flaring to a rolled rim, and back down inside. */
export const CUP: Array<[number, number]> = [
  [0.034, 0],
  [0.03, 0.008],
  [0.013, 0.024],
  [0.011, 0.05],
  [0.02, 0.058],
  [0.02, 0.066],
  [0.012, 0.074],
  [0.016, 0.086],
  [0.04, 0.1],
  [0.06, 0.124],
  [0.07, 0.16],
  [0.073, 0.2],
  [0.078, 0.214],
  [0.072, 0.22],
  [0.066, 0.206],
  [0.05, 0.15],
  [0.001, 0.128],
]

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)

/** The plaque's face before the page covers it: gold rules and lines of engraving on black. */
function plaqueFace(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 340
  c.height = 400
  const x = c.getContext('2d')!
  const g = x.createLinearGradient(0, 0, 340, 400)
  g.addColorStop(0, '#17181c')
  g.addColorStop(0.5, '#0d0e11')
  g.addColorStop(1, '#16171b')
  x.fillStyle = g
  x.fillRect(0, 0, 340, 400)
  x.strokeStyle = 'rgba(226,186,98,0.75)'
  x.lineWidth = 1.5
  x.strokeRect(18, 18, 304, 364)
  x.fillStyle = '#e2ba62'
  x.textAlign = 'center'
  x.font = '600 13px Georgia, serif'
  x.fillText('H A L L   O F   F A M E', 170, 52)
  x.fillRect(120, 64, 100, 1.5)
  x.globalAlpha = 0.55
  for (let i = 0; i < 9; i++) {
    const y = 96 + i * 30
    x.fillRect(40, y, 90 + ((i * 37) % 60), 5)
    x.fillRect(250 - ((i * 23) % 30), y, 50 + ((i * 23) % 30), 5)
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

/** "CHAMPION" on a little gold plate. */
function plateFace(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 40
  const x = c.getContext('2d')!
  const g = x.createLinearGradient(0, 0, 128, 40)
  g.addColorStop(0, '#b8862e')
  g.addColorStop(0.5, '#f1d27a')
  g.addColorStop(1, '#a87726')
  x.fillStyle = g
  x.fillRect(0, 0, 128, 40)
  x.fillStyle = '#3a2a0c'
  x.textAlign = 'center'
  x.font = '700 15px Georgia, serif'
  x.fillText('CHAMPION', 64, 26)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

export class Trophy implements Reveal {
  readonly root = new THREE.Group()
  /** The trophy: it moves aside (and on a tall screen, shrinks) as the plaque comes out. */
  private readonly cup = new THREE.Group()
  /** Inside that, what turns on the base. */
  private readonly turn = new THREE.Group()
  private readonly plaque = new THREE.Group()
  private amount = 0
  private angle = 0
  private last = 0
  /** The trophy's width (handles and all) and height; the plaque's width, height and thickness. */
  readonly tw = 0.235
  readonly th = 0.3
  readonly pw = 0.34
  readonly ph = 0.4
  readonly pt = 0.014

  constructor(gold = 0xe2b44a) {
    const metal = new THREE.MeshStandardMaterial({ color: gold, metalness: 1, roughness: 0.22, side: THREE.DoubleSide })
    const black = new THREE.MeshStandardMaterial({ color: 0x0f1013, roughness: 0.28, metalness: 0.1 })
    const base = -this.th / 2
    // A two-step black base with a gold plate on its front.
    const lower = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.05, 0.11), black)
    lower.position.y = base + 0.025
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.03, 0.085), black)
    upper.position.y = base + 0.065
    const plateMat = new THREE.MeshStandardMaterial({ map: plateFace(), metalness: 0.6, roughness: 0.35 })
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.075, 0.024), plateMat)
    plate.position.set(0, base + 0.025, 0.0553)
    // The cup, turned, and its two handles.
    const bowl = new THREE.Mesh(new THREE.LatheGeometry(CUP.map(([r, h]) => new THREE.Vector2(r, h)), 28), metal)
    bowl.position.y = base + 0.08
    const handles = [-1, 1].map((s) => {
      const m = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.0065, 8, 16, Math.PI), metal)
      m.position.set(s * 0.072, base + 0.245, 0)
      m.rotation.z = -s * (Math.PI / 2)
      return m
    })
    this.turn.add(lower, upper, plate, bowl, ...handles)
    this.cup.add(this.turn)

    // The plaque: black lacquer in a thin gold frame.
    const { pw, ph, pt } = this
    // Lit a little from within, so the engraving reads in a dim room.
    const face = plaqueFace()
    const faceMat = new THREE.MeshStandardMaterial({ map: face, roughness: 0.35, emissive: 0xffffff, emissiveMap: face, emissiveIntensity: 0.3 })
    const board = new THREE.Mesh(new THREE.BoxGeometry(pw, ph, pt), [black, black, black, black, faceMat, black])
    const frameMat = new THREE.MeshStandardMaterial({ color: gold, metalness: 1, roughness: 0.3 })
    const edge = (w: number, h: number, x: number, y: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.004), frameMat)
      m.position.set(x, y, pt / 2 + 0.002)
      return m
    }
    this.plaque.add(board, edge(pw, 0.008, 0, ph / 2 - 0.004), edge(pw, 0.008, 0, -ph / 2 + 0.004), edge(0.008, ph, -pw / 2 + 0.004, 0), edge(0.008, ph, pw / 2 - 0.004, 0))
    this.plaque.visible = false
    for (const m of [metal, black, plateMat, faceMat, frameMat]) m.userData.flat = true
    this.root.add(this.plaque, this.cup)
  }

  /** Where everything goes once it's out: side by side on a wide screen; on a tall one the trophy,
   *  smaller, stands on top of the plaque. */
  private layout() {
    const { tw, th, pw, ph } = this
    if (innerWidth >= innerHeight) {
      const gap = 0.04
      const w = tw + gap + pw
      return { w, h: ph, cup: new THREE.Vector2(-w / 2 + tw / 2, -ph / 2 + th / 2), scale: 1, plaque: new THREE.Vector2(w / 2 - pw / 2, 0) }
    }
    const scale = 0.7
    const h = th * scale + ph
    return { w: pw, h, cup: new THREE.Vector2(0, h / 2 - (th * scale) / 2), scale, plaque: new THREE.Vector2(0, -h / 2 + ph / 2) }
  }

  /** 0 on its shelf .. 1 out, with its plaque. */
  get open(): number {
    return this.amount
  }
  set open(f: number) {
    this.amount = f
    const e = ease(clamp01(f))
    const L = this.layout()
    this.cup.position.set(L.cup.x * e, L.cup.y * e, 0)
    this.cup.scale.setScalar(1 + (L.scale - 1) * e)
    // From behind the trophy, small, out to its place.
    this.plaque.visible = e > 0.002
    this.plaque.position.set(L.plaque.x * e, L.plaque.y * e, -0.06 * (1 - e))
    this.plaque.scale.setScalar(0.3 + 0.7 * e)
  }

  get shown(): { w: number; h: number } {
    const { w, h } = this.layout()
    return { w, h }
  }
  get swing(): number {
    return 0
  }
  surface(): THREE.Vector3[] {
    const { plaque } = this.layout()
    const { pw, ph } = this
    const z = this.pt / 2 + 0.0045
    return [
      new THREE.Vector3(plaque.x - pw / 2, plaque.y + ph / 2, z),
      new THREE.Vector3(plaque.x + pw / 2, plaque.y + ph / 2, z),
      new THREE.Vector3(plaque.x - pw / 2, plaque.y - ph / 2, z),
      new THREE.Vector3(plaque.x + pw / 2, plaque.y - ph / 2, z),
    ]
  }

  /** Every frame: turning slowly while it's out, and back round to face front as it goes home. */
  spin(time: number): void {
    const dt = Math.min(0.1, Math.max(0, time - this.last))
    this.last = time
    if (this.amount >= 1) this.angle += dt * 0.6
    else {
      const home = Math.round(this.angle / (Math.PI * 2)) * Math.PI * 2
      this.angle += (home - this.angle) * Math.min(1, dt * 4)
    }
    this.turn.rotation.y = this.angle
  }
}
