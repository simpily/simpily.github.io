import * as THREE from 'three'
import data from '../data/causeway-bay.json'
import { billboards, facade, ground, officeFacade, rng, roof, shopfronts, tenementFacade } from '../textures'

/*
 * The real Causeway Bay, from OpenStreetMap footprints (© OpenStreetMap contributors, ODbL).
 * Footprints and roads are real; heights come from the map's floor counts where it has them and
 * are made up otherwise. Facades, shopfronts, rooftops and billboards are drawn in code.
 *
 * All walls of one style share one material and one mesh, so the whole district is a handful of
 * draw calls. UVs are laid out in metres along each wall, so windows stay to scale everywhere.
 */

interface Footprint {
  p: [number, number][]
  levels: number | null
  height: number | null
  kind: string
  minLevel: number
}
interface Road {
  p: [number, number][]
  w: number
  raised: number
  kind: string
  name?: string
}
const DATA = data as unknown as { roadX: number; buildings: Footprint[]; roads: Road[] }

export const ROAD_X = DATA.roadX

/** A rectangle (scene x and z) that the hand-built street covers; map roads inside it are skipped. */
export interface Corridor {
  x0: number
  x1: number
  z0: number
  z1: number
}

type Style = 'office' | 'tenement' | 'residential'

class Bucket {
  pos: number[] = []
  nor: number[] = []
  uv: number[] = []
  quad(
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    d: THREE.Vector3,
    n: THREE.Vector3,
    uvs: [number, number, number, number, number, number, number, number],
  ) {
    // a-b along the bottom, d-c along the top; triangles a b c, a c d face along n.
    for (const v of [a, b, c, a, c, d]) this.pos.push(v.x, v.y, v.z)
    for (let i = 0; i < 6; i++) this.nor.push(n.x, n.y, n.z)
    const [au, av, bu, bv, cu, cv, du, dv] = uvs
    this.uv.push(au, av, bu, bv, cu, cv, au, av, cu, cv, du, dv)
  }
  mesh(mat: THREE.Material): THREE.Mesh | null {
    if (this.pos.length === 0) return null
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.computeBoundingSphere()
    return new THREE.Mesh(g, mat)
  }
}

/**
 * A rectangle cut out of the ground floors (a shop set into a building), in its own frame: the
 * centre (cx, cz), the yaw of its local +x axis, and its local x and z extents.
 */
export interface Hole {
  cx: number
  cz: number
  yaw: number
  x0: number
  x1: number
  z0: number
  z1: number
}

/** The centreline pieces of a named street from the map. */
export function roadsNamed(name: string): [number, number][][] {
  return DATA.roads.filter((r) => r.name === name).map((r) => r.p)
}

/** Every footprint edge, for wall lookups before the city is built. */
const ALL_EDGES: Array<[number, number, number, number]> = []
for (const b of DATA.buildings) {
  if (b.kind === 'roof' || b.kind === 'bridge') continue
  for (let i = 0; i < b.p.length; i++) {
    const [x1, z1] = b.p[i]!
    const [x2, z2] = b.p[(i + 1) % b.p.length]!
    ALL_EDGES.push([x1, z1, x2, z2])
  }
}

/** Distance from (ox, oz) along (dx, dz) to the first building wall, or null within `max`. */
export function rayWall(ox: number, oz: number, dx: number, dz: number, max = 20): number | null {
  let best = max
  for (const [x1, z1, x2, z2] of ALL_EDGES) {
    const ex = x2 - x1
    const ez = z2 - z1
    const den = dx * ez - dz * ex
    if (Math.abs(den) < 1e-9) continue
    const t = ((x1 - ox) * ez - (z1 - oz) * ex) / den
    const u = ((x1 - ox) * dz - (z1 - oz) * dx) / den
    if (u >= 0 && u <= 1 && t > 0.2 && t < best) best = t
  }
  return best < max ? best : null
}

export function buildRealCity(opts: {
  corridor: Corridor
  lowTier: boolean
  holes: Hole[]
  skipRoad: (x: number, z: number) => boolean
  /** Openings in the ground under everything (world x and z): the stairs down to the station. */
  floorHoles?: { x0: number; x1: number; z0: number; z1: number }[]
}) {
  const { corridor, lowTier, holes, skipRoad, floorHoles = [] } = opts
  const group = new THREE.Group()
  const r = rng(852)

  // ---- materials ----------------------------------------------------------------------------------
  const lit = (t: { map: THREE.Texture; glow: THREE.Texture }, intensity: number, rough: number, metal = 0.05) =>
    new THREE.MeshStandardMaterial({
      map: t.map,
      emissive: 0xffffff,
      emissiveMap: t.glow,
      emissiveIntensity: intensity,
      roughness: rough,
      metalness: metal,
    })
  const styles: Record<Style, THREE.MeshStandardMaterial[]> = {
    residential: [
      lit(facade(1, '#7a838d', 0.34), 1.5, 0.62),
      lit(facade(2, '#a3998a', 0.3), 1.5, 0.62),
      lit(facade(3, '#6e7d79', 0.36), 1.5, 0.62),
      lit(facade(5, '#9aa3a8', 0.3), 1.5, 0.62),
    ],
    tenement: [
      lit(tenementFacade(11, '#8fb5a3'), 1.4, 0.8),
      lit(tenementFacade(12, '#c99a9a'), 1.4, 0.8),
      lit(tenementFacade(13, '#d1bd84'), 1.4, 0.8),
    ],
    office: [lit(officeFacade(21, '#20384a'), 1.6, 0.18, 0.6), lit(officeFacade(22, '#2c3540'), 1.6, 0.18, 0.6)],
  }
  const podium = lit(shopfronts(31), 1.2, 0.5)
  const roofMat = new THREE.MeshStandardMaterial({ map: roof(41), roughness: 0.95 })
  const buckets = new Map<THREE.Material, Bucket>()
  const bucket = (m: THREE.Material) => {
    let b = buckets.get(m)
    if (!b) {
      b = new Bucket()
      buckets.set(m, b)
    }
    return b
  }

  // Instanced details collected while walking the footprints.
  const acs: THREE.Matrix4[] = []
  // Real relief on the walls near the walk: ledges, pilasters, fins and cornices, as boxes.
  const ledgeMat = new THREE.MeshStandardMaterial({ color: 0x9b968c, roughness: 0.8, side: THREE.DoubleSide })
  const finMat = new THREE.MeshStandardMaterial({ color: 0x59606a, roughness: 0.35, metalness: 0.6, side: THREE.DoubleSide })
  /**
   * A box standing proud of a wall: along the wall from s0 to s1 (metres from the edge's start),
   * from y0 to y1, sticking out `out` metres along the wall's outward normal.
   */
  const relief3d = (
    mat: THREE.Material,
    x1: number,
    z1: number,
    dx: number,
    dz: number,
    n: THREE.Vector3,
    s0: number,
    s1: number,
    y0: number,
    y1: number,
    out: number,
  ) => {
    const b = bucket(mat)
    const P = (s: number, y: number, o: number) => new THREE.Vector3(x1 + dx * s + n.x * o, y, z1 + dz * s + n.z * o)
    const u: [number, number, number, number, number, number, number, number] = [0, 0, 1, 0, 1, 1, 0, 1]
    const along = new THREE.Vector3(dx, 0, dz)
    const up = new THREE.Vector3(0, 1, 0)
    b.quad(P(s0, y0, out), P(s1, y0, out), P(s1, y1, out), P(s0, y1, out), n, u) // front
    b.quad(P(s0, y1, 0), P(s1, y1, 0), P(s1, y1, out), P(s0, y1, out), up, u) // top
    b.quad(P(s0, y0, 0), P(s1, y0, 0), P(s1, y0, out), P(s0, y0, out), up.clone().negate(), u) // bottom
    b.quad(P(s0, y0, 0), P(s0, y0, out), P(s0, y1, out), P(s0, y1, 0), along.clone().negate(), u) // ends
    b.quad(P(s1, y0, 0), P(s1, y0, out), P(s1, y1, out), P(s1, y1, 0), along, u)
  }
  const tanks: THREE.Matrix4[] = []
  const huts: THREE.Matrix4[] = []
  const masts: THREE.Vector3[] = []
  const canopies: Array<[THREE.Vector3, THREE.Vector3, THREE.Vector3]> = []
  const boards: Array<{ mid: THREE.Vector3; n: THREE.Vector3; len: number; top: number }> = []
  const edges: Array<[number, number, number, number]> = [] // for facade lookups

  const m4 = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  const near = (x: number, z: number, d: number) => Math.hypot(x - ROAD_X, z + 30) < d

  for (const b of DATA.buildings) {
    const p = b.p
    // Height: real floor counts where the map has them, otherwise something plausible.
    let floors = b.levels ?? (b.height ? Math.round(b.height / 3.1) : 0)
    if (!floors) floors = b.kind === 'roof' ? 1 : 6 + Math.floor(r() * 22)
    if (b.kind === 'construction') floors = 2
    const base = b.kind === 'bridge' ? 5 : b.kind === 'roof' ? 3.9 : b.minLevel > 0 ? 4.5 + (b.minLevel - 1) * 3 : 0
    const top = b.kind === 'roof' ? 4.2 : b.kind === 'bridge' ? 8 : b.height ?? 4.5 + Math.max(0, floors - 1) * 3
    const style: Style =
      ['commercial', 'office', 'hotel', 'retail'].includes(b.kind) && floors >= 12
        ? 'office'
        : floors <= 9
          ? 'tenement'
          : 'residential'
    const pool = styles[style]
    const wallMat = pool[Math.floor(r() * pool.length)]!

    // Orientation: positive area means counter-clockwise in (x, z), interior on the left.
    let area = 0
    let cx = 0
    let cz = 0
    for (let i = 0; i < p.length; i++) {
      const [x1, z1] = p[i]!
      const [x2, z2] = p[(i + 1) % p.length]!
      area += x1 * z2 - x2 * z1
      cx += x1
      cz += z1
    }
    area /= 2
    cx /= p.length
    cz /= p.length
    const ccw = area > 0

    let cum = 0
    for (let i = 0; i < p.length; i++) {
      const [x1, z1] = p[i]!
      const [x2, z2] = p[(i + 1) % p.length]!
      const dx = x2 - x1
      const dz = z2 - z1
      const len = Math.hypot(dx, dz)
      if (len < 0.05) continue
      edges.push([x1, z1, x2, z2])
      // Outward normal.
      const n = ccw ? new THREE.Vector3(dz / len, 0, -dx / len) : new THREE.Vector3(-dz / len, 0, dx / len)
      // Wind each quad so its front face points along n (FrontSide only: from inside a building,
      // such as the stair tunnel under Hysan Place, its walls are invisible).
      const flip = (-dz * n.x + dx * n.z) / len < 0
      /** The part of this wall between t0 and t1 along the edge, from y0 to y1. */
      const wallPart = (y0: number, y1: number, mat: THREE.Material, tu: number, tv: number, v0: number, t0 = 0, t1 = 1) => {
        const p0 = [x1 + dx * t0, z1 + dz * t0]
        const p1 = [x1 + dx * t1, z1 + dz * t1]
        const A = flip ? p1 : p0
        const B = flip ? p0 : p1
        const uA = cum + len * (flip ? t1 : t0)
        const uB = cum + len * (flip ? t0 : t1)
        bucket(mat).quad(
          new THREE.Vector3(A[0]!, y0, A[1]!),
          new THREE.Vector3(B[0]!, y0, B[1]!),
          new THREE.Vector3(B[0]!, y1, B[1]!),
          new THREE.Vector3(A[0]!, y1, A[1]!),
          n,
          [uA / tu, (y0 - v0) / tv, uB / tu, (y0 - v0) / tv, uB / tu, (y1 - v0) / tv, uA / tu, (y1 - v0) / tv],
        )
      }
      const wall = (y0: number, y1: number, mat: THREE.Material, tu: number, tv: number, v0: number) =>
        wallPart(y0, y1, mat, tu, tv, v0)
      /** Ground-floor wall, leaving out any stretch that falls inside a shop's hole. */
      const podiumWall = (y1: number) => {
        // Collect the parts of this edge inside any hole (Liang-Barsky in the hole's frame).
        const cuts: Array<[number, number]> = []
        for (const h of holes) {
          const c = Math.cos(h.yaw)
          const sn = Math.sin(h.yaw)
          const lx = (x: number, z: number) => (x - h.cx) * c - (z - h.cz) * sn
          const lz = (x: number, z: number) => (x - h.cx) * sn + (z - h.cz) * c
          const ax = lx(x1, z1)
          const az = lz(x1, z1)
          const ddx = lx(x2, z2) - ax
          const ddz = lz(x2, z2) - az
          let ta = 0
          let tb = 1
          let inside = true
          for (const [p, q] of [
            [-ddx, ax - h.x0],
            [ddx, h.x1 - ax],
            [-ddz, az - h.z0],
            [ddz, h.z1 - az],
          ] as const) {
            if (Math.abs(p) < 1e-9) {
              if (q < 0) inside = false
            } else {
              const t = q / p
              if (p < 0) ta = Math.max(ta, t)
              else tb = Math.min(tb, t)
            }
          }
          if (inside && tb > ta) cuts.push([ta, tb])
        }
        if (cuts.length === 0) {
          wallPart(0, y1, podium, 12, 4.5, 0)
          return
        }
        cuts.sort((a, b) => a[0] - b[0])
        let t = 0
        for (const [ta, tb] of cuts) {
          if (ta > t + 0.001) wallPart(0, y1, podium, 12, 4.5, 0, t, ta)
          // Above a shop opening the wall continues from the top of the shopfront.
          if (y1 > 4.6) wallPart(4.6, y1, podium, 12, 4.5, 0, Math.max(t, ta), tb)
          t = Math.max(t, tb)
        }
        if (t < 0.999) wallPart(0, y1, podium, 12, 4.5, 0, t, 1)
      }
      const podiumTop = Math.min(top, 4.5)
      if (base === 0 && b.kind !== 'roof') podiumWall(podiumTop)
      if (top > 4.5 || base > 0) wall(Math.max(base, 4.5 * (base === 0 ? 1 : 0)), top, wallMat, 6, 24, 4.5)
      if (b.kind === 'roof') wall(top - 0.3, top, roofMat, 8, 8, 0)
      // Parapet.
      if (top > 6) wall(top, top + 1.1, roofMat, 8, 8, 0)

      const mx = (x1 + x2) / 2
      const mz = (z1 + z2) / 2
      const facesStreet = Math.abs(n.x) > 0.8 && Math.sign(n.x) === Math.sign(ROAD_X - mx)
      // Nothing hangs off walls along the lane: the shops bring their own fronts there.
      const inCorridorZ = mz > corridor.z0 - 10 && mz < corridor.z1 + 10 && !skipRoad(mx, mz)
      // Canopy over the pavement along the street.
      if (base === 0 && facesStreet && inCorridorZ && Math.abs(mx - ROAD_X) < 22 && len > 3 && top > 8) {
        canopies.push([new THREE.Vector3(x1, 0, z1), new THREE.Vector3(x2, 0, z2), n])
      }
      // Billboard candidates: big walls on tall buildings facing the street.
      if (facesStreet && inCorridorZ && top > 28 && len > 11 && Math.abs(mx - ROAD_X) < 40) {
        boards.push({ mid: new THREE.Vector3(mx, 0, mz), n, len, top })
      }
      // Relief near the walk: a cornice over the shopfronts, then per style floor ledges and
      // pilasters (homes) or slim vertical fins (offices). Not along the lane, where the shops are.
      if (near(mx, mz, lowTier ? 90 : 140) && top > 8 && len > 2 && !skipRoad(mx, mz) && b.kind !== 'roof') {
        const ux = dx / len
        const uz = dz / len
        if (base === 0) relief3d(ledgeMat, x1, z1, ux, uz, n, 0, len, 4.35, 4.75, 0.45)
        const floorsUp = Math.min(Math.round((top - 4.5) / 3), 30)
        if (style === 'office') {
          for (let k = Math.ceil(cum / 1.5); k * 1.5 < cum + len; k++) {
            const sAt = k * 1.5 - cum
            if (sAt < 0.2 || sAt > len - 0.2) continue
            relief3d(finMat, x1, z1, ux, uz, n, sAt - 0.05, sAt + 0.05, 4.75, top, 0.28)
          }
        } else {
          for (let f = 1; f < floorsUp; f++) relief3d(ledgeMat, x1, z1, ux, uz, n, 0, len, 4.5 + f * 3 - 0.1, 4.5 + f * 3 + 0.06, 0.16)
          if (style === 'residential') {
            for (let k = Math.ceil(cum / 6); k * 6 < cum + len; k++) {
              const sAt = k * 6 - cum
              if (sAt < 0.3 || sAt > len - 0.3) continue
              relief3d(ledgeMat, x1, z1, ux, uz, n, sAt - 0.22, sAt + 0.22, 4.75, top, 0.14)
            }
          }
        }
      }
      // AC units under windows, near the walk only.
      if (style !== 'office' && near(mx, mz, lowTier ? 110 : 170) && top > 8) {
        const yaw = Math.atan2(n.x, n.z)
        q.setFromAxisAngle(up, yaw)
        const maxF = Math.min(Math.round((top - 4.5) / 3), 24)
        const prob = style === 'tenement' ? 0.14 : 0.22
        // Bay centres where the texture's windows are: every 1.5 m of running wall length.
        const first = Math.ceil(cum / 1.5 - 0.5)
        for (let k = first; (k + 0.5) * 1.5 < cum + len; k++) {
          const s = (k + 0.5) * 1.5 - cum
          if (s < 0.6 || s > len - 0.6) continue
          for (let f = 0; f < maxF; f++) {
            if (r() > prob) continue
            const t = s / len
            m4.compose(
              new THREE.Vector3(x1 + dx * t + n.x * 0.28, 4.5 + f * 3 + 0.5, z1 + dz * t + n.z * 0.28),
              q,
              new THREE.Vector3(1, 1, 1),
            )
            acs.push(m4.clone())
          }
        }
      }
      cum += len
    }

    // Roof.
    const contour = p.map(([x, z]) => new THREE.Vector2(x, z))
    const tris = THREE.ShapeUtils.triangulateShape(contour, [])
    const rb = bucket(roofMat)
    const yRoof = top
    const nUp = new THREE.Vector3(0, 1, 0)
    for (const [i0, i1, i2] of tris) {
      const a = p[i0]!
      let bb = p[i1]!
      let c = p[i2]!
      // Make the triangle face up.
      if ((bb[0] - a[0]) * (c[1] - a[1]) - (bb[1] - a[1]) * (c[0] - a[0]) > 0) [bb, c] = [c, bb]
      for (const v of [a, bb, c]) {
        rb.pos.push(v[0], yRoof, v[1])
        rb.nor.push(nUp.x, nUp.y, nUp.z)
        rb.uv.push(v[0] / 8, v[1] / 8)
      }
    }
    if (base > 0) {
      // Underside of raised structures (footbridges).
      for (const [i0, i1, i2] of tris) {
        for (const v of [p[i0]!, p[i1]!, p[i2]!]) {
          rb.pos.push(v[0], base, v[1])
          rb.nor.push(0, -1, 0)
          rb.uv.push(v[0] / 8, v[1] / 8)
        }
      }
    }

    // Rooftop clutter: water tanks, a stair hut, and a mast with a red light on the tallest.
    const footprint = Math.abs(area)
    if (top > 12 && footprint > 60 && b.kind !== 'roof') {
      const pick = () => {
        const v = p[Math.floor(r() * p.length)]!
        const k = 0.25 + r() * 0.35
        return [cx + (v[0] - cx) * k, cz + (v[1] - cz) * k] as const
      }
      const [hx, hz] = pick()
      m4.compose(new THREE.Vector3(hx, top + 1.4, hz), q.setFromAxisAngle(up, r() * 3), new THREE.Vector3(3 + r() * 2, 2.8, 3 + r() * 2))
      huts.push(m4.clone())
      const nTanks = 1 + Math.floor(r() * 3)
      for (let k = 0; k < nTanks; k++) {
        const [tx, tz] = pick()
        m4.compose(new THREE.Vector3(tx, top + 1.2, tz), q.identity(), new THREE.Vector3(1.4, 2.4, 1.4))
        tanks.push(m4.clone())
      }
      if (top > 75) masts.push(new THREE.Vector3(cx, top, cz))
    }
  }

  for (const [mat, b] of buckets) {
    const mesh = b.mesh(mat)
    if (mesh) group.add(mesh)
  }

  // ---- details ------------------------------------------------------------------------------------
  const inst = (geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[]) => {
    if (list.length === 0) return
    const m = new THREE.InstancedMesh(geo, mat, list.length)
    list.forEach((x, i) => m.setMatrixAt(i, x))
    m.computeBoundingSphere()
    group.add(m)
  }
  inst(
    new THREE.BoxGeometry(0.8, 0.5, 0.55),
    new THREE.MeshStandardMaterial({ color: 0xb7bcc2, roughness: 0.5, metalness: 0.4 }),
    acs,
  )
  inst(new THREE.CylinderGeometry(1, 1, 1, 12), new THREE.MeshStandardMaterial({ color: 0x8f9398, roughness: 0.6, metalness: 0.3 }), tanks)
  inst(new THREE.BoxGeometry(1, 1, 1), roofMat, huts)

  const beaconMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 0.3, 0.2) })
  if (masts.length) {
    const mastGeo = new THREE.CylinderGeometry(0.15, 0.3, 14, 6)
    mastGeo.translate(0, 7, 0)
    const mastMat = new THREE.MeshStandardMaterial({ color: 0x55585e, metalness: 0.7, roughness: 0.4 })
    const ms: THREE.Matrix4[] = []
    const bs: THREE.Matrix4[] = []
    for (const v of masts) {
      ms.push(new THREE.Matrix4().makeTranslation(v.x, v.y, v.z))
      bs.push(new THREE.Matrix4().makeTranslation(v.x, v.y + 14.2, v.z))
    }
    inst(mastGeo, mastMat, ms)
    inst(new THREE.SphereGeometry(0.45, 8, 6), beaconMat, bs)
  }

  // Canopies over the pavement, with a strip of light along the underside.
  {
    const slab = new Bucket()
    const strip = new Bucket()
    for (const [a, b, n] of canopies) {
      const depth = 1.8
      const y0 = 4.3
      const y1 = 4.55
      const a2 = a.clone().addScaledVector(n, depth)
      const b2 = b.clone().addScaledVector(n, depth)
      const at = (v: THREE.Vector3, y: number) => new THREE.Vector3(v.x, y, v.z)
      const len = a.distanceTo(b)
      const uv: [number, number, number, number, number, number, number, number] = [0, 0, len, 0, len, 1, 0, 1]
      // top, bottom and front edge; winding chosen per face so normals face outward
      const top = [at(a, y1), at(b, y1), at(b2, y1), at(a2, y1)] as const
      const fixUp = (pts: readonly THREE.Vector3[], normal: THREE.Vector3) => {
        const e1 = pts[1]!.clone().sub(pts[0]!)
        const e2 = pts[2]!.clone().sub(pts[0]!)
        return e1.cross(e2).dot(normal) >= 0 ? [...pts] : [pts[1]!, pts[0]!, pts[3]!, pts[2]!]
      }
      const t = fixUp(top, new THREE.Vector3(0, 1, 0))
      slab.quad(t[0]!, t[1]!, t[2]!, t[3]!, new THREE.Vector3(0, 1, 0), uv)
      const bot = fixUp([at(a, y0), at(b, y0), at(b2, y0), at(a2, y0)], new THREE.Vector3(0, -1, 0))
      slab.quad(bot[0]!, bot[1]!, bot[2]!, bot[3]!, new THREE.Vector3(0, -1, 0), uv)
      const fr = fixUp([at(a2, y0), at(b2, y0), at(b2, y1), at(a2, y1)], n)
      slab.quad(fr[0]!, fr[1]!, fr[2]!, fr[3]!, n, uv)
      const a3 = a.clone().addScaledVector(n, depth - 0.25)
      const b3 = b.clone().addScaledVector(n, depth - 0.25)
      const st = fixUp([at(a3, y0 - 0.02), at(b3, y0 - 0.02), at(b2, y0 - 0.02), at(a2, y0 - 0.02)], new THREE.Vector3(0, -1, 0))
      strip.quad(st[0]!, st[1]!, st[2]!, st[3]!, new THREE.Vector3(0, -1, 0), uv)
    }
    const s1 = slab.mesh(new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.6, metalness: 0.4 }))
    const s2 = strip.mesh(new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xfff0d6, emissiveIntensity: 0.9 }))
    if (s1) group.add(s1)
    if (s2) group.add(s2)
  }

  // LED billboards: a few, well spaced, on the tallest street-facing walls.
  const boardMats: THREE.MeshStandardMaterial[] = []
  {
    boards.sort((a, b) => b.top - a.top)
    const chosen: typeof boards = []
    for (const b of boards) {
      if (chosen.length >= 5) break
      if (chosen.some((c) => c.mid.distanceTo(b.mid) < 30)) continue
      chosen.push(b)
    }
    chosen.forEach((b, i) => {
      const t = billboards()
      const mat = new THREE.MeshStandardMaterial({
        color: 0x000000,
        emissive: 0xffffff,
        emissiveMap: t,
        emissiveIntensity: 1.05,
        roughness: 0.4,
      })
      mat.userData.phase = i * 1.7
      boardMats.push(mat)
      const w = Math.min(b.len - 2, 16)
      const h = w * 0.62
      const board = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat)
      board.position.copy(b.mid).addScaledVector(b.n, 0.35)
      board.position.y = 9 + r() * 6 + h / 2
      board.lookAt(board.position.clone().add(b.n))
      group.add(board)
      // frame
      const frame = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.6, h + 0.6, 0.3),
        new THREE.MeshStandardMaterial({ color: 0x1a1b1e, roughness: 0.6, metalness: 0.5 }),
      )
      frame.position.copy(board.position).addScaledVector(b.n, -0.2)
      frame.quaternion.copy(board.quaternion)
      group.add(frame)
    })
  }

  // ---- roads from the map ---------------------------------------------------------------------------
  const asphalt = ground(51, '#1b1d21')
  const roadMat = new THREE.MeshStandardMaterial({ map: asphalt.map, roughnessMap: asphalt.rough, roughness: 1 })
  const roads = new Bucket()
  const decks = new Bucket()
  const inCorridor = (x: number, z: number) =>
    (x > corridor.x0 && x < corridor.x1 && z > corridor.z0 && z < corridor.z1) || skipRoad(x, z)
  for (const road of DATA.roads) {
    const hw = road.w / 2
    for (let i = 0; i < road.p.length - 1; i++) {
      const [x1, z1] = road.p[i]!
      const [x2, z2] = road.p[i + 1]!
      if (inCorridor((x1 + x2) / 2, (z1 + z2) / 2)) continue
      const len = Math.hypot(x2 - x1, z2 - z1)
      if (len < 0.1) continue
      const nx = -(z2 - z1) / len
      const nz = (x2 - x1) / len
      // Extend each segment a little so joints overlap instead of leaving cracks.
      const ex = ((x2 - x1) / len) * hw * 0.5
      const ez = ((z2 - z1) / len) * hw * 0.5
      const y = road.raised ? 8 : 0.012
      const P = (x: number, z: number) => new THREE.Vector3(x, y, z)
      const a = P(x1 - ex - nx * hw, z1 - ez - nz * hw)
      const b = P(x1 - ex + nx * hw, z1 - ez + nz * hw)
      const c = P(x2 + ex + nx * hw, z2 + ez + nz * hw)
      const d = P(x2 + ex - nx * hw, z2 + ez - nz * hw)
      const e1 = b.clone().sub(a)
      const e2 = c.clone().sub(a)
      const flip = e1.cross(e2).y < 0
      const target = road.raised ? decks : roads
      const uvs: [number, number, number, number, number, number, number, number] = [
        a.x / 8, a.z / 8, b.x / 8, b.z / 8, c.x / 8, c.z / 8, d.x / 8, d.z / 8,
      ]
      if (flip) target.quad(b, a, d, c, new THREE.Vector3(0, 1, 0), [uvs[2], uvs[3], uvs[0], uvs[1], uvs[6], uvs[7], uvs[4], uvs[5]])
      else target.quad(a, b, c, d, new THREE.Vector3(0, 1, 0), uvs)
      if (road.raised) {
        // Deck edges and the underside, so flyovers read as solid.
        const lo = (v: THREE.Vector3) => new THREE.Vector3(v.x, y - 1.2, v.z)
        for (const [s, t] of [
          [a, d],
          [c, b],
        ] as const) {
          const n = new THREE.Vector3(s.x - (x1 + x2) / 2, 0, s.z - (z1 + z2) / 2).normalize()
          const q4 = [lo(s), lo(t), t, s]
          const ee1 = q4[1]!.clone().sub(q4[0]!)
          const ee2 = q4[2]!.clone().sub(q4[0]!)
          const good = ee1.cross(ee2).dot(n) >= 0
          const qq = good ? q4 : [q4[1]!, q4[0]!, q4[3]!, q4[2]!]
          decks.quad(qq[0]!, qq[1]!, qq[2]!, qq[3]!, n, [0, 0, 1, 0, 1, 1, 0, 1])
        }
      }
    }
  }
  const rm = roads.mesh(roadMat)
  if (rm) {
    rm.renderOrder = 0
    group.add(rm)
  }
  const dm = decks.mesh(new THREE.MeshStandardMaterial({ color: 0x5c5f64, roughness: 0.85, side: THREE.DoubleSide }))
  if (dm) group.add(dm)

  // Pavement everywhere else, just under the hand-built street.
  const paving = ground(52, '#34332f', true)
  const pm = new THREE.MeshStandardMaterial({ map: paving.map, roughnessMap: paving.rough, roughness: 1 })
  // Held back in depth, so the street's mirror a centimetre above always wins (far off they
  // flickered); and open over the stairs up from the station, which it would cut across.
  pm.polygonOffset = true
  pm.polygonOffsetFactor = 2
  pm.polygonOffsetUnits = 4
  const outline = new THREE.Shape()
  const [fx0, fx1, fz0, fz1] = [ROAD_X - 600, ROAD_X + 600, -630, 570]
  // In the plane's own space, before it is laid flat: x is x, y is -z.
  outline.moveTo(fx0, -fz1).lineTo(fx1, -fz1).lineTo(fx1, -fz0).lineTo(fx0, -fz0).closePath()
  for (const h of floorHoles) {
    const hole = new THREE.Path()
    hole.moveTo(h.x0, -h.z1).lineTo(h.x0, -h.z0).lineTo(h.x1, -h.z0).lineTo(h.x1, -h.z1).closePath()
    outline.holes.push(hole)
  }
  pm.map!.repeat.set(1 / 6, 1 / 6)
  pm.roughnessMap!.repeat.set(1 / 6, 1 / 6)
  const floor = new THREE.Mesh(new THREE.ShapeGeometry(outline), pm)
  floor.rotation.x = -Math.PI / 2
  floor.position.y = -0.01
  group.add(floor)

  /** The nearest building wall from the road centre along ±x at this z, for placing signs. */
  const facadeX = (z: number, side: 1 | -1): number | null => {
    let best = 80
    for (const [x1, z1, x2, z2] of edges) {
      if ((z1 - z) * (z2 - z) > 0 || z1 === z2) continue
      const t = (z - z1) / (z2 - z1)
      const x = x1 + (x2 - x1) * t
      const d = (x - ROAD_X) * side
      if (d > 2 && d < best) best = d
    }
    return best < 80 ? ROAD_X + side * best : null
  }

  return {
    group,
    facadeX,
    update(time: number) {
      beaconMat.visible = Math.floor(time * 0.8) % 2 === 0
      for (const m of boardMats) {
        const slot = Math.floor(time / 6 + (m.userData.phase as number)) % 4
        m.emissiveMap!.offset.y = slot * 0.25
      }
    },
  }
}
