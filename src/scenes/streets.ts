import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { relief, rng } from '../textures'
import { lights } from './far'

/*
 * Life on the ground of the city seen from the summit: the street grid painted on the ground
 * (roads, centre lines, pavements, zebra crossings), parks with trees and football pitches in the
 * empty blocks, street lamps along every road, and cars driving the grid with their lights on.
 *
 * The city is laid out in square blocks of CELL metres from (GX, GZ); roads run along the block
 * edges. Everything follows the terrain, so streets climb the slopes too.
 */

export interface Zone {
  x0: number
  x1: number
  z0: number
  z1: number
}

export interface StreetsOptions {
  zones: Zone[]
  GX: number
  GZ: number
  CELL: number
  terrain: (x: number, z: number) => number
  /** True where there is no street: water, the river and its banks, the steep hilltop. */
  blocked: (x: number, z: number) => boolean
  /** Centres of the blocks left empty: they become parks. */
  parks: Array<[number, number]>
  lowTier: boolean
}

/** One block of street, 256 px for CELL metres: roads along the edges, the block in the middle. */
function streetTexture(cell: number): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const x = c.getContext('2d')!
  const px = (m: number) => (m / cell) * 256
  const road = px(4.5) // half a road's width on each edge
  const walk = px(1.8)
  // The block (under the buildings), then pavement, then road at every edge.
  x.fillStyle = '#3b3a37'
  x.fillRect(0, 0, 256, 256)
  x.fillStyle = '#6f6c66'
  x.fillRect(road, road, 256 - road * 2, walk)
  x.fillRect(road, 256 - road - walk, 256 - road * 2, walk)
  x.fillRect(road, road, walk, 256 - road * 2)
  x.fillRect(256 - road - walk, road, walk, 256 - road * 2)
  x.fillStyle = '#232427'
  x.fillRect(0, 0, 256, road)
  x.fillRect(0, 256 - road, 256, road)
  x.fillRect(0, 0, road, 256)
  x.fillRect(256 - road, 0, road, 256)
  // Dashed centre lines along the block edges (half on each side, so they meet when tiled).
  x.fillStyle = '#d8d2b8'
  for (let t = road * 2; t < 256 - road * 2; t += 16) {
    x.fillRect(t, 0, 9, 1.5)
    x.fillRect(t, 254.5, 9, 1.5)
    x.fillRect(0, t, 1.5, 9)
    x.fillRect(254.5, t, 1.5, 9)
  }
  // Zebra crossings at each corner.
  x.fillStyle = '#cfcab9'
  for (const [cx, cy] of [
    [0, 0],
    [256, 0],
    [0, 256],
    [256, 256],
  ] as const) {
    for (let k = -2; k <= 2; k++) {
      x.fillRect(cx + (cx ? -road - walk - 4 : road + walk), cy - road + k * 5 + (cy ? 0 : road), 4, 3)
      x.fillRect(cx - road + k * 5 + (cx ? 0 : road), cy + (cy ? -road - walk - 4 : road + walk), 3, 4)
    }
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 8
  return t
}

/** A pitch: grass in stripes with white lines. */
function pitchTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 160
  const x = c.getContext('2d')!
  for (let i = 0; i < 8; i++) {
    x.fillStyle = i % 2 ? '#3f6a3a' : '#466f3e'
    x.fillRect(i * 32, 0, 32, 160)
  }
  x.strokeStyle = '#e8eee4'
  x.lineWidth = 2
  x.strokeRect(8, 8, 240, 144)
  x.beginPath()
  x.moveTo(128, 8)
  x.lineTo(128, 152)
  x.stroke()
  x.beginPath()
  x.arc(128, 80, 20, 0, Math.PI * 2)
  x.stroke()
  x.strokeRect(8, 48, 30, 64)
  x.strokeRect(218, 48, 30, 64)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

export function buildStreets(o: StreetsOptions): { group: THREE.Group; update(time: number, night: number): void } {
  const group = new THREE.Group()
  const r = rng(909)
  const { CELL, GX, GZ, terrain, blocked } = o

  // ---- the street grid, painted on the ground --------------------------------------------------
  const tex = streetTexture(CELL)
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    normalMap: relief(tex, 2),
    roughness: 0.85,
    // Always drawn over the terrain it lies on.
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  })
  mat.userData.flat = true // its relief is set above
  const step = o.lowTier ? 16 : 12
  for (const zone of o.zones) {
    const nx = Math.round((zone.x1 - zone.x0) / step)
    const nz = Math.round((zone.z1 - zone.z0) / step)
    const pos: number[] = []
    const uv: number[] = []
    const ok: boolean[] = []
    for (let j = 0; j <= nz; j++) {
      for (let i = 0; i <= nx; i++) {
        const x = zone.x0 + (i * (zone.x1 - zone.x0)) / nx
        const z = zone.z0 + (j * (zone.z1 - zone.z0)) / nz
        pos.push(x, terrain(x, z) + 0.3, z)
        uv.push((x - GX) / CELL, (z - GZ) / CELL)
        ok.push(!blocked(x, z))
      }
    }
    const idx: number[] = []
    const at = (i: number, j: number) => j * (nx + 1) + i
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const a = at(i, j)
        const b = at(i + 1, j)
        const c = at(i, j + 1)
        const d = at(i + 1, j + 1)
        if (!(ok[a] && ok[b] && ok[c] && ok[d])) continue
        idx.push(a, c, b, b, c, d)
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    g.setIndex(idx)
    g.computeVertexNormals()
    group.add(new THREE.Mesh(g, mat))
  }

  // ---- parks: grass, clumps of trees, and now and then a football pitch -------------------------
  const grass = new THREE.MeshStandardMaterial({ color: 0x35532f, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 })
  const pitchMat = new THREE.MeshStandardMaterial({ map: pitchTexture(), roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -10, polygonOffsetUnits: -10 })
  const trees: THREE.Matrix4[] = []
  // Lawns and pitches are collected and merged: one mesh each, however many parks.
  const lawns: THREE.BufferGeometry[] = []
  const pitches: THREE.BufferGeometry[] = []
  const flat = (w: number, d: number, x: number, y: number, z: number) =>
    new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x, y, z)
  const m4 = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  for (const [cx, cz] of o.parks) {
    const side = CELL - 12
    const y = terrain(cx, cz) + 0.35
    lawns.push(flat(side, side, cx, y + 0.02, cz))
    if (r() < 0.3) {
      pitches.push(flat(side * 0.8, side * 0.52, cx, y + 0.05, cz))
      // Trees around the edge only.
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2
        const s = 2.6 + r() * 1.6
        m4.compose(new THREE.Vector3(cx + Math.cos(a) * side * 0.46, y + s * 0.9, cz + Math.sin(a) * side * 0.46), q, new THREE.Vector3(s, s * 1.1, s))
        trees.push(m4.clone())
      }
    } else {
      const n = 10 + Math.floor(r() * 10)
      for (let k = 0; k < n; k++) {
        const s = 2.4 + r() * 2.4
        m4.compose(new THREE.Vector3(cx + (r() - 0.5) * side * 0.9, y + s * 0.9, cz + (r() - 0.5) * side * 0.9), q, new THREE.Vector3(s, s * (0.9 + r() * 0.4), s))
        trees.push(m4.clone())
      }
    }
  }
  if (lawns.length) group.add(new THREE.Mesh(mergeGeometries(lawns)!, grass))
  if (pitches.length) group.add(new THREE.Mesh(mergeGeometries(pitches)!, pitchMat))
  if (trees.length) {
    const treeMesh = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1, 1),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true }),
      trees.length,
    )
    const greens = [0x2f4f2c, 0x3a5a30, 0x284526, 0x456a36]
    trees.forEach((t, i) => {
      treeMesh.setMatrixAt(i, t)
      treeMesh.setColorAt(i, new THREE.Color(greens[i % greens.length]!))
    })
    group.add(treeMesh)
  }

  // ---- road lines: where lamps stand and cars drive ----------------------------------------------
  interface Line {
    alongX: boolean
    fixed: number
    from: number
    to: number
  }
  const lines: Line[] = []
  for (const zone of o.zones) {
    for (let z = Math.ceil((zone.z0 - GZ) / CELL) * CELL + GZ; z <= zone.z1; z += CELL) lines.push({ alongX: true, fixed: z, from: zone.x0, to: zone.x1 })
    for (let x = Math.ceil((zone.x0 - GX) / CELL) * CELL + GX; x <= zone.x1; x += CELL) lines.push({ alongX: false, fixed: x, from: zone.z0, to: zone.z1 })
  }
  const pointOn = (l: Line, s: number, offset: number): [number, number] => (l.alongX ? [s, l.fixed + offset] : [l.fixed + offset, s])

  // Street lamps every CELL metres along every road, on both sides.
  const lampPos: number[] = []
  const lampCol: number[] = []
  for (const l of lines) {
    for (let s = l.from; s <= l.to; s += CELL / 2) {
      for (const side of [-1, 1]) {
        const [x, z] = pointOn(l, s, side * 5)
        if (blocked(x, z)) continue
        lampPos.push(x, terrain(x, z) + 6, z)
        lampCol.push(1.5, 0.85, 0.42)
      }
    }
  }
  const lamps = lights(new Float32Array(lampPos), new Float32Array(lampCol), 5)
  group.add(lamps)

  // Cars driving the grid, keeping left: bodies as boxes, head and tail lights as soft points.
  const count = o.lowTier ? 140 : 320
  const cars = Array.from({ length: count }, () => {
    const line = lines[Math.floor(r() * lines.length)]!
    const dir = r() < 0.5 ? -1 : 1
    return { line, dir, s0: line.from + r() * (line.to - line.from), v: 7 + r() * 7 }
  })
  const paints = [0xe8e8e6, 0x22262e, 0x6a7a8a, 0xb0101c, 0xc9c4b8, 0x2f4a6a, 0x1c1c1e, 0xb8b8b4]
  const bodies = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.8, 1.4, 4.4).translate(0, 0.7, 0),
    new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.4 }),
    count,
  )
  cars.forEach((_, i) => bodies.setColorAt(i, new THREE.Color(paints[i % paints.length]!)))
  bodies.frustumCulled = false
  group.add(bodies)
  const headPos = new Float32Array(count * 3)
  const tailPos = new Float32Array(count * 3)
  const headCol = new Float32Array(count * 3).fill(1.5)
  const tailCol = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) tailCol.set([2.0, 0.12, 0.08], i * 3)
  const heads = lights(headPos, headCol, 4)
  const tails = lights(tailPos, tailCol, 3.5)
  group.add(heads, tails)
  const yAxis = new THREE.Vector3(0, 1, 0)
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0)

  return {
    group,
    update(time, night) {
      cars.forEach((car, i) => {
        const len = car.line.to - car.line.from
        const s = car.line.from + ((((car.s0 - car.line.from + car.dir * car.v * time) % len) + len) % len)
        // Keep left: the lane is to the left of the direction of travel.
        const offset = (car.line.alongX ? -car.dir : car.dir) * 2
        const [x, z] = pointOn(car.line, s, offset)
        if (blocked(x, z)) {
          bodies.setMatrixAt(i, hidden)
          headPos.set([0, -999, 0], i * 3)
          tailPos.set([0, -999, 0], i * 3)
          return
        }
        const y = terrain(x, z) + 0.35
        const heading = car.line.alongX ? (car.dir > 0 ? -Math.PI / 2 : Math.PI / 2) : car.dir > 0 ? Math.PI : 0
        q.setFromAxisAngle(yAxis, heading)
        m4.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1))
        bodies.setMatrixAt(i, m4)
        const fx = car.line.alongX ? car.dir * 2.3 : 0
        const fz = car.line.alongX ? 0 : car.dir * 2.3
        headPos.set([x + fx, y + 0.7, z + fz], i * 3)
        tailPos.set([x - fx, y + 0.8, z - fz], i * 3)
      })
      bodies.instanceMatrix.needsUpdate = true
      heads.geometry.attributes.position!.needsUpdate = true
      tails.geometry.attributes.position!.needsUpdate = true
      // By day the cars' lamps barely show (they glared, close below the lookout).
      ;(heads.material as THREE.PointsMaterial).opacity = 0.06 + 0.94 * night
      ;(tails.material as THREE.PointsMaterial).opacity = 0.1 + 0.9 * night
      ;(lamps.material as THREE.PointsMaterial).opacity = 0.05 + 0.95 * night
    },
  }
}
