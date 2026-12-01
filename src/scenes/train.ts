import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { peopleMaterial, person, type Pose } from '../people'
import { rng } from '../textures'

/*
 * The last train: five carriages you can see into. Silver bodies with a red stripe and a rounded
 * roof; real window bays and sliding doors on both sides; inside, lit ceiling strips, blue bench
 * seats along the walls, poles and grab rails, and the passengers who made it.
 *
 * The doors on the platform side (-x) slide: open while the train stands at the platform, shut as
 * the chime sounds (setDoors).
 *
 * Train space: carriage i is centred on z = Z_FIRST + i * PITCH, the floor at y = FLOOR, the
 * body x from -HALF_W to HALF_W. Everything with the same material is merged across the whole
 * train, so it is a dozen draw calls however much is in it.
 */

const CARS = 5
const LEN = 18
const PITCH = 18.6
const HALF_W = 1.5
const FLOOR = -0.8 // level with the platform
const WIN_LO = 0.02
const WIN_HI = 1.12
const TOP = 1.5
const DOORS = [-6.9, -2.3, 2.3, 6.9]
const DOOR_W = 1.3
const DOOR_TOP = TOP - 0.15

/** How far each door leaf slides aside to open. */
const SLIDE = DOOR_W / 2 - 0.04

export function buildTrain(zFirst: number): {
  group: THREE.Group
  tailZ: number
  /** 1 open, 0 shut: the platform-side doors. */
  setDoors(open: number): void
} {
  const group = new THREE.Group()
  const r = rng(424)
  const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>()
  // The sliding leaves: those that open toward -z, and those toward +z, each merged on its own.
  const leaves = { [-1]: new Map<THREE.Material, THREE.BufferGeometry[]>(), [1]: new Map<THREE.Material, THREE.BufferGeometry[]>() }
  const put = (geo: THREE.BufferGeometry, mat: THREE.Material, m: THREE.Matrix4, into = byMat) => {
    const g = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(m)
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k)
    if (!g.attributes.uv && !g.attributes.color) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position!.count * 2), 2))
    const list = into.get(mat) ?? []
    list.push(g)
    into.set(mat, list)
  }
  const at = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
    new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1))
  const box = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number) =>
    put(new THREE.BoxGeometry(w, h, d), mat, at(x, y, z))

  // ---- materials (interior ones glow a little: the carriage is lit from inside) -------------------
  const lit = (color: number, glow: number, rough = 0.6, metal = 0) =>
    new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, emissive: color, emissiveIntensity: glow })
  const silver = new THREE.MeshStandardMaterial({ color: 0xc6cad0, roughness: 0.3, metalness: 0.7 })
  const red = new THREE.MeshStandardMaterial({ color: 0xb3121d, roughness: 0.4, metalness: 0.3 })
  const dark = new THREE.MeshStandardMaterial({ color: 0x17181b, roughness: 0.8 })
  const doorMat = new THREE.MeshStandardMaterial({ color: 0xa8232c, roughness: 0.4, metalness: 0.3 })
  const glass = new THREE.MeshStandardMaterial({ color: 0x9fb4c4, transparent: true, opacity: 0.16, roughness: 0.25, metalness: 0.1, depthWrite: false })
  const floorMat = lit(0x5a5c62, 0.22, 0.8)
  const wallIn = lit(0xd8dbe0, 0.3, 0.6)
  const ceiling = lit(0xe8eaee, 0.35, 0.7)
  const strip = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xf4f8ff, emissiveIntensity: 2.2 })
  const seat = lit(0x2f5a9a, 0.25, 0.85)
  const chrome = lit(0xd8dce2, 0.18, 0.25, 0.9)
  const people = peopleMaterial(0.38)

  // The rounded roof, as one extruded cross-section.
  const roofShape = new THREE.Shape()
  roofShape.moveTo(-HALF_W, DOOR_TOP)
  roofShape.lineTo(-HALF_W, TOP)
  roofShape.quadraticCurveTo(-HALF_W + 0.1, TOP + 0.3, 0, TOP + 0.36)
  roofShape.quadraticCurveTo(HALF_W - 0.1, TOP + 0.3, HALF_W, TOP)
  roofShape.lineTo(HALF_W, DOOR_TOP)
  roofShape.lineTo(-HALF_W, DOOR_TOP)
  const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: LEN, bevelEnabled: false, curveSegments: 10 })
  roofGeo.translate(0, 0, -LEN / 2)

  const poses: Pose[] = ['sit', 'sit', 'sitPhone', 'sitPhone', 'sit']
  for (let c = 0; c < CARS; c++) {
    const zc = zFirst + c * PITCH
    // ---- body -----------------------------------------------------------------------------------
    put(roofGeo, silver, at(0, 0, zc))
    // Under the windows, and the floor's edge, with a red stripe along both sides.
    // Where the body is solid along each side: all the way on the far side; between the doorways
    // on the platform side, whose doors open.
    const gaps: Array<[number, number]> = [[-LEN / 2, DOORS[0]! - DOOR_W / 2], ...DOORS.slice(0, -1).map((d, i): [number, number] => [d + DOOR_W / 2, DOORS[i + 1]! - DOOR_W / 2]), [DOORS[DOORS.length - 1]! + DOOR_W / 2, LEN / 2]]
    for (const side of [-1, 1]) {
      const x = side * (HALF_W - 0.03)
      const spans: Array<[number, number]> = side < 0 ? gaps : [[-LEN / 2, LEN / 2]]
      for (const [a, b] of spans) {
        const zm = zc + (a + b) / 2
        box(0.06, WIN_LO - (FLOOR - 0.55), b - a, silver, x, (WIN_LO + FLOOR - 0.55) / 2, zm)
        box(0.02, 0.12, b - a, red, side * (HALF_W + 0.005), FLOOR + 0.35, zm)
        // The band between the tops of the windows and the roof.
        box(0.06, DOOR_TOP - WIN_HI, b - a, silver, x, (DOOR_TOP + WIN_HI) / 2, zm)
      }
      // Under the doorways, the body below the floor carries on.
      if (side < 0) for (const d of DOORS) box(0.06, 0.55, DOOR_W, silver, x, FLOOR - 0.275, zc + d)
      // Window pillars, door frames and door leaves (each door has its own window).
      const edges = [-LEN / 2, ...DOORS.flatMap((d) => [d - DOOR_W / 2, d + DOOR_W / 2]), LEN / 2]
      for (let i = 0; i < edges.length; i += 2) {
        const a = edges[i]!
        const b = edges[i + 1]!
        // A pillar at each end of the window run and one in the middle.
        for (const p of [a + 0.12, (a + b) / 2, b - 0.12]) box(0.06, WIN_HI - WIN_LO, 0.24, silver, x, (WIN_LO + WIN_HI) / 2, zc + p)
        put(new THREE.PlaneGeometry(b - a - 0.24, WIN_HI - WIN_LO), glass, at(side * (HALF_W - 0.02), (WIN_LO + WIN_HI) / 2, zc + (a + b) / 2, 0, Math.PI / 2))
      }
      for (const d of DOORS) {
        if (side < 0) {
          // Platform side: two leaves that slide apart, each with its own pane, meeting on a
          // rubber edge.
          for (const leaf of [-1, 1] as const) {
            const lz = zc + d + (leaf * DOOR_W) / 4
            const into = leaves[leaf]
            const lx = side * (HALF_W + 0.02)
            const lw = DOOR_W / 2 - 0.01
            put(new THREE.BoxGeometry(0.05, WIN_LO - FLOOR, lw), doorMat, at(lx, (WIN_LO + FLOOR) / 2, lz), into)
            put(new THREE.BoxGeometry(0.05, TOP - 0.15 - WIN_HI, lw), doorMat, at(lx, (TOP - 0.15 + WIN_HI) / 2, lz), into)
            put(new THREE.BoxGeometry(0.05, WIN_HI - WIN_LO, 0.08), doorMat, at(lx, (WIN_LO + WIN_HI) / 2, lz - (leaf * lw) / 2 + leaf * 0.04), into)
            put(new THREE.BoxGeometry(0.05, WIN_HI - WIN_LO, 0.08), doorMat, at(lx, (WIN_LO + WIN_HI) / 2, lz + (leaf * lw) / 2 - leaf * 0.04), into)
            put(new THREE.BoxGeometry(0.06, TOP - FLOOR - 0.15, 0.02), dark, at(lx, (TOP - 0.15 + FLOOR) / 2, lz - (leaf * lw) / 2), into)
            put(new THREE.PlaneGeometry(lw - 0.16, WIN_HI - WIN_LO - 0.1), glass, at(lx - 0.005, (WIN_LO + WIN_HI) / 2, lz, 0, Math.PI / 2), into)
          }
          continue
        }
        for (const leaf of [-1, 1]) {
          const lz = zc + d + (leaf * DOOR_W) / 4
          box(0.05, WIN_LO - FLOOR, DOOR_W / 2 - 0.02, doorMat, side * (HALF_W - 0.01), (WIN_LO + FLOOR) / 2, lz)
          box(0.05, TOP - 0.15 - WIN_HI, DOOR_W / 2 - 0.02, doorMat, side * (HALF_W - 0.01), (TOP - 0.15 + WIN_HI) / 2, lz)
        }
        box(0.06, TOP - FLOOR - 0.15, 0.04, dark, x, (TOP - 0.15 + FLOOR) / 2, zc + d)
        put(new THREE.PlaneGeometry(DOOR_W - 0.3, WIN_HI - WIN_LO - 0.1), glass, at(side * (HALF_W - 0.01), (WIN_LO + WIN_HI) / 2, zc + d, 0, Math.PI / 2))
      }
    }
    // Ends of the carriage, the gangway bellows to the next one, and the underframe with bogies.
    for (const e of [-1, 1]) box(HALF_W * 2, TOP - FLOOR + 0.55, 0.08, silver, 0, (TOP + FLOOR - 0.55) / 2, zc + e * (LEN / 2 - 0.04))
    if (c < CARS - 1) box(1.4, 2.1, PITCH - LEN + 0.1, dark, 0, FLOOR + 1.05, zc + LEN / 2 + (PITCH - LEN) / 2)
    // Underframe and bogies; the wheels stand on the rails (1.1 m below the floor).
    box(HALF_W * 2 - 0.3, 0.45, LEN - 1, dark, 0, FLOOR - 0.33, zc)
    for (const bz of [-6.2, 6.2]) {
      box(2.2, 0.3, 2.6, dark, 0, FLOOR - 0.62, zc + bz)
      for (const wz of [-0.9, 0.9]) {
        for (const wx of [-0.72, 0.72]) {
          put(new THREE.CylinderGeometry(0.42, 0.42, 0.12, 18), dark, at(wx, FLOOR - 0.68, zc + bz + wz, 0, 0, Math.PI / 2))
        }
      }
    }

    // ---- interior -------------------------------------------------------------------------------
    box(HALF_W * 2 - 0.08, 0.04, LEN - 0.2, floorMat, 0, FLOOR, zc)
    put(new THREE.PlaneGeometry(HALF_W * 2 - 0.1, LEN - 0.2), ceiling, at(0, TOP - 0.06, zc, Math.PI / 2))
    for (const sx of [-0.62, 0.62]) box(0.12, 0.03, LEN - 1.2, strip, sx, TOP - 0.08, zc)
    for (const side of [-1, 1]) {
      // Inner wall faces below and above the windows (open at the platform side's doorways).
      const inner: Array<[number, number]> = side < 0 ? gaps : [[-LEN / 2 + 0.1, LEN / 2 - 0.1]]
      for (const [a, b] of inner) {
        box(0.02, WIN_LO - FLOOR, b - a, wallIn, side * (HALF_W - 0.08), (WIN_LO + FLOOR) / 2, zc + (a + b) / 2)
        box(0.02, TOP - WIN_HI, b - a, wallIn, side * (HALF_W - 0.08), (TOP + WIN_HI) / 2, zc + (a + b) / 2)
      }
      // Grab rails along the ceiling.
      put(new THREE.CylinderGeometry(0.018, 0.018, LEN - 1, 8), chrome, at(side * 0.62, TOP - 0.3, zc, Math.PI / 2))
    }
    // Bench seats along both walls between the doors, with seat backs and armrests.
    const runs: Array<[number, number]> = [
      [-LEN / 2 + 0.3, DOORS[0]! - DOOR_W / 2 - 0.15],
      [DOORS[0]! + DOOR_W / 2 + 0.15, DOORS[1]! - DOOR_W / 2 - 0.15],
      [DOORS[1]! + DOOR_W / 2 + 0.15, DOORS[2]! - DOOR_W / 2 - 0.15],
      [DOORS[2]! + DOOR_W / 2 + 0.15, DOORS[3]! - DOOR_W / 2 - 0.15],
      [DOORS[3]! + DOOR_W / 2 + 0.15, LEN / 2 - 0.3],
    ]
    for (const side of [-1, 1]) {
      for (const [a, b] of runs) {
        box(0.46, 0.1, b - a, seat, side * (HALF_W - 0.33), FLOOR + 0.42, zc + (a + b) / 2)
        box(0.1, 0.5, b - a, seat, side * (HALF_W - 0.14), FLOOR + 0.72, zc + (a + b) / 2)
        for (const e of [a, b]) box(0.5, 0.04, 0.04, chrome, side * (HALF_W - 0.33), FLOOR + 0.65, zc + e)
      }
    }
    // Poles at each door, floor to ceiling.
    for (const d of DOORS) put(new THREE.CylinderGeometry(0.02, 0.02, TOP - FLOOR, 8), chrome, at(0, (TOP + FLOOR) / 2, zc + d))

    // ---- passengers -----------------------------------------------------------------------------
    // Seated along both benches (facing across the aisle), and a few standing by the doors.
    for (const side of [-1, 1]) {
      for (const [a, b] of runs) {
        const seats = Math.floor((b - a) / 0.62)
        for (let k = 0; k < seats; k++) {
          if (r() > 0.42) continue
          const z = zc + a + 0.31 + k * 0.62
          const pose = poses[Math.floor(r() * poses.length)]!
          const geo = person(r, pose)
          // Face the aisle: people on the -x bench face +x, and the other way round.
          put(geo, people, at(side * (HALF_W - 0.42), FLOOR + 0.0, z, 0, side < 0 ? Math.PI / 2 : -Math.PI / 2))
        }
      }
    }
    for (const d of DOORS) {
      if (r() < 0.45) continue
      const pose: Pose = r() < 0.5 ? 'standPole' : r() < 0.6 ? 'standPhone' : 'stand'
      const geo = person(r, pose)
      put(geo, people, at(-0.3 + r() * 0.4, FLOOR + 0.02, zc + d + (r() - 0.5) * 0.6, 0, r() * Math.PI * 2))
    }
  }

  // Lamps at the back of the last carriage, and its tail lights.
  const tailZ = zFirst + (CARS - 1) * PITCH + LEN / 2
  const tail = new THREE.MeshStandardMaterial({ color: 0x330000, emissive: 0xff1a1a, emissiveIntensity: 4 })
  for (const x of [-0.9, 0.9]) box(0.3, 0.18, 0.05, tail, x, FLOOR - 0.3, tailZ + 0.03)
  const head = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xfff2d6, emissiveIntensity: 3 })
  for (const x of [-0.9, 0.9]) box(0.3, 0.18, 0.05, head, x, FLOOR - 0.3, zFirst - LEN / 2 - 0.03)

  for (const [mat, geos] of byMat) {
    // People carry vertex colours and no UVs; everything else, UVs and no colours.
    const merged = mergeGeometries(geos, false)
    if (merged) group.add(new THREE.Mesh(merged, mat))
  }
  const leafGroups: Record<number, THREE.Group> = {}
  for (const dir of [-1, 1] as const) {
    const lg = new THREE.Group()
    for (const [mat, geos] of leaves[dir]) {
      const merged = mergeGeometries(geos, false)
      if (merged) lg.add(new THREE.Mesh(merged, mat))
    }
    group.add(lg)
    leafGroups[dir] = lg
  }
  return {
    group,
    tailZ,
    setDoors(open: number) {
      const k = Math.min(1, Math.max(0, open))
      leafGroups[-1]!.position.z = -SLIDE * k
      leafGroups[1]!.position.z = SLIDE * k
    },
  }
}
