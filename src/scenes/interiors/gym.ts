import * as THREE from 'three'
import { Book } from '../book'
import { G, Kit, M, S, type Look, type Region } from '../kit'
import { canvasTexture, DEPTH, FLOOR, glowMesh, H, HALF, hitBox, place, type Furnished, type Hotspot, type Toy } from './shared'

// ---- the gym -----------------------------------------------------------------------------------------
// A 24/7 gym: dark walls and black rubber floor, lime branding, cool white strips overhead and a satin
// mirror along the back wall. In the middle a lifting platform with a power rack, a loaded bar on the
// hooks; a plyo box beside it with the training log left on top. Hex dumbbells and a flat bench along
// the mirror, a heavy bag you can hit, a round timer counting. On the left wall the journey board with
// its chart, polaroids on a string and the members' PR board; treadmills facing the window. On the right
// wall, under the lime stripe and the 24/7 mark: lockers, a water fountain and a rower.

const LIME = 0xc8ff3d
/** The lifting platform: its middle, size (x by z) and thickness. */
const PLAT = { x: -2.85, z: 0.55, w: 2.4, d: 2.4, t: 0.04 }
/** The platform's top. */
const PT = FLOOR + PLAT.t
/** The power rack: its front and back uprights (room x), its two sides (room z), its height, the
 *  J-hooks and safety arms (above the platform). */
const RACK = { front: -3.0, back: -3.9, z0: -0.05, z1: 1.15, h: 2.3, hook: 1.38, safety: 0.78 }
/** The bar on the hooks: just in front of the uprights, along z. */
const BAR = { x: -2.94, z: 0.55, y: PT + RACK.hook + 0.03 }
/** The plyo box the training log is left on (x by z, and its height). */
const BOX = { x: -2.1, z: -1.05, w: 0.5, d: 0.76, h: 0.6 }
/** The heavy bag, hung from the ceiling. */
const BAG = { x: -2.85, z: -1.55 }
const BENCH = { x: -3.4, z: -2.0 }
/** On the left wall, in its own space (x is -room x, so +x is deeper in; +z comes out of the wall). */
const BOARD = { x: 2.75, y: 1.55, w: 1.45, h: 1.25 }
const CHALK = { x: 1.3, y: 1.62, w: 0.66, h: 0.86 }
/** Treadmills (room z), facing the window. */
const TREADS = [2.3, 3.1] as const

const SANS = '"Helvetica Neue", Helvetica, Arial, sans-serif'
const CJK = '"PingFang HK", "Hiragino Sans", "Noto Sans CJK TC", sans-serif'
const HAND = '"Bradley Hand", "Segoe Print", "Comic Sans MS", cursive'
const BLACK = '"Arial Black", "Helvetica Neue", sans-serif'

type Ctx = CanvasRenderingContext2D

/** A wobbly marker line through some points. */
function marker(x: Ctx, pts: ReadonlyArray<readonly [number, number]>, r: () => number) {
  x.beginPath()
  pts.forEach(([a, b], i) => {
    const j = (r() - 0.5) * 2
    if (i) x.lineTo(a + j, b + j)
    else x.moveTo(a, b)
  })
  x.stroke()
}

/** The journey board as you see it from across the room: a whiteboard with a hand-drawn chart. */
function journeyBoard(r: () => number): THREE.CanvasTexture {
  const W = 696
  const HH = 600
  const t = canvasTexture(W, HH, (x) => {
    const g = x.createLinearGradient(0, 0, W, HH)
    g.addColorStop(0, '#fbfcfd')
    g.addColorStop(1, '#e8ecf0')
    x.fillStyle = g
    x.fillRect(0, 0, W, HH)
    // Ghosts of old writing, wiped off.
    x.lineCap = 'round'
    x.lineJoin = 'round'
    x.strokeStyle = 'rgba(90,106,128,0.06)'
    x.lineWidth = 12
    for (let i = 0; i < 6; i++) {
      const y = 90 + r() * 460
      const x0 = 30 + r() * 300
      x.beginPath()
      x.moveTo(x0, y)
      x.bezierCurveTo(x0 + 80, y - 30, x0 + 160, y + 30, x0 + 260, y - 10)
      x.stroke()
    }
    // The title, underlined twice.
    x.fillStyle = '#1d3f8a'
    x.font = `700 50px ${HAND}`
    x.fillText('THE JOURNEY', 42, 74)
    x.strokeStyle = '#1d3f8a'
    x.lineWidth = 4
    marker(x, [[42, 90], [200, 87], [330, 92]], r)
    marker(x, [[60, 100], [310, 98]], r)
    // The chart: axes, the line climbing with its dips, the goal dashed across the top.
    x.strokeStyle = '#222831'
    x.lineWidth = 4.5
    marker(x, [[70, 150], [70, 300], [70, 530]], r)
    marker(x, [[70, 530], [260, 530], [478, 530]], r)
    marker(x, [[60, 162], [70, 148], [80, 162]], r)
    marker(x, [[466, 520], [480, 530], [466, 540]], r)
    x.font = `400 20px ${HAND}`
    x.fillStyle = '#222831'
    x.fillText('kg', 22, 170)
    ;['Y1', 'Y2', 'Y3', 'Y4'].forEach((s, i) => {
      x.fillText(s, 118 + i * 100, 560)
      marker(x, [[132 + i * 100, 524], [132 + i * 100, 536]], r)
    })
    const pts: Array<[number, number]> = []
    let y = 500
    for (let i = 0; i < 10; i++) {
      pts.push([92 + i * 40, y])
      y -= i === 4 ? -22 : 22 + r() * 30
    }
    x.strokeStyle = '#4f9a12'
    x.lineWidth = 6
    marker(x, pts, r)
    x.fillStyle = '#4f9a12'
    for (const [a, b] of pts) {
      x.beginPath()
      x.arc(a, b, 6, 0, Math.PI * 2)
      x.fill()
    }
    x.strokeStyle = '#c2362b'
    x.lineWidth = 3.5
    x.setLineDash([16, 12])
    marker(x, [[74, 176], [300, 178], [460, 175]], r)
    x.setLineDash([])
    x.fillStyle = '#c2362b'
    x.font = `700 24px ${HAND}`
    x.fillText('GOAL', 392, 166)
    // A circled dip, and a note on it.
    x.strokeStyle = '#c2362b'
    x.lineWidth = 3
    const [dx, dy] = pts[5]!
    x.beginPath()
    x.ellipse(dx, dy, 28, 22, 0.2, 0, Math.PI * 2)
    x.stroke()
    x.fillText('injury', dx + 18, dy + 52)
    // Sticky notes down the right, with scribbles.
    const notes: Array<[string, number, number]> = [
      ['#ffe873', 520, 150],
      ['#ff9fc0', 560, 280],
      ['#c8ff7a', 512, 410],
    ]
    for (const [c, nx, ny] of notes) {
      x.save()
      x.translate(nx, ny)
      x.rotate((r() - 0.5) * 0.12)
      x.fillStyle = 'rgba(0,0,0,0.12)'
      x.fillRect(4, 6, 120, 110)
      x.fillStyle = c
      x.fillRect(0, 0, 120, 110)
      x.strokeStyle = 'rgba(30,40,60,0.75)'
      x.lineWidth = 2.5
      for (let l = 0; l < 4; l++) marker(x, [[12, 26 + l * 22], [40 + r() * 30, 24 + l * 22], [70 + r() * 36, 27 + l * 22]], r)
      x.restore()
    }
    // Magnets.
    for (const [mx, my, c] of [
      [580, 152, '#2b2e33'],
      [618, 282, '#c2362b'],
      [572, 412, '#1d3f8a'],
    ] as const) {
      x.fillStyle = c
      x.beginPath()
      x.arc(mx, my, 9, 0, Math.PI * 2)
      x.fill()
    }
    x.fillStyle = '#1d3f8a'
    x.font = `400 26px ${HAND}`
    x.fillText('keep going →', 470, 580)
  })
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
  return t
}

/** The training log's cover: black, pebbled, a lime-topped label, chalky thumbprints. */
function logCover(r: () => number): THREE.CanvasTexture {
  const t = canvasTexture(384, 528, (x) => {
    x.fillStyle = '#1b1d20'
    x.fillRect(0, 0, 384, 528)
    for (let i = 0; i < 1800; i++) {
      x.fillStyle = r() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.12)'
      x.fillRect(r() * 384, r() * 528, 2, 2)
    }
    // The elastic band.
    x.fillStyle = '#0b0c0d'
    x.fillRect(318, 0, 20, 528)
    x.fillStyle = 'rgba(255,255,255,0.08)'
    x.fillRect(321, 0, 3, 528)
    // The label.
    x.fillStyle = '#eef0e8'
    x.beginPath()
    x.roundRect(46, 112, 240, 168, 8)
    x.fill()
    x.fillStyle = '#9fd41e'
    x.fillRect(46, 112, 240, 16)
    x.fillStyle = '#16181b'
    x.textAlign = 'center'
    x.font = `900 40px ${SANS}`
    x.fillText('TRAINING', 166, 176)
    x.fillText('LOG', 166, 218)
    x.font = `600 13px ${SANS}`
    x.textAlign = 'left'
    x.fillText('NAME', 64, 256)
    x.fillRect(110, 258, 158, 1.5)
    // Lime tape across a corner.
    x.save()
    x.translate(40, 470)
    x.rotate(-0.7)
    x.fillStyle = 'rgba(200,255,61,0.85)'
    x.fillRect(-60, -14, 150, 28)
    x.restore()
    // Chalk: thumbprints and a smear.
    for (const [cx, cy, s] of [
      [292, 412, 34],
      [96, 360, 26],
      [210, 492, 40],
      [70, 60, 22],
    ] as const) {
      const g = x.createRadialGradient(cx, cy, 2, cx, cy, s)
      g.addColorStop(0, 'rgba(255,255,255,0.22)')
      g.addColorStop(1, 'rgba(255,255,255,0)')
      x.fillStyle = g
      x.beginPath()
      x.ellipse(cx, cy, s, s * 0.75, r(), 0, Math.PI * 2)
      x.fill()
    }
  })
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
  return t
}

/** The heavy bag's leather: black panels stitched down the seams, a lime band, the mark. */
function bagSkin(): THREE.CanvasTexture {
  return canvasTexture(256, 256, (x) => {
    x.fillStyle = '#16171a'
    x.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 900; i++) {
      x.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.2)'
      x.fillRect(Math.random() * 256, Math.random() * 256, 2, 2)
    }
    for (let s = 0; s < 4; s++) {
      const u = s * 64
      x.fillStyle = 'rgba(0,0,0,0.6)'
      x.fillRect(u - 1, 0, 3, 256)
      x.fillStyle = 'rgba(255,255,255,0.14)'
      for (let v = 2; v < 256; v += 8) x.fillRect(u + 3, v, 1.5, 4)
    }
    x.fillStyle = '#9fd41e'
    x.fillRect(0, 14, 256, 10)
    x.fillRect(0, 232, 256, 6)
    // The 24/7 mark, running down the bag, on two sides.
    for (const u of [32, 160]) {
      x.save()
      x.translate(u + 12, 60)
      x.rotate(Math.PI / 2)
      x.fillStyle = '#c8ff3d'
      x.font = `italic 900 30px ${BLACK}`
      x.fillText('24/7', 0, 0)
      x.restore()
    }
  })
}

// ---- the round timer -------------------------------------------------------------------------------
// Red seven-segment digits counting a 3:00 round down, then a minute's rest.
const SEGS: Record<string, string> = { 0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' }
function sevenSeg(x: Ctx, d: string, ox: number, oy: number, w: number, h: number, t: number) {
  const lit = SEGS[d] ?? ''
  const half = h / 2
  const g = t * 0.6
  const seg: Record<string, [number, number, number, number]> = {
    a: [ox + g, oy, w - 2 * g, t],
    b: [ox + w - t, oy + g, t, half - g * 1.4],
    c: [ox + w - t, oy + half + g * 0.4, t, half - g * 1.4],
    d: [ox + g, oy + h - t, w - 2 * g, t],
    e: [ox, oy + half + g * 0.4, t, half - g * 1.4],
    f: [ox, oy + g, t, half - g * 1.4],
    g: [ox + g, oy + half - t / 2, w - 2 * g, t],
  }
  for (const [k, [a, b, c, e]] of Object.entries(seg)) {
    const on = lit.includes(k)
    x.shadowBlur = on ? 10 : 0
    x.fillStyle = on ? '#ff3a2a' : 'rgba(255,40,30,0.08)'
    x.fillRect(a, b, c, e)
  }
}
function paintTimer(x: Ctx, sec: number) {
  const cyc = ((sec % 240) + 240) % 240
  const work = cyc < 180
  const left = work ? 180 - cyc : 240 - cyc
  const m = Math.floor(left / 60)
  const s = left % 60
  x.shadowBlur = 0
  x.fillStyle = '#070708'
  x.fillRect(0, 0, 256, 96)
  x.shadowColor = '#ff2a1f'
  sevenSeg(x, String(m), 18, 13, 40, 70, 9)
  x.shadowBlur = 8
  x.fillStyle = '#ff3a2a'
  x.fillRect(70, 32, 9, 9)
  x.fillRect(70, 56, 9, 9)
  sevenSeg(x, String(Math.floor(s / 10)), 92, 13, 40, 70, 9)
  sevenSeg(x, String(s % 10), 146, 13, 40, 70, 9)
  // Work and rest lamps.
  for (const [y, on, c] of [
    [32, work, '#3dff6a'],
    [64, !work, '#ff3a2a'],
  ] as const) {
    x.shadowColor = c
    x.shadowBlur = on ? 10 : 0
    x.fillStyle = on ? c : 'rgba(255,255,255,0.06)'
    x.beginPath()
    x.arc(220, y, 9, 0, Math.PI * 2)
    x.fill()
  }
  x.shadowBlur = 0
}

export function furnishGym(k: Kit): Furnished {
  const r = k.r

  // ---- looks ----
  const wall = S(0x1e1f23, 'matte')
  // Dark and unlit: the mirror would double any glare off it.
  const ceiling = G(0x0b0c0e, 1)
  const black = S(0x141518, 'satin')
  const charcoal = S(0x26282d, 'satin')
  const rubber = S(0x18191b, 'matte')
  const chrome = S(0xd8dde2, 'chrome')
  const steel = S(0x9aa0a6, 'metal')
  const alu = S(0xc3c8cd, 'metal')
  const leather = S(0x161719, 'satin')
  const lime = S(0x9fd41e, 'satin')
  const limeGlow = G(LIME, 1.25)
  const ply = S(0xc9a56d, 'matte')
  const green = S(0x2f5d34, 'satin')
  const litMat = new THREE.MeshBasicMaterial({ map: k.atlas.texture, vertexColors: true })
  const lit = (region: Region, i = 1): Look => ({ mat: litMat, c: new THREE.Color(i, i, i), r: region })

  // ---- prints (drawn in rows of like heights, so the atlas packs tight) ----
  const A = k.atlas
  const lockerFace = A.draw(128, 340, (x, w, h) => {
    x.fillStyle = '#2b2e33'
    x.fillRect(0, 0, w, h)
    const dw = w / 2
    const dh = h / 4
    for (let j = 0; j < 4; j++) {
      for (let i = 0; i < 2; i++) {
        const ox = i * dw
        const oy = j * dh
        x.fillStyle = 'rgba(0,0,0,0.55)'
        x.fillRect(ox, oy, dw, 2)
        x.fillRect(ox, oy, 2, dh)
        x.fillStyle = 'rgba(255,255,255,0.05)'
        x.fillRect(ox + 2, oy + 2, dw - 4, 2)
        x.fillStyle = 'rgba(0,0,0,0.6)'
        for (let v = 0; v < 4; v++) x.fillRect(ox + 14, oy + 10 + v * 5, dw - 28, 2.5)
        x.fillStyle = '#e8eaec'
        x.fillRect(ox + 22, oy + 36, 20, 11)
        x.fillStyle = '#1b1c1f'
        x.font = `700 9px ${SANS}`
        x.textAlign = 'center'
        x.fillText(String(101 + j * 2 + i), ox + 32, oy + 45)
        x.fillStyle = '#111214'
        x.fillRect(ox + 24, oy + 54, 16, 20)
        x.fillStyle = (i + j) % 3 ? '#9dff3a' : '#ff3a2a'
        x.fillRect(ox + 30, oy + 57, 4, 3)
      }
    }
  })
  const prBoard = A.draw(220, 288, (x, w, h) => {
    x.fillStyle = '#1f2723'
    x.fillRect(0, 0, w, h)
    for (let i = 0; i < 8; i++) {
      const g = x.createRadialGradient(r() * w, r() * h, 2, r() * w, r() * h, 40 + r() * 50)
      g.addColorStop(0, 'rgba(255,255,255,0.06)')
      g.addColorStop(1, 'rgba(255,255,255,0)')
      x.fillStyle = g
      x.fillRect(0, 0, w, h)
    }
    x.fillStyle = 'rgba(245,245,240,0.92)'
    x.textAlign = 'center'
    x.font = `700 28px ${HAND}`
    x.fillText('PR BOARD', w / 2, 38)
    x.font = `500 15px ${CJK}`
    x.fillText('會員個人紀錄', w / 2, 60)
    x.fillRect(16, 70, w - 32, 2)
    x.font = `700 13px ${HAND}`
    const cols = [44, 102, 146, 190]
    ;['NAME', 'SQ', 'BP', 'DL'].forEach((s, i) => x.fillText(s, cols[i]!, 92))
    const rows = [
      ['K.C.', '185', '120', '220'],
      ['M.W.', '110', '65', '140'],
      ['J.L.', '160', '115', '200'],
      ['A.T.', '95', '55', '125'],
      ['S.H.', '140', '100', '190'],
      ['R.Y.', '125', '80', '165'],
    ]
    x.font = `400 16px ${HAND}`
    rows.forEach((row, j) => {
      const y = 122 + j * 26
      row.forEach((s, i) => x.fillText(s, cols[i]!, y))
      x.fillStyle = 'rgba(245,245,240,0.25)'
      x.fillRect(16, y + 8, w - 32, 1)
      x.fillStyle = 'rgba(245,245,240,0.92)'
    })
    x.font = `400 13px ${HAND}`
    x.fillText('new PR? ring the bell!', w / 2, h - 16)
  })
  const holes = A.draw(12, 384, (x, w, h) => {
    x.fillStyle = '#202226'
    x.fillRect(0, 0, w, h)
    x.fillStyle = '#060607'
    for (let y = 10; y < h; y += 16) {
      x.beginPath()
      x.arc(w / 2, y, 3.2, 0, Math.PI * 2)
      x.fill()
    }
  })
  const spine = A.draw(24, 256, (x, w, h) => {
    x.fillStyle = '#1b1d20'
    x.fillRect(0, 0, w, h)
    for (let y = 4; y < h; y += 12) {
      x.fillStyle = '#8e949b'
      x.fillRect(2, y, w - 4, 6)
      x.fillStyle = '#e2e6ea'
      x.fillRect(4, y + 1, w - 8, 2)
    }
  })
  const logo = A.draw(384, 144, (x, w, h) => {
    x.fillStyle = '#141518'
    x.fillRect(0, 0, w, h)
    x.fillStyle = '#c8ff3d'
    x.font = `italic 900 84px ${BLACK}`
    x.fillText('24/7', 18, 100)
    x.fillStyle = '#ffffff'
    x.font = `italic 900 34px ${BLACK}`
    x.fillText('FITNESS', 228, 74)
    x.fillStyle = 'rgba(255,255,255,0.7)'
    x.font = `600 19px ${CJK}`
    x.fillText('24小時健身室', 230, 104)
    x.fillStyle = '#c8ff3d'
    x.fillRect(18, h - 22, w - 36, 4)
  })
  const planks = A.draw(256, 118, (x, w, h) => {
    const n = 6
    const ph = h / n
    for (let i = 0; i < n; i++) {
      x.fillStyle = ['#b98d5a', '#c49863', '#ad8352'][i % 3]!
      x.fillRect(0, i * ph, w, ph)
      x.strokeStyle = 'rgba(90,60,30,0.18)'
      x.lineWidth = 1
      for (let l = 0; l < 4; l++) {
        x.beginPath()
        const y = i * ph + 3 + r() * (ph - 6)
        x.moveTo(0, y)
        x.bezierCurveTo(w * 0.3, y + 2, w * 0.6, y - 2, w, y + 1)
        x.stroke()
      }
      x.fillStyle = 'rgba(40,25,10,0.5)'
      x.fillRect(0, i * ph, w, 1.2)
      x.fillRect(((i * 97) % 180) + 40, i * ph, 1.2, ph)
    }
    // Chalk where the lifter stands.
    const g = x.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, 60)
    g.addColorStop(0, 'rgba(255,255,255,0.25)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    x.fillStyle = g
    x.fillRect(0, 0, w, h)
  })
  const stencil = (n: string) =>
    A.draw(128, 128, (x, w, h) => {
      x.fillStyle = '#c9a56d'
      x.fillRect(0, 0, w, h)
      x.strokeStyle = 'rgba(110,70,30,0.2)'
      for (let l = 0; l < 9; l++) {
        x.beginPath()
        const y = r() * h
        x.moveTo(0, y)
        x.bezierCurveTo(w * 0.4, y + 6, w * 0.6, y - 6, w, y)
        x.stroke()
      }
      // The hand hold, then the number.
      x.fillStyle = '#3a2a18'
      x.beginPath()
      x.roundRect(w / 2 - 22, 14, 44, 13, 6)
      x.fill()
      x.fillStyle = '#16181b'
      x.textAlign = 'center'
      x.font = `900 58px ${BLACK}`
      x.fillText(n, w / 2, 92)
      x.fillStyle = '#9fd41e'
      x.fillRect(16, 104, w - 32, 6)
    })
  const plyo24 = stencil('24')
  const plyo20 = stencil('20')
  const rerack = A.draw(192, 48, (x, w, h) => {
    x.fillStyle = '#111214'
    x.fillRect(0, 0, w, h)
    x.fillStyle = '#c8ff3d'
    x.fillRect(0, 0, 6, h)
    x.fillStyle = '#ffffff'
    x.font = `800 15px ${SANS}`
    x.fillText('RE-RACK YOUR WEIGHTS', 16, 21)
    x.fillStyle = 'rgba(255,255,255,0.65)'
    x.font = `500 13px ${CJK}`
    x.fillText('用完請放回原位', 16, 40)
  })
  const water = A.draw(96, 32, (x, w, h) => {
    x.fillStyle = '#0d1a24'
    x.fillRect(0, 0, w, h)
    x.fillStyle = '#ffffff'
    x.font = `600 13px ${CJK}`
    x.fillText('飲用水', 8, 21)
    x.fillStyle = '#c8ff3d'
    x.font = `800 10px ${SANS}`
    x.fillText('WATER', 54, 20)
  })
  const polaroids = [
    // A loaded bar on the floor.
    (x: Ctx) => {
      x.fillStyle = '#2a2d33'
      x.fillRect(0, 0, 54, 54)
      x.fillStyle = '#16171a'
      x.fillRect(0, 38, 54, 16)
      x.fillStyle = '#c8ccd0'
      x.fillRect(4, 33, 46, 2)
      for (const px of [8, 42]) {
        x.fillStyle = '#1d4fb3'
        x.fillRect(px, 20, 5, 28)
      }
    },
    // A trail up a hill at sunrise.
    (x: Ctx) => {
      const g = x.createLinearGradient(0, 0, 0, 54)
      g.addColorStop(0, '#ffb36b')
      g.addColorStop(1, '#ffe2b0')
      x.fillStyle = g
      x.fillRect(0, 0, 54, 54)
      x.fillStyle = '#3d5c3a'
      x.beginPath()
      x.moveTo(0, 54)
      x.lineTo(0, 34)
      x.lineTo(22, 16)
      x.lineTo(54, 38)
      x.lineTo(54, 54)
      x.fill()
    },
    // A medal on its ribbon.
    (x: Ctx) => {
      x.fillStyle = '#e9e4da'
      x.fillRect(0, 0, 54, 54)
      x.fillStyle = '#c0242f'
      x.fillRect(19, 0, 7, 28)
      x.fillStyle = '#1d3fb3'
      x.fillRect(28, 0, 7, 28)
      x.fillStyle = '#d9a93e'
      x.beginPath()
      x.arc(27, 36, 11, 0, Math.PI * 2)
      x.fill()
    },
    // A finish arch.
    (x: Ctx) => {
      x.fillStyle = '#8fc4e8'
      x.fillRect(0, 0, 54, 54)
      x.fillStyle = '#6d6f73'
      x.fillRect(0, 40, 54, 14)
      x.fillStyle = '#ff6a2b'
      x.fillRect(6, 10, 6, 32)
      x.fillRect(42, 10, 6, 32)
      x.fillRect(6, 8, 42, 10)
      x.fillStyle = '#fff'
      x.fillRect(16, 11, 22, 3)
    },
    // A night run along the harbour.
    (x: Ctx) => {
      x.fillStyle = '#141a33'
      x.fillRect(0, 0, 54, 54)
      for (let i = 0; i < 7; i++) {
        x.fillStyle = '#0a0d1c'
        const bh = 12 + ((i * 7) % 20)
        x.fillRect(i * 8, 36 - bh, 7, bh)
        x.fillStyle = '#ffcf7a'
        x.fillRect(i * 8 + 2, 38 - bh, 2, 2)
      }
      x.fillStyle = '#1d3f6a'
      x.fillRect(0, 36, 54, 18)
    },
    // A stack of plates.
    (x: Ctx) => {
      x.fillStyle = '#3a3d44'
      x.fillRect(0, 0, 54, 54)
      ;['#c0242f', '#1d4fb3', '#e8c43a', '#2aa84a'].forEach((c, i) => {
        x.fillStyle = c
        x.fillRect(8 + i * 3, 42 - i * 9, 38 - i * 6, 8)
      })
    },
  ].map((paint) =>
    A.draw(64, 76, (x, w, h) => {
      x.fillStyle = '#f4f2ec'
      x.fillRect(0, 0, w, h)
      x.save()
      x.translate(5, 5)
      x.beginPath()
      x.rect(0, 0, 54, 54)
      x.clip()
      paint(x)
      x.restore()
      x.strokeStyle = 'rgba(30,40,60,0.6)'
      x.lineWidth = 1.2
      x.beginPath()
      x.moveTo(12, 67)
      x.lineTo(30 + r() * 20, 66)
      x.stroke()
    }),
  )

  // ---- the room ----
  const tiles = canvasTexture(512, 512, (x) => {
    // Rubber tiles, a metre each, flecked grey with the odd lime fleck; dark seams between.
    for (let a = 0; a < 2; a++) {
      for (let b = 0; b < 2; b++) {
        const v = 20 + Math.floor(r() * 4)
        x.fillStyle = `rgb(${v},${v + 1},${v + 3})`
        x.fillRect(a * 256, b * 256, 256, 256)
        for (let i = 0; i < 2200; i++) {
          const c = r()
          x.fillStyle = c > 0.985 ? 'rgba(200,255,61,0.35)' : c > 0.6 ? `rgba(200,205,210,${0.06 + r() * 0.12})` : `rgba(0,0,0,${0.1 + r() * 0.2})`
          x.fillRect(a * 256 + r() * 256, b * 256 + r() * 256, 1 + r() * 2, 1 + r() * 2)
        }
      }
    }
    x.fillStyle = 'rgba(0,0,0,0.6)'
    for (let i = 0; i <= 2; i++) {
      x.fillRect(i * 256 - 1, 0, 2, 512)
      x.fillRect(0, i * 256 - 1, 512, 2)
    }
  })
  tiles.repeat.set(DEPTH / 2, HALF)
  k.plane(DEPTH, HALF * 2, M(new THREE.MeshStandardMaterial({ map: tiles, roughness: 0.92 })), -DEPTH / 2, FLOOR + 0.004, 0, 'up')
  k.plane(HALF * 2, H, wall, -DEPTH, FLOOR + H / 2, 0, 'x')
  k.plane(DEPTH, H, wall, -DEPTH / 2, FLOOR + H / 2, -HALF, 'z')
  k.plane(DEPTH, H, wall, -DEPTH / 2, FLOOR + H / 2, HALF, '-z')
  k.plane(DEPTH, HALF * 2, ceiling, -DEPTH / 2, FLOOR + H, 0, 'down')
  k.box(0.02, 0.08, HALF * 2, black, -DEPTH + 0.01, FLOOR + 0.04, 0)
  for (const s of [-1, 1]) k.box(DEPTH, 0.08, 0.02, black, -DEPTH / 2, FLOOR + 0.04, s * (HALF - 0.01))
  k.fade(HALF * 2, 0.45, -DEPTH + 0.01, FLOOR + H - 0.01, 0, [0, 0, 1], [0, -1, 0], 0.35)
  k.fade(HALF * 2, 0.35, -DEPTH + 0.01, FLOOR + 0.006, 0, [0, 0, 1], [1, 0, 0], 0.35)
  for (const s of [-1, 1]) k.fade(DEPTH, 0.3, -DEPTH / 2, FLOOR + 0.006, s * (HALF - 0.01), [1, 0, 0], [0, 0, -s], 0.3)

  // Cool white strips overhead, in black housings, kept dim: the mirror doubles them.
  for (const z of [-2.1, 0.3, 2.4]) {
    k.box(3.48, 0.04, 0.1, black, -2.2, FLOOR + H - 0.02, z)
    k.box(3.4, 0.02, 0.05, G(0xeaf2ff, 1.15), -2.2, FLOOR + H - 0.045, z)
    k.pool(3.8, 1.7, 0xdfe9ff, 0.05, -2.2, FLOOR + 0.007, z, 'up')
  }

  // ---- the back wall: the mirror, its lime line, the round timer and a sign ----
  k.group(-DEPTH, FLOOR, 0, Math.PI / 2, () => {
    k.plane(6.8, 2.2, M(new THREE.MeshStandardMaterial({ color: 0x7d8288, roughness: 0.55, metalness: 0.35, envMapIntensity: 0.2 })), 0, 1.4, 0.02, 'z')
    for (const y of [0.29, 2.51]) k.box(6.84, 0.025, 0.035, alu, 0, y, 0.0175)
    k.box(6.8, 0.014, 0.014, limeGlow, 0, 2.55, 0.03)
    k.pool(7.2, 0.5, LIME, 0.18, 0, 2.6, 0.003, 'z')
    // The timer over the platform.
    k.box(0.66, 0.27, 0.05, black, -0.55, 2.76, 0.025)
    k.pool(0.9, 0.5, 0xff2a1f, 0.18, -0.55, 2.76, 0.003, 'z')
    // Over the dumbbells.
    k.box(0.6, 0.16, 0.02, black, 1.45, 2.76, 0.01)
    k.plane(0.57, 0.1425, lit(rerack, 0.95), 1.45, 2.76, 0.0205, 'z')
  })
  const timerTex = canvasTexture(256, 96, (x) => paintTimer(x, 0))
  timerTex.wrapS = timerTex.wrapT = THREE.ClampToEdgeWrapping
  const timerCtx = (timerTex.image as HTMLCanvasElement).getContext('2d')!
  const timerMat = new THREE.MeshBasicMaterial({ map: timerTex, color: new THREE.Color(1.25, 1.25, 1.25) })
  k.group(-DEPTH, FLOOR, 0, Math.PI / 2, () => k.plane(0.6, 0.225, M(timerMat), -0.55, 2.76, 0.0505, 'z'))

  // ---- the platform ----
  k.box(PLAT.w, PLAT.t, PLAT.d, rubber, PLAT.x, FLOOR + PLAT.t / 2, PLAT.z)
  k.plane(PLAT.w - 0.02, 1.1, k.P(planks), PLAT.x, PT + 0.0005, PLAT.z, 'up')
  for (const s of [-1, 1]) k.box(PLAT.w - 0.02, 0.004, 0.02, black, PLAT.x, PT + 0.001, PLAT.z + s * 0.56)
  k.pool(2.6, 2.6, 0xe8f0ff, 0.07, PLAT.x, PT + 0.002, PLAT.z, 'up')

  // ---- the power rack ----
  const U = 0.075
  {
    const zs = [RACK.z0, RACK.z1]
    const mid = (RACK.front + RACK.back) / 2
    const deep = RACK.front - RACK.back
    k.shadow(deep + 0.5, RACK.z1 - RACK.z0 + 0.5, mid, PT + 0.003, PLAT.z, 0.5)
    for (const x of [RACK.front, RACK.back]) for (const z of zs) k.box(U, RACK.h, U, black, x, PT + RACK.h / 2, z)
    // The holes up the front uprights.
    for (const z of zs) k.plane(0.03, 2.1, k.P(holes), RACK.front + U / 2 + 0.0005, PT + 1.15, z, 'x')
    // Feet, the tops, the back crossmember, the pull-up bar across the front.
    for (const z of zs) {
      k.box(deep + 0.12, 0.05, U, black, mid, PT + 0.025, z)
      k.box(deep, U, U, black, mid, PT + RACK.h - U / 2, z)
    }
    k.box(U, U, RACK.z1 - RACK.z0, black, RACK.back, PT + RACK.h - U / 2, PLAT.z)
    k.box(U, 0.05, RACK.z1 - RACK.z0, black, RACK.back, PT + 0.025, PLAT.z)
    k.cyl(0.017, RACK.z1 - RACK.z0 + 0.24, chrome, RACK.front + 0.02, PT + RACK.h - 0.04, PLAT.z, { seg: 10, rot: [Math.PI / 2, 0, 0] })
    // Lime J-hooks, and the safety arms through both uprights.
    for (const z of zs) {
      k.box(0.07, 0.11, 0.07, lime, RACK.front + U / 2 + 0.035, PT + RACK.hook, z)
      k.box(0.03, 0.06, 0.07, lime, RACK.front + U / 2 + 0.085, PT + RACK.hook + 0.04, z)
      k.box(deep + 0.25, 0.05, 0.05, steel, mid + 0.05, PT + RACK.safety, z)
    }
    // Plate horns on the back uprights, pointing out, with plates stored on them.
    const stored: Array<[number, number, number[]]> = [
      [-1, 0.29, [0x2aa84a, 0x2aa84a]],
      [-1, 0.8, [0x1b1c1f, 0x1b1c1f, 0x1b1c1f]],
      [1, 0.29, [0xc0242f, 0x1d4fb3]],
      [1, 0.8, [0xe9e9e6, 0xe9e9e6]],
    ]
    for (const [s, y, cs] of stored) {
      const z0 = s < 0 ? RACK.z0 - U / 2 : RACK.z1 + U / 2
      k.cyl(0.025, 0.24, steel, RACK.back, PT + y, z0 + s * 0.12, { seg: 10, rot: [Math.PI / 2, 0, 0] })
      cs.forEach((c, i) => {
        const t = 0.055
        k.cyl(c === 0xe9e9e6 ? 0.2 : 0.225, t, S(c, 'matte'), RACK.back, PT + y, z0 + s * (0.02 + t / 2 + i * (t + 0.004)), { seg: 28, rot: [Math.PI / 2, 0, 0] })
      })
    }
    // A lifting belt hung on a peg on the back upright.
    const bz = RACK.z1 + U / 2
    k.cyl(0.012, 0.09, steel, RACK.back, PT + 1.72, bz + 0.045, { seg: 8, rot: [Math.PI / 2, 0, 0] })
    k.add(new THREE.TorusGeometry(0.06, 0.012, 6, 14, Math.PI), S(0x6a3a1e, 'satin'), RACK.back, PT + 1.7, bz + 0.06, undefined, [1, 1, 4])
    for (const s of [-1, 1]) k.box(0.022, 0.42, 0.1, S(0x6a3a1e, 'satin'), RACK.back + s * 0.06, PT + 1.49, bz + 0.06)
    k.box(0.07, 0.06, 0.012, chrome, RACK.back + 0.06, PT + 1.3, bz + 0.112)
  }

  // ---- the bar on the hooks, loaded: red, blue and yellow bumpers each side ----
  {
    k.cyl(0.014, 1.31, chrome, BAR.x, BAR.y, BAR.z, { seg: 10, rot: [Math.PI / 2, 0, 0] })
    for (const s of [-1, 1]) {
      k.cyl(0.025, 0.43, S(0x9ca2a8, 'satin'), BAR.x, BAR.y, BAR.z + s * 0.885, { seg: 12, rot: [Math.PI / 2, 0, 0] })
      k.cyl(0.04, 0.025, chrome, BAR.x, BAR.y, BAR.z + s * 0.66, { seg: 14, rot: [Math.PI / 2, 0, 0] })
      let at = 0.685
      for (const [c, t] of [
        [0xc0242f, 0.067],
        [0x1d4fb3, 0.054],
        [0xe8c43a, 0.042],
      ] as const) {
        k.cyl(0.225, t, S(c, 'matte'), BAR.x, BAR.y, BAR.z + s * (at + t / 2), { seg: 32, rot: [Math.PI / 2, 0, 0] })
        k.cyl(0.05, t + 0.006, chrome, BAR.x, BAR.y, BAR.z + s * (at + t / 2), { seg: 14, rot: [Math.PI / 2, 0, 0] })
        at += t + 0.002
      }
      k.cyl(0.036, 0.03, lime, BAR.x, BAR.y, BAR.z + s * (at + 0.015), { seg: 14, rot: [Math.PI / 2, 0, 0] })
    }
  }

  // ---- a bucket of chalk at the side of the platform, chalk on the floor round it ----
  k.group(-2.3, PT, 1.45, 0, () => {
    k.shadow(0.45, 0.45, 0, 0.003, 0, 0.5)
    k.pool(0.7, 0.7, 0xffffff, 0.08, 0, 0.004, 0, 'up')
    k.cyl(0.15, 0.26, S(0x24262b, 'satin'), 0, 0.13, 0, { r2: 0.13, seg: 18, open: true })
    k.cyl(0.13, 0.004, black, 0, 0.002, 0, { seg: 18 })
    k.ring(0.15, 0.008, black, 0, 0.26, 0, [Math.PI / 2, 0, 0], Math.PI * 2, 20)
    k.ball(0.14, S(0xf2f2ee, 'matte'), 0, 0.2, 0, [1, 0.35, 1], 14)
    k.box(0.08, 0.05, 0.07, S(0xf6f6f2, 'matte'), 0.03, 0.24, -0.02, [0, 0.4, 0])
  })

  // ---- the plyo box, with the log on it ----
  k.shadow(BOX.w + 0.25, BOX.d + 0.25, BOX.x, FLOOR + 0.005, BOX.z, 0.55)
  k.box(BOX.w, BOX.h, BOX.d, ply, BOX.x, FLOOR + BOX.h / 2, BOX.z)
  k.plane(BOX.d - 0.04, BOX.h - 0.04, k.P(plyo24), BOX.x + BOX.w / 2 + 0.0005, FLOOR + BOX.h / 2, BOX.z, 'x')
  k.plane(BOX.w - 0.04, BOX.h - 0.04, k.P(plyo20), BOX.x, FLOOR + BOX.h / 2, BOX.z - BOX.d / 2 - 0.0005, '-z')

  // ---- the heavy bag's bracket (the bag itself moves: it's a real object, below) ----
  k.box(0.26, 0.02, 0.26, black, BAG.x, FLOOR + H - 0.01, BAG.z)
  k.shadow(0.7, 0.7, BAG.x, FLOOR + 0.005, BAG.z, 0.35)

  // ---- the flat bench, the gloves left on it ----
  k.group(BENCH.x, FLOOR, BENCH.z, 0, () => {
    k.shadow(0.6, 1.4, 0, 0.005, 0, 0.5)
    k.box(0.3, 0.075, 1.15, leather, 0, 0.42, 0)
    k.box(0.26, 0.02, 1.1, black, 0, 0.372, 0)
    k.box(0.06, 0.06, 0.95, black, 0, 0.2, 0)
    for (const s of [-1, 1]) {
      k.box(0.05, 0.36, 0.05, black, 0, 0.2, s * 0.47)
      k.box(0.42, 0.05, 0.06, black, 0, 0.025, s * 0.47)
    }
    // Boxing gloves: red, one lying on the other.
    for (const [gx, gy, gz, ry, rz] of [
      [0.0, 0.53, 0.28, 0.3, 0.0],
      [0.03, 0.6, 0.18, -0.5, 0.5],
    ] as const) {
      k.group(gx, gy, gz, ry, () => {
        k.ball(0.075, S(0xb3141f, 'gloss'), 0, 0, 0, [1, 0.8, 1.35], 14)
        k.ball(0.032, S(0xb3141f, 'gloss'), 0.06, 0.02, 0.02, [1, 1, 1.6], 10)
        k.cyl(0.055, 0.08, S(0xeeeeea, 'satin'), 0, -0.005, -0.12, { seg: 14, rot: [Math.PI / 2, 0, 0] })
      }, 0, rz)
    }
  })

  // ---- the dumbbells: two tiers along the mirror, heavier at the bottom ----
  {
    const z0 = -0.62
    const z1 = -3.06
    for (const z of [z0, (z0 + z1) / 2, z1]) {
      k.box(0.5, 0.06, 0.05, black, -3.89, FLOOR + 0.03, z)
      k.box(0.05, 0.72, 0.05, black, -4.05, FLOOR + 0.36, z)
      k.box(0.05, 0.36, 0.05, black, -3.7, FLOOR + 0.18, z)
      // Arms out to each tier's rails.
      k.box(0.34, 0.04, 0.04, black, -3.83, FLOOR + 0.3, z)
      k.box(0.3, 0.04, 0.04, black, -3.97, FLOOR + 0.66, z)
    }
    const tiers = [
      { y: 0.34, x: -3.82, rails: [-3.68, -3.96], r0: 0.07, r1: 0.095 },
      { y: 0.7, x: -3.97, rails: [-3.86, -4.1], r0: 0.045, r1: 0.068 },
    ]
    for (const t of tiers) {
      for (const rx of t.rails) k.box(0.035, 0.035, z0 - z1 + 0.05, steel, rx, FLOOR + t.y, (z0 + z1) / 2)
      let z = z0 - 0.05
      for (let i = 0; ; i++) {
        const rad = t.r0 + (t.r1 - t.r0) * Math.min(1, i / 6)
        if (z - 4 * rad - 0.02 < z1) break
        for (let p = 0; p < 2; p++) {
          const dz = z - rad
          const y = FLOOR + t.y + 0.0175 + rad * 0.87
          const hl = 0.045 + (rad - 0.045) * 1.6
          k.cyl(0.016, 0.14, chrome, t.x, y, dz, { seg: 8, rot: [0, 0, Math.PI / 2] })
          for (const s of [-1, 1]) k.cyl(rad, hl, rubber, t.x + s * (0.07 + hl / 2), y, dz, { seg: 6, rot: [0, 0, Math.PI / 2] })
          z -= 2 * rad + 0.012
        }
        z -= 0.05
      }
    }
    k.shadow(0.7, z0 - z1 + 0.4, -3.9, FLOOR + 0.005, (z0 + z1) / 2, 0.5)
  }

  // ---- treadmills facing the window ----
  const treadmill = (z: number) =>
    k.group(-0.4, FLOOR, z, 0, () => {
      k.shadow(2.1, 1.0, -0.9, 0.005, 0, 0.55)
      k.box(0.32, 0.26, 0.8, black, -0.16, 0.13, 0)
      k.box(1.55, 0.14, 0.8, charcoal, -1.1, 0.1, 0)
      k.plane(1.5, 0.52, S(0x0d0e0f, 'matte'), -1.1, 0.171, 0, 'up')
      for (const s of [-1, 1]) k.box(1.55, 0.02, 0.13, S(0x55585e, 'satin'), -1.1, 0.18, s * 0.335)
      for (const s of [-1, 1]) {
        k.box(0.06, 1.12, 0.06, black, -0.16, 0.8, s * 0.37, [0, 0, 0.12])
        k.cyl(0.018, 0.5, steel, -0.45, 1.06, s * 0.37, { seg: 8, rot: [0, 0, Math.PI / 2] })
      }
      k.group(
        -0.26,
        1.36,
        0,
        0,
        () => {
          k.box(0.26, 0.09, 0.8, black, 0, 0, 0)
          k.plane(0.18, 0.5, G(0x0f2a14, 1), 0, 0.0455, 0, 'up')
          k.box(0.01, 0.006, 0.42, limeGlow, -0.07, 0.048, 0)
        },
        0,
        0.5,
      )
    })
  TREADS.forEach(treadmill)

  // ---- the left wall: the journey board, polaroids on a string, the PR board ----
  const boardTex = journeyBoard(r)
  const boardMat = new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.45, emissive: 0xffffff, emissiveMap: boardTex, emissiveIntensity: 0.28 })
  boardMat.userData.flat = true
  k.group(0, FLOOR, HALF, Math.PI, () => {
    const { x: bx, y: by, w: bw, h: bh } = BOARD
    k.box(bw, bh, 0.02, alu, bx, by, 0.01)
    k.plane(bw - 0.04, bh - 0.04, M(boardMat), bx, by, 0.0205, 'z')
    k.pool(bw + 0.8, bh + 0.7, 0xeaf2ff, 0.12, bx, by, 0.003, 'z')
    // The marker tray, markers and an eraser.
    k.box(1.1, 0.02, 0.07, alu, bx, by - bh / 2 - 0.02, 0.04)
    ;[0x1d3f8a, 0xc2362b, 0x222831, 0x4f9a12].forEach((c, i) => k.cyl(0.009, 0.13, S(c, 'satin'), bx - 0.4 + i * 0.09, by - bh / 2 - 0.001, 0.045, { seg: 8, rot: [0, 0, Math.PI / 2] }))
    k.box(0.13, 0.04, 0.05, S(0x2b2e33, 'satin'), bx + 0.32, by - bh / 2 + 0.01, 0.045)
    // The polaroids, clipped to a string that sags between two pins.
    const half = 0.86
    const sag = (lx: number) => 2.62 - 0.07 * (1 - ((lx - bx) / half) ** 2)
    const n = 10
    for (let i = 0; i < n; i++) {
      const a = bx - half + (i * 2 * half) / n
      const b = a + (2 * half) / n
      const ya = sag(a)
      const yb = sag(b)
      k.box(Math.hypot(b - a, yb - ya), 0.004, 0.004, S(0xd8d2c4, 'matte'), (a + b) / 2, (ya + yb) / 2, 0.012, [0, 0, Math.atan2(yb - ya, b - a)])
    }
    for (const s of [-1, 1]) k.ball(0.012, chrome, bx + s * half, 2.62, 0.01, undefined, 8)
    polaroids.forEach((p, i) => {
      const px = bx - 0.7 + i * 0.28
      k.group(px, sag(px), 0.016, 0, () => {
        k.plane(0.13, 0.155, k.P(p), 0, -0.085, 0, 'z')
        k.box(0.018, 0.03, 0.008, S(0x8a6a3a, 'satin'), 0, -0.006, 0.005)
      }, 0, (r() - 0.5) * 0.16)
    })
    // The members' PR board, chalked.
    k.box(CHALK.w + 0.05, CHALK.h + 0.05, 0.025, S(0x5a3a22, 'satin'), CHALK.x, CHALK.y, 0.0125)
    k.plane(CHALK.w, CHALK.h, k.P(prBoard), CHALK.x, CHALK.y, 0.0255, 'z')
    k.box(CHALK.w, 0.02, 0.05, S(0x5a3a22, 'satin'), CHALK.x, CHALK.y - CHALK.h / 2 - 0.03, 0.035)
    for (let i = 0; i < 3; i++) k.cyl(0.006, 0.06, S(0xf4f4f0, 'matte'), CHALK.x - 0.2 + i * 0.07, CHALK.y - CHALK.h / 2 - 0.015, 0.035, { seg: 6, rot: [0, 0, Math.PI / 2] })
  })

  // ---- the right wall: the lime stripe and the 24/7 mark; lockers, water, the rower ----
  k.group(0, FLOOR, -HALF, 0, () => {
    k.box(3.9, 0.06, 0.02, limeGlow, -2.2, 2.45, 0.012)
    k.pool(4.4, 0.6, LIME, 0.22, -2.2, 2.45, 0.003, 'z')
    k.box(1.64, 0.64, 0.02, black, -2.4, 1.98, 0.01)
    k.plane(1.6, 0.6, lit(logo, 1.0), -2.4, 1.98, 0.0205, 'z')
    // Lockers on a black plinth.
    k.box(0.7, 0.08, 0.42, black, -0.6, 0.04, 0.21)
    k.box(0.7, 1.85, 0.45, S(0x2b2e33, 'satin'), -0.6, 0.08 + 0.925, 0.225)
    k.plane(0.68, 1.83, k.P(lockerFace), -0.6, 0.08 + 0.925, 0.4505, 'z')
    k.shadow(0.9, 0.6, -0.6, 0.005, 0.3, 0.5)
    // A water fountain with a bottle filler above it.
    k.box(0.38, 0.9, 0.32, steel, -1.25, 0.45, 0.16)
    k.box(0.42, 0.06, 0.36, chrome, -1.25, 0.93, 0.18)
    k.plane(0.3, 0.24, S(0x3a3e44, 'metal'), -1.25, 0.961, 0.18, 'up')
    k.cyl(0.012, 0.06, chrome, -1.25, 0.99, 0.12, { seg: 8 })
    k.box(0.34, 0.5, 0.06, steel, -1.25, 1.35, 0.03)
    k.plane(0.22, 0.073, lit(water, 0.95), -1.25, 1.52, 0.0605, 'z')
    k.box(0.06, 0.012, 0.01, limeGlow, -1.25, 1.42, 0.062)
    k.shadow(0.6, 0.5, -1.25, 0.005, 0.2, 0.5)
    // The rower: flywheel at the front, the rail running back, a seat, foot plates, a little screen.
    k.group(0, 0, 0.42, 0, () => {
      k.shadow(2.2, 0.7, -2.6, 0.005, 0, 0.5)
      k.cyl(0.24, 0.13, black, -1.75, 0.45, 0, { seg: 24, rot: [Math.PI / 2, 0, 0] })
      k.cyl(0.2, 0.135, charcoal, -1.75, 0.45, 0, { seg: 24, rot: [Math.PI / 2, 0, 0] })
      k.box(0.1, 0.24, 0.5, black, -1.72, 0.12, 0)
      k.box(1.7, 0.05, 0.1, steel, -2.68, 0.33, 0, [0, 0, 0.05])
      k.box(0.06, 0.28, 0.42, black, -3.48, 0.14, 0)
      k.box(0.3, 0.06, 0.3, black, -2.7, 0.4, 0)
      for (const s of [-1, 1]) k.box(0.2, 0.02, 0.12, charcoal, -2.0, 0.34, s * 0.09, [0, 0, 0.75])
      k.box(0.03, 0.62, 0.03, black, -1.86, 0.85, 0, [0, 0, 0.32])
      k.box(0.04, 0.12, 0.16, black, -1.98, 1.16, 0)
      k.plane(0.12, 0.09, G(0x0f2a14, 1), -2.001, 1.16, 0, '-x')
      k.box(0.04, 0.04, 0.5, black, -1.98, 0.58, 0)
    })
  })

  // ---- the plant by the door, outside the glass ----
  k.group(0.45, FLOOR, -HALF + 0.6, 0, () => {
    k.shadow(0.7, 0.7, 0, 0.005, 0, 0.5)
    k.cyl(0.22, 0.42, S(0x2c2e33, 'satin'), 0, 0.21, 0, { r2: 0.18, seg: 18 })
    k.cyl(0.2, 0.01, S(0x2a1d14, 'matte'), 0, 0.41, 0, { seg: 18 })
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2 + r()
      const d = 0.03 + r() * 0.1
      const h = 0.45 + r() * 0.45
      k.box(0.06, h, 0.012, green, Math.cos(a) * d, 0.41 + h / 2, Math.sin(a) * d, [Math.sin(a) * 0.18, -a, Math.cos(a) * 0.18])
    }
  })

  // ---- going in: the journey board and the training log glow; the bag swings ----
  const root = new THREE.Group()
  const hotspots: Hotspot[] = []

  // My training journey: you walk up to the board.
  {
    const wallGroup = place(root, 0, FLOOR, HALF, Math.PI)
    const { x: bx, y: by, w: bw, h: bh } = BOARD
    const glow = glowMesh(bw + 0.2, bh + 0.2)
    glow.position.set(bx, by, 0.035)
    const hit = hitBox(bw, bh, 0.1)
    hit.position.set(bx, by, 0.05)
    const anchor = new THREE.Object3D()
    anchor.position.set(bx, by + bh / 2 + 0.12, 0.1)
    wallGroup.add(glow, hit, anchor)
    wallGroup.updateMatrix()
    const iw = (bw - 0.04) / 2
    const ih = (bh - 0.04) / 2
    const z = 0.021
    const surface = [
      new THREE.Vector3(bx - iw, by + ih, z),
      new THREE.Vector3(bx + iw, by + ih, z),
      new THREE.Vector3(bx - iw, by - ih, z),
      new THREE.Vector3(bx + iw, by - ih, z),
    ].map((c) => c.applyMatrix4(wallGroup.matrix))
    hotspots.push({ id: 'journey', label: 'My training journey', hit, glow, anchor, page: 'timeline', approach: { surface } })
  }

  // My lifts: the training log comes up off the plyo box and opens.
  {
    const book = new Book(0.2, 0.26, 0.022, { cover: logCover(r), atlas: k.atlas.texture, spine, binding: 0x1b1d20 })
    // Lying flat, its head pointing away from where you stand.
    const holder = place(root, BOX.x, FLOOR + BOX.h, BOX.z, 2.35)
    book.root.rotation.x = -Math.PI / 2
    book.root.position.set(0, book.t / 2, 0)
    holder.add(book.root)
    const glow = glowMesh(BOX.w + 0.16, BOX.d + 0.16)
    glow.rotation.x = -Math.PI / 2
    glow.position.set(BOX.x, FLOOR + BOX.h + 0.004, BOX.z)
    const hit = hitBox(BOX.w + 0.05, BOX.h + 0.1, BOX.d + 0.05)
    hit.position.set(BOX.x, FLOOR + (BOX.h + 0.1) / 2, BOX.z)
    const anchor = new THREE.Object3D()
    anchor.position.set(BOX.x, FLOOR + BOX.h + 0.32, BOX.z)
    root.add(glow, hit, anchor)
    hotspots.push({ id: 'lifts', label: 'My lifts', hit, glow, anchor, page: 'log', sounds: { start: 'clank', open: 'open', shut: 'shut' }, fly: { item: book, out: new THREE.Vector3(0, 0, 0.12) } })
  }

  // The heavy bag: hung from a swivel, four chains to its top; click it and it swings.
  const pivot = new THREE.Group()
  pivot.position.set(BAG.x, FLOOR + H - 0.03, BAG.z)
  root.add(pivot)
  const chainMat = new THREE.MeshStandardMaterial({ color: 0x6f747a, metalness: 0.8, roughness: 0.35 })
  const capMat = new THREE.MeshStandardMaterial({ color: 0x101113, roughness: 0.5 })
  const rodMesh = (a: THREE.Vector3, b: THREE.Vector3, rad: number) => {
    const d = b.clone().sub(a)
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, d.length(), 6), chainMat)
    m.position.copy(a).add(b).multiplyScalar(0.5)
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())
    pivot.add(m)
  }
  const TOP = -1.25
  const LEN = 1.0
  rodMesh(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -0.85, 0), 0.008)
  const swivel = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.008, 6, 12), chainMat)
  swivel.position.y = -0.87
  pivot.add(swivel)
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4
    rodMesh(new THREE.Vector3(0, -0.89, 0), new THREE.Vector3(Math.cos(a) * 0.14, TOP, Math.sin(a) * 0.14), 0.005)
  }
  const bagMat = new THREE.MeshStandardMaterial({ map: bagSkin(), roughness: 0.5 })
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, LEN, 24, 1, true), bagMat)
  body.position.y = TOP - LEN / 2
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.172, 0.172, 0.04, 24), capMat)
  cap.position.y = TOP
  const foot = new THREE.Mesh(new THREE.SphereGeometry(0.17, 24, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), capMat)
  foot.scale.y = 0.3
  foot.position.y = TOP - LEN
  pivot.add(body, cap, foot)
  const bagHit = hitBox(0.44, LEN + 0.1, 0.44)
  bagHit.position.y = TOP - LEN / 2
  pivot.add(bagHit)
  const swing = { x: 0, z: 0, vx: 0, vz: 0, tw: 0, vt: 0 }
  const q = new THREE.Quaternion()
  const bag: Toy = {
    hit: bagHit,
    sound: 'thud',
    poke(dir) {
      // Into the bag's own space, flat: it swings away from you.
      const d = dir.clone().applyQuaternion(root.getWorldQuaternion(q).invert())
      d.y = 0
      if (d.lengthSq() < 1e-6) return
      d.normalize()
      const cap2 = 0.5
      swing.vx = THREE.MathUtils.clamp(swing.vx + d.x * 0.3, -cap2, cap2)
      swing.vz = THREE.MathUtils.clamp(swing.vz + d.z * 0.3, -cap2, cap2)
      swing.vt += (Math.random() - 0.5) * 0.9
    },
  }

  let last = -1
  let second = -1
  return {
    light: { color: 0xf2f8ff, intensity: 10, at: [-2.2, FLOOR + 2.5, 0.3] },
    // In the front right corner, looking across: the journey board on the left wall, the rack
    // ahead, the plyo box with the log on it nearer, to the right.
    visit: { eye: new THREE.Vector3(-0.5, 1.65, -2.3), look: new THREE.Vector3(-3.15, 1.11, 1.21), via: new THREE.Vector3(-0.15, 1.62, -0.35), hotspots, toys: [bag], root },
    update(time) {
      let left = last < 0 ? 0 : Math.min(0.5, Math.max(0, time - last))
      last = time
      // The bag: a damped pendulum both ways, and a little twist on its swivel; stepped a sixtieth
      // of a second at a time, so a slow frame doesn't slow it down.
      const W2 = 2.3 * 2.3
      const DAMP = 0.5
      while (left > 0) {
        const dt = Math.min(left, 1 / 60)
        left -= dt
        swing.vx += (-W2 * swing.x - DAMP * swing.vx) * dt
        swing.vz += (-W2 * swing.z - DAMP * swing.vz) * dt
        swing.vt += (-2.6 * swing.tw - 0.7 * swing.vt) * dt
        swing.x += swing.vx * dt
        swing.z += swing.vz * dt
        swing.tw += swing.vt * dt
      }
      pivot.rotation.set(-swing.z, swing.tw, swing.x)
      // The round timer, once a second.
      const s = Math.floor(time)
      if (s !== second) {
        second = s
        paintTimer(timerCtx, s)
        timerTex.needsUpdate = true
      }
    },
  }
}
