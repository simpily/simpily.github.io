import * as THREE from 'three'
import { rainMaterial, rainPane } from './glassRain'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { meter } from './textures'

/*
 * A Hong Kong taxi, modelled on the boxy red-and-silver sedans the city's taxis have been for
 * decades: red body, silver roof and pillars, chrome bumpers, fender mirrors, a lit TAXI sign.
 *
 * Taxi space: origin on the ground at the car's centre, facing -z, x to the right. Hong Kong
 * drives on the left, so the driver sits on the right; you sit behind the empty front passenger
 * seat, at EYE. The same model serves the street (seen from outside) and the bridge (from inside).
 */

/** Where your eyes are: the rear left seat, leaning a little toward the middle to see the road. */
export const EYE = new THREE.Vector3(-0.22, 1.25, 0.72)

const HALF_W = 0.86
const BELT = 0.95 // the beltline: bottom of the windows
const ROOF = 1.47
const WS_BASE = -0.95 // windshield base (z)
const WS_TOP = -0.22 // windshield top (z)
const RW_TOP = 0.95 // rear window top (z)
const RW_BASE = 1.28 // rear window base (z)
const AXLE = 1.36
const WHEEL_R = 0.33

function signTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 80
  const x = c.getContext('2d')
  if (!x) throw new Error('2D canvas unavailable')
  x.fillStyle = '#f4f1ea'
  x.fillRect(0, 0, 256, 80)
  x.fillStyle = '#c4121d'
  x.font = '800 60px "Helvetica Neue", Arial, sans-serif'
  x.textAlign = 'center'
  x.textBaseline = 'middle'
  x.fillText('TAXI', 128, 44)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function plateTexture(text: string): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 64
  const x = c.getContext('2d')
  if (!x) throw new Error('2D canvas unavailable')
  x.fillStyle = '#f2d21b'
  x.fillRect(0, 0, 256, 64)
  x.strokeStyle = '#111'
  x.lineWidth = 4
  x.strokeRect(4, 4, 248, 56)
  x.fillStyle = '#111'
  x.font = '700 40px "Helvetica Neue", Arial, sans-serif'
  x.textAlign = 'center'
  x.textBaseline = 'middle'
  x.fillText(text, 128, 34)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** What to build: the taxi itself (defaults), or an ordinary car from the same body. */
export interface CarOptions {
  /** Body colour (taxi red by default). */
  body?: number
  /** Roof and pillar colour (taxi silver by default; ordinary cars match the body). */
  roof?: number
  /** The lit TAXI sign on the roof. */
  sign?: boolean
  /** The full cabin you can sit in (seats, dash, meter, driver); otherwise a dark interior. */
  cabin?: boolean
  /** The dome light and the headlight beam (real lights, so only on the taxi you ride). */
  lamps?: boolean
  /** Rain on the windows you look out of (left side and windshield), blown by the airflow. */
  rain?: boolean
}

/** The inside face of the side windows, as x in the car's frame. */
export const SIDE_GLASS_X = -(HALF_W - 0.1)

export function buildTaxi(opts: CarOptions = {}): {
  group: THREE.Group
  /** Rides with your door; its children are placed in the car's frame (e.g. on your window). */
  doorMount: THREE.Group
  setFare(fare: number): void
  setDoor(open: number): void
} {
  const withSign = opts.sign ?? true
  const withCabin = opts.cabin ?? true
  const withLamps = opts.lamps ?? true
  const g = new THREE.Group()

  // ---- materials ----------------------------------------------------------------------------------
  const red = new THREE.MeshStandardMaterial({ color: opts.body ?? 0xb0101c, roughness: 0.32, metalness: 0.35 })
  const silver = new THREE.MeshStandardMaterial({ color: opts.roof ?? (opts.body !== undefined ? opts.body : 0xc9ccd1), roughness: 0.3, metalness: 0.6 })
  const hubMat = new THREE.MeshStandardMaterial({ color: 0xc9ccd1, roughness: 0.3, metalness: 0.75 })
  const chrome = new THREE.MeshStandardMaterial({ color: 0xe2e4e8, roughness: 0.12, metalness: 1 })
  const black = new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.6 })
  const rubber = new THREE.MeshStandardMaterial({ color: 0x111112, roughness: 0.85 })
  // Lightly frosted, weak reflections: the street and bridge lamps sweep past without glaring.
  const glass = new THREE.MeshStandardMaterial({
    color: 0x1a2430,
    roughness: 0.32,
    metalness: 0.1,
    envMapIntensity: 0.25,
    transparent: true,
    opacity: 0.32,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
  const trim = new THREE.MeshStandardMaterial({ color: 0x2a2b2f, roughness: 0.7 })
  const seat = new THREE.MeshStandardMaterial({ color: 0x34363c, roughness: 0.92 })
  const liner = new THREE.MeshStandardMaterial({ color: 0x8b8679, roughness: 0.95, side: THREE.DoubleSide })
  const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4dd, emissiveIntensity: 3 })
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x330000, emissive: 0xff0410, emissiveIntensity: 1.5 })
  const amber = new THREE.MeshStandardMaterial({ color: 0x331a00, emissive: 0xffa21a, emissiveIntensity: 1.2 })

  const box = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
    m.position.set(x, y, z)
    g.add(m)
    return m
  }
  /** A box with softened edges, for upholstery and the dash. */
  const soft = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, radius = 0.04) => {
    const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(radius, w / 2, h / 2, d / 2)), mat)
    m.position.set(x, y, z)
    g.add(m)
    return m
  }
  /** A flat quad through four points (in order around its edge). */
  const quad = (pts: THREE.Vector3[], mat: THREE.Material) => {
    const geo = new THREE.BufferGeometry().setFromPoints([pts[0]!, pts[1]!, pts[2]!, pts[0]!, pts[2]!, pts[3]!])
    geo.computeVertexNormals()
    const m = new THREE.Mesh(geo, mat)
    g.add(m)
    return m
  }
  /** A bar of square section from a to b (pillars, frames). */
  const bar = (a: THREE.Vector3, b: THREE.Vector3, size: number, mat: THREE.Material) => {
    const len = a.distanceTo(b)
    const m = new THREE.Mesh(new THREE.BoxGeometry(size, size, len), mat)
    m.position.copy(a).add(b).multiplyScalar(0.5)
    m.lookAt(b)
    g.add(m)
    return m
  }
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

  // Side profile in (z, y), used for the door skins: sill, both wheel arches, up to the beltline.
  const side = new THREE.Shape()
  side.moveTo(-2.3, 0.3)
  side.lineTo(-AXLE - 0.42, 0.3)
  side.absarc(-AXLE, 0.33, 0.42, Math.PI, 0, true)
  side.lineTo(AXLE - 0.42, 0.3)
  side.absarc(AXLE, 0.33, 0.42, Math.PI, 0, true)
  side.lineTo(2.3, 0.3)
  side.lineTo(2.33, 0.6)
  side.lineTo(2.28, 0.86)
  side.lineTo(2.15, 0.97)
  side.lineTo(RW_BASE, 0.98)
  side.lineTo(WS_BASE, BELT)
  side.lineTo(-2.12, 0.88)
  side.lineTo(-2.3, 0.8)
  side.lineTo(-2.33, 0.6)
  side.lineTo(-2.3, 0.3)
  /** A body panel from a side-profile shape (shape x is the car's z), 7 cm thick. */
  const skin = (shape: THREE.Shape) => {
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2, curveSegments: 14 })
    geo.rotateY(-Math.PI / 2) // the extrusion now runs along the car's -x
    return new THREE.Mesh(geo, red)
  }
  const right = skin(side)
  right.position.x = HALF_W
  g.add(right)

  // The left side is in three pieces, so the rear door (yours) can open: in front of the door,
  // the door itself, and behind it. The door hinges at its front edge, just behind the B pillar.
  const HINGE_Z = 0.18
  const DOOR_END = 1.08
  const arcAngle = (z: number) => Math.acos((z - AXLE) / 0.42)
  const front = new THREE.Shape()
  front.moveTo(HINGE_Z - 0.02, 0.3)
  front.lineTo(-AXLE + 0.42, 0.3)
  front.absarc(-AXLE, 0.33, 0.42, 0, Math.PI, false)
  front.lineTo(-2.3, 0.3)
  front.lineTo(-2.33, 0.6)
  front.lineTo(-2.3, 0.8)
  front.lineTo(-2.12, 0.88)
  front.lineTo(WS_BASE, BELT)
  front.lineTo(HINGE_Z - 0.02, BELT + 0.005)
  const doorShape = new THREE.Shape()
  doorShape.moveTo(HINGE_Z, 0.3)
  doorShape.lineTo(AXLE - 0.42, 0.3)
  doorShape.absarc(AXLE, 0.33, 0.42, Math.PI, arcAngle(DOOR_END), true)
  doorShape.lineTo(DOOR_END, 0.975)
  doorShape.lineTo(HINGE_Z, BELT + 0.007)
  const back = new THREE.Shape()
  back.moveTo(DOOR_END + 0.02, 0.975)
  back.lineTo(DOOR_END + 0.02, 0.33 + 0.42 * Math.sin(arcAngle(DOOR_END + 0.02)))
  back.absarc(AXLE, 0.33, 0.42, arcAngle(DOOR_END + 0.02), 0, true)
  back.lineTo(2.3, 0.3)
  back.lineTo(2.33, 0.6)
  back.lineTo(2.28, 0.86)
  back.lineTo(2.15, 0.97)
  back.lineTo(RW_BASE, 0.98)
  for (const sh of [front, back]) {
    const m = skin(sh)
    m.position.x = -HALF_W + 0.07
    g.add(m)
  }
  // The door: its skin, window, handle and inside panel, all turning about the hinge.
  const door = new THREE.Group()
  door.position.set(-HALF_W, 0, HINGE_Z)
  g.add(door)
  const doorMount = new THREE.Group()
  doorMount.position.set(HALF_W, 0, -HINGE_Z)
  door.add(doorMount)
  const doorSkin = skin(doorShape)
  doorSkin.position.set(0.07, 0, -HINGE_Z)
  door.add(doorSkin)

  // Bonnet and boot: solid wedges between the skins, ending at the windshield and rear window.
  const wedge = (pts: Array<[number, number]>) => {
    const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)))
    const geo = new THREE.ExtrudeGeometry(s, { depth: HALF_W * 2 - 0.1, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2 })
    geo.rotateY(-Math.PI / 2)
    const m = new THREE.Mesh(geo, red)
    m.position.x = HALF_W - 0.05
    g.add(m)
  }
  wedge([
    [-2.3, 0.62],
    [-2.27, 0.84],
    [-2.12, 0.92],
    [WS_BASE, BELT + 0.02],
    [WS_BASE, 0.62],
  ])
  wedge([
    [RW_BASE, 0.62],
    [RW_BASE, 0.99],
    [2.15, 0.98],
    [2.28, 0.87],
    [2.32, 0.62],
  ])

  // Silver roof and pillars.
  box(HALF_W * 2 - 0.2, 0.05, RW_TOP - WS_TOP + 0.1, silver, 0, ROOF + 0.02, (RW_TOP + WS_TOP) / 2)
  for (const sx of [-1, 1]) {
    const x = sx * (HALF_W - 0.1)
    bar(V(x, BELT, WS_BASE), V(x, ROOF, WS_TOP), 0.07, silver) // A pillar
    bar(V(x, BELT, 0.14), V(x, ROOF, 0.14), 0.08, silver) // B pillar
    bar(V(x, BELT + 0.02, RW_BASE), V(x, ROOF, RW_TOP), 0.16, silver) // C pillar
    bar(V(x, ROOF - 0.02, WS_TOP), V(x, ROOF - 0.02, RW_TOP), 0.06, silver) // roof rail
    // Door seams and handles.
    box(0.01, BELT - 0.35, 0.012, black, x + sx * 0.035, (BELT + 0.35) / 2, -0.88)
    box(0.01, BELT - 0.35, 0.012, black, x + sx * 0.035, (BELT + 0.35) / 2, 0.14)
    box(0.01, BELT - 0.35, 0.012, black, x + sx * 0.035, (BELT + 0.35) / 2, 1.1)
    for (const z of [-0.2, 0.7]) {
      const h = box(0.02, 0.03, 0.14, chrome, x + sx * 0.04, 0.86, z)
      if (sx < 0 && z > 0) {
        g.remove(h)
        h.position.x += HALF_W
        h.position.z -= HINGE_Z
        door.add(h)
      }
    }
    // Fender mirror on a stalk, out near the front wheel, as on these taxis.
    box(0.02, 0.12, 0.02, black, x + sx * 0.02, 0.98, -1.75)
    box(0.06, 0.1, 0.14, black, x + sx * 0.03, 1.08, -1.75)
  }
  // Glass: windshield, rear window and four side windows.
  quad([V(-0.76, BELT, WS_BASE), V(0.76, BELT, WS_BASE), V(0.7, ROOF - 0.02, WS_TOP), V(-0.7, ROOF - 0.02, WS_TOP)], glass)
  quad([V(-0.7, ROOF - 0.02, RW_TOP), V(0.7, ROOF - 0.02, RW_TOP), V(0.76, BELT + 0.03, RW_BASE), V(-0.76, BELT + 0.03, RW_BASE)], glass)
  for (const sx of [-1, 1]) {
    const x = sx * (HALF_W - 0.1)
    quad([V(x, BELT, WS_BASE + 0.05), V(x, BELT, 0.1), V(x, ROOF - 0.04, 0.1), V(x, ROOF - 0.04, WS_TOP + 0.05)], glass)
    const rearWin = quad([V(x, BELT, 0.2), V(x, BELT + 0.02, RW_BASE - 0.12), V(x, ROOF - 0.04, RW_TOP - 0.05), V(x, ROOF - 0.04, 0.2)], glass)
    if (sx < 0) {
      // Your window goes with your door, framed in silver.
      g.remove(rearWin)
      rearWin.position.set(HALF_W, 0, -HINGE_Z)
      door.add(rearWin)
      const frame = (a: THREE.Vector3, b: THREE.Vector3) => {
        const m = bar(a, b, 0.035, silver)
        g.remove(m)
        m.position.x += HALF_W
        m.position.z -= HINGE_Z
        door.add(m)
      }
      frame(V(x, ROOF - 0.04, 0.2), V(x, ROOF - 0.04, RW_TOP - 0.05))
      frame(V(x, BELT + 0.02, DOOR_END - 0.04), V(x, ROOF - 0.05, RW_TOP - 0.06))
    }
  }

  // Front and back: chrome bumpers, grille, lamps, plates.
  box(HALF_W * 2 + 0.06, 0.16, 0.14, chrome, 0, 0.42, -2.36)
  box(HALF_W * 2 + 0.06, 0.16, 0.14, chrome, 0, 0.42, 2.36)
  box(HALF_W * 2 - 0.1, 0.32, 0.3, red, 0, 0.62, -2.2)
  box(HALF_W * 2 - 0.1, 0.32, 0.3, red, 0, 0.62, 2.2)
  box(0.8, 0.2, 0.03, black, 0, 0.7, -2.36)
  for (let i = 0; i < 5; i++) box(0.78, 0.012, 0.035, chrome, 0, 0.62 + i * 0.04, -2.37)
  for (const sx of [-1, 1]) {
    box(0.3, 0.14, 0.03, headMat, sx * 0.6, 0.72, -2.36)
    box(0.12, 0.08, 0.03, amber, sx * 0.79, 0.72, -2.35)
    box(0.36, 0.1, 0.03, tailMat, sx * 0.6, 0.76, 2.36)
    box(0.12, 0.1, 0.03, amber, sx * 0.8, 0.76, 2.355)
  }
  const plate = (text: string, z: number, rot: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.13), new THREE.MeshStandardMaterial({ map: plateTexture(text), roughness: 0.5 }))
    m.position.set(0, 0.5, z)
    m.rotation.y = rot
    g.add(m)
  }
  plate('TX 2028', -2.44, Math.PI)
  plate('TX 2028', 2.44, 0)

  // Wheels: tyres with silver hubcaps.
  const tyre = new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.22, 24).rotateZ(Math.PI / 2)
  const hub = new THREE.CylinderGeometry(WHEEL_R * 0.62, WHEEL_R * 0.62, 0.23, 18).rotateZ(Math.PI / 2)
  for (const [x, z] of [
    [-0.76, -AXLE],
    [0.76, -AXLE],
    [-0.76, AXLE],
    [0.76, AXLE],
  ] as const) {
    const t = new THREE.Mesh(tyre, rubber)
    t.position.set(x, WHEEL_R, z)
    const h = new THREE.Mesh(hub, hubMat)
    h.position.set(x, WHEEL_R, z)
    g.add(t, h)
  }

  if (withSign) {
    // The roof sign: white with red TAXI, lit from inside, on its base.
    const st = signTexture()
    const signMat = new THREE.MeshStandardMaterial({ map: st, emissive: 0xffffff, emissiveMap: st, emissiveIntensity: 1.1, roughness: 0.4 })
    const signBox = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.18, 0.2), [trim, trim, trim, trim, signMat, signMat])
    signBox.position.set(0, ROOF + 0.14, 0.2)
    g.add(signBox)
    box(0.5, 0.05, 0.16, trim, 0, ROOF + 0.06, 0.2)
  }

  if (withLamps) {
    // A soft dome light, so the cabin reads at night instead of going black.
    const dome = new THREE.PointLight(0xffe2b8, 0.45, 2.4, 2)
    dome.position.set(0, ROOF - 0.15, -0.15)
    g.add(dome)
    // Headlight beam on the road ahead.
    const beam = new THREE.SpotLight(0xfff0d8, 40, 40, 0.5, 0.6, 1.4)
    beam.position.set(0, 0.8, -2.3)
    beam.target.position.set(0, 0, -14)
    g.add(beam, beam.target)
  }

  // ---- trim and small parts ----------------------------------------------------------------------
  const rubber2 = new THREE.MeshStandardMaterial({ color: 0x151517, roughness: 0.7 })
  /** A strip along a side of the car from z0 to z1; on the left, the door's share goes with it. */
  const sideStrip = (sx: number, z0: number, z1: number, y: number, h: number, mat: THREE.Material, out: number) => {
    const x = sx * (HALF_W + out)
    if (sx > 0) {
      box(0.03, h, z1 - z0, mat, x, y, (z0 + z1) / 2)
      return
    }
    const parts: Array<[number, number, boolean]> = [
      [z0, Math.min(z1, HINGE_Z), false],
      [Math.max(z0, HINGE_Z), Math.min(z1, DOOR_END), true],
      [Math.max(z0, DOOR_END), z1, false],
    ]
    for (const [a, b, onDoor] of parts) {
      if (b - a < 0.02) continue
      const m = box(0.03, h, b - a, mat, x, y, (a + b) / 2)
      if (onDoor) {
        g.remove(m)
        m.position.x += HALF_W
        m.position.z -= HINGE_Z
        door.add(m)
      }
    }
  }
  for (const sx of [-1, 1]) {
    // Chrome along the bottom of the windows, and a rubber rubbing strip along the doors.
    sideStrip(sx, WS_BASE, RW_BASE, BELT + 0.005, 0.025, chrome, 0.012)
    sideStrip(sx, -AXLE + 0.48, AXLE - 0.48, 0.6, 0.06, rubber2, 0.02)
    // Amber side indicators on the front wings, and mud flaps behind each wheel.
    box(0.02, 0.05, 0.12, amber, sx * (HALF_W + 0.02), 0.78, -1.95)
    for (const z of [-AXLE + 0.5, AXLE + 0.5]) box(0.12, 0.22, 0.02, rubber2, sx * 0.76, 0.25, z)
  }
  // Spoked wheel rims with a centre cap, on the outer face of each hubcap.
  const spoke = new THREE.BoxGeometry(0.02, 0.36, 0.04)
  for (const [x, z] of [
    [-0.76, -AXLE],
    [0.76, -AXLE],
    [-0.76, AXLE],
    [0.76, AXLE],
  ] as const) {
    const face = x + Math.sign(x) * 0.118
    for (let k = 0; k < 5; k++) {
      const m = new THREE.Mesh(spoke, chrome)
      m.position.set(face, WHEEL_R, z)
      m.rotation.x = (k / 5) * Math.PI
      g.add(m)
    }
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 12).rotateZ(Math.PI / 2), chrome)
    cap.position.set(face + Math.sign(x) * 0.01, WHEEL_R, z)
    g.add(cap)
  }
  // Wipers resting at the foot of the windscreen.
  for (const x of [-0.35, 0.3]) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.02, 0.025), black)
    w.position.set(x, BELT + 0.03, WS_BASE - 0.05)
    w.rotation.y = 0.12
    g.add(w)
  }
  // An aerial on the back wing, the roof sign's base, and the exhaust.
  const aerial = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.01, 0.75, 6), black)
  aerial.position.set(-0.7, 1.35, 1.95)
  aerial.rotation.x = 0.25
  g.add(aerial)
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.25, 10).rotateX(Math.PI / 2), chrome)
  pipe.position.set(0.55, 0.24, 2.3)
  g.add(pipe)

  let setFareFn: (fare: number) => void = () => {}
  let meterFace: THREE.Object3D | null = null
  if (withCabin) {
    // ---- the cabin ----------------------------------------------------------------------------------
    box(HALF_W * 2 - 0.16, 0.04, RW_BASE - WS_BASE, trim, 0, 0.34, (RW_BASE + WS_BASE) / 2) // floor
    // Roof liner, just under the roof.
    box(HALF_W * 2 - 0.22, 0.02, RW_TOP - WS_TOP, liner, 0, ROOF - 0.04, (RW_TOP + WS_TOP) / 2)
    // Door panels up to the beltline, with armrests.
    for (const sx of [-1, 1]) {
      if (sx > 0) {
        box(0.05, BELT - 0.36, RW_BASE - WS_BASE - 0.1, trim, sx * (HALF_W - 0.12), (BELT + 0.36) / 2, (RW_BASE + WS_BASE) / 2)
      } else {
        // On your side the inside panel is in three parts too; the middle one is the door's.
        box(0.05, BELT - 0.36, HINGE_Z - WS_BASE - 0.05, trim, -(HALF_W - 0.12), (BELT + 0.36) / 2, (HINGE_Z + WS_BASE) / 2)
        box(0.05, BELT - 0.36, RW_BASE - DOOR_END - 0.05, trim, -(HALF_W - 0.12), (BELT + 0.36) / 2, (RW_BASE + DOOR_END) / 2)
        const panel = box(0.05, BELT - 0.36, DOOR_END - HINGE_Z - 0.02, trim, -(HALF_W - 0.12), (BELT + 0.36) / 2, (HINGE_Z + DOOR_END) / 2)
        g.remove(panel)
        panel.position.x += HALF_W
        panel.position.z -= HINGE_Z
        door.add(panel)
      }
      const rest = soft(0.1, 0.05, 0.5, seat, sx * (HALF_W - 0.18), 0.72, 0.65, 0.02)
      if (sx < 0) {
        g.remove(rest)
        rest.position.x += HALF_W
        rest.position.z -= HINGE_Z
        door.add(rest)
      }
      soft(0.1, 0.05, 0.5, seat, sx * (HALF_W - 0.18), 0.72, -0.45, 0.02)
      // Black sill along the bottom of the windows, inside, over the top edge of the body.
      if (sx > 0) box(0.12, 0.04, RW_BASE - WS_BASE, black, sx * (HALF_W - 0.06), BELT + 0.01, (RW_BASE + WS_BASE) / 2)
      else {
        // On your side the sill stops at the door opening; the door carries its own.
        box(0.12, 0.04, HINGE_Z - WS_BASE, black, -(HALF_W - 0.06), BELT + 0.01, (HINGE_Z + WS_BASE) / 2)
        const sill = box(0.12, 0.04, DOOR_END - HINGE_Z, black, -(HALF_W - 0.06), BELT + 0.01, (HINGE_Z + DOOR_END) / 2)
        g.remove(sill)
        sill.position.x += HALF_W
        sill.position.z -= HINGE_Z
        door.add(sill)
      }
    }
    // Dashboard: a shelf under the windshield, a binnacle and a wheel for the driver on the right.
    soft(HALF_W * 2 - 0.2, 0.16, 0.42, trim, 0, 0.86, WS_BASE + 0.15, 0.06)
    soft(HALF_W * 2 - 0.2, 0.36, 0.12, trim, 0, 0.62, WS_BASE + 0.32, 0.04)
    soft(0.42, 0.1, 0.18, black, 0.38, 0.97, WS_BASE + 0.32, 0.04)
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.022, 10, 28), black)
    wheel.position.set(0.38, 0.9, -0.58)
    wheel.rotation.x = -0.35
    g.add(wheel)
    box(0.04, 0.04, 0.3, black, 0.38, 0.86, -0.7)
    // Centre console between the front seats.
    box(0.22, 0.3, 0.6, trim, 0, 0.5, -0.35)
    // Front seats: cushions, backs and headrests. Grey fabric covers, as in most taxis.
    for (const sx of [-1, 1]) {
      const x = sx * 0.4
      soft(0.5, 0.12, 0.5, seat, x, 0.5, -0.32, 0.05)
      const back = soft(0.48, 0.5, 0.13, seat, x, 0.8, -0.04, 0.06)
      back.rotation.x = -0.12
      soft(0.22, 0.14, 0.1, seat, x, 1.13, 0.0, 0.045)
      box(0.025, 0.06, 0.02, chrome, x - 0.07, 1.04, 0.0)
      box(0.025, 0.06, 0.02, chrome, x + 0.07, 1.04, 0.0)
    }
    // The driver: head, shoulders, an arm toward the wheel.
    const driver = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.9 })
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 18, 14), driver)
    head.scale.set(1, 1.18, 1.05)
    head.position.set(0.4, 1.3, -0.2)
    g.add(head)
    box(0.42, 0.24, 0.22, driver, 0.4, 1.06, -0.12)
    bar(V(0.22, 1.02, -0.15), V(0.3, 0.92, -0.55), 0.07, driver)
    // Rear bench seat (you sit on its left).
    soft(HALF_W * 2 - 0.3, 0.14, 0.52, seat, 0, 0.5, 0.78, 0.06)
    const rear = soft(HALF_W * 2 - 0.3, 0.6, 0.13, seat, 0, 0.84, 1.08, 0.06)
    rear.rotation.x = 0.16
    // Rear-view mirror.
    box(0.24, 0.07, 0.03, black, 0, ROOF - 0.12, WS_TOP - 0.06)
    box(0.02, 0.06, 0.02, black, 0, ROOF - 0.07, WS_TOP - 0.05)
    // Grab handle above your door.
    box(0.03, 0.03, 0.2, trim, -(HALF_W - 0.14), ROOF - 0.12, 0.6)

    // The meter on top of the dash, facing back toward you: red digits, the brightest thing inside.
    const m = meter()
    setFareFn = m.draw
    box(0.26, 0.1, 0.12, black, 0.0, 0.99, WS_BASE + 0.3)
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.082), new THREE.MeshBasicMaterial({ map: m.texture, toneMapped: false }))
    face.position.set(0.0, 0.99, WS_BASE + 0.362)
    g.add(face)
    meterFace = face
  } else {
    // An ordinary car: a dark interior behind the glass, with seat backs and a driver's head.
    box(HALF_W * 2 - 0.2, BELT - 0.35, RW_BASE - WS_BASE, trim, 0, (BELT + 0.35) / 2, (RW_BASE + WS_BASE) / 2)
    for (const x of [-0.4, 0.4]) box(0.46, 0.5, 0.12, rubber2, x, BELT + 0.2, -0.05)
    box(HALF_W * 2 - 0.3, 0.5, 0.12, rubber2, 0, BELT + 0.15, 1.05)
    const driverHead = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), rubber2)
    driverHead.position.set(0.4, 1.3, -0.2)
    g.add(driverHead)
  }

  // Merge the fixed parts that share a material into one mesh each (the door, the sign and the
  // meter stay separate), so the detailed car stays cheap to draw.
  {
    const byMat = new Map<THREE.Material, THREE.Mesh[]>()
    for (const child of [...g.children]) {
      const mesh = child as THREE.Mesh
      if (!mesh.isMesh || Array.isArray(mesh.material) || mesh === meterFace) continue
      const list = byMat.get(mesh.material) ?? []
      list.push(mesh)
      byMat.set(mesh.material, list)
    }
    for (const [mat, list] of byMat) {
      if (list.length < 2) continue
      const geos = list.map((mesh) => {
        mesh.updateMatrix()
        const geo = (mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()).applyMatrix4(mesh.matrix)
        for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k)
        if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((geo.attributes.position as THREE.BufferAttribute).count * 2), 2))
        return geo
      })
      const merged = mergeGeometries(geos, false)
      if (!merged) continue
      for (const mesh of list) g.remove(mesh)
      g.add(new THREE.Mesh(merged, mat))
    }
  }

  if (opts.rain) {
    // Just outside the left windows: drops blown back along the glass (toward the rear, a little
    // downward). Glass coordinates run toward the front and up, so highlights sit top left as
    // seen from inside.
    const out = -(HALF_W - 0.1) - 0.008
    const sideMat = rainMaterial(new THREE.Vector2(-1, -0.22), 0.55, 1)
    const sidePane = (pts: Array<[number, number]>) =>
      rainPane(
        pts.map(([z, y]) => V(out, y, z)),
        pts.map(([z, y]) => [-z, y]),
        sideMat,
      )
    g.add(sidePane([[WS_BASE + 0.05, BELT], [0.1, BELT], [0.1, ROOF - 0.04], [WS_TOP + 0.05, ROOF - 0.04]]))
    // The rear one goes with your door, as its glass does.
    const rear = sidePane([[0.2, BELT], [RW_BASE - 0.12, BELT + 0.02], [RW_TOP - 0.05, ROOF - 0.04], [0.2, ROOF - 0.04]])
    rear.position.set(HALF_W, 0, -HINGE_Z)
    door.add(rear)
    // The windshield: drops pushed up the glass by the oncoming air.
    const rise = ROOF - 0.02 - BELT
    const run = WS_TOP - WS_BASE
    const outward = new THREE.Vector3(0, run, -rise).normalize().multiplyScalar(0.006)
    const slope = Math.hypot(rise, run)
    g.add(
      rainPane(
        [V(-0.76, BELT, WS_BASE), V(0.76, BELT, WS_BASE), V(0.7, ROOF - 0.02, WS_TOP), V(-0.7, ROOF - 0.02, WS_TOP)].map((v) => v.add(outward)),
        [
          [-0.76, 0],
          [0.76, 0],
          [0.7, slope],
          [-0.7, slope],
        ],
        rainMaterial(new THREE.Vector2(0, 1), 0.9, 2),
      ),
    )
  }

  return {
    group: g,
    doorMount,
    setFare: (fare: number) => setFareFn(fare),
    // 0 shut, 1 open: the rear left door swings out about 65 degrees.
    setDoor: (k: number) => {
      door.rotation.y = -1.13 * Math.min(1, Math.max(0, k))
    },
  }
}
