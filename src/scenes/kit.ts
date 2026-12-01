import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

/*
 * A kit for furnishing a room in detail without paying for it in draw calls.
 *
 * Everything is built from small primitives placed in the room's space (with groups for props
 * built in their own space and set down turned). Each piece has a look: a solid colour with a
 * surface finish, light itself, glass, print from the room's texture atlas, a patch of thrown
 * light, or a soft shadow. Colours ride on the vertices, so all the solids of one finish (however
 * many colours) are one material, and at the end each material's pieces merge into one mesh: a
 * room of a few thousand parts draws in about a dozen calls.
 */

export type Finish = 'fabric' | 'matte' | 'satin' | 'gloss' | 'metal' | 'chrome'
const FINISH: Record<Finish, [rough: number, metal: number]> = {
  fabric: [0.95, 0],
  matte: [0.8, 0],
  satin: [0.55, 0.04],
  gloss: [0.28, 0.06],
  metal: [0.32, 0.75],
  chrome: [0.16, 0.95],
}

/** A rectangle of an atlas, in UV space. */
export interface Region {
  u0: number
  v0: number
  u1: number
  v1: number
}
/** Slice i of n across a region. */
export const sub = (r: Region, i: number, n: number): Region => ({
  u0: r.u0 + ((r.u1 - r.u0) * i) / n,
  u1: r.u0 + ((r.u1 - r.u0) * (i + 1)) / n,
  v0: r.v0,
  v1: r.v1,
})

export interface Look {
  mat: THREE.Material
  /** Vertex colour (for materials that use them). */
  c?: THREE.Color
  /** Vertex alpha (for the shadow material). */
  a?: number
  /** Where in the material's texture this piece's UVs land. */
  r?: Region
}

const shared = new Map<string, THREE.Material>()
function once<T extends THREE.Material>(key: string, make: () => T): T {
  let m = shared.get(key) as T | undefined
  if (!m) shared.set(key, (m = make()))
  return m
}

/** A solid colour with a finish. */
export const S = (hex: number, f: Finish = 'satin'): Look => ({
  mat: once(`solid-${f}`, () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: FINISH[f][0], metalness: FINISH[f][1] })),
  c: new THREE.Color(hex),
})
/** Light itself (bulbs, lit shades, LED strips): unlit; past about 1.35 it blooms. */
export const G = (hex: number, i = 1.6): Look => ({
  mat: once('glow', () => new THREE.MeshBasicMaterial({ vertexColors: true })),
  c: new THREE.Color(hex).multiplyScalar(i),
})
/** Clear glass, faintly tinted. */
export const GL = (hex = 0xcfe0e8): Look => ({
  mat: once(
    'glass',
    () => new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.16, roughness: 0.06, metalness: 0.3, depthWrite: false }),
  ),
  c: new THREE.Color(hex),
})
/** A material of its own (a tiled floor, say): its own draw call. */
export const M = (mat: THREE.Material): Look => ({ mat })

// Soft light and shadow patches share one small texture: a round blob on the left, a straight
// fade (full at the bottom edge) on the right.
let decal: THREE.CanvasTexture | null = null
function decalTexture(): THREE.CanvasTexture {
  if (decal) return decal
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 128
  const x = c.getContext('2d')!
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 62)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.4, 'rgba(255,255,255,0.6)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  x.fillStyle = g
  x.fillRect(0, 0, 128, 128)
  const l = x.createLinearGradient(0, 124, 0, 4)
  l.addColorStop(0, 'rgba(255,255,255,1)')
  l.addColorStop(0.35, 'rgba(255,255,255,0.45)')
  l.addColorStop(1, 'rgba(255,255,255,0)')
  x.fillStyle = l
  x.fillRect(136, 0, 120, 128)
  decal = new THREE.CanvasTexture(c)
  return decal
}
const BLOB: Region = { u0: 0.01, v0: 0.01, u1: 0.49, v1: 0.99 }
const FADE: Region = { u0: 0.56, v0: 0.03, u1: 0.98, v1: 0.97 }
const decalMat = (blend: 'light' | 'shade') =>
  once(`decal-${blend}`, () => {
    const m = new THREE.MeshBasicMaterial({
      map: decalTexture(),
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      blending: blend === 'light' ? THREE.AdditiveBlending : THREE.NormalBlending,
    })
    if (blend === 'shade') {
      m.color.set(0x000000)
      m.userData.alpha = true
    }
    m.userData.order = blend === 'shade' ? 1 : 2
    return m
  })

/** A canvas the room draws its printed things into (covers, rugs, signs), packed in rows. */
export class Atlas {
  readonly canvas = document.createElement('canvas')
  readonly ctx: CanvasRenderingContext2D
  readonly texture: THREE.CanvasTexture
  private x = 0
  private y = 0
  private row = 0

  constructor(readonly size = 1024) {
    this.canvas.width = this.canvas.height = size
    this.ctx = this.canvas.getContext('2d')!
    this.texture = new THREE.CanvasTexture(this.canvas)
    this.texture.colorSpace = THREE.SRGBColorSpace
    this.texture.anisotropy = 8
  }

  /** Draw something w × h (the callback draws from 0,0) and get back where it is. */
  draw(w: number, h: number, paint: (x: CanvasRenderingContext2D, w: number, h: number) => void, bg = '#777'): Region {
    const pad = 4
    if (this.x + w + pad * 2 > this.size) {
      this.x = 0
      this.y += this.row
      this.row = 0
    }
    if (w + pad * 2 > this.size || this.y + h + pad * 2 > this.size) throw new Error('atlas full')
    const x = this.ctx
    const x0 = this.x + pad
    const y0 = this.y + pad
    x.save()
    x.fillStyle = bg
    x.fillRect(this.x, this.y, w + pad * 2, h + pad * 2)
    x.translate(x0, y0)
    x.beginPath()
    x.rect(0, 0, w, h)
    x.clip()
    paint(x, w, h)
    x.restore()
    this.x += w + pad * 2
    this.row = Math.max(this.row, h + pad * 2)
    const s = this.size
    return { u0: x0 / s, u1: (x0 + w) / s, v0: 1 - (y0 + h) / s, v1: 1 - y0 / s }
  }
}

export type V3 = [number, number, number]
export type Facing = 'x' | '-x' | 'z' | '-z' | 'up' | 'down'
const FACE: Record<Facing, V3> = {
  x: [0, Math.PI / 2, 0],
  '-x': [0, -Math.PI / 2, 0],
  z: [0, 0, 0],
  '-z': [0, Math.PI, 0],
  up: [-Math.PI / 2, 0, 0],
  down: [Math.PI / 2, 0, 0],
}
/** The two in-plane axes of a facing (for light and shadow patches). */
const AXES: Record<Facing, [V3, V3]> = {
  x: [[0, 0, -1], [0, 1, 0]],
  '-x': [[0, 0, 1], [0, 1, 0]],
  z: [[1, 0, 0], [0, 1, 0]],
  '-z': [[-1, 0, 0], [0, 1, 0]],
  up: [[1, 0, 0], [0, 0, -1]],
  down: [[1, 0, 0], [0, 0, 1]],
}

/** A flat quad centred on the origin, spanning w along `a` and h along `b`. */
function quad(w: number, h: number, a: V3, b: V3): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry()
  const p: number[] = []
  const corner = (su: number, sv: number) => [0, 1, 2].map((i) => (a[i]! * w * su) / 2 + (b[i]! * h * sv) / 2)
  const n = [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!]
  const corners: Array<[number, number]> = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, -1],
    [1, 1],
    [-1, 1],
  ]
  const uv: number[] = []
  const nor: number[] = []
  for (const [su, sv] of corners) {
    p.push(...corner(su, sv))
    uv.push((su + 1) / 2, (sv + 1) / 2)
    nor.push(...n)
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  return g
}

const WHITE = new THREE.Color(1, 1, 1)
const tmpQ = new THREE.Quaternion()
const tmpE = new THREE.Euler()
const tmpP = new THREE.Vector3()
const tmpS = new THREE.Vector3()

export class Kit {
  /** The room's own printed things. */
  readonly atlas = new Atlas(1024)
  private printMat: THREE.MeshStandardMaterial | null = null
  private parts: Array<{ geo: THREE.BufferGeometry; look: Look }> = []
  private stack: THREE.Matrix4[] = [new THREE.Matrix4()]

  constructor(readonly r: () => number) {}

  /** Print from the room's atlas (multiplied by a tint). */
  P(region: Region, tint: number | THREE.Color = 0xffffff): Look {
    if (!this.printMat) {
      this.printMat = new THREE.MeshStandardMaterial({ map: this.atlas.texture, vertexColors: true, roughness: 0.72 })
      // Printed paper is flat: no relief from the picture.
      this.printMat.userData.flat = true
    }
    return { mat: this.printMat, c: tint instanceof THREE.Color ? tint : new THREE.Color(tint), r: region }
  }

  private matrix(x: number, y: number, z: number, rot?: V3, scale?: V3): THREE.Matrix4 {
    tmpE.set(rot?.[0] ?? 0, rot?.[1] ?? 0, rot?.[2] ?? 0)
    tmpQ.setFromEuler(tmpE)
    tmpP.set(x, y, z)
    tmpS.set(scale?.[0] ?? 1, scale?.[1] ?? 1, scale?.[2] ?? 1)
    return new THREE.Matrix4().compose(tmpP, tmpQ, tmpS).premultiply(this.stack[this.stack.length - 1]!)
  }

  /** Set down a geometry with a look, at (x, y, z), turned and scaled. */
  add(geo: THREE.BufferGeometry, look: Look, x: number, y: number, z: number, rot?: V3, scale?: V3): void {
    const g = geo.index ? geo.toNonIndexed() : geo
    g.applyMatrix4(this.matrix(x, y, z, rot, scale))
    this.parts.push({ geo: g, look })
  }

  /** Build something in its own space: origin at (x, y, z), turned by ry (and rx, rz). */
  group(x: number, y: number, z: number, ry: number, build: () => void, rx = 0, rz = 0): void {
    this.stack.push(this.matrix(x, y, z, [rx, ry, rz]))
    build()
    this.stack.pop()
  }

  box(w: number, h: number, d: number, look: Look, x: number, y: number, z: number, rot?: V3): void {
    this.add(new THREE.BoxGeometry(w, h, d), look, x, y, z, rot)
  }

  cyl(
    r: number,
    h: number,
    look: Look,
    x: number,
    y: number,
    z: number,
    o: { r2?: number; seg?: number; rot?: V3; open?: boolean; arc?: [number, number] } = {},
  ): void {
    const g = new THREE.CylinderGeometry(r, o.r2 ?? r, h, o.seg ?? 14, 1, o.open ?? false, o.arc?.[0] ?? 0, o.arc?.[1] ?? Math.PI * 2)
    this.add(g, look, x, y, z, o.rot)
  }

  ball(r: number, look: Look, x: number, y: number, z: number, scale?: V3, seg = 12, rot?: V3): void {
    this.add(new THREE.SphereGeometry(r, seg, Math.max(5, Math.round(seg * 0.6))), look, x, y, z, rot, scale)
  }

  ring(R: number, tube: number, look: Look, x: number, y: number, z: number, rot?: V3, arc = Math.PI * 2, seg = 24): void {
    this.add(new THREE.TorusGeometry(R, tube, 6, seg, arc), look, x, y, z, rot)
  }

  /** Turned on a lathe: a profile of [radius, height] points. */
  lathe(pts: Array<[number, number]>, look: Look, x: number, y: number, z: number, seg = 14, rot?: V3): void {
    this.add(new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), seg), look, x, y, z, rot)
  }

  plane(w: number, h: number, look: Look, x: number, y: number, z: number, face: Facing | V3 = 'z'): void {
    this.add(new THREE.PlaneGeometry(w, h), look, x, y, z, typeof face === 'string' ? FACE[face] : face)
  }

  /** Light thrown on a surface: a soft additive patch, w × h, centred at (x, y, z). */
  pool(w: number, h: number, hex: number, i: number, x: number, y: number, z: number, face: Facing = 'up'): void {
    const [a, b] = AXES[face]
    this.add(quad(w, h, a, b), { mat: decalMat('light'), c: new THREE.Color(hex).multiplyScalar(i), r: BLOB }, x, y, z)
  }

  /** A soft contact shadow, w × h, under something standing at (x, y, z). */
  shadow(w: number, h: number, x: number, y: number, z: number, a = 0.5, face: Facing = 'up'): void {
    const [ax, bx] = AXES[face]
    this.add(quad(w, h, ax, bx), { mat: decalMat('shade'), a, r: BLOB }, x, y, z)
  }

  /**
   * Darkening into a corner: a strip `len` long and `wide` across, darkest along the edge at
   * (x, y, z) and fading out along `out`; `along` is the edge's direction.
   */
  fade(len: number, wide: number, x: number, y: number, z: number, along: V3, out: V3, a = 0.45): void {
    const g = quad(len, wide, along, out)
    // Move the dark edge (v = 0) to the given point.
    g.translate((out[0] * wide) / 2, (out[1] * wide) / 2, (out[2] * wide) / 2)
    this.add(g, { mat: decalMat('shade'), a, r: FADE }, x, y, z)
  }

  /** Merge everything placed, one mesh per material. */
  bake(): THREE.Mesh[] {
    const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>()
    for (const { geo, look } of this.parts) {
      for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') geo.deleteAttribute(k)
      const uv = geo.attributes.uv as THREE.BufferAttribute
      const reg = look.r
      if (reg) {
        for (let i = 0; i < uv.count; i++) uv.setXY(i, reg.u0 + uv.getX(i) * (reg.u1 - reg.u0), reg.v0 + uv.getY(i) * (reg.v1 - reg.v0))
      }
      const mat = look.mat as THREE.Material & { vertexColors?: boolean }
      if (mat.vertexColors) {
        const n = geo.attributes.position!.count
        const size = mat.userData.alpha ? 4 : 3
        const c = look.c ?? WHITE
        const arr = new Float32Array(n * size)
        for (let i = 0; i < n; i++) {
          arr[i * size] = c.r
          arr[i * size + 1] = c.g
          arr[i * size + 2] = c.b
          if (size === 4) arr[i * size + 3] = look.a ?? 1
        }
        geo.setAttribute('color', new THREE.BufferAttribute(arr, size))
      }
      const list = byMat.get(look.mat) ?? []
      list.push(geo)
      byMat.set(look.mat, list)
    }
    const meshes: THREE.Mesh[] = []
    for (const [mat, geos] of byMat) {
      const merged = mergeGeometries(geos, false)
      for (const g of geos) g.dispose()
      if (!merged) continue
      merged.computeBoundingSphere()
      const mesh = new THREE.Mesh(merged, mat)
      mesh.renderOrder = (mat.userData.order as number | undefined) ?? 0
      meshes.push(mesh)
    }
    this.parts = []
    this.atlas.texture.needsUpdate = true
    return meshes
  }
}
