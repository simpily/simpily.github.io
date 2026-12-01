import * as THREE from 'three'
import { G, GL, Kit, M, S, sub, type Look, type Region } from '../kit'
import { Phone } from '../phone'
import { canvasTexture, DEPTH, FLOOR, glowMesh, H, HALF, hitBox, place, type Furnished, type Hotspot } from './shared'

// ---- the electronics shop ---------------------------------------------------------------------------
// A Causeway Bay repair shop (電腦 · 手機 · 即日維修): cool white light, white walls, a glass front. A
// wall of screens at the back, the owner's own desk set up in the middle on a plinth like a museum
// piece, a repair bench along the right wall, a glass counter by the door, a table of demo phones,
// and cables and chargers in blister packs on slatwall.

/** The wall of screens: a sheet of pictures, 4 × 4 cells of 16:9; the TVs show cells 0..11 and
 *  change one at a time, the desk's monitor shows 12 and the laptop 13. */
const CW = 256
const CH = 144
const COLS = 4
const ROWS = 4
const DESK_CELL = 12
const LAPTOP_CELL = 13

type Paint = (x: CanvasRenderingContext2D, w: number, h: number, r: () => number) => void

/** Calm things a shop's screens show. */
const PICTURES: Paint[] = [
  // An abstract wallpaper: soft overlapping waves.
  (x, w, h) => {
    const g = x.createLinearGradient(0, 0, w, h)
    g.addColorStop(0, '#1b2a6b')
    g.addColorStop(1, '#7a3c8f')
    x.fillStyle = g
    x.fillRect(0, 0, w, h)
    for (let i = 0; i < 4; i++) {
      x.fillStyle = ['rgba(255,140,170,0.35)', 'rgba(120,200,255,0.3)', 'rgba(255,220,140,0.25)', 'rgba(255,255,255,0.15)'][i]!
      x.beginPath()
      x.moveTo(0, h * (0.45 + i * 0.12))
      for (let s = 0; s <= w; s += 8) x.lineTo(s, h * (0.45 + i * 0.12) + Math.sin(s * 0.025 + i * 1.7) * 18)
      x.lineTo(w, h)
      x.lineTo(0, h)
      x.fill()
    }
  },
  // A weather app.
  (x, w, h) => {
    const g = x.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, '#2f7fd8')
    g.addColorStop(1, '#8cc8f2')
    x.fillStyle = g
    x.fillRect(0, 0, w, h)
    x.fillStyle = '#ffd34d'
    x.beginPath()
    x.arc(58, 52, 22, 0, Math.PI * 2)
    x.fill()
    x.fillStyle = 'rgba(255,255,255,0.9)'
    x.beginPath()
    x.ellipse(76, 66, 26, 13, 0, 0, Math.PI * 2)
    x.ellipse(92, 60, 16, 12, 0, 0, Math.PI * 2)
    x.fill()
    x.fillStyle = '#fff'
    x.font = '200 54px "Helvetica Neue", sans-serif'
    x.fillText('23°', 132, 74)
    x.font = '600 13px "PingFang HK", sans-serif'
    x.fillText('香港 · 間中有雨', 136, 96)
    x.fillStyle = 'rgba(255,255,255,0.22)'
    x.fillRect(16, 108, w - 32, 26)
    x.fillStyle = '#fff'
    x.font = '500 11px "Helvetica Neue", sans-serif'
    ;['一', '二', '三', '四', '五'].forEach((d, i) => x.fillText(`${d} ${24 + (i % 3)}°`, 26 + i * 45, 125))
  },
  // A clock, at the real time it was drawn.
  (x, w, h) => {
    x.fillStyle = '#0b0d12'
    x.fillRect(0, 0, w, h)
    const now = new Date()
    const t = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
    x.fillStyle = '#f2f4f7'
    x.textAlign = 'center'
    x.font = '200 66px "Helvetica Neue", sans-serif'
    x.fillText(t, w / 2, 86)
    x.font = '500 13px "PingFang HK", sans-serif'
    x.fillStyle = 'rgba(242,244,247,0.6)'
    x.fillText(`${now.getMonth() + 1}月${now.getDate()}日 · 星期${'日一二三四五六'[now.getDay()]}`, w / 2, 112)
    x.textAlign = 'left'
  },
  // A test card.
  (x, w, h) => {
    const bars = ['#c0c0c0', '#c0c000', '#00c0c0', '#00c000', '#c000c0', '#c00000', '#0000c0']
    bars.forEach((c, i) => {
      x.fillStyle = c
      x.fillRect((i * w) / 7, 0, w / 7 + 1, h * 0.68)
    })
    const low = ['#0000c0', '#131313', '#c000c0', '#131313', '#00c0c0', '#131313', '#c0c0c0']
    low.forEach((c, i) => {
      x.fillStyle = c
      x.fillRect((i * w) / 7, h * 0.68, w / 7 + 1, h * 0.08)
    })
    x.fillStyle = '#101010'
    x.fillRect(0, h * 0.76, w, h * 0.24)
    x.fillStyle = '#fff'
    x.fillRect(w * 0.18, h * 0.8, w * 0.2, h * 0.16)
  },
  // The harbour at night.
  (x, w, h, r) => {
    const g = x.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, '#0a1430')
    g.addColorStop(0.6, '#24305e')
    g.addColorStop(1, '#0a0f1e')
    x.fillStyle = g
    x.fillRect(0, 0, w, h)
    for (let b = 0; b < 16; b++) {
      const bx = b * 17 - 4
      const top = 40 + r() * 50
      x.fillStyle = '#070b18'
      x.fillRect(bx, top, 15, 100 - top)
      x.fillStyle = 'rgba(255,214,140,0.8)'
      for (let wy = top + 4; wy < 98; wy += 6) for (let wx = bx + 2; wx < bx + 13; wx += 4) if (r() > 0.55) x.fillRect(wx, wy, 2, 3)
    }
    // The lights in the water.
    for (let i = 0; i < 40; i++) {
      x.fillStyle = `rgba(255,${180 + r() * 60},120,${0.2 + r() * 0.3})`
      x.fillRect(r() * w, 104 + r() * 36, 6 + r() * 14, 1.5)
    }
  },
  // Lion Rock at dusk.
  (x, w, h) => {
    const g = x.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, '#f6a35c')
    g.addColorStop(0.55, '#f1c98a')
    g.addColorStop(1, '#5c6f8a')
    x.fillStyle = g
    x.fillRect(0, 0, w, h)
    x.fillStyle = '#3a4560'
    x.beginPath()
    x.moveTo(0, h)
    x.lineTo(0, 98)
    x.lineTo(60, 80)
    x.lineTo(110, 58)
    x.lineTo(128, 50)
    x.lineTo(146, 54)
    x.lineTo(160, 70)
    x.lineTo(220, 86)
    x.lineTo(w, 92)
    x.lineTo(w, h)
    x.fill()
    x.fillStyle = '#28304a'
    x.fillRect(0, 118, w, 26)
  },
  // A music visualiser.
  (x, w, h, r) => {
    x.fillStyle = '#120a24'
    x.fillRect(0, 0, w, h)
    for (let i = 0; i < 32; i++) {
      const bh = 10 + Math.abs(Math.sin(i * 0.55)) * 70 + r() * 30
      x.fillStyle = `hsl(${260 + i * 3}, 80%, ${55 + (i % 4) * 5}%)`
      x.fillRect(8 + i * 7.6, h - 14 - bh, 5, bh)
    }
  },
  // The sea at sunset.
  (x, w, h) => {
    const g = x.createLinearGradient(0, 0, 0, h * 0.6)
    g.addColorStop(0, '#2b3f78')
    g.addColorStop(1, '#ff9a62')
    x.fillStyle = g
    x.fillRect(0, 0, w, h * 0.6)
    x.fillStyle = '#ffd58a'
    x.beginPath()
    x.arc(w / 2, h * 0.6, 20, Math.PI, 0)
    x.fill()
    const s = x.createLinearGradient(0, h * 0.6, 0, h)
    s.addColorStop(0, '#d9764e')
    s.addColorStop(1, '#1c2648')
    x.fillStyle = s
    x.fillRect(0, h * 0.6, w, h * 0.4)
    x.fillStyle = 'rgba(255,220,150,0.6)'
    for (let i = 0; i < 8; i++) x.fillRect(w / 2 - 22 + i * 2, h * 0.64 + i * 6, 44 - i * 4, 2)
  },
  // An aurora.
  (x, w, h) => {
    x.fillStyle = '#04101c'
    x.fillRect(0, 0, w, h)
    for (let i = 0; i < 3; i++) {
      const g = x.createLinearGradient(0, 20, 0, 110)
      g.addColorStop(0, 'rgba(80,255,170,0)')
      g.addColorStop(0.5, `rgba(${80 + i * 40},255,${170 - i * 30},0.45)`)
      g.addColorStop(1, 'rgba(80,255,170,0)')
      x.fillStyle = g
      x.beginPath()
      x.moveTo(0, 60 + i * 10)
      for (let s = 0; s <= w; s += 8) x.lineTo(s, 40 + i * 12 + Math.sin(s * 0.03 + i) * 16)
      x.lineTo(w, 120)
      x.lineTo(0, 120)
      x.fill()
    }
    x.fillStyle = '#020608'
    x.fillRect(0, 122, w, 22)
  },
  // A new phone, on sale.
  (x, w, h) => {
    x.fillStyle = '#f2f2f4'
    x.fillRect(0, 0, w, h)
    x.fillStyle = '#1b1c20'
    x.beginPath()
    x.roundRect(152, 18, 54, 112, 10)
    x.fill()
    const g = x.createLinearGradient(156, 22, 202, 126)
    g.addColorStop(0, '#ff7a59')
    g.addColorStop(1, '#6a5cff')
    x.fillStyle = g
    x.beginPath()
    x.roundRect(156, 22, 46, 104, 7)
    x.fill()
    x.fillStyle = '#1b1c20'
    x.font = '700 24px "Helvetica Neue", sans-serif'
    x.fillText('NEW', 20, 54)
    x.font = '500 13px "PingFang HK", sans-serif'
    x.fillText('全新登場', 20, 76)
    x.fillStyle = '#e0352b'
    x.font = '700 20px "Helvetica Neue", sans-serif'
    x.fillText('$6,999', 20, 112)
  },
  // A map, with a route.
  (x, w, h, r) => {
    x.fillStyle = '#eae6df'
    x.fillRect(0, 0, w, h)
    x.fillStyle = '#a9d3ef'
    x.fillRect(0, 96, w, 48)
    x.fillStyle = '#cfe6c4'
    x.fillRect(170, 10, 70, 50)
    x.strokeStyle = '#fff'
    x.lineWidth = 5
    for (let i = 0; i < 6; i++) {
      x.beginPath()
      x.moveTo(r() * w, 0)
      x.lineTo(r() * w, 96)
      x.stroke()
      x.beginPath()
      x.moveTo(0, 10 + i * 16)
      x.lineTo(w, 14 + i * 15)
      x.stroke()
    }
    x.strokeStyle = '#2f7fd8'
    x.lineWidth = 4
    x.beginPath()
    x.moveTo(30, 80)
    x.lineTo(90, 60)
    x.lineTo(140, 66)
    x.lineTo(196, 30)
    x.stroke()
    x.fillStyle = '#e0352b'
    x.beginPath()
    x.arc(196, 30, 6, 0, Math.PI * 2)
    x.fill()
  },
  // A football pitch from above, a match on.
  (x, w, h, r) => {
    for (let i = 0; i < 8; i++) {
      x.fillStyle = i % 2 ? '#3f8f3a' : '#47a042'
      x.fillRect((i * w) / 8, 0, w / 8 + 1, h)
    }
    x.strokeStyle = 'rgba(255,255,255,0.8)'
    x.lineWidth = 2
    x.strokeRect(10, 10, w - 20, h - 20)
    x.beginPath()
    x.moveTo(w / 2, 10)
    x.lineTo(w / 2, h - 10)
    x.stroke()
    x.beginPath()
    x.arc(w / 2, h / 2, 20, 0, Math.PI * 2)
    x.stroke()
    for (let i = 0; i < 14; i++) {
      x.fillStyle = i < 7 ? '#e0352b' : '#f2f2f2'
      x.beginPath()
      x.arc(30 + r() * (w - 60), 24 + r() * (h - 48), 3, 0, Math.PI * 2)
      x.fill()
    }
  },
  // A code editor.
  (x, w, h, r) => {
    x.fillStyle = '#1e1f26'
    x.fillRect(0, 0, w, h)
    x.fillStyle = '#16171c'
    x.fillRect(0, 0, 34, h)
    const cols = ['#c792ea', '#82aaff', '#c3e88d', '#f78c6c', '#89ddff', '#d6deeb']
    for (let l = 0; l < 13; l++) {
      let cx = 42 + (l % 4 === 0 ? 0 : 12 * (1 + (l % 3)))
      for (let s = 0; s < 1 + Math.floor(r() * 4); s++) {
        const len = 12 + r() * 40
        x.fillStyle = cols[Math.floor(r() * cols.length)]!
        x.fillRect(cx, 8 + l * 10, len, 4)
        cx += len + 6
      }
      x.fillStyle = '#4a4c58'
      x.fillRect(12, 8 + l * 10, 12, 4)
    }
  },
  // An aquarium.
  (x, w, h, r) => {
    const g = x.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, '#2fa6c7')
    g.addColorStop(1, '#0c3c5c')
    x.fillStyle = g
    x.fillRect(0, 0, w, h)
    x.fillStyle = '#c9b07a'
    x.fillRect(0, h - 16, w, 16)
    for (let i = 0; i < 9; i++) {
      x.fillStyle = ['#ff8a3d', '#ffd24d', '#ff5e7e', '#7de0ff'][i % 4]!
      const fx = r() * w
      const fy = 20 + r() * 90
      x.beginPath()
      x.ellipse(fx, fy, 8, 4, 0, 0, Math.PI * 2)
      x.fill()
      x.beginPath()
      x.moveTo(fx - 7, fy)
      x.lineTo(fx - 13, fy - 4)
      x.lineTo(fx - 13, fy + 4)
      x.fill()
    }
    x.strokeStyle = '#2f8f4a'
    x.lineWidth = 3
    for (let i = 0; i < 6; i++) {
      x.beginPath()
      const sx = 20 + i * 44
      x.moveTo(sx, h - 14)
      x.quadraticCurveTo(sx + 10, h - 50, sx - 4, h - 80 + r() * 20)
      x.stroke()
    }
  },
]

/** The desk's own desktop: a soft wallpaper, a menu bar, a dock. */
const DESKTOP: Paint = (x, w, h) => {
  const g = x.createLinearGradient(0, 0, w, h)
  g.addColorStop(0, '#16324a')
  g.addColorStop(0.55, '#2f5f6f')
  g.addColorStop(1, '#d99a6c')
  x.fillStyle = g
  x.fillRect(0, 0, w, h)
  // Hills under a low sun.
  x.fillStyle = 'rgba(255,226,170,0.85)'
  x.beginPath()
  x.arc(176, 86, 14, 0, Math.PI * 2)
  x.fill()
  x.fillStyle = 'rgba(12,30,46,0.7)'
  x.beginPath()
  x.moveTo(0, h)
  x.lineTo(0, 100)
  x.quadraticCurveTo(70, 78, 140, 102)
  x.quadraticCurveTo(200, 90, w, 108)
  x.lineTo(w, h)
  x.fill()
  x.fillStyle = 'rgba(10,14,20,0.55)'
  x.fillRect(0, 0, w, 7)
  x.fillStyle = 'rgba(255,255,255,0.25)'
  x.beginPath()
  x.roundRect(66, h - 17, 124, 13, 4)
  x.fill()
  ;['#ff6159', '#3d9cf5', '#62d26f', '#ffbd2e', '#b06bff', '#ececec'].forEach((c, i) => {
    x.fillStyle = c
    x.beginPath()
    x.roundRect(72 + i * 19.5, h - 15, 9, 9, 2)
    x.fill()
  })
}

function screenSheet(r: () => number): { tex: THREE.CanvasTexture; cell: (i: number) => Region; paint: (i: number, p: Paint) => void } {
  const c = document.createElement('canvas')
  c.width = CW * COLS
  c.height = CH * ROWS
  const x = c.getContext('2d')!
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  const paint = (i: number, p: Paint) => {
    const x0 = (i % COLS) * CW
    const y0 = Math.floor(i / COLS) * CH
    x.save()
    x.translate(x0, y0)
    x.beginPath()
    x.rect(0, 0, CW, CH)
    x.clip()
    p(x, CW, CH, r)
    x.restore()
    tex.needsUpdate = true
  }
  // Inset by a pixel so neighbouring pictures don't bleed in at the edges.
  const cell = (i: number): Region => {
    const x0 = (i % COLS) * CW
    const y0 = Math.floor(i / COLS) * CH
    return { u0: (x0 + 1) / c.width, u1: (x0 + CW - 1) / c.width, v0: 1 - (y0 + CH - 1) / c.height, v1: 1 - (y0 + 1) / c.height }
  }
  return { tex, cell, paint }
}

export function furnishElectronics(k: Kit): Furnished {
  const r = k.r

  // ---- looks ----
  const wall = S(0xe3e6e9, 'matte')
  // Painted dark, as most shops here are: a pale one right over the room's light blows out and
  // blooms over everything on a wide (phone) view.
  const ceiling = S(0x34373c, 'matte')
  const black = S(0x18191c, 'satin')
  const charcoal = S(0x2b2e33, 'satin')
  const white = S(0xf1f2f3, 'satin')
  const alu = S(0xc3c8ce, 'metal')
  const chrome = S(0xd8dde2, 'chrome')
  const steel = S(0x8d939a, 'metal')
  const walnut = S(0x5b3a24, 'satin')
  const walnutEdge = S(0x4a2e1c, 'satin')
  const cool = (i: number) => G(0xf4f8ff, i)
  // Lit print: signs, small displays and phone screens, from the room's atlas, unlit.
  const litMat = new THREE.MeshBasicMaterial({ map: k.atlas.texture, vertexColors: true })
  const lit = (region: Region, i = 1): Look => ({ mat: litMat, c: new THREE.Color(i, i, i), r: region })

  const sheet = screenSheet(r)
  const screensMat = new THREE.MeshBasicMaterial({ map: sheet.tex, color: new THREE.Color(1.05, 1.05, 1.05) })
  const onScreen = (i: number): Look => ({ mat: screensMat, r: sheet.cell(i) })
  // Shuffle the pictures; the wall starts with the first twelve.
  const order = PICTURES.map((_, i) => i).sort(() => r() - 0.5)
  for (let i = 0; i < 12; i++) sheet.paint(i, PICTURES[order[i % order.length]!]!)
  sheet.paint(DESK_CELL, DESKTOP)
  sheet.paint(LAPTOP_CELL, PICTURES[12]!)

  // ---- the room ----
  const floor = canvasTexture(512, 512, (x) => {
    // Big polished porcelain tiles, each a shade off the next, with fine grout.
    for (let a = 0; a < 4; a++) {
      for (let b = 0; b < 4; b++) {
        const v = 184 + Math.floor(r() * 10)
        x.fillStyle = `rgb(${v},${v + 2},${v + 4})`
        x.fillRect(a * 128, b * 128, 128, 128)
        for (let i = 0; i < 60; i++) {
          x.fillStyle = `rgba(${r() > 0.5 ? '255,255,255' : '90,95,100'},${0.04 + r() * 0.05})`
          x.fillRect(a * 128 + r() * 128, b * 128 + r() * 128, 2 + r() * 6, 1 + r() * 2)
        }
      }
    }
    x.fillStyle = '#8e9398'
    for (let i = 0; i <= 4; i++) {
      x.fillRect(i * 128 - 1, 0, 2, 512)
      x.fillRect(0, i * 128 - 1, 512, 2)
    }
  })
  floor.repeat.set(DEPTH / 2.4, (HALF * 2) / 2.4)
  k.plane(DEPTH, HALF * 2, M(new THREE.MeshStandardMaterial({ map: floor, roughness: 0.22, metalness: 0.05 })), -DEPTH / 2, FLOOR + 0.004, 0, 'up')
  k.plane(HALF * 2, H, wall, -DEPTH, FLOOR + H / 2, 0, 'x')
  k.plane(DEPTH, H, wall, -DEPTH / 2, FLOOR + H / 2, -HALF, 'z')
  k.plane(DEPTH, H, wall, -DEPTH / 2, FLOOR + H / 2, HALF, '-z')
  k.plane(DEPTH, HALF * 2, ceiling, -DEPTH / 2, FLOOR + H, 0, 'down')
  // Skirting, and a shadow gap where the walls meet the ceiling.
  const skirt = S(0x3a3d42, 'satin')
  k.box(0.02, 0.08, HALF * 2, skirt, -DEPTH + 0.01, FLOOR + 0.04, 0)
  for (const s of [-1, 1]) k.box(DEPTH, 0.08, 0.02, skirt, -DEPTH / 2, FLOOR + 0.04, s * (HALF - 0.01))
  // LED panels in the ceiling, clear of the track over the desk. Kept under the bloom threshold:
  // seen edge-on from the lane, a dozen of them glared into one blot over the door.
  for (const x of [-0.9, -2.1, -3.3]) {
    for (const z of [-2.6, -1.35, 1.6, 2.8]) {
      k.box(0.64, 0.02, 0.64, alu, x, FLOOR + H - 0.01, z)
      k.box(0.58, 0.01, 0.58, cool(1.22), x, FLOOR + H - 0.021, z)
    }
  }
  // A security camera in the corner.
  k.group(-0.4, FLOOR + H, -HALF + 0.4, 0, () => {
    k.cyl(0.07, 0.03, white, 0, -0.015, 0, { seg: 16 })
    k.ball(0.055, S(0x1a1b1e, 'gloss'), 0, -0.03, 0, [1, 0.8, 1], 14)
  })
  // Corners where the light doesn't quite reach.
  k.fade(HALF * 2, 0.5, -DEPTH + 0.01, FLOOR + H - 0.01, 0, [0, 0, 1], [0, -1, 0], 0.25)
  k.fade(HALF * 2, 0.35, -DEPTH + 0.01, FLOOR + 0.006, 0, [0, 0, 1], [1, 0, 0], 0.3)

  // ---- the wall of screens, along the back ----
  // In its own space: x runs to your right as you face the wall, z comes out of it.
  const tags = k.atlas.draw(8 * 48, 30, (x, _w, h) => {
    const prices = ['$3,280', '$1,990', '$5,480', '$2,490', '$899', '$4,280', '$1,290', '$7,980']
    prices.forEach((p, i) => {
      x.fillStyle = '#fbfbf8'
      x.fillRect(i * 48 + 1, 0, 46, h)
      x.fillStyle = '#e0352b'
      x.fillRect(i * 48 + 1, 0, 46, 8)
      x.fillStyle = '#1b1c20'
      x.font = '700 13px "Helvetica Neue", sans-serif'
      x.textAlign = 'center'
      x.fillText(p, i * 48 + 24, 24)
    })
  })
  k.group(-DEPTH, FLOOR, 0, Math.PI / 2, () => {
    const X0 = -3.42
    const X1 = 2.78
    const D = 0.4
    const SHELVES = [0.55, 1.28, 2.01, 2.74]
    const BAYS = [X0, -1.35, 0.72, X1]
    k.box(X1 - X0, 2.76, 0.02, S(0x26282c, 'satin'), (X0 + X1) / 2, 1.38, 0.01)
    for (const bx of BAYS) k.box(0.035, 2.78, D, black, bx, 1.39, D / 2)
    for (const y of SHELVES) k.box(X1 - X0 + 0.035, 0.03, D, black, (X0 + X1) / 2, y, D / 2)
    // A closed plinth under the first shelf, with a lit kick.
    k.box(X1 - X0, 0.5, 0.02, charcoal, (X0 + X1) / 2, 0.29, D - 0.01)
    k.box(X1 - X0, 0.012, 0.01, cool(1.2), (X0 + X1) / 2, 0.035, D - 0.02)

    let cellN = 0
    let tagN = 0
    /** A TV or monitor standing on a shelf: w × h of picture, centred at x. */
    const screen = (x: number, shelf: number, w: number, h: number, feet: 'tv' | 'stand') => {
      const y0 = SHELVES[shelf]! + 0.015
      const lift = feet === 'tv' ? 0.05 : 0.11
      const cy = y0 + lift + h / 2 + 0.012
      const z = D / 2 + 0.02
      k.box(w + 0.024, h + 0.024, 0.04, black, x, cy, z - 0.02)
      k.box(w * 0.7, h * 0.6, 0.04, S(0x111214, 'satin'), x, cy, z - 0.06)
      k.plane(w, h, onScreen(cellN++ % 12), x, cy, z + 0.0005, 'z')
      if (feet === 'tv') {
        for (const s of [-1, 1]) {
          k.box(0.025, lift, 0.03, black, x + s * w * 0.38, y0 + lift / 2, z - 0.01, [0.25, 0, 0])
          k.box(0.03, 0.008, 0.16, black, x + s * w * 0.38, y0 + 0.004, z - 0.02)
        }
      } else {
        k.box(0.04, lift + h * 0.3, 0.02, charcoal, x, y0 + (lift + h * 0.3) / 2, z - 0.06)
        k.box(0.2, 0.01, 0.16, charcoal, x, y0 + 0.005, z - 0.04)
      }
      // Its price, on the shelf edge.
      k.box(0.07, 0.04, 0.003, k.P(sub(tags, tagN++ % 8, 8)), x, y0 - 0.032, D + 0.002, [-0.15, 0, 0])
      k.pool(w * 1.4, 0.3, 0xbfd8ff, 0.18, x, y0 + 0.003, z + 0.02, 'up')
    }
    // Bay by bay, shelf by shelf: big TVs and small monitors, never the same twice in a row.
    const bay = (i: number) => (BAYS[i]! + BAYS[i + 1]!) / 2
    screen(bay(0), 0, 1.1, 0.62, 'tv')
    screen(bay(1) - 0.5, 0, 0.6, 0.34, 'stand')
    screen(bay(1) + 0.5, 0, 0.6, 0.34, 'stand')
    screen(bay(2) - 0.22, 0, 0.95, 0.54, 'tv')
    screen(bay(2) + 0.76, 0, 0.34, 0.22, 'stand')
    screen(bay(0) - 0.5, 1, 0.53, 0.3, 'stand')
    screen(bay(0) + 0.5, 1, 0.53, 0.3, 'stand')
    screen(bay(1), 1, 1.1, 0.62, 'tv')
    screen(bay(2), 1, 0.82, 0.35, 'stand')
    screen(bay(0), 2, 0.95, 0.54, 'tv')
    screen(bay(1), 2, 0.6, 0.34, 'stand')
    screen(bay(2), 2, 1.1, 0.62, 'tv')
    // A light along the top, washing down the wall.
    k.box(X1 - X0, 0.012, 0.02, cool(1.3), (X0 + X1) / 2, 2.775, D - 0.03)
    k.pool(X1 - X0, 0.9, 0xdce8ff, 0.16, (X0 + X1) / 2, 2.3, 0.025, 'z')
  })

  // ---- the showcase desk, in the middle on a plinth ----
  // In its own space: the front (where you'd sit) is +z, your right as you sit is +x.
  const DESK = { x: -2.5, z: -0.6, ry: Math.PI / 2 }
  const P0 = 0.08
  const TOP = P0 + 0.73
  const MON = { y: TOP + 0.37, z: -0.4, w: 0.71, h: 0.4, x: -0.06 }
  k.group(DESK.x, FLOOR, DESK.z, DESK.ry, () => {
    // The plinth: white, floating on a lit shadow gap.
    k.box(2.4, P0 - 0.02, 2.0, white, 0, 0.02 + (P0 - 0.02) / 2, 0)
    k.box(2.34, 0.02, 1.94, S(0x1a1b1e, 'matte'), 0, 0.01, 0)
    k.box(2.36, 0.006, 1.96, cool(1.3), 0, 0.014, 0)
    k.shadow(2.8, 2.4, 0, -0.012, 0, 0.35)

    // The desk: a walnut top on black steel legs.
    const dz = -0.2
    k.box(1.8, 0.03, 0.75, walnut, 0, TOP - 0.015, dz)
    k.box(1.8, 0.03, 0.004, walnutEdge, 0, TOP - 0.015, dz + 0.377)
    for (const sx of [-0.82, 0.82]) {
      for (const sz of [dz - 0.3, dz + 0.3]) k.box(0.05, TOP - P0 - 0.03, 0.05, black, sx, P0 + (TOP - P0 - 0.03) / 2, sz)
      k.box(0.05, 0.03, 0.68, black, sx, TOP - 0.045, dz)
      k.box(0.06, 0.02, 0.7, black, sx, P0 + 0.01, dz)
    }
    k.box(1.6, 0.05, 0.03, black, 0, TOP - 0.06, dz - 0.3)
    // The cable tray under the back edge.
    k.box(1.1, 0.06, 0.12, charcoal, 0, TOP - 0.1, dz - 0.27)
    k.shadow(2.0, 0.95, 0, P0 + 0.003, dz, 0.4)

    // The desk mat, the keyboard, the mouse.
    k.box(0.92, 0.004, 0.4, S(0x3a3d42, 'fabric'), 0.0, TOP + 0.002, 0.0)
    const kbX = -0.08
    const kbZ = 0.03
    k.box(0.33, 0.022, 0.125, S(0x26292e, 'satin'), kbX, TOP + 0.015, kbZ, [0.06, 0, 0])
    const cream = S(0xe9e4d8, 'satin')
    const grey = S(0x8a8f96, 'satin')
    const orange = S(0xe8662e, 'satin')
    const rows = [
      Array(15).fill(1),
      [...Array(13).fill(1), 2],
      [1.5, ...Array(12).fill(1), 1.5],
      [1.75, ...Array(11).fill(1), 2.25],
      [2.25, ...Array(10).fill(1), 2.75],
      [1.25, 1.25, 1.25, 6.25, 1.25, 1.25, 1.25, 1.25],
    ] as number[][]
    const u = 0.32 / 15
    rows.forEach((row, ri) => {
      let x = kbX - 0.16
      const z = kbZ - 0.05 + ri * 0.019
      row.forEach((wu, ci) => {
        const mod = wu > 1 || ri === 0
        const look = (ri === 0 && ci === 0) || (ri === 3 && ci === row.length - 1) ? orange : mod && wu !== 6.25 ? grey : cream
        k.box(wu * u - 0.003, 0.009, 0.016, look, x + (wu * u) / 2, TOP + 0.029 + ri * 0.0012, z, [0.06, 0, 0])
        x += wu * u
      })
    })
    k.ball(0.03, S(0x1f2125, 'satin'), 0.21, TOP + 0.012, 0.05, [0.72, 0.42, 1.15], 14)
    // A coffee mug.
    k.cyl(0.04, 0.095, S(0xf2efe8, 'gloss'), -0.42, TOP + 0.048, 0.06, { seg: 14 })
    k.cyl(0.036, 0.002, S(0x4a2c1a, 'gloss'), -0.42, TOP + 0.09, 0.06, { seg: 14 })
    k.ring(0.025, 0.007, S(0xf2efe8, 'gloss'), -0.465, TOP + 0.05, 0.06, [0, Math.PI / 2, 0], Math.PI * 2, 10)

    // The monitor, on an arm clamped to the back edge, and the light bar on top of it.
    k.box(MON.w + 0.024, MON.h + 0.024, 0.035, black, MON.x, MON.y, MON.z - 0.018)
    k.box(0.36, 0.22, 0.03, S(0x111214, 'satin'), MON.x, MON.y, MON.z - 0.05)
    k.plane(MON.w, MON.h, onScreen(DESK_CELL), MON.x, MON.y, MON.z + 0.0005, 'z')
    k.cyl(0.018, 0.5, steel, MON.x, TOP + 0.25, dz - 0.34, { seg: 10 })
    k.box(0.05, 0.035, 0.1, steel, MON.x, MON.y - 0.02, MON.z - 0.09)
    k.box(0.08, 0.04, 0.06, steel, MON.x, TOP + 0.02, dz - 0.36)
    k.cyl(0.012, 0.46, S(0x2b2e33, 'metal'), MON.x, MON.y + MON.h / 2 + 0.03, MON.z - 0.01, { rot: [0, 0, Math.PI / 2], seg: 10 })
    k.box(0.42, 0.004, 0.012, G(0xfff2dc, 1.8), MON.x, MON.y + MON.h / 2 + 0.018, MON.z + 0.004)
    k.pool(1.0, 0.55, 0xfff0d8, 0.28, MON.x, TOP + 0.004, -0.02, 'up')

    // Speakers either side.
    for (const sx of [MON.x - 0.5, MON.x + 0.5]) {
      k.box(0.12, 0.2, 0.15, S(0xe9e7e2, 'satin'), sx, TOP + 0.11, -0.4)
      k.ring(0.035, 0.006, S(0x2b2e33, 'satin'), sx, TOP + 0.08, -0.324, [0, 0, 0], Math.PI * 2, 16)
      k.cyl(0.033, 0.006, S(0x3a3d42, 'satin'), sx, TOP + 0.08, -0.326, { rot: [Math.PI / 2, 0, 0], seg: 16 })
      k.cyl(0.014, 0.006, S(0x2b2e33, 'satin'), sx, TOP + 0.165, -0.326, { rot: [Math.PI / 2, 0, 0], seg: 12 })
      for (const fx of [-0.04, 0.04]) k.cyl(0.012, 0.01, S(0x222222, 'matte'), sx + fx, TOP + 0.005, -0.4, { seg: 8 })
    }

    // Headphones on a stand, on the left.
    k.group(-0.78, TOP, -0.3, 0.4, () => {
      k.cyl(0.055, 0.012, black, 0, 0.006, 0, { seg: 16 })
      k.cyl(0.008, 0.28, chrome, 0, 0.15, 0, { seg: 8 })
      k.box(0.07, 0.02, 0.03, black, 0, 0.29, 0)
      k.ring(0.085, 0.012, S(0x2b2e33, 'satin'), 0, 0.22, 0, [0, 0, 0], Math.PI, 14)
      for (const s of [-1, 1]) {
        k.cyl(0.042, 0.03, S(0x2b2e33, 'satin'), s * 0.088, 0.21, 0, { rot: [0, 0, Math.PI / 2], seg: 16 })
        k.cyl(0.036, 0.012, S(0x3a3d42, 'fabric'), s * 0.07, 0.21, 0, { rot: [0, 0, Math.PI / 2], seg: 16 })
      }
    })

    // A laptop on a stand, on the right, turned in a little.
    k.group(0.7, TOP, -0.25, -0.35, () => {
      for (const s of [-1, 1]) k.box(0.012, 0.11, 0.2, alu, s * 0.11, 0.05, 0, [-0.35, 0, 0])
      k.group(0, 0.1, 0, 0, () => {
        k.box(0.3, 0.012, 0.21, alu, 0, 0, 0)
        k.box(0.3, 0.2, 0.006, alu, 0, 0.1, -0.11, [-0.22, 0, 0])
        k.plane(0.276, 0.17, onScreen(LAPTOP_CELL), 0, 0.1009, -0.1061, [-0.22, 0, 0])
      }, 0.28)
    })

    // A tower under the desk, on the left, fans glowing.
    k.group(-0.55, P0, -0.25, 0, () => {
      k.box(0.21, 0.46, 0.44, S(0x1b1d21, 'satin'), 0, 0.24, 0)
      k.box(0.004, 0.42, 0.4, GL(0x9fb6c8), -0.107, 0.24, 0)
      for (let f = 0; f < 3; f++) {
        k.ring(0.052, 0.006, G([0x7ad6ff, 0xb48cff, 0xff8cc8][f]!, 1.5), 0, 0.1 + f * 0.13, 0.222, [0, 0, 0], Math.PI * 2, 18)
        k.cyl(0.045, 0.004, S(0x2b2e33, 'satin'), 0, 0.1 + f * 0.13, 0.221, { rot: [Math.PI / 2, 0, 0], seg: 12 })
      }
      for (const fx of [-0.08, 0.08]) for (const fz of [-0.18, 0.18]) k.cyl(0.015, 0.02, black, fx, 0.01, fz, { seg: 8 })
      k.pool(0.4, 0.5, 0xb48cff, 0.2, 0, 0.003, 0.3, 'up')
    })

    // The chair, pushed back from the left end and swung round, as if just got up from.
    k.group(-1.0, P0, 0.62, Math.PI / 2 - 0.3, () => {
      const mesh = S(0x5a5e64, 'fabric')
      for (let a = 0; a < 5; a++) {
        const ang = (a / 5) * Math.PI * 2
        k.box(0.3, 0.03, 0.04, black, Math.cos(ang) * 0.15, 0.07, Math.sin(ang) * 0.15, [0, -ang, 0])
        k.ball(0.025, black, Math.cos(ang) * 0.29, 0.025, Math.sin(ang) * 0.29, undefined, 8)
      }
      k.cyl(0.025, 0.32, chrome, 0, 0.24, 0, { seg: 10 })
      k.box(0.5, 0.07, 0.48, mesh, 0, 0.44, 0.02)
      k.box(0.46, 0.04, 0.44, black, 0, 0.395, 0.02)
      // The back, leaning back a little, and the arms.
      k.box(0.06, 0.32, 0.04, black, 0, 0.55, -0.24, [-0.1, 0, 0])
      k.box(0.46, 0.55, 0.04, mesh, 0, 0.86, -0.27, [-0.12, 0, 0])
      k.box(0.2, 0.06, 0.06, mesh, 0, 1.15, -0.3, [-0.12, 0, 0])
      for (const s of [-1, 1]) {
        k.box(0.03, 0.2, 0.03, black, s * 0.25, 0.55, 0.0)
        k.box(0.07, 0.025, 0.24, black, s * 0.25, 0.66, 0.02)
      }
      k.shadow(0.8, 0.8, 0, 0.004, 0, 0.4)
    })

    // A snake plant in a white pot, at the right end.
    k.group(1.02, P0, -0.78, 0, () => {
      k.cyl(0.13, 0.32, S(0xdedbd5, 'matte'), 0, 0.16, 0, { r2: 0.11, seg: 16 })
      k.cyl(0.12, 0.01, S(0x3a2a1c, 'matte'), 0, 0.315, 0, { seg: 14 })
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2 + r()
        const len = 0.45 + r() * 0.35
        const lean = 0.08 + r() * 0.15
        k.box(0.055, len, 0.01, S(i % 3 ? 0x2f5a34 : 0x3d6e3e, 'satin'), Math.cos(a) * 0.05, 0.32 + len / 2, Math.sin(a) * 0.05, [Math.sin(a) * lean, a, Math.cos(a) * lean])
      }
      k.shadow(0.4, 0.4, 0, 0.003, 0, 0.4)
    })

    // A little card on a stand at the front corner: what this is.
    const card = k.atlas.draw(200, 120, (x, w, h) => {
      x.fillStyle = '#fbfbf8'
      x.fillRect(0, 0, w, h)
      x.fillStyle = '#1b1c20'
      x.font = '700 30px "PingFang HK", sans-serif'
      x.fillText('我的書枱', 16, 44)
      x.font = '600 17px "Helvetica Neue", sans-serif'
      x.fillText('MY DESK SETUP', 16, 70)
      x.fillStyle = '#8a8f96'
      x.font = '13px "Helvetica Neue", sans-serif'
      x.fillText('Not for sale · 非賣品', 16, 100)
      x.fillStyle = '#e0352b'
      x.fillRect(16, 80, 36, 3)
    })
    k.group(1.0, P0, 0.82, -0.5, () => {
      k.cyl(0.012, 0.8, chrome, 0, 0.4, 0, { seg: 8 })
      k.cyl(0.08, 0.012, chrome, 0, 0.006, 0, { seg: 14 })
      k.box(0.22, 0.14, 0.006, k.P(card), 0, 0.84, 0, [-0.6, 0, 0])
    })

    // Two stanchions and a rope across the front.
    for (const sx of [-0.95, 0.95]) {
      k.cyl(0.13, 0.025, chrome, sx, 0.0125, 1.22, { seg: 18 })
      k.cyl(0.022, 0.92, chrome, sx, 0.46, 1.22, { seg: 10 })
      k.ball(0.035, chrome, sx, 0.94, 1.22, undefined, 10)
      k.shadow(0.4, 0.4, sx, -0.012, 1.22, 0.35)
    }
    {
      const arc = Math.PI / 3
      const R = 0.95 / Math.sin(arc / 2)
      const at = 0.9
      k.ring(R, 0.016, S(0x6e1c22, 'fabric'), 0, at + R * Math.cos(arc / 2), 1.22, [0, 0, -Math.PI / 2 - arc / 2], arc, 30)
    }

    // The track over it, its spots on the desk.
    k.box(2.0, 0.03, 0.04, black, 0, H - 0.015, -0.1)
    for (const sx of [-0.65, 0, 0.65]) {
      k.group(sx, H - 0.03, -0.1, 0, () => {
        k.box(0.03, 0.06, 0.03, black, 0, -0.03, 0)
        k.cyl(0.04, 0.15, black, 0, -0.12, 0.03, { rot: [0.55, 0, 0], seg: 12 })
        k.cyl(0.032, 0.004, G(0xfff0d0, 1.25), 0, -0.186, -0.01, { rot: [0.55, 0, 0], seg: 12 })
      })
    }
    k.pool(2.2, 1.2, 0xffe2b8, 0.3, 0, TOP + 0.005, -0.15, 'up')
    k.pool(2.6, 1.6, 0xffe2b8, 0.16, 0, P0 + 0.004, 0.45, 'up')
  })

  // ---- the repair bench, along the right wall ----
  // In its own space: x runs toward the door, z comes out from the wall into the room.
  const BENCH = { x: -3.05 }
  const BT = 0.9
  const PHONE = { x: -0.12, z: 0.42 }
  k.group(BENCH.x, FLOOR, -HALF, 0, () => {
    const top = S(0xc9cdd1, 'satin')
    // The bench: a pale laminate top on a grey steel frame, a drawer unit at the door end.
    k.box(2.2, 0.035, 0.7, top, 0, BT - 0.0175, 0.35)
    k.box(2.2, 0.035, 0.004, S(0x9aa0a6, 'satin'), 0, BT - 0.0175, 0.702)
    for (const x of [-1.07, 1.07]) {
      for (const z of [0.06, 0.64]) k.box(0.045, BT - 0.035, 0.045, steel, x, (BT - 0.035) / 2, z)
      k.box(0.04, 0.04, 0.6, steel, x, 0.12, 0.35)
    }
    k.box(2.1, 0.02, 0.6, steel, 0, 0.14, 0.35)
    k.box(0.5, 0.66, 0.62, S(0x6c737b, 'satin'), 0.8, 0.2 + 0.33, 0.35)
    for (let d = 0; d < 4; d++) {
      k.box(0.46, 0.145, 0.01, S(0x7d858e, 'satin'), 0.8, 0.28 + d * 0.16, 0.665)
      k.box(0.16, 0.012, 0.02, alu, 0.8, 0.33 + d * 0.16, 0.675)
    }
    k.shadow(2.6, 1.0, 0, 0.004, 0.4, 0.45)

    // The anti-static mat, its grounding lead, and what's on it.
    k.box(0.72, 0.004, 0.46, S(0x3d6f9e, 'matte'), -0.25, BT + 0.002, 0.4)
    k.cyl(0.008, 0.006, alu, 0.08, BT + 0.006, 0.2, { seg: 8 })
    k.cyl(0.003, 0.4, S(0x2f8f4a, 'satin'), 0.18, BT + 0.004, 0.18, { rot: [0, 0, Math.PI / 2], seg: 5 })
    // A phone opened up: its frame and insides, its back off beside it, and its screws.
    const guts = k.atlas.draw(72, 150, (x, w, h) => {
      x.fillStyle = '#20242a'
      x.fillRect(0, 0, w, h)
      x.fillStyle = '#5a6068'
      x.fillRect(6, 52, w - 12, 82)
      x.fillStyle = '#2a2f36'
      x.font = '600 9px "Helvetica Neue", sans-serif'
      x.fillText('Li-ion 3.87V', 12, 96)
      x.fillStyle = '#0f3a2a'
      x.fillRect(6, 6, w - 12, 42)
      for (let i = 0; i < 9; i++) {
        x.fillStyle = ['#c9cdd1', '#1a1a1a', '#b88a3a'][i % 3]!
        x.fillRect(10 + r() * 44, 10 + r() * 32, 4 + r() * 10, 3 + r() * 8)
      }
      x.fillStyle = '#c28a3a'
      x.fillRect(30, 44, 6, 14)
      x.fillRect(46, 134, 16, 10)
    })
    k.group(-0.48, BT + 0.004, 0.36, 0.2, () => {
      k.box(0.076, 0.007, 0.156, S(0x2b3036, 'metal'), 0, 0.0035, 0)
      k.plane(0.068, 0.148, k.P(guts), 0, 0.0075, 0, 'up')
      k.box(0.074, 0.003, 0.154, S(0x9aa6b4, 'gloss'), -0.11, 0.0015, 0.02, [0, 0.3, 0])
      for (let i = 0; i < 6; i++) k.ball(0.0025, chrome, 0.07 + (i % 3) * 0.012, 0.002, -0.04 + Math.floor(i / 3) * 0.012, undefined, 6)
    })
    // Tools down beside it: tweezers, a spudger, a suction cup.
    k.box(0.006, 0.003, 0.12, chrome, -0.33, BT + 0.006, 0.52, [0, 0.3, 0])
    k.box(0.008, 0.004, 0.14, S(0xe8662e, 'satin'), -0.3, BT + 0.006, 0.3, [0, -0.5, 0])
    k.cyl(0.022, 0.012, S(0x3d8fd0, 'gloss'), -0.58, BT + 0.01, 0.55, { r2: 0.01, seg: 12 })
    k.cyl(0.005, 0.04, S(0x3d8fd0, 'gloss'), -0.58, BT + 0.035, 0.55, { seg: 6 })

    // The soldering station: its iron in the stand, the tip glowing.
    const temp = k.atlas.draw(64, 28, (x, w, h) => {
      x.fillStyle = '#0a0f0c'
      x.fillRect(0, 0, w, h)
      x.fillStyle = '#ff5a3a'
      x.font = '700 20px "Helvetica Neue", monospace'
      x.fillText('350°', 6, 21)
    })
    k.group(0.22, BT, 0.17, 0, () => {
      k.box(0.16, 0.09, 0.13, S(0x2f3338, 'satin'), 0, 0.045, 0)
      k.box(0.16, 0.012, 0.004, S(0xd8352b, 'satin'), 0, 0.012, 0.066)
      k.plane(0.06, 0.026, lit(temp, 1.1), -0.03, 0.06, 0.0665, 'z')
      k.cyl(0.014, 0.012, S(0x1a1b1e, 'satin'), 0.045, 0.055, 0.07, { rot: [Math.PI / 2, 0, 0], seg: 12 })
    })
    k.group(0.42, BT, 0.24, -0.3, () => {
      k.box(0.11, 0.02, 0.13, S(0x2f3338, 'satin'), 0, 0.01, 0)
      k.box(0.06, 0.012, 0.05, S(0xd9c37a, 'fabric'), -0.02, 0.026, 0.035)
      // The spring holder, leaning toward you, the iron in it.
      k.group(0, 0.03, -0.02, 0, () => {
        for (let i = 0; i < 6; i++) k.ring(0.016, 0.0025, chrome, 0, 0.012 + i * 0.012, 0, [Math.PI / 2, 0, 0], Math.PI * 2, 10)
        k.cyl(0.011, 0.13, S(0x3a3d42, 'satin'), 0, 0.1, 0, { seg: 10 })
        k.cyl(0.003, 0.05, chrome, 0, 0.012, 0, { seg: 6 })
        k.ball(0.0035, G(0xff8a3a, 2.6), 0, -0.016, 0, undefined, 6)
      }, 0.75)
    })
    // A coiled lead from the station to the iron.
    k.ring(0.08, 0.004, S(0x2b2e33, 'satin'), 0.33, BT + 0.004, 0.24, [Math.PI / 2, 0, 0], Math.PI * 1.3, 14)

    // The magnifier: a lamp on an arm, its ring lit, over the mat.
    k.group(-0.2, BT, 0.06, 0, () => {
      k.box(0.05, 0.04, 0.06, steel, 0, 0.02, 0)
      k.cyl(0.011, 0.42, S(0xe6e8ea, 'satin'), 0, 0.25, 0, { seg: 8 })
      k.cyl(0.009, 0.34, S(0xe6e8ea, 'satin'), 0, 0.427, 0.167, { rot: [Math.PI / 2 + 0.2, 0, 0], seg: 8 })
      k.group(0, 0.38, 0.345, 0, () => {
        k.ring(0.075, 0.02, S(0xe6e8ea, 'satin'), 0, 0, 0, [Math.PI / 2, 0, 0], Math.PI * 2, 24)
        k.ring(0.062, 0.006, cool(1.9), 0, -0.012, 0, [Math.PI / 2, 0, 0], Math.PI * 2, 24)
        k.cyl(0.058, 0.004, GL(0xdfeaf2), 0, 0, 0, { seg: 20 })
      }, 0.35)
    })
    k.pool(0.6, 0.5, 0xf4f8ff, 0.32, -0.2, BT + 0.006, 0.42, 'up')

    // The parts cabinet: little clear drawers, labelled.
    const drawers = k.atlas.draw(150, 150, (x, w, h) => {
      x.fillStyle = '#e6e8ea'
      x.fillRect(0, 0, w, h)
      const labels = ['M1.2', 'M1.4', 'M1.6', 'M2', '電阻', '電容', 'IC', 'USB-C', 'Lightning', '排線', '電池', '螺絲', '膠', '鏡頭', '喇叭', 'SIM', '按鍵', '咪', '馬達', '其他']
      for (let a = 0; a < 4; a++) {
        for (let b = 0; b < 5; b++) {
          const dx = 4 + a * 36.5
          const dy = 4 + b * 29
          x.fillStyle = 'rgba(150,170,190,0.55)'
          x.fillRect(dx, dy, 33, 25)
          x.fillStyle = 'rgba(40,40,40,0.35)'
          for (let p = 0; p < 6; p++) x.fillRect(dx + 3 + r() * 26, dy + 6 + r() * 14, 2, 2)
          x.fillStyle = '#fbfbf8'
          x.fillRect(dx + 3, dy + 3, 27, 8)
          x.fillStyle = '#1b1c20'
          x.font = '600 7px "PingFang HK", sans-serif'
          x.fillText(labels[a + b * 4]!, dx + 5, dy + 10)
        }
      }
    })
    k.box(0.36, 0.36, 0.16, S(0xe6e8ea, 'satin'), 0.75, BT + 0.18, 0.12)
    k.plane(0.35, 0.35, k.P(drawers), 0.75, BT + 0.18, 0.2005, 'z')

    // The multimeter, its leads curled beside it.
    const meter = k.atlas.draw(60, 26, (x, w, h) => {
      x.fillStyle = '#b8c7a4'
      x.fillRect(0, 0, w, h)
      x.fillStyle = '#1a1f16'
      x.font = '700 17px "Helvetica Neue", monospace'
      x.fillText('3.92', 6, 20)
      x.font = '700 9px sans-serif'
      x.fillText('V', 48, 20)
    })
    k.group(0.45, BT, 0.48, 0.25, () => {
      k.box(0.09, 0.03, 0.17, S(0xf2c230, 'satin'), 0, 0.015, 0)
      k.box(0.075, 0.004, 0.15, S(0x2b2e33, 'satin'), 0, 0.031, 0)
      k.plane(0.06, 0.026, lit(meter, 0.85), 0, 0.034, -0.045, 'up')
      k.cyl(0.022, 0.008, S(0x1a1b1e, 'satin'), 0, 0.036, 0.02, { seg: 14 })
      k.ring(0.07, 0.003, S(0xd8352b, 'satin'), 0.06, 0.003, 0.08, [Math.PI / 2, 0, 0], Math.PI * 1.4, 12)
      k.ring(0.06, 0.003, S(0x1a1b1e, 'satin'), 0.07, 0.006, 0.06, [Math.PI / 2, 0, 1], Math.PI * 1.2, 12)
    })
    // Solder on a reel stand.
    k.group(0.03, BT, 0.14, 0, () => {
      k.box(0.12, 0.012, 0.07, steel, 0, 0.006, 0)
      for (const s of [-1, 1]) k.box(0.006, 0.07, 0.04, steel, s * 0.05, 0.04, 0)
      k.cyl(0.036, 0.03, S(0xb9bec4, 'metal'), 0, 0.06, 0, { rot: [0, 0, Math.PI / 2], seg: 16 })
      for (const s of [-1, 1]) k.cyl(0.042, 0.004, S(0xd8352b, 'satin'), s * 0.017, 0.06, 0, { rot: [0, 0, Math.PI / 2], seg: 16 })
    })
    // Devices waiting, each with its paper ticket.
    const ticket = k.atlas.draw(48, 80, (x, w, h) => {
      x.fillStyle = '#fbfaf4'
      x.fillRect(0, 0, w, h)
      x.fillStyle = '#d8352b'
      x.font = '700 10px "Helvetica Neue", sans-serif'
      x.fillText(`#${1040 + Math.floor(r() * 50)}`, 5, 14)
      x.fillStyle = '#2a3a8a'
      for (let l = 0; l < 6; l++) x.fillRect(5, 22 + l * 9, 14 + r() * 24, 2)
    })
    k.group(0.86, BT, 0.46, -0.15, () => {
      k.box(0.19, 0.008, 0.26, S(0x3a3d42, 'satin'), 0, 0.004, 0)
      for (let i = 0; i < 3; i++) {
        const y = 0.008 + i * 0.009 + 0.0045
        k.box(0.076, 0.009, 0.156, S([0x1b1c20, 0xe6e8ea, 0x5a7a9a][i]!, 'gloss'), (r() - 0.5) * 0.02, y, (r() - 0.5) * 0.02, [0, (r() - 0.5) * 0.3, 0])
        k.box(0.05, 0.001, 0.08, k.P(ticket), 0.04 + i * 0.01, y + 0.005, 0.07 - i * 0.02, [0, 0.4 + i * 0.3, 0])
      }
    })

    // The pegboard, its tools, the shelf over it with its light.
    const peg = k.atlas.draw(420, 210, (x, w, h) => {
      x.fillStyle = '#eceef0'
      x.fillRect(0, 0, w, h)
      x.fillStyle = '#9aa0a6'
      for (let a = 5; a < w; a += 10) for (let b = 5; b < h; b += 10) x.fillRect(a - 1, b - 1, 2, 2)
    })
    k.box(2.1, 1.05, 0.012, k.P(peg), 0, 1.6, 0.012)
    // Screwdrivers in a rack.
    k.box(0.42, 0.02, 0.05, steel, -0.75, 1.78, 0.04)
    for (let i = 0; i < 9; i++) {
      const sx = -0.93 + i * 0.045
      k.cyl(0.0095, 0.085, S([0xd8352b, 0x2f6fd0, 0xf2c230, 0x1a1b1e][i % 4]!, 'gloss'), sx, 1.83, 0.045, { seg: 8 })
      k.cyl(0.0025, 0.06 + (i % 3) * 0.02, chrome, sx, 1.74 - (i % 3) * 0.01, 0.045, { seg: 5 })
    }
    // Tweezers, spudgers and pliers on hooks.
    for (let i = 0; i < 4; i++) {
      for (const s of [-1, 1]) k.box(0.004, 0.13, 0.002, chrome, -0.42 + i * 0.03 + s * 0.004, 1.5, 0.03, [0, 0, s * 0.04])
    }
    for (let i = 0; i < 3; i++) k.box(0.009, 0.15, 0.004, S([0x1a1b1e, 0xe8662e, 0x2f6fd0][i]!, 'satin'), -0.24 + i * 0.03, 1.5, 0.03)
    for (let i = 0; i < 2; i++) {
      const px = 0.0 + i * 0.12
      for (const s of [-1, 1]) {
        k.box(0.012, 0.1, 0.006, S(i ? 0x2f6fd0 : 0xd8352b, 'satin'), px + s * 0.014, 1.45, 0.035, [0, 0, s * 0.18])
        k.box(0.008, 0.06, 0.006, chrome, px - s * 0.006, 1.53, 0.035, [0, 0, -s * 0.15])
      }
    }
    // A coil of wire, a reel of tape, bins of small parts.
    k.ring(0.07, 0.009, S(0xd8352b, 'satin'), 0.36, 1.6, 0.035, [0, 0, 0], Math.PI * 2, 18)
    k.ring(0.06, 0.009, S(0x1a1b1e, 'satin'), 0.38, 1.58, 0.05, [0, 0, 0], Math.PI * 2, 18)
    k.cyl(0.05, 0.02, S(0xf2c230, 'satin'), 0.55, 1.7, 0.04, { rot: [Math.PI / 2, 0, 0], seg: 16 })
    for (let i = 0; i < 4; i++) k.box(0.1, 0.08, 0.12, S(0x2f6fd0, 'satin'), 0.42 + i * 0.12, 1.38, 0.07)
    // The repair tickets, clipped up.
    const sheet2 = k.atlas.draw(80, 110, (x, w, h) => {
      x.fillStyle = '#fbfaf4'
      x.fillRect(0, 0, w, h)
      x.fillStyle = '#1b1c20'
      x.font = '700 11px "PingFang HK", sans-serif'
      x.fillText('維修單', 8, 16)
      x.fillStyle = '#2a3a8a'
      for (let l = 0; l < 9; l++) x.fillRect(8, 26 + l * 9, 20 + r() * 44, 2)
    })
    k.box(0.2, 0.28, 0.006, S(0x8a6a44, 'satin'), 0.82, 1.68, 0.025)
    k.box(0.18, 0.24, 0.002, k.P(sheet2), 0.82, 1.67, 0.03)
    k.box(0.08, 0.025, 0.012, chrome, 0.82, 1.8, 0.033)
    // The shelf, with stock boxes on it, and the strip light under it.
    k.box(2.1, 0.025, 0.28, white, 0, 2.18, 0.14)
    k.box(2.0, 0.006, 0.02, cool(1.3), 0, 2.164, 0.25)
    for (let i = 0; i < 8; i++) {
      const bw = 0.14 + r() * 0.12
      const bh = 0.1 + r() * 0.12
      k.box(bw, bh, 0.2, S(i % 3 ? 0xb08a5a : 0xf1f2f3, 'matte'), -0.95 + i * 0.26, 2.193 + bh / 2, 0.12)
    }
    k.pool(2.2, 0.8, 0xf4f8ff, 0.18, 0, BT + 0.005, 0.32, 'up')
    k.pool(2.2, 0.9, 0xf4f8ff, 0.14, 0, 1.75, 0.02, 'z')

    // The stool.
    k.group(-0.1, 0, 1.02, 0, () => {
      k.cyl(0.17, 0.05, S(0x1a1b1e, 'satin'), 0, 0.64, 0, { seg: 16 })
      k.cyl(0.02, 0.5, chrome, 0, 0.37, 0, { seg: 8 })
      k.ring(0.16, 0.01, chrome, 0, 0.28, 0, [Math.PI / 2, 0, 0], Math.PI * 2, 16)
      k.cyl(0.22, 0.03, S(0x1a1b1e, 'satin'), 0, 0.015, 0, { r2: 0.24, seg: 16 })
      k.shadow(0.6, 0.6, 0, 0.004, 0, 0.4)
    })
  })

  // ---- the glass counter by the door, and the sign over it ----
  const shot = (x: CanvasRenderingContext2D, w: number, h: number, hue: number) => {
    const g = x.createLinearGradient(0, 0, w, h)
    g.addColorStop(0, `hsl(${hue}, 70%, 55%)`)
    g.addColorStop(1, `hsl(${hue + 50}, 70%, 35%)`)
    x.fillStyle = g
    x.fillRect(0, 0, w, h)
    x.fillStyle = 'rgba(255,255,255,0.85)'
    x.font = '200 15px "Helvetica Neue", sans-serif'
    x.fillText('9:41', w / 2 - 15, 26)
    for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) {
      x.fillStyle = `hsla(${(hue + a * 40 + b * 70) % 360}, 70%, 70%, 0.9)`
      x.beginPath()
      x.roundRect(7 + a * 15.5, 46 + b * 17, 10, 10, 3)
      x.fill()
    }
  }
  const homes = [210, 20, 150, 280].map((hue) => k.atlas.draw(72, 150, (x, w, h) => shot(x, w, h, hue)))
  const faces = k.atlas.draw(4 * 40, 40, (x) => {
    for (let i = 0; i < 4; i++) {
      x.fillStyle = '#05060a'
      x.fillRect(i * 40, 0, 40, 40)
      x.strokeStyle = ['#ff6159', '#62d26f', '#3d9cf5', '#ffbd2e'][i]!
      x.lineWidth = 4
      x.beginPath()
      x.arc(i * 40 + 20, 20, 13, -Math.PI / 2, Math.PI)
      x.stroke()
      x.fillStyle = '#fff'
      x.font = '600 9px sans-serif'
      x.fillText('10:09', i * 40 + 9, 23)
    }
  })
  const pos = k.atlas.draw(120, 84, (x, w, h) => {
    x.fillStyle = '#f6f7f8'
    x.fillRect(0, 0, w, h)
    x.fillStyle = '#2f6fd0'
    x.fillRect(0, 0, w, 12)
    x.fillStyle = '#1b1c20'
    for (let l = 0; l < 5; l++) x.fillRect(8, 20 + l * 10, 50 + r() * 30, 3)
    x.fillStyle = '#62d26f'
    x.fillRect(70, 66, 42, 12)
  })
  k.group(-0.95, FLOOR, -2.55, 0, () => {
    // A white base, an aluminium frame, glass on top and all round.
    k.box(1.3, 0.24, 0.55, white, 0, 0.12, 0)
    k.box(1.26, 0.01, 0.51, S(0xf6f6f4, 'satin'), 0, 0.245, 0)
    for (const [x, z] of [
      [-0.64, -0.265],
      [0.64, -0.265],
      [-0.64, 0.265],
      [0.64, 0.265],
    ] as const) {
      k.box(0.02, 0.7, 0.02, alu, x, 0.59, z)
    }
    for (const y of [0.25, 0.945]) {
      for (const z of [-0.265, 0.265]) k.box(1.3, 0.02, 0.02, alu, 0, y, z)
      for (const x of [-0.64, 0.64]) k.box(0.02, 0.02, 0.55, alu, x, y, 0)
    }
    k.box(1.26, 0.006, 0.51, GL(), 0, 0.95, 0)
    k.box(1.26, 0.68, 0.004, GL(), 0, 0.59, 0.265)
    for (const x of [-0.64, 0.64]) k.box(0.004, 0.68, 0.51, GL(), x, 0.59, 0)
    k.box(1.26, 0.006, 0.4, GL(), 0, 0.6, -0.02)
    k.box(1.22, 0.008, 0.012, cool(1.3), 0, 0.93, 0.24)
    // Phones lying on the base, watches on the glass shelf.
    for (let i = 0; i < 6; i++) {
      const px = -0.5 + i * 0.2
      k.box(0.078, 0.008, 0.158, S(0x1b1c20, 'gloss'), px, 0.256, 0.04, [0.25, 0, 0])
      k.plane(0.07, 0.15, lit(homes[i % 4]!, 0.75), px, 0.256 + 0.0045 * Math.cos(0.25), 0.04 + 0.0045 * Math.sin(0.25), [-Math.PI / 2 + 0.25, 0, 0])
    }
    for (let i = 0; i < 4; i++) {
      const wx = -0.45 + i * 0.3
      k.box(0.05, 0.05, 0.05, S(0xf1f2f3, 'satin'), wx, 0.628, 0.0)
      k.box(0.024, 0.07, 0.054, S([0x1a1b1e, 0xe9d6c2, 0x3d6e8f, 0xd8352b][i]!, 'matte'), wx, 0.638, 0.0)
      k.box(0.044, 0.05, 0.012, S(0x2b2e33, 'gloss'), wx, 0.66, 0.03)
      k.plane(0.036, 0.036, lit(sub(faces, i, 4), 1.0), wx, 0.66, 0.0365, 'z')
    }
    k.pool(1.2, 0.5, 0xdce8ff, 0.3, 0, 0.258, 0.02, 'up')
    // The till on top: a tablet on a stand, the card reader, the receipt printer.
    k.group(0.2, 0.955, -0.1, 0, () => {
      k.cyl(0.05, 0.012, S(0xf1f2f3, 'satin'), 0, 0.006, 0, { seg: 14 })
      k.cyl(0.012, 0.12, S(0xf1f2f3, 'satin'), 0, 0.07, 0, { seg: 8 })
      k.box(0.25, 0.18, 0.012, S(0x1b1c20, 'satin'), 0, 0.16, 0.02, [-0.35, 0, 0])
      k.plane(0.23, 0.16, lit(pos, 0.95), 0, 0.162, 0.0275, [-0.35, 0, 0])
    })
    k.box(0.08, 0.025, 0.15, S(0x1b1c20, 'satin'), -0.12, 0.968, 0.05, [0, 0.3, 0])
    k.box(0.14, 0.12, 0.18, S(0xf1f2f3, 'satin'), 0.48, 1.015, -0.12)
    k.shadow(1.6, 0.8, 0, 0.004, 0, 0.45)
  })
  const sign = k.atlas.draw(360, 120, (x, w, h) => {
    x.fillStyle = '#fbfbf8'
    x.fillRect(0, 0, w, h)
    x.fillStyle = '#d8352b'
    x.textAlign = 'center'
    x.font = '900 52px "PingFang HK", "Noto Sans TC", sans-serif'
    x.fillText('即日維修', w / 2, 60)
    x.fillStyle = '#1b1c20'
    x.font = '700 20px "Helvetica Neue", sans-serif'
    x.fillText('SAME DAY REPAIR', w / 2, 88)
    x.font = '500 15px "PingFang HK", sans-serif'
    x.fillStyle = '#5a6068'
    x.fillText('電腦 · 手機 · 平板 · 手錶', w / 2, 110)
  })
  k.group(-0.98, FLOOR, -HALF, 0, () => {
    k.box(1.3, 0.44, 0.08, S(0x2b2e33, 'satin'), 0, 2.42, 0.04)
    k.plane(1.26, 0.4, lit(sign, 1.15), 0, 2.42, 0.0805, 'z')
    k.pool(1.8, 1.0, 0xfff4f0, 0.14, 0, 2.0, 0.01, 'z')
  })

  // ---- slatwall on the left wall: cables, chargers, cases in blister packs ----
  const packs = k.atlas.draw(6 * 56, 84, (x) => {
    const designs: Array<[string, string, string]> = [
      ['#2f6fd0', 'USB-C', '1m'],
      ['#1b1c20', 'CHARGER', '65W'],
      ['#d8352b', 'CABLE', '2m'],
      ['#62a85a', 'CASE', 'iP'],
      ['#f2c230', 'GLASS', '9H'],
      ['#6a5cff', 'BUDS', 'BT'],
    ]
    designs.forEach(([col, name, spec], i) => {
      const x0 = i * 56
      x.fillStyle = '#fbfbf8'
      x.fillRect(x0 + 1, 0, 54, 84)
      x.fillStyle = col
      x.fillRect(x0 + 1, 0, 54, 26)
      x.fillStyle = '#fff'
      x.font = '700 10px "Helvetica Neue", sans-serif'
      x.fillText(name, x0 + 5, 17)
      x.fillStyle = '#d0d4d8'
      x.beginPath()
      x.arc(x0 + 1 + 27, 6, 3, 0, Math.PI * 2)
      x.fill()
      x.fillStyle = '#1b1c20'
      x.font = '700 13px "Helvetica Neue", sans-serif'
      x.fillText(spec, x0 + 6, 76)
    })
  })
  k.group(-1.3, FLOOR, HALF, Math.PI, () => {
    k.box(1.9, 1.8, 0.02, white, 0, 1.3, 0.01)
    for (let i = 0; i < 18; i++) k.box(1.9, 0.008, 0.004, S(0xb9bec4, 'satin'), 0, 0.45 + i * 0.1, 0.021)
    for (let c = 0; c < 6; c++) {
      for (let row = 0; row < 4; row++) {
        const px = -0.8 + c * 0.32
        const py = 2.0 - row * 0.4
        const d = (c + row * 2) % 6
        k.cyl(0.003, 0.14, chrome, px, py + 0.02, 0.09, { rot: [Math.PI / 2, 0, 0], seg: 5 })
        for (let n = 0; n < 3; n++) {
          const pz = 0.05 + n * 0.035
          k.box(0.1, 0.15, 0.004, k.P(sub(packs, d, 6)), px, py - 0.06, pz)
          k.box(0.07, 0.08, 0.02, GL(0xe8eef2), px, py - 0.085, pz + 0.012)
        }
      }
    }
    k.pool(2.2, 1.6, 0xf4f8ff, 0.12, 0, 1.4, 0.025, 'z')
  })

  // ---- a table of demo phones, front left, facing the street ----
  // A screen facing +x, then leant back on its stand (about the room's z).
  const lean = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0.35, 'ZYX')))
  const standUp: [number, number, number] = [lean.x, lean.y, lean.z]
  k.group(-1.35, FLOOR, 2.3, 0, () => {
    k.box(0.62, 0.86, 1.3, white, 0, 0.43, 0)
    k.box(0.7, 0.04, 1.4, S(0xfbfbfa, 'gloss'), 0, 0.88, 0)
    k.box(0.64, 0.012, 1.34, cool(1.1), 0, 0.012, 0)
    for (let i = 0; i < 4; i++) {
      const pz = -0.5 + i * 0.33
      k.box(0.05, 0.04, 0.05, S(0xc3c8ce, 'metal'), 0.15, 0.92, pz)
      k.box(0.012, 0.16, 0.078, S(0x1b1c20, 'gloss'), 0.15, 1.0, pz, [0, 0, 0.35])
      k.plane(0.07, 0.15, lit(homes[i]!, 0.9), 0.15 + 0.0065 * Math.cos(0.35), 1.0 + 0.0065 * Math.sin(0.35), pz, standUp)
      k.cyl(0.003, 0.2, S(0x1a1b1e, 'satin'), 0.1, 0.92, pz, { rot: [0, 0, Math.PI / 2 - 0.4], seg: 5 })
    }
    k.shadow(1.0, 1.7, 0, 0.004, 0, 0.45)
  })

  // ---- going in: the desk and the bench glow ----
  const root = new THREE.Group()
  const hotspots: Hotspot[] = []

  // My desk: the whole setup on its plinth; the camera walks up to its monitor.
  {
    const desk = place(root, DESK.x, FLOOR, DESK.z, DESK.ry)
    // Round the monitor and speakers, just in front of them.
    const glow = glowMesh(1.32, 0.66)
    glow.position.set(MON.x, TOP + 0.33, -0.3)
    // Just the desk and what's on it: any bigger and it catches clicks meant for the bench beyond.
    const hit = hitBox(1.9, 1.4, 0.95)
    hit.position.set(0, 0.75, -0.13)
    const anchor = new THREE.Object3D()
    anchor.position.set(MON.x, MON.y + MON.h / 2 + 0.22, MON.z)
    desk.add(glow, hit, anchor)
    desk.updateMatrix()
    const { x, y, w, h } = MON
    const z = MON.z + 0.0005
    const surface = [
      new THREE.Vector3(x - w / 2, y + h / 2, z),
      new THREE.Vector3(x + w / 2, y + h / 2, z),
      new THREE.Vector3(x - w / 2, y - h / 2, z),
      new THREE.Vector3(x + w / 2, y - h / 2, z),
    ].map((c) => c.applyMatrix4(desk.matrix))
    hotspots.push({ id: 'desk', label: 'My desk setup', hit, glow, anchor, page: 'screen', sounds: { open: 'tap' }, approach: { surface } })
  }

  // My electronics: the phone on the mat; it lifts off, comes to you and wakes.
  {
    const bench = place(root, BENCH.x, FLOOR, -HALF, 0)
    // Round the bench top and the pegboard over it, at the bench's front edge.
    const glow = glowMesh(1.3, 1.3)
    glow.position.set(-0.15, 1.5, 0.72)
    const hit = hitBox(1.3, 2.2, 0.75)
    hit.position.set(-0.15, 1.1, 0.37)
    const anchor = new THREE.Object3D()
    anchor.position.set(-0.15, 2.36, 0.4)
    const phone = new Phone()
    phone.root.rotation.set(-Math.PI / 2, 0, 0.3)
    phone.root.position.set(PHONE.x, BT + 0.004 + phone.t / 2, PHONE.z)
    bench.add(glow, hit, anchor, phone.root)
    hotspots.push({ id: 'devices', label: 'My electronics', hit, glow, anchor, page: 'phone', sounds: { start: 'slide', open: 'unlock' }, fly: { item: phone, out: new THREE.Vector3(0, 0, 0.12) } })
  }

  let shown = -1
  let next = 12
  return {
    light: { color: 0xf2f8ff, intensity: 13, at: [-2.2, FLOOR + 2.7, -0.4] },
    // In through the door, a step to the left: the desk ahead, the bench along the right.
    visit: { eye: new THREE.Vector3(-0.4, 1.62, 0.6), look: new THREE.Vector3(-3.18, 1.15, -1.53), via: new THREE.Vector3(0.35, 1.6, 0.15), hotspots, root },
    update(time) {
      // One screen on the wall changes every few seconds.
      const beat = Math.floor(time / 3.2)
      if (beat !== shown) {
        if (shown >= 0) sheet.paint(beat % 12, PICTURES[order[next++ % order.length]!]!)
        shown = beat
      }
    },
  }
}
