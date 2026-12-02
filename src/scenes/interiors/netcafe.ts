import * as THREE from 'three'
import { G, GL, Kit, M, S, sub, type Look, type Region } from '../kit'
import { CUP, Trophy } from '../trophy'
import { canvasTexture, DEPTH, FLOOR, glowMesh, H, HALF, hitBox, place, type Furnished, type Hotspot } from './shared'

// ---- the net café ------------------------------------------------------------------------------------
// A 24-hour Causeway Bay net café that doubles as an esports room (網吧): black walls and red light.
// Booths along both side walls, each with its own glowing screen, an RGB keyboard, a headset on a
// hook and a proper gaming chair; a front desk by the door with the hourly rates, cup noodles and a
// drinks fridge. At the back, the trophy wall under a 名人堂 / HALL OF FAME neon, and beside it the
// VIP pod up on its platform, rimmed in red, with a big curved screen.

/** The booths: their width along the wall, the desk's depth and height, the dividers' height. */
const BOOTH = { w: 0.9, deep: 0.62, top: 0.74, div: 1.3 }
/** Booth centres (room x): along the right wall, and on the left past the front desk. */
const RIGHT = [-0.72, -1.62, -2.52, -3.42] as const
const LEFT = [-2.62, -3.52] as const
/** On the back wall, in its own space (x is -room z, so +x is your right; +z comes out of it). */
const SHOWCASE = { x: -1.0, w: 2.4, base: 0.8, top: 2.42, shelves: [1.28, 1.74] as const }
const VIP = { x: 1.25, w: 1.6, deep: 1.35, step: 0.1 }
/** The VIP pod's curved screen: its middle (above the floor, out from the wall), its size, and
 *  the radius it curves round (its edges come toward you). */
const MON = { y: 1.27, z: 0.24, w: 0.72, h: 0.41, R: 1.5 }
const RED = 0xff2b3a
/** Each booth's light: under the desk, behind the screen, in the PC. */
const HUES = [0xff2b5a, 0xb03cff, 0x2bd8ff, 0xff3b2b, 0x7a3cff, 0x2bffb0] as const

const SANS = '"Helvetica Neue", Helvetica, Arial, sans-serif'
const CJK = '"PingFang HK", "Hiragino Sans", "Noto Sans CJK TC", sans-serif'

// ---- what's on the screens ---------------------------------------------------------------------------
// One sheet of 4 × 2 cells, each 16:9: 0..5 the booths (they change, one every few seconds), 6 the TV
// on the back wall, 7 the VIP pod.
const CW = 256
const CH = 144
const COLS = 4
const ROWS = 2
const TV_CELL = 6
const VIP_CELL = 7

type Ctx = CanvasRenderingContext2D
type Paint = (x: Ctx, w: number, h: number, r: () => number) => void

const poly = (x: Ctx, pts: ReadonlyArray<readonly [number, number]>) => {
  x.beginPath()
  pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b)))
  x.closePath()
  x.fill()
}
const text = (x: Ctx, s: string, px: number, py: number, size: number, align: CanvasTextAlign = 'left', colour = '#fff', weight = 700) => {
  x.fillStyle = colour
  x.font = `${weight} ${size}px ${SANS}`
  x.textAlign = align
  x.fillText(s, px, py)
}

/** Games on the booths' screens: none of them real, each a kind you'd know. */
const race: Paint = (x, w, h) => {
  // A night race down a highway toward a striped sun.
  const sky = x.createLinearGradient(0, 0, 0, 64)
  sky.addColorStop(0, '#1a0f3a')
  sky.addColorStop(1, '#ff6f61')
  x.fillStyle = sky
  x.fillRect(0, 0, w, 64)
  x.fillStyle = '#ffd36b'
  x.beginPath()
  x.arc(w / 2, 63, 28, Math.PI, 0)
  x.fill()
  x.fillStyle = '#ff6f61'
  for (let i = 0; i < 5; i++) x.fillRect(w / 2 - 30, 44 + i * 4, 60, 1 + i * 0.5)
  x.fillStyle = '#140b22'
  x.fillRect(0, 62, w, h - 62)
  x.fillStyle = '#2a2633'
  poly(x, [
    [w / 2 - 6, 62],
    [w / 2 + 6, 62],
    [w + 40, h],
    [-40, h],
  ])
  x.strokeStyle = '#ff3fb4'
  x.lineWidth = 2
  x.beginPath()
  x.moveTo(w / 2 - 6, 62)
  x.lineTo(-40, h)
  x.moveTo(w / 2 + 6, 62)
  x.lineTo(w + 40, h)
  x.stroke()
  x.fillStyle = '#f2f2f2'
  for (let i = 0; i < 6; i++) {
    const t = (i / 6) ** 2
    const hw = 0.6 + t * 3
    x.fillRect(w / 2 - hw / 2, 64 + t * 80, hw, 2 + t * 8)
  }
  // The car, from behind.
  x.fillStyle = '#c81d3a'
  x.fillRect(96, 104, 64, 24)
  x.fillStyle = '#5a0f1e'
  x.fillRect(106, 92, 44, 14)
  x.fillStyle = '#ff4848'
  x.fillRect(98, 110, 14, 5)
  x.fillRect(144, 110, 14, 5)
  x.fillStyle = '#0b0b10'
  x.fillRect(98, 126, 14, 8)
  x.fillRect(144, 126, 14, 8)
  x.font = `italic 700 24px ${SANS}`
  x.fillStyle = '#fff'
  x.textAlign = 'right'
  x.fillText('214', w - 12, h - 16)
  text(x, 'KM/H', w - 12, h - 5, 8, 'right')
  text(x, 'P1/8', 10, 20, 14)
  text(x, 'LAP 3/3', 10, 32, 8)
}

const shooter: Paint = (x, w, h) => {
  // Down a corridor toward a lit doorway, gun in hand.
  const cx = w / 2
  const top = 46
  const bot = 88
  const dw = 30
  x.fillStyle = '#2d3138'
  poly(x, [
    [0, 0],
    [w, 0],
    [cx + dw, top],
    [cx - dw, top],
  ])
  x.fillStyle = '#4b4339'
  poly(x, [
    [0, h],
    [w, h],
    [cx + dw, bot],
    [cx - dw, bot],
  ])
  x.fillStyle = '#373c44'
  poly(x, [
    [0, 0],
    [cx - dw, top],
    [cx - dw, bot],
    [0, h],
  ])
  x.fillStyle = '#30353c'
  poly(x, [
    [w, 0],
    [cx + dw, top],
    [cx + dw, bot],
    [w, h],
  ])
  x.fillStyle = 'rgba(190,230,255,0.85)'
  for (let i = 0; i < 4; i++) {
    const t = i / 4
    const hw = (1 - t) * 60 + t * 12
    x.fillRect(cx - hw / 2, t * top + 3, hw, 2 + (1 - t) * 3)
  }
  x.fillStyle = '#f0c879'
  x.fillRect(cx - 14, top + 6, 28, bot - top - 6)
  x.fillStyle = '#4b2f16'
  x.fillRect(cx - 4, top + 18, 8, 24)
  x.fillStyle = '#6b5434'
  x.fillRect(22, 98, 40, 34)
  x.strokeStyle = '#3e2f1c'
  x.lineWidth = 2
  x.strokeRect(22, 98, 40, 34)
  x.beginPath()
  x.moveTo(22, 98)
  x.lineTo(62, 132)
  x.stroke()
  x.fillStyle = '#1b1d21'
  poly(x, [
    [w - 92, h],
    [w - 72, 104],
    [w - 30, 95],
    [w - 6, 104],
    [w, h],
  ])
  x.fillStyle = '#3a3e45'
  poly(x, [
    [w - 74, 108],
    [w - 40, 99],
    [w - 34, 106],
    [w - 66, 116],
  ])
  x.fillStyle = '#7dff8f'
  x.fillRect(cx - 9, h / 2 - 1, 6, 2)
  x.fillRect(cx + 3, h / 2 - 1, 6, 2)
  x.fillRect(cx - 1, h / 2 - 9, 2, 6)
  x.fillRect(cx - 1, h / 2 + 3, 2, 6)
  x.fillRect(10, h - 22, 4, 12)
  x.fillRect(6, h - 18, 12, 4)
  text(x, '100', 22, h - 10, 16)
  text(x, '24 / 90', w - 100, h - 10, 12, 'right')
  x.fillStyle = 'rgba(0,0,0,0.45)'
  x.beginPath()
  x.arc(26, 26, 18, 0, Math.PI * 2)
  x.fill()
  x.fillStyle = '#ff4b5a'
  x.fillRect(33, 18, 3, 3)
  x.fillStyle = '#fff'
  x.fillRect(25, 25, 3, 3)
}

const arena: Paint = (x, w, h, r) => {
  // Seen from above: three lanes, a river, towers, and a fight breaking out mid-lane.
  x.fillStyle = '#2c5228'
  x.fillRect(0, 0, w, h)
  for (let i = 0; i < 40; i++) {
    x.fillStyle = r() > 0.5 ? 'rgba(20,50,20,0.5)' : 'rgba(70,110,50,0.5)'
    x.beginPath()
    x.arc(r() * w, r() * h, 6 + r() * 16, 0, Math.PI * 2)
    x.fill()
  }
  x.strokeStyle = '#2f6f8c'
  x.lineWidth = 16
  x.beginPath()
  x.moveTo(0, h)
  x.lineTo(w, 0)
  x.stroke()
  x.strokeStyle = '#8b7a52'
  x.lineWidth = 8
  x.beginPath()
  x.moveTo(10, h)
  x.lineTo(10, 10)
  x.lineTo(w, 10)
  x.moveTo(0, h - 10)
  x.lineTo(w - 10, h - 10)
  x.lineTo(w - 10, 0)
  x.moveTo(14, h - 14)
  x.lineTo(w - 14, 14)
  x.stroke()
  const towers: Array<[number, number, string]> = [
    [10, 70, '#3d8bff'],
    [60, h - 10, '#3d8bff'],
    [96, 84, '#3d8bff'],
    [w - 10, 70, '#ff4b4b'],
    [w - 60, 10, '#ff4b4b'],
    [160, 58, '#ff4b4b'],
  ]
  for (const [tx, ty, c] of towers) {
    x.fillStyle = c
    x.fillRect(tx - 4, ty - 4, 8, 8)
  }
  for (let i = 0; i < 6; i++) {
    x.fillStyle = i < 3 ? '#8fc0ff' : '#ff9a9a'
    x.beginPath()
    x.arc(112 + i * 6, 82 - i * 5, 2.5, 0, Math.PI * 2)
    x.fill()
  }
  x.fillStyle = 'rgba(255,220,120,0.35)'
  x.beginPath()
  x.arc(126, 70, 14, 0, Math.PI * 2)
  x.fill()
  x.fillStyle = '#ffd24d'
  x.beginPath()
  x.arc(126, 70, 5, 0, Math.PI * 2)
  x.fill()
  x.fillStyle = 'rgba(8,10,14,0.85)'
  x.fillRect(70, h - 24, 116, 22)
  ;['#4dd2ff', '#ff7a3d', '#b37dff', '#ffd24d'].forEach((c, i) => {
    x.fillStyle = c
    x.fillRect(76 + i * 27, h - 20, 22, 14)
  })
  x.fillStyle = 'rgba(8,10,14,0.85)'
  x.fillRect(w - 44, h - 44, 40, 40)
  x.fillStyle = '#2f6f8c'
  poly(x, [
    [w - 44, h - 6],
    [w - 40, h - 4],
    [w - 4, h - 40],
    [w - 6, h - 44],
  ])
}

const quest: Paint = (x, w, h) => {
  // Mountains at dusk, a castle on the far hill, someone talking.
  const sky = x.createLinearGradient(0, 0, 0, h)
  sky.addColorStop(0, '#2b5f7a')
  sky.addColorStop(0.6, '#f2b98a')
  sky.addColorStop(1, '#6a4a5a')
  x.fillStyle = sky
  x.fillRect(0, 0, w, h)
  x.fillStyle = '#5d6f8f'
  poly(x, [
    [0, 90],
    [40, 50],
    [80, 82],
    [130, 38],
    [180, 80],
    [220, 56],
    [w, 84],
    [w, h],
    [0, h],
  ])
  x.fillStyle = '#3a4a5c'
  poly(x, [
    [0, 104],
    [60, 84],
    [120, 100],
    [190, 86],
    [w, 102],
    [w, h],
    [0, h],
  ])
  x.fillStyle = '#28303d'
  x.fillRect(150, 62, 34, 26)
  x.fillRect(146, 54, 8, 34)
  x.fillRect(180, 54, 8, 34)
  x.fillRect(162, 48, 10, 16)
  for (const [a, b] of [
    [146, 54],
    [180, 54],
  ] as const)
    poly(x, [
      [a, b],
      [a + 4, b - 10],
      [a + 8, b],
    ])
  poly(x, [
    [162, 48],
    [167, 36],
    [172, 48],
  ])
  x.fillStyle = '#ffd98a'
  x.fillRect(165, 70, 3, 4)
  x.fillStyle = 'rgba(12,14,30,0.86)'
  x.fillRect(8, h - 40, w - 16, 34)
  x.strokeStyle = '#d9c38c'
  x.lineWidth = 1.5
  x.strokeRect(8.5, h - 39.5, w - 17, 33)
  text(x, 'OLD KEEPER', 16, h - 28, 8, 'left', '#d9c38c')
  text(x, 'The north road stays shut till the bells ring.', 16, h - 15, 9, 'left', '#eef', 500)
}

const jumper: Paint = (x, w) => {
  // A side-scroller: clouds, grass and dirt, brick ledges, coins, a hero and a blob.
  x.fillStyle = '#69c2ff'
  x.fillRect(0, 0, w, 144)
  x.fillStyle = '#fff'
  for (const [cx, cy] of [
    [40, 24],
    [150, 34],
    [222, 18],
  ] as const) {
    x.beginPath()
    x.ellipse(cx, cy, 18, 7, 0, 0, Math.PI * 2)
    x.ellipse(cx + 12, cy - 4, 12, 7, 0, 0, Math.PI * 2)
    x.fill()
  }
  x.fillStyle = '#3fa34d'
  x.fillRect(0, 112, w, 6)
  x.fillStyle = '#a0612f'
  x.fillRect(0, 118, w, 26)
  x.fillStyle = 'rgba(0,0,0,0.15)'
  for (let i = 0; i < w; i += 16) x.fillRect(i, 118, 1, 26)
  for (const [px, py, n] of [
    [60, 80, 4],
    [150, 62, 3],
  ] as const) {
    for (let i = 0; i < n; i++) {
      x.fillStyle = '#c4703a'
      x.fillRect(px + i * 14, py, 13, 12)
      x.fillStyle = 'rgba(0,0,0,0.2)'
      x.fillRect(px + i * 14, py + 6, 13, 1)
    }
    x.fillStyle = '#ffd23d'
    for (let i = 0; i < n; i++) {
      x.beginPath()
      x.ellipse(px + 6 + i * 14, py - 12, 4, 5, 0, 0, Math.PI * 2)
      x.fill()
    }
  }
  x.fillStyle = '#e0303a'
  x.fillRect(34, 92, 14, 20)
  x.fillStyle = '#fff'
  x.fillRect(42, 96, 4, 4)
  x.fillStyle = '#7a3cff'
  x.beginPath()
  x.ellipse(196, 106, 11, 8, 0, Math.PI, 0)
  x.fill()
  x.fillRect(185, 106, 22, 6)
  text(x, '✦ 12', 10, 16, 11)
  text(x, 'TIME 245', w - 10, 16, 11, 'right')
}

const starship: Paint = (x, w, h, r) => {
  // Rows of invaders, lasers, the ship at the bottom.
  x.fillStyle = '#05060f'
  x.fillRect(0, 0, w, h)
  for (let i = 0; i < 70; i++) {
    x.fillStyle = `rgba(255,255,255,${0.3 + r() * 0.7})`
    x.fillRect(r() * w, r() * h, 1, 1 + r())
  }
  for (let j = 0; j < 3; j++) {
    for (let i = 0; i < 7; i++) {
      x.fillStyle = ['#ff3fb4', '#ffd23d', '#3de0ff'][j]!
      const ex = 40 + i * 28 + (j % 2) * 10
      const ey = 22 + j * 16
      poly(x, [
        [ex - 7, ey - 4],
        [ex, ey + 4],
        [ex + 7, ey - 4],
        [ex, ey],
      ])
    }
  }
  x.fillStyle = '#7dff8f'
  x.fillRect(127, 72, 2, 22)
  x.fillRect(127, 44, 2, 14)
  const boom = x.createRadialGradient(184, 56, 1, 184, 56, 16)
  boom.addColorStop(0, '#fff6c8')
  boom.addColorStop(0.4, '#ff9a3d')
  boom.addColorStop(1, 'rgba(255,60,40,0)')
  x.fillStyle = boom
  x.fillRect(164, 36, 40, 40)
  x.fillStyle = '#3de0ff'
  poly(x, [
    [128, 104],
    [140, 128],
    [128, 122],
    [116, 128],
  ])
  x.fillStyle = '#ff7a3d'
  x.fillRect(125, 128, 6, 6)
  x.font = `700 9px Menlo, monospace`
  x.fillStyle = '#fff'
  x.textAlign = 'left'
  x.fillText('SCORE 048200', 8, 12)
  text(x, '♥ ♥ ♥', w - 8, 12, 9, 'right', '#ff4b5a')
}

const brawl: Paint = (x, w, h) => {
  // Two fighters on a rooftop, health bars, the round called.
  const g = x.createLinearGradient(0, 0, 0, h)
  g.addColorStop(0, '#2a1440')
  g.addColorStop(1, '#7a2a3a')
  x.fillStyle = g
  x.fillRect(0, 0, w, h)
  x.fillStyle = '#1a0d28'
  for (let i = 0; i < 12; i++) x.fillRect(i * 22, 50 + ((i * 37) % 30), 20, 70)
  x.fillStyle = '#3a2030'
  x.fillRect(0, 112, w, 32)
  const fighter = (fx: number, c: string, dir: number) => {
    x.fillStyle = c
    x.beginPath()
    x.arc(fx, 66, 7, 0, Math.PI * 2)
    x.fill()
    x.fillRect(fx - 7, 73, 14, 22)
    x.fillRect(fx - 7, 95, 5, 17)
    x.fillRect(fx + 2, 95, 5, 17)
    x.fillRect(dir > 0 ? fx + 7 : fx - 25, 76, 18, 5)
  }
  fighter(98, '#4d9dff', 1)
  fighter(160, '#ff4b4b', -1)
  x.fillStyle = '#fff6c8'
  poly(x, [
    [128, 70],
    [132, 76],
    [140, 74],
    [134, 80],
    [138, 88],
    [130, 83],
    [124, 90],
    [126, 81],
  ])
  x.fillStyle = '#222'
  x.fillRect(8, 8, 104, 10)
  x.fillRect(w - 112, 8, 104, 10)
  x.fillStyle = '#ffd23d'
  x.fillRect(10, 10, 70, 6)
  x.fillRect(w - 110, 10, 92, 6)
  x.fillStyle = '#ff4b4b'
  x.fillRect(80, 10, 30, 6)
  text(x, '62', w / 2, 20, 14, 'center')
  x.font = `900 italic 22px ${SANS}`
  x.textAlign = 'center'
  x.strokeStyle = '#c81d3a'
  x.lineWidth = 3
  x.strokeText('ROUND 2', w / 2, 50)
  x.fillStyle = '#fff'
  x.fillText('ROUND 2', w / 2, 50)
}

const football: Paint = (x, w, h, r) => {
  // A match from the broadcast camera's height, the score in the corner.
  for (let i = 0; i < 8; i++) {
    x.fillStyle = i % 2 ? '#2f8a3a' : '#33953f'
    x.fillRect(i * 32, 0, 32, h)
  }
  x.strokeStyle = 'rgba(255,255,255,0.85)'
  x.lineWidth = 1.5
  x.strokeRect(8, 12, w - 16, h - 22)
  x.beginPath()
  x.moveTo(w / 2, 12)
  x.lineTo(w / 2, h - 10)
  x.stroke()
  x.beginPath()
  x.arc(w / 2, h / 2 + 1, 20, 0, Math.PI * 2)
  x.stroke()
  x.strokeRect(8, h / 2 - 29, 30, 60)
  x.strokeRect(w - 38, h / 2 - 29, 30, 60)
  for (let i = 0; i < 20; i++) {
    x.fillStyle = i < 10 ? '#e0303a' : '#f2f2f2'
    x.beginPath()
    x.arc(30 + r() * (w - 60), 22 + r() * (h - 40), 2.6, 0, Math.PI * 2)
    x.fill()
  }
  x.fillStyle = '#fff'
  x.beginPath()
  x.arc(150, 70, 2, 0, Math.PI * 2)
  x.fill()
  x.fillStyle = 'rgba(10,14,30,0.92)'
  x.fillRect(8, 2, 96, 14)
  text(x, 'NWD 2 – 1 KLN   67′', 13, 12, 8)
}

const cards: Paint = (x, w, h) => {
  // A card battle on green felt: your hand, theirs face down, two in play.
  const g = x.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w * 0.7)
  g.addColorStop(0, '#2a7a52')
  g.addColorStop(1, '#123d29')
  x.fillStyle = g
  x.fillRect(0, 0, w, h)
  const card = (cx: number, cy: number, rot: number, face: string | null) => {
    x.save()
    x.translate(cx, cy)
    x.rotate(rot)
    x.fillStyle = face ? '#f6f2ea' : '#9a1f2c'
    x.fillRect(-12, -17, 24, 34)
    x.strokeStyle = face ? '#bbb' : '#e8c46a'
    x.lineWidth = 1
    x.strokeRect(-12, -17, 24, 34)
    if (face) {
      x.fillStyle = face
      x.beginPath()
      x.arc(0, 0, 6, 0, Math.PI * 2)
      x.fill()
    }
    x.restore()
  }
  ;['#e0303a', '#3d8bff', '#ffd23d', '#2bbf6a', '#b03cff'].forEach((c, i) => card(88 + i * 20, 124, (i - 2) * 0.16, c))
  for (let i = 0; i < 5; i++) card(90 + i * 18, 16, 0, null)
  card(112, 70, -0.1, '#e0303a')
  card(142, 68, 0.12, '#3d8bff')
  x.fillStyle = '#ffd23d'
  x.fillRect(w - 58, h / 2 - 9, 50, 18)
  text(x, 'END TURN', w - 33, h / 2 + 3, 8, 'center', '#3a2a0c')
}

const city: Paint = (x, w, h, r) => {
  // A city builder: blocks on an isometric grid, money and people up top.
  x.fillStyle = '#86c3e6'
  x.fillRect(0, 0, w, h)
  const at = (i: number, j: number): [number, number] => [w / 2 + (i - j) * 15, 18 + (i + j) * 7.5]
  for (let i = 0; i < 9; i++) {
    for (let j = 0; j < 9; j++) {
      const [cx, cy] = at(i, j)
      x.fillStyle = i === 4 || j === 3 ? '#8d929a' : (i + j) % 2 ? '#5fae4f' : '#58a64a'
      poly(x, [
        [cx, cy],
        [cx + 15, cy + 7.5],
        [cx, cy + 15],
        [cx - 15, cy + 7.5],
      ])
    }
  }
  for (let n = 0; n < 16; n++) {
    const i = Math.floor(r() * 9)
    const j = Math.floor(r() * 9)
    if (i === 4 || j === 3) continue
    const [cx, cy] = at(i, j)
    const hh = 8 + r() * 26
    const hue = Math.floor(r() * 360)
    x.fillStyle = `hsl(${hue},35%,78%)`
    poly(x, [
      [cx, cy + 2 - hh],
      [cx + 12, cy + 8 - hh],
      [cx, cy + 14 - hh],
      [cx - 12, cy + 8 - hh],
    ])
    x.fillStyle = `hsl(${hue},30%,58%)`
    poly(x, [
      [cx - 12, cy + 8 - hh],
      [cx, cy + 14 - hh],
      [cx, cy + 14],
      [cx - 12, cy + 8],
    ])
    x.fillStyle = `hsl(${hue},30%,44%)`
    poly(x, [
      [cx + 12, cy + 8 - hh],
      [cx, cy + 14 - hh],
      [cx, cy + 14],
      [cx + 12, cy + 8],
    ])
  }
  x.fillStyle = 'rgba(10,20,30,0.75)'
  x.fillRect(0, 0, w, 14)
  text(x, '$ 48,250', 8, 10, 8)
  text(x, 'POP 12,408', w - 8, 10, 8, 'right')
}

const gems: Paint = (x, w, h, r) => {
  // Match three: a board of gems, a combo going off.
  const g = x.createLinearGradient(0, 0, w, h)
  g.addColorStop(0, '#3b1460')
  g.addColorStop(1, '#a3246a')
  x.fillStyle = g
  x.fillRect(0, 0, w, h)
  x.fillStyle = 'rgba(0,0,0,0.35)'
  x.fillRect(48, 14, 160, 104)
  const colours = ['#ff4b5a', '#3de0ff', '#ffd23d', '#7dff8f', '#b37dff']
  for (let j = 0; j < 5; j++) {
    for (let i = 0; i < 8; i++) {
      const c = Math.floor(r() * colours.length)
      x.fillStyle = colours[c]!
      const gx = 58 + i * 20
      const gy = 24 + j * 20
      if (c % 2) {
        x.beginPath()
        x.arc(gx, gy, 7, 0, Math.PI * 2)
        x.fill()
      } else
        poly(x, [
          [gx, gy - 8],
          [gx + 7, gy],
          [gx, gy + 8],
          [gx - 7, gy],
        ])
      x.fillStyle = 'rgba(255,255,255,0.5)'
      x.fillRect(gx - 3, gy - 4, 2, 2)
    }
  }
  x.font = `900 italic 16px ${SANS}`
  x.textAlign = 'center'
  x.fillStyle = '#ffd23d'
  x.fillText('COMBO ×4', w / 2, h - 10)
  text(x, '128,400', 8, 12, 9)
}

const woods: Paint = (x, w, h, r) => {
  // Lost in the woods at night with a torch.
  x.fillStyle = '#05070b'
  x.fillRect(0, 0, w, h)
  const beam = x.createRadialGradient(w / 2, h * 0.62, 4, w / 2, h * 0.62, 90)
  beam.addColorStop(0, 'rgba(255,240,200,0.55)')
  beam.addColorStop(0.5, 'rgba(160,170,150,0.18)')
  beam.addColorStop(1, 'rgba(0,0,0,0)')
  x.fillStyle = beam
  x.fillRect(0, 0, w, h)
  for (let i = 0; i < 14; i++) {
    const tx = r() * w
    const tw = 4 + r() * 10
    x.fillStyle = `rgba(${10 + r() * 20},${12 + r() * 20},${14 + r() * 20},1)`
    x.fillRect(tx, 0, tw, h * (0.7 + r() * 0.3))
  }
  x.fillStyle = 'rgba(160,180,200,0.08)'
  x.fillRect(0, h * 0.6, w, h * 0.4)
  text(x, 'Find the key   2 / 5', 10, 14, 9, 'left', '#cfd6dc', 500)
}

const victory: Paint = (x, w, h) => {
  const g = x.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w * 0.6)
  g.addColorStop(0, '#6a4a10')
  g.addColorStop(1, '#0b0805')
  x.fillStyle = g
  x.fillRect(0, 0, w, h)
  x.fillStyle = 'rgba(255,210,110,0.09)'
  for (let i = 0; i < 16; i += 2) {
    const a0 = (i / 16) * Math.PI * 2
    const a1 = ((i + 1) / 16) * Math.PI * 2
    poly(x, [
      [w / 2, h / 2],
      [w / 2 + Math.cos(a0) * 200, h / 2 + Math.sin(a0) * 200],
      [w / 2 + Math.cos(a1) * 200, h / 2 + Math.sin(a1) * 200],
    ])
  }
  const gold = x.createLinearGradient(0, 50, 0, 84)
  gold.addColorStop(0, '#fff1b8')
  gold.addColorStop(1, '#d99a2a')
  x.font = `900 36px ${SANS}`
  x.textAlign = 'center'
  x.fillStyle = gold
  x.fillText('VICTORY', w / 2, 82)
  text(x, '+25 RANK POINTS', w / 2, 102, 10, 'center', '#ffe7a6', 600)
}

const lobby: Paint = (x, w, h) => {
  x.fillStyle = '#0d1320'
  x.fillRect(0, 0, w, h)
  x.fillStyle = 'rgba(61,139,255,0.12)'
  x.beginPath()
  x.arc(60, 40, 60, 0, Math.PI * 2)
  x.fill()
  x.fillStyle = 'rgba(255,59,74,0.1)'
  x.beginPath()
  x.arc(210, 110, 70, 0, Math.PI * 2)
  x.fill()
  text(x, 'MATCH FOUND', w / 2, 44, 18, 'center')
  x.strokeStyle = '#3de0ff'
  x.lineWidth = 3
  x.beginPath()
  x.arc(w / 2, 72, 12, -Math.PI / 2, Math.PI)
  x.stroke()
  x.fillStyle = '#2bbf6a'
  x.fillRect(w / 2 - 40, 92, 80, 20)
  text(x, 'ACCEPT', w / 2, 106, 10, 'center')
  for (let i = 0; i < 10; i++) {
    x.fillStyle = i < 7 ? '#3de0ff' : '#2a3142'
    x.fillRect(w / 2 - 70 + i * 14, 122, 10, 10)
  }
}

const PLAYING: Paint[] = [race, shooter, arena, quest, jumper, starship, brawl, football, cards, city, gems, woods, victory, lobby]

/** The TV on the back wall: a final, live. */
const LIVE: Paint = (x, w, h, r) => {
  arena(x, w, h, r)
  x.fillStyle = 'rgba(8,10,16,0.88)'
  x.fillRect(w / 2 - 58, 0, 116, 18)
  text(x, 'NWD  12  –  9  KLN', w / 2, 13, 9, 'center')
  x.fillStyle = '#e0182d'
  x.fillRect(6, 6, 30, 12)
  text(x, 'LIVE', 21, 15, 8, 'center')
  x.fillStyle = 'rgba(8,10,16,0.88)'
  x.fillRect(6, h - 40, 52, 34)
  x.fillStyle = '#3a3f4c'
  x.beginPath()
  x.arc(22, h - 22, 7, 0, Math.PI * 2)
  x.arc(42, h - 22, 7, 0, Math.PI * 2)
  x.fill()
}

/** The VIP pod: a game launcher, its clips tab open: a grid of highlight thumbnails. */
const LAUNCHER: Paint = (x, w, h) => {
  x.fillStyle = '#0f1117'
  x.fillRect(0, 0, w, h)
  x.fillStyle = '#0a0b10'
  x.fillRect(0, 0, 22, h)
  for (let i = 0; i < 6; i++) {
    x.fillStyle = i === 1 ? '#ff3b4a' : '#2a2d38'
    x.fillRect(6, 10 + i * 18, 10, 10)
  }
  ;['LIBRARY', 'CLIPS', 'FRIENDS'].forEach((t, i) => text(x, t, 30 + i * 62, 13, 7, 'left', i === 1 ? '#fff' : '#7d8290'))
  x.fillStyle = '#ff3b4a'
  x.fillRect(92, 16, 26, 1.5)
  text(x, 'MY CLIPS', 30, 36, 12, 'left', '#fff', 800)
  text(x, 'HIGHLIGHTS  ·  RECENT', 30, 47, 6.5, 'left', '#7d8290', 600)
  // Four by two tiles: a still, a play mark, its length, a title bar under it.
  const cols = 4
  const gap = 7
  const tw = (w - 30 - 8 - gap * (cols - 1)) / cols
  const th = tw * 0.5625
  for (let i = 0; i < 8; i++) {
    const tx = 30 + (i % cols) * (tw + gap)
    const ty = 54 + Math.floor(i / cols) * (th + 14)
    const g = x.createLinearGradient(tx, ty, tx + tw, ty + th)
    g.addColorStop(0, `hsl(${i * 61 + 200},55%,34%)`)
    g.addColorStop(1, `hsl(${i * 61 + 250},55%,14%)`)
    x.fillStyle = g
    x.fillRect(tx, ty, tw, th)
    x.fillStyle = 'rgba(10,11,16,0.55)'
    x.beginPath()
    x.arc(tx + tw / 2, ty + th / 2, 6, 0, Math.PI * 2)
    x.fill()
    x.fillStyle = '#fff'
    x.beginPath()
    x.moveTo(tx + tw / 2 - 2, ty + th / 2 - 3.5)
    x.lineTo(tx + tw / 2 + 3.5, ty + th / 2)
    x.lineTo(tx + tw / 2 - 2, ty + th / 2 + 3.5)
    x.fill()
    x.fillStyle = 'rgba(0,0,0,0.7)'
    x.fillRect(tx + tw - 17, ty + th - 9, 15, 7)
    text(x, `0:${String(18 + ((i * 7) % 40)).padStart(2, '0')}`, tx + tw - 9.5, ty + th - 3.5, 5, 'center', '#fff', 700)
    x.fillStyle = 'rgba(255,255,255,0.14)'
    x.fillRect(tx, ty + th + 4, tw * 0.8, 3)
    x.fillStyle = 'rgba(255,255,255,0.07)'
    x.fillRect(tx, ty + th + 9, tw * 0.5, 2.5)
  }
}

function screenSheet(r: () => number): { tex: THREE.CanvasTexture; cell: (i: number) => Region; paint: (i: number, p: Paint) => void } {
  const c = document.createElement('canvas')
  c.width = CW * COLS
  c.height = CH * ROWS
  const x = c.getContext('2d')!
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  const at = (i: number): [number, number] => [(i % COLS) * CW, Math.floor(i / COLS) * CH]
  const paint = (i: number, p: Paint) => {
    const [x0, y0] = at(i)
    x.save()
    x.translate(x0, y0)
    x.beginPath()
    x.rect(0, 0, CW, CH)
    x.clip()
    p(x, CW, CH, r)
    x.restore()
    tex.needsUpdate = true
  }
  const cell = (i: number): Region => {
    const [x0, y0] = at(i)
    return { u0: (x0 + 1) / c.width, u1: (x0 + CW - 1) / c.width, v0: 1 - (y0 + CH - 1) / c.height, v1: 1 - (y0 + 1) / c.height }
  }
  return { tex, cell, paint }
}

/** 名人堂 / HALL OF FAME in red neon, on a transparent ground. */
function hallOfFame(): THREE.CanvasTexture {
  const t = canvasTexture(1024, 200, (x) => {
    x.clearRect(0, 0, 1024, 200)
    x.textBaseline = 'middle'
    const latin = (size: number) => `700 ${size}px "Avenir Next Condensed", "Arial Narrow", ${SANS}`
    x.font = latin(84)
    const fit = Math.min(84, (84 * 560) / x.measureText('HALL OF FAME').width)
    for (const [blur, a] of [
      [30, 0.75],
      [12, 0.9],
      [0, 1],
    ] as const) {
      x.shadowColor = '#ff2b3a'
      x.shadowBlur = blur
      x.globalAlpha = a
      x.fillStyle = blur ? '#ff2b3a' : '#ffe3e6'
      x.font = `900 108px ${CJK}`
      x.fillText('名人堂', 34, 102)
      x.font = latin(fit)
      x.fillText('HALL OF FAME', 420, 106)
    }
  })
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
  return t
}

/** Bend a geometry round a curve of radius R whose centre is in front of it (at z = R): its edges
 *  come toward you, as a curved monitor's do. */
function bend(g: THREE.BufferGeometry, R: number): THREE.BufferGeometry {
  const p = g.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) {
    const a = p.getX(i) / R
    const d = R - p.getZ(i)
    p.setXYZ(i, d * Math.sin(a), p.getY(i), R - d * Math.cos(a))
  }
  g.computeVertexNormals()
  return g
}

export function furnishNetcafe(k: Kit): Furnished {
  const r = k.r

  // ---- looks ----
  const wall = S(0x17181c, 'matte')
  // Dark and unlit: any light catches on a ceiling and glares over a phone-width view.
  const ceiling = G(0x0d0d10, 1)
  const black = S(0x121316, 'satin')
  const charcoal = S(0x24262c, 'satin')
  const graphite = S(0x33363d, 'satin')
  const gloss = S(0x0c0d10, 'gloss')
  const steel = S(0x8d939a, 'metal')
  const chrome = S(0xd8dde2, 'chrome')
  const gold = S(0xd9a93e, 'metal')
  const silver = S(0xcfd4da, 'chrome')
  const bronze = S(0xb06a3a, 'metal')
  const crystal = S(0xcfe3f2, 'chrome')
  const walnut = S(0x4a2e1c, 'satin')
  const leather = S(0x18191c, 'satin')
  const paper = S(0xf1ede4, 'matte')
  const ACCENTS = [S(0xb3141f, 'satin'), S(0xb3141f, 'satin'), S(0x1d4fb3, 'satin'), S(0xd8d8dc, 'satin'), S(0xb3141f, 'satin'), S(0x6a2ab3, 'satin')]
  // Lit print (signs, the price board, keycaps, the fridge): from the atlas, unlit.
  const litMat = new THREE.MeshBasicMaterial({ map: k.atlas.texture, vertexColors: true })
  const lit = (region: Region, i = 1): Look => ({ mat: litMat, c: new THREE.Color(i, i, i), r: region })

  const sheet = screenSheet(r)
  const screensMat = new THREE.MeshBasicMaterial({ map: sheet.tex, color: new THREE.Color(1.05, 1.05, 1.05) })
  const onScreen = (i: number): Look => ({ mat: screensMat, r: sheet.cell(i) })
  const order = PLAYING.map((_, i) => i).sort(() => r() - 0.5)
  for (let i = 0; i < 6; i++) sheet.paint(i, PLAYING[order[i]!]!)
  sheet.paint(TV_CELL, LIVE)
  sheet.paint(VIP_CELL, LAUNCHER)

  // ---- prints (drawn in rows of like heights, so the atlas packs tight) ----
  const A = k.atlas
  const poster = (title: string, sub2: string, paintArt: (x: Ctx, w: number, h: number) => void) =>
    A.draw(160, 224, (x, w, h) => {
      paintArt(x, w, h)
      x.fillStyle = 'rgba(0,0,0,0.55)'
      x.fillRect(0, h - 58, w, 58)
      x.textAlign = 'center'
      x.fillStyle = '#fff'
      x.font = `900 italic 21px ${SANS}`
      x.fillText(title, w / 2, h - 30, w - 12)
      x.font = `600 9px ${SANS}`
      x.fillStyle = 'rgba(255,255,255,0.75)'
      x.fillText(sub2, w / 2, h - 14)
    })
  const posters = [
    poster('STARFALL', 'ARENA · SEASON 7', (x, w, h) => {
      const g = x.createLinearGradient(0, 0, 0, h)
      g.addColorStop(0, '#120a2e')
      g.addColorStop(1, '#5a1a6a')
      x.fillStyle = g
      x.fillRect(0, 0, w, h)
      for (let i = 0; i < 60; i++) {
        x.fillStyle = `rgba(255,255,255,${r()})`
        x.fillRect(r() * w, r() * h, 1.5, 1.5)
      }
      x.fillStyle = '#ff8a5c'
      x.beginPath()
      x.arc(w * 0.55, h * 0.4, 40, 0, Math.PI * 2)
      x.fill()
      x.strokeStyle = '#ffd6a0'
      x.lineWidth = 3
      x.beginPath()
      x.ellipse(w * 0.55, h * 0.4, 66, 14, -0.3, 0, Math.PI * 2)
      x.stroke()
    }),
    poster('IRON RIFT', 'THE WAR OF MACHINES', (x, w, h) => {
      const g = x.createLinearGradient(0, 0, 0, h)
      g.addColorStop(0, '#f28c3a')
      g.addColorStop(1, '#3a1608')
      x.fillStyle = g
      x.fillRect(0, 0, w, h)
      x.fillStyle = '#1a0c06'
      // A walking machine: legs, body, a gun arm.
      x.fillRect(58, 70, 50, 40)
      x.fillRect(66, 56, 30, 16)
      x.fillRect(60, 110, 12, 50)
      x.fillRect(94, 110, 12, 50)
      x.fillRect(104, 80, 40, 10)
      x.fillStyle = '#ffdd8a'
      x.fillRect(84, 61, 8, 4)
    }),
    poster('CITY CUP', 'FINALS · SAT 21:00', (x, w, h) => {
      x.fillStyle = '#0d0e12'
      x.fillRect(0, 0, w, h)
      x.strokeStyle = '#ff2b3a'
      x.lineWidth = 2
      for (let i = 0; i < 4; i++) {
        const y = 30 + i * 30
        x.strokeRect(16, y, 36, 16)
        x.strokeRect(108, y, 36, 16)
      }
      x.beginPath()
      x.moveTo(52, 38)
      x.lineTo(66, 38)
      x.lineTo(66, 98)
      x.lineTo(52, 98)
      x.moveTo(108, 38)
      x.lineTo(94, 38)
      x.lineTo(94, 98)
      x.lineTo(108, 98)
      x.stroke()
      x.fillStyle = '#ffd23d'
      x.beginPath()
      x.arc(80, 68, 10, 0, Math.PI * 2)
      x.fill()
    }),
    poster('NEON DRIFT', 'RACE THE NIGHT', (x, w, h) => {
      const g = x.createLinearGradient(0, 0, 0, h)
      g.addColorStop(0, '#1a0f3a')
      g.addColorStop(0.45, '#ff6f61')
      g.addColorStop(0.46, '#140b22')
      x.fillStyle = g
      x.fillRect(0, 0, w, h)
      x.fillStyle = '#ffd36b'
      x.beginPath()
      x.arc(w / 2, h * 0.45, 34, Math.PI, 0)
      x.fill()
      x.strokeStyle = '#ff3fb4'
      x.lineWidth = 2
      for (let i = -6; i <= 6; i++) {
        x.beginPath()
        x.moveTo(w / 2, h * 0.45)
        x.lineTo(w / 2 + i * 40, h)
        x.stroke()
      }
    }),
  ]
  const fridgeInside = A.draw(160, 256, (x, w, h) => {
    x.fillStyle = '#e9f1f6'
    x.fillRect(0, 0, w, h)
    const colours = ['#d8232a', '#1d3fb3', '#101214', '#f2f2f2', '#2aa84a', '#ff8a1d', '#7dff3a', '#ffd23d']
    for (let s = 0; s < 5; s++) {
      const y = 8 + s * 49
      for (let i = 0; i < 7; i++) {
        x.fillStyle = colours[(i + s * 3) % colours.length]!
        x.fillRect(5 + i * 22, y + 4, 17, 36)
        x.fillStyle = 'rgba(255,255,255,0.35)'
        x.fillRect(7 + i * 22, y + 6, 3, 32)
        x.fillStyle = '#c8ccd0'
        x.fillRect(6 + i * 22, y + 1, 15, 3)
      }
      x.fillStyle = '#9aa8b2'
      x.fillRect(0, y + 41, w, 3)
    }
    const shine = x.createLinearGradient(0, 0, w, 0)
    shine.addColorStop(0, 'rgba(255,255,255,0.25)')
    shine.addColorStop(0.3, 'rgba(255,255,255,0)')
    x.fillStyle = shine
    x.fillRect(0, 0, w, h)
  })
  const hexes = A.draw(160, 160, (x, w, h) => {
    x.fillStyle = '#121216'
    x.fillRect(0, 0, w, h)
    const s = 14
    const rh = s * Math.sqrt(3)
    for (let col = -1; col < 9; col++) {
      for (let row = -1; row < 8; row++) {
        const cx = col * s * 1.5
        const cy = row * rh + (col % 2 ? rh / 2 : 0)
        x.beginPath()
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3
          const px = cx + (s - 1.5) * Math.cos(a)
          const py = cy + (s - 1.5) * Math.sin(a)
          if (i) x.lineTo(px, py)
          else x.moveTo(px, py)
        }
        x.closePath()
        x.fillStyle = (row * 7 + col * 3 + 20) % 5 === 0 ? '#1f1f26' : '#17171c'
        x.fill()
        x.strokeStyle = 'rgba(255,60,80,0.22)'
        x.lineWidth = 1
        x.stroke()
      }
    }
  })
  const prices = A.draw(400, 220, (x, w) => {
    x.fillStyle = '#0b0b0e'
    x.fillRect(0, 0, w, 220)
    x.fillStyle = '#e0182d'
    x.fillRect(0, 0, w, 44)
    x.fillStyle = '#fff'
    x.font = `900 24px ${CJK}`
    x.fillText('時租', 16, 31)
    x.font = `800 15px ${SANS}`
    x.fillText('HOURLY RATES', 82, 29)
    text(x, 'OPEN 24H', w - 14, 28, 11, 'right')
    const rows: Array<[string, string]> = [
      ['標準  Standard', '$12 / hr'],
      ['貴賓  VIP pod', '$25 / hr'],
      ['通宵  Night pass 00–08', '$58'],
      ['杯麵  Cup noodles', '$15'],
      ['飲品  Drinks', '$10'],
    ]
    rows.forEach(([a, b], i) => {
      const y = 74 + i * 31
      x.fillStyle = '#e9e6e0'
      x.font = `600 14px ${CJK}`
      x.textAlign = 'left'
      x.fillText(a, 16, y)
      text(x, b, w - 16, y, 15, 'right', '#ffd23d')
      x.fillStyle = 'rgba(255,255,255,0.12)'
      x.fillRect(16, y + 9, w - 32, 1)
    })
  })
  const certificate = (place2: string, event: string) =>
    A.draw(200, 150, (x, w, h) => {
      x.fillStyle = '#f6efdc'
      x.fillRect(0, 0, w, h)
      x.strokeStyle = '#b8862e'
      x.lineWidth = 3
      x.strokeRect(6, 6, w - 12, h - 12)
      x.lineWidth = 1
      x.strokeRect(11, 11, w - 22, h - 22)
      x.textAlign = 'center'
      x.fillStyle = '#6a4a14'
      x.font = `700 9px Georgia, serif`
      x.fillText('C E R T I F I C A T E', w / 2, 34)
      x.font = `italic 400 8px Georgia, serif`
      x.fillText('of achievement', w / 2, 46)
      x.fillStyle = '#2a2a33'
      x.font = `700 17px Georgia, serif`
      x.fillText(place2, w / 2, 76)
      x.font = `400 9px Georgia, serif`
      x.fillText(event, w / 2, 94)
      x.strokeStyle = '#2a2a33'
      x.beginPath()
      x.moveTo(30, 120)
      x.bezierCurveTo(44, 108, 52, 128, 66, 116)
      x.bezierCurveTo(74, 110, 80, 122, 90, 118)
      x.stroke()
      x.fillStyle = '#c0242f'
      x.beginPath()
      x.arc(w - 40, 116, 14, 0, Math.PI * 2)
      x.fill()
      x.fillStyle = '#e8c46a'
      x.beginPath()
      x.arc(w - 40, 116, 8, 0, Math.PI * 2)
      x.fill()
    })
  const certificates = [certificate('First Place', 'Night League · Spring Split'), certificate('Finalist', 'Harbour Invitational')]
  const photo = A.draw(120, 90, (x, w, h) => {
    const g = x.createRadialGradient(w / 2, 10, 4, w / 2, 30, 90)
    g.addColorStop(0, '#5a6a9a')
    g.addColorStop(1, '#141824')
    x.fillStyle = g
    x.fillRect(0, 0, w, h)
    x.fillStyle = '#c0242f'
    x.fillRect(0, 10, w, 12)
    text(x, 'CHAMPIONS', w / 2, 20, 8, 'center')
    for (let i = 0; i < 5; i++) {
      const px = 18 + i * 21
      x.fillStyle = '#e8d2b8'
      x.beginPath()
      x.arc(px, 46, 6, 0, Math.PI * 2)
      x.fill()
      x.fillStyle = '#1a1a1e'
      x.fillRect(px - 8, 53, 16, 30)
      x.fillStyle = '#c0242f'
      x.fillRect(px - 8, 60, 16, 3)
    }
    x.fillStyle = '#ffd23d'
    x.fillRect(w / 2 - 4, 62, 8, 12)
  })
  const ribbon = A.draw(64, 64, (x, w, h) => {
    ;['#c0242f', '#f2f2f2', '#1d3fb3', '#f2f2f2', '#c0242f'].forEach((c, i) => {
      x.fillStyle = c
      x.fillRect((i * w) / 5, 0, w / 5 + 1, h)
    })
  })
  const deskFront = A.draw(384, 128, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, w, 0)
    g.addColorStop(0, '#2a0509')
    g.addColorStop(0.5, '#5a0a14')
    g.addColorStop(1, '#2a0509')
    x.fillStyle = g
    x.fillRect(0, 0, w, h)
    x.strokeStyle = '#ff2b3a'
    x.lineWidth = 2
    x.strokeRect(6, 6, w - 12, h - 12)
    x.fillStyle = '#fff'
    x.textAlign = 'center'
    x.font = `900 46px ${CJK}`
    x.fillText('網吧', w / 2, 64)
    x.font = `700 15px ${CJK}`
    x.fillStyle = '#ffb3b9'
    x.fillText('NET CAFÉ  ·  24H  ·  電競', w / 2, 100)
  })
  const backlight = A.draw(256, 160, (x, w, h) => {
    const g = x.createRadialGradient(w / 2, h * 0.45, 10, w / 2, h * 0.45, w * 0.62)
    g.addColorStop(0, '#fff4e4')
    g.addColorStop(0.6, '#efd2b2')
    g.addColorStop(1, '#a87a5c')
    x.fillStyle = g
    x.fillRect(0, 0, w, h)
  })
  const keys = A.draw(
    256,
    80,
    (x, w, h) => {
      // Keycaps lit from under: each one's light leaking round a dark cap, a rainbow across.
      const cols = 15
      const rows = 5
      const kw = (w - 8) / cols
      const kh = (h - 8) / rows
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          if (j === 4 && i > 4 && i < 10) continue
          const span = j === 4 && i === 4 ? 6 : 1
          const kx = 4 + i * kw
          const ky = 4 + j * kh
          x.fillStyle = `hsl(${(i / cols) * 300 + j * 10},100%,60%)`
          x.fillRect(kx, ky, kw * span - 2.5, kh - 2.5)
          x.fillStyle = 'rgba(12,12,16,0.62)'
          x.fillRect(kx + 1.5, ky + 1.5, kw * span - 5.5, kh - 5.5)
        }
      }
    },
    '#0c0d10',
  )
  const cans = (
    [
      ['#101214', '#7dff3a', 'VOLT'],
      ['#1d3fb3', '#ff3b4a', 'RUSH'],
      ['#f2f2f2', '#e0182d', 'KO!'],
    ] as const
  ).map(([bg, fg, name]) =>
    A.draw(96, 64, (x, w, h) => {
      x.fillStyle = bg
      x.fillRect(0, 0, w, h)
      x.fillStyle = fg
      poly(x, [
        [w * 0.3, 6],
        [w * 0.18, h * 0.55],
        [w * 0.27, h * 0.55],
        [w * 0.22, h - 6],
        [w * 0.4, h * 0.4],
        [w * 0.31, h * 0.4],
      ])
      x.font = `900 italic 17px ${SANS}`
      x.textAlign = 'center'
      x.fillText(name, w * 0.64, h * 0.6)
    }),
  )
  const mat = A.draw(256, 96, (x, w, h) => {
    x.fillStyle = '#101115'
    x.fillRect(0, 0, w, h)
    const g = x.createLinearGradient(0, 0, w, 0)
    g.addColorStop(0, '#ff2b5a')
    g.addColorStop(0.5, '#b03cff')
    g.addColorStop(1, '#2bd8ff')
    x.strokeStyle = g
    x.lineWidth = 3
    x.strokeRect(2.5, 2.5, w - 5, h - 5)
    x.fillStyle = 'rgba(255,255,255,0.08)'
    x.font = `800 italic 20px ${SANS}`
    x.fillText('NIGHT//WANDER', 14, h - 14)
  })
  const cupLabel = A.draw(128, 48, (x, w, h) => {
    x.fillStyle = '#fbf7ee'
    x.fillRect(0, 0, w, h)
    x.fillStyle = '#d8232a'
    x.fillRect(0, 0, w, 12)
    x.fillRect(0, h - 6, w, 6)
    x.font = `900 16px ${CJK}`
    x.fillText('杯麵', 8, 33)
    text(x, 'NOODLE', 50, 31, 10, 'left', '#222', 800)
    x.fillStyle = '#f2b33d'
    x.beginPath()
    x.ellipse(108, 30, 12, 7, 0, 0, Math.PI * 2)
    x.fill()
  })
  const vipSign = A.draw(256, 80, (x, w, h) => {
    x.fillStyle = '#0a0a0c'
    x.fillRect(0, 0, w, h)
    x.shadowColor = '#ff2b3a'
    x.shadowBlur = 14
    x.fillStyle = '#ffd6da'
    x.font = `900 40px ${CJK}`
    x.textAlign = 'center'
    x.fillText('貴賓  VIP', w / 2, h / 2 + 14)
  })
  const nameplate = A.draw(128, 48, (x, w, h) => {
    x.fillStyle = '#0b0b0d'
    x.fillRect(0, 0, w, h)
    x.fillStyle = '#e8c46a'
    x.font = `800 20px ${SANS}`
    x.textAlign = 'center'
    x.fillText('VIP  01', w / 2, h / 2 + 7)
  })
  const tags = A.draw(384, 32, (x, w, h) => {
    for (let i = 0; i < 8; i++) {
      x.fillStyle = '#e0182d'
      x.fillRect(i * (w / 8) + 2, 2, w / 8 - 4, h - 4)
      text(x, String(i + 1).padStart(2, '0'), i * (w / 8) + w / 16, h / 2 + 7, 19, 'center', '#fff', 800)
    }
  })
  const fridgeTop = A.draw(192, 40, (x, w, h) => {
    x.fillStyle = '#e0182d'
    x.fillRect(0, 0, w, h)
    x.fillStyle = '#fff'
    x.font = `900 18px ${CJK}`
    x.textAlign = 'center'
    x.fillText('凍飲  COLD DRINKS', w / 2, h / 2 + 7)
  })
  const plate = A.draw(96, 32, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, w, h)
    g.addColorStop(0, '#b8862e')
    g.addColorStop(0.5, '#f1d27a')
    g.addColorStop(1, '#a87726')
    x.fillStyle = g
    x.fillRect(0, 0, w, h)
    x.fillStyle = 'rgba(58,42,12,0.7)'
    x.fillRect(16, 10, w - 32, 3)
    x.fillRect(26, 18, w - 52, 3)
  })
  const memberCard = A.draw(64, 40, (x, w, h) => {
    x.fillStyle = '#c0242f'
    x.fillRect(0, 0, w, h)
    x.fillStyle = '#111'
    x.fillRect(0, 26, w, 6)
    text(x, 'MEMBER', 6, 16, 9, 'left', '#fff', 800)
  })
  const readerScreen = A.draw(64, 40, (x, w, h) => {
    x.fillStyle = '#06120a'
    x.fillRect(0, 0, w, h)
    text(x, 'TAP CARD', w / 2, 18, 9, 'center', '#7dff8f', 800)
    text(x, '98°C', w / 2, 33, 9, 'center', '#ff6a5a', 700)
  })
  const noSmoking = A.draw(96, 96, (x, w, h) => {
    x.fillStyle = '#fff'
    x.fillRect(0, 0, w, h)
    x.fillStyle = '#333'
    x.fillRect(24, 38, 44, 8)
    x.fillStyle = '#d8232a'
    x.fillRect(62, 38, 6, 8)
    x.strokeStyle = '#d8232a'
    x.lineWidth = 6
    x.beginPath()
    x.arc(w / 2, 42, 28, 0, Math.PI * 2)
    x.moveTo(w / 2 - 20, 22)
    x.lineTo(w / 2 + 20, 62)
    x.stroke()
    x.fillStyle = '#d8232a'
    x.font = `900 15px ${CJK}`
    x.textAlign = 'center'
    x.fillText('禁止吸煙', w / 2, 88)
  })

  // ---- small things, used all over ----
  const can = (x: number, y: number, z: number, label: Region) => {
    k.cyl(0.033, 0.112, k.P(label), x, y + 0.062, z, { seg: 14, open: true })
    k.cyl(0.029, 0.006, silver, x, y + 0.003, z, { r2: 0.026, seg: 14 })
    k.cyl(0.029, 0.008, silver, x, y + 0.122, z, { r2: 0.033, seg: 14 })
  }
  /** A cup noodle: sealed, or opened with its lid peeled back and a fork in it. */
  const noodle = (x: number, y: number, z: number, open = false) => {
    k.cyl(0.05, 0.095, k.P(cupLabel), x, y + 0.0475, z, { r2: 0.038, seg: 14, open: true })
    k.cyl(0.038, 0.003, paper, x, y + 0.0015, z, { seg: 14 })
    if (!open) {
      k.cyl(0.052, 0.004, paper, x, y + 0.097, z, { seg: 14 })
      return
    }
    k.cyl(0.047, 0.002, S(0x8a5a2a, 'satin'), x, y + 0.085, z, { seg: 14 })
    k.box(0.09, 0.002, 0.075, paper, x, y + 0.122, z - 0.052, [-1.15, 0, 0])
    k.box(0.007, 0.13, 0.003, S(0xf4f1ea, 'satin'), x + 0.016, y + 0.12, z, [0.2, 0, 0.25])
  }
  /** A gaming chair, facing +z: a five-star base on casters, a bucket seat, a tall winged back with
   *  the accent colour down its sides, a headrest and a lumbar pillow. */
  const chair = (x: number, y: number, z: number, ry: number, accent: Look) =>
    k.group(x, y, z, ry, () => {
      k.shadow(0.68, 0.68, 0, 0.005, 0, 0.5)
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.31
        k.box(0.29, 0.035, 0.045, black, Math.cos(a) * 0.145, 0.085, Math.sin(a) * 0.145, [0, -a, 0])
        k.ball(0.026, black, Math.cos(a) * 0.28, 0.03, Math.sin(a) * 0.28, undefined, 8)
      }
      k.cyl(0.05, 0.05, black, 0, 0.095, 0, { seg: 10 })
      k.cyl(0.022, 0.3, chrome, 0, 0.26, 0, { seg: 10 })
      k.box(0.26, 0.05, 0.28, black, 0, 0.43, -0.01)
      k.box(0.44, 0.08, 0.48, leather, 0, 0.5, 0.02)
      for (const s of [-1, 1]) k.box(0.06, 0.06, 0.46, accent, s * 0.235, 0.555, 0.02)
      for (const s of [-1, 1]) {
        k.box(0.035, 0.18, 0.05, black, s * 0.275, 0.6, -0.03)
        k.box(0.07, 0.03, 0.24, leather, s * 0.275, 0.705, 0)
      }
      k.group(
        0,
        0.52,
        -0.21,
        0,
        () => {
          k.box(0.44, 0.84, 0.09, leather, 0, 0.44, 0)
          for (const s of [-1, 1]) {
            k.box(0.07, 0.56, 0.12, accent, s * 0.235, 0.32, 0.01)
            k.box(0.085, 0.2, 0.11, leather, s * 0.25, 0.72, 0, [0, 0, -s * 0.22])
            k.box(0.05, 0.08, 0.092, S(0x050506, 'matte'), s * 0.12, 0.62, 0)
          }
          k.box(0.2, 0.1, 0.07, leather, 0, 0.74, 0.075)
          k.box(0.26, 0.12, 0.07, leather, 0, 0.2, 0.075)
          k.box(0.07, 0.035, 0.002, accent, 0, 0.74, 0.111)
        },
        -0.16,
      )
    })
  /** Something pointing from a to b: a cylinder between them. */
  const rod = (a: THREE.Vector3, b: THREE.Vector3, rad: number, look: Look) => {
    const d = b.clone().sub(a)
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())
    const e = new THREE.Euler().setFromQuaternion(q)
    const m = a.clone().add(b).multiplyScalar(0.5)
    k.cyl(rad, d.length(), look, m.x, m.y, m.z, { seg: 8, rot: [e.x, e.y, e.z] })
  }
  /** A headset hanging in a plane (its band over the top), with lit rings round its cups. */
  const headset = (hue: number) => {
    k.ring(0.075, 0.009, black, 0, 0, 0, undefined, Math.PI, 14)
    for (const s of [-1, 1]) {
      k.cyl(0.045, 0.035, leather, s * 0.075, -0.012, 0, { seg: 14, rot: [0, 0, Math.PI / 2] })
      k.ring(0.04, 0.004, G(hue, 1.8), s * 0.094, -0.012, 0, [0, Math.PI / 2, 0], Math.PI * 2, 16)
    }
  }

  // ---- the room ----
  const carpet = canvasTexture(512, 512, (x) => {
    // Carpet tiles, each laid a quarter-turn from the next, with a red fleck through them.
    const T = 128
    for (let a = 0; a < 4; a++) {
      for (let b = 0; b < 4; b++) {
        const v = 28 + Math.floor(r() * 6)
        x.fillStyle = `rgb(${v},${v},${v + 5})`
        x.fillRect(a * T, b * T, T, T)
        x.fillStyle = 'rgba(255,255,255,0.035)'
        for (let i = 0; i < T; i += 4) {
          if ((a + b) % 2) x.fillRect(a * T + i, b * T, 1.5, T)
          else x.fillRect(a * T, b * T + i, T, 1.5)
        }
        for (let i = 0; i < 300; i++) {
          x.fillStyle = r() > 0.5 ? `rgba(255,255,255,${0.03 + r() * 0.05})` : `rgba(0,0,0,${0.05 + r() * 0.08})`
          x.fillRect(a * T + r() * T, b * T + r() * T, 1 + r() * 2, 1 + r() * 2)
        }
      }
    }
    for (let i = 0; i < 160; i++) {
      x.fillStyle = `rgba(200,30,50,${0.15 + r() * 0.2})`
      x.fillRect(r() * 512, r() * 512, 2, 2)
    }
    x.fillStyle = 'rgba(0,0,0,0.5)'
    for (let i = 0; i <= 4; i++) {
      x.fillRect(i * T - 1, 0, 2, 512)
      x.fillRect(0, i * T - 1, 512, 2)
    }
  })
  carpet.repeat.set(DEPTH / 2, (HALF * 2) / 2)
  k.plane(DEPTH, HALF * 2, M(new THREE.MeshStandardMaterial({ map: carpet, roughness: 0.95 })), -DEPTH / 2, FLOOR + 0.004, 0, 'up')
  k.plane(HALF * 2, H, wall, -DEPTH, FLOOR + H / 2, 0, 'x')
  k.plane(DEPTH, H, wall, -DEPTH / 2, FLOOR + H / 2, -HALF, 'z')
  k.plane(DEPTH, H, wall, -DEPTH / 2, FLOOR + H / 2, HALF, '-z')
  k.plane(DEPTH, HALF * 2, ceiling, -DEPTH / 2, FLOOR + H, 0, 'down')
  k.box(0.02, 0.08, HALF * 2, black, -DEPTH + 0.01, FLOOR + 0.04, 0)
  for (const s of [-1, 1]) k.box(DEPTH, 0.08, 0.02, black, -DEPTH / 2, FLOOR + 0.04, s * (HALF - 0.01))
  k.fade(HALF * 2, 0.45, -DEPTH + 0.01, FLOOR + H - 0.01, 0, [0, 0, 1], [0, -1, 0], 0.35)
  k.fade(HALF * 2, 0.35, -DEPTH + 0.01, FLOOR + 0.006, 0, [0, 0, 1], [1, 0, 0], 0.35)

  // A red line along each side wall over the booths, its light on the wall above and below.
  for (const s of [-1, 1] as const) {
    const x0 = s < 0 ? -0.3 : -2.15
    const len = -4.1 - x0
    k.box(-len, 0.02, 0.02, G(RED, 2), x0 + len / 2, FLOOR + 2.34, s * (HALF - 0.012))
    k.pool(-len + 0.3, 0.7, RED, 0.38, x0 + len / 2, FLOOR + 2.34, s * (HALF - 0.003), s < 0 ? 'z' : '-z')
  }

  // Hexagon lights over the middle: a honeycomb of seven, the shared edges drawn once.
  {
    const s = 0.4
    const at = { x: -2.3, z: 0.05 }
    const seen = new Set<string>()
    for (let q = -1; q <= 1; q++) {
      for (let rr = -1; rr <= 1; rr++) {
        if (Math.abs(q + rr) > 1) continue
        const cx = 1.5 * s * q
        const cz = Math.sqrt(3) * s * (rr + q / 2)
        for (let i = 0; i < 6; i++) {
          const a0 = (i / 6) * Math.PI * 2
          const a1 = ((i + 1) / 6) * Math.PI * 2
          const x0 = cx + s * Math.cos(a0)
          const z0 = cz + s * Math.sin(a0)
          const x1 = cx + s * Math.cos(a1)
          const z1 = cz + s * Math.sin(a1)
          const key = `${Math.round((x0 + x1) * 50)},${Math.round((z0 + z1) * 50)}`
          if (seen.has(key)) continue
          seen.add(key)
          k.box(s - 0.02, 0.025, 0.035, G(0xe8eeff, 1.22), at.x + (x0 + x1) / 2, FLOOR + H - 0.06, at.z + (z0 + z1) / 2, [0, -Math.atan2(z1 - z0, x1 - x0), 0])
        }
      }
    }
    k.pool(2.8, 2.8, 0xc8d4ff, 0.1, at.x, FLOOR + 0.008, at.z, 'up')
  }

  // ---- the booths ----
  const booth = (cx: number, side: 1 | -1, n: number, last: boolean) => {
    const hue = HUES[n % HUES.length]!
    const { w, deep, top, div } = BOOTH
    // Toward the next booth in the row, in the booth's own space.
    const ahead = side < 0 ? -1 : 1
    const my = top + 0.31
    k.group(cx, FLOOR, side * HALF, side < 0 ? 0 : Math.PI, () => {
      // Dividers, their front edges lit red.
      for (const s of last ? [-ahead, ahead] : [-ahead]) {
        k.box(0.025, div, deep + 0.18, graphite, (s * w) / 2, div / 2, (deep + 0.18) / 2)
        k.box(0.03, div - 0.02, 0.012, G(RED, 1.8), (s * w) / 2, div / 2, deep + 0.18)
        k.pool(0.35, 0.6, RED, 0.3, (s * w) / 2, 0.007, deep + 0.24, 'up')
      }
      // The desk, lit underneath along its front edge.
      k.box(w - 0.03, 0.03, deep, charcoal, 0, top - 0.015, deep / 2)
      k.box(w - 0.03, 0.06, 0.02, black, 0, top - 0.06, deep - 0.01)
      k.box(w - 0.06, 0.01, 0.01, G(hue, 1.9), 0, top - 0.095, deep - 0.03)
      k.pool(w * 1.2, 1.0, hue, 0.42, 0, 0.007, deep + 0.05, 'up')
      k.shadow(w - 0.1, deep, 0, 0.005, deep / 2, 0.45)
      // The screen, with a light behind it on the wall.
      k.pool(1.0, 0.7, hue, 0.4, 0, my + 0.02, 0.002, 'z')
      k.box(0.24, 0.012, 0.16, black, 0, top + 0.006, 0.12)
      k.box(0.05, 0.24, 0.025, black, 0, top + 0.13, 0.095)
      k.box(0.62, 0.36, 0.024, black, 0, my, 0.13)
      k.plane(0.6, 0.34, onScreen(n), 0, my, 0.1425, 'z')
      k.pool(0.8, 0.45, 0x9fb4ff, 0.28, 0, top + 0.003, 0.3, 'up')
      // Booth number over it.
      k.plane(0.11, 0.045, lit(sub(tags, n % 8, 8), 1.1), 0, 1.5, 0.003, 'z')
      // Mat, keyboard and mouse, a little askew.
      k.group(0, top, 0.42, (r() - 0.5) * 0.14, () => {
        k.plane(0.8, 0.3, lit(mat, 0.7), 0, 0.0015, 0.02, 'up')
        k.box(0.44, 0.022, 0.14, black, -0.05, 0.013, 0)
        k.plane(0.425, 0.125, lit(keys, 1.1), -0.05, 0.0245, 0, 'up')
        k.ball(0.03, black, 0.27, 0.012, 0.01, [1, 0.5, 1.6], 10)
      })
      // A headset on a hook on the divider.
      k.box(0.05, 0.012, 0.02, steel, -ahead * (w / 2 - 0.035), 1.125, 0.5)
      k.group(-ahead * (w / 2 - 0.06), 1.04, 0.5, Math.PI / 2, () => headset(hue))
      // The PC under the desk: its fans lit, its glass side glowing.
      const tx = ahead * (w / 2 - 0.135)
      k.box(0.2, 0.44, 0.42, black, tx, 0.24, 0.3)
      for (let j = 0; j < 3; j++) k.ring(0.048, 0.006, G(hue, 1.7), tx, 0.12 + j * 0.115, 0.511, undefined, Math.PI * 2, 18)
      k.plane(0.36, 0.38, G(hue, 0.3), tx - ahead * 0.101, 0.24, 0.3, ahead > 0 ? '-x' : 'x')
      // A drink, some cup noodles.
      if (n % 3 !== 1) can(ahead * 0.36, top, 0.2 + r() * 0.08, cans[n % 3]!)
      if (n % 2 === 0) noodle(-ahead * 0.32, top, 0.24, true)
      chair((r() - 0.5) * 0.1, 0, deep + 0.38 + r() * 0.12, Math.PI + (r() - 0.5) * 0.5, ACCENTS[n % ACCENTS.length]!)
    })
  }
  RIGHT.forEach((x, i) => booth(x, -1, i, i === RIGHT.length - 1))
  LEFT.forEach((x, i) => booth(x, 1, RIGHT.length + i, i === LEFT.length - 1))

  // Posters over the booths, and a no-smoking sign by the fridge.
  k.group(0, FLOOR, -HALF, 0, () => {
    for (const [px, i] of [
      [-1.17, 0],
      [-2.07, 3],
      [-2.97, 1],
    ] as const) {
      k.box(0.4, 0.54, 0.02, black, px, 1.88, 0.01)
      k.plane(0.37, 0.51, k.P(posters[i]!), px, 1.88, 0.0205, 'z')
    }
  })
  k.group(0, FLOOR, HALF, Math.PI, () => {
    for (const [px, i] of [[3.07, 2]] as const) {
      k.box(0.4, 0.54, 0.02, black, px, 1.88, 0.01)
      k.plane(0.37, 0.51, k.P(posters[i]!), px, 1.88, 0.0205, 'z')
    }
    k.plane(0.2, 0.2, k.P(noSmoking), 1.83, 2.28, 0.003, 'z')
  })

  // ---- the front desk by the door, on the left ----
  // Its own space: x runs into the shop (room x = -x), z comes out from the left wall.
  k.group(0, FLOOR, HALF, Math.PI, () => {
    const x0 = 0.4
    const x1 = 1.5
    const cx = (x0 + x1) / 2
    const len = x1 - x0
    // Against the wall: a back counter with the hot water on it, and cup noodles stacked above.
    k.box(len, 0.86, 0.36, charcoal, cx, 0.43, 0.18)
    k.box(len + 0.02, 0.03, 0.38, gloss, cx, 0.875, 0.19)
    for (const y of [1.3, 1.6]) {
      k.box(len, 0.02, 0.22, black, cx, y, 0.11)
      for (let i = 0; i < 8; i++) noodle(x0 + 0.08 + (i * (len - 0.16)) / 7, y + 0.01, 0.11)
    }
    k.group(x1 - 0.22, 0.89, 0.17, 0, () => {
      k.box(0.26, 0.44, 0.28, S(0xe6e7e9, 'gloss'), 0, 0.22, 0)
      k.plane(0.12, 0.075, lit(readerScreen, 1), 0, 0.34, 0.1405, 'z')
      k.box(0.03, 0.03, 0.03, S(0xd8232a, 'satin'), -0.045, 0.2, 0.15)
      k.box(0.03, 0.03, 0.03, S(0x1d4fb3, 'satin'), 0.045, 0.2, 0.15)
      k.box(0.2, 0.02, 0.08, steel, 0, 0.03, 0.15)
    })
    // The rates, lit, over it all.
    k.box(1.04, 0.59, 0.03, black, cx, 2.2, 0.015)
    k.plane(1.0, 0.55, lit(prices), cx, 2.2, 0.031, 'z')
    k.pool(1.5, 0.9, 0xffd6d6, 0.12, cx, 2.2, 0.002, 'z')
    // The front counter: the shop's name lit on its front, red light under its lip and at its foot.
    const fz0 = 0.62
    const fz1 = 1.12
    const fzc = (fz0 + fz1) / 2
    k.box(len, 1.0, fz1 - fz0, black, cx, 0.5, fzc)
    k.box(len + 0.06, 0.04, fz1 - fz0 + 0.08, gloss, cx, 1.02, fzc + 0.02)
    k.plane(len - 0.12, 0.44, lit(deskFront, 0.95), cx, 0.56, fz1 + 0.001, 'z')
    k.box(len, 0.012, 0.012, G(RED, 2), cx, 0.05, fz1 + 0.008)
    k.box(len + 0.04, 0.012, 0.012, G(RED, 1.8), cx, 0.993, fz1 + 0.056)
    k.pool(len + 0.7, 0.9, RED, 0.42, cx, 0.007, fz1 + 0.3, 'up')
    // On it: a card reader, a fan of member cards, a bell, and the staff's screen with its back to you.
    k.group(x0 + 0.2, 1.04, fzc + 0.12, 0.3, () => {
      k.box(0.09, 0.05, 0.12, black, 0, 0.025, 0)
      k.plane(0.072, 0.045, lit(readerScreen, 1.1), 0, 0.052, 0.005, [-Math.PI / 2 + 0.5, 0, 0])
    })
    k.box(0.12, 0.012, 0.08, black, x0 + 0.42, 1.046, fzc + 0.14)
    for (let i = 0; i < 3; i++) k.plane(0.086, 0.054, k.P(memberCard), x0 + 0.4 + i * 0.02, 1.053 + i * 0.001, fzc + 0.14, [-Math.PI / 2, 0, -0.3 + i * 0.3])
    k.lathe(
      [
        [0.038, 0],
        [0.036, 0.01],
        [0.028, 0.03],
        [0.014, 0.044],
        [0.001, 0.048],
      ],
      chrome,
      x1 - 0.22,
      1.04,
      fzc + 0.15,
      16,
    )
    k.ball(0.007, chrome, x1 - 0.22, 1.094, fzc + 0.15, undefined, 8)
    k.group(cx + 0.12, 1.04, fzc - 0.08, 0.15, () => {
      k.box(0.16, 0.012, 0.12, black, 0, 0.006, 0)
      k.box(0.04, 0.2, 0.025, black, 0, 0.11, -0.01)
      k.box(0.5, 0.3, 0.035, black, 0, 0.32, 0.0)
    })
    // The staff's stool behind.
    k.cyl(0.17, 0.05, leather, cx - 0.15, 0.72, 0.42, { seg: 16 })
    k.cyl(0.02, 0.68, chrome, cx - 0.15, 0.36, 0.42, { seg: 8 })
    k.ring(0.15, 0.008, chrome, cx - 0.15, 0.3, 0.42, [Math.PI / 2, 0, 0], Math.PI * 2, 18)
    k.cyl(0.18, 0.02, chrome, cx - 0.15, 0.01, 0.42, { seg: 16 })
    // The drinks fridge, lit inside.
    const fx = 1.83
    const fw = 0.55
    k.box(fw, 1.95, 0.6, S(0xd9dadc, 'satin'), fx, 0.975, 0.3)
    k.plane(fw - 0.08, 1.42, lit(fridgeInside, 1.05), fx, 0.92, 0.601, 'z')
    k.plane(fw - 0.08, 1.42, GL(0xe0f0ff), fx, 0.92, 0.608, 'z')
    k.plane(fw - 0.04, 0.12, lit(fridgeTop, 1.15), fx, 1.8, 0.601, 'z')
    k.box(0.02, 0.5, 0.03, chrome, fx - fw / 2 + 0.06, 1.0, 0.62)
    k.pool(0.9, 0.8, 0xdff0ff, 0.28, fx, 0.007, 0.85, 'up')
  })

  // ---- the back wall: the trophy wall, the VIP pod, a TV, certificates ----
  // Its own space: x is -room z (your right as you face it), z comes out of the wall.
  const L0 = SHOWCASE.base + 0.03
  const L1 = SHOWCASE.shelves[0] + 0.005
  const L2 = SHOWCASE.shelves[1] + 0.005

  const starShape = new THREE.Shape()
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5
    const rr = i % 2 ? 0.024 : 0.06
    if (i) starShape.lineTo(Math.cos(a) * rr, Math.sin(a) * rr)
    else starShape.moveTo(Math.cos(a) * rr, Math.sin(a) * rr)
  }
  const starGeo = new THREE.ExtrudeGeometry(starShape, { depth: 0.014, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.003, bevelSegments: 1 })
  starGeo.center()
  const pad = new THREE.Shape()
  pad.moveTo(0, 0.028)
  pad.bezierCurveTo(0.03, 0.028, 0.05, 0.032, 0.068, 0.02)
  pad.bezierCurveTo(0.088, 0.005, 0.092, -0.035, 0.078, -0.05)
  pad.bezierCurveTo(0.066, -0.06, 0.05, -0.045, 0.04, -0.028)
  pad.bezierCurveTo(0.03, -0.018, -0.03, -0.018, -0.04, -0.028)
  pad.bezierCurveTo(-0.05, -0.045, -0.066, -0.06, -0.078, -0.05)
  pad.bezierCurveTo(-0.092, -0.035, -0.088, 0.005, -0.068, 0.02)
  pad.bezierCurveTo(-0.05, 0.032, -0.03, 0.028, 0, 0.028)
  const padGeo = new THREE.ExtrudeGeometry(pad, { depth: 0.016, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2, curveSegments: 6 })
  padGeo.center()
  const shield = new THREE.Shape()
  shield.moveTo(-0.09, 0.1)
  shield.lineTo(0.09, 0.1)
  shield.lineTo(0.09, -0.01)
  shield.quadraticCurveTo(0.08, -0.08, 0, -0.12)
  shield.quadraticCurveTo(-0.08, -0.08, -0.09, -0.01)
  shield.closePath()
  const shieldGeo = new THREE.ExtrudeGeometry(shield, { depth: 0.018, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 1 })
  const CRYSTAL: Array<[number, number]> = [
    [0.034, 0],
    [0.04, 0.07],
    [0.038, 0.15],
    [0.026, 0.21],
    [0.001, 0.25],
  ]

  /** Trophies, each standing on y, facing +z, at scale s. */
  const cupT = (x: number, y: number, z: number, s: number, m: Look) => {
    k.box(0.11 * s, 0.05 * s, 0.11 * s, black, x, y + 0.025 * s, z)
    k.box(0.085 * s, 0.03 * s, 0.085 * s, black, x, y + 0.065 * s, z)
    k.plane(0.075 * s, 0.024 * s, k.P(plate), x, y + 0.025 * s, z + 0.0553 * s, 'z')
    k.lathe(
      CUP.map(([a, b]): [number, number] => [a * s, b * s]),
      m,
      x,
      y + 0.08 * s,
      z,
      18,
    )
    for (const d of [-1, 1]) k.ring(0.038 * s, 0.0065 * s, m, x + d * 0.072 * s, y + 0.245 * s, z, [0, 0, -d * (Math.PI / 2)], Math.PI, 12)
  }
  const starT = (x: number, y: number, z: number, s: number, m: Look) => {
    k.box(0.1 * s, 0.04 * s, 0.07 * s, black, x, y + 0.02 * s, z)
    k.cyl(0.03 * s, 0.02 * s, m, x, y + 0.05 * s, z, { seg: 12 })
    k.cyl(0.01 * s, 0.12 * s, m, x, y + 0.12 * s, z, { seg: 8 })
    k.add(starGeo.clone(), m, x, y + 0.24 * s, z, undefined, [s, s, s])
  }
  const padT = (x: number, y: number, z: number, s: number, m: Look) => {
    k.box(0.12 * s, 0.035 * s, 0.08 * s, black, x, y + 0.0175 * s, z)
    k.box(0.09 * s, 0.03 * s, 0.06 * s, black, x, y + 0.05 * s, z)
    for (const d of [-1, 1]) k.cyl(0.006 * s, 0.13 * s, m, x + d * 0.025 * s, y + 0.13 * s, z, { seg: 8 })
    k.add(padGeo.clone(), m, x, y + 0.235 * s, z, undefined, [s, s, s])
    for (const d of [-1, 1]) k.ball(0.007 * s, black, x + 0.045 * s + d * 0.01 * s, y + 0.24 * s + d * 0.008 * s, z + 0.013 * s, undefined, 6)
    k.box(0.022 * s, 0.007 * s, 0.004 * s, black, x - 0.045 * s, y + 0.24 * s, z + 0.013 * s)
    k.box(0.007 * s, 0.022 * s, 0.004 * s, black, x - 0.045 * s, y + 0.24 * s, z + 0.013 * s)
  }
  const crystalT = (x: number, y: number, z: number, s: number) => {
    k.box(0.09 * s, 0.04 * s, 0.07 * s, black, x, y + 0.02 * s, z)
    k.lathe(
      CRYSTAL.map(([a, b]): [number, number] => [a * s, b * s]),
      crystal,
      x,
      y + 0.04 * s,
      z,
      6,
    )
  }
  const columnT = (x: number, y: number, z: number, s: number, m: Look) => {
    k.box(0.09 * s, 0.04 * s, 0.09 * s, black, x, y + 0.02 * s, z)
    k.box(0.07 * s, 0.025 * s, 0.07 * s, m, x, y + 0.0525 * s, z)
    k.cyl(0.016 * s, 0.16 * s, m, x, y + 0.145 * s, z, { r2: 0.024 * s, seg: 4, rot: [0, Math.PI / 4, 0] })
    k.ball(0.032 * s, m, x, y + 0.257 * s, z, undefined, 12)
    k.ring(0.046 * s, 0.004 * s, m, x, y + 0.257 * s, z, [1.2, 0, 0.3], Math.PI * 2, 20)
  }
  const shieldT = (x: number, y: number, z: number) =>
    k.group(
      x,
      y,
      z,
      0,
      () => {
        k.box(0.12, 0.02, 0.08, black, 0, 0.01, -0.01)
        k.add(shieldGeo.clone(), walnut, 0, 0.15, -0.01)
        k.cyl(0.045, 0.006, gold, 0, 0.17, 0.015, { seg: 20, rot: [Math.PI / 2, 0, 0] })
        k.plane(0.1, 0.025, k.P(plate), 0, 0.09, 0.0135, 'z')
      },
      -0.08,
    )

  k.group(-DEPTH, FLOOR, 0, Math.PI / 2, () => {
    // ---- the trophy wall ----
    k.group(SHOWCASE.x, 0, 0, 0, () => {
      const { w, base, top } = SHOWCASE
      const dh = top - L0
      // The cabinet underneath: black doors with brass pulls, a lit line under the counter's lip.
      k.box(w, base, 0.42, black, 0, base / 2, 0.21)
      for (let i = 1; i < 4; i++) k.box(0.004, base - 0.1, 0.003, S(0x050506, 'matte'), -w / 2 + (i * w) / 4, base / 2, 0.421)
      for (let i = 0; i < 4; i++) k.box(0.1, 0.012, 0.014, gold, -w / 2 + ((i + 0.5) * w) / 4, base - 0.12, 0.427)
      k.box(w + 0.04, 0.03, 0.45, gloss, 0, base + 0.015, 0.225)
      k.box(w, 0.01, 0.01, G(0xfff0dc, 1.5), 0, base - 0.008, 0.43)
      k.pool(w + 0.4, 0.8, 0xfff0dc, 0.18, 0, 0.007, 0.7, 'up')
      // The display: lit from behind, black uprights, glass shelves with lit front edges, and light
      // falling on each level from above.
      k.plane(w - 0.04, dh, lit(backlight, 1.1), 0, L0 + dh / 2, 0.01, 'z')
      for (const px of [-w / 2, -w / 6, w / 6, w / 2]) k.box(0.04, dh, 0.34, black, px, L0 + dh / 2, 0.17)
      k.box(w + 0.04, 0.1, 0.36, black, 0, top + 0.05, 0.18)
      k.box(w - 0.08, 0.01, 0.01, G(0xfff0dc, 1.6), 0, top - 0.006, 0.32)
      for (const y of SHOWCASE.shelves) {
        for (let b = 0; b < 3; b++) {
          const bx = -w / 3 + (b * w) / 3
          k.box(w / 3 - 0.045, 0.01, 0.3, GL(0xe4eef4), bx, y, 0.16)
          k.box(w / 3 - 0.045, 0.006, 0.006, G(0xfff0dc, 1.4), bx, y - 0.003, 0.312)
        }
      }
      for (const y of [L0, L1, L2]) for (let b = 0; b < 3; b++) k.pool(0.72, 0.3, 0xfff0dc, 0.3, -w / 3 + (b * w) / 3, y + 0.007, 0.17, 'up')
      const z = 0.17
      // On the counter: the big ones.
      cupT(-0.98, L0, z, 1.35, silver)
      crystalT(-0.62, L0, z, 1.2)
      starT(-0.2, L0, z, 1.25, gold)
      padT(0.2, L0, z, 1.2, gold)
      cupT(0.66, L0, z, 1.15, bronze)
      shieldT(0.98, L0, z + 0.03)
      // The middle shelf: the champion's cup in the middle is the one that comes to you.
      padT(-0.95, L1, z, 0.95, silver)
      cupT(-0.62, L1, z, 0.85, gold)
      crystalT(-0.25, L1, z, 0.85)
      crystalT(0.25, L1, z, 0.85)
      columnT(0.62, L1, z, 1.0, gold)
      cupT(0.96, L1, z, 0.8, silver)
      // The top: medals on a rail, a team photo, the biggest cup.
      k.box(0.7, 0.012, 0.012, steel, -0.8, 2.34, 0.12)
      for (let i = 0; i < 4; i++) {
        const mx = -1.07 + i * 0.18
        for (const s of [-1, 1]) k.plane(0.026, 0.2, k.P(ribbon), mx + s * 0.014, 2.235, 0.12, [0, 0, -s * 0.07])
        k.cyl(0.033, 0.005, [gold, silver, bronze, gold][i]!, mx, 2.11, 0.124, { seg: 18, rot: [Math.PI / 2, 0, 0] })
      }
      cupT(-0.8, L2, z, 0.7, bronze)
      k.group(
        0,
        L2,
        0.15,
        0,
        () => {
          k.box(0.3, 0.23, 0.014, black, 0, 0.115, 0)
          k.plane(0.27, 0.2, k.P(photo), 0, 0.115, 0.0075, 'z')
        },
        -0.12,
      )
      starT(-0.27, L2, z, 0.9, silver)
      starT(0.27, L2, z, 0.9, gold)
      columnT(0.52, L2, z, 0.85, silver)
      cupT(0.82, L2, z, 1.55, gold)
      crystalT(1.08, L2, z, 0.75)
    })
    // The neon over it.
    const neon = new THREE.MeshBasicMaterial({ map: hallOfFame(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: new THREE.Color(1.6, 1.6, 1.6) })
    k.plane(2.0, 0.39, M(neon), SHOWCASE.x, 2.72, 0.03, 'z')
    k.pool(2.6, 0.9, RED, 0.3, SHOWCASE.x, 2.72, 0.002, 'z')
    // Certificates, framed, to its left.
    certificates.forEach((c, i) => {
      const y = 1.6 + i * 0.52
      k.box(0.44, 0.34, 0.02, black, -2.62, y, 0.01)
      k.plane(0.4, 0.3, k.P(c), -2.62, y, 0.0205, 'z')
    })
    // A TV on the right, showing a final.
    k.box(0.98, 0.58, 0.04, black, 2.85, 1.86, 0.03)
    k.plane(0.94, 0.53, onScreen(TV_CELL), 2.85, 1.86, 0.0505, 'z')
    k.pool(1.4, 1.0, 0x8fb0ff, 0.14, 2.85, 1.86, 0.002, 'z')

    // ---- the VIP pod ----
    k.group(VIP.x, 0, 0, 0, () => {
      const { w, deep, step } = VIP
      const dt = step + 0.74
      // The platform, carpeted dark red, its edges lit.
      k.box(w, step, deep, black, 0, step / 2, deep / 2)
      k.plane(w - 0.03, deep - 0.03, S(0x2c0b12, 'fabric'), 0, step + 0.001, deep / 2, 'up')
      k.box(w + 0.004, 0.012, 0.012, G(RED, 2.2), 0, step - 0.008, deep + 0.002)
      for (const s of [-1, 1]) k.box(0.012, 0.012, deep, G(RED, 2.2), s * (w / 2 + 0.002), step - 0.008, deep / 2)
      k.pool(w + 0.7, 0.8, RED, 0.5, 0, 0.007, deep + 0.25, 'up')
      // The wall behind: a padded hex panel rimmed in red, its light spilling round it.
      k.pool(w + 0.6, 2.1, RED, 0.45, 0, 1.68, 0.002, 'z')
      const pw = w - 0.1
      k.box(pw, 1.5, 0.03, black, 0, 1.68, 0.015)
      k.plane(pw - 0.04, 1.46, k.P(hexes), 0, 1.68, 0.031, 'z')
      for (const dy of [-1, 1]) k.box(pw + 0.014, 0.014, 0.014, G(RED, 2.4), 0, 1.68 + dy * 0.757, 0.036)
      for (const s of [-1, 1]) k.box(0.014, 1.5, 0.014, G(RED, 2.4), s * (pw / 2 + 0.007), 1.68, 0.036)
      // Glass either side, its edges lit.
      for (const s of [-1, 1]) {
        k.box(0.012, 1.4, 0.95, GL(0xd8ccd2), (s * w) / 2, step + 0.7, 0.475)
        k.box(0.016, 1.4, 0.012, G(RED, 1.9), (s * w) / 2, step + 0.7, 0.95)
        k.box(0.016, 0.012, 0.95, G(RED, 1.9), (s * w) / 2, step + 1.4, 0.475)
      }
      // The desk.
      k.box(1.42, 0.035, 0.68, gloss, 0, dt - 0.0175, 0.34)
      for (const s of [-1, 1]) k.box(0.04, dt - step - 0.035, 0.62, black, s * 0.67, step + (dt - step - 0.035) / 2, 0.32)
      k.box(1.36, 0.012, 0.012, G(0xff2b5a, 1.9), 0, dt - 0.05, 0.66)
      k.pool(1.6, 0.6, 0xff2b5a, 0.45, 0, step + 0.006, 0.75, 'up')
      k.plane(1.1, 0.36, lit(mat, 0.75), 0, dt + 0.0015, 0.47, 'up')
      k.box(0.44, 0.022, 0.14, black, -0.06, dt + 0.013, 0.46)
      k.plane(0.425, 0.125, lit(keys, 1.15), -0.06, dt + 0.0245, 0.46, 'up')
      k.pool(0.6, 0.3, 0xb03cff, 0.35, -0.06, dt + 0.003, 0.46, 'up')
      k.ball(0.03, black, 0.3, dt + 0.012, 0.48, [1, 0.5, 1.6], 10)
      // The curved screen on its stand.
      const shell = new THREE.BoxGeometry(MON.w + 0.024, MON.h + 0.024, 0.028, 24, 1, 1)
      shell.translate(0, 0, -0.0145)
      k.add(bend(shell, MON.R), black, 0, MON.y, MON.z)
      k.add(bend(new THREE.PlaneGeometry(MON.w, MON.h, 24, 1), MON.R), onScreen(VIP_CELL), 0, MON.y, MON.z)
      k.box(0.07, 0.34, 0.035, black, 0, dt + 0.17, MON.z - 0.06)
      k.box(0.12, 0.08, 0.03, black, 0, MON.y - 0.04, MON.z - 0.035)
      for (const s of [-1, 1]) k.box(0.26, 0.015, 0.05, black, s * 0.1, dt + 0.0075, MON.z - 0.04, [0, s * 0.5, 0])
      k.pool(1.0, 0.45, 0x9fb4ff, 0.3, 0, dt + 0.004, 0.42, 'up')
      // The PC on the desk, its fans lit.
      k.group(0.56, dt, 0.3, 0, () => {
        k.box(0.22, 0.48, 0.44, black, 0, 0.24, 0)
        k.plane(0.18, 0.42, G(0x7a3cff, 0.3), -0.111, 0.25, 0, '-x')
        HUES.slice(0, 3).forEach((c, j) => k.ring(0.05, 0.007, G(c, 1.9), 0, 0.1 + j * 0.13, 0.221, undefined, Math.PI * 2, 20))
      })
      // A mic on a boom arm, a headset on its stand, a drink, a controller, the nameplate.
      rod(new THREE.Vector3(-0.66, dt, 0.08), new THREE.Vector3(-0.66, dt + 0.36, 0.08), 0.012, black)
      rod(new THREE.Vector3(-0.66, dt + 0.36, 0.08), new THREE.Vector3(-0.42, dt + 0.44, 0.4), 0.01, black)
      k.cyl(0.024, 0.13, graphite, -0.42, dt + 0.37, 0.4, { seg: 12 })
      k.ring(0.024, 0.004, G(RED, 2), -0.42, dt + 0.305, 0.4, [Math.PI / 2, 0, 0], Math.PI * 2, 14)
      k.group(-0.5, dt, 0.16, 0.3, () => {
        k.cyl(0.06, 0.012, black, 0, 0.006, 0, { seg: 16 })
        k.cyl(0.008, 0.3, chrome, 0, 0.16, 0, { seg: 8 })
        k.box(0.1, 0.02, 0.03, black, 0, 0.31, 0)
        k.group(0, 0.235, 0, 0, () => headset(RED))
      })
      can(-0.36, dt, 0.56, cans[0]!)
      k.add(padGeo.clone(), gloss, 0.32, dt + 0.012, 0.6, [-Math.PI / 2, 0, 0.3], [0.85, 0.85, 0.85])
      k.box(0.2, 0.065, 0.012, GL(0xffffff), -0.56, dt + 0.0325, 0.6)
      k.plane(0.19, 0.055, lit(nameplate, 1.2), -0.56, dt + 0.0325, 0.6065, 'z')
      // The sign over it, hung from the ceiling.
      k.box(0.62, 0.2, 0.04, black, 0, 2.6, 0.75)
      k.plane(0.58, 0.17, lit(vipSign, 1.4), 0, 2.6, 0.7705, 'z')
      for (const s of [-1, 1]) k.box(0.004, 0.32, 0.004, steel, s * 0.25, 2.86, 0.75)
      // The chair, swung round as if someone's just got up.
      chair(0.34, step, 1.0, Math.PI + 0.65, S(0xb3141f, 'satin'))
    })
  })

  // ---- going in: the VIP pod's screen and the trophy wall glow ----
  const root = new THREE.Group()
  const hotspots: Hotspot[] = []
  const back = place(root, -DEPTH, FLOOR, 0, Math.PI / 2)

  // My clips: you sit down at the VIP pod, in front of its curved screen.
  {
    const vx = VIP.x
    const a = MON.w / 2 / MON.R
    const ex = MON.R * Math.sin(a)
    const ez = MON.z + MON.R * (1 - Math.cos(a)) + 0.0008
    const glow = glowMesh(MON.w + 0.24, MON.h + 0.24)
    glow.position.set(vx, MON.y, ez + 0.03)
    const hit = hitBox(VIP.w - 0.1, 1.0, 0.8)
    hit.position.set(vx, 1.15, 0.4)
    const anchor = new THREE.Object3D()
    anchor.position.set(vx, MON.y + MON.h / 2 + 0.14, MON.z)
    back.add(glow, hit, anchor)
    back.updateMatrix()
    const surface = [
      new THREE.Vector3(vx - ex, MON.y + MON.h / 2, ez),
      new THREE.Vector3(vx + ex, MON.y + MON.h / 2, ez),
      new THREE.Vector3(vx - ex, MON.y - MON.h / 2, ez),
      new THREE.Vector3(vx + ex, MON.y - MON.h / 2, ez),
    ].map((c) => c.applyMatrix4(back.matrix))
    hotspots.push({ id: 'clips', label: 'My clips', hit, glow, anchor, page: 'launcher', sounds: { start: 'keys', open: 'chime' }, approach: { surface } })
  }

  // My trophies: the champion's cup comes off the middle shelf, and its plaque comes out with it.
  const trophy = new Trophy()
  {
    const sx = SHOWCASE.x
    const dh = SHOWCASE.top - L0
    const glow = glowMesh(SHOWCASE.w + 0.2, dh + 0.2)
    glow.position.set(sx, L0 + dh / 2, 0.37)
    const hit = hitBox(SHOWCASE.w, dh + 0.1, 0.45)
    hit.position.set(sx, L0 + dh / 2, 0.22)
    const anchor = new THREE.Object3D()
    anchor.position.set(sx, SHOWCASE.top + 0.12, 0.3)
    trophy.root.position.set(sx, L1 + trophy.th / 2, 0.17)
    back.add(glow, hit, anchor, trophy.root)
    hotspots.push({ id: 'trophies', label: 'My trophies', hit, glow, anchor, page: 'plaque', sounds: { start: 'clink', open: 'slide' }, fly: { item: trophy, out: new THREE.Vector3(0, 0.03, 0.17) } })
  }

  let shown = -1
  let next = 6
  return {
    light: { color: 0xff8a9c, intensity: 11, at: [-2.1, FLOOR + 2.3, 0.2] },
    // In through the door: the trophy wall ahead and to the left, the VIP pod to its right.
    visit: { eye: new THREE.Vector3(-0.3, 1.6, 0.3), look: new THREE.Vector3(-4.2, 1.32, -0.08), via: new THREE.Vector3(0.35, 1.6, 0.1), hotspots, root },
    update(time) {
      // One booth's game changes every few seconds.
      const beat = Math.floor(time / 3.4)
      if (beat !== shown) {
        if (shown >= 0) sheet.paint(beat % 6, PLAYING[order[next++ % order.length]!]!)
        shown = beat
      }
      trophy.spin(time)
    },
  }
}
