import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Shop, ShopKind } from '../shops'
import { bladeSign, fasciaSign, rng, tiles, type ShopSignSpec } from '../textures'
import { DEPTH, FLOOR, furnishBooks, furnishCafe, furnishElectronics, furnishGym, furnishNetcafe, H, HALF, type Furnished, type ShopVisit } from './interiors'
import { Kit } from './kit'

/*
 * One shop, inside and out. Local space: the shopfront is at x = 0 facing +x (toward the
 * alley), the room runs back to x = -DEPTH, z spans ±HALF, the floor is at pavement height.
 *
 * The shop brings its own front: tiled pilasters and a cornice that hide where it is cut into
 * the map's building, a fascia sign, an awning or canopy, a rolled-up shutter, hanging bulbs,
 * goods on the pavement and a neon blade sign. Static parts are merged per material, so a whole
 * furnished shop is a handful of draw calls; only moving things (screens, steam) stay separate.
 */

export { DEPTH, HALF }

/** The shops furnished in detail (interiors.ts): they bring their whole room. */
const FURNISH: Partial<Record<ShopKind, (k: Kit) => Furnished>> = { books: furnishBooks, electronics: furnishElectronics, cafe: furnishCafe, netcafe: furnishNetcafe, fitness: furnishGym }

function canvasTex(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const x = c.getContext('2d')
  if (!x) throw new Error('2D canvas unavailable')
  draw(x)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

/** Striped canvas for awnings. */
function stripes(a: string, b: string): THREE.CanvasTexture {
  const t = canvasTex(128, 32, (x) => {
    for (let i = 0; i < 8; i++) {
      x.fillStyle = i % 2 ? a : b
      x.fillRect(i * 16, 0, 16, 32)
    }
  })
  t.wrapS = THREE.RepeatWrapping
  return t
}

const PILASTER: Record<ShopKind, string> = {
  cafe: '#5b4433',
  books: '#3b2a20',
  noodle: '#7b2a26',
  arcade: '#2b2340',
  electronics: '#3d4a55',
  netcafe: '#121214',
  fitness: '#1b1c1f',
  grocery: '#2f5b3c',
  dessert: '#c58aa0',
}
const AWNING: Partial<Record<ShopKind, [string, string]>> = {
  cafe: ['#3d322a', '#3d322a'],
  books: ['#2f4a3a', '#efe6d2'],
  noodle: ['#b3121d', '#f1e6cf'],
  grocery: ['#2f7a4d', '#f1e6cf'],
  dessert: ['#e06f9a', '#fbeef2'],
}
const MATS = new Map<string, THREE.MeshStandardMaterial>()

const TINT: Record<ShopKind, number> = {
  cafe: 0xffd2a0,
  books: 0xffd9a8,
  noodle: 0xfff1d6,
  arcade: 0xc4a2ff,
  electronics: 0xf2f8ff,
  netcafe: 0xff4650,
  fitness: 0xeef6ff,
  grocery: 0xfff0cf,
  dessert: 0xffe8f0,
}

export function buildShop(shop: Shop, seed: number): {
  group: THREE.Group
  pick: THREE.Mesh | null
  /** Clickable parts (the opening and the signs), empty for shops that do not open. */
  pickables: THREE.Object3D[]
  /** Where the blade sign's glow should go, in shop space. */
  glow: THREE.Vector3
  /** For the shops you can go into: where to stand and what to click. */
  visit?: ShopVisit
  update(time: number): void
} {
  const kind = shop.kind
  const r = rng(seed)
  const group = new THREE.Group()
  const statics: THREE.Mesh[] = []
  const movers: Array<(time: number) => void> = []

  // Materials are shared across all shops by their settings, so props merge into few draw calls.
  const std = (color: number, rough = 0.6, metal = 0) => {
    const key = `s${color}|${rough}|${metal}`
    let m = MATS.get(key)
    if (!m) MATS.set(key, (m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal })))
    return m
  }
  const glowMat = (color: THREE.ColorRepresentation, intensity: number, map?: THREE.Texture) => {
    if (map) return new THREE.MeshStandardMaterial({ color: 0x000000, emissive: color, emissiveIntensity: intensity, emissiveMap: map })
    const key = `g${new THREE.Color(color).getHex()}|${intensity}`
    let m = MATS.get(key)
    if (!m) MATS.set(key, (m = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: color, emissiveIntensity: intensity })))
    return m
  }
  const steel = std(0xb9bec4, 0.3, 0.85)
  const dark = std(0x1a1b1e, 0.7)
  const woodMat = std(0x7a5636, 0.7)
  const clear = (color: number, opacity: number) =>
    new THREE.MeshStandardMaterial({ color, transparent: true, opacity, roughness: 0.3, depthWrite: false })

  const box = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, keep = false) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
    m.position.set(x, y, z)
    if (keep) group.add(m)
    else statics.push(m)
    return m
  }
  const cyl = (rad: number, h: number, mat: THREE.Material, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, h, 14), mat)
    m.position.set(x, y, z)
    statics.push(m)
    return m
  }
  const ball = (rad: number, mat: THREE.Material, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(rad, 10, 8), mat)
    m.position.set(x, y, z)
    statics.push(m)
    return m
  }
  /** A flat panel: `facing` is the direction its front points. */
  const panel = (
    w: number,
    h: number,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    facing: 'x' | '+z' | '-z' | 'down' | 'up',
    keep = false,
  ) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat)
    m.position.set(x, y, z)
    if (facing === 'x') m.rotation.y = Math.PI / 2
    if (facing === '-z') m.rotation.y = Math.PI
    if (facing === 'down') m.rotation.x = Math.PI / 2
    if (facing === 'up') m.rotation.x = -Math.PI / 2
    if (keep) group.add(m)
    else statics.push(m)
    return m
  }

  // ---- the room -----------------------------------------------------------------------------------
  const furnish = shop.section ? FURNISH[kind] : undefined
  const kit = furnish ? new Kit(rng(seed * 7 + 1)) : null
  const furnished = furnish && kit ? furnish(kit) : null
  if (!furnished) {
  const floorTex: Record<ShopKind, () => THREE.Texture> = {
    cafe: () =>
      canvasTex(256, 256, (x) => {
        // Light oak boards.
        for (let i = 0; i < 8; i++) {
          x.fillStyle = ['#a77b52', '#b08659', '#9c714a'][i % 3]!
          x.fillRect(0, i * 32, 256, 31)
          x.fillStyle = 'rgba(0,0,0,0.18)'
          x.fillRect(((i * 89) % 200) + 20, i * 32, 2, 31)
        }
      }),
    books: () =>
      canvasTex(256, 256, (x) => {
        // Warm wooden floorboards.
        for (let i = 0; i < 8; i++) {
          x.fillStyle = ['#6b4a30', '#73502f', '#654429'][i % 3]!
          x.fillRect(0, i * 32, 256, 31)
          x.fillStyle = 'rgba(0,0,0,0.25)'
          x.fillRect(((i * 97) % 200) + 20, i * 32, 2, 31)
        }
      }),
    noodle: () => tiles('#e6e1d6', '#e6e1d6'),
    dessert: () => tiles('#f2e8ea', '#f2e8ea'),
    grocery: () => tiles('#8c8577', '#8c8577'),
    electronics: () => tiles('#b9bcbf', '#b9bcbf'),
    arcade: () =>
      canvasTex(256, 256, (x) => {
        x.fillStyle = '#120c2a'
        x.fillRect(0, 0, 256, 256)
        for (let i = 0; i < 70; i++) {
          x.fillStyle = ['#ff3d7a', '#3de0ff', '#ffd23d', '#7d6bff'][i % 4]!
          x.globalAlpha = 0.6
          x.beginPath()
          x.arc(r() * 256, r() * 256, 3 + r() * 6, 0, Math.PI * 2)
          x.fill()
        }
      }),
    netcafe: () =>
      canvasTex(16, 16, (x) => {
        x.fillStyle = '#1c1d22'
        x.fillRect(0, 0, 16, 16)
      }),
    fitness: () =>
      canvasTex(128, 128, (x) => {
        x.fillStyle = '#151516'
        x.fillRect(0, 0, 128, 128)
        for (let i = 0; i < 500; i++) {
          x.fillStyle = `rgba(255,255,255,${r() * 0.12})`
          x.fillRect(r() * 128, r() * 128, 2, 2)
        }
      }),
  }
  const ft = floorTex[kind]()
  ft.wrapS = ft.wrapT = THREE.RepeatWrapping
  ft.repeat.set(2, 3.5)
  const wallColor: Record<ShopKind, number> = {
    cafe: 0xe6d8c0,
    books: 0x4a3a2c,
    noodle: 0xe1d4b8,
    arcade: 0x2c2147,
    electronics: 0xdfe2e5,
    netcafe: 0x161619,
    fitness: 0x2c2e33,
    grocery: 0xd9cfb8,
    dessert: 0xf3dde4,
  }
  const wallMat = std(wallColor[kind], 0.85)
  const floorMat = new THREE.MeshStandardMaterial({ map: ft, roughness: 0.35 })
  panel(DEPTH, HALF * 2, floorMat, -DEPTH / 2, FLOOR + 0.005, 0, 'up')
  panel(HALF * 2, H, wallMat, -DEPTH, FLOOR + H / 2, 0, 'x')
  panel(DEPTH, H, wallMat, -DEPTH / 2, FLOOR + H / 2, -HALF, '+z')
  panel(DEPTH, H, wallMat, -DEPTH / 2, FLOOR + H / 2, HALF, '-z')
  panel(DEPTH, HALF * 2, std(0x2a2b2e, 0.9), -DEPTH / 2, FLOOR + H, 0, 'down')
  // Ceiling panels; the gym's are dimmer, since its mirror wall doubles them.
  const panelGlow = kind === 'fitness' ? 0.75 : 1.8
  // Lights set into recessed troughs: a dark housing with lips, the glowing panel inside.
  const housing = std(0x2a2b2e, 0.6, 0.3)
  for (const z of [-HALF * 0.55, 0, HALF * 0.55]) {
    box(DEPTH * 0.7, 0.04, 0.18, glowMat(TINT[kind], panelGlow), -DEPTH / 2, FLOOR + H - 0.06, z)
    for (const o of [-0.13, 0.13]) box(DEPTH * 0.7 + 0.08, 0.1, 0.04, housing, -DEPTH / 2, FLOOR + H - 0.05, z + o)
  }
  // Skirting boards at the foot of the walls, and a cornice where they meet the ceiling.
  const skirting = std(0x1e1f22, 0.6)
  const cornice = std(0xe9e4da, 0.7)
  box(0.03, 0.12, HALF * 2, skirting, -DEPTH + 0.015, FLOOR + 0.06, 0)
  box(0.06, 0.08, HALF * 2, cornice, -DEPTH + 0.03, FLOOR + H - 0.04, 0)
  for (const side of [-1, 1]) {
    box(DEPTH, 0.12, 0.03, skirting, -DEPTH / 2, FLOOR + 0.06, side * (HALF - 0.015))
    box(DEPTH, 0.08, 0.06, cornice, -DEPTH / 2, FLOOR + H - 0.04, side * (HALF - 0.03))
  }
  }

  // ---- what each shop sells -----------------------------------------------------------------------
  if (kind === 'cafe' && !furnished) {
    // A small, cosy café: a chalk menu over an espresso bar at the back, a lit cake case by the
    // door, two little round tables, warm bulbs hanging low.
    const oak = std(0xb08659, 0.55)
    const walnut = std(0x4a3426, 0.6)
    const menu = canvasTex(1024, 384, (x) => {
      x.fillStyle = '#23231f'
      x.fillRect(0, 0, 1024, 384)
      x.strokeStyle = 'rgba(236,226,208,0.5)'
      x.lineWidth = 2
      x.strokeRect(16, 16, 992, 352)
      x.fillStyle = '#ece2d0'
      x.font = '300 44px "Helvetica Neue", sans-serif'
      x.textAlign = 'center'
      x.fillText('coffee  ·  咖啡', 512, 72)
      const items = [
        ['espresso', '28'],
        ['flat white', '38'],
        ['latte', '38'],
        ['pour over', '45'],
        ['鴛鴦 yuenyeung', '32'],
        ['cake of the day', '36'],
      ]
      x.font = '300 30px "Helvetica Neue", "PingFang HK", sans-serif'
      items.forEach(([name, price], i) => {
        const col = i % 2
        const row = Math.floor(i / 2)
        const bx = 90 + col * 470
        const by = 150 + row * 72
        x.textAlign = 'left'
        x.fillText(name!, bx, by)
        x.textAlign = 'right'
        x.fillText(price!, bx + 360, by)
        x.fillStyle = 'rgba(236,226,208,0.25)'
        x.fillRect(bx, by + 14, 360, 1)
        x.fillStyle = '#ece2d0'
      })
    })
    panel(HALF * 2 - 2, 1.3, glowMat(0xffffff, 0.5, menu), -DEPTH + 0.02, FLOOR + 2.15, 0, 'x')
    // The espresso bar along the back.
    box(0.62, 0.95, HALF * 2 - 1.4, walnut, -DEPTH + 0.33, FLOOR + 0.475, 0)
    box(0.66, 0.05, HALF * 2 - 1.36, oak, -DEPTH + 0.33, FLOOR + 0.975, 0)
    box(0.42, 0.42, 0.75, steel, -DEPTH + 0.33, FLOOR + 1.21, -1.0)
    for (const z of [-1.18, -0.82]) cyl(0.04, 0.1, dark, -DEPTH + 0.56, FLOOR + 1.08, z)
    cyl(0.09, 0.4, dark, -DEPTH + 0.33, FLOOR + 1.2, -0.25)
    cyl(0.11, 0.1, clear(0xf2e6d0, 0.5), -DEPTH + 0.33, FLOOR + 1.45, -0.25)
    // A row of cups and jars on the bar.
    for (let k = 0; k < 6; k++) cyl(0.04, 0.09, std(0xf3efe8, 0.4), -DEPTH + 0.33, FLOOR + 1.04, 0.4 + k * 0.14)
    for (let k = 0; k < 3; k++) cyl(0.07, 0.22, clear(0xd9c3a0, 0.55), -DEPTH + 0.33, FLOOR + 1.11, 1.5 + k * 0.22)
    // A shelf of beans and cups on the side wall.
    box(1.8, 0.04, 0.3, oak, -2.4, FLOOR + 1.75, -HALF + 0.16)
    for (let k = 0; k < 7; k++) box(0.14, 0.2, 0.12, std([0x6b4a30, 0xe9e1d2, 0x3a5a4a][k % 3]!, 0.6), -3.1 + k * 0.24, FLOOR + 1.87, -HALF + 0.16)
    // The cake case by the door, lit warm inside, with cakes on two shelves.
    box(0.9, 0.85, 1.6, walnut, -1.0, FLOOR + 0.425, 2.1)
    box(0.94, 0.05, 1.64, oak, -1.0, FLOOR + 0.875, 2.1)
    box(0.86, 0.5, 1.56, clear(0xf4ead8, 0.12), -1.0, FLOOR + 1.15, 2.1)
    box(0.8, 0.02, 1.5, glowMat(0xffd9a8, 1.1), -1.0, FLOOR + 1.39, 2.1)
    const cakes = [0xf4e1c1, 0x5a3424, 0xe9a5a0, 0xf2d27a, 0x8a5a3a]
    for (let k = 0; k < 5; k++) {
      cyl(0.11, 0.09, std(cakes[k]!, 0.6), -1.0 + ((k % 2) - 0.5) * 0.3, FLOOR + 0.95, 1.55 + k * 0.28)
    }
    // Two small round tables, each with two stools.
    for (const z of [-2.5, -1.1]) {
      cyl(0.32, 0.03, oak, -1.6, FLOOR + 0.74, z)
      cyl(0.03, 0.72, dark, -1.6, FLOOR + 0.37, z)
      cyl(0.18, 0.02, dark, -1.6, FLOOR + 0.01, z)
      for (const dx of [-0.5, 0.5]) {
        cyl(0.17, 0.04, walnut, -1.6 + dx, FLOOR + 0.46, z)
        cyl(0.025, 0.44, dark, -1.6 + dx, FLOOR + 0.22, z)
      }
      cyl(0.05, 0.08, std(0xf3efe8, 0.4), -1.55, FLOOR + 0.8, z + 0.08)
    }
    // Warm bulbs hanging low on cords.
    const bulb = glowMat(0xffc98a, 2.2)
    for (const [bx, bz] of [
      [-1.6, -2.5],
      [-1.6, -1.1],
      [-1.0, 2.1],
    ] as const) {
      box(0.008, FLOOR + H - (FLOOR + 1.95), 0.008, dark, bx, (FLOOR + H + FLOOR + 1.95) / 2, bz)
      ball(0.08, bulb, bx, FLOOR + 1.9, bz)
    }
    // A plant in the corner.
    cyl(0.22, 0.4, std(0xd9cdb8, 0.7), -0.5, FLOOR + 0.2, -HALF + 0.5)
    ball(0.38, std(0x3f6b3a, 0.9), -0.5, FLOOR + 0.75, -HALF + 0.5)
  }

  if (kind === 'noodle') {
    const dishes =
      shop.signEn === 'ROAST MEAT'
        ? [['叉燒飯', '45'], ['燒鵝飯', '58'], ['燒肉飯', '48'], ['雙拼飯', '62'], ['例湯', '12'], ['凍檸茶', '20']]
        : [['雲吞麵', '38'], ['牛腩麵', '42'], ['魚蛋粉', '35'], ['乾炒牛河', '58'], ['凍檸茶', '20'], ['奶茶', '18']]
    const menu = canvasTex(1024, 256, (x) => {
      x.fillStyle = '#f4ead2'
      x.fillRect(0, 0, 1024, 256)
      dishes.forEach(([name, price], i) => {
        const col = i % 3
        const row = Math.floor(i / 3)
        x.font = '700 54px "PingFang HK", "Noto Sans TC", sans-serif'
        x.fillStyle = '#b3121d'
        x.fillText(name!, 30 + col * 340, 90 + row * 110)
        x.fillStyle = '#222'
        x.font = '600 42px "Helvetica Neue", sans-serif'
        x.fillText(`$${price}`, 240 + col * 340, 90 + row * 110)
      })
    })
    panel(HALF * 2 - 1, 1.3, glowMat(0xffffff, 0.75, menu), -DEPTH + 0.02, FLOOR + 2.2, 0, 'x')
    box(0.8, 1.0, HALF * 2 - 1.2, steel, -DEPTH + 0.5, FLOOR + 0.5, 0)
    const steamTex = canvasTex(64, 128, (x) => {
      const g = x.createRadialGradient(32, 80, 2, 32, 70, 34)
      g.addColorStop(0, 'rgba(255,255,255,0.6)')
      g.addColorStop(1, 'rgba(255,255,255,0)')
      x.fillStyle = g
      x.fillRect(0, 0, 64, 128)
    })
    for (const z of [-1.6, -0.5, 0.6]) {
      cyl(0.26, 0.45, steel, -DEPTH + 0.5, FLOOR + 1.22, z)
      const steam = panel(
        0.7,
        1.2,
        new THREE.MeshBasicMaterial({ map: steamTex, transparent: true, depthWrite: false, opacity: 0.5 }),
        -DEPTH + 0.6,
        FLOOR + 1.9,
        z,
        'x',
        true,
      )
      const phase = r() * 6
      movers.push((t) => {
        const k = (t * 0.5 + phase) % 1
        steam.position.y = FLOOR + 1.6 + k * 0.6
        ;(steam.material as THREE.MeshBasicMaterial).opacity = 0.45 * Math.sin(k * Math.PI)
      })
    }
    // Roast meats hanging in a glass case by the window.
    panel(1.8, 1.2, glowMat(0xffb45c, 0.7), -1.38, FLOOR + 1.75, -2.4, 'x')
    box(1.0, 1.4, 1.8, clear(0xffe0b0, 0.12), -0.9, FLOOR + 1.75, -2.4)
    box(1.04, 0.06, 1.84, steel, -0.9, FLOOR + 2.48, -2.4)
    box(1.0, 0.95, 1.8, steel, -0.9, FLOOR + 0.48, -2.4)
    const roast = std(0x7a3412, 0.25, 0.1)
    for (let i = 0; i < 4; i++) ball(0.17, roast, -0.6, FLOOR + 1.85, -3.0 + i * 0.4).scale.set(1, 1.7, 0.8)
    for (const tz of [0.9, 2.5]) {
      box(0.75, 0.04, 0.75, std(0xe8e6e0, 0.4), -2.2, FLOOR + 0.75, tz)
      cyl(0.04, 0.73, steel, -2.2, FLOOR + 0.37, tz)
      for (const sx of [0.6, -0.6]) {
        cyl(0.18, 0.04, std(0xb3121d, 0.5), -2.2 + sx, FLOOR + 0.45, tz)
        cyl(0.03, 0.44, steel, -2.2 + sx, FLOOR + 0.22, tz)
      }
    }
    // Outside: a folding table with red stools on the pavement.
    box(0.7, 0.04, 0.7, std(0xe8e6e0, 0.4), 1.2, FLOOR + 0.72, 1.6)
    cyl(0.04, 0.7, steel, 1.2, FLOOR + 0.36, 1.6)
    for (const [sx, sz] of [
      [0.55, 0],
      [-0.1, 0.6],
    ] as const) {
      cyl(0.17, 0.04, std(0xb3121d, 0.5), 1.2 + sx, FLOOR + 0.45, 1.6 + sz)
      cyl(0.03, 0.44, steel, 1.2 + sx, FLOOR + 0.22, 1.6 + sz)
    }
  }

  if (kind === 'dessert') {
    box(0.8, 1.0, 3.6, std(0xf6f1ea, 0.4), -1.0, FLOOR + 0.5, -1.2)
    box(0.8, 0.4, 3.6, clear(0xffe8f0, 0.18), -1.0, FLOOR + 1.2, -1.2)
    const bowl = std(0xfffaf2, 0.3)
    for (let i = 0; i < 6; i++) cyl(0.12, 0.08, bowl, -1.12 + (i % 2) * 0.25, FLOOR + 1.06, -2.7 + i * 0.55)
    const menu = canvasTex(512, 256, (x) => {
      x.fillStyle = '#fff6f9'
      x.fillRect(0, 0, 512, 256)
      x.font = '700 44px "PingFang HK", "Noto Sans TC", sans-serif'
      x.fillStyle = '#c2386f'
      const items = shop.signEn === 'HERBAL TEA' ? ['廿四味', '五花茶', '龜苓膏', '火麻仁'] : ['楊枝甘露', '芝麻糊', '豆腐花', '紅豆沙']
      items.forEach((t, i) => x.fillText(t, 30 + (i % 2) * 250, 90 + Math.floor(i / 2) * 100))
    })
    panel(3.4, 1.4, glowMat(0xffffff, 0.75, menu), -DEPTH + 0.02, FLOOR + 2.0, 0, 'x')
    for (const tz of [1.0, 2.6]) {
      cyl(0.36, 0.04, std(0xf6f1ea, 0.4), -2.6, FLOOR + 0.74, tz)
      cyl(0.04, 0.72, steel, -2.6, FLOOR + 0.36, tz)
    }
    if (shop.signEn === 'HERBAL TEA') {
      // The big brass urns herbal tea shops keep at the front.
      const brass = std(0xc9a14a, 0.25, 0.9)
      for (const z of [1.0, 2.2]) {
        cyl(0.32, 0.8, brass, -0.5, FLOOR + 1.4, z)
        cyl(0.36, 0.06, brass, -0.5, FLOOR + 1.83, z)
      }
      box(0.7, 1.0, 2.4, std(0x3a2a22, 0.6), -0.5, FLOOR + 0.5, 1.6)
    }
  }

  if (kind === 'grocery') {
    const fruitColors = [0xff8a1f, 0xe8322d, 0xf5d33a, 0x7ec850, 0xc9502f, 0x6a2e8f]
    const fruits = fruitColors.map((c) => std(c, 0.45))
    // Crates of fruit stacked along the walls inside.
    for (const z of [-HALF + 0.5, HALF - 0.5]) {
      for (let i = 0; i < 4; i++) {
        const x = -0.9 - i * 0.85
        for (let lvl = 0; lvl < 2; lvl++) {
          box(0.7, 0.32, 0.6, woodMat, x, FLOOR + 0.16 + lvl * 0.4, z)
          const f = fruits[Math.floor(r() * fruits.length)]!
          for (let k = 0; k < 6; k++) ball(0.07, f, x - 0.25 + (k % 3) * 0.22, FLOOR + 0.36 + lvl * 0.4, z - 0.12 + Math.floor(k / 3) * 0.24)
        }
      }
    }
    // A tiered display out front, and red price tags.
    for (let tier = 0; tier < 3; tier++) {
      const x = 0.5 + tier * 0.45
      const y = FLOOR + 0.9 - tier * 0.28
      box(0.45, 0.06, HALF * 1.6, woodMat, x, y, 0)
      for (let k = 0; k < 10; k++) {
        const f = fruits[(k + tier) % fruits.length]!
        for (let j = 0; j < 3; j++) ball(0.075, f, x - 0.12 + j * 0.12, y + 0.08, -HALF * 0.75 + k * 0.58 + (j % 2) * 0.1)
      }
      for (let k = 0; k < 5; k++) box(0.01, 0.1, 0.16, glowMat(0xff3b30, 1.2), x + 0.23, y + 0.02, -HALF * 0.7 + k * 1.2)
    }
    box(0.08, 0.9, 0.08, woodMat, 1.4, FLOOR + 0.45, -HALF * 0.78)
    box(0.08, 0.9, 0.08, woodMat, 1.4, FLOOR + 0.45, HALF * 0.78)
    // Shelves of sundries on the back wall.
    for (let s = 0; s < 3; s++) {
      box(0.4, 0.04, HALF * 2 - 0.4, dark, -DEPTH + 0.22, FLOOR + 0.6 + s * 0.65, 0)
      for (let k = 0; k < 12; k++) {
        const h = 0.15 + r() * 0.3
        box(0.25, h, 0.3, std([0xd9473b, 0x2f6db5, 0xf2c14e, 0xe9e4d8, 0x3a9a5b][Math.floor(r() * 5)]!, 0.5), -DEPTH + 0.25, FLOOR + 0.62 + s * 0.65 + h / 2, -HALF + 0.5 + k * 0.55)
      }
    }
  }

  if (kind === 'arcade') {
    const screenTex = canvasTex(256, 256, (x) => {
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 4; j++) {
          const g = x.createLinearGradient(i * 64, j * 64, i * 64 + 64, j * 64 + 64)
          g.addColorStop(0, ['#ff3d7a', '#3de0ff', '#ffd23d', '#7cff8f'][(i + j) % 4]!)
          g.addColorStop(1, '#1a0b3d')
          x.fillStyle = g
          x.fillRect(i * 64 + 2, j * 64 + 2, 60, 60)
          x.fillStyle = 'rgba(255,255,255,0.8)'
          x.fillRect(i * 64 + 10 + r() * 30, j * 64 + 30 + r() * 20, 8, 8)
        }
      }
    })
    const screens = glowMat(0xffffff, 1.3, screenTex)
    const cabinet = std(0x16141f, 0.5, 0.3)
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const x = -0.9 - i * 0.85
        const z = side * (HALF - 0.5)
        box(0.75, 1.8, 0.8, cabinet, x, FLOOR + 0.9, z)
        const s = panel(0.6, 0.5, screens, x, FLOOR + 1.35, z - side * 0.41, side > 0 ? '-z' : '+z')
        const uv = s.geometry.attributes.uv!
        const u0 = (i % 4) * 0.25
        const v0 = side > 0 ? 0.5 : 0
        for (let k = 0; k < uv.count; k++) uv.setXY(k, u0 + uv.getX(k) * 0.25, v0 + uv.getY(k) * 0.25)
        box(0.75, 0.12, 0.3, glowMat(shop.color, 1.4), x, FLOOR + 1.86, z - side * 0.3)
      }
    }
    movers.push((t) => {
      screens.emissiveIntensity = 1.2 + Math.sin(t * 13) * 0.06 + (Math.sin(t * 2.3) > 0.97 ? 0.4 : 0)
    })
    box(1.0, 0.9, 1.0, std(0xff4fa8, 0.4, 0.2), -1.2, FLOOR + 0.45, 0)
    box(1.0, 1.0, 1.0, clear(0x88ccff, 0.16), -1.2, FLOOR + 1.4, 0)
    box(1.04, 0.22, 1.04, glowMat(0xff4fa8, 1.6), -1.2, FLOOR + 2.0, 0)
    for (let i = 0; i < 14; i++) ball(0.11, std([0xffd23d, 0x3de0ff, 0xff7a3d, 0x7cff8f, 0xffffff][i % 5]!, 0.8), -1.2 + (r() - 0.5) * 0.7, FLOOR + 1.0 + r() * 0.15, (r() - 0.5) * 0.7)
    // A neon arrow pointing in.
    box(0.06, 0.12, 1.2, glowMat(shop.color, 1.6), 0.38, 2.95, -HALF + 1.0)
  }

  if (kind === 'electronics' && !furnished) {
    const tvTex = canvasTex(1024, 384, (x) => {
      x.fillStyle = '#000'
      x.fillRect(0, 0, 1024, 384)
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 6; col++) {
          const g = x.createLinearGradient(0, row * 128, 0, row * 128 + 110)
          const hues = [
            ['#3a7bd5', '#00d2ff'],
            ['#f7971e', '#ffd200'],
            ['#11998e', '#38ef7d'],
            ['#fc466b', '#3f5efb'],
            ['#e0eafc', '#cfdef3'],
          ][Math.floor(r() * 5)]!
          g.addColorStop(0, hues[0]!)
          g.addColorStop(1, hues[1]!)
          x.fillStyle = g
          x.fillRect(col * 170 + 8, row * 128 + 10, 154, 100)
        }
      }
    })
    tvTex.wrapS = THREE.RepeatWrapping
    const tvMat = glowMat(0xffffff, 1.1, tvTex)
    panel(HALF * 2 - 0.6, 2.0, tvMat, -DEPTH + 0.16, FLOOR + 1.9, 0, 'x')
    // Each screen is a set with a body and a bezel behind its picture.
    const cellW = (HALF * 2 - 0.6) / 6
    const cellH = 2.0 / 3
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 6; col++) {
        const z = -(HALF - 0.3) + cellW * (col + 0.5)
        const y = FLOOR + 1.9 + 1.0 - cellH * (row + 0.5)
        box(0.12, cellH * 0.86, cellW * 0.94, dark, -DEPTH + 0.095, y, z)
      }
    }
    for (const y of [0.85, 1.55, 2.25, 2.9]) box(0.45, 0.05, HALF * 2 - 0.2, dark, -DEPTH + 0.25, FLOOR + y, 0)
    movers.push((t) => {
      tvMat.emissiveMap!.offset.x = Math.floor(t / 3) * (1 / 6)
    })
    const goods = [0xd8d8d8, 0x2b2b2b, 0xe94b3c, 0x3d6fb0, 0xf2c14e]
    for (let s = 0; s < 3; s++) {
      box(2.6, 0.04, 0.45, dark, -2.3, FLOOR + 0.5 + s * 0.8, -HALF + 0.25)
      for (let k = 0; k < 6; k++) {
        const w = 0.25 + r() * 0.2
        const h = 0.2 + r() * 0.4
        box(w, h, 0.3, std(goods[Math.floor(r() * goods.length)]!, 0.5), -3.4 + k * 0.4, FLOOR + 0.52 + s * 0.8 + h / 2, -HALF + 0.27)
      }
    }
    box(0.7, 0.9, 3.0, dark, -1.4, FLOOR + 0.45, 1.4)
    box(0.7, 0.3, 3.0, clear(0x9fd8ff, 0.18), -1.4, FLOOR + 1.05, 1.4)
    for (let k = 0; k < 7; k++) box(0.08, 0.01, 0.16, glowMat(0x9fd8ff, 1.4), -1.4 + (r() - 0.5) * 0.4, FLOOR + 0.92, 0.2 + k * 0.38)
  }

  if (kind === 'netcafe' && !furnished) {
    const monitor = glowMat(0xe6ecf4, 1.1)
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const x = -0.8 - i * 0.85
        const z = side * (HALF - 0.45)
        box(0.75, 0.04, 0.7, std(0x2e2f36, 0.5), x, FLOOR + 0.74, z)
        box(0.05, 0.72, 0.6, dark, x - 0.36, FLOOR + 0.37, z)
        box(0.6, 0.38, 0.04, dark, x, FLOOR + 1.0, z + side * 0.3)
        panel(0.55, 0.33, monitor, x, FLOOR + 1.0, z + side * 0.27, side > 0 ? '-z' : '+z')
        box(0.45, 0.08, 0.45, std(0x8a1f2b, 0.6), x, FLOOR + 0.48, z - side * 0.55)
        box(0.45, 0.6, 0.06, std(0x8a1f2b, 0.6), x, FLOOR + 0.8, z - side * 0.78)
        box(0.04, 0.5, 0.7, std(0x44454d, 0.6), x - 0.42, FLOOR + 1.0, z)
      }
    }
    const online = canvasTex(512, 128, (x) => {
      x.fillStyle = '#000'
      x.fillRect(0, 0, 512, 128)
      x.font = '700 64px "Helvetica Neue", sans-serif'
      x.fillStyle = '#ff2b3a'
      x.fillText('ONLINE 24H', 40, 88)
    })
    panel(2.2, 0.55, glowMat(0xffffff, 1.4, online), -DEPTH + 0.03, FLOOR + 2.2, 0, 'x')
  }

  if (kind === 'fitness' && !furnished) {
    // A satin mirror: it reads as a mirror wall, but doesn't throw the ceiling light back as glare.
    panel(HALF * 2 - 0.4, 2.2, new THREE.MeshStandardMaterial({ color: 0x7d8288, roughness: 0.55, metalness: 0.35, envMapIntensity: 0.2 }), -DEPTH + 0.02, FLOOR + 1.4, 0, 'x')
    box(0.5, 0.6, 3.0, dark, -DEPTH + 0.6, FLOOR + 0.3, -1.8)
    for (let k = 0; k < 7; k++) {
      const z = -3.1 + k * 0.4
      const s = 0.07 + k * 0.012
      for (const o of [-0.13, 0.13]) {
        const plate = new THREE.Mesh(new THREE.CylinderGeometry(s, s, 0.08, 12), dark)
        plate.rotation.z = Math.PI / 2
        plate.position.set(-DEPTH + 0.6 + o, FLOOR + 0.68, z)
        statics.push(plate)
      }
    }
    box(0.35, 0.45, 1.3, std(0x161616, 0.5), -2.2, FLOOR + 0.22, 0.8)
    for (const z of [2.2, 3.2]) box(0.08, 2.2, 0.08, steel, -2.6, FLOOR + 1.1, z)
    box(0.04, 0.04, 1.4, steel, -2.6, FLOOR + 1.5, 2.7)
    box(1.7, 0.2, 0.75, dark, -1.3, FLOOR + 0.1, -2.4)
    box(0.08, 1.2, 0.08, dark, -0.55, FLOOR + 0.7, -2.7)
    box(0.08, 1.2, 0.08, dark, -0.55, FLOOR + 0.7, -2.1)
    box(0.25, 0.3, 0.75, dark, -0.55, FLOOR + 1.35, -2.4)
    const display = glowMat(0x5cff9d, 1.5)
    panel(0.4, 0.2, display, -0.4, FLOOR + 1.38, -2.4, 'x')
    movers.push((t) => {
      display.emissiveIntensity = 1.3 + Math.sin(t * 4) * 0.25
    })
    // A modern gym's branding: a lime stripe along the side wall and the 24/7 mark over it.
    const lime = glowMat(0xc8ff3d, 0.9)
    box(DEPTH - 0.3, 0.08, 0.02, lime, -DEPTH / 2, FLOOR + 2.45, HALF - 0.02)
    const logo = canvasTex(512, 192, (x) => {
      x.fillStyle = '#1a1b1e'
      x.fillRect(0, 0, 512, 192)
      x.font = 'italic 900 110px "Arial Black", "Helvetica Neue", sans-serif'
      x.fillStyle = '#c8ff3d'
      x.fillText('24/7', 30, 140)
      x.font = 'italic 900 40px "Arial Black", "Helvetica Neue", sans-serif'
      x.fillStyle = '#ffffff'
      x.fillText('FITNESS', 300, 140)
    })
    panel(2.0, 0.75, glowMat(0xffffff, 0.8, logo), -2.0, FLOOR + 1.9, HALF - 0.03, '-z')
    // A potted plant by the door.
    cyl(0.25, 0.45, std(0x5b4a3c, 0.8), 0.45, FLOOR + 0.22, -HALF + 0.6)
    ball(0.42, std(0x2f5d34, 0.9), 0.45, FLOOR + 0.8, -HALF + 0.6)
  }

  // ---- the shopfront ------------------------------------------------------------------------------
  // Tiled pilasters and a cornice wrap the opening and hide where it meets the building.
  const tileTex = tiles(PILASTER[kind], PILASTER[kind])
  tileTex.wrapS = tileTex.wrapT = THREE.RepeatWrapping
  tileTex.repeat.set(0.5, 2.4)
  const pilaster = new THREE.MeshStandardMaterial({ map: tileTex, roughness: 0.35 })
  // Pilasters start 3 cm outside the room's side walls, so the two never share a plane (which
  // flickered as a comb pattern).
  for (const z of [-HALF - 0.28, HALF + 0.28]) box(0.6, 4.7, 0.5, pilaster, 0.05, 2.35, z)
  const corniceTex = tiles(PILASTER[kind], PILASTER[kind])
  corniceTex.wrapS = corniceTex.wrapT = THREE.RepeatWrapping
  corniceTex.repeat.set(3.2, 0.7)
  box(0.6, 1.7, HALF * 2 + 1.0, new THREE.MeshStandardMaterial({ map: corniceTex, roughness: 0.35 }), 0.05, 3.85, 0)
  // An outer shell (sides, back and roof) so a shop never looks hollow where the map has no wall.
  const shellTex = tiles(PILASTER[kind], PILASTER[kind])
  shellTex.wrapS = shellTex.wrapT = THREE.RepeatWrapping
  shellTex.repeat.set(1.6, 1.6)
  const shell = new THREE.MeshStandardMaterial({ map: shellTex, roughness: 0.5 })
  for (const z of [-HALF - 0.47, HALF + 0.47]) box(DEPTH + 0.4, 4.66, 0.4, shell, -DEPTH / 2 - 0.2, 2.33, z)
  box(0.4, 4.7, HALF * 2 + 1.3, shell, -DEPTH - 0.4, 2.35, 0)
  box(DEPTH + 0.6, 0.3, HALF * 2 + 1.3, shell, -DEPTH / 2 - 0.1, 4.52, 0)
  // The fascia sign on the cornice.
  // Both signs share the shop's look and details (phone number, floor, year), from its seed.
  const signSpec: ShopSignSpec = {
    text: shop.sign,
    en: shop.signEn,
    color: shop.color,
    style: shop.look,
    design: shop.design,
    seed,
    palette: shop.palette,
    ground: shop.ground,
  }
  const ftex = fasciaSign({ ...signSpec, tagline: shop.tagline })
  const fasciaMat = new THREE.MeshStandardMaterial({ map: ftex, emissive: 0xffffff, emissiveMap: ftex, emissiveIntensity: 0.9, roughness: 0.4 })
  box(0.12, 0.85, HALF * 2 - 0.2, dark, 0.4, 3.55, 0)
  panel(HALF * 2 - 0.2, 0.85, fasciaMat, 0.465, 3.55, 0, 'x')
  // Rolled-up shutter at the top of the opening.
  box(0.35, 0.3, HALF * 2, std(0x6d7076, 0.5, 0.6), 0.15, FLOOR + H - 0.05, 0)
  // Awning (striped canvas) or a metal canopy.
  const aw = AWNING[kind]
  if (aw) {
    const t = stripes(aw[0], aw[1])
    t.repeat.set((HALF * 2) / 1.6, 1)
    const cloth = new THREE.MeshStandardMaterial({ map: t, roughness: 0.85, side: THREE.DoubleSide })
    // Slopes down and out from the cornice.
    const slope = new THREE.Mesh(new THREE.PlaneGeometry(1.4, HALF * 2 + 0.2), cloth)
    slope.rotation.order = 'ZXY'
    slope.rotation.set(-Math.PI / 2, 0, -0.38)
    slope.position.set(0.95, FLOOR + 2.86, 0)
    statics.push(slope)
    const valance = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2 + 0.2, 0.28), cloth)
    valance.rotation.y = Math.PI / 2
    valance.position.set(1.6, FLOOR + 2.48, 0)
    statics.push(valance)
    // Warm bulbs hanging under the awning's edge.
    const bulb = glowMat(0xffd59a, 2.2)
    for (let k = 0; k < 4; k++) {
      const z = -HALF + 0.9 + k * ((HALF * 2 - 1.8) / 3)
      box(0.01, 0.35, 0.01, dark, 1.45, FLOOR + 2.2, z)
      ball(0.06, bulb, 1.45, FLOOR + 2.0, z)
    }
  } else {
    box(1.3, 0.12, HALF * 2 + 0.4, std(0x2a2c30, 0.5, 0.5), 0.9, FLOOR + 3.0, 0)
    box(0.02, 0.03, HALF * 2, glowMat(TINT[kind], 1.2), 1.5, FLOOR + 2.93, 0)
  }
  // Glass fronts for the shops that have one.
  if (kind === 'electronics' || kind === 'netcafe' || kind === 'fitness') {
    // Slightly frosted, so lamps reflect as a soft sheen rather than a hard hotspot that blooms.
    const glass = new THREE.MeshStandardMaterial({ color: 0x9fbcd0, transparent: true, opacity: 0.14, roughness: 0.35, metalness: 0.2, depthWrite: false })
    for (const [z0, z1] of [
      [-HALF, -0.8],
      [0.8, HALF],
    ] as const) {
      panel(z1 - z0, H - 0.2, glass, -0.1, FLOOR + (H - 0.2) / 2, (z0 + z1) / 2, 'x')
    }
    box(0.08, 0.08, HALF * 2, dark, -0.1, FLOOR + H - 0.2, 0)
    for (const z of [-0.8, 0.8]) box(0.08, H - 0.2, 0.08, dark, -0.1, FLOOR + (H - 0.2) / 2, z)
    // An A-frame board on the pavement.
    const aboard = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.9, 0.6), glowMat(shop.color, 0.5))
    aboard.position.set(1.1, FLOOR + 0.45, 1.6)
    aboard.rotation.z = 0.15
    statics.push(aboard)
  }

  // The neon blade sign above the shop, standing out from the wall.
  const blade = bladeSign(signSpec)
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0x050505, map: blade.texture, emissive: 0xffffff, emissiveMap: blade.texture, emissiveIntensity: 1.4, roughness: 0.6 })
  const bw = 1.2
  const bh = bw * blade.aspect
  const metal = std(0x2a2d33, 0.55, 0.6)
  // Far enough out to clear the AC units on the wall above (they stick out about 0.55 m).
  const bladeAt = new THREE.Vector3(1.35, 5.2 + bh / 2, HALF - 0.4)
  box(bw, bh, 0.2, metal, bladeAt.x, bladeAt.y, bladeAt.z)
  panel(bw, bh, bladeMat, bladeAt.x, bladeAt.y, bladeAt.z + 0.105, '+z')
  panel(bw, bh, bladeMat, bladeAt.x, bladeAt.y, bladeAt.z - 0.105, '-z')
  // Caps along its top and bottom edges, and the steel it hangs from: two arms out from the wall
  // and a tie rod from high on the wall to the top arm's end.
  for (const dy of [-1, 1]) box(bw + 0.08, 0.07, 0.26, metal, bladeAt.x, bladeAt.y + dy * (bh / 2 + 0.035), bladeAt.z)
  for (const dy of [-1, 1]) box(0.78, 0.06, 0.06, metal, 0.375, bladeAt.y + dy * (bh / 2 - 0.35), bladeAt.z)
  const tie = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.2, 6), metal)
  tie.position.set(0.375, bladeAt.y + bh / 2 - 0.35 + 0.48, bladeAt.z)
  tie.rotation.z = Math.atan2(0.75, 0.96)
  statics.push(tie)

  // ---- merge the static parts per material --------------------------------------------------------
  const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>()
  for (const m of statics) {
    m.updateMatrix()
    const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrix)
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k)
    const list = byMat.get(m.material as THREE.Material) ?? []
    list.push(g)
    byMat.set(m.material as THREE.Material, list)
  }
  for (const [mat, geos] of byMat) {
    const merged = mergeGeometries(geos, false)
    if (merged) group.add(new THREE.Mesh(merged, mat))
  }

  if (kit) for (const m of kit.bake()) group.add(m)
  if (furnished?.visit) group.add(furnished.visit.root)
  if (furnished?.update) movers.push(furnished.update)

  // Light from inside, spilling out onto the alley.
  // Only the shops you stop at get a real light (each one costs every pixel in the scene); the
  // rest glow from their ceiling panels.
  if (shop.section) {
    const spec = furnished?.light
    const light = new THREE.PointLight(spec?.color ?? TINT[kind], spec?.intensity ?? (kind === 'arcade' || kind === 'netcafe' ? 26 : kind === 'fitness' ? 8 : 18), 11, 2)
    if (spec) light.position.set(...spec.at)
    else light.position.set(-1.6, FLOOR + 2.7, 0)
    group.add(light)
  }

  // An invisible plane over the opening, plus the signs: what a click hits (section shops only).
  let pick: THREE.Mesh | null = null
  const pickables: THREE.Object3D[] = []
  if (shop.section) {
    pick = new THREE.Mesh(
      new THREE.PlaneGeometry(HALF * 2 + 1, 4.6),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
    )
    pick.rotation.y = Math.PI / 2
    pick.position.set(0.5, FLOOR + 2.3, 0)
    group.add(pick)
    pick.userData.shop = shop.id
    pickables.push(pick)
  }

  return {
    group,
    pick,
    pickables,
    glow: bladeAt.clone(),
    visit: furnished?.visit,
    update(time) {
      for (const move of movers) move(time)
    },
  }
}
