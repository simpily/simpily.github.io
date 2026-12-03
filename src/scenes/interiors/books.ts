import * as THREE from 'three'
import { Book } from '../book'
import { G, Kit, M, S, type Region } from '../kit'
import { canvasTexture, DEPTH, FLOOR, glowMesh, H, HALF, hitBox, place, type Furnished, type Hotspot } from './shared'

/** A book's front cover, as its own texture: it comes right up to the screen, so it's sharp. */
function bookCover(paint: (x: CanvasRenderingContext2D, w: number, h: number) => void): THREE.CanvasTexture {
  const t = canvasTexture(384, 528, (x) => paint(x, 384, 528))
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
  return t
}

// ---- the bookshop -----------------------------------------------------------------------------------
// An old second-hand bookshop: dark oak bookcases floor to ceiling, packed with real books (some
// leaning, some stacked), a rolling ladder, a table of picks under green lamps with the shop cat
// asleep on it, a leather armchair in a lamp-lit corner, the till by the door, a stand of the
// owner's own works at the front, and a cart of $10 books out under the awning.

/** Old cloth and leather bindings. */
const BINDINGS = [
  '#6e231d', '#8a2f25', '#4d1a17', '#24365a', '#1c2a45', '#2e4a3a', '#3d5c3a', '#203a30',
  '#9b7a3a', '#c4ac7c', '#e0d4b6', '#4a3426', '#2a2420', '#5e3f5e', '#3f6f6a', '#a0522d',
  '#7d7d6e', '#b8954a', '#1f1f24', '#6b5a3a', '#8c3b4a', '#355e7a', '#c9b994', '#584436',
]

/** Spines for every binding, 12 to a row in two rows; `spineCell` finds one. */
const SW = 32
const SH = 160
function spines(k: Kit): Region {
  const r = k.r
  return k.atlas.draw(
    12 * SW,
    2 * SH,
    (x) => {
      BINDINGS.forEach((col, i) => {
        const x0 = (i % 12) * SW
        const y0 = Math.floor(i / 12) * SH
        x.fillStyle = col
        x.fillRect(x0, y0, SW, SH)
        // Rounded spine: darker toward both edges.
        const g = x.createLinearGradient(x0, 0, x0 + SW, 0)
        g.addColorStop(0, 'rgba(0,0,0,0.45)')
        g.addColorStop(0.3, 'rgba(255,255,255,0.08)')
        g.addColorStop(0.7, 'rgba(0,0,0,0)')
        g.addColorStop(1, 'rgba(0,0,0,0.5)')
        x.fillStyle = g
        x.fillRect(x0, y0, SW, SH)
        const light = parseInt(col.slice(1, 3), 16) > 150
        const ink = light ? 'rgba(40,28,20,0.85)' : 'rgba(232,206,140,0.9)'
        x.fillStyle = ink
        const style = i % 4
        if (style < 2) for (const y of [8, 14, 142, 148]) x.fillRect(x0 + 2, y0 + y, SW - 4, style === 0 ? 3 : 2)
        if (style === 2) {
          // A label.
          x.fillStyle = light ? '#2a2018' : '#e9dfc4'
          x.fillRect(x0 + 4, y0 + 24, SW - 8, 38)
          x.fillStyle = light ? '#e9dfc4' : '#2a2018'
          for (let n = 0; n < 4; n++) x.fillRect(x0 + 7, y0 + 30 + n * 8, 8 + r() * 10, 2)
          x.fillStyle = ink
        }
        if (style === 3) {
          // Raised ribs across a leather spine.
          for (const y of [26, 52, 78, 104, 130]) {
            x.fillStyle = 'rgba(0,0,0,0.35)'
            x.fillRect(x0, y0 + y + 2, SW, 2)
            x.fillStyle = 'rgba(255,255,255,0.18)'
            x.fillRect(x0, y0 + y, SW, 2)
          }
          x.fillStyle = ink
        }
        // The title, running down the spine, and the publisher's mark at the foot.
        const tx = x0 + 12 + r() * 4
        for (let y = 70, n = 3 + Math.floor(r() * 4); n > 0; n--) {
          const len = 5 + r() * 10
          x.fillRect(tx, y0 + y, 5, len)
          y += len + 3
        }
        x.fillRect(x0 + 12, y0 + 130, 7, 4)
      })
    },
    '#222',
  )
}
/** Binding i's spine within the sheet. */
function spineCell(sheet: Region, i: number): Region {
  const du = (sheet.u1 - sheet.u0) / 12
  const dv = (sheet.v1 - sheet.v0) / 2
  const col = i % 12
  const row = Math.floor(i / 12)
  return { u0: sheet.u0 + du * col, u1: sheet.u0 + du * (col + 1), v0: sheet.v1 - dv * (row + 1), v1: sheet.v1 - dv * row }
}

/** A cover for a book shown face out. */
function cover(k: Kit, i: number, title?: string): Region {
  const r = k.r
  const grounds = ['#e9e1cf', '#1f2a40', '#7a2a24', '#d8b45a', '#2f4a3a', '#f0ece4', '#3a3a3a', '#c86a4a', '#9fb6c4', '#4a3a5a']
  const ground = grounds[i % grounds.length]!
  const dark = ['#1f2a40', '#7a2a24', '#2f4a3a', '#3a3a3a', '#4a3a5a'].includes(ground)
  const ink = dark ? '#f2ead8' : '#1e1a16'
  const glyphs = ['夜', '雨', '城', '海', '山', '光', '風', '街', '月', '島', '燈', '路']
  return k.atlas.draw(
    80,
    116,
    (x, w, h) => {
      x.fillStyle = ground
      x.fillRect(0, 0, w, h)
      const accent = ['#e2583e', '#3d7acc', '#f2c14e', '#7cbf8a', '#e9a5a0', '#ffffff'][Math.floor(r() * 6)]!
      x.fillStyle = accent
      switch (i % 5) {
        case 0: // a sun over water
          x.beginPath()
          x.arc(w / 2, 62, 22, 0, Math.PI * 2)
          x.fill()
          x.fillStyle = ink
          for (let k2 = 0; k2 < 5; k2++) x.fillRect(14 + k2 * 4, 92 + k2 * 6, w - 28 - k2 * 8, 2)
          break
        case 1: // stripes
          for (let k2 = 0; k2 < 6; k2++) x.fillRect(0, 40 + k2 * 12, w, 5)
          break
        case 2: // mountains
          x.beginPath()
          x.moveTo(0, 110)
          x.lineTo(30, 62)
          x.lineTo(48, 84)
          x.lineTo(70, 50)
          x.lineTo(w, 110)
          x.fill()
          break
        case 3: // a window of a lit tenement
          for (let a = 0; a < 4; a++) for (let b = 0; b < 5; b++) if (r() > 0.4) x.fillRect(16 + a * 18, 38 + b * 16, 12, 10)
          break
        default: // a single big circle
          x.beginPath()
          x.arc(w / 2, 70, 34, 0, Math.PI * 2)
          x.lineWidth = 6
          x.strokeStyle = accent
          x.stroke()
      }
      x.fillStyle = ink
      x.textAlign = 'center'
      if (title) {
        x.font = '600 26px "PingFang HK", "Noto Sans TC", sans-serif'
        x.fillText(title, w / 2, 28)
      } else {
        x.font = '600 24px "PingFang HK", "Noto Sans TC", "Songti TC", serif'
        x.fillText(glyphs[i % glyphs.length]!, w / 2, 30)
      }
      x.fillRect(w / 2 - 14, h - 16, 28, 3)
    },
    ground,
  )
}

/** A book off the shelf: drawn out, opened, shut. */
const BOOK_SOUNDS: Hotspot['sounds'] = { start: 'slide', open: 'open', shut: 'shut' }

export function furnishBooks(k: Kit): Furnished {
  const r = k.r
  const oak = S(0x3a2417, 'satin')
  const oakEdge = S(0x4c3020, 'satin')
  const plinth = S(0x1e130c, 'satin')
  const brass = S(0xc4953f, 'metal')
  const paint = S(0x24342b, 'matte')
  const spineRow = spines(k)
  const spine = () => {
    const f = 0.82 + r() * 0.3
    return k.P(spineCell(spineRow, Math.floor(r() * BINDINGS.length)), new THREE.Color(f, f, f))
  }

  // ---- the room ----
  const floor = canvasTexture(512, 512, (x) => {
    // Old oak boards, each its own shade, with grain and the odd butt joint.
    for (let i = 0; i < 8; i++) {
      const y = i * 64
      x.fillStyle = ['#5e3f27', '#6a4a2e', '#563823', '#634329', '#4f3520'][i % 5]!
      x.fillRect(0, y, 512, 63)
      for (let g = 0; g < 14; g++) {
        x.strokeStyle = `rgba(${r() > 0.5 ? '0,0,0' : '255,220,170'},${0.05 + r() * 0.07})`
        x.lineWidth = 1 + r()
        x.beginPath()
        const gy = y + 4 + r() * 56
        x.moveTo(0, gy)
        for (let s = 0; s <= 512; s += 64) x.lineTo(s, gy + Math.sin(s * 0.02 + g) * 3)
        x.stroke()
      }
      x.fillStyle = 'rgba(0,0,0,0.5)'
      x.fillRect(0, y + 63, 512, 1)
      const joint = 60 + ((i * 197) % 380)
      x.fillRect(joint, y, 2, 63)
    }
  })
  floor.repeat.set(1.6, 3.4)
  k.plane(DEPTH, HALF * 2, M(new THREE.MeshStandardMaterial({ map: floor, roughness: 0.45 })), -DEPTH / 2, FLOOR + 0.004, 0, 'up')
  k.plane(HALF * 2, H, paint, -DEPTH, FLOOR + H / 2, 0, 'x')
  k.plane(DEPTH, H, paint, -DEPTH / 2, FLOOR + H / 2, -HALF, 'z')
  k.plane(DEPTH, H, paint, -DEPTH / 2, FLOOR + H / 2, HALF, '-z')
  k.plane(DEPTH, HALF * 2, S(0x231a14, 'matte'), -DEPTH / 2, FLOOR + H, 0, 'down')
  // Beams across the ceiling.
  for (const x of [-0.9, -2.1, -3.3]) k.box(0.16, 0.15, HALF * 2, oak, x, FLOOR + H - 0.075, 0)
  // Panelling on the bare stretch of wall by the till.
  k.group(-1.0, FLOOR, -HALF, 0, () => {
    k.box(1.8, 0.95, 0.03, oak, 0, 0.475, 0.015)
    for (const z of [-0.6, 0, 0.6]) k.box(0.48, 0.6, 0.02, oakEdge, z, 0.5, 0.035)
    k.box(1.84, 0.05, 0.06, oak, 0, 0.97, 0.03)
  })

  // ---- bookcases ----
  const D = 0.34
  const TOP = 2.72
  const LEVELS = [0.1, 0.53, 0.96, 1.39, 1.82, 2.25, TOP - 0.03]

  /** Fill one shelf from z0 to z1 (books stand on y, spines at x ≈ 0 facing +x). */
  const fillShelf = (z0: number, z1: number, y: number, clear: number) => {
    let z = z0
    while (z < z1 - 0.03) {
      const roll = r()
      if (roll < 0.05 && z1 - z > 0.32) {
        // A pile lying flat.
        const len = 0.17 + r() * 0.07
        let yy = y
        for (let n = 2 + Math.floor(r() * 4); n > 0; n--) {
          const t = 0.025 + r() * 0.03
          const dep = 0.13 + r() * 0.06
          k.box(dep, len, t, spine(), -0.02 - dep / 2 + (r() - 0.5) * 0.02, yy + t / 2, z + len / 2 + (r() - 0.5) * 0.015, [Math.PI / 2, 0, 0])
          yy += t
        }
        z += len + 0.02
        continue
      }
      if (roll < 0.065 && z1 - z > 0.2) {
        // A brass bookend and a little space.
        k.box(0.1, 0.13, 0.008, brass, -0.08, y + 0.065, z + 0.004)
        k.box(0.1, 0.006, 0.06, brass, -0.08, y + 0.003, z + 0.034)
        z += 0.07 + r() * 0.06
        continue
      }
      const t = 0.016 + r() * r() * 0.05
      if (z + t > z1) break
      const h = Math.min(clear - 0.025, 0.19 + r() * 0.17)
      const dep = 0.13 + r() * 0.1
      k.box(dep, h, t, spine(), -0.01 - r() * 0.025 - dep / 2, y + h / 2, z + t / 2)
      z += t + (r() < 0.12 ? 0.003 : 0)
    }
    // The last one leans into what's left.
    const gap = z1 - z
    if (gap > 0.07) {
      const h = Math.min(clear - 0.04, 0.22 + r() * 0.1)
      const t = 0.03
      const tilt = Math.min(0.5, Math.asin(Math.min(0.9, (gap - t) / h)))
      k.box(0.16, h, t, spine(), -0.1, y + (h / 2) * Math.cos(tilt) + 0.004, z + (h / 2) * Math.sin(tilt) + t / 2, [-tilt, 0, 0])
    }
  }

  /** A bookcase len long with bays about `bay` wide: in its own space it faces +x, front at x = 0.
   *  `gap` leaves room on one shelf for a book that's put in separately. */
  const bookcase = (len: number, bay = 1.0, gap?: { bay: number; level: number; z: number; half: number }) => {
    const bays = Math.max(1, Math.round(len / bay))
    const bw = len / bays
    k.box(0.02, TOP, len, oak, -D + 0.01, TOP / 2, 0)
    for (let i = 0; i <= bays; i++) k.box(D, TOP, 0.035, oak, -D / 2, TOP / 2, -len / 2 + i * bw)
    k.box(D - 0.04, 0.1, len, plinth, -D / 2 - 0.02, 0.05, 0)
    for (const y of LEVELS) {
      k.box(D, 0.026, len, oak, -D / 2, y - 0.013, 0)
      k.box(0.022, 0.045, len, oakEdge, 0.008, y - 0.02, 0)
    }
    // Crown moulding.
    k.box(D + 0.05, 0.06, len + 0.06, oak, -D / 2 + 0.025, TOP + 0.03, 0)
    k.box(D + 0.09, 0.035, len + 0.1, oakEdge, -D / 2 + 0.045, TOP + 0.078, 0)
    for (let i = 0; i < bays; i++) {
      for (let l = 0; l < LEVELS.length - 1; l++) {
        const z0 = -len / 2 + i * bw + 0.022
        const z1 = -len / 2 + (i + 1) * bw - 0.022
        const clear = LEVELS[l + 1]! - LEVELS[l]! - 0.026
        if (gap && gap.bay === i && gap.level === l) {
          fillShelf(z0, gap.z - gap.half, LEVELS[l]!, clear)
          fillShelf(gap.z + gap.half, z1, LEVELS[l]!, clear)
        } else fillShelf(z0, z1, LEVELS[l]!, clear)
      }
    }
    // The floor darkens toward the case's foot.
    k.fade(len, 0.4, 0.002, 0.003, 0, [0, 0, 1], [1, 0, 0], 0.5)
  }
  // Along the back, and down both sides (the right one stops short of the till).
  const BACK = HALF * 2 - 0.1
  k.group(-DEPTH + D, FLOOR, 0, 0, () => bookcase(BACK, 1.0))
  const leftLen = DEPTH - D - 0.45
  k.group(-DEPTH + D + leftLen / 2, FLOOR, HALF - D, Math.PI / 2, () => bookcase(leftLen, 0.95))
  const rightLen = 1.95
  k.group(-DEPTH + D + rightLen / 2, FLOOR, -HALF + D, -Math.PI / 2, () => bookcase(rightLen, 0.98))

  // Picture lights on the crown of the back case, each washing its bays with warm light.
  for (const z of [-2.6, -0.9, 0.9, 2.6]) {
    k.group(-DEPTH + D, FLOOR, z, 0, () => {
      k.box(0.12, 0.015, 0.015, brass, 0.05, TOP + 0.02, 0)
      k.cyl(0.028, 0.5, brass, 0.11, TOP + 0.0, 0, { rot: [Math.PI / 2, 0, 0], seg: 10 })
      k.box(0.012, 0.012, 0.46, G(0xffd9a0, 2.4), 0.11, TOP - 0.03, 0)
      k.pool(1.3, 1.9, 0xffc98a, 0.32, 0.012, TOP - 0.85, 0, 'x')
    })
  }

  // ---- the rolling ladder, on its brass rail along the back case ----
  k.cyl(0.014, HALF * 2 - 0.3, brass, -DEPTH + D + 0.06, FLOOR + 2.48, 0, { rot: [Math.PI / 2, 0, 0], seg: 8 })
  for (const z of [-3.2, -1.1, 1.1, 3.2]) k.box(0.06, 0.02, 0.02, brass, -DEPTH + D + 0.03, FLOOR + 2.48, z)
  {
    const top = new THREE.Vector2(-DEPTH + D + 0.07, FLOOR + 2.5)
    const foot = new THREE.Vector2(-DEPTH + D + 0.68, FLOOR)
    const len = top.distanceTo(foot)
    const tilt = Math.atan2(foot.x - top.x, top.y - foot.y)
    const mid = top.clone().add(foot).multiplyScalar(0.5)
    const lz = -1.7
    for (const dz of [-0.22, 0.22]) {
      k.box(0.05, len, 0.035, oakEdge, mid.x, mid.y, lz + dz, [0, 0, tilt])
      k.ring(0.03, 0.006, brass, top.x - 0.005, top.y - 0.01, lz + dz, [0, Math.PI / 2, 0], Math.PI, 10)
      k.cyl(0.03, 0.02, S(0x1a1a1a, 'satin'), foot.x - 0.02, FLOOR + 0.03, lz + dz, { rot: [Math.PI / 2, 0, 0], seg: 10 })
    }
    for (let i = 1; i <= 8; i++) {
      const f = i / 9
      k.cyl(0.013, 0.44, oak, foot.x + (top.x - foot.x) * f, foot.y + (top.y - foot.y) * f, lz, { rot: [Math.PI / 2, 0, 0], seg: 8 })
    }
    k.shadow(0.5, 0.7, foot.x, FLOOR + 0.002, lz, 0.35)
  }

  // ---- the rug and the table of picks ----
  const rug = k.atlas.draw(384, 240, (x, w, h) => {
    x.fillStyle = '#6b1c1a'
    x.fillRect(0, 0, w, h)
    const band = (inset: number, col: string, wid: number) => {
      x.strokeStyle = col
      x.lineWidth = wid
      x.strokeRect(inset, inset, w - inset * 2, h - inset * 2)
    }
    band(8, '#1f2a44', 14)
    band(24, '#d9c49a', 4)
    band(34, '#1f2a44', 8)
    // A border of little diamonds.
    x.fillStyle = '#d9c49a'
    for (let s = 20; s < w - 20; s += 18) {
      for (const y of [16, h - 16]) {
        x.beginPath()
        x.moveTo(s, y - 5)
        x.lineTo(s + 5, y)
        x.lineTo(s, y + 5)
        x.lineTo(s - 5, y)
        x.fill()
      }
    }
    // The field: a lattice of flowers, and the medallion.
    for (let a = 60; a < w - 50; a += 34) {
      for (let b = 60; b < h - 50; b += 34) {
        x.fillStyle = (a + b) % 68 === 0 ? '#9a3a2a' : '#4e1512'
        x.beginPath()
        x.arc(a, b, 7, 0, Math.PI * 2)
        x.fill()
        x.fillStyle = '#c9a86a'
        x.fillRect(a - 1, b - 1, 2, 2)
      }
    }
    x.fillStyle = '#1f2a44'
    x.beginPath()
    x.ellipse(w / 2, h / 2, 90, 60, 0, 0, Math.PI * 2)
    x.fill()
    x.strokeStyle = '#d9c49a'
    x.lineWidth = 3
    x.stroke()
    x.fillStyle = '#9a3a2a'
    x.beginPath()
    x.ellipse(w / 2, h / 2, 46, 28, 0, 0, Math.PI * 2)
    x.fill()
    // Worn: a little lighter where people walk.
    const g = x.createRadialGradient(w * 0.6, h / 2, 10, w * 0.6, h / 2, w * 0.5)
    g.addColorStop(0, 'rgba(255,230,200,0.12)')
    g.addColorStop(1, 'rgba(255,230,200,0)')
    x.fillStyle = g
    x.fillRect(0, 0, w, h)
  })
  k.plane(2.7, 1.75, k.P(rug), -2.1, FLOOR + 0.008, 0.3, 'up')

  const TX = -2.05
  const TZ = 0.15
  k.group(TX, FLOOR, TZ, 0, () => {
    // An old library table on turned legs.
    k.box(1.5, 0.05, 0.86, oak, 0, 0.785, 0)
    k.box(1.36, 0.1, 0.72, oakEdge, 0, 0.71, 0)
    for (const [lx, lz] of [
      [-0.66, -0.35],
      [0.66, -0.35],
      [-0.66, 0.35],
      [0.66, 0.35],
    ] as const) {
      k.lathe(
        [
          [0.0, 0],
          [0.03, 0],
          [0.035, 0.04],
          [0.025, 0.1],
          [0.032, 0.25],
          [0.042, 0.33],
          [0.03, 0.42],
          [0.024, 0.55],
          [0.035, 0.62],
          [0.035, 0.66],
          [0.0, 0.66],
        ],
        oak,
        lx,
        0,
        lz,
        10,
      )
    }
    k.shadow(1.9, 1.2, 0, 0.012, 0, 0.55)
    // Picks, face out on little brass stands.
    for (let i = 0; i < 4; i++) {
      const z = -0.3 + i * 0.2
      k.box(0.022, 0.22, 0.15, k.P(cover(k, i)), 0.38, 0.92, z, [0, 0, 0.22])
      k.box(0.05, 0.006, 0.12, brass, 0.4, 0.815, z)
    }
    // Piles, each a little skew.
    const pile = (px: number, pz: number, n: number) => {
      let y = 0.81
      for (let j = 0; j < n; j++) {
        const t = 0.03 + r() * 0.025
        const w = 0.26 + r() * 0.06
        const d = 0.18 + r() * 0.04
        const col = new THREE.Color(BINDINGS[Math.floor(r() * BINDINGS.length)]!)
        k.box(w, t, d, S(col.getHex(), 'satin'), px + (r() - 0.5) * 0.02, y + t / 2, pz + (r() - 0.5) * 0.02, [0, (r() - 0.5) * 0.25, 0])
        k.box(w - 0.012, t - 0.008, d - 0.006, S(0xe8dcc0, 'matte'), px + 0.007, y + t / 2, pz, [0, 0, 0])
        y += t
      }
      return y
    }
    pile(-0.45, -0.22, 5)
    const catOn = pile(-0.38, 0.22, 3)
    pile(0.02, 0.0, 4)
    // A tent card: the owner's picks.
    const card = k.atlas.draw(160, 88, (x, w, h) => {
      x.fillStyle = '#f2ead8'
      x.fillRect(0, 0, w, h)
      x.fillStyle = '#2a2018'
      x.textAlign = 'center'
      x.font = '600 34px "PingFang HK", "Noto Sans TC", sans-serif'
      x.fillText('店長推介', w / 2, 48)
      x.font = 'italic 22px Georgia, serif'
      x.fillText('Staff picks', w / 2, 84)
    })
    k.box(0.006, 0.1, 0.18, k.P(card), 0.2, 0.86, -0.32, [0, 0, 0.3])
    k.box(0.006, 0.1, 0.18, k.P(card), 0.15, 0.86, -0.32, [0, Math.PI, 0.3])
    // The shop cat, asleep on a pile, curled up.
    const ginger = S(0xc98a4a, 'fabric')
    const cream = S(0xf0dcc0, 'fabric')
    k.group(-0.38, catOn, 0.22, 0.6, () => {
      k.ball(0.15, ginger, 0, 0.07, 0, [1.25, 0.62, 1])
      k.ball(0.085, ginger, 0.16, 0.08, 0.06, [1, 0.9, 1.05])
      k.ball(0.05, cream, 0.21, 0.06, 0.07, [0.8, 0.7, 1])
      for (const ez of [0.02, 0.11]) k.cyl(0, 0.05, ginger, 0.16, 0.16, ez, { r2: 0.028, seg: 6 })
      k.ring(0.13, 0.025, ginger, 0.02, 0.04, -0.02, [Math.PI / 2, 0, 0.4], Math.PI * 0.9, 12)
      for (let s = 0; s < 3; s++) k.box(0.012, 0.005, 0.09, S(0x8a5a2a, 'fabric'), -0.06 + s * 0.06, 0.155, 0)
    })
  })
  // Two green enamel lamps over the table.
  for (const z of [TZ - 0.42, TZ + 0.42]) {
    k.group(TX, FLOOR + 2.15, z, 0, () => {
      k.cyl(0.004, H - 2.15 - 0.15, S(0x1a1a1a, 'satin'), 0, (H - 2.15 - 0.15) / 2 + 0.17, 0, { seg: 4 })
      k.lathe(
        [
          [0.2, 0],
          [0.175, 0.05],
          [0.12, 0.11],
          [0.06, 0.155],
          [0.03, 0.17],
          [0.0, 0.175],
        ],
        S(0x1f4a35, 'gloss'),
        0,
        0,
        0,
        18,
      )
      k.cyl(0.195, 0.004, G(0xffd8a0, 1.5), 0, 0.004, 0, { seg: 18 })
      k.ball(0.045, G(0xffe6b8, 3.2), 0, 0.0, 0)
    })
    k.pool(1.4, 1.0, 0xffc98a, 0.32, TX, FLOOR + 0.813, z, 'up')
  }
  k.pool(2.8, 2.2, 0xffb070, 0.12, TX, FLOOR + 0.012, TZ, 'up')

  // ---- the reading corner, back left ----
  k.group(-3.15, FLOOR, 2.55, 0.9, () => {
    // A leather wingback, sat in for decades.
    const leather = S(0x5a1d17, 'satin')
    const seam = S(0x3e120e, 'satin')
    k.box(0.72, 0.28, 0.8, leather, 0, 0.24, 0)
    k.box(0.62, 0.12, 0.62, leather, 0.03, 0.44, 0)
    k.box(0.16, 0.8, 0.8, leather, -0.3, 0.8, 0, [0, 0, -0.08])
    for (const s of [-1, 1]) {
      k.box(0.36, 0.42, 0.11, leather, -0.17, 0.98, s * 0.37, [0, s * 0.12, 0])
      k.box(0.6, 0.26, 0.13, leather, 0.04, 0.5, s * 0.36)
      k.cyl(0.075, 0.62, leather, 0.04, 0.66, s * 0.36, { rot: [0, 0, Math.PI / 2], seg: 12 })
    }
    k.box(0.02, 0.04, 0.6, seam, 0.33, 0.39, 0)
    for (const [lx, lz] of [
      [0.3, 0.33],
      [0.3, -0.33],
      [-0.3, 0.33],
      [-0.3, -0.33],
    ] as const) {
      k.cyl(0.025, 0.1, S(0x2a1a10, 'satin'), lx, 0.05, lz, { r2: 0.018, seg: 8 })
    }
    k.box(0.22, 0.03, 0.16, S(0x2c3e5c, 'satin'), 0.08, 0.515, 0.1, [0, 0.4, 0])
    k.shadow(1.1, 1.1, 0, 0.01, 0, 0.55)
  })
  // A floor lamp with a warm cloth shade, and a little table with tea.
  k.group(-3.6, FLOOR, 3.0, 0, () => {
    k.cyl(0.15, 0.03, brass, 0, 0.015, 0, { seg: 16 })
    k.cyl(0.012, 1.42, brass, 0, 0.73, 0, { seg: 8 })
    k.cyl(0.15, 0.26, G(0xffbf78, 1.05), 0, 1.52, 0, { r2: 0.21, seg: 18 })
    k.shadow(0.5, 0.5, 0, 0.01, 0, 0.4)
  })
  k.pool(1.8, 1.8, 0xffb070, 0.28, -3.4, FLOOR + 0.013, 2.8, 'up')
  k.pool(1.4, 1.6, 0xffb070, 0.22, -DEPTH + D + 0.013, FLOOR + 1.45, 2.95, 'x')
  k.group(-2.55, FLOOR, 3.0, 0, () => {
    k.cyl(0.22, 0.03, oak, 0, 0.56, 0, { seg: 18 })
    k.lathe(
      [
        [0.12, 0],
        [0.05, 0.03],
        [0.03, 0.2],
        [0.045, 0.35],
        [0.025, 0.5],
        [0.05, 0.545],
        [0, 0.545],
      ],
      oak,
      0,
      0,
      0,
      12,
    )
    k.cyl(0.07, 0.008, S(0xf4efe6, 'gloss'), 0.05, 0.579, 0.02, { seg: 14 })
    k.cyl(0.038, 0.05, S(0xf4efe6, 'gloss'), 0.05, 0.608, 0.02, { r2: 0.03, seg: 12 })
    k.cyl(0.034, 0.002, S(0x7a4a1a, 'gloss'), 0.05, 0.631, 0.02, { seg: 12 })
    k.ring(0.018, 0.005, S(0xf4efe6, 'gloss'), 0.094, 0.61, 0.02, [0, 0, 0], Math.PI * 2, 10)
    k.box(0.16, 0.025, 0.22, S(0x24365a, 'satin'), -0.07, 0.587, -0.05, [0, 0.5, 0])
    k.shadow(0.6, 0.6, 0, 0.01, 0, 0.45)
  })

  // ---- the till, front right ----
  k.group(-1.3, FLOOR, -2.75, 0, () => {
    // A panelled counter, its customer side facing into the shop (+z).
    k.box(1.5, 0.92, 0.55, oak, 0, 0.46, 0)
    for (const px of [-0.5, 0, 0.5]) {
      k.box(0.4, 0.6, 0.02, oakEdge, px, 0.48, 0.285)
      k.box(0.32, 0.5, 0.015, oak, px, 0.48, 0.297)
    }
    k.box(1.6, 0.05, 0.64, oakEdge, 0, 0.945, 0.02)
    k.box(1.52, 0.08, 0.5, plinth, 0, 0.04, 0.02)
    k.shadow(1.9, 0.9, 0, 0.01, 0.05, 0.55)
    // An old brass till.
    k.group(0.05, 0.97, -0.02, 0, () => {
      k.box(0.34, 0.16, 0.3, brass, 0, 0.08, 0)
      k.box(0.3, 0.1, 0.22, brass, 0, 0.18, -0.05, [-0.5, 0, 0])
      for (let a = 0; a < 5; a++) {
        for (let b = 0; b < 3; b++) {
          k.cyl(0.012, 0.03, S(0xf0e8d8, 'gloss'), -0.12 + a * 0.06, 0.2 + b * 0.025, 0.02 - b * 0.045, { seg: 8 })
        }
      }
      k.box(0.24, 0.12, 0.06, brass, 0, 0.3, -0.12)
      k.cyl(0.06, 0.24, brass, 0, 0.36, -0.12, { rot: [0, 0, Math.PI / 2], seg: 12, arc: [0, Math.PI] })
      k.box(0.16, 0.05, 0.005, G(0xfff0c8, 1.1), 0, 0.33, -0.088)
      k.cyl(0.015, 0.14, S(0x2a1a10, 'satin'), 0.2, 0.16, 0.0, { rot: [0, 0, -0.4], seg: 6 })
    })
    // A banker's lamp with a green glass shade.
    k.group(0.55, 0.97, -0.12, 0, () => {
      k.box(0.18, 0.025, 0.12, brass, 0, 0.012, 0)
      k.cyl(0.01, 0.3, brass, 0, 0.17, -0.03, { seg: 8 })
      k.cyl(0.07, 0.3, G(0x2f9a63, 1.25), 0, 0.33, 0.0, { rot: [0, 0, Math.PI / 2], seg: 14, arc: [0, Math.PI] })
      k.box(0.28, 0.006, 0.13, G(0xffe2b0, 1.6), 0, 0.33, 0.0)
    })
    k.pool(0.9, 0.7, 0xfff0c8, 0.3, 0.55, 0.973, -0.05, 'up')
    // A brass bell, a pot of pens, paper bags, a globe.
    k.lathe(
      [
        [0.05, 0],
        [0.045, 0.02],
        [0.03, 0.05],
        [0.01, 0.06],
        [0.006, 0.08],
        [0, 0.085],
      ],
      brass,
      -0.3,
      0.97,
      0.15,
      14,
    )
    k.cyl(0.035, 0.09, S(0x2c3e5c, 'gloss'), -0.42, 1.015, -0.1, { seg: 12 })
    for (let p = 0; p < 4; p++) k.cyl(0.004, 0.14, S([0x1a1a1a, 0xb3121d, 0x2a4a8a, 0xc4953f][p]!, 'gloss'), -0.42 + (p - 1.5) * 0.01, 1.08, -0.1 + (p % 2) * 0.01, { seg: 5, rot: [0.1 * (p - 1.5), 0, 0.08] })
    for (let b = 0; b < 4; b++) k.box(0.26, 0.012, 0.34, S(0xb8956a, 'matte'), 0.25, 0.976 + b * 0.013, 0.05, [0, b * 0.05, 0])
    k.group(-0.62, 0.97, 0.0, 0, () => {
      const globe = k.atlas.draw(192, 96, (x, w, h) => {
        x.fillStyle = '#3d6a86'
        x.fillRect(0, 0, w, h)
        x.fillStyle = '#d8c48e'
        for (let i = 0; i < 26; i++) {
          x.beginPath()
          x.ellipse(r() * w, 20 + r() * (h - 40), 6 + r() * 22, 4 + r() * 12, r() * 3, 0, Math.PI * 2)
          x.fill()
        }
        x.strokeStyle = 'rgba(255,255,255,0.25)'
        for (let i = 1; i < 6; i++) {
          x.beginPath()
          x.moveTo(0, (h * i) / 6)
          x.lineTo(w, (h * i) / 6)
          x.stroke()
        }
      })
      k.lathe(
        [
          [0.07, 0],
          [0.06, 0.02],
          [0.02, 0.04],
          [0.015, 0.12],
          [0, 0.12],
        ],
        oak,
        0,
        0,
        0,
        12,
      )
      k.ball(0.11, k.P(globe), 0, 0.23, 0, undefined, 18, [0.4, 0, 0])
      k.ring(0.125, 0.005, brass, 0, 0.23, 0, [0, 0, 0.4], Math.PI * 1.2, 18)
    })
  })
  // A stool behind the till.
  k.group(-1.3, FLOOR, -3.3, 0, () => {
    k.cyl(0.17, 0.04, oak, 0, 0.66, 0, { seg: 16 })
    for (let a = 0; a < 3; a++) {
      const ang = (a / 3) * Math.PI * 2
      k.box(0.03, 0.66, 0.03, oak, Math.cos(ang) * 0.12, 0.33, Math.sin(ang) * 0.12, [Math.sin(ang) * 0.12, 0, -Math.cos(ang) * 0.12])
    }
    k.ring(0.13, 0.012, oak, 0, 0.25, 0, [Math.PI / 2, 0, 0], Math.PI * 2, 16)
  })
  // The notice board and the shop clock on the panelled wall.
  const board = k.atlas.draw(320, 208, (x, w, h) => {
    x.fillStyle = '#b08856'
    x.fillRect(0, 0, w, h)
    for (let i = 0; i < 1400; i++) {
      x.fillStyle = `rgba(${r() > 0.5 ? '70,40,20' : '230,200,160'},${0.15 + r() * 0.2})`
      x.fillRect(r() * w, r() * h, 2, 2)
    }
    const note = (nx: number, ny: number, nw: number, nh: number, col: string, ang: number, draw: () => void) => {
      x.save()
      x.translate(nx, ny)
      x.rotate(ang)
      x.fillStyle = 'rgba(0,0,0,0.25)'
      x.fillRect(3, 4, nw, nh)
      x.fillStyle = col
      x.fillRect(0, 0, nw, nh)
      draw()
      x.fillStyle = ['#d23a2a', '#2a6ad2', '#e9c23a'][Math.floor(r() * 3)]!
      x.beginPath()
      x.arc(nw / 2, 8, 5, 0, Math.PI * 2)
      x.fill()
      x.restore()
    }
    note(20, 18, 120, 150, '#f4efe2', -0.05, () => {
      x.fillStyle = '#7a2a24'
      x.font = '700 26px "PingFang HK", sans-serif'
      x.fillText('讀書會', 18, 50)
      x.fillStyle = '#2a2018'
      x.font = '15px Georgia, serif'
      x.fillText('Book club', 18, 74)
      x.fillText('Thursdays, 8pm', 18, 96)
      for (let l = 0; l < 3; l++) x.fillRect(18, 112 + l * 10, 70 + r() * 20, 2)
    })
    note(160, 26, 96, 120, '#ffffff', 0.06, () => {
      x.fillStyle = '#2f3a4a'
      x.fillRect(8, 8, 80, 80)
      x.fillStyle = '#e9a55a'
      x.beginPath()
      x.arc(48, 60, 16, 0, Math.PI * 2)
      x.fill()
    })
    note(270, 20, 96, 96, '#f2e27a', -0.08, () => {
      x.fillStyle = '#2a2018'
      x.font = '700 20px "PingFang HK", sans-serif'
      x.fillText('收購', 20, 44)
      x.font = '14px Georgia, serif'
      x.fillText('We buy books', 10, 70)
    })
    note(170, 160, 170, 80, '#e9efe9', 0.03, () => {
      x.fillStyle = '#3a5a4a'
      x.font = 'italic 18px Georgia, serif'
      x.fillText('Poetry night', 14, 30)
      for (let l = 0; l < 3; l++) x.fillRect(14, 44 + l * 10, 120 + r() * 20, 2)
    })
  })
  k.box(0.94, 0.64, 0.03, oak, -1.1, FLOOR + 1.7, -HALF + 0.015)
  k.plane(0.86, 0.56, k.P(board), -1.1, FLOOR + 1.7, -HALF + 0.032, 'z')
  const clock = k.atlas.draw(96, 96, (x, w, h) => {
    x.fillStyle = '#efe6d0'
    x.fillRect(0, 0, w, h)
    x.translate(w / 2, h / 2)
    x.fillStyle = '#2a2018'
    for (let i = 0; i < 12; i++) {
      x.save()
      x.rotate((i / 12) * Math.PI * 2)
      x.fillRect(-1.5, -58, 3, i % 3 ? 7 : 12)
      x.restore()
    }
    x.lineCap = 'round'
    x.strokeStyle = '#2a2018'
    x.lineWidth = 4
    x.beginPath()
    x.moveTo(0, 0)
    x.lineTo(Math.sin(0.4) * 30, -Math.cos(0.4) * 30)
    x.stroke()
    x.lineWidth = 2.5
    x.beginPath()
    x.moveTo(0, 0)
    x.lineTo(Math.sin(4.6) * 46, -Math.cos(4.6) * 46)
    x.stroke()
  })
  k.cyl(0.16, 0.05, brass, -1.1, FLOOR + 2.4, -HALF + 0.03, { rot: [Math.PI / 2, 0, 0], seg: 20 })
  k.cyl(0.145, 0.004, k.P(clock), -1.1, FLOOR + 2.4, -HALF + 0.057, { rot: [Math.PI / 2, 0, 0], seg: 20 })

  // ---- the owner's own works, on a stand at the front left ----
  const STAND = { x: -1.05, z: 2.2, ry: 0.35 }
  k.group(STAND.x, FLOOR, STAND.z, STAND.ry, () => {
    k.box(0.04, 1.5, 0.36, oak, -0.12, 0.75, -0.44)
    k.box(0.04, 1.5, 0.36, oak, -0.12, 0.75, 0.44)
    k.box(0.02, 1.3, 0.86, oakEdge, -0.25, 0.75, 0)
    for (const [i, y] of [0.32, 0.72, 1.12].entries()) {
      k.box(0.26, 0.02, 0.86, oak, -0.12, y, 0, [0, 0, -0.2])
      k.box(0.02, 0.05, 0.86, oakEdge, 0.01, y + 0.04, 0)
      for (const [j, z] of [-0.27, 0, 0.27].entries()) {
        // The middle of the top shelf is the real book that comes off (below).
        if (i === 2 && j === 1) continue
        k.box(0.024, 0.27, 0.2, k.P(cover(k, i * 3 + j + 5)), -0.06, y + 0.145, z, [0, 0, 0.25])
      }
    }
    const plate = k.atlas.draw(288, 56, (x, w, h) => {
      x.fillStyle = '#1e130c'
      x.fillRect(0, 0, w, h)
      x.strokeStyle = '#c4953f'
      x.lineWidth = 2
      x.strokeRect(5, 5, w - 10, h - 10)
      x.fillStyle = '#e2c27a'
      x.textAlign = 'center'
      x.font = '600 18px "PingFang HK", sans-serif'
      x.fillText('自家作品 · MY OWN WORKS', w / 2, h / 2 + 7)
    })
    k.box(0.05, 0.16, 0.92, oak, -0.12, 1.55, 0)
    k.plane(0.86, 0.15, k.P(plate), -0.094, 1.55, 0, 'x')
    k.box(0.08, 0.012, 0.8, G(0xffe2b0, 1.7), -0.03, 1.46, 0)
    k.pool(1.5, 1.9, 0xffd9a0, 0.14, -0.2, 0.85, 0, 'x')
    k.shadow(0.8, 1.2, -0.1, 0.01, 0, 0.5)
  })

  // ---- odds and ends ----
  // Piles on the floor by the cases.
  for (const [px, pz, n] of [
    [-1.15, 3.0, 7],
    [-3.55, -2.85, 5],
    [-1.6, 3.05, 4],
  ] as const) {
    let y = FLOOR
    for (let j = 0; j < n; j++) {
      const t = 0.035 + r() * 0.03
      const col = BINDINGS[Math.floor(r() * BINDINGS.length)]!
      k.box(0.28 + r() * 0.06, t, 0.2 + r() * 0.04, S(new THREE.Color(col).getHex(), 'satin'), px + (r() - 0.5) * 0.03, y + t / 2, pz, [0, (r() - 0.5) * 0.4, 0])
      y += t
    }
    k.shadow(0.55, 0.45, px, FLOOR + 0.006, pz, 0.5)
  }
  // Pothos trailing off the top of the back case.
  const leaf = S(0x3f7a3a, 'satin')
  const leafDark = S(0x2c5a2a, 'satin')
  for (const pz of [-3.15, 2.3]) {
    k.group(-DEPTH + D / 2, FLOOR + TOP + 0.1, pz, 0, () => {
      k.cyl(0.11, 0.14, S(0xb5653a, 'matte'), 0, 0.07, 0, { r2: 0.085, seg: 12 })
      for (let v = 0; v < 3; v++) {
        let px = 0.05
        let py = 0.12
        let vz = (v - 1) * 0.08
        for (let s = 0; s < 9; s++) {
          k.ball(0.04, s % 2 ? leaf : leafDark, px, py, vz, [1, 0.25, 0.7], 6, [r(), r() * 3, r() * 0.5])
          px += 0.035 + r() * 0.01
          py -= s < 2 ? 0 : 0.1 + r() * 0.05
          vz += (r() - 0.5) * 0.08
        }
      }
    })
  }
  // A board hung from the front beam.
  const hanging = k.atlas.draw(320, 88, (x, w, h) => {
    x.fillStyle = '#1e2a22'
    x.fillRect(0, 0, w, h)
    x.strokeStyle = '#c4953f'
    x.lineWidth = 3
    x.strokeRect(6, 6, w - 12, h - 12)
    x.fillStyle = '#e2c27a'
    x.textAlign = 'center'
    x.font = '700 40px "PingFang HK", sans-serif'
    x.fillText('二手書', w / 2, 52)
    x.font = 'italic 22px Georgia, serif'
    x.fillText('Second-hand books', w / 2, 86)
  })
  k.group(-0.9, FLOOR + 2.42, -0.4, 0, () => {
    k.box(0.03, 0.26, 0.92, oak, 0, 0, 0)
    k.plane(0.88, 0.24, k.P(hanging), 0.016, 0, 0, 'x')
    for (const z of [-0.38, 0.38]) k.box(0.006, 0.36, 0.006, brass, 0, 0.31, z)
  })

  // ---- the $10 cart, out under the awning ----
  k.group(0.8, FLOOR, -2.35, 0, () => {
    for (const s2 of [-1, 1]) {
      k.box(0.02, 0.2, 1.05, oakEdge, s2 * 0.27, 0.6, 0)
      k.box(0.56, 0.2, 0.02, oakEdge, 0, 0.6, s2 * 0.515)
    }
    k.box(0.56, 0.02, 1.05, oak, 0, 0.5, 0)
    for (const [lx, lz] of [
      [0.22, 0.46],
      [-0.22, 0.46],
      [0.22, -0.46],
      [-0.22, -0.46],
    ] as const) {
      k.box(0.04, 0.5, 0.04, oak, lx, 0.25, lz)
    }
    for (const lz of [-0.53, 0.53]) k.cyl(0.11, 0.04, S(0x1a1a1a, 'satin'), 0, 0.11, lz, { rot: [Math.PI / 2, 0, 0], seg: 14 })
    // Spines up, packed in two rows.
    for (const row of [-0.13, 0.13]) {
      let z = -0.48
      while (z < 0.47) {
        const t = 0.02 + r() * 0.035
        const len = 0.2 + r() * 0.05
        const dep = 0.17 + r() * 0.08
        k.box(dep, len, t, spine(), row, 0.51 + dep / 2, z + t / 2, [0, 0, Math.PI / 2])
        z += t + 0.002
      }
    }
    const tag = k.atlas.draw(112, 70, (x, w, h) => {
      x.fillStyle = '#f4efe2'
      x.fillRect(0, 0, w, h)
      x.fillStyle = '#b3121d'
      x.textAlign = 'center'
      x.font = '700 34px "Helvetica Neue", sans-serif'
      x.fillText('$10', w / 2, 40)
      x.fillStyle = '#2a2018'
      x.font = '600 18px "PingFang HK", sans-serif'
      x.fillText('二手書', w / 2, 66)
    })
    k.box(0.01, 0.5, 0.01, oak, 0.2, 0.95, 0.45)
    k.plane(0.2, 0.125, k.P(tag), 0.207, 1.2, 0.45, 'x')
    k.shadow(0.9, 1.4, 0, 0.004, 0, 0.5)
  })

  // Dusk in the corners where the light doesn't reach.
  k.fade(HALF * 2, 0.6, -DEPTH + 0.01, FLOOR + H - 0.01, 0, [0, 0, 1], [0, -1, 0], 0.5)

  // ---- going in: the two shelves that glow, and the books that come off them ----
  const root = new THREE.Group()
  const hotspots: Hotspot[] = []

  // My favourites: lying on the table of picks, at its front edge, in front of the staff picks.
  {
    const FAV = { x: TX + 0.62, z: TZ + 0.3, top: FLOOR + 0.81 }
    const cover = bookCover((x, w, h) => {
      // Green cloth, a gold frame, the title stamped in gold.
      x.fillStyle = '#1f3a2c'
      x.fillRect(0, 0, w, h)
      for (let i = 0; i < 2600; i++) {
        x.fillStyle = `rgba(${r() > 0.5 ? '255,255,255' : '0,0,0'},0.05)`
        x.fillRect(r() * w, r() * h, 2, 1)
      }
      x.strokeStyle = '#d9b45a'
      x.lineWidth = 4
      x.strokeRect(22, 22, w - 44, h - 44)
      x.lineWidth = 1.5
      x.strokeRect(32, 32, w - 64, h - 64)
      x.fillStyle = '#e2c27a'
      x.textAlign = 'center'
      x.font = '700 64px "PingFang HK", "Noto Sans TC", serif'
      x.fillText('心水書', w / 2, 200)
      x.font = 'italic 30px Georgia, serif'
      x.fillText('My favourite books', w / 2, 256)
      x.beginPath()
      x.arc(w / 2, 360, 26, 0, Math.PI * 2)
      x.lineWidth = 3
      x.stroke()
      x.font = '700 26px "PingFang HK", serif'
      x.fillText('藏', w / 2, 369)
    })
    const book = new Book(0.17, 0.25, 0.05, { cover, atlas: k.atlas.texture, spine: spineCell(spineRow, 5), binding: 0x1f3a2c })
    // Propped up on a little brass rest, its cover turned to the door.
    const holder = place(root, FAV.x, FAV.top, FAV.z, Math.PI / 2 + 0.12)
    const lean = 0.9
    const head = new THREE.Vector3(0, Math.cos(lean - Math.PI / 2), Math.sin(lean - Math.PI / 2))
    const face = new THREE.Vector3(0, -Math.sin(lean - Math.PI / 2), Math.cos(lean - Math.PI / 2))
    book.root.rotation.x = lean - Math.PI / 2
    book.root.position.copy(head.multiplyScalar(book.h / 2)).addScaledVector(face, book.t / 2)
    holder.add(book.root)
    k.box(0.006, 0.16, 0.012, brass, FAV.x - 0.1, FAV.top + 0.07, FAV.z, [0, 0.12, -0.55])
    k.box(0.07, 0.006, 0.2, brass, FAV.x + 0.01, FAV.top + 0.003, FAV.z, [0, 0.12, 0])
    // The whole table top glows (and can be clicked), not just the book on it.
    const glow = glowMesh(1.5 + 0.16, 0.86 + 0.16)
    glow.rotation.x = -Math.PI / 2
    glow.position.set(TX, FAV.top + 0.004, TZ)
    const hit = hitBox(1.55, 0.4, 0.9)
    hit.position.set(TX, FAV.top + 0.2, TZ)
    const anchor = new THREE.Object3D()
    anchor.position.set(FAV.x, FAV.top + 0.34, FAV.z)
    root.add(glow, hit, anchor)
    hotspots.push({ id: 'favorites', label: 'My favourite books', hit, glow, anchor, page: 'spread', sounds: BOOK_SOUNDS, fly: { item: book, out: new THREE.Vector3(0, 0, 0.12) } })
  }

  // My own works: the stand at the front, its top middle book the one that comes off.
  {
    const stand = place(root, STAND.x, FLOOR, STAND.z, STAND.ry)
    const glow = glowMesh(1.04, 1.78)
    glow.rotation.y = Math.PI / 2
    glow.position.set(0.075, 0.84, 0)
    const hit = hitBox(0.42, 1.7, 0.96)
    hit.position.set(-0.1, 0.85, 0)
    const anchor = new THREE.Object3D()
    anchor.position.set(0, 1.86, 0)
    const lean = new THREE.Group()
    lean.position.set(-0.06, 1.12 + 0.145, 0)
    lean.rotation.z = 0.25
    const cover = bookCover((x, w, h) => {
      // Night over the city: a deep blue ground, a row of lit tenement windows, the title.
      const g = x.createLinearGradient(0, 0, 0, h)
      g.addColorStop(0, '#0d1830')
      g.addColorStop(1, '#1d2f52')
      x.fillStyle = g
      x.fillRect(0, 0, w, h)
      for (let b = 0; b < 7; b++) {
        const bx = b * 56 - 8
        const top = 300 + r() * 90
        x.fillStyle = '#0a1222'
        x.fillRect(bx, top, 52, h - top)
        for (let wy = top + 12; wy < h - 10; wy += 22) for (let wx = bx + 8; wx < bx + 46; wx += 14) if (r() > 0.45) {
          x.fillStyle = r() > 0.3 ? '#ffcf7a' : '#ff6f8a'
          x.fillRect(wx, wy, 8, 11)
        }
      }
      x.fillStyle = '#f3ead6'
      x.textAlign = 'center'
      x.font = '700 92px "PingFang HK", "Noto Sans TC", serif'
      x.fillText('夜遊', w / 2, 150)
      x.font = '500 30px "Helvetica Neue", sans-serif'
      x.fillText('N I G H T   W A N D E R', w / 2, 204)
      x.fillStyle = '#ff4d6d'
      x.fillRect(w / 2 - 30, 228, 60, 4)
    })
    const book = new Book(0.2, 0.27, 0.03, { cover, atlas: k.atlas.texture, spine: spineCell(spineRow, 3), binding: 0x0d1830 })
    // Face out, leaning back on the shelf, its spine on your left as you face the stand.
    book.root.rotation.y = Math.PI / 2
    lean.add(book.root)
    stand.add(glow, hit, anchor, lean)
    hotspots.push({ id: 'own', label: 'My own works', hit, glow, anchor, page: 'spread', sounds: BOOK_SOUNDS, fly: { item: book, out: new THREE.Vector3(0, 0.12, 0.09) } })
  }

  return {
    light: { color: 0xffd2a0, intensity: 16, at: [-2.0, FLOOR + 2.55, 0.3] },
    // In the doorway on the left: the stand to your left, the favourites on the table to your
    // right (both inside a phone's view), the back case beyond.
    visit: { eye: new THREE.Vector3(0.95, 1.65, 1.3), look: new THREE.Vector3(-3.85, 1.05, 1.5), hotspots, root },
  }
}

