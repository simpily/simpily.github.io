import * as THREE from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { RippleReflectorShader } from '../puddles'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { BEATS, smooth, span } from '../beats'
import { rain, sky, type World } from '../common'
import { buildTaxi, EYE } from '../taxi'
import { poseAt, type Key } from '../path'
import { DOORS_T, LOOKED_T, shopHoldT, SURFACE_T } from '../director'
import { SECTION_SHOPS, SHOPS } from '../shops'
import { billboards, bladeSign, dot, ground, rng, sign, tiles, type ShopSignSpec, type SignSpec } from '../textures'
import { makeAlley } from './alley'
import { buildRealCity, ROAD_X, type Hole } from './buildings'
import { buildShop, DEPTH, HALF } from './shops3d'
import { buildTrain } from './train'
import { peopleMaterial, person } from '../people'

/*
 * The first scene, in metres, +y up. The station platform is underground (floor y = -8) and runs
 * along z. A stair tunnel climbs west (-x) to an exit on the north pavement of Hennessy Road
 * (building fronts at x -23.6). The road runs along z with east at +z; the walk crosses it on a
 * zebra crossing at z ≈ 6 and turns into Jardine's Bazaar on the south side, where the shops
 * line both sides of the lane and the taxi waits at the far end.
 */

const PLATFORM_Y = -8
const STREET_TOP = 0.15 // pavement height

/** Floor height of the stair tunnel at x. */
const stairFloor = (x: number) => (x > -7 ? PLATFORM_Y : x > -23 ? PLATFORM_Y + (-7 - x) * 0.5 : 0)

/** Hennessy Road, measured from the map. */
const NEAR_FACE = -23.6 // north side, East Point Centre
const NEAR_KERB = -29.0
const FAR_KERB = -51.5
const FAR_FACE = -54.5 // south side

// The platform: watch the last train go (t 0 to 0.115, played on arrival).
const PLATFORM_KEYS: Key[] = [
  { t: 0, p: [-1.8, -6.4, 15], l: [3, -7.0, -30] },
  { t: 0.05, p: [-1.9, -6.4, 13], l: [3.4, -7.0, -42] },
  { t: 0.115, p: [-2.4, -6.4, 6.0], l: [-3.5, -6.4, -8] },
]

/**
 * The walk from the platform to the mouth of the lane: up the stairs, straight out of the exit
 * (clear of its walls before turning), and across Hennessy Road. Times are given out in
 * proportion to distance (see walkKeys), so the pace stays even.
 */
const WALK: Array<Pick<Key, 'p' | 'l'>> = [
  { p: [-2.4, -6.4, 6.0], l: [-3.5, -6.4, -8] },
  { p: [-3.4, -6.4, 1.4], l: [-10, -6.2, 0.1] },
  { p: [-6.2, -6.4, 0], l: [-14, -4.6, 0] },
  { p: [-15, -2.4, 0], l: [-23, 0.8, 0] },
  { p: [-23.2, 1.75, 0], l: [-34, 2.3, 0] },
  // Out through the exit (it ends at x -26.5) onto the pavement, short of the kerb: you stop here
  // and look around (see SURFACE) before turning toward the crossing.
  { p: [-28.2, 1.75, 0.6], l: [-44, 2.4, 4.6] },
  { p: [-30.6, 1.75, 2.4], l: [-44, 2.6, 6.5] },
  { p: [-38, 1.6, 5.8], l: [-55, 2.8, 9.5] },
  { p: [-47.5, 1.6, 6.2], l: [-60, 2.8, 16] },
]

/** Where you stand to look around after surfacing: the WALK key on the pavement outside the exit. */
const SURFACE = 5

/**
 * The look around once you're out on the street, as (share of the pause, yaw, pitch) in degrees
 * from straight ahead across the road: up at the towers, then a good long look along the road to
 * the left and back along it to the right, taking it in (the gaze drifts a little while it rests
 * there), then ahead again. Each glance eases in and settles before the next.
 */
const GLANCES: Array<[number, number, number]> = [
  [0, 0, 0],
  [0.12, 6, 24],
  [0.2, 9, 27],
  [0.31, 40, 10],
  [0.5, 46, 13],
  [0.62, -36, 8],
  [0.83, -43, 11],
  [1, 0, 0],
]

/** Spread keys between t0 and t1 by the distance walked, so the camera moves at a steady pace. */
function walkKeys(points: Array<Pick<Key, 'p' | 'l'>>, t0: number, t1: number): Key[] {
  const cum = [0]
  for (let i = 1; i < points.length; i++) {
    const [ax, ay, az] = points[i - 1]!.p
    const [bx, by, bz] = points[i]!.p
    cum.push(cum[i - 1]! + Math.hypot(bx - ax, by - ay, bz - az))
  }
  const total = cum[cum.length - 1]!
  return points.map((k, i) => ({ ...k, t: t0 + ((t1 - t0) * cum[i]!) / total }))
}


const Y_AXIS = new THREE.Vector3(0, 1, 0)
const gaze = new THREE.Vector3()
/** Standing on the pavement, k of the way through the look around: where to look. */
function lookAround(k: number, pos: THREE.Vector3, look: THREE.Vector3): void {
  const [p, l] = [WALK[SURFACE]!.p, WALK[SURFACE]!.l]
  pos.set(...p)
  let i = 0
  while (i < GLANCES.length - 2 && k > GLANCES[i + 1]![0]) i++
  const [k0, y0, p0] = GLANCES[i]!
  const [k1, y1, p1] = GLANCES[i + 1]!
  const u = smooth(Math.min(1, Math.max(0, (k - k0) / (k1 - k0))))
  const yaw = THREE.MathUtils.degToRad(y0 + (y1 - y0) * u)
  const pitch = THREE.MathUtils.degToRad(p0 + (p1 - p0) * u)
  // Straight ahead, turned by the glance, then tipped up by it.
  gaze.set(l[0] - p[0], l[1] - p[1], l[2] - p[2])
  const flat = Math.hypot(gaze.x, gaze.z)
  const elevation = Math.atan2(gaze.y, flat) + pitch
  gaze.y = 0
  gaze.normalize().applyAxisAngle(Y_AXIS, yaw).multiplyScalar(Math.cos(elevation))
  gaze.y = Math.sin(elevation)
  look.copy(pos).addScaledVector(gaze, 20)
}

export function buildCity(renderer: THREE.WebGLRenderer, lowTier: boolean): World {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x0b1322)
  scene.fog = new THREE.FogExp2(0x121d30, 0.0072)
  const pickables: THREE.Object3D[] = []
  const r = rng(2026)

  const sk = sky(900)
  sk.uniforms.uTop.value.set(0x050a18)
  sk.uniforms.uHorizon.value.set(0x24375a)
  scene.add(sk.mesh)

  // Generous sky and ground fill, so the dark still reads: night, not black.
  scene.add(new THREE.HemisphereLight(0x52689a, 0x1a1714, 1.25))

  // ---- helpers -------------------------------------------------------------------------------
  const add = <T extends THREE.Object3D>(o: T): T => {
    scene.add(o)
    return o
  }
  /** A box from min to max corners. */
  const slab = (
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    z0: number,
    z1: number,
    mat: THREE.Material | THREE.Material[],
  ) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat)
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
    return add(m)
  }
  const repeat = (t: THREE.Texture, x: number, y: number) => {
    const c = t.clone()
    c.repeat.set(x, y)
    c.needsUpdate = true
    return c
  }
  const glowMat = (color: THREE.ColorRepresentation, intensity: number) =>
    new THREE.MeshStandardMaterial({ color: 0x111111, emissive: color, emissiveIntensity: intensity })
  const signMat = (spec: SignSpec, intensity = 2.6) => {
    const t = sign(spec)
    return new THREE.MeshStandardMaterial({
      color: 0x050505,
      map: t,
      emissive: 0xffffff,
      emissiveMap: t,
      emissiveIntensity: intensity,
      roughness: 0.6,
    })
  }
  const metal = new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.55, metalness: 0.6 })

  // ---- the station -----------------------------------------------------------------------------
  const wallTex = tiles('#d8d2c0', '#2f7a5a')
  const wallMat = (len: number) =>
    new THREE.MeshStandardMaterial({ map: repeat(wallTex, len / 4, 1.2), roughness: 0.4 })
  const floorTex = ground(3, '#77736b', true)
  const platformMat = new THREE.MeshStandardMaterial({
    map: repeat(floorTex.map, 6.5 / 6, 110 / 6),
    roughness: 0.32,
    color: 0xbbbbbb,
  })
  slab(-5, 1.5, PLATFORM_Y - 1.4, PLATFORM_Y, -60, 50, platformMat)
  // Track bed and rails.
  slab(1.5, 6.5, -9.5, -9.3, -60, 50, new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.95 }))
  for (const x of [2.7, 4.1]) slab(x - 0.05, x + 0.05, -9.3, -9.1, -500, 50, metal)
  // Walls: the back wall has the stair opening at z -1.6..1.6.
  slab(-5.3, -5, PLATFORM_Y, -3.5, -60, -1.6, wallMat(58))
  slab(-5.3, -5, PLATFORM_Y, -3.5, 1.6, 50, wallMat(48))
  slab(-5.3, -5, -5.0, -3.5, -1.6, 1.6, wallMat(3))
  slab(6.5, 6.8, -9.5, -3.5, -60, 50, wallMat(110))
  slab(-5.3, 6.8, -9.5, -3.5, 50, 50.3, wallMat(12))
  slab(-5.3, 1.5, -9.5, -3.5, -60.3, -60, wallMat(7))
  slab(1.5, 6.8, -4.6, -3.5, -60.3, -60, wallMat(5))
  // The tunnel the train disappears into.
  const tunnel = new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: 1, side: THREE.BackSide })
  slab(1.5, 6.5, -9.5, -4.6, -560, -60, tunnel)
  // Ceiling and fluorescent strips.
  slab(-5.3, 6.8, -3.5, -3.2, -60, 50, new THREE.MeshStandardMaterial({ color: 0x2b2c2f, roughness: 0.8 }))
  const tubes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.06, 3.6), glowMat(0xeaf3ff, 3), 32)
  let n = 0
  const tmp = new THREE.Object3D()
  for (const x of [-3, 0.2]) {
    for (let z = -56; z <= 46 && n < 32; z += 7) {
      tmp.position.set(x, -3.56, z)
      tmp.updateMatrix()
      tubes.setMatrixAt(n++, tmp.matrix)
    }
  }
  tubes.count = n
  add(tubes)
  for (const z of [-28, -2, 24]) {
    const l = new THREE.PointLight(0xe6efff, 12, 0, 2)
    l.position.set(-1, -4.3, z)
    add(l)
  }
  // Columns along the back of the platform, each with a plinth and a capital. None stands in
  // front of the stair opening (z -1.6..1.6).
  const trim = new THREE.MeshStandardMaterial({ color: 0x3b3e44, roughness: 0.45, metalness: 0.5 })
  for (let z = -48; z <= 44; z += 12) {
    if (Math.abs(z) < 4) continue
    slab(-4.6, -3.8, PLATFORM_Y, -3.5, z - 0.4, z + 0.4, wallMat(1))
    slab(-4.7, -3.7, PLATFORM_Y, PLATFORM_Y + 0.3, z - 0.5, z + 0.5, trim)
    slab(-4.7, -3.7, -3.85, -3.5, z - 0.5, z + 0.5, trim)
  }

  // ---- station detail ---------------------------------------------------------------------------
  // Ceiling beams between the light runs, and a housing over every tube.
  const beamMat = new THREE.MeshStandardMaterial({ color: 0x34363b, roughness: 0.7, metalness: 0.2 })
  for (let z = -52.5; z <= 49; z += 7) slab(-5, 6.5, -3.82, -3.5, z - 0.18, z + 0.18, beamMat)
  for (const x of [-3, 0.2]) {
    for (let z = -56; z <= 46; z += 7) slab(x - 0.17, x + 0.17, -3.55, -3.5, z - 1.9, z + 1.9, trim)
  }
  // Cable trays along the track wall.
  slab(6.1, 6.5, -4.3, -4.2, -60, 50, trim)
  slab(6.1, 6.5, -4.75, -4.65, -60, 50, trim)
  // Sleepers under the rails, and the third rail.
  const sleeper = new THREE.InstancedMesh(
    new THREE.BoxGeometry(2.4, 0.12, 0.24),
    new THREE.MeshStandardMaterial({ color: 0x4a4744, roughness: 0.9 }),
    200,
  )
  {
    let k = 0
    for (let z = -120; z < 50 && k < 200; z += 0.85) {
      tmp.position.set(3.4, -9.26, z)
      tmp.updateMatrix()
      sleeper.setMatrixAt(k++, tmp.matrix)
    }
    sleeper.count = k
  }
  add(sleeper)
  slab(5.3, 5.45, -9.2, -9.05, -500, 50, metal)
  // The yellow safety line becomes a raised tactile strip.
  {
    const dots = document.createElement('canvas')
    dots.width = 64
    dots.height = 64
    const dx = dots.getContext('2d')!
    dx.fillStyle = '#c9a618'
    dx.fillRect(0, 0, 64, 64)
    dx.fillStyle = '#f2d23a'
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        dx.beginPath()
        dx.arc(8 + i * 16, 8 + j * 16, 5, 0, Math.PI * 2)
        dx.fill()
      }
    }
    const dt = new THREE.CanvasTexture(dots)
    dt.colorSpace = THREE.SRGBColorSpace
    dt.wrapS = dt.wrapT = THREE.RepeatWrapping
    dt.repeat.set(1, 110 / 0.4)
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 110), new THREE.MeshStandardMaterial({ map: dt, roughness: 0.6 }))
    strip.rotation.x = -Math.PI / 2
    strip.position.set(0.95, PLATFORM_Y + 0.012, -5)
    add(strip)
  }
  // Benches along the back wall, between the columns.
  const benchSeat = new THREE.MeshStandardMaterial({ color: 0x8e959c, roughness: 0.35, metalness: 0.7 })
  for (const z of [-42, -30, -18, 18, 30, 42]) {
    slab(-4.95, -4.4, PLATFORM_Y + 0.42, PLATFORM_Y + 0.47, z - 1.2, z + 1.2, benchSeat)
    slab(-4.98, -4.91, PLATFORM_Y + 0.47, PLATFORM_Y + 0.9, z - 1.2, z + 1.2, benchSeat)
    for (const o of [-1.0, 1.0]) slab(-4.85, -4.5, PLATFORM_Y, PLATFORM_Y + 0.42, z + o - 0.04, z + o + 0.04, trim)
  }
  // Advert light boxes set into the back wall, framed.
  {
    const ads = billboards()
    // Above the benches, clear of the columns.
    for (const [i, z] of [-30, -18, 18, 30].entries()) {
      const t = ads.clone()
      t.offset.y = (i % 4) * 0.25
      t.needsUpdate = true
      slab(-5.02, -4.86, -6.85, -4.95, z - 1.75, z + 1.75, trim)
      const panel = new THREE.Mesh(
        new THREE.PlaneGeometry(3.2, 1.6),
        new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.9 }),
      )
      panel.position.set(-4.85, -5.9, z)
      panel.rotation.y = Math.PI / 2
      add(panel)
    }
  }
  // A dark tiled skirting along the foot of the walls, standing 4 cm proud of the tiles (flush, it
  // shared the wall's plane and flickered).
  slab(-5.0, -4.96, PLATFORM_Y, PLATFORM_Y + 0.25, -60, -1.6, trim)
  slab(-5.0, -4.96, PLATFORM_Y, PLATFORM_Y + 0.25, 1.6, 50, trim)
  // Station name boards on the track wall.
  for (const z of [-24, 8, 34]) {
    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 1.5),
      signMat({ text: '海濱', sub: 'SEAFRONT', color: '#eef4ff' }, 1.4),
    )
    board.position.set(6.42, -6.2, z)
    board.rotation.y = -Math.PI / 2
    add(board)
    // A frame around the board, standing off the wall.
    slab(6.42, 6.5, -7.02, -6.92, z - 2.3, z + 2.3, trim)
    slab(6.42, 6.5, -5.48, -5.38, z - 2.3, z + 2.3, trim)
  }
  // The hanging departures board: the last train has gone.
  const departures = new THREE.Mesh(
    new THREE.PlaneGeometry(3.6, 0.9),
    signMat({ text: '尾班車已開出', sub: 'LAST TRAIN HAS DEPARTED', color: '#ffae3d' }, 2.2),
  )
  departures.position.set(-0.8, -4.55, 4.5)
  add(departures)
  slab(-0.85, -0.75, -4.1, -3.5, 4.45, 4.55, metal)

  // ---- the last train ---------------------------------------------------------------------------
  // Five carriages you can see into, lit inside, with passengers (train.ts). Floor at platform level.
  const built = buildTrain(-41)
  const train = built.group
  train.position.set(3.4, PLATFORM_Y + 0.8, 0)
  const tailLight = new THREE.PointLight(0xff2a2a, 10, 30, 2)
  tailLight.position.set(0, -0.6, built.tailZ + 1)
  train.add(tailLight)
  add(train)

  // ---- the stairs up ----------------------------------------------------------------------------
  const creamTiles = tiles('#e2dccb', '#c9a24a')
  const tunnelWall = new THREE.MeshStandardMaterial({ map: creamTiles, roughness: 0.45, side: THREE.DoubleSide })
  const profile = [-5, -7, -23, -26.5]
  /** A wall or ceiling strip following the stair profile. */
  const strip = (mode: 'wall' | 'ceiling', zSide: number) => {
    const pos: number[] = []
    const uv: number[] = []
    const idx: number[] = []
    let u = 0
    profile.forEach((x, i) => {
      const f = stairFloor(x)
      if (i > 0) u += Math.hypot(x - profile[i - 1]!, f - stairFloor(profile[i - 1]!))
      if (mode === 'wall') {
        pos.push(x, f - 0.4, zSide, x, f + 3.4, zSide)
        uv.push(u / 4, 0, u / 4, 3.8 / 4 / 1.2)
      } else {
        pos.push(x, f + 3.4, -1.6, x, f + 3.4, 1.6)
        uv.push(u / 4, 0, u / 4, 0.8)
      }
      if (i > 0) {
        const a = (i - 1) * 2
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
      }
    })
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    g.setIndex(idx)
    g.computeVertexNormals()
    return add(
      new THREE.Mesh(
        g,
        mode === 'wall' ? tunnelWall : new THREE.MeshStandardMaterial({ color: 0xcfcab9, side: THREE.DoubleSide }),
      ),
    )
  }
  // A centimetre inside the opening in the platform wall, whose sides would otherwise share their
  // plane for the wall's 30 cm depth (the doorway's corners flickered).
  strip('wall', -1.59)
  strip('wall', 1.59)
  strip('ceiling', 0)
  const stepMat = new THREE.MeshStandardMaterial({ color: 0x8b877e, roughness: 0.6 })
  slab(-7, -5, PLATFORM_Y - 0.4, PLATFORM_Y, -1.6, 1.6, stepMat)
  const steps = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.25, 3.2), stepMat, 32)
  for (let i = 0; i < 32; i++) {
    tmp.position.set(-7.25 - i * 0.5, PLATFORM_Y + 0.125 + i * 0.25, 0)
    tmp.updateMatrix()
    steps.setMatrixAt(i, tmp.matrix)
  }
  add(steps)
  // The landing at the top of the stairs; the pavement outside stops where it starts, so the two
  // never overlap at the same height (they flickered against each other).
  slab(-26.6, -23, -0.4, STREET_TOP, -1.6, 1.6, stepMat)
  // Yellow nosing strip on each step, and a light tube along the slope.
  const nosing = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.06, 0.02, 3.2),
    new THREE.MeshStandardMaterial({ color: 0xd8b31f }),
    32,
  )
  for (let i = 0; i < 32; i++) {
    tmp.position.set(-7.03 - i * 0.5, PLATFORM_Y + 0.26 + i * 0.25, 0)
    tmp.updateMatrix()
    nosing.setMatrixAt(i, tmp.matrix)
  }
  add(nosing)
  // Handrails along both walls of the stairs.
  for (const z of [-1.45, 1.45]) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 17.9, 8), metal)
    rail.rotation.z = Math.PI / 2 + Math.atan(-0.5)
    rail.position.set(-15, -4 + 0.9, z)
    add(rail)
  }
  const tube = new THREE.Mesh(new THREE.BoxGeometry(17.9, 0.06, 0.18), glowMat(0xfff3dc, 2.2))
  tube.position.set(-15, -0.7, 0)
  tube.rotation.z = Math.atan(-0.5)
  add(tube)
  for (const [x, y] of [
    [-11, -2.6],
    [-22, 2.4],
  ] as const) {
    const l = new THREE.PointLight(0xfff0d6, 14, 0, 2)
    l.position.set(x, y, 0)
    add(l)
  }

  // ---- the exit kiosk ---------------------------------------------------------------------------
  const kioskMat = new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.5, metalness: 0.3 })
  // The kiosk's outer walls stand a few centimetres clear of the tunnel walls inside them, so
  // the two never share a plane (which made the tiles flicker in patches).
  slab(-26.5, -16, 0, 3.8, 1.68, 2.1, kioskMat)
  slab(-26.5, -16, 0, 3.8, -2.1, -1.68, kioskMat)
  slab(-16.4, -16, 0, 3.8, -2.1, 2.1, kioskMat)
  slab(-26.9, -16, 3.46, 3.8, -2.4, 2.4, kioskMat)
  const exitSign = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.7), signMat({ text: '出口 A', color: '#ffe066' }, 2))
  exitSign.position.set(-26.95, 3.0, 0)
  exitSign.rotation.y = -Math.PI / 2
  add(exitSign)

  /** Soft glows around bright lights: x, y, z, colour, size. */
  const halos: Array<[number, number, number, string, number]> = []

  // ---- Hennessy Road ----------------------------------------------------------------------------
  const Z0 = -60
  const Z1 = 50
  const LEN = Z1 - Z0
  const ZC = (Z0 + Z1) / 2
  const CROSS_Z = 6
  const asphalt = ground(11, '#1b1d21')
  const paving = ground(12, '#3e3c39', true)
  type Wet = { map: THREE.Texture; rough: THREE.Texture; alpha: THREE.Texture }
  const wet = (t: Wet, w: number, l: number) =>
    new THREE.MeshStandardMaterial({
      map: repeat(t.map, w / 8, l / 8),
      roughnessMap: repeat(t.rough, w / 8, l / 8),
      alphaMap: repeat(t.alpha, w / 8, l / 8),
      roughness: 1,
      metalness: 0.0,
      transparent: true,
      depthWrite: true,
    })
  const plane = (x0: number, x1: number, y: number, z0: number, z1: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), mat)
    m.rotation.x = -Math.PI / 2
    m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2)
    m.renderOrder = 1
    return add(m)
  }
  // Surfaces sit well apart in height (mirror 0, road 5 cm, paint 9 cm) so they never flicker
  // against each other at a distance.
  plane(FAR_KERB, NEAR_KERB, 0.05, Z0, Z1, wet(asphalt, NEAR_KERB - FAR_KERB, LEN))
  slab(NEAR_KERB, NEAR_KERB + 0.15, 0, STREET_TOP, Z0, Z1, kioskMat)
  slab(FAR_KERB - 0.15, FAR_KERB, 0, STREET_TOP, Z0, Z1, kioskMat)
  // The north pavement, leaving out the exit kiosk's footprint (its landing has its own floor).
  plane(NEAR_KERB + 0.15, -26.6, STREET_TOP, Z0, Z1, wet(paving, -26.6 - NEAR_KERB, LEN))
  plane(-26.6, NEAR_FACE + 0.6, STREET_TOP, Z0, -2.1, wet(paving, NEAR_FACE + 27.2, -2.1 - Z0))
  plane(-26.6, NEAR_FACE + 0.6, STREET_TOP, 2.1, Z1, wet(paving, NEAR_FACE + 27.2, Z1 - 2.1))
  // The south pavement stops at the lane's mouth and carries on past it.
  plane(FAR_FACE - 1.5, FAR_KERB - 0.15, STREET_TOP, Z0, 3.2, wet(paving, FAR_KERB - FAR_FACE, 63))
  plane(FAR_FACE - 1.5, FAR_KERB - 0.15, STREET_TOP, 24, Z1, wet(paving, FAR_KERB - FAR_FACE, Z1 - 24))
  const paint = (color: number) =>
    new THREE.MeshStandardMaterial({
      color,
      roughness: 0.5,
      transparent: true,
      opacity: 0.85,
      // Always drawn over the road it's painted on.
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    })
  const white = paint(0xe8e8e2)
  for (let x = FAR_KERB + 0.6; x < NEAR_KERB - 0.4; x += 1.1) plane(x, x + 0.55, 0.09, CROSS_Z - 2.6, CROSS_Z + 2.6, white)
  for (let z = Z0; z < Z1; z += 9) {
    if (z > CROSS_Z - 6 && z < CROSS_Z + 6) continue
    for (const x of [-33.4, -47.8]) plane(x - 0.07, x + 0.07, 0.09, z, z + 4.5, white)
  }
  for (const x of [ROAD_X - 3.2, ROAD_X + 3.2]) {
    plane(x - 0.08, x + 0.08, 0.09, Z0, CROSS_Z - 3, white)
    plane(x - 0.08, x + 0.08, 0.09, CROSS_Z + 3, Z1, white)
  }
  const yellow = paint(0xe0b400)
  for (const x of [FAR_KERB + 0.3, FAR_KERB + 0.55, NEAR_KERB - 0.42, NEAR_KERB - 0.67]) plane(x, x + 0.12, 0.09, Z0, Z1, yellow)

  // The tram line down the middle, with green poles carrying wires and lamps.
  const TRACKS = [ROAD_X - 1.7, ROAD_X + 1.7]
  const railMat = new THREE.MeshStandardMaterial({ color: 0x9a9da3, roughness: 0.25, metalness: 0.9 })
  for (const tx of TRACKS) for (const o of [-0.53, 0.53]) slab(tx + o - 0.04, tx + o + 0.04, 0.0, 0.1, Z0, Z1, railMat)
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x1f4a33, roughness: 0.5, metalness: 0.5 })
  const lampHead = glowMat(0xffb070, 2.4)
  /** Where each lamp head hangs, for the cones of light under them (below). */
  const lampHeads: THREE.Vector3[] = []
  for (let z = Z1 - 8; z > Z0; z -= 32) {
    slab(ROAD_X - 0.14, ROAD_X + 0.14, 0, 9, z - 0.14, z + 0.14, poleMat)
    slab(ROAD_X - 2.4, ROAD_X + 2.4, 6.6, 6.75, z - 0.06, z + 0.06, poleMat)
    for (const side of [-1, 1]) {
      slab(Math.min(ROAD_X, ROAD_X + side * 5.6), Math.max(ROAD_X, ROAD_X + side * 5.6), 8.8, 8.95, z - 0.07, z + 0.07, poleMat)
      const hx = ROAD_X + side * 5.3
      slab(hx - 0.5, hx + 0.5, 8.65, 8.8, z - 0.22, z + 0.22, lampHead)
      halos.push([hx, 8.55, z, '#ffab5e', 4.5])
      lampHeads.push(new THREE.Vector3(hx, 8.62, z))
    }
  }
  // A cone of light under each lamp: the rain-filled air it lights up. Brightest under the head,
  // fading toward the ground and toward its edges, with streaks of falling rain glinting in it.
  const coneMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(0xffb06a) } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      varying vec3 vNormal;
      varying vec3 vLocal;
      varying float vDown;
      void main() {
        vLocal = position;
        vDown = 1.0 - uv.y;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      varying vec3 vWorld;
      varying vec3 vNormal;
      varying vec3 vLocal;
      varying float vDown;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        vec3 toEye = cameraPosition - vWorld;
        float dist = length(toEye);
        // Soft at the silhouette, so it reads as a volume rather than a surface.
        float facing = abs(dot(vNormal, toEye / dist));
        float edge = facing * facing;
        // Strong just under the head, a faint pool of it by the ground.
        float down = clamp(vDown, 0.0, 1.0);
        float fall = pow(1.0 - down, 1.8) * 0.85 + 0.15 * smoothstep(0.75, 1.0, down);
        // Rain caught in the light: thin streaks falling through it.
        float around = atan(vLocal.x, vLocal.z) * 9.0;
        float r = noise(vec2(around * 2.3, vWorld.y * 0.6 + uTime * 7.0));
        float streak = 0.55 + 1.1 * smoothstep(0.62, 0.95, r);
        // Fade out up close (walking under one) and far away.
        float near = smoothstep(1.5, 5.0, dist) * (1.0 - smoothstep(60.0, 110.0, dist));
        float a = max(0.5 * edge * fall * streak * near, 0.0);
        gl_FragColor = vec4(uColor * a, 1.0);
      }
    `,
  })
  {
    const coneH = 8.5
    const coneGeo = new THREE.CylinderGeometry(0.45, 3.1, coneH, 28, 1, true).translate(0, -coneH / 2, 0)
    for (const at of lampHeads) {
      const cone = new THREE.Mesh(coneGeo, coneMat)
      cone.position.copy(at)
      cone.renderOrder = 3
      // Its shader works in the cone's own space, so it isn't merged with the others.
      cone.userData.keep = true
      add(cone)
    }
  }
  for (const [x, z] of [
    [ROAD_X - 5.3, 10],
    [ROAD_X + 5.3, -22],
  ] as const) {
    const l = new THREE.PointLight(0xffa45c, 110, 0, 2)
    l.position.set(x, 8.3, z)
    add(l)
  }
  {
    const pts: number[] = []
    for (const tx of TRACKS) pts.push(tx, 6.3, Z0, tx, 6.3, Z1)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
    add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x0a0b0d })))
  }
  // Pedestrian lights at the crossing: the green man.
  for (const [x, z, rot] of [
    [NEAR_KERB + 0.45, CROSS_Z + 3.4, Math.PI / 2],
    [FAR_KERB - 0.45, CROSS_Z - 3.4, -Math.PI / 2],
  ] as const) {
    slab(x - 0.08, x + 0.08, STREET_TOP, 3.0, z - 0.08, z + 0.08, metal)
    slab(x - 0.25, x + 0.25, 2.5, 3.2, z - 0.2, z + 0.2, metal)
    const man = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.3), glowMat(0x3cff7a, 2))
    man.position.set(x + (rot > 0 ? -0.26 : 0.26), 2.85, z)
    man.rotation.y = rot > 0 ? -Math.PI / 2 : Math.PI / 2
    add(man)
    halos.push([man.position.x, 2.85, z, '#3cff7a', 1.0])
  }
  // A tram waiting at the stop east of the crossing.
  add(tram(TRACKS[1]!, 30, true))

  // ---- Jardine's Bazaar ---------------------------------------------------------------------------
  const alley = makeAlley(FAR_KERB)
  const TAXI_S = 88
  const ALLEY_END = 150

  // ---- people out in the rain -------------------------------------------------------------------------
  // Walkers on both pavements of Hennessy Road and along the lane, most under an umbrella, each
  // pacing their stretch back and forth (kept clear of the exit and the crossing where you walk).
  const walkerMat = peopleMaterial(0.12)
  walkerMat.side = THREE.DoubleSide
  const UMBRELLAS = ['#141518', '#1f2a44', '#e9e6e0', '#7a1f24', '#2f4a3a', '#3a3c42', '#d8c7a0']
  const tint = (g: THREE.BufferGeometry, hex: string) => {
    const geo = g.index ? g.toNonIndexed() : g
    geo.deleteAttribute('uv')
    const col = new THREE.Color(hex)
    const n = geo.attributes.position!.count
    const cols = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) col.toArray(cols, i * 3)
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3))
    return geo
  }
  /** A walker: body (with an umbrella, mostly) and two legs that swing from the hip. */
  const walkerFigure = () => {
    const body = person(r, 'walk')
    const legs = body.userData.legs as THREE.BufferGeometry[]
    const hip = body.userData.hip as number
    const parts = [body]
    if (r() < 0.75) {
      parts.push(tint(new THREE.ConeGeometry(0.58, 0.28, 10, 1, true).translate(0.08, 2.0, 0.04), UMBRELLAS[Math.floor(r() * UMBRELLAS.length)]!))
      parts.push(tint(new THREE.CylinderGeometry(0.012, 0.012, 1.05, 5).translate(0.2, 1.42, 0.04), '#2a2a2c'))
    }
    const group = new THREE.Group()
    group.add(new THREE.Mesh(mergeGeometries(parts)!, walkerMat))
    const legMeshes = legs.map((g) => {
      const leg = new THREE.Mesh(g, walkerMat)
      leg.position.y = hip
      group.add(leg)
      return leg
    })
    return { group, legs: legMeshes }
  }
  type Walker = { mesh: THREE.Group; legs: THREE.Mesh[]; at: (u: number) => { x: number; z: number; dx: number; dz: number }; len: number; y: number; speed: number; phase: number }
  const walkers: Walker[] = []
  const walkersGroup = new THREE.Group()
  add(walkersGroup)
  const street = (x: number, z0: number, z1: number) => ({
    at: (u: number) => ({ x, z: z0 + (z1 - z0) * u, dx: 0, dz: Math.sign(z1 - z0) }),
    len: Math.abs(z1 - z0),
    y: STREET_TOP,
  })
  const lanePath = (offset: number, s0: number, s1: number) => ({
    at: (u: number) => {
      const s = s0 + (s1 - s0) * u
      const { p, right, dir } = alley.at(s)
      return { x: p.x + right.x * offset, z: p.y + right.y * offset, dx: dir.x, dz: dir.y }
    },
    len: s1 - s0,
    y: 0.05,
  })
  const paths = [
    street(NEAR_KERB + 1.4, 9, 60),
    street(NEAR_KERB + 1.0, 12, 58),
    street(NEAR_KERB + 1.4, -70, -7),
    street(NEAR_KERB + 1.0, -64, -9),
    street(FAR_FACE + 1.3, -72, -6),
    street(FAR_FACE + 1.8, -68, -8),
    street(FAR_FACE + 1.3, 30, 64),
    lanePath(3.2, 8, 70),
    lanePath(-3.3, 10, 74),
    lanePath(3.4, 20, 80),
    lanePath(-3.1, 6, 60),
    lanePath(2.9, 30, 82),
    lanePath(-3.4, 24, 78),
  ]
  for (const path of paths) {
    const { group, legs } = walkerFigure()
    walkersGroup.add(group)
    walkers.push({ mesh: group, legs, ...path, speed: 1.1 + r() * 0.45, phase: r() * 2 })
  }
  const updateWalkers = (time: number) => {
    for (const w of walkers) {
      // Back and forth along the stretch: a turn at each end.
      const d = (time * w.speed + w.phase * w.len) % (w.len * 2)
      const forward = d < w.len
      const u = forward ? d / w.len : 2 - d / w.len
      const pt = w.at(u)
      const sgn = forward ? 1 : -1
      // A stride of about 1.4 m: legs swing opposite each other, the body dips at each step.
      const stride = (d / 1.4) * Math.PI * 2
      const swing = Math.sin(stride) * 0.42
      w.legs[0]!.rotation.x = swing
      w.legs[1]!.rotation.x = -swing
      w.mesh.position.set(pt.x, w.y + (1 - Math.abs(Math.cos(stride))) * -0.03 + 0.03, pt.z)
      w.mesh.rotation.y = Math.atan2(pt.dx * sgn, pt.dz * sgn)
    }
  }

  // Shops along both sides, each set into the real wall where the map has one.
  const shopUpdates: Array<(time: number) => void> = []
  // Light spilling from a shop onto the ground in front of it: a soft pool, added over the wet
  // surface. Lies 6 m out from the shopfront and a little wider than the shop.
  const spillTex = (() => {
    const S = 256
    const c = document.createElement('canvas')
    c.width = c.height = S
    const x = c.getContext('2d')!
    x.save()
    x.translate(6, S / 2)
    x.scale(1, 0.8)
    const g = x.createRadialGradient(0, 0, 0, 0, 0, S)
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(0.25, 'rgba(255,255,255,0.55)')
    g.addColorStop(0.6, 'rgba(255,255,255,0.15)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    x.fillStyle = g
    x.fillRect(-6, -S, S, S * 2)
    x.restore()
    // Soften the sides so the pool has no edge.
    x.globalCompositeOperation = 'destination-in'
    const side = x.createLinearGradient(0, 0, 0, S)
    side.addColorStop(0, 'rgba(0,0,0,0)')
    side.addColorStop(0.25, 'rgba(0,0,0,1)')
    side.addColorStop(0.75, 'rgba(0,0,0,1)')
    side.addColorStop(1, 'rgba(0,0,0,0)')
    x.fillStyle = side
    x.fillRect(0, 0, S, S)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    return t
  })()
  const spillGeo = new THREE.PlaneGeometry(6, HALF * 2 + 3).rotateX(-Math.PI / 2)
  const spillMat = (color: THREE.Color) =>
    new THREE.MeshBasicMaterial({
      color,
      map: spillTex,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })

  /** Where each shop's blade sign is, so the decorative signs keep clear of them. */
  const shopSigns: THREE.Vector3[] = []
  const holes: Hole[] = []
  const placed: Array<{ id: string; front: THREE.Vector3; facing: THREE.Vector2; s: number; side: -1 | 1 }> = []
  const visits: NonNullable<World['visits']> = {}
  const dryRooms: THREE.Matrix4[] = []
  /** Where a shop would stand at distance s along the lane: its front, facing and footprint. */
  const fit = (s: number, side: -1 | 1) => {
    // Measure the wall at the shop's middle and both ends, and stand the front at the nearest
    // one, so a neighbouring building that juts out can't poke into the shop's side.
    const walls = [-HALF + 0.3, 0, HALF - 0.3]
      .map((o) => alley.wall(s + o, side))
      .filter((d): d is number => d !== null)
    const w = walls.length ? Math.min(...walls) : 5.5
    const { p, right, dir } = alley.at(s)
    const out = right.clone().multiplyScalar(side) // from the lane toward the wall
    const front = new THREE.Vector3(p.x + out.x * w, 0, p.y + out.y * w)
    // The back corners of the room and its shell.
    const back = (along: number) =>
      new THREE.Vector2(front.x + out.x * (DEPTH + 0.7) + dir.x * along, front.z + out.y * (DEPTH + 0.7) + dir.y * along)
    const corners = [back(-HALF - 0.7), back(HALF + 0.7), new THREE.Vector2(front.x + dir.x * (HALF + 0.7), front.z + dir.y * (HALF + 0.7)), new THREE.Vector2(front.x - dir.x * (HALF + 0.7), front.z - dir.y * (HALF + 0.7))]
    // No part of a shop may reach into Hennessy Road (its south pavement starts at FAR_FACE).
    const inRoad = corners.some((c) => c.x > FAR_FACE - 0.5 && c.y > Z0 && c.y < Z1)
    return { front, out, inRoad }
  }
  const taken: Record<string, number[]> = { '-1': [], '1': [] }
  for (const [i, shop] of SHOPS.entries()) {
    // Start where the shop is listed; if it would stick out into the road or crowd a neighbour on
    // the same side, move it further down the lane.
    let at = shop.at
    const crowded = (s: number) => taken[String(shop.side)]!.some((o) => Math.abs(o - s) < HALF * 2 + 1.4)
    let spot = fit(at, shop.side)
    for (let k = 0; k < 16 && (spot.inRoad || crowded(at)); k++) spot = fit((at += 1.5), shop.side)
    taken[String(shop.side)]!.push(at)
    const { front, out } = spot
    const facing = out.clone().negate()
    const yaw = Math.atan2(-facing.y, facing.x)
    const room = buildShop(shop, 700 + i)
    room.group.position.copy(front)
    room.group.position.y = STREET_TOP - 0.02
    room.group.rotation.y = yaw
    // The shop's light thrown out across the wet lane: brightest at its door, fading into the
    // street, warm from inside with the colour of its sign in it.
    const spill = new THREE.Mesh(spillGeo, spillMat(new THREE.Color('#ffcf96').lerp(new THREE.Color(shop.color), 0.45)))
    spill.position.set(3, 0.075 - room.group.position.y, 0)
    spill.renderOrder = 2
    room.group.add(spill)
    add(room.group)
    room.group.updateMatrixWorld(true)
    shopUpdates.push(room.update)
    pickables.push(...room.pickables)
    if (room.visit) visits[shop.id] = { ...room.visit, group: room.group }
    // No rain indoors: the shops you can go into are kept dry (see drops.keepOut).
    if (room.visit) dryRooms.push(room.group.matrixWorld.clone().invert())
    const g = room.group.localToWorld(room.glow.clone())
    halos.push([g.x, g.y, g.z, shop.color, 2.6])
    shopSigns.push(g.clone())
    holes.push({ cx: front.x, cz: front.z, yaw, x0: -DEPTH - 0.4, x1: 0.8, z0: -HALF - 0.7, z1: HALF + 0.7 })
    placed.push({ id: shop.id, front, facing, s: at, side: shop.side })
  }

  // The lane's wet surface, and the mirror under it and under Hennessy Road.
  const ribbon = (s0: number, s1: number, half: number, y: number) => {
    const pos: number[] = []
    const uv: number[] = []
    const idx: number[] = []
    let n = 0
    for (let s = s0; s <= s1; s += 2) {
      const { p, right } = alley.at(s)
      for (const side of [-1, 1]) {
        // Trimmed at the kerb (under its stone): past it the road's own wet surface takes over, and
        // two of them on one plane made the puddles there blink against each other.
        const x = Math.min(p.x + right.x * half * side, FAR_KERB - 0.08)
        const z = p.y + right.y * half * side
        pos.push(x, y, z)
        uv.push(x / 8, z / 8)
      }
      if (n > 0) idx.push(n * 2 - 2, n * 2, n * 2 - 1, n * 2 - 1, n * 2, n * 2 + 1)
      n++
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    g.setIndex(idx)
    // Wind every triangle to face up.
    const index = g.index!
    for (let k = 0; k < index.count; k += 3) {
      const a = new THREE.Vector3().fromBufferAttribute(g.attributes.position as THREE.BufferAttribute, index.getX(k))
      const b = new THREE.Vector3().fromBufferAttribute(g.attributes.position as THREE.BufferAttribute, index.getX(k + 1))
      const c = new THREE.Vector3().fromBufferAttribute(g.attributes.position as THREE.BufferAttribute, index.getX(k + 2))
      if (b.sub(a).cross(c.sub(a)).y < 0) {
        const t = index.getX(k + 1)
        index.setX(k + 1, index.getX(k + 2))
        index.setX(k + 2, t)
      }
    }
    g.computeVertexNormals()
    return g
  }
  const laneMat = wet(asphalt, 8, 8)
  const lane = new THREE.Mesh(ribbon(-1, ALLEY_END, 7.5, 0.05), laneMat)
  lane.renderOrder = 1
  add(lane)
  // One mirror for both streets: a single extra render of the scene, shaped to the wet ground.
  const scale = lowTier ? 0.3 : 0.5
  const mirrorGeo = mergeGeometries([
    (() => {
      const g = new THREE.PlaneGeometry(NEAR_FACE + 0.6 - (FAR_FACE - 1.5), LEN)
      g.rotateX(-Math.PI / 2)
      g.translate((NEAR_FACE + 0.6 + FAR_FACE - 1.5) / 2, 0, ZC)
      return g.toNonIndexed()
    })(),
    (() => {
      const g = ribbon(-1, ALLEY_END, 7.5, 0)
      g.deleteAttribute('normal')
      g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array((g.attributes.position as THREE.BufferAttribute).count * 3).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
      return g.toNonIndexed()
    })(),
  ])
  // Reflector expects a plane facing +z in its own space; tilt the merged ground back up.
  mirrorGeo!.rotateX(Math.PI / 2)
  const mirror = new Reflector(mirrorGeo!, {
    textureWidth: Math.floor(window.innerWidth * renderer.getPixelRatio() * scale),
    textureHeight: Math.floor(window.innerHeight * renderer.getPixelRatio() * scale),
    color: 0x8a909a,
    clipBias: 0.003,
    // Rain rings on the puddles (puddles.ts).
    shader: RippleReflectorShader,
  })
  mirror.rotation.x = -Math.PI / 2
  const mirrorMat = mirror.material as THREE.ShaderMaterial
  if (lowTier) mirrorMat.defines = { ...mirrorMat.defines, LOW_TIER: '' }
  add(mirror)

  // String lights zig-zagging across the lane, and warm light from above so faces and walls read.
  {
    const bulbs: number[] = []
    const wires: number[] = []
    for (let s = 4; s < TAXI_S + 6; s += 7) {
      const a = alley.at(s)
      const b = alley.at(s + 3.5)
      const wa = alley.wall(s, -1) ?? 5
      const wb = alley.wall(s + 3.5, 1) ?? 5
      const A = new THREE.Vector3(a.p.x - a.right.x * wa, 6.4, a.p.y - a.right.y * wa)
      const B = new THREE.Vector3(b.p.x + b.right.x * wb, 6.0, b.p.y + b.right.y * wb)
      const steps = 10
      for (let k = 0; k < steps; k++) {
        const u0 = k / steps
        const u1 = (k + 1) / steps
        const P = (u: number) => A.clone().lerp(B, u).add(new THREE.Vector3(0, -Math.sin(u * Math.PI) * 0.7, 0))
        wires.push(...P(u0).toArray(), ...P(u1).toArray())
        if (k > 0) {
          const q = P(u0)
          bulbs.push(q.x, q.y - 0.12, q.z)
          if (k % 2 === 0) halos.push([q.x, q.y - 0.12, q.z, '#ffcf8a', 0.9])
        }
      }
    }
    const wg = new THREE.BufferGeometry()
    wg.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3))
    add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x0b0b0c })))
    const bulb = new THREE.InstancedMesh(new THREE.SphereGeometry(0.06, 8, 6), glowMat(0xffd59a, 2.0), bulbs.length / 3)
    for (let k = 0; k < bulbs.length / 3; k++) {
      tmp.position.set(bulbs[k * 3]!, bulbs[k * 3 + 1]!, bulbs[k * 3 + 2]!)
      tmp.updateMatrix()
      bulb.setMatrixAt(k, tmp.matrix)
    }
    add(bulb)
    for (const s of [16, 44, 72]) {
      const { p } = alley.at(s)
      const l = new THREE.PointLight(0xffd2a0, 60, 26, 2)
      l.position.set(p.x, 5.6, p.y)
      add(l)
    }
  }

  // ---- the real buildings around it -------------------------------------------------------------
  const nearLane = (x: number, z: number) => {
    for (let s = -2; s < ALLEY_END; s += 3) {
      const { p } = alley.at(s)
      if (Math.hypot(x - p.x, z - p.y) < 7) return true
    }
    return false
  }
  const real = buildRealCity({
    corridor: { x0: FAR_FACE - 1.5, x1: NEAR_FACE + 1, z0: Z0, z1: Z1 },
    lowTier,
    holes,
    skipRoad: nearLane,
    // Over the stair tunnel (inside the exit's walls and the building it runs under).
    floorHoles: [{ x0: -26.55, x1: -7, z0: -1.6, z1: 1.6 }],
  })
  add(real.group)

  // Neon blade signs on Hennessy Road's walls and up the lane's walls, above the shops.
  // The signs of a Hong Kong street: pawnshop, goldsmith, pharmacy, cha chaan teng, mahjong
  // parlour, store, restaurant, watches, seafood, optician, guest house; neon, lightboxes and old
  // gold-on-lacquer boards.
  const DECOR: Array<Omit<ShopSignSpec, 'seed'>> = [
    { text: '大押', en: 'PAWN', color: '#ffcf3d', style: 'lacquer', ground: 'red' },
    { text: '金行', en: 'GOLDSMITH', color: '#ffcf3d', style: 'lacquer', ground: 'black' },
    { text: '藥房', en: 'PHARMACY', color: '#3dff9b', style: 'lightbox', palette: 4 },
    { text: '冰室', en: 'CAFÉ', color: '#4fd8ff', style: 'neon' },
    { text: '茶餐廳', en: 'CAFÉ & RESTAURANT', color: '#ff4fa8', style: 'neon' },
    { text: '雀館', en: 'MAHJONG', color: '#7d6bff', style: 'neon' },
    { text: '士多', en: 'STORE', color: '#ff3d5a', style: 'lightbox', palette: 0 },
    { text: '酒家', en: 'RESTAURANT', color: '#ffcf3d', style: 'lacquer', ground: 'red' },
    { text: '鐘錶', en: 'WATCHES', color: '#4fd8ff', style: 'lightbox', palette: 1 },
    { text: '海鮮', en: 'SEAFOOD', color: '#3dffd0', style: 'neon' },
    { text: '眼鏡', en: 'OPTICAL', color: '#ffcf3d', style: 'lightbox', palette: 2 },
    { text: '旅館', en: 'GUEST HOUSE', color: '#ff7ad1', style: 'neon' },
  ]
  let decor = 0
  const bladeSpots: THREE.Vector3[] = [...shopSigns]
  const blade = (x: number, z: number, outX: number, outZ: number, y0: number) => {
    // Skip any sign that would crowd one already up (or a shop's own sign).
    const here = new THREE.Vector3(x, y0, z)
    if (bladeSpots.some((p) => Math.hypot(p.x - x, p.z - z) < 4 && Math.abs(p.y - y0) < 5)) return
    bladeSpots.push(here)
    const spec = { ...DECOR[decor % DECOR.length]!, seed: 300 + decor }
    decor++
    const { texture, aspect } = bladeSign(spec)
    const sw = 1.3
    const sh = sw * aspect
    const m = new THREE.MeshStandardMaterial({ color: 0x050505, map: texture, emissive: 0xffffff, emissiveMap: texture, emissiveIntensity: 1.4, roughness: 0.6 })
    // A metal box (merged with every other one later) and its two lettered faces as one mesh.
    const board = new THREE.Mesh(new THREE.BoxGeometry(sw, sh, 0.2), metal)
    board.position.set(x + outX * (sw / 2 + 0.75), y0 + sh / 2, z + outZ * (sw / 2 + 0.75))
    board.rotation.y = Math.atan2(-outZ, outX)
    add(board)
    const front = new THREE.PlaneGeometry(sw, sh).translate(0, 0, 0.105)
    const back = new THREE.PlaneGeometry(sw, sh).rotateY(Math.PI).translate(0, 0, -0.105)
    const faces = new THREE.Mesh(mergeGeometries([front, back])!, m)
    faces.position.copy(board.position)
    faces.rotation.copy(board.rotation)
    add(faces)
    // Caps along its top and bottom, and two steel arms holding it out from the wall.
    const steel = (w: number, h: number, d: number, along: number, y: number) => {
      const part = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), metal)
      part.position.set(x + outX * along, y, z + outZ * along)
      part.rotation.copy(board.rotation)
      add(part)
    }
    for (const dy of [-1, 1]) steel(sw + 0.08, 0.07, 0.26, sw / 2 + 0.75, board.position.y + dy * (sh / 2 + 0.035))
    for (const dy of [-1, 1]) steel(0.8, 0.06, 0.06, 0.4, board.position.y + dy * (sh / 2 - 0.35))
    halos.push([board.position.x, board.position.y, board.position.z, spec.color, sh * 1.1])
  }
  for (const side of [-1, 1] as const) {
    for (let z = Z0 + 6 + r() * 6; z < Z1 - 4; z += 8 + r() * 9) {
      const face = real.facadeX(z, side)
      if (face === null || Math.abs(face - ROAD_X) > 22) continue
      if (side === -1 && z > 0 && z < 26) continue // the lane's mouth
      blade(face, z, -side, 0, 6 + r() * 9)
    }
  }
  for (let s = 8; s < TAXI_S; s += 6 + r() * 6) {
    for (const side of [-1, 1] as const) {
      if (r() < 0.45) continue
      const w = alley.wall(s, side)
      if (w === null) continue
      const { p, right } = alley.at(s)
      blade(p.x + right.x * side * w, p.y + right.y * side * w, -right.x * side, -right.y * side, 8.5 + r() * 6)
    }
  }

  // ---- the taxi, waiting at the end of the lane ---------------------------------------------------
  const end = alley.at(TAXI_S)
  const taxiDir = end.dir.clone()
  const taxiAt = end.p.clone().addScaledVector(end.right, 1.4)
  const cab = buildTaxi()
  const taxi = cab.group
  taxi.position.set(taxiAt.x, 0.02, taxiAt.y)
  taxi.rotation.y = Math.atan2(-taxiDir.x, -taxiDir.y)
  add(taxi)
  taxi.updateMatrixWorld(true)
  const seatWorld = taxi.localToWorld(EYE.clone())

  // ---- the walk through the lane ------------------------------------------------------------------
  const v3 = (v: THREE.Vector2, y: number): [number, number, number] => [v.x, y, v.y]
  const ahead = (s: number, look = 14, y = 1.7, lookY = 2.6): Key => {
    const a = alley.at(s)
    const b = alley.at(s + look)
    return { t: 0, p: v3(a.p, y), l: v3(b.p, lookY) }
  }
  const laneStart = ahead(1.5)
  const laneKeys: Key[] = [{ ...laneStart, t: 0.355 }]
  // A hold at each shop that opens: stand a little across the lane and turn to face it.
  SECTION_SHOPS.forEach((shop, i) => {
    const spot = placed.find((q) => q.id === shop.id)!
    const t0 = shopHoldT(i)
    const stand = alley.at(spot.s - 2.6)
    const across = stand.right.clone().multiplyScalar(-spot.side * 1.6)
    const p = stand.p.clone().add(across)
    const inside = spot.front.clone().addScaledVector(new THREE.Vector3(spot.facing.x, 0, spot.facing.y), -1.8)
    const l: [number, number, number] = [inside.x, 1.7, inside.z]
    laneKeys.push({ t: t0, p: v3(p, 1.7), l }, { t: t0 + 0.014, p: v3(stand.p.clone().add(across).addScaledVector(stand.dir, 0.7), 1.7), l })
    if (i < SECTION_SHOPS.length - 1) laneKeys.push({ ...ahead(spot.s + 2.5), t: t0 + 0.028 })
  })
  const toTaxi = alley.at(TAXI_S - 7)
  const KEYS: Key[] = [
    ...PLATFORM_KEYS,
    // Up to the pavement, a pause there to look around, then across to the lane's mouth (whose
    // keys begin exactly where this walk ends).
    ...walkKeys(WALK.slice(0, SURFACE + 1), 0.115, SURFACE_T).slice(1),
    ...walkKeys([...WALK.slice(SURFACE), laneStart], LOOKED_T, 0.355).slice(0, -1),
    ...laneKeys,
    { t: 0.578, p: v3(toTaxi.p.clone().addScaledVector(toTaxi.right, -0.6), 1.75), l: [taxiAt.x, 1.0, taxiAt.y] },
    {
      t: 0.605,
      p: [seatWorld.x - end.right.x * 1.3 - taxiDir.x * 0.6, 1.5, seatWorld.z - end.right.y * 1.3 - taxiDir.y * 0.6],
      l: [seatWorld.x + taxiDir.x * 6, 1.2, seatWorld.z + taxiDir.y * 6],
    },
    { t: 0.625, p: seatWorld.toArray(), l: [seatWorld.x + taxiDir.x * 12, 1.12, seatWorld.z + taxiDir.y * 12] },
    { t: 0.665, p: seatWorld.toArray(), l: [seatWorld.x + taxiDir.x * 12, 1.12, seatWorld.z + taxiDir.y * 12] },
  ]

  // ---- rain ---------------------------------------------------------------------------------------
  const drops = rain(lowTier ? 2500 : 6000, new THREE.Vector3(40, 26, 40), 0.28)
  drops.keepOut(dryRooms, new THREE.Vector3(-DEPTH - 0.1, -1, -HALF - 0.1), new THREE.Vector3(0.05, 3.4, HALF + 0.1))
  add(drops.mesh)
  const noDrift = new THREE.Vector3()

  // ---- glows, reflections, batching ------------------------------------------------------------
  // Halos: one additive sprite per bright light, the cheap stand-in for light scattering in rain.
  {
    const glowTex = dot()
    const geo = new THREE.BufferGeometry()
    const pos: number[] = []
    const col: number[] = []
    const size: number[] = []
    const c = new THREE.Color()
    for (const [x, y, z, hex, s] of halos) {
      pos.push(x, y, z)
      c.set(hex)
      col.push(c.r, c.g, c.b)
      size.push(s)
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    geo.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 1))
    const mat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: glowTex }, uScale: { value: window.innerHeight } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexColors: true,
      vertexShader: /* glsl */ `
        attribute float aSize;
        uniform float uScale;
        varying vec3 vColor;
        void main() {
          vColor = color;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uScale / -mv.z;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        varying vec3 vColor;
        void main() {
          float a = texture2D(uMap, gl_PointCoord).a;
          gl_FragColor = vec4(vColor * a * 0.14, 1.0);
        }
      `,
    })
    const points = new THREE.Points(geo, mat)
    points.frustumCulled = false
    points.renderOrder = 3
    add(points)
  }

  // An environment map baked once at load: a dark city with warm and neon light sources, so wet
  // and metal surfaces pick up coloured reflections without any per-frame cost.
  {
    const env = new THREE.Scene()
    env.background = new THREE.Color(0x070a12)
    const panel = (color: number, intensity: number, x: number, y: number, z: number, w: number, h: number) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide }),
      )
      m.position.set(x, y, z)
      m.lookAt(0, 0, 0)
      env.add(m)
    }
    panel(0xff8a3d, 3, 8, 6, 4, 6, 2)
    panel(0xff3d6e, 4, -9, 4, -3, 3, 5)
    panel(0x3de0ff, 4, -6, 5, 8, 2, 4)
    panel(0x7cff8f, 2, 5, 3, -9, 3, 2)
    panel(0x2b3f66, 1.2, 0, 12, 0, 30, 30)
    const pmrem = new THREE.PMREMGenerator(renderer)
    scene.environment = pmrem.fromScene(env, 0.02).texture
    scene.environmentIntensity = 0.85
    pmrem.dispose()
  }

  // Merge static meshes that share a material into one mesh each: hundreds of draw calls become
  // a few dozen. Moving, clickable and mirror objects are left alone.
  {
    const groups = new Map<THREE.Material, THREE.Mesh[]>()
    for (const o of [...scene.children]) {
      const m = o as THREE.Mesh
      if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || Array.isArray(m.material)) continue
      if ((m as unknown as { isReflector?: boolean }).isReflector || m.userData.shop || m.userData.keep || m === sk.mesh) continue
      const list = groups.get(m.material) ?? []
      list.push(m)
      groups.set(m.material, list)
    }
    for (const [mat, list] of groups) {
      if (list.length < 2) continue
      const geos = list.map((m) => {
        m.updateMatrixWorld()
        const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()
        g.applyMatrix4(m.matrixWorld)
        for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k)
        return g
      })
      const merged = mergeGeometries(geos, false)
      if (!merged) continue
      for (const m of list) scene.remove(m)
      const mesh = new THREE.Mesh(merged, mat)
      mesh.renderOrder = list[0]!.renderOrder
      scene.add(mesh)
    }
  }

  // ---- per frame ----------------------------------------------------------------------------------
  const pos = new THREE.Vector3()
  const look = new THREE.Vector3()
  const prevPos = new THREE.Vector3()
  const side = new THREE.Vector3()
  let prevTime = 0
  let havePrev = false
  let walked = 0
  let stepAmp = 0
  return {
    scene,
    pickables,
    visits,
    resize(w, h) {
      const pr = renderer.getPixelRatio()
      mirror.getRenderTarget().setSize(Math.floor(w * pr * scale), Math.floor(h * pr * scale))
    },
    update(t, time, camera) {
      real.update(time)
      mirrorMat.uniforms.uTime!.value = time
      coneMat.uniforms.uTime!.value = time
      // The doors slide shut as the chime sounds; then the train pulls out, slowly then quickly, and
      // is gone into the tunnel.
      built.setDoors(1 - smooth(span(t, 0, DOORS_T)))
      const go = span(t, DOORS_T, 0.11)
      train.position.z = -400 * Math.pow(go, 2.2)
      tailLight.intensity = go < 1 ? 10 : 0

      updateWalkers(time)
      // The taxi pulls away down the lane once you are in.
      const drive = span(t, 0.628, BEATS.taxi[1])
      const ahead = 55 * drive * drive
      taxi.position.set(taxiAt.x + taxiDir.x * ahead, 0.02, taxiAt.y + taxiDir.y * ahead)
      cab.setFare(24 + drive * 2)
      // Your door swings open as you reach it and shuts once you're in.
      cab.setDoor(smooth(span(t, 0.583, 0.598)) * (1 - smooth(span(t, 0.612, 0.625))))

      poseAt(KEYS, t, pos, look)
      if (t > SURFACE_T && t < LOOKED_T) lookAround((t - SURFACE_T) / (LOOKED_T - SURFACE_T), pos, look)
      if (t > 0.625) {
        pos.x += taxiDir.x * ahead
        pos.z += taxiDir.y * ahead
        look.x += taxiDir.x * ahead
        look.z += taxiDir.y * ahead
      }
      // Footsteps: a bob and a slight side-to-side sway, tied to the distance walked (one step
      // every 1.9 m: a slow, easy bob rather than every footfall) and scaled by walking speed, so it fades in and out as you start and stop.
      if (t < 0.6) {
        const d = havePrev ? pos.distanceTo(prevPos) : 0
        const dt = Math.max(1e-3, time - prevTime)
        if (d < 1.5) walked += d
        const target = Math.min(1, d / dt / 1.1)
        stepAmp += (target - stepAmp) * Math.min(1, dt * 4)
      } else {
        stepAmp = 0
      }
      prevPos.copy(pos)
      prevTime = time
      havePrev = true
      const phase = (walked / 1.9) * Math.PI
      camera.position.copy(pos)
      camera.lookAt(look)
      if (stepAmp > 0.01) {
        camera.position.y += (0.022 - Math.abs(Math.sin(phase)) * 0.045) * stepAmp
        side.setFromMatrixColumn(camera.matrix, 0)
        camera.position.addScaledVector(side, Math.sin(phase / 2) * 0.025 * stepAmp)
        camera.lookAt(look)
      }
      if (pos.x < -40 && pos.y > 0) for (const u of shopUpdates) u(time)

      // Rain only where there is sky.
      drops.mesh.visible = pos.y > 1.2 || pos.x < -26.6
      drops.set(time, pos, noDrift)
      // No rain inside the taxi once you're in it.
      drops.hole(taxi.position.clone().setY(1.0), t > 0.6 ? 2.4 : 0)
    },
  }
}

/**
 * A double-decker tram, the kind that has run along Hennessy Road for a century: green body,
 * cream window bands, lit decks. Its centre is at (x, 0, z); it faces -z, or +z if `eastbound`.
 */
function tram(x: number, z: number, eastbound = false): THREE.Group {
  const g = new THREE.Group()
  const L = 12
  const W = 2.1
  const H = 4.5
  // Side texture: two decks of windows over green panels.
  const draw = (lit: boolean) => {
    const c = document.createElement('canvas')
    c.width = 512
    c.height = 192
    const x2 = c.getContext('2d')
    if (!x2) throw new Error('2D canvas unavailable')
    x2.fillStyle = lit ? '#000' : '#1d5a3a'
    x2.fillRect(0, 0, 512, 192)
    if (!lit) {
      x2.fillStyle = '#e8dfc4'
      x2.fillRect(0, 18, 512, 8)
      x2.fillRect(0, 100, 512, 8)
      // an advert panel along the lower deck
      x2.fillStyle = '#c23b4b'
      x2.fillRect(30, 150, 452, 30)
    }
    for (const [top, h] of [
      [30, 60],
      [112, 34],
    ] as const) {
      for (let i = 0; i < 9; i++) {
        x2.fillStyle = lit ? (Math.random() < 0.85 ? '#ffe7b8' : '#000') : '#2b2a26'
        x2.fillRect(14 + i * 55, top, 46, h)
      }
    }
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    return t
  }
  const side = new THREE.MeshStandardMaterial({
    map: draw(false),
    emissive: 0xffffff,
    emissiveMap: draw(true),
    emissiveIntensity: 1.1,
    roughness: 0.45,
    metalness: 0.2,
  })
  const plain = new THREE.MeshStandardMaterial({ color: 0x1d5a3a, roughness: 0.45, metalness: 0.2 })
  const body = new THREE.Mesh(new THREE.BoxGeometry(W, H - 0.5, L), [side, side, plain, plain, plain, plain])
  body.position.set(x, 0.35 + (H - 0.5) / 2, z)
  g.add(body)
  const roofM = new THREE.Mesh(new THREE.BoxGeometry(W - 0.15, 0.25, L - 0.3), new THREE.MeshStandardMaterial({ color: 0xd9d4c3 }))
  roofM.position.set(x, 0.35 + H - 0.5 + 0.12, z)
  g.add(roofM)
  // Front: destination board and headlights.
  const dest = new THREE.Mesh(
    new THREE.PlaneGeometry(1.4, 0.35),
    new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffc24d, emissiveIntensity: 2 }),
  )
  dest.position.set(x, 3.75, z - L / 2 - 0.01)
  dest.rotation.y = Math.PI
  g.add(dest)
  for (const o of [-0.7, 0.7]) {
    const head = new THREE.Mesh(
      new THREE.CircleGeometry(0.13, 12),
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff3dd, emissiveIntensity: 4 }),
    )
    head.position.set(x + o, 0.9, z - L / 2 - 0.01)
    head.rotation.y = Math.PI
    g.add(head)
  }
  // Trolley pole up to the wire.
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 3.4, 6), new THREE.MeshStandardMaterial({ color: 0x222222 }))
  pole.position.set(x, 0.35 + H + 0.8, z + 2.6)
  pole.rotation.x = -1.05
  g.add(pole)
  if (eastbound) {
    // Half a turn about its own centre.
    g.rotation.y = Math.PI
    g.position.set(2 * x, 0, 2 * z)
  }
  return g
}
