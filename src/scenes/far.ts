import * as THREE from 'three'
import { dot, facade, officeFacade, rng, shopfronts, tenementFacade } from '../textures'

/** Smooth 1D value noise around a ring: wraps cleanly at 2π. */
function ringNoise(r: () => number, cells: number): (a: number) => number {
  const v = Array.from({ length: cells }, () => r())
  return (a: number) => {
    const x = ((a / (Math.PI * 2)) * cells) % cells
    const i = Math.floor(x)
    const f = x - i
    const s = f * f * (3 - 2 * f)
    return v[i % cells]! * (1 - s) + v[(i + 1) % cells]! * s
  }
}

/**
 * A ring of mountain silhouettes far away. Ridged fractal noise gives sharp peaks, saddles and
 * shoulders like Hong Kong's hills instead of smooth domes. Unlit and unfogged so the edge stays
 * clean; the colour fades slightly toward the base, as haze does.
 */
export function ridge(
  radius: number,
  base: number,
  peak: number,
  seed: number,
  color: number,
): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
  const r = rng(seed)
  const segs = 900
  const octaves = [ringNoise(r, 7), ringNoise(r, 17), ringNoise(r, 41), ringNoise(r, 97), ringNoise(r, 230)]
  const weights = [1, 0.5, 0.26, 0.12, 0.05]
  // A few broad massifs; between them the range drops to low hills.
  const mass = ringNoise(r, 5)
  const pos: number[] = []
  const col: number[] = []
  const idx: number[] = []
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2
    let h = 0
    octaves.forEach((n, k) => {
      const ridged = 1 - Math.abs(n(a) * 2 - 1) // sharp crests
      h += (k === 0 ? n(a) : ridged * ridged) * weights[k]!
    })
    h = (h / 1.93) * (0.35 + 0.9 * mass(a))
    const top = base + Math.pow(h, 1.6) * peak
    const x = Math.cos(a) * radius
    const z = Math.sin(a) * radius
    pos.push(x, -200, z, x, top, z)
    col.push(1.25, 1.25, 1.3, 1, 1, 1)
    if (i < segs) {
      const k = i * 2
      idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setIndex(idx)
  const m = new THREE.Mesh(
    g,
    new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, fog: false, vertexColors: true }),
  )
  m.renderOrder = 0
  return m
}

export type Shape = 'box' | 'round' | 'pyramid'

export interface Placement {
  x: number
  z: number
  w: number
  d: number
  h: number
  /** Height of the base above the ground (for setbacks and crowns stacked on a shaft). */
  y?: number
  style?: Style
  /** Which of the style's palettes, 0..3. */
  variant?: number
  shape?: Shape
  /** Facade colour multiplier as hex, so neighbours differ in hue as well as brightness. */
  tint?: number
}

/** Facade styles, plus the lit crown band and red beacon used on top of tall towers. */
export type Style = 'office' | 'residential' | 'estate' | 'tenement' | 'podium' | 'crown' | 'beacon'

/** Paint and glass a building might plausibly be: warm whites, creams, pale pinks, blues, greys. */
const TINTS = [0xffffff, 0xf4ead8, 0xe9dccb, 0xf0d6d0, 0xd6e2ec, 0xdfe6dc, 0xd2d2d6, 0xf2e2b8, 0xc9d4de, 0xe8d0dc]
function pickTint(r: () => number): number {
  const c = new THREE.Color(TINTS[Math.floor(r() * TINTS.length)]!)
  c.multiplyScalar(0.72 + r() * 0.4)
  return c.getHex()
}

/**
 * A realistic Hong Kong block. Most of the city is low and mid-rise; towers only crowd the
 * business cores (`rise` near 1) and the big housing estates. What a block becomes:
 *
 * - core (rise > 0.7): office towers on podiums, mid-rise commercial, low podium blocks
 * - middle (0.35..0.7): housing estates, mid-rise residential, walk-up tenements
 * - edges (< 0.35): tenements and three-storey village houses, wide low warehouses, the odd
 *   mid-rise
 */
export function building(r: () => number, x: number, z: number, cell: number, rise: number): Placement[] {
  const k = r()
  if (rise > 0.7) {
    if (k < 0.4) return officeTower(r, x, z, cell, rise)
    if (k < 0.7) return row(r, x, z, cell, 2 + Math.floor(r() * 2), 30, 65, 'residential')
    return row(r, x, z, cell, 2 + Math.floor(r() * 2), 14, 28, 'tenement')
  }
  if (rise > 0.35) {
    if (k < 0.3) return estate(r, x, z, cell, rise)
    if (k < 0.65) return row(r, x, z, cell, 2 + Math.floor(r() * 2), 24, 55, 'residential')
    return row(r, x, z, cell, 3 + Math.floor(r() * 2), 12, 26, 'tenement')
  }
  if (k < 0.45) return row(r, x, z, cell, 3 + Math.floor(r() * 2), 10, 24, 'tenement')
  if (k < 0.65) return villageHouses(r, x, z, cell)
  if (k < 0.85) return warehouse(r, x, z, cell)
  if (k < 0.95) return row(r, x, z, cell, 2, 22, 45, 'residential')
  return estate(r, x, z, cell, rise)
}

/** A podium, a glass shaft (square or round) with setbacks, and a crown, often with a mast. */
function officeTower(r: () => number, x: number, z: number, cell: number, rise: number): Placement[] {
  const out: Placement[] = []
  const variant = Math.floor(r() * 4)
  const pw = Math.min(cell - 8, 28 + r() * 16)
  const pd = Math.min(cell - 8, 28 + r() * 16)
  const ph = 10 + r() * 16
  out.push({ x, z, w: pw, d: pd, h: ph, style: 'podium', tint: pickTint(r) })
  const round = r() < 0.22
  let w = pw * (0.55 + r() * 0.2)
  let d = round ? w : pd * (0.55 + r() * 0.2)
  let y = ph
  const total = Math.min(250, 70 + rise * (60 + r() * 160))
  const tiers = round ? 1 : 1 + Math.floor(r() * 3)
  const tint = pickTint(r)
  for (let i = 0; i < tiers; i++) {
    const h = i === tiers - 1 ? total - y : (total - y) * (0.5 + r() * 0.25)
    out.push({ x, z, w, d, h, y, style: 'office', variant, shape: round ? 'round' : 'box', tint })
    y += h
    w *= 0.74 + r() * 0.1
    d = round ? w : d * (0.74 + r() * 0.1)
  }
  const crown = r()
  if (crown < 0.35 && !round) {
    out.push({ x, z, w: w * 1.3, d: d * 1.3, h: Math.min(w, d) * 0.9, y, style: 'crown', shape: 'pyramid' })
    y += Math.min(w, d) * 0.9
  } else if (crown < 0.75) {
    out.push({ x, z, w: w * 1.02, d: d * 1.02, h: 2.5, y, style: 'crown', shape: round ? 'round' : 'box' })
    y += 2.5
  }
  if (total > 150 && r() < 0.7) {
    const mast = 8 + r() * 18
    out.push({ x, z, w: 0.8, d: 0.8, h: mast, y, style: 'tenement', tint: 0x555555 })
    out.push({ x, z, w: 1.3, d: 1.3, h: 1.3, y: y + mast, style: 'beacon' })
  }
  return out
}

/** A housing estate: matching towers sharing the block, square or cruciform, of stepped heights. */
function estate(r: () => number, x: number, z: number, cell: number, rise: number): Placement[] {
  const out: Placement[] = []
  const n = 2 + Math.floor(r() * 3)
  const base = 45 + r() * 70 + rise * 40
  const cross = r() < 0.45
  // Keep each tower inside its quarter of the block so neighbours never overlap: a cross's arms
  // span 1.25 × fw, a plain tower about fw.
  const fw = cross ? 11 + r() * 5 : 13 + r() * 7
  const variant = Math.floor(r() * 4)
  const tint = pickTint(r)
  for (let i = 0; i < n; i++) {
    const ox = (i % 2 ? 1 : -1) * (cell * 0.25)
    const oz = (i < 2 ? -1 : 1) * (cell * 0.25) * (n > 2 ? 1 : 0)
    const h = base * (1 - i * 0.1 * r())
    if (cross) {
      out.push({ x: x + ox, z: z + oz, w: fw * 1.25, d: fw * 0.45, h, style: 'estate', variant, tint })
      out.push({ x: x + ox, z: z + oz, w: fw * 0.45, d: fw * 1.25, h, style: 'estate', variant, tint })
    } else {
      out.push({ x: x + ox, z: z + oz, w: fw, d: fw * (0.8 + r() * 0.3), h, style: 'estate', variant, tint })
    }
    out.push({ x: x + ox, z: z + oz, w: fw * 0.4, d: fw * 0.35, h: 4.5, y: h, style: 'tenement', tint: 0x7a7a7a })
    if (h > 140) out.push({ x: x + ox, z: z + oz, w: 1.0, d: 1.0, h: 1.0, y: h + 5, style: 'beacon' })
  }
  return out
}

/** A street row of blocks between hMin and hMax metres, each its own width, colour and setback. */
function row(r: () => number, x: number, z: number, cell: number, n: number, hMin: number, hMax: number, style: Style): Placement[] {
  const out: Placement[] = []
  const span = cell - 8
  let at = x - span / 2
  for (let i = 0; i < n; i++) {
    const w = (span / n) * (0.75 + r() * 0.5)
    if (at + w > x + span / 2 + 1) break
    const h = hMin + Math.pow(r(), 1.6) * (hMax - hMin)
    const bz = z + (r() - 0.5) * 6
    out.push({
      x: at + w / 2,
      z: bz,
      w: w - 0.8,
      d: 12 + r() * 18,
      h,
      style,
      variant: Math.floor(r() * 4),
      tint: pickTint(r),
    })
    // Rooftop huts on some.
    if (r() < 0.4) out.push({ x: at + w / 2, z: bz, w: Math.min(5, w * 0.3), d: 4, h: 3, y: h, style: 'tenement', tint: 0x8a8a8a })
    at += w
  }
  return out
}

/** Three-storey village houses, scattered, as on the edges of the New Territories. */
function villageHouses(r: () => number, x: number, z: number, cell: number): Placement[] {
  const out: Placement[] = []
  // A loose 3 × 3 grid of plots, some empty, each house nudged within its own plot.
  const plot = (cell - 8) / 3
  for (let i = 0; i < 9; i++) {
    if (r() < 0.35) continue
    out.push({
      x: x - plot + (i % 3) * plot + (r() - 0.5) * (plot - 11),
      z: z - plot + Math.floor(i / 3) * plot + (r() - 0.5) * (plot - 11),
      w: 8 + r() * 3,
      d: 8 + r() * 3,
      h: 8.5 + r() * 1.5,
      style: 'tenement',
      variant: Math.floor(r() * 4),
      tint: pickTint(r),
    })
  }
  return out
}

/** A wide, low warehouse or factory block, sometimes two. */
function warehouse(r: () => number, x: number, z: number, cell: number): Placement[] {
  const grey = new THREE.Color(0xb8b8b4).multiplyScalar(0.7 + r() * 0.3).getHex()
  if (r() < 0.5) return [{ x, z, w: cell - 10, d: cell - 14, h: 9 + r() * 10, style: 'residential', variant: 0, tint: grey }]
  const w = (cell - 12) / 2
  return [
    { x: x - w / 2 - 1, z, w, d: cell - 12, h: 8 + r() * 8, style: 'residential', variant: 0, tint: grey },
    { x: x + w / 2 + 1, z, w, d: cell - 12, h: 8 + r() * 14, style: 'residential', variant: 3, tint: grey },
  ]
}

/**
 * Many lit buildings in a few dozen draw calls: one instanced mesh per style, palette and shape.
 * The shader scales each part's UVs by its size so windows keep their real size whatever the
 * part, and lines the floors up with the height it starts at; roofs get plain concrete.
 */
export function towers(
  places: Placement[],
  baseY: number,
  seed: number,
): {
  group: THREE.Group
  place(i: number, z: number): void
  commit(): void
  setGlow(k: number): void
  tick(time: number): void
} {
  const group = new THREE.Group()
  // Four palettes per style.
  const palettes: Record<string, () => { map: THREE.Texture; glow: THREE.Texture }> = {
    'office:0': () => officeFacade(seed, '#22394c', 0.34),
    'office:1': () => officeFacade(seed + 1, '#3d3426', 0.3),
    'office:2': () => officeFacade(seed + 2, '#2c3038', 0.38),
    'office:3': () => officeFacade(seed + 3, '#1d3a3a', 0.28),
    'residential:0': () => facade(seed + 4, '#8a9098', 0.26),
    'residential:1': () => facade(seed + 5, '#b7a58f', 0.24),
    'residential:2': () => facade(seed + 6, '#9fb0c2', 0.3),
    'residential:3': () => facade(seed + 7, '#a99a9e', 0.22),
    'estate:0': () => facade(seed + 8, '#c9c4b8', 0.3),
    'estate:1': () => facade(seed + 9, '#d8b8b0', 0.26),
    'estate:2': () => facade(seed + 10, '#b8c9c0', 0.32),
    'estate:3': () => facade(seed + 11, '#d6cf9e', 0.28),
    'tenement:0': () => tenementFacade(seed + 12, '#9fb3a6'),
    'tenement:1': () => tenementFacade(seed + 13, '#c9a4a0'),
    'tenement:2': () => tenementFacade(seed + 14, '#cdbf8e'),
    'tenement:3': () => tenementFacade(seed + 15, '#a3aebf'),
    'podium:0': () => shopfronts(seed + 16),
  }
  const tile = (style: Style): [number, number] => (style === 'podium' ? [12, 4.5] : [6, 24])
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x1b1c20, roughness: 0.95 })
  const glowBase = new Map<THREE.MeshStandardMaterial, number>()
  /** Seconds, for the windows that switch on and off (shared by every facade's shader). */
  const clock = { value: 0 }
  const texCache = new Map<string, { map: THREE.Texture; glow: THREE.Texture }>()
  const beaconMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xff2a1a, emissiveIntensity: 3 })
  const crownMats = [0xcfe6ff, 0xffe2b0, 0xbfffe8].map(
    (c) => new THREE.MeshStandardMaterial({ color: 0x000000, emissive: c, emissiveIntensity: 1.3 }),
  )
  for (const m of crownMats) glowBase.set(m, m.emissiveIntensity)

  const facadeMat = (style: Style, variant: number, shape: Shape) => {
    const key = `${style}:${style === 'podium' ? 0 : variant}`
    let tex = texCache.get(key)
    if (!tex) texCache.set(key, (tex = palettes[key]!()))
    const [tu, tv] = tile(style)
    const mat = new THREE.MeshStandardMaterial({
      map: tex.map,
      emissive: 0xffffff,
      emissiveMap: tex.glow,
      emissiveIntensity: style === 'office' ? 1.1 : style === 'podium' ? 0.9 : 0.95,
      // Glass soft enough that low sun doesn't glint off thousands of tiny facades and shimmer.
      roughness: style === 'office' ? 0.6 : 0.8,
      metalness: style === 'office' ? 0.25 : 0.0,
    })
    // On a cylinder the texture wraps once around, so a face is the whole circumference.
    const faceW = shape === 'round' ? '3.14159 * sx' : '(abs(normal.x) > 0.5 ? sz : sx)'
    // Lives behind the windows: each window (16 bays by 8 floors to an office tile, 4 by 8 to a
    // flat's) has its own clock, and now and then its light goes on or off, so the skyline is never
    // quite the same twice. [bays, floors, the window's bottom and top within a floor, its side margin]
    const grid = style === 'office' ? [16, 8, 0.24, 0.98, 0.07] : style === 'residential' || style === 'estate' ? [4, 8, 0.3, 0.78, 0.15] : null
    mat.onBeforeCompile = (shader) => {
      if (grid) {
        shader.uniforms.uClock = clock
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying float vSeed;')
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            #ifdef USE_INSTANCING
              vSeed = fract(instanceMatrix[3].x * 0.0137 + instanceMatrix[3].z * 0.0291 + normal.x * 0.31 + normal.z * 0.57);
            #else
              vSeed = 0.0;
            #endif`,
          )
        const [cols, rows, lo, hi, side] = grid.map((n) => n.toFixed(3))
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
            uniform float uClock;
            varying float vSeed;
            float wHash(vec3 p) {
              p = fract(p * vec3(0.1031, 0.1030, 0.0973));
              p += dot(p, p.yzx + 33.33);
              return fract((p.x + p.y) * p.z);
            }`,
          )
          .replace(
            '#include <emissivemap_fragment>',
            `#include <emissivemap_fragment>
            {
              vec2 g = vEmissiveMapUv * vec2(${cols}, ${rows});
              vec2 cell = floor(g);
              vec2 f = fract(g);
              float win = step(${side}, f.x) * step(f.x, 1.0 - ${side}) * step(${lo}, f.y) * step(f.y, ${hi});
              if (win > 0.0) {
                vec3 id = vec3(cell, vSeed * 997.0);
                // Each window keeps its state for 20 to 90 seconds, then may flip.
                float period = 20.0 + 70.0 * wHash(id + 1.7);
                float slot = floor(uClock / period + wHash(id + 4.1));
                float on = step(0.74, wHash(id + slot * 13.1));
                // Warm mostly, a few cool; a little dimmer up close to the frame.
                vec3 tint = wHash(id + 9.3) < 0.8 ? vec3(1.0, 0.78, 0.48) : vec3(0.72, 0.84, 1.0);
                // A window already lit in the texture goes dark now and then; a dark one comes on.
                float painted = min(1.0, dot(emissiveColor.rgb, vec3(0.6)));
                float off = step(0.88, wHash(id + slot * 7.7 + 5.5));
                totalEmissiveRadiance *= 1.0 - off * painted;
                totalEmissiveRadiance += emissive * tint * on * (1.0 - painted) * (0.45 + 0.4 * wHash(id + 2.9));
              }
            }`,
          )
      }
      shader.vertexShader = shader.vertexShader.replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        #ifdef USE_INSTANCING
          float sx = length(instanceMatrix[0].xyz);
          float sy = length(instanceMatrix[1].xyz);
          float sz = length(instanceMatrix[2].xyz);
          float faceW = ${faceW};
          vec2 shift = vec2(fract(instanceMatrix[3].x * 0.173 + sx * 0.311), (instanceMatrix[3].y - ${baseY.toFixed(1)}) / ${tv.toFixed(1)});
          vec2 scaled = uv * vec2(faceW / ${tu.toFixed(1)}, sy / ${tv.toFixed(1)}) + shift;
          vMapUv = scaled;
          vEmissiveMapUv = scaled;
          #ifdef USE_NORMALMAP
            vNormalMapUv = scaled;
          #endif
        #endif`,
      )
    }
    mat.customProgramCacheKey = () => `${style}|${shape}|${tu}|${tv}|${grid ? 'lives' : ''}`
    glowBase.set(mat, mat.emissiveIntensity)
    return mat
  }

  const geos: Record<Shape, THREE.BufferGeometry> = {
    box: new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
    round: new THREE.CylinderGeometry(0.5, 0.5, 1, 28).translate(0, 0.5, 0),
    pyramid: new THREE.ConeGeometry(0.71, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0),
  }

  // Group the parts by what they are drawn with.
  const keyOf = (p: Placement, i: number) => {
    const style = p.style ?? (p.h > 110 ? 'office' : p.h < 34 ? 'tenement' : i % 2 ? 'residential' : 'estate')
    const shape = p.shape ?? 'box'
    const variant = p.variant ?? i % 4
    if (style === 'beacon') return { key: 'beacon', style, shape: 'box' as Shape, variant: 0 }
    if (style === 'crown') return { key: `crown|${shape}|${i % 3}`, style, shape, variant: i % 3 }
    return { key: `${style}|${style === 'podium' ? 0 : variant}|${shape}`, style, shape, variant }
  }
  const info = places.map(keyOf)
  const counts = new Map<string, number>()
  const slot = info.map((f) => {
    const k = counts.get(f.key) ?? 0
    counts.set(f.key, k + 1)
    return k
  })
  const meshes = new Map<string, THREE.InstancedMesh>()
  for (const [key, n] of counts) {
    const f = info.find((x) => x.key === key)!
    let mat: THREE.Material | THREE.Material[]
    if (f.style === 'beacon') mat = beaconMat
    else if (f.style === 'crown') mat = crownMats[f.variant]!
    else {
      const m = facadeMat(f.style, f.variant, f.shape)
      // Boxes: walls, roof, floor. Cylinders: wall, top, bottom.
      mat = f.shape === 'round' ? [m, roofMat, roofMat] : [m, m, roofMat, roofMat, m, m]
    }
    const mesh = new THREE.InstancedMesh(geos[f.shape], mat, n)
    mesh.frustumCulled = false
    meshes.set(key, mesh)
    group.add(mesh)
  }
  const color = new THREE.Color()
  places.forEach((p, i) => {
    const f = info[i]!
    if (f.style !== 'crown' && f.style !== 'beacon') meshes.get(f.key)!.setColorAt(slot[i]!, color.setHex(p.tint ?? 0xffffff))
  })
  const m = new THREE.Matrix4()
  // A cornice cap on top of every wall-faced part (square or round): a lip that overhangs the
  // facade, so each building's top has depth rather than ending in a bare box edge.
  const capped = (i: number) => {
    const f = info[i]!
    return f.style !== 'crown' && f.style !== 'beacon' && f.shape !== 'pyramid' && places[i]!.w > 3
  }
  const capSlot = places.map(() => -1)
  const capCount = { box: 0, round: 0 }
  places.forEach((_, i) => {
    if (!capped(i)) return
    const shape = info[i]!.shape === 'round' ? 'round' : 'box'
    capSlot[i] = capCount[shape]++
  })
  const capMat = new THREE.MeshStandardMaterial({ color: 0x5d6064, roughness: 0.8 })
  const caps = {
    box: new THREE.InstancedMesh(geos.box, capMat, Math.max(1, capCount.box)),
    round: new THREE.InstancedMesh(geos.round, capMat, Math.max(1, capCount.round)),
  }
  caps.box.count = capCount.box
  caps.round.count = capCount.round
  for (const c of Object.values(caps)) {
    c.frustumCulled = false
    group.add(c)
  }
  const cm = new THREE.Matrix4()
  const place = (i: number, z: number) => {
    const p = places[i]!
    m.makeScale(p.w, p.h, p.d)
    m.setPosition(p.x, baseY + (p.y ?? 0), z)
    meshes.get(info[i]!.key)!.setMatrixAt(slot[i]!, m)
    if (capSlot[i]! >= 0) {
      const lip = Math.min(1.2, p.w * 0.04 + 0.4)
      cm.makeScale(p.w + lip, Math.min(1.4, p.h * 0.05 + 0.5), p.d + lip)
      cm.setPosition(p.x, baseY + (p.y ?? 0) + p.h - 0.4, z)
      caps[info[i]!.shape === 'round' ? 'round' : 'box'].setMatrixAt(capSlot[i]!, cm)
    }
  }
  places.forEach((p, i) => place(i, p.z))
  return {
    group,
    place,
    commit() {
      for (const mesh of meshes.values()) mesh.instanceMatrix.needsUpdate = true
      caps.box.instanceMatrix.needsUpdate = true
      caps.round.instanceMatrix.needsUpdate = true
    },
    setGlow(k: number) {
      for (const [mat, base] of glowBase) mat.emissiveIntensity = base * k
    },
    tick(time: number) {
      // Aircraft warning lights pulse slowly and smoothly rather than snapping on and off.
      beaconMat.emissiveIntensity = 0.6 + 1.0 * (0.5 + 0.5 * Math.sin(time * 1.6))
      clock.value = time
    },
  }
}

/** Soft glowing points: streetlights and windows seen from far away. */
export function lights(positions: Float32Array, colors: Float32Array, size: number, opacity = 1): THREE.Points {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  const mat = new THREE.PointsMaterial({
    size,
    map: dot(),
    vertexColors: true,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  })
  // A light smaller than a pixel would pop in and out as the view moves. Never draw one smaller
  // than 1.5 px; instead, fade it in proportion to how small it really is.
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'varying float vFade;\nvoid main() {')
      // ...and never let one balloon past 36 px when it passes close by, where it would bloom into glare.
      .replace('#include <fog_vertex>', 'vFade = clamp(gl_PointSize / 1.5, 0.08, 1.0);\n  gl_PointSize = clamp(gl_PointSize, 1.5, 36.0);\n  #include <fog_vertex>')
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'varying float vFade;\nvoid main() {')
      .replace('#include <premultiplied_alpha_fragment>', 'gl_FragColor.a *= vFade;\n  #include <premultiplied_alpha_fragment>')
  }
  const p = new THREE.Points(g, mat)
  p.frustumCulled = false
  return p
}

/** Sodium orange, white and the odd cool LED, mostly warm. */
export function lightColor(r: () => number, out: THREE.Color): THREE.Color {
  const k = r()
  if (k < 0.55) return out.setRGB(1.6, 0.85, 0.35)
  if (k < 0.85) return out.setRGB(1.4, 1.3, 1.1)
  return out.setRGB(0.8, 1.1, 1.6)
}
