import * as THREE from 'three'
import { smooth, span } from '../beats'
import { sky, type World } from '../common'
import { poseAt, type Key } from '../path'
import { buildTaxi, EYE as TAXI_EYE } from '../taxi'
import { ground as ground_, relief, rng } from '../textures'
import { building, lightColor, lights, ridge, towers, type Placement } from './far'
import { buildStreets } from './streets'
import { ledPanels } from './panels'
import { flyby } from '../plane'
import { mirrorWater, reflectable, REFLECT, skyEnvironment } from '../reflection'

/*
 * The summit at sunrise. A lookout on a hilltop high above the city. Below: towers climbing the
 * slope, a river winding through the city to the harbour, and across the water the far shore
 * with real mountains rising behind it. Scroll moves the sun up out of the haze and the city
 * lights fade as the sky warms.
 *
 * Summit space: sea level y = 0, the camera looks toward -z, the sun rises ahead and to the right.
 */

// ---- terrain ----------------------------------------------------------------------------------------

/** Smooth 2D value noise in [0, 1]. */
function noise(x: number, z: number): number {
  const xi = Math.floor(x)
  const zi = Math.floor(z)
  const xf = x - xi
  const zf = z - zi
  const h = (i: number, j: number) => {
    const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453
    return s - Math.floor(s)
  }
  const u = xf * xf * (3 - 2 * xf)
  const v = zf * zf * (3 - 2 * zf)
  const a = h(xi, zi) * (1 - u) + h(xi + 1, zi) * u
  const b = h(xi, zi + 1) * (1 - u) + h(xi + 1, zi + 1) * u
  return a * (1 - v) + b * v
}
function fbm(x: number, z: number, octaves = 4): number {
  let sum = 0
  let amp = 0.5
  let f = 1
  for (let i = 0; i < octaves; i++) {
    sum += noise(x * f, z * f) * amp
    f *= 2.03
    amp *= 0.5
  }
  return sum / (1 - Math.pow(0.5, octaves))
}
/** Ridged noise: sharp crests and gullies, for mountains. */
function ridged(x: number, z: number): number {
  let sum = 0
  let amp = 0.55
  let f = 1
  for (let i = 0; i < 5; i++) {
    const n = 1 - Math.abs(noise(x * f, z * f) * 2 - 1)
    sum += n * n * amp
    f *= 2.1
    amp *= 0.5
  }
  return sum
}
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** The lookout's hill: a peak just behind the camera falling away toward the city. */
function hillRaw(x: number, z: number): number {
  const peak = 440 * Math.exp(-((x / 420) ** 2) - ((z - 60) / 270) ** 2)
  const shoulder = 45 * Math.exp(-((x / 1200) ** 2) - ((z - 100) / 700) ** 2)
  const rough = 9 * (fbm(x / 90, z / 90) - 0.5) * smoothstep(20, 120, peak)
  return peak + shoulder + rough - 4
}

/** The lookout sits on the lip of the slope facing the harbour, on a levelled car park. */
const EDGE_Z = -60
const PARK = { x: 24, z0: EDGE_Z - 2, z1: EDGE_Z + 50 }
const LEVEL = hillRaw(0, EDGE_Z + 6)

/** The hill, levelled into a car park where the taxi pulls up beside the lookout. */
function hill(x: number, z: number): number {
  const raw = hillRaw(x, z)
  const w =
    (1 - smoothstep(PARK.x, PARK.x + 14, Math.abs(x))) *
    smoothstep(PARK.z0 - 6, PARK.z0, z) *
    (1 - smoothstep(PARK.z1, PARK.z1 + 14, z))
  return raw * (1 - w) + LEVEL * w
}

/** Where the river runs: it winds across the view below the lookout. Its centre z at a given x. */
const riverZ = (x: number) => -640 + 95 * Math.sin(x * 0.0024 + 0.6) + 38 * Math.sin(x * 0.0071 + 2.1)
const RIVER_HALF = 60
const HARBOUR_NEAR = -1285
const HARBOUR_FAR = -1585

/** Ground height everywhere in the summit scene. */
function terrain(x: number, z: number): number {
  // Gently rolling city ground, the lookout's hill, and green hills closing in at the sides.
  // City ground stays well clear of the water (at 0.5 m), so land and water never meet at a
  // shallow angle that flickers.
  let h = 3.2 + 2.4 * (fbm(x / 420, z / 420) - 0.5)
  const side = smoothstep(1250, 2300, Math.abs(x)) * (180 + 300 * ridged(x / 900 + 3, z / 900))
  h = Math.max(h, hill(x, z), side)
  // Mountains rising behind the far shore: ridged, with valleys between the peaks.
  const behind = smoothstep(-2450, -3700, z)
  if (behind > 0) {
    const crest = Math.pow(ridged(x / 1500, z / 1500), 1.4)
    h = Math.max(h, behind * (90 + 460 * crest) + behind * 35 * fbm(x / 260, z / 260))
  }
  // The harbour.
  // The harbour, behind steep sea walls.
  const inHarbour = Math.min(smoothstep(HARBOUR_FAR - 10, HARBOUR_FAR + 10, z), smoothstep(HARBOUR_NEAR + 10, HARBOUR_NEAR - 10, z))
  h = h * (1 - inHarbour) - 7 * inHarbour
  // The river, cut through the city (and the side hills) down to below the waterline.
  const d = Math.abs(z - riverZ(x))
  if (d < RIVER_HALF + 30) {
    // Steep embankments down to the riverbed.
    const cut = 1 - smoothstep(RIVER_HALF - 5, RIVER_HALF + 3, d)
    h = h * (1 - cut) - 4 * cut
  }
  return h
}

const inRiver = (x: number, z: number, margin: number) => Math.abs(z - riverZ(x)) < RIVER_HALF + margin

/**
 * How built-up the flat ground is, 0..1. The near shore is all city; across the harbour the city
 * thins with distance from the water and gives way, along a ragged edge, to fields and woods.
 */
function built(x: number, z: number): number {
  if (z > HARBOUR_NEAR) return 1
  const base = smoothstep(HARBOUR_FAR - 1150, HARBOUR_FAR - 450, z) * (1 - smoothstep(2000, 2600, Math.abs(x)))
  return Math.min(1, Math.max(0, base + (fbm(x / 380 + 7, z / 380) - 0.5) * 0.9))
}

const TOP = LEVEL + 0.5
const EYE = TOP + 1.65

/** Where the taxi has pulled up, facing the view, and where you sit in it. */
const TAXI_AT = new THREE.Vector3(5, TOP, EDGE_Z + 40)

const INSTAGRAM = 'https://www.instagram.com/fwemudx/'
/** Gmail's compose window, addressed (a mailto: link would open a mail app, not a tab). */
const EMAIL = 'https://mail.google.com/mail/?view=cm&fs=1&to=bradyngai0816%40gmail.com'
/**
 * What's written on the rail: each handle after its logo (crayon drawings in public/img), with a
 * wider gap between the two. A click on either (logo or handle) opens its link in a new tab.
 */
const TAG: Array<{ logo: string; link: string } | { text: string; link: string } | { gap: number }> = [
  { logo: 'img/instagram.png', link: INSTAGRAM },
  { text: '@fwemudx', link: INSTAGRAM },
  { gap: 90 },
  { logo: 'img/gmail.png', link: EMAIL },
  { text: 'bradyngai0816@gmail.com', link: EMAIL },
]

/**
 * A thin line of paint-marker graffiti for the front of the rail's top bar (7 cm tall): off-white,
 * a little uneven letter to letter, with a faint halo of overspray. Centred at (x, y, z), facing +z.
 * Over each link lies an invisible patch for clicks, with `userData.link` set.
 */
function graffiti(z: number, y: number, x: number): { mesh: THREE.Mesh; links: THREE.Mesh[] } {
  const W = 2048
  const H = 112
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')!
  const r = rng(816)
  const size = 64
  g.font = `${size}px "Bradley Hand", "Segoe Script", "Comic Sans MS", cursive`
  g.textBaseline = 'middle'
  /** A logo's size, and the space after it before its handle. */
  const LOGO = 84
  const GAP = 14
  // Lay it all out along the bar, centred.
  type Placed = { at: number; logo?: string; chars?: { ch: string; w: number }[]; w: number; link?: string }
  const placed: Placed[] = []
  let total = 0
  for (const part of TAG) {
    if ('logo' in part) placed.push({ at: total, logo: part.logo, w: LOGO + GAP, link: part.link })
    else if ('gap' in part) placed.push({ at: total, w: part.gap })
    else {
      const chars = [...part.text].map((ch) => ({ ch, w: g.measureText(ch).width * 0.96 }))
      placed.push({ at: total, chars, w: chars.reduce((a, b) => a + b.w, 0), link: part.link })
    }
    total += placed[placed.length - 1]!.w
  }
  const start = (W - total) / 2
  const letters = placed.reduce((n, p) => n + (p.chars?.length ?? 0), 0)
  // Letter by letter, so each sits a touch higher or lower and leans its own way.
  const pass = (style: string, blur: number, alpha: number) => {
    g.save()
    g.fillStyle = style
    g.shadowColor = style
    g.shadowBlur = blur
    g.globalAlpha = alpha
    const jr = rng(816)
    let i = 0
    for (const p of placed) {
      let at = start + p.at
      for (const { ch, w } of p.chars ?? []) {
        const lean = (jr() - 0.5) * 0.12
        const lift = (jr() - 0.5) * 5 - (i++ / letters) * 4 // drifts up a little, as a hand does
        g.save()
        g.translate(at + w / 2, H / 2 + lift)
        g.rotate(lean)
        g.fillText(ch, -w / 2, 0)
        g.restore()
        at += w
      }
    }
    g.restore()
  }
  pass('#e9e4d6', 10, 0.35) // overspray
  pass('#f4f0e6', 0, 0.95) // the line itself
  // Where the marker paused, a dot of paint bled a little.
  g.fillStyle = 'rgba(244,240,230,0.5)'
  for (let i = 0; i < 6; i++) {
    const p = placed.filter((q) => q.chars)[i % 2]!
    g.beginPath()
    g.arc(start + p.at + r() * p.w, H / 2 + (r() - 0.5) * 40, 1 + r() * 1.5, 0, Math.PI * 2)
    g.fill()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  // The logos load after; each is painted in as it arrives.
  for (const p of placed) {
    if (!p.logo) continue
    const img = new Image()
    const lean = (r() - 0.5) * 0.1
    img.onload = () => {
      g.save()
      g.translate(start + p.at + LOGO / 2, H / 2 + 1)
      g.rotate(lean)
      g.globalAlpha = 0.92 // painted on, so the steel shows through a touch
      g.drawImage(img, -LOGO / 2, -LOGO / 2, LOGO, (LOGO * img.height) / img.width)
      g.restore()
      tex.needsUpdate = true
    }
    img.src = p.logo
  }
  const h = 0.064
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry((h * W) / H, h),
    new THREE.MeshStandardMaterial({
      map: tex,
      transparent: true,
      roughness: 0.7,
      metalness: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  )
  mesh.position.set(x, y, z)
  // The click patches: one over each logo and its handle, a little taller than the bar.
  const metres = h / H
  const hit = new THREE.MeshBasicMaterial({ visible: false })
  const links = [...new Set(placed.map((p) => p.link).filter((l): l is string => !!l))].map((link) => {
    const parts = placed.filter((p) => p.link === link)
    const x0 = start + Math.min(...parts.map((p) => p.at))
    const x1 = start + Math.max(...parts.map((p) => p.at + p.w))
    const patch = new THREE.Mesh(new THREE.PlaneGeometry((x1 - x0) * metres, h * 1.6), hit)
    patch.position.set(((x0 + x1) / 2 - W / 2) * metres, 0, 0.002)
    patch.userData.link = link
    mesh.add(patch)
    return patch
  })
  return { mesh, links }
}
const SEAT = TAXI_AT.clone().add(TAXI_EYE)

/** When you reach the rail; from here on you just watch. */
export const RAIL_T = 0.912

/** Spread keys from t0 to t1 by distance walked, so the walk keeps an even pace. */
function evenly(points: Array<Pick<Key, 'p' | 'l'>>, t0: number, t1: number): Key[] {
  const cum = [0]
  for (let i = 1; i < points.length; i++) {
    const [ax, ay, az] = points[i - 1]!.p
    const [bx, by, bz] = points[i]!.p
    cum.push(cum[i - 1]! + Math.hypot(bx - ax, by - ay, bz - az))
  }
  const total = cum[cum.length - 1]!
  return points.map((k, i) => ({ ...k, t: t0 + ((t1 - t0) * cum[i]!) / total }))
}

const AHEAD: [number, number, number] = [-10, TOP - 20, EDGE_Z - 500]
const KEYS: Key[] = [
  // Still in the taxi as it fades up at the top, looking out through the windscreen.
  { t: 0.85, p: SEAT.toArray(), l: [SEAT.x - 6, TOP - 30, SEAT.z - 400] },
  { t: 0.868, p: SEAT.toArray(), l: [SEAT.x - 6, TOP - 30, SEAT.z - 400] },
  // Lean toward your door as it opens, then step out of it to the left (never back through the
  // car), stand up beside the taxi, and turn to the view.
  { t: 0.872, p: [SEAT.x - 0.35, SEAT.y - 0.05, SEAT.z], l: [SEAT.x - 20, TOP, SEAT.z - 6] },
  { t: 0.877, p: [SEAT.x - 1.15, TOP + 1.3, SEAT.z], l: [SEAT.x - 20, TOP + 0.5, SEAT.z - 10] },
  // Then a long, unhurried walk across the terrace to the rail.
  ...evenly(
    [
      { p: [SEAT.x - 1.9, EYE, SEAT.z - 0.3], l: AHEAD },
      { p: [SEAT.x - 2.4, EYE, SEAT.z - 5], l: AHEAD },
      { p: [1.5, EYE, EDGE_Z + 24], l: [-20, TOP - 50, EDGE_Z - 700] },
      { p: [0.2, EYE, EDGE_Z + 11], l: [-30, TOP - 80, EDGE_Z - 900] },
      { p: [-1.5, EYE, EDGE_Z + 1.3], l: [-40, -200, -1250] },
    ],
    0.881,
    RAIL_T,
  ),
  { t: 0.955, p: [-1.0, EYE, EDGE_Z + 1.2], l: [40, -170, -1300] },
  { t: 1, p: [0, EYE, EDGE_Z + 1.1], l: [200, -60, -1400] },
]

// water: the tint of the sky's reflection in the river and harbour (they mirror the sky).
const NIGHT = { top: 0x0a1836, horizon: 0x2c4677, fog: 0x2a3d63, water: 0x9fb2d6 }
const PINK = { top: 0x2b4677, horizon: 0xe9917a, fog: 0x847b9a, water: 0xb0a3b8 }
// Morning: clear blue overhead, a peach horizon, and a cool blue-grey haze that turns the far
// ranges blue (rather than a tan, dusty one).
const GOLD = { top: 0x3d7acc, horizon: 0xf7c9a2, fog: 0x9fb2c9, water: 0xa9b0bc }

export function buildSummit(renderer: THREE.WebGLRenderer, lowTier: boolean): World {
  const scene = new THREE.Scene()
  scene.fog = new THREE.FogExp2(NIGHT.fog, 0.00022)
  const r = rng(314)

  const sk = sky(9000)
  scene.add(sk.mesh)
  // A last, far range on the horizon behind the 3D mountains.
  const farHills = ridge(7800, -20, 1300, 11, 0x1c2540)
  scene.add(farHills)

  const hemi = new THREE.HemisphereLight(0x5674a8, 0x1c2618, 0.6)
  const sun = new THREE.DirectionalLight(0xffc58a, 0)
  scene.add(hemi, sun, sun.target)

  // ---- the ground ---------------------------------------------------------------------------------
  // Colours by height and steepness: concrete by the water, city ground, green slopes, bare rock.
  const shade = (x: number, z: number, h: number, out: THREE.Color) => {
    const slope = Math.abs(terrain(x + 6, z) - h) + Math.abs(terrain(x, z + 6) - h)
    if (h < 1.0) return out.setHex(0x3a3b3d)
    if (h < 30 && slope < 4) {
      if (built(x, z) >= 0.5) return out.setHex(0x232427)
      // Out past the city: fields in a patchwork of greens, darker where there are woods.
      const f = fbm(x / 90, z / 90)
      out.setHex(0x416d36).lerp(new THREE.Color(0x67883f), smoothstep(0.35, 0.75, f))
      return fbm(x / 240 + 3, z / 240) > 0.62 ? out.lerp(new THREE.Color(0x24432a), 0.7) : out
    }
    const green = new THREE.Color(0x2f6236).lerp(new THREE.Color(0x5a8a40), fbm(x / 60, z / 60))
    if (h > 650) return out.copy(green).lerp(new THREE.Color(0x6c7178), smoothstep(650, 900, h))
    return out.copy(green)
  }
  const ground = (w: number, d: number, cx: number, cz: number, segW: number, segD: number, sink?: (x: number, z: number) => number) => {
    const g = new THREE.PlaneGeometry(w, d, segW, segD)
    g.rotateX(-Math.PI / 2)
    const p = g.attributes.position!
    const colors = new Float32Array(p.count * 3)
    const c = new THREE.Color()
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + cx
      const z = p.getZ(i) + cz
      const h = terrain(x, z)
      p.setXYZ(i, x, h - (sink ? sink(x, z) : 0), z)
      shade(x, z, h, c).toArray(colors, i * 3)
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    g.computeVertexNormals()
    return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }))
  }
  // A fine patch for the hill under the lookout, a finer-than-coarse patch over the city and the
  // river so the embankments are crisp, and a coarse sheet for everything else. The sheet sits a
  // little lower wherever a patch covers it, so the two surfaces never share a depth.
  const HILL = { x0: -1000, x1: 1000, z0: -560, z1: 760 }
  const CITY = { x0: -2600, x1: 2600, z0: -1720, z1: -560 }
  const inside = (p: typeof HILL, x: number, z: number) => x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1
  const patch = (p: typeof HILL, cell: number) =>
    ground(p.x1 - p.x0, p.z1 - p.z0, (p.x0 + p.x1) / 2, (p.z0 + p.z1) / 2, Math.round((p.x1 - p.x0) / cell), Math.round((p.z1 - p.z0) / cell))
  scene.add(patch(HILL, lowTier ? 14 : 9))
  scene.add(patch(CITY, lowTier ? 16 : 8))
  const coarseGround = ground(9000, 7000, 0, -2100, lowTier ? 200 : 360, lowTier ? 160 : 280, (x, z) =>
    inside(HILL, x, z) || inside(CITY, x, z) ? 1.5 : 0,
  )
  scene.add(coarseGround)

  // Shrubs on the slopes near the lookout.
  const shrubs = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 0),
    new THREE.MeshStandardMaterial({ color: 0x18261c, roughness: 1, flatShading: true }),
    lowTier ? 500 : 1400,
  )
  const m4 = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const s = new THREE.Vector3()
  const v = new THREE.Vector3()
  for (let i = 0; i < shrubs.count; i++) {
    const a = r() * Math.PI * 2
    const d = 12 + Math.pow(r(), 0.7) * 380
    const x = Math.cos(a) * d
    const z = EDGE_Z + 20 + Math.sin(a) * d
    const k = 1.2 + r() * 3.5
    // Keep the car park and terrace clear.
    if (Math.abs(x) < PARK.x + 3 && z > PARK.z0 - 3 && z < PARK.z1 + 3) {
      shrubs.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0))
      continue
    }
    s.set(k * (1 + r()), k, k * (1 + r()))
    v.set(x, terrain(x, z) + k * 0.4, z)
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6)
    m4.compose(v, q, s)
    shrubs.setMatrixAt(i, m4)
  }
  scene.add(shrubs)

  // The viewing platform: a railing in front of the camera.
  // Matte painted steel: shiny metal this close caught the low sun and flared as you swayed.
  const rail = new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.85, metalness: 0.15 })
  const railLen = 18
  const bar = new THREE.Mesh(new THREE.BoxGeometry(railLen, 0.07, 0.07), rail)
  bar.position.set(0, TOP + 1.1, EDGE_Z)
  const bar2 = bar.clone()
  bar2.position.y = TOP + 0.6
  scene.add(bar, bar2)
  // Someone's handle and email, drawn along the top bar in a thin line of paint marker, right where
  // you stand.
  // Right in front of where you end up standing (x 0) as the sun comes up, clear of the posts.
  const tag = graffiti(EDGE_Z + 0.0365, TOP + 1.1, 0.3)
  scene.add(tag.mesh)
  for (let x = -railLen / 2; x <= railLen / 2; x += 2) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.15, 0.07), rail)
    post.position.set(x, TOP + 0.55, EDGE_Z)
    scene.add(post)
  }
  // The lookout terrace and car park: one paved slab over the levelled ground.
  const pave = ground_(77, '#6f6a60', true)
  pave.map.repeat.set((PARK.x * 2) / 4, (PARK.z1 - PARK.z0) / 4)
  // Dry, matte stone: the street's wet puddles here mirrored the terrace lamps right at your feet
  // and flared at the bottom of the view.
  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(PARK.x * 2, 4, PARK.z1 - (EDGE_Z - 0.3)),
    new THREE.MeshStandardMaterial({ map: pave.map, roughness: 0.92 }),
  )
  // The paving stops at the rail, so the view over it is clear.
  deck.position.set(0, TOP - 2, (PARK.z1 + EDGE_Z - 0.3) / 2)
  scene.add(deck)
  // Parking bays, and the taxi that brought you.
  const bayMat = new THREE.MeshStandardMaterial({ color: 0xd8d4c8, roughness: 0.7 })
  for (let x = -12; x <= 12; x += 3) {
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, 5), bayMat)
    line.position.set(x + 1.5, TOP + 0.01, EDGE_Z + 40)
    scene.add(line)
  }
  // Lamp posts around the terrace, so the ground reads in the half-light before dawn.
  const postMat = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.5, metalness: 0.6 })
  const lampGlow = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffc98a, emissiveIntensity: 2.2 })
  for (const [x, z] of [
    [-14, EDGE_Z + 4],
    [14, EDGE_Z + 4],
    [-14, EDGE_Z + 24],
    [14, EDGE_Z + 24],
    [-14, EDGE_Z + 44],
    [14, EDGE_Z + 44],
  ] as const) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 4.2, 8), postMat)
    post.position.set(x, TOP + 2.1, z)
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), lampGlow)
    head.position.set(x, TOP + 4.3, z)
    scene.add(post, head)
  }
  const terraceLights: THREE.PointLight[] = []
  for (const z of [EDGE_Z + 8, EDGE_Z + 30]) {
    const l = new THREE.PointLight(0xffc98a, 60, 40, 2)
    l.position.set(0, TOP + 4.5, z)
    scene.add(l)
    terraceLights.push(l)
  }
  const cab = buildTaxi()
  cab.group.position.copy(TAXI_AT)
  cab.setFare(186.5)
  scene.add(cab.group)

  // ---- water ----------------------------------------------------------------------------------------
  // Water a little rough, so the sun makes a soft sheen rather than a pin-sharp glint that
  // sparkles on and off as the view moves.
  // Slow swell: a faint, soft wave pattern (tiles every 220 m, so a wave is many pixels wide even
  // far away and never sparkles) drifting across the water. It only bends the reflection a little.
  const waveCanvas = document.createElement('canvas')
  waveCanvas.width = waveCanvas.height = 256
  {
    const x = waveCanvas.getContext('2d')!
    x.fillStyle = '#808080'
    x.fillRect(0, 0, 256, 256)
    const wr = rng(77)
    for (let i = 0; i < 55; i++) {
      const px = wr() * 256
      const py = wr() * 256
      const rad = 22 + wr() * 46
      for (const [ox, oy] of [[0, 0], [256, 0], [-256, 0], [0, 256], [0, -256]] as const) {
        const g = x.createRadialGradient(px + ox, py + oy, 0, px + ox, py + oy, rad)
        const light = wr() < 0.5
        g.addColorStop(0, light ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.14)')
        g.addColorStop(1, 'rgba(128,128,128,0)')
        x.fillStyle = g
        x.beginPath()
        x.ellipse(px + ox, py + oy, rad * 1.8, rad * 0.7, 0.2, 0, Math.PI * 2)
        x.fill()
      }
    }
  }
  const waveTex = new THREE.CanvasTexture(waveCanvas)
  waveTex.wrapS = waveTex.wrapT = THREE.RepeatWrapping
  const waveNormal = relief(waveTex, 2)
  waveNormal.repeat.set(20000 / 220, 20000 / 220)
  // Clear, calm water that mirrors the sky above it: the sky is rendered into a blurred reflection
  // map (without the sun's sharp disc, so there is no glint to sparkle), refreshed as dawn comes.
  const waterMat = new THREE.MeshStandardMaterial({
    color: NIGHT.water,
    roughness: 0.16,
    metalness: 0.85,
    envMapIntensity: 1.5,
    normalMap: waveNormal,
    normalScale: new THREE.Vector2(0.22, 0.22),
  })
  // The sun's own highlight on the water stays faint: its reflection comes from the sky map, which
  // is smooth, rather than from the light, which would break into glints on the swell.
  waterMat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      '#include <lights_fragment_end>\n  reflectedLight.directSpecular *= 0.12;',
    )
  }
  const skyMap = skyEnvironment(renderer, sk)
  let envDawn = -1
  const refreshReflection = (dawn: number) => {
    if (waterMat.envMap && Math.abs(dawn - envDawn) < 0.01) return
    envDawn = dawn
    waterMat.envMap = skyMap.update()
  }
  // Build it once now (it is rebuilt on the first frame), so the water's shader is compiled with
  // its reflection up front instead of hitching when the summit first shows.
  refreshReflection(-1)
  const water = new THREE.Mesh(new THREE.PlaneGeometry(20000, 20000), waterMat)
  water.rotation.x = -Math.PI / 2
  water.position.y = 0.5
  scene.add(water)

  // Road bridges over the river, each with a string of lamps.
  const bridgeMat = new THREE.MeshStandardMaterial({ color: 0x6d6f73, roughness: 0.8 })
  const lamps: number[] = []
  const lampCol: number[] = []
  const riverBridges: THREE.Mesh[] = []
  for (const x of [-820, -260, 330, 900]) {
    const z = riverZ(x)
    const b = new THREE.Mesh(new THREE.BoxGeometry(16, 2.4, RIVER_HALF * 2 + 50), bridgeMat)
    b.position.set(x, 4.2, z)
    scene.add(b)
    riverBridges.push(b)
    for (let k = -RIVER_HALF - 20; k <= RIVER_HALF + 20; k += 9) {
      lamps.push(x - 8, 7.5, z + k, x + 8, 7.5, z + k)
      lampCol.push(1.7, 1.0, 0.5, 1.7, 1.0, 0.5)
    }
  }
  // Streetlights along both embankments.
  for (let x = -2200; x < 2200; x += 16) {
    for (const side of [-1, 1]) {
      lamps.push(x, 5.5, riverZ(x) + side * (RIVER_HALF + 6))
      lampCol.push(1.6, 0.95, 0.5)
    }
  }
  // ---- traffic over the river bridges ---------------------------------------------------------
  // Cars cross each bridge both ways, carrying on into the streets either side. Bodies are boxes;
  // the head and tail lights are soft points, which never flicker however small they get.
  const BRIDGES = [-820, -260, 330, 900]
  const SPAN = RIVER_HALF * 2 + 260
  const cars = BRIDGES.flatMap((bx, b) =>
    Array.from({ length: 10 }, (_, k) => {
      const dir = k % 2 ? 1 : -1
      return { bx: bx + dir * 3.2, zc: riverZ(bx), dir, z0: ((k * 37 + b * 71) % SPAN) - SPAN / 2, v: 11 + ((k * 13 + b * 7) % 6) }
    }),
  )
  const bodyColors = [0xb0101c, 0xe8e8e6, 0x22262e, 0x6a7a8a, 0xc9c4b8, 0x2f4a6a, 0xb8b8b4]
  const carBodies = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.8, 1.4, 4.4).translate(0, 0.7, 0),
    new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.4 }),
    cars.length,
  )
  cars.forEach((_, i) => carBodies.setColorAt(i, new THREE.Color(bodyColors[i % bodyColors.length]!)))
  carBodies.frustumCulled = false
  scene.add(carBodies)
  const headPos = new Float32Array(cars.length * 3)
  const tailPos = new Float32Array(cars.length * 3)
  const headCol = new Float32Array(cars.length * 3).fill(1.6)
  const tailCol = new Float32Array(cars.length * 3)
  for (let i = 0; i < cars.length; i++) tailCol.set([2.2, 0.15, 0.1], i * 3)
  const headLights = lights(headPos, headCol, 5)
  const tailLights = lights(tailPos, tailCol, 4)
  scene.add(headLights, tailLights)
  const carM = new THREE.Matrix4()
  const updateCars = (time: number) => {
    cars.forEach((car, i) => {
      const along = ((((car.z0 + car.dir * car.v * time) % SPAN) + SPAN * 1.5) % SPAN) - SPAN / 2
      const z = car.zc + along
      // On the bridge deck over the water, on the road (in the street grid) either side.
      const onBridge = Math.abs(along) < RIVER_HALF + 25
      const y = onBridge ? 5.4 : terrain(car.bx, z) + 0.1
      carM.makeTranslation(car.bx, y, z)
      carBodies.setMatrixAt(i, carM)
      headPos.set([car.bx, y + 0.7, z + car.dir * 2.3], i * 3)
      tailPos.set([car.bx, y + 0.8, z - car.dir * 2.3], i * 3)
    })
    carBodies.instanceMatrix.needsUpdate = true
    headLights.geometry.attributes.position!.needsUpdate = true
    tailLights.geometry.attributes.position!.needsUpdate = true
  }

  // ---- ferries ----------------------------------------------------------------------------------
  // A few lit ferries crossing the harbour, and two smaller boats working the river, each with a
  // pale wake behind it.
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x1f4a3a, roughness: 0.6 })
  const deckMat = new THREE.MeshStandardMaterial({ color: 0xe8e4da, roughness: 0.6 })
  const windowGlow = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffd9a0, emissiveIntensity: 1.6 })
  const wakeMat = new THREE.MeshBasicMaterial({ color: 0xdfe8f0, transparent: true, opacity: 0.18, depthWrite: false })
  const boat = (len: number) => {
    const g = new THREE.Group()
    const hull = new THREE.Mesh(new THREE.BoxGeometry(len, 2.4, len * 0.24), hullMat)
    hull.position.y = 1.2
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(len * 0.7, 2.2, len * 0.2), deckMat)
    cabin.position.y = 3.5
    const glow = new THREE.Mesh(new THREE.BoxGeometry(len * 0.66, 0.6, len * 0.205), windowGlow)
    glow.position.y = 3.6
    const wake = new THREE.Mesh(new THREE.PlaneGeometry(len * 2.2, len * 0.32), wakeMat)
    wake.rotation.x = -Math.PI / 2
    wake.position.set(-len * 1.5, 0.15, 0)
    g.add(hull, cabin, glow, wake)
    return g
  }
  const harbourBoats = [0, 1, 2].map((i) => {
    const g = boat(32)
    scene.add(g)
    return { g, z: HARBOUR_NEAR - 70 - i * 85, phase: i * 1300, speed: 7 + i * 1.5, dir: i % 2 ? -1 : 1 }
  })
  const updateBoats = (time: number) => {
    for (const b of harbourBoats) {
      const x = ((((b.phase + b.dir * b.speed * time) % 6000) + 9000) % 6000) - 3000
      b.g.position.set(x, 0.5, b.z)
      b.g.rotation.y = b.dir > 0 ? 0 : Math.PI
    }
  }

  const riverLights = lights(new Float32Array(lamps), new Float32Array(lampCol), 9)
  scene.add(riverLights)

  // ---- the city -----------------------------------------------------------------------------------
  // Near shore: from the hill's foot to the harbour, either side of the river. Far shore: across
  // the water, up to where the mountains start. 48 m blocks, a few left open as parks.
  const places: Placement[] = []
  const CELL = 48
  /** Whether a block on the slope would stand in front of the river, seen from the rail. */
  const view = new THREE.Vector3(0, EYE, EDGE_Z + 1.1)
  const hidesRiver = (x: number, z: number, g: number) => {
    // Follow sight lines over the block (its ground, middle and a tall roof), out to the ground.
    for (const y of [g, g + 25, g + 50]) {
      const k = view.y / (view.y - y)
      const gx = view.x + (x - view.x) * k
      const gz = view.z + (z - view.z) * k
      for (const [ox, oz] of [[0, 0], [-30, 0], [30, 0], [0, -30], [0, 30]] as const) {
        if (inRiver(gx + ox * k, gz + oz * k, 40)) return true
      }
    }
    return false
  }
  /** How much the ground rises and falls across a block. */
  const steep = (x: number, z: number) => {
    const hs = [terrain(x - 18, z), terrain(x + 18, z), terrain(x, z - 18), terrain(x, z + 18)]
    return Math.max(...hs) - Math.min(...hs)
  }
  // Both shores share one street grid from (GX, GZ), so the painted streets line up with the blocks.
  const GX = -1700
  const GZ = HARBOUR_NEAR + 15
  const zones = [
    { x0: GX, x1: 1700, z0: GZ, z1: -170, front: HARBOUR_NEAR, far: false },
    { x0: GX - 19 * CELL, x1: 2600, z0: GZ - 38 * CELL, z1: HARBOUR_FAR - 15, front: HARBOUR_FAR, far: true },
  ]
  /** Empty blocks on flat ground: they become parks. */
  const parks: Array<[number, number]> = []
  const keep = lowTier ? 0.55 : 1
  for (const zone of zones) {
    for (let cx = zone.x0; cx < zone.x1; cx += CELL) {
      for (let cz = zone.z0; cz < zone.z1; cz += CELL) {
        if (r() > keep) continue
        const x = cx + CELL / 2
        const z = cz + CELL / 2
        if (inRiver(x, z, 26)) continue
        const g = terrain(x, z)
        if (r() < 0.12) {
          if (g > 0.8 && g < 60) parks.push([x, z])
          continue
        }
        // Towers climb the lookout's slope like the Mid-Levels; the far shore's buildings stop
        // where its mountains get steep.
        if (g < 0.8 || g > (zone.far ? 140 : 250)) continue
        const toFront = Math.abs(z - zone.front)
        const core = Math.exp(-((cx / 1000) ** 2))
        let rise: number = zone.far
          ? Math.exp(-toFront / 420) * (0.35 + 0.65 * core) * 0.85
          : 0.35 + 0.5 * core * Math.exp(-toFront / 700)
        // Keep the river's near bank low so it shows from the lookout.
        if (!zone.far && z > riverZ(x) && z < riverZ(x) + 300) rise = Math.min(rise, 0.22)
        // On the slope, sparse low blocks that step down the hill, so the view clears them.
        const slope = !zone.far && g > 30
        if (slope && r() < 0.45) continue
        const parts = building(r, x, z, CELL, slope ? 0.1 : rise)
        for (const part of parts) {
          if (slope) part.h = Math.min(part.h, 26 + r() * 18)
          part.y = (part.y ?? 0) + g - 3
        }
        // (Decided after building it, so the rest of the city's random layout stays as it was.)
        if (slope && (hidesRiver(x, z, g) || steep(x, z) > 12)) continue
        // Out in the countryside only the odd village stands.
        if (zone.far && built(x, z) < 0.5 && r() < 0.75) continue
        places.push(...parts)
      }
    }
  }
  const city = towers(places, 0, 21)
  scene.add(city.group)
  // LED light shows on the towers, on the faces turned toward the lookout. They switch off as day
  // comes. Far out the panels stand a little further off their walls, so they stay in front.
  const lookout = new THREE.Vector3(0, EYE, EDGE_Z)
  const show = ledPanels(places, 0, 0.00022, {
    seed: 12,
    viewer: lookout,
    lift: (p) => 1.2 + Math.hypot(p.x - lookout.x, p.z - lookout.z) * 0.0012,
  })
  show.place((i) => places[i]!.z)
  scene.add(show.group)

  // Streets, parks, lamps and traffic on the ground between the buildings.
  const streets = buildStreets({
    zones,
    GX,
    GZ,
    CELL,
    terrain,
    blocked: (x, z) => {
      const g = terrain(x, z)
      return g < 0.9 || g > 255 || inRiver(x, z, 6) || built(x, z) < 0.5
    },
    parks,
    lowTier,
  })
  scene.add(streets.group)

  // A Pearl Pacific airliner crossing in front of the mountains every couple of minutes.
  const plane = flyby(new THREE.Vector3(-3500, 700, -1650), new THREE.Vector3(3500, 520, -1350), 85, 140, 10)
  scene.add(plane.group)

  const nLights = lowTier ? 4000 : 9000
  const pos = new Float32Array(nLights * 3)
  const col = new Float32Array(nLights * 3)
  const c = new THREE.Color()
  for (let i = 0; i < nLights; i++) {
    const far = r() < 0.45
    const shoreline = r() < 0.2
    const x = (r() - 0.5) * (far ? 5600 : 3600)
    const z = shoreline
      ? far
        ? HARBOUR_FAR - 10 - r() * 15
        : HARBOUR_NEAR + 5 + r() * 10
      : far
        ? HARBOUR_FAR - 20 - r() * 1500
        : HARBOUR_NEAR + 20 + r() * 1100
    const g = terrain(x, z)
    if (g < 0.8 || g > 200 || inRiver(x, z, 4)) {
      pos.set([0, -999, 0], i * 3)
      continue
    }
    pos.set([x, g + 3 + r() * 6, z], i * 3)
    lightColor(r, c).toArray(col, i * 3)
  }
  const cityLights = lights(pos, col, 9)
  scene.add(cityLights)

  // A switchback road down the slope, picked out by its streetlights.
  const road: number[] = []
  const roadCol: number[] = []
  for (let leg = 0; leg < 7; leg++) {
    const zA = EDGE_Z - 40 - leg * 70
    const dir = leg % 2 === 0 ? 1 : -1
    for (let i = 0; i < 26; i++) {
      const k = i / 25
      const x = dir * (-260 + k * 520)
      const z = zA - k * 70
      road.push(x, terrain(x, z) + 4, z)
      roadCol.push(1.7, 0.95, 0.45)
    }
  }
  const roadLights = lights(new Float32Array(road), new Float32Array(roadCol), 4)
  scene.add(roadLights)

  // The bridge from the ride, far off to the right across the harbour, as a string of lights.
  const bp: number[] = []
  const bc: number[] = []
  for (let i = 0; i < 260; i++) {
    const k = i / 260
    bp.push(1300 + k * 1500, 70, HARBOUR_NEAR - 20 - k * 260)
    bc.push(1.6, 1.0, 0.5)
  }
  const harbourBridge = lights(new Float32Array(bp), new Float32Array(bc), 10)
  scene.add(harbourBridge)

  // ---- reflections --------------------------------------------------------------------------------
  // The river and the harbour mirror the towers, the lit streets and bridges, the ferries and the
  // hills (and every light, so what they mirror is lit as it is above the water).
  reflectable(city.group, show.group, cityLights, riverLights, harbourBridge, headLights, tailLights, carBodies, farHills, ...riverBridges)
  for (const b of harbourBoats) reflectable(b.g)
  if (!lowTier) reflectable(coarseGround)
  scene.traverse((o) => {
    if ((o as THREE.Light).isLight) o.layers.enable(REFLECT)
  })
  const mirror = mirrorWater(water, waterMat, { scale: lowTier ? 0.35 : 0.5, streak: 0.0025, distort: 0.12, samples: lowTier ? 0 : 4 })

  // ---- per frame ----------------------------------------------------------------------------------
  const camPos = new THREE.Vector3()
  const look = new THREE.Vector3()
  const ca = new THREE.Color()
  const cb = new THREE.Color()
  const blend = (a: number, b: number, k: number, out: THREE.Color) => out.copy(ca.set(a)).lerp(cb.set(b), k)
  const sunDir = new THREE.Vector3()
  const lightsMat = cityLights.material as THREE.PointsMaterial
  const riverMat = riverLights.material as THREE.PointsMaterial
  const fog = scene.fog

  return {
    scene,
    pickables: [],
    links: tag.links,
    update(t, time, camera) {
      // dawn: 0 until you're standing at the rail, 1 at the very end. Until then it's still night.
      const dawn = span(t, RAIL_T, 1)
      const a = smooth(span(dawn, 0, 0.6))
      const b = smooth(span(dawn, 0.45, 1))
      const pick = (key: 'top' | 'horizon' | 'fog' | 'water', out: THREE.Color) => {
        blend(NIGHT[key], PINK[key], a, out)
        if (b > 0) out.lerp(cb.set(GOLD[key]), b)
        return out
      }
      pick('top', sk.uniforms.uTop.value)
      pick('horizon', sk.uniforms.uHorizon.value)
      sk.uniforms.uBottom.value.copy(sk.uniforms.uHorizon.value).multiplyScalar(0.35)
      pick('fog', fog.color)
      // The haze thins a little as the morning clears.
      ;(fog as THREE.FogExp2).density = 0.00022 - 0.00006 * b
      pick('water', waterMat.color)
      // A brighter mirror at night (so the river reads in the dark), softer once day comes.
      waterMat.envMapIntensity = 1.5 - 0.5 * b
      mirror.strength = waterMat.envMapIntensity
      mirror.tick(time)

      // The sun climbs out of the haze, ahead and to the right.
      // The sun starts just below the horizon and comes up once dawn begins.
      const elev = -0.03 + dawn * 0.2
      sunDir.set(0.38, elev, -1).normalize()
      sk.uniforms.uSunDir.value.copy(sunDir)
      sk.uniforms.uSunColor.value.setRGB(1.0, 0.62 + 0.25 * b, 0.36 + 0.25 * b)
      // The glow stays close round the sun, so the rest of the sky can turn blue.
      sk.uniforms.uSunSize.value = 0.4 + 0.3 * a - 0.15 * b
      refreshReflection(dawn)
      sun.position.copy(sunDir).multiplyScalar(2000)
      sun.intensity = 2.6 * smooth(span(dawn, 0.35, 1))
      // Plenty of skylight by morning, so the slopes facing away from the sun stay green.
      hemi.intensity = 0.5 + 1.3 * a + 0.6 * b

      blend(0x1c2540, 0x7d95bd, b, farHills.material.color)
      // Sunlight warm at first, whiter as the sun climbs.
      blend(0xffc58a, 0xfff0dc, b, sun.color)

      // City lights go out as day comes.
      const night = 1 - smooth(span(dawn, 0.25, 0.95))
      city.setGlow(0.1 + 0.9 * night)
      // The light shows switch off one tower at a time as the sun comes up, each with a flicker.
      show.setOff(span(dawn, 0.12, 0.6))
      // The terrace lamps go down with the night (by day they only washed out the paving).
      for (const l of terraceLights) l.intensity = 60 * (0.15 + 0.85 * night)
      lampGlow.emissiveIntensity = 0.3 + 1.9 * night
      // The streetlights on the slope below (close, so big) and on the far bridge go out by day
      // rather than glaring.
      ;(roadLights.material as THREE.PointsMaterial).opacity = night
      ;(harbourBridge.material as THREE.PointsMaterial).opacity = 0.15 + 0.85 * night
      show.tick(time)
      lightsMat.opacity = 0.1 + 0.9 * night
      riverMat.opacity = 0.1 + 0.9 * night

      city.tick(time)
      updateCars(time)
      streets.update(time, night)
      plane.update(time)
      updateBoats(time)
      // The swell drifts slowly.
      waveNormal.offset.set(time * 0.0016, time * 0.0011)
      ;(headLights.material as THREE.PointsMaterial).opacity = 0.08 + 0.92 * night
      ;(tailLights.material as THREE.PointsMaterial).opacity = 0.1 + 0.9 * night
      windowGlow.emissiveIntensity = 0.3 + 1.3 * night
      // The door opens before you climb out and shuts behind you.
      cab.setDoor(smooth(span(t, 0.868, 0.873)) * (1 - smooth(span(t, 0.883, 0.889))))
      poseAt(KEYS, t, camPos, look)
      // Once at the rail, a gentle sway, as if standing and breathing.
      const still = smooth(span(t, RAIL_T - 0.006, RAIL_T + 0.004))
      camPos.y += Math.sin(time * 0.95) * 0.03 * still
      camPos.x += Math.sin(time * 0.62) * 0.022 * still
      // Footsteps on the walk from the taxi to the rail.
      const walking = smooth(span(t, 0.881, 0.885)) * (1 - smooth(span(t, 0.907, RAIL_T)))
      camPos.y += (0.022 - Math.abs(Math.sin(time * 4.2)) * 0.045) * walking
      camera.position.copy(camPos)
      camera.lookAt(look)
    },
  }
}
