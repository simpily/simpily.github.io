import * as THREE from 'three'
import { IndexCard } from '../card'
import { G, GL, Kit, M, S, sub, type Look, type Region } from '../kit'
import { canvasTexture, DEPTH, FLOOR, glowMesh, H, HALF, hitBox, place, type Furnished, type Hotspot } from './shared'

// ---- the café ----------------------------------------------------------------------------------------
// A neighbourhood coffee shop, western style: an espresso bar along the back under three chalk
// menu boards, a lit pastry case at the end of the counter, a corner with the milk and sugar and a
// community board, a leather banquette along the right wall under shelves of beans to take home, a
// two-top in the middle, and armchairs on a rug by the brick wall. Warm pendants, a dark ceiling,
// an "open late" neon over the bar.

/** The menu boards: their middle one is where you go to read my orders. */
const BOARD = { w: 0.85, h: 0.95, y: 2.33, step: 0.97, z: 1.05, face: 0.036 }
/** The community board, in the corner right of the bar; one recipe card on it comes to you. */
const NOTICE = { z: -1.95, y: 1.62, w: 1.15, h: 0.85, face: 0.028 }
const CARD = { x: 0.37, y: -0.03, w: 0.102, h: 0.152 }
/** The banquette's two tables (x), and the fig tree past its end. */
const TABLES = [-2.25, -1.2] as const
const FIG = { x: -0.33, z: -HALF + 0.38 }
/** The front counter (its customer face at x = FRONT) and the back bar along the wall. */
const FRONT = -2.1
const BACKX = -2.75
const BAR0 = -0.65
const BAR1 = 2.95
const TOP = 1.0
const BACKTOP = 0.92

const INK = '#efe8d8'
const CHALK_BG = '#1c221f'
const HAND = '"Bradley Hand", "Segoe Print", "Comic Neue", cursive'
const SANS = '"Helvetica Neue", Helvetica, Arial, sans-serif'

/** Text with its letters spread out (canvas letterSpacing isn't everywhere yet). */
function spaced(x: CanvasRenderingContext2D, text: string, cx: number, y: number, gap: number): void {
  const chars = [...text]
  const widths = chars.map((c) => x.measureText(c).width)
  const total = widths.reduce((a, b) => a + b, 0) + gap * (chars.length - 1)
  const align = x.textAlign
  x.textAlign = 'left'
  let at = cx - total / 2
  chars.forEach((c, i) => {
    x.fillText(c, at, y)
    at += widths[i]! + gap
  })
  x.textAlign = align
}

/** Oak herringbone. Drawn turned 45°, so the pattern repeats on a square: planks W × 4W with
 *  W√2 = 16 px, which makes its lattice (64, 0) and (0, 16) px, and 512 a multiple of both. */
function herringbone(r: () => number): THREE.CanvasTexture {
  const W = 16 / Math.SQRT2
  const L = 4 * W
  const shades = ['#b78955', '#a97c4b', '#c09060', '#9f7346', '#b38452', '#a77a4c', '#bd8c5a', '#ad8150']
  // One shade per plank, the same for every copy of it the canvas wraps to.
  const shade = new Map<string, string>()
  const pick = (key: string) => {
    let s = shade.get(key)
    if (!s) shade.set(key, (s = shades[Math.floor(r() * shades.length)]!))
    return s
  }
  return canvasTexture(512, 512, (x) => {
    x.fillStyle = '#6e4f31'
    x.fillRect(0, 0, 512, 512)
    x.translate(0, 0)
    x.rotate(Math.PI / 4)
    for (let m = -18; m <= 18; m++) {
      for (let n = -70; n <= 70; n++) {
        const ox = m * L + n * W
        const oy = -m * L + n * W
        if (Math.abs(ox) > 820 || oy < -420 || oy > 820) continue
        const mm = ((m % 8) + 8) % 8
        const nn = ((n % 32) + 32) % 32
        for (const [px, py, pw, ph, k] of [
          [ox, oy, L, W, 'h'],
          [ox, oy + W, W, L, 'v'],
        ] as const) {
          x.fillStyle = pick(`${mm},${nn},${k}`)
          x.fillRect(px, py, pw, ph)
          // Grain along the plank, and the joint round it.
          x.fillStyle = 'rgba(70,45,20,0.12)'
          if (k === 'h') for (let g = 0; g < 2; g++) x.fillRect(px + 2, py + 2 + ((g * 5 + mm) % 7), pw - 4, 0.8)
          else for (let g = 0; g < 2; g++) x.fillRect(px + 2 + ((g * 5 + nn) % 7), py + 2, 0.8, ph - 4)
          x.strokeStyle = 'rgba(40,24,10,0.55)'
          x.lineWidth = 0.8
          x.strokeRect(px, py, pw, ph)
        }
      }
    }
  })
}

/** Old red brick in stretcher bond, a little whitewash left on it here and there. */
function brickTexture(r: () => number): THREE.CanvasTexture {
  return canvasTexture(512, 512, (x) => {
    x.fillStyle = '#b9b0a3'
    x.fillRect(0, 0, 512, 512)
    const reds = ['#8e4a36', '#9c5640', '#7d3f2e', '#a3603f', '#86503e', '#93452f', '#a56a52']
    for (let row = 0; row < 16; row++) {
      const off = row % 2 ? 64 : 0
      for (let c = -1; c < 5; c++) {
        const bx = c * 128 + off
        x.fillStyle = reds[Math.floor(r() * reds.length)]!
        x.fillRect(bx + 2, row * 32 + 2, 124, 28)
        for (let i = 0; i < 26; i++) {
          x.fillStyle = `rgba(${r() > 0.5 ? '255,220,190' : '40,15,8'},${0.05 + r() * 0.08})`
          x.fillRect(bx + 2 + r() * 120, row * 32 + 3 + r() * 24, 2 + r() * 8, 1 + r() * 3)
        }
        if (r() > 0.86) {
          x.fillStyle = `rgba(235,228,215,${0.15 + r() * 0.25})`
          x.fillRect(bx + 2 + r() * 40, row * 32 + 2, 30 + r() * 60, 28)
        }
      }
    }
  })
}

/** White subway tile with pale grout, behind the bar. */
function tileTexture(r: () => number): THREE.CanvasTexture {
  return canvasTexture(256, 256, (x) => {
    x.fillStyle = '#c4bfb6'
    x.fillRect(0, 0, 256, 256)
    for (let row = 0; row < 8; row++) {
      const off = row % 2 ? 32 : 0
      for (let c = -1; c < 5; c++) {
        const v = 238 + Math.floor(r() * 10)
        x.fillStyle = `rgb(${v},${v - 2},${v - 6})`
        x.fillRect(c * 64 + off + 1.5, row * 32 + 1.5, 61, 29)
        x.fillStyle = 'rgba(255,255,255,0.5)'
        x.fillRect(c * 64 + off + 4, row * 32 + 4, 40, 2)
      }
    }
  })
}

/** The three chalk menu boards over the bar, side by side (each 512 × 576), left to right. */
function menuBoards(r: () => number): THREE.CanvasTexture {
  const boards: Array<{ title: string; items: Array<[string, string]>; foot?: string; draw: (x: CanvasRenderingContext2D) => void }> = [
    {
      title: 'BAKERY',
      items: [
        ['Croissant', '28'],
        ['Pain au chocolat', '32'],
        ['Almond croissant', '36'],
        ['Blueberry muffin', '30'],
        ['Cinnamon roll', '34'],
        ['Banana bread', '30'],
        ['Choc chip cookie', '20'],
      ],
      draw: (x) => {
        // A croissant.
        x.beginPath()
        x.ellipse(256, 500, 54, 22, 0, Math.PI, 0)
        x.stroke()
        for (const dx of [-30, -10, 10, 30]) {
          x.beginPath()
          x.moveTo(256 + dx, 480)
          x.quadraticCurveTo(256 + dx * 1.2, 492, 256 + dx * 0.9, 500)
          x.stroke()
        }
      },
    },
    {
      title: 'ESPRESSO',
      items: [
        ['Espresso', '30'],
        ['Macchiato', '34'],
        ['Cortado', '38'],
        ['Flat white', '42'],
        ['Cappuccino', '42'],
        ['Latte', '42'],
        ['Mocha', '46'],
      ],
      foot: 'oat · soy · almond +5    extra shot +8',
      draw: (x) => {
        // A cup and saucer, steaming.
        x.beginPath()
        x.moveTo(222, 478)
        x.lineTo(228, 512)
        x.quadraticCurveTo(256, 526, 284, 512)
        x.lineTo(290, 478)
        x.closePath()
        x.stroke()
        x.beginPath()
        x.ellipse(256, 526, 50, 7, 0, 0, Math.PI * 2)
        x.stroke()
        x.beginPath()
        x.arc(296, 492, 9, -Math.PI / 2, Math.PI / 2)
        x.stroke()
        for (const dx of [-12, 4]) {
          x.beginPath()
          x.moveTo(256 + dx, 468)
          x.bezierCurveTo(248 + dx, 456, 266 + dx, 448, 256 + dx, 434)
          x.stroke()
        }
      },
    },
    {
      title: 'BREW BAR',
      items: [
        ['Pour over', '55'],
        ['Batch brew', '32'],
        ['Cold brew', '45'],
        ['Iced latte', '46'],
        ['Matcha latte', '46'],
        ['Chai latte', '44'],
        ['Hot chocolate', '40'],
      ],
      draw: (x) => {
        // A pour-over cone on a carafe.
        x.beginPath()
        x.moveTo(226, 452)
        x.lineTo(286, 452)
        x.lineTo(264, 484)
        x.lineTo(248, 484)
        x.closePath()
        x.stroke()
        x.beginPath()
        x.moveTo(244, 488)
        x.quadraticCurveTo(222, 512, 236, 528)
        x.lineTo(276, 528)
        x.quadraticCurveTo(290, 512, 268, 488)
        x.stroke()
      },
    },
  ]
  return canvasTexture(1536, 576, (x) => {
    boards.forEach((b, i) => {
      x.save()
      x.translate(i * 512, 0)
      x.fillStyle = CHALK_BG
      x.fillRect(0, 0, 512, 576)
      // Old chalk, wiped off: faint smears all over.
      for (let s = 0; s < 40; s++) {
        x.strokeStyle = `rgba(239,232,216,${0.015 + r() * 0.025})`
        x.lineWidth = 10 + r() * 30
        x.beginPath()
        const sx = r() * 512
        const sy = r() * 576
        x.moveTo(sx, sy)
        x.quadraticCurveTo(sx + (r() - 0.5) * 200, sy + (r() - 0.5) * 80, sx + (r() - 0.5) * 260, sy + (r() - 0.5) * 60)
        x.stroke()
      }
      x.strokeStyle = 'rgba(239,232,216,0.32)'
      x.lineWidth = 2
      x.strokeRect(18, 18, 476, 540)
      x.fillStyle = INK
      x.textAlign = 'center'
      x.textBaseline = 'alphabetic'
      x.font = `700 46px ${SANS}`
      spaced(x, b.title, 256, 92, 9)
      x.fillRect(206, 112, 100, 2)
      x.font = `400 27px ${SANS}`
      b.items.forEach(([name, price], j) => {
        const y = 164 + j * 40
        x.textAlign = 'left'
        x.fillText(name, 52, y)
        x.textAlign = 'right'
        x.fillText(price, 460, y)
        const w = x.measureText(price).width
        x.textAlign = 'left'
        const from = 52 + x.measureText(name).width + 10
        for (let d = from; d < 460 - w - 10; d += 9) x.fillRect(d, y - 3, 2, 2)
      })
      if (b.foot) {
        x.textAlign = 'center'
        x.font = `italic 400 20px Georgia, serif`
        x.fillStyle = 'rgba(239,232,216,0.75)'
        x.fillText(b.foot, 256, 450)
      }
      x.strokeStyle = 'rgba(239,232,216,0.8)'
      x.lineWidth = 2.5
      x.lineCap = 'round'
      b.draw(x)
      // Chalk grain: the board showing through every stroke.
      x.fillStyle = CHALK_BG
      for (let g = 0; g < 7000; g++) {
        x.globalAlpha = 0.2 + r() * 0.35
        x.fillRect(r() * 512, r() * 576, 1.4, 1.4)
      }
      x.globalAlpha = 1
      x.restore()
    })
  })
}

/** "open late" in warm neon script, with a crescent moon, on a transparent ground. */
function neonTexture(): THREE.CanvasTexture {
  const t = canvasTexture(512, 192, (x) => {
    x.clearRect(0, 0, 512, 192)
    const tube = '#ffd8c4'
    const halo = '#ff8a5c'
    x.textAlign = 'center'
    x.textBaseline = 'middle'
    x.font = `italic 600 88px "Snell Roundhand", "Brush Script MT", "Segoe Script", ${HAND}`
    x.lineJoin = 'round'
    for (const [blur, a] of [
      [28, 0.7],
      [12, 0.9],
      [0, 1],
    ] as const) {
      x.shadowColor = halo
      x.shadowBlur = blur
      x.globalAlpha = a
      x.fillStyle = blur ? halo : tube
      x.fillText('open late', 284, 100)
      // The moon: a crescent as one bent tube.
      x.strokeStyle = blur ? halo : tube
      x.lineWidth = 7
      x.beginPath()
      x.arc(62, 96, 34, Math.PI * 0.62, Math.PI * 1.9)
      x.arc(80, 82, 26, Math.PI * 1.72, Math.PI * 0.8, true)
      x.stroke()
    }
  })
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
  return t
}

/** Steam: soft wisps that repeat up the canvas (scrolled to rise), and a fade over the height. */
function steamTextures(): { wisps: THREE.CanvasTexture; fade: THREE.CanvasTexture } {
  const wisps = canvasTexture(64, 256, (x) => {
    x.clearRect(0, 0, 64, 256)
    for (let s = 0; s < 3; s++) {
      const phase = s * 2.1
      for (let i = 0; i < 160; i++) {
        const t = i / 160
        const cx = 32 + Math.sin(t * Math.PI * 4 + phase) * 9 + Math.sin(t * Math.PI * 2 + phase * 1.7) * 5
        for (const dy of [-256, 0, 256]) {
          const cy = 256 - t * 256 + dy
          const g = x.createRadialGradient(cx, cy, 0, cx, cy, 10)
          g.addColorStop(0, 'rgba(255,255,255,0.09)')
          g.addColorStop(1, 'rgba(255,255,255,0)')
          x.fillStyle = g
          x.fillRect(cx - 10, cy - 10, 20, 20)
        }
      }
    }
  })
  const fade = canvasTexture(4, 64, (x) => {
    const g = x.createLinearGradient(0, 64, 0, 0)
    g.addColorStop(0, '#000')
    g.addColorStop(0.18, '#fff')
    g.addColorStop(0.55, '#999')
    g.addColorStop(1, '#000')
    x.fillStyle = g
    x.fillRect(0, 0, 4, 64)
  })
  fade.wrapS = fade.wrapT = THREE.ClampToEdgeWrapping
  return { wisps, fade }
}

/** The front of the recipe card that comes off the board: ruled, its title in blue ink. */
function cardFront(): THREE.CanvasTexture {
  const t = canvasTexture(256, 384, (x) => {
    x.fillStyle = '#fbf6ea'
    x.fillRect(0, 0, 256, 384)
    x.fillStyle = 'rgba(214,86,74,0.55)'
    x.fillRect(0, 58, 256, 2)
    x.fillStyle = 'rgba(96,140,196,0.3)'
    for (let y = 86; y < 384; y += 22) x.fillRect(0, y, 256, 1)
    x.fillStyle = '#24345a'
    x.textAlign = 'left'
    x.font = `400 34px ${HAND}`
    x.fillText('My recipes', 22, 48)
    // A heart, and a few lines of writing too small to read.
    x.beginPath()
    x.moveTo(214, 34)
    x.bezierCurveTo(204, 22, 192, 34, 214, 50)
    x.bezierCurveTo(236, 34, 224, 22, 214, 34)
    x.fill()
    x.strokeStyle = 'rgba(36,52,90,0.75)'
    x.lineWidth = 2
    x.lineCap = 'round'
    const lines = [150, 120, 170, 90, 140, 110, 160, 80]
    lines.forEach((len, i) => {
      const y = 104 + i * 22
      x.beginPath()
      x.moveTo(24, y)
      for (let p = 24; p < 24 + len; p += 6) x.lineTo(p + 3, y + (p % 12 ? -3 : 1))
      x.stroke()
    })
  })
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
  return t
}

export function furnishCafe(k: Kit): Furnished {
  const r = k.r

  // ---- looks ----
  const green = S(0x22382e, 'matte')
  const greenGloss = S(0x1f3a2f, 'gloss')
  const plaster = S(0xece3d3, 'matte')
  // Dark overhead, and unlit: the room's light, even well down from it, left a warm patch on it
  // that filled the top half of a phone's tall view.
  const ceiling = G(0x2e2a26, 1)
  const oak = S(0xb88a5a, 'satin')
  const oakDark = S(0x8f6743, 'satin')
  const walnut = S(0x4e3424, 'satin')
  const marble = S(0xeae5dd, 'satin')
  const black = S(0x17181a, 'satin')
  const steel = S(0xb7bcc2, 'metal')
  const chrome = S(0xdfe3e8, 'chrome')
  const brass = S(0xc39a52, 'metal')
  const ceramic = S(0xf6f4ef, 'gloss')
  const paper = S(0xf3efe6, 'matte')
  const kraft = S(0xb08a5e, 'matte')
  const leather = S(0x2e4a3d, 'satin')
  const coffee = S(0x3a2214, 'gloss')
  const warm = (i: number) => G(0xffd59a, i)
  const litMat = new THREE.MeshBasicMaterial({ map: k.atlas.texture, vertexColors: true })
  const lit = (region: Region, i = 1): Look => ({ mat: litMat, c: new THREE.Color(i, i, i), r: region })

  // ---- printed things, into the atlas ----
  const tags = k.atlas.draw(384, 20, (x) => {
    const names = ['Croissant', 'Pain choc', 'Muffin', 'Cinnamon', 'Cookie', 'Cheesecake', 'Banana loaf', 'Scone']
    names.forEach((n, i) => {
      x.fillStyle = '#fbf8f1'
      x.fillRect(i * 48 + 1, 1, 46, 18)
      x.fillStyle = '#2a2622'
      x.font = `600 8px ${SANS}`
      x.textAlign = 'center'
      x.fillText(n, i * 48 + 24, 10)
      x.fillStyle = '#a4442e'
      x.fillText(String(20 + ((i * 7) % 18)), i * 48 + 24, 17)
    })
  })
  const till = k.atlas.draw(64, 48, (x, w, h) => {
    x.fillStyle = '#f4f2ee'
    x.fillRect(0, 0, w, h)
    x.fillStyle = '#2e4a3d'
    x.fillRect(0, 0, w, 8)
    for (let i = 0; i < 6; i++) {
      x.fillStyle = ['#e8d9c2', '#d6e4da', '#f1d3c9'][i % 3]!
      x.fillRect(4 + (i % 3) * 14, 12 + Math.floor(i / 3) * 14, 12, 12)
    }
    x.fillStyle = '#ddd'
    x.fillRect(48, 12, 13, 32)
    x.fillStyle = '#2e4a3d'
    x.fillRect(48, 38, 13, 6)
  })
  const pickup = k.atlas.draw(160, 44, (x, w, h) => {
    x.fillStyle = '#1f3a2f'
    x.fillRect(0, 0, w, h)
    x.fillStyle = INK
    x.textAlign = 'center'
    x.font = `600 22px ${SANS}`
    spaced(x, 'PICK UP', w / 2, 30, 5)
  })
  const cork = k.atlas.draw(256, 190, (x, w, h) => {
    x.fillStyle = '#b88d5e'
    x.fillRect(0, 0, w, h)
    for (let i = 0; i < 2600; i++) {
      x.fillStyle = `rgba(${r() > 0.5 ? '90,55,25' : '230,200,160'},${0.15 + r() * 0.3})`
      x.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2)
    }
    // A kraft strip across the top, lettered by hand.
    x.fillStyle = '#d9c3a0'
    x.fillRect(60, 6, 136, 22)
    x.fillStyle = '#2a2622'
    x.textAlign = 'center'
    x.font = `400 15px ${HAND}`
    x.fillText('Community board', 128, 22)
  })
  const flyers = [
    k.atlas.draw(64, 88, (x, w, h) => {
      x.fillStyle = '#1e2a44'
      x.fillRect(0, 0, w, h)
      x.fillStyle = '#ffd36b'
      x.font = `800 15px ${SANS}`
      x.textAlign = 'center'
      x.fillText('OPEN', w / 2, 22)
      x.fillText('MIC', w / 2, 38)
      x.beginPath()
      x.arc(w / 2, 54, 7, 0, Math.PI * 2)
      x.fill()
      x.fillRect(w / 2 - 1, 60, 2, 12)
      x.fillStyle = '#f4efe6'
      x.font = `500 7px ${SANS}`
      x.fillText('Thursdays · 8pm', w / 2, 82)
    }),
    k.atlas.draw(64, 88, (x, w, h) => {
      x.fillStyle = '#dcebd9'
      x.fillRect(0, 0, w, h)
      x.fillStyle = '#f2b35a'
      x.beginPath()
      x.arc(w / 2, 30, 13, 0, Math.PI * 2)
      x.fill()
      x.fillStyle = '#2f5a3e'
      x.font = `700 10px ${SANS}`
      x.textAlign = 'center'
      x.fillText('Sunday yoga', w / 2, 60)
      x.font = `400 7px ${SANS}`
      x.fillText('in the park · 9am', w / 2, 72)
    }),
    k.atlas.draw(64, 88, (x, w, h) => {
      x.fillStyle = '#f7f4ee'
      x.fillRect(0, 0, w, h)
      x.fillStyle = '#2a2622'
      x.font = `700 9px ${SANS}`
      x.textAlign = 'center'
      x.fillText('GUITAR', w / 2, 16)
      x.fillText('LESSONS', w / 2, 27)
      x.font = `400 6px ${SANS}`
      x.fillText('all levels welcome', w / 2, 38)
      // Tear-off tabs along the foot, two already taken.
      for (let i = 0; i < 7; i++) {
        if (i === 2 || i === 5) continue
        x.fillStyle = '#efe9df'
        x.fillRect(2 + i * 8.6, 56, 7.6, 32)
        x.fillStyle = '#555'
        x.fillRect(5 + i * 8.6, 60, 1.5, 24)
      }
      x.fillStyle = '#bbb'
      x.fillRect(0, 55, w, 1)
    }),
  ]
  const polaroids = [0, 1].map((i) =>
    k.atlas.draw(48, 56, (x, w) => {
      x.fillStyle = '#fbfaf7'
      x.fillRect(0, 0, w, 56)
      const g = x.createLinearGradient(0, 4, 0, 44)
      if (i === 0) {
        g.addColorStop(0, '#f6b26b')
        g.addColorStop(1, '#6b3f6f')
      } else {
        g.addColorStop(0, '#7a4a2a')
        g.addColorStop(1, '#3a2214')
      }
      x.fillStyle = g
      x.fillRect(4, 4, 40, 40)
      if (i === 1) {
        // Latte art from above: a cup with a heart in it.
        x.fillStyle = '#c99a6a'
        x.beginPath()
        x.arc(24, 24, 14, 0, Math.PI * 2)
        x.fill()
        x.fillStyle = '#f6ead8'
        x.beginPath()
        x.moveTo(24, 20)
        x.bezierCurveTo(18, 12, 12, 22, 24, 30)
        x.bezierCurveTo(36, 22, 30, 12, 24, 20)
        x.fill()
      } else {
        x.fillStyle = '#2a1a2a'
        for (let b = 0; b < 6; b++) x.fillRect(4 + b * 7, 30 - ((b * 5) % 12), 6, 20)
      }
    }),
  )
  const swap = k.atlas.draw(96, 24, (x, w, h) => {
    x.fillStyle = '#e8d6b4'
    x.fillRect(0, 0, w, h)
    x.fillStyle = '#7a2e22'
    x.font = `400 15px ${HAND}`
    x.textAlign = 'center'
    x.fillText('Recipe swap!', w / 2, 17)
  })
  const smallCard = k.atlas.draw(40, 64, (x, w, h) => {
    x.fillStyle = '#fbf6ea'
    x.fillRect(0, 0, w, h)
    x.fillStyle = 'rgba(214,86,74,0.6)'
    x.fillRect(0, 11, w, 1)
    x.fillStyle = 'rgba(96,140,196,0.35)'
    for (let y = 18; y < h; y += 6) x.fillRect(0, y, w, 1)
    x.fillStyle = 'rgba(40,40,60,0.7)'
    x.fillRect(4, 5, 22, 3)
    for (let y = 16; y < h - 4; y += 6) x.fillRect(4, y, 10 + ((y * 7) % 22), 1.5)
  })
  const bagLabels = ['#2e4a3d', '#c8553d', '#e9c46a', '#264653'].map((col, i) =>
    k.atlas.draw(48, 64, (x, w, h) => {
      x.fillStyle = '#f5efe3'
      x.fillRect(0, 0, w, h)
      x.fillStyle = col
      x.fillRect(0, 0, w, 24)
      x.fillStyle = '#f5efe3'
      x.beginPath()
      x.arc(w / 2, 12, 7, 0, Math.PI * 2)
      x.fill()
      x.fillStyle = '#2a2622'
      x.font = `700 7px ${SANS}`
      x.textAlign = 'center'
      x.fillText(['HOUSE', 'ETHIOPIA', 'COLOMBIA', 'DECAF'][i]!, w / 2, 36)
      x.font = `400 6px ${SANS}`
      x.fillText(['espresso', 'filter', 'filter', 'espresso'][i]!, w / 2, 46)
      x.fillRect(16, 54, 16, 1)
    }),
  )
  const carafeLabels = ['WHOLE', 'OAT'].map((t) =>
    k.atlas.draw(40, 16, (x, w, h) => {
      x.fillStyle = '#1d1e20'
      x.fillRect(0, 0, w, h)
      x.fillStyle = '#f1ede4'
      x.font = `700 9px ${SANS}`
      x.textAlign = 'center'
      x.fillText(t, w / 2, 12)
    }),
  )
  const thanks = k.atlas.draw(64, 24, (x, w, h) => {
    x.fillStyle = '#141414'
    x.fillRect(0, 0, w, h)
    x.fillStyle = '#d8d2c6'
    x.font = `400 10px ${HAND}`
    x.textAlign = 'center'
    x.fillText('thank you', w / 2, 16)
  })
  const restroom = k.atlas.draw(48, 64, (x, w, h) => {
    x.fillStyle = '#c39a52'
    x.fillRect(0, 0, w, h)
    x.fillStyle = '#1f2a24'
    x.fillRect(3, 3, w - 6, h - 6)
    x.fillStyle = '#e9dcc2'
    // Two figures.
    for (const cx of [16, 32]) {
      x.beginPath()
      x.arc(cx, 18, 4, 0, Math.PI * 2)
      x.fill()
      x.fillRect(cx - 4, 24, 8, 16)
    }
    x.font = `600 7px ${SANS}`
    x.textAlign = 'center'
    x.fillText('RESTROOM', w / 2, 54)
  })
  const clockFace = k.atlas.draw(128, 128, (x) => {
    x.fillStyle = '#20231f'
    x.fillRect(0, 0, 128, 128)
    x.fillStyle = '#f4efe4'
    x.beginPath()
    x.arc(64, 64, 62, 0, Math.PI * 2)
    x.fill()
    x.fillStyle = '#1d1e20'
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2
      const big = i % 5 === 0
      x.save()
      x.translate(64 + Math.sin(a) * 54, 64 - Math.cos(a) * 54)
      x.rotate(a)
      x.fillRect(big ? -1.5 : -0.5, -4, big ? 3 : 1, big ? 9 : 4)
      x.restore()
    }
    x.font = `500 9px ${SANS}`
    x.textAlign = 'center'
    x.fillText('NIGHT OWL', 64, 44)
  })
  const art = [
    // Hills at dusk.
    k.atlas.draw(96, 128, (x, w, h) => {
      const g = x.createLinearGradient(0, 0, 0, h)
      g.addColorStop(0, '#f3c98b')
      g.addColorStop(1, '#e07a5f')
      x.fillStyle = g
      x.fillRect(0, 0, w, h)
      x.fillStyle = '#fbe7c6'
      x.beginPath()
      x.arc(62, 52, 14, 0, Math.PI * 2)
      x.fill()
      for (const [y, col] of [
        [80, '#3d405b'],
        [96, '#2a2c44'],
      ] as const) {
        x.fillStyle = col
        x.beginPath()
        x.moveTo(0, h)
        x.lineTo(0, y)
        for (let p = 0; p <= w; p += 8) x.lineTo(p, y - Math.sin(p * 0.07 + y) * 10)
        x.lineTo(w, h)
        x.fill()
      }
    }),
    // A coffee plant, in line.
    k.atlas.draw(96, 128, (x, w, h) => {
      x.fillStyle = '#f2ece0'
      x.fillRect(0, 0, w, h)
      x.strokeStyle = '#2e4a3d'
      x.lineWidth = 2
      x.beginPath()
      x.moveTo(48, 118)
      x.quadraticCurveTo(44, 70, 50, 14)
      x.stroke()
      for (let i = 0; i < 6; i++) {
        const y = 30 + i * 14
        const s = i % 2 ? 1 : -1
        x.beginPath()
        x.ellipse(48 + s * 16, y, 14, 6, s * 0.5, 0, Math.PI * 2)
        x.stroke()
        if (i % 2) {
          x.fillStyle = '#b5332e'
          x.beginPath()
          x.arc(48 - s * 4, y + 6, 3, 0, Math.PI * 2)
          x.fill()
        }
      }
    }),
    // Shapes: a print in the café's colours.
    k.atlas.draw(96, 128, (x, w, h) => {
      x.fillStyle = '#efe6d6'
      x.fillRect(0, 0, w, h)
      x.fillStyle = '#2e4a3d'
      x.beginPath()
      x.arc(34, 46, 24, 0, Math.PI * 2)
      x.fill()
      x.fillStyle = '#c8553d'
      x.fillRect(46, 60, 34, 46)
      x.fillStyle = '#e9c46a'
      x.beginPath()
      x.moveTo(14, 112)
      x.lineTo(44, 74)
      x.lineTo(70, 112)
      x.fill()
    }),
  ]
  const rug = k.atlas.draw(256, 180, (x, w, h) => {
    x.fillStyle = '#8c3b2e'
    x.fillRect(0, 0, w, h)
    x.strokeStyle = '#e9c98f'
    x.lineWidth = 4
    x.strokeRect(10, 10, w - 20, h - 20)
    x.strokeStyle = '#2e4a3d'
    x.lineWidth = 8
    x.strokeRect(22, 22, w - 44, h - 44)
    x.fillStyle = '#e9c98f'
    for (let i = 0; i < 5; i++) {
      const cx = 48 + i * 40
      x.beginPath()
      x.moveTo(cx, h / 2 - 26)
      x.lineTo(cx + 16, h / 2)
      x.lineTo(cx, h / 2 + 26)
      x.lineTo(cx - 16, h / 2)
      x.closePath()
      x.fill()
    }
    for (let i = 0; i < 900; i++) {
      x.fillStyle = `rgba(0,0,0,${r() * 0.1})`
      x.fillRect(r() * w, r() * h, 2, 2)
    }
  })
  const aframe = k.atlas.draw(128, 190, (x, w, h) => {
    x.fillStyle = CHALK_BG
    x.fillRect(0, 0, w, h)
    x.fillStyle = INK
    x.textAlign = 'center'
    x.font = `400 18px ${HAND}`
    x.fillText('Come in,', w / 2, 34)
    x.fillText("we're open", w / 2, 56)
    x.fillText('late!', w / 2, 78)
    x.font = `400 12px ${HAND}`
    x.fillText('flat white · 42', w / 2, 112)
    x.fillText('cold brew · 45', w / 2, 132)
    x.fillText('banana bread · 30', w / 2, 152)
    x.strokeStyle = INK
    x.lineWidth = 1.5
    x.beginPath()
    x.arc(w / 2, 170, 6, Math.PI * 0.6, Math.PI * 1.9)
    x.stroke()
  })

  // ---- the room ----
  const floor = herringbone(r)
  floor.repeat.set(DEPTH / 2.24, (HALF * 2) / 2.24)
  k.plane(DEPTH, HALF * 2, M(new THREE.MeshStandardMaterial({ map: floor, roughness: 0.42 })), -DEPTH / 2, FLOOR + 0.004, 0, 'up')
  k.plane(HALF * 2, H, green, -DEPTH, FLOOR + H / 2, 0, 'x')
  // The right wall: warm plaster over a green wainscot with an oak rail.
  k.plane(DEPTH, H, plaster, -DEPTH / 2, FLOOR + H / 2, -HALF, 'z')
  k.box(DEPTH, 0.95, 0.02, green, -DEPTH / 2, FLOOR + 0.475, -HALF + 0.01)
  k.box(DEPTH, 0.035, 0.04, oak, -DEPTH / 2, FLOOR + 0.965, -HALF + 0.02)
  // The left wall: bare brick.
  const brick = brickTexture(r)
  brick.repeat.set(DEPTH / 0.92, H / 1.2)
  k.plane(DEPTH, H, M(new THREE.MeshStandardMaterial({ map: brick, roughness: 0.92 })), -DEPTH / 2, FLOOR + H / 2, HALF, '-z')
  k.plane(DEPTH, HALF * 2, ceiling, -DEPTH / 2, FLOOR + H, 0, 'down')
  const skirt = S(0x2a211b, 'satin')
  for (const s of [-1, 1]) k.box(DEPTH, 0.09, 0.02, skirt, -DEPTH / 2, FLOOR + 0.045, s * (HALF - 0.01))
  // A round duct along the ceiling on the right, on straps.
  const duct = S(0x3b3c3e, 'metal')
  k.cyl(0.16, DEPTH - 0.05, duct, -DEPTH / 2, FLOOR + H - 0.3, -1.95, { rot: [0, 0, Math.PI / 2], seg: 16 })
  for (const x of [-0.6, -1.8, -3.0]) {
    k.ring(0.165, 0.008, black, x, FLOOR + H - 0.3, -1.95, [0, Math.PI / 2, 0], Math.PI * 2, 18)
    k.box(0.01, 0.14, 0.02, black, x, FLOOR + H - 0.07, -1.95)
  }
  // Downlights over the bar.
  for (const z of [0.1, 1.1, 2.1, 3.1]) {
    k.cyl(0.06, 0.012, black, -3.2, FLOOR + H - 0.006, z, { seg: 14 })
    k.cyl(0.04, 0.004, warm(1.3), -3.2, FLOOR + H - 0.014, z, { seg: 12 })
  }
  k.fade(HALF * 2, 0.5, -DEPTH + 0.01, FLOOR + H - 0.01, 0, [0, 0, 1], [0, -1, 0], 0.4)
  k.fade(DEPTH, 0.45, -DEPTH / 2, FLOOR + H - 0.01, HALF - 0.01, [1, 0, 0], [0, -1, 0], 0.35)

  /** A dome pendant: cord, canopy, shade, the glow inside it and the bulb; a pool of light under. */
  const pendant = (x: number, z: number, low: number, shade: Look, poolY?: number) => {
    k.group(x, FLOOR + low, z, 0, () => {
      k.cyl(0.004, H - low - 0.16, black, 0, (H - low - 0.16) / 2 + 0.16, 0, { seg: 4 })
      k.cyl(0.045, 0.015, black, 0, H - low - 0.008, 0, { seg: 12 })
      k.lathe(
        [
          [0.16, 0],
          [0.15, 0.03],
          [0.11, 0.09],
          [0.06, 0.135],
          [0.025, 0.15],
          [0.0, 0.155],
        ],
        shade,
        0,
        0,
        0,
        18,
      )
      k.cyl(0.155, 0.004, G(0xffd8a0, 1.25), 0, 0.004, 0, { seg: 18 })
      k.ball(0.035, G(0xffe6b8, 2.6), 0, 0.0, 0, undefined, 10)
    })
    if (poolY !== undefined) k.pool(1.1, 0.9, 0xffc98a, 0.28, x, FLOOR + poolY, z, 'up')
  }

  // ---- the back bar, and the boards over it ----
  // The bar's cabinets along the wall, a steel top, fridges under it facing the barista.
  k.box(0.6, BACKTOP - 0.04, 4.25, walnut, -DEPTH + 0.3, FLOOR + (BACKTOP - 0.04) / 2, (BAR0 + HALF) / 2)
  k.box(0.62, 0.04, 4.25, steel, -DEPTH + 0.31, FLOOR + BACKTOP - 0.02, (BAR0 + HALF) / 2)
  for (const z of [1.75, 2.4, 3.05]) {
    k.box(0.02, 0.7, 0.6, steel, -DEPTH + 0.61, FLOOR + 0.42, z)
    k.box(0.02, 0.025, 0.4, chrome, -DEPTH + 0.625, FLOOR + 0.72, z)
  }
  // Tile behind the bar, up to the shelf.
  const tile = tileTexture(r)
  tile.repeat.set((HALF - BAR0) / 0.6, 0.9 / 0.6)
  k.plane(HALF - BAR0, 0.9, M(new THREE.MeshStandardMaterial({ map: tile, roughness: 0.22 })), -DEPTH + 0.004, FLOOR + BACKTOP + 0.45, (BAR0 + HALF) / 2, 'x')

  // The wall over the bar, in the wall's own space (x to your right as you face it, z out).
  const boards = new THREE.MeshBasicMaterial({ map: menuBoards(r), color: new THREE.Color(0.92, 0.92, 0.92) })
  const neon = new THREE.MeshBasicMaterial({ map: neonTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: new THREE.Color(1.5, 1.5, 1.5) })
  k.group(-DEPTH, FLOOR, 0, Math.PI / 2, () => {
    // Three boards in oak frames, each lit by a little brass picture light.
    for (let i = 0; i < 3; i++) {
      const bx = -(BOARD.z + BOARD.step) + i * BOARD.step
      k.box(BOARD.w + 0.07, BOARD.h + 0.07, 0.03, oakDark, bx, BOARD.y, 0.017)
      k.plane(BOARD.w, BOARD.h, { mat: boards, r: { u0: i / 3, u1: (i + 1) / 3, v0: 0, v1: 1 } }, bx, BOARD.y, BOARD.face, 'z')
      k.box(0.03, 0.03, 0.12, brass, bx, BOARD.y + BOARD.h / 2 + 0.07, 0.07)
      k.cyl(0.018, 0.42, brass, bx, BOARD.y + BOARD.h / 2 + 0.07, 0.14, { rot: [0, 0, Math.PI / 2], seg: 10 })
      k.box(0.38, 0.006, 0.012, warm(1.6), bx, BOARD.y + BOARD.h / 2 + 0.053, 0.14)
      k.pool(0.9, 0.55, 0xffd9a0, 0.16, bx, BOARD.y + BOARD.h / 2 - 0.2, BOARD.face + 0.002, 'z')
    }
    // "open late" in neon on the wall, left of the boards.
    k.plane(0.86, 0.32, M(neon), -3.05, 2.3, 0.02, 'z')
    k.pool(1.4, 0.8, 0xff8a5c, 0.16, -3.05, 2.3, 0.006, 'z')
    // Shelves over the bar (not over the machine), with a warm strip under each.
    for (const [x0, x1] of [
      [-3.5, -1.6],
      [-0.55, 0.6],
    ] as const) {
      const cx = (x0 + x1) / 2
      k.box(x1 - x0, 0.035, 0.25, oak, cx, 1.63, 0.125)
      k.box(x1 - x0 - 0.04, 0.006, 0.012, warm(1.3), cx, 1.61, 0.2)
      k.pool(x1 - x0, 0.6, 0xffd9a0, 0.14, cx, 1.35, 0.006, 'z')
      for (const bx of [x0 + 0.1, x1 - 0.1]) k.box(0.02, 0.12, 0.2, black, bx, 1.56, 0.1)
    }
    // On them: mugs, jars of beans, bags to take home.
    const mug = (x: number, y: number, z: number, look: Look) => {
      k.cyl(0.04, 0.09, look, x, y + 0.045, z, { seg: 14 })
      k.ring(0.024, 0.007, look, x + 0.045, y + 0.048, z, [0, 0, 0], Math.PI * 2, 10)
    }
    const mugLooks = [ceramic, S(0x2e4a3d, 'gloss'), ceramic, S(0xc8553d, 'gloss'), ceramic, S(0xe9c46a, 'gloss')]
    mugLooks.forEach((l, i) => mug(-3.4 + i * 0.13, 1.648, 0.12, l))
    for (let i = 0; i < 3; i++) {
      const jx = -2.5 + i * 0.16
      k.cyl(0.055, 0.2, GL(0xe8efe9), jx, 1.748, 0.12, { seg: 14 })
      k.cyl(0.05, 0.13, S(0x3a2214, 'matte'), jx, 1.713, 0.12, { seg: 14 })
      k.cyl(0.058, 0.03, oak, jx, 1.863, 0.12, { seg: 14 })
    }
    for (let i = 0; i < 2; i++) {
      k.box(0.11, 0.17, 0.07, [kraft, S(0x1e1f21, 'matte')][i]!, -1.95 + i * 0.14, 1.733, 0.12)
      k.plane(0.08, 0.1, k.P(bagLabels[i]!), -1.95 + i * 0.14, 1.73, 0.1555, 'z')
    }
    // The right-hand shelf: cups stacked, and a pothos trailing down over the tile.
    for (let i = 0; i < 4; i++) for (let s = 0; s < 3; s++) k.cyl(0.035, 0.05, ceramic, -0.45 + i * 0.09, 1.672 + s * 0.045, 0.12, { r2: 0.028, seg: 12 })
    k.cyl(0.07, 0.11, S(0xd9cdb8, 'matte'), 0.35, 1.703, 0.12, { r2: 0.055, seg: 12 })
    for (let v = 0; v < 6; v++) {
      const vx = 0.25 + v * 0.04
      const len = 0.2 + ((v * 37) % 5) * 0.08
      for (let l = 0; l < 6; l++) {
        const t = l / 5
        k.ball(0.022, S(v % 2 ? 0x4c7d3a : 0x5f9444, 'satin'), vx + Math.sin(t * 3 + v) * 0.03, 1.74 - t * len, 0.2 + t * 0.03, [1, 0.35, 0.8], 6)
      }
    }
  })

  // The espresso machine, facing out over the bar: steel body, cream sides, two groups.
  k.group(-3.92, FLOOR + BACKTOP, 1.1, Math.PI / 2, () => {
    for (const [fx, fz] of [
      [-0.33, -0.18],
      [0.33, -0.18],
      [-0.33, 0.18],
      [0.33, 0.18],
    ] as const)
      k.cyl(0.02, 0.06, black, fx, 0.03, fz, { seg: 8 })
    k.box(0.78, 0.34, 0.46, steel, 0, 0.25, -0.02)
    for (const s of [-1, 1]) k.box(0.02, 0.36, 0.48, S(0xe9e1d0, 'gloss'), s * 0.4, 0.25, -0.02)
    // The drip tray and its grate.
    k.box(0.7, 0.04, 0.16, chrome, 0, 0.08, 0.27)
    for (let g = 0; g < 9; g++) k.box(0.68, 0.005, 0.006, black, 0, 0.102, 0.2 + g * 0.017)
    // The cup warmer on top, with its rail, and cups upside down on it.
    k.box(0.74, 0.02, 0.42, chrome, 0, 0.43, -0.02)
    for (const s of [-1, 1]) k.box(0.74, 0.012, 0.012, chrome, 0, 0.47, s * 0.21)
    for (let c = 0; c < 8; c++) k.cyl(0.032, 0.05, ceramic, -0.27 + (c % 4) * 0.18, 0.465, -0.1 + Math.floor(c / 4) * 0.14, { r2: 0.036, seg: 12 })
    // Two groups: the head, a portafilter with a wooden handle, and a cup under each.
    for (const gx of [-0.18, 0.18]) {
      k.cyl(0.048, 0.06, chrome, gx, 0.31, 0.24, { seg: 14 })
      k.cyl(0.042, 0.03, chrome, gx, 0.265, 0.25, { seg: 14 })
      k.cyl(0.013, 0.16, walnut, gx, 0.255, 0.36, { rot: [Math.PI / 2 - 0.15, 0, 0], seg: 8 })
      k.cyl(0.032, 0.045, ceramic, gx, 0.145, 0.25, { r2: 0.026, seg: 12 })
      // A keypad over it, its buttons lit.
      k.box(0.12, 0.04, 0.01, black, gx, 0.38, 0.235)
      for (let b = 0; b < 4; b++) k.box(0.016, 0.012, 0.004, G(0xbfe3ff, 1.1), gx - 0.039 + b * 0.026, 0.38, 0.242)
    }
    // Pressure gauges between the groups, and a steam wand each side.
    for (const gx of [-0.05, 0.05]) {
      k.cyl(0.03, 0.012, chrome, gx, 0.33, 0.235, { rot: [Math.PI / 2, 0, 0], seg: 14 })
      k.cyl(0.025, 0.002, S(0xf4f1e8, 'gloss'), gx, 0.33, 0.242, { rot: [Math.PI / 2, 0, 0], seg: 14 })
      k.box(0.002, 0.018, 0.002, S(0xc0392b, 'satin'), gx + 0.004, 0.335, 0.244, [0, 0, -0.6])
    }
    for (const s of [-1, 1]) {
      k.ball(0.018, black, s * 0.35, 0.4, 0.22, undefined, 8)
      k.cyl(0.007, 0.26, chrome, s * 0.36, 0.25, 0.28, { rot: [0.35, 0, s * 0.15], seg: 6 })
    }
    k.box(0.16, 0.035, 0.004, brass, 0, 0.405, 0.212)
    k.shadow(0.9, 0.6, 0, 0.003, 0, 0.45)
  })
  // Two grinders, their hoppers full of beans; a knock box; a kettle on a scale; the pour-over stand.
  for (const z of [0.52, 0.27]) {
    k.group(-3.95, FLOOR + BACKTOP, z, Math.PI / 2, () => {
      k.box(0.17, 0.3, 0.24, black, 0, 0.15, 0)
      k.box(0.04, 0.06, 0.06, chrome, 0, 0.17, 0.14)
      k.lathe(
        [
          [0.03, 0],
          [0.09, 0.16],
          [0.095, 0.2],
        ],
        GL(0xd8dde0),
        0,
        0.3,
        -0.01,
        14,
      )
      k.cyl(0.06, 0.09, coffee, 0, 0.36, -0.01, { r2: 0.03, seg: 12 })
      k.cyl(0.098, 0.015, black, 0, 0.505, -0.01, { seg: 14 })
      k.box(0.12, 0.02, 0.1, black, 0, 0.01, 0.08)
    })
  }
  k.box(0.14, 0.11, 0.14, black, -3.78, FLOOR + BACKTOP + 0.055, 0.05)
  k.box(0.1, 0.012, 0.012, steel, -3.78, FLOOR + BACKTOP + 0.105, 0.05)
  k.group(-3.78, FLOOR + BACKTOP, -0.2, Math.PI / 2, () => {
    k.box(0.15, 0.02, 0.15, black, 0, 0.01, 0)
    k.box(0.05, 0.006, 0.02, G(0x9fe0ff, 1.0), 0, 0.021, 0.065)
    k.cyl(0.055, 0.12, black, 0, 0.08, 0, { r2: 0.065, seg: 14 })
    k.cyl(0.02, 0.02, black, 0, 0.15, 0, { seg: 10 })
    k.cyl(0.005, 0.2, black, 0.08, 0.13, 0, { rot: [0, 0, -0.95], seg: 5 })
    k.ring(0.04, 0.007, black, -0.07, 0.1, 0, [0, 0, 0], Math.PI, 10)
  })
  k.group(-3.95, FLOOR + BACKTOP, -0.45, Math.PI / 2, () => {
    k.box(0.32, 0.02, 0.16, oak, 0, 0.17, 0)
    for (const s of [-1, 1]) k.box(0.02, 0.17, 0.16, oak, s * 0.15, 0.085, 0)
    for (const s of [-1, 1]) {
      k.lathe(
        [
          [0.015, 0],
          [0.055, 0.07],
          [0.06, 0.08],
        ],
        ceramic,
        s * 0.075,
        0.18,
        0,
        14,
      )
      k.cyl(0.045, 0.12, GL(0xe0e6e8), s * 0.075, 0.06, 0, { seg: 14 })
      k.cyl(0.042, 0.05, coffee, s * 0.075, 0.025, 0, { seg: 14 })
    }
  })
  // To the left of the machine: milk jugs, stacks of paper cups, a blender, a rack of syrups.
  for (const [z, h] of [
    [1.65, 0.12],
    [1.78, 0.1],
  ] as const)
    k.lathe(
      [
        [0.04, 0],
        [0.045, h * 0.6],
        [0.038, h],
      ],
      chrome,
      -3.75,
      FLOOR + BACKTOP,
      z,
      14,
    )
  for (const [z, n] of [
    [1.98, 8],
    [2.1, 6],
  ] as const) {
    k.cyl(0.045, 0.05 + n * 0.035, paper, -3.95, FLOOR + BACKTOP + (0.05 + n * 0.035) / 2, z, { r2: 0.034, seg: 14 })
    k.cyl(0.047, 0.012, S(0x1e1f21, 'satin'), -3.95, FLOOR + BACKTOP + 0.05 + n * 0.035, z, { seg: 14 })
  }
  k.box(0.14, 0.12, 0.14, black, -3.95, FLOOR + BACKTOP + 0.06, 2.35)
  k.box(0.12, 0.22, 0.12, GL(0xdfe8ec), -3.95, FLOOR + BACKTOP + 0.23, 2.35)
  k.box(0.125, 0.025, 0.125, black, -3.95, FLOOR + BACKTOP + 0.35, 2.35)
  k.box(0.14, 0.012, 0.6, black, -3.85, FLOOR + BACKTOP + 0.012, 2.95)
  const syrups = [0xc8862e, 0x6b3a1e, 0xa83232, 0xe0b04a, 0x3d2a1a, 0xd9a25f]
  syrups.forEach((c, i) => {
    const z = 2.72 + i * 0.09
    k.cyl(0.033, 0.22, GL(0xe6ecee), -3.85, FLOOR + BACKTOP + 0.13, z, { seg: 12 })
    k.cyl(0.03, 0.16, S(c, 'gloss'), -3.85, FLOOR + BACKTOP + 0.1, z, { seg: 12 })
    k.cyl(0.012, 0.07, black, -3.85, FLOOR + BACKTOP + 0.275, z, { seg: 8 })
    k.box(0.05, 0.012, 0.012, black, -3.83, FLOOR + BACKTOP + 0.31, z)
  })

  // ---- the front counter: the pastry case at its right end, then the till, then pick up ----
  // Oak slats down the customer's side, a dark green kick, a marble top.
  k.box(FRONT - BACKX, TOP - 0.13, BAR1 - 0.6, walnut, (FRONT + BACKX) / 2, FLOOR + 0.1 + (TOP - 0.13) / 2, (0.6 + BAR1) / 2)
  k.box(0.6, 0.1, BAR1 - BAR0, greenGloss, (FRONT + BACKX) / 2 - 0.02, FLOOR + 0.05, (BAR0 + BAR1) / 2)
  k.box(0.71, 0.03, BAR1 - 0.6 + 0.03, marble, (FRONT + BACKX) / 2 + 0.005, FLOOR + TOP - 0.015, (0.6 + BAR1 + 0.03) / 2)
  const slat = (z0: number, z1: number, y0: number, y1: number) => {
    for (let z = z0 + 0.021, i = 0; z < z1 - 0.015; z += 0.042, i++) k.box(0.012, y1 - y0, 0.034, i % 3 === 1 ? oakDark : oak, FRONT + 0.006, FLOOR + (y0 + y1) / 2, z)
  }
  slat(0.6, BAR1, 0.1, TOP - 0.03)
  k.box(0.65, TOP - 0.03, 0.03, oak, (FRONT + BACKX) / 2, FLOOR + (TOP - 0.03) / 2, BAR1 + 0.015)

  // The pastry case: an oak base, glass all round, three lit shelves.
  {
    const CZ = (BAR0 + 0.6) / 2
    const CW = 0.6 - BAR0
    const caseTop = 1.35
    k.box(0.62, 0.25, CW, walnut, (FRONT + BACKX) / 2, FLOOR + 0.225, CZ)
    slat(BAR0, 0.6, 0.1, 0.35)
    k.box(0.6, 0.012, CW - 0.02, S(0xf4efe6, 'satin'), (FRONT + BACKX) / 2, FLOOR + 0.356, CZ)
    k.box(0.02, caseTop - 0.35, CW, S(0x2a1c14, 'satin'), BACKX + 0.03, FLOOR + (caseTop + 0.35) / 2, CZ)
    k.plane(CW, caseTop - 0.35, GL(), FRONT, FLOOR + (caseTop + 0.35) / 2, CZ, 'x')
    k.plane(0.63, caseTop - 0.35, GL(), (FRONT + BACKX) / 2, FLOOR + (caseTop + 0.35) / 2, BAR0, '-z')
    k.plane(0.63, caseTop - 0.35, GL(), (FRONT + BACKX) / 2, FLOOR + (caseTop + 0.35) / 2, 0.6, 'z')
    for (const z of [BAR0 + 0.008, 0.6 - 0.008]) k.box(0.016, caseTop - 0.35, 0.016, black, FRONT + 0.004, FLOOR + (caseTop + 0.35) / 2, z)
    k.box(0.7, 0.03, CW + 0.04, marble, (FRONT + BACKX) / 2 + 0.01, FLOOR + caseTop + 0.015, CZ)
    for (const y of [0.66, 0.97]) {
      k.box(0.5, 0.012, CW - 0.03, S(0xf4efe6, 'gloss'), (FRONT + BACKX) / 2 - 0.02, FLOOR + y, CZ)
      k.box(0.008, 0.008, CW - 0.05, warm(1.5), FRONT - 0.03, FLOOR + y - 0.012, CZ)
      k.pool(0.45, CW, 0xffe2b8, 0.22, (FRONT + BACKX) / 2 - 0.02, FLOOR + y - 0.3, CZ, 'up')
    }
    k.box(0.008, 0.008, CW - 0.05, warm(1.5), FRONT - 0.03, FLOOR + caseTop - 0.006, CZ)
    k.pool(0.5, CW, 0xffe2b8, 0.25, (FRONT + BACKX) / 2 - 0.02, FLOOR + 0.97 + 0.0065, CZ, 'up')
    // Tags along the shelf edges.
    const tagAt = (i: number, y: number, z: number) => k.plane(0.06, 0.025, k.P(sub(tags, i, 8)), FRONT - 0.03, FLOOR + y + 0.02, z, 'x')

    const crust = S(0xc8862e, 'satin')
    const crustDark = S(0x9a5a22, 'satin')
    const croissant = (x: number, y: number, z: number, ry: number) =>
      k.group(x, FLOOR + y, z, ry, () => {
        k.ball(0.024, crust, 0, 0.018, 0, [1.5, 0.75, 1], 10)
        for (const s of [-1, 1]) {
          k.ball(0.017, crust, s * 0.032, 0.014, 0.01, [1.2, 0.75, 1], 8)
          k.ball(0.01, crustDark, s * 0.054, 0.009, 0.024, [1.3, 0.8, 1], 6)
        }
      })
    const muffin = (x: number, y: number, z: number, top: number) => {
      k.cyl(0.028, 0.035, S(0x7a4a2a, 'matte'), x, FLOOR + y + 0.0175, z, { r2: 0.023, seg: 12 })
      k.ball(0.033, S(top, 'satin'), x, FLOOR + y + 0.038, z, [1, 0.6, 1], 10)
    }
    const roll = (x: number, y: number, z: number) => {
      k.cyl(0.036, 0.03, S(0xc99052, 'satin'), x, FLOOR + y + 0.015, z, { seg: 14 })
      k.ring(0.02, 0.006, S(0xf3ead8, 'gloss'), x, FLOOR + y + 0.031, z, [Math.PI / 2, 0, 0], Math.PI * 2, 12)
    }
    const cookies = (x: number, y: number, z: number) => {
      for (let c = 0; c < 4; c++) k.cyl(0.034, 0.009, S(c % 2 ? 0xb07a45 : 0xc28a50, 'satin'), x + (c % 2) * 0.004, FLOOR + y + 0.005 + c * 0.0095, z, { seg: 12 })
    }
    const plate = (x: number, y: number, z: number, rr = 0.06) => k.cyl(rr, 0.006, ceramic, x, FLOOR + y + 0.003, z, { seg: 16 })
    const slice = (x: number, y: number, z: number, ry: number, sponge: number, top: number) =>
      k.group(x, FLOOR + y + 0.006, z, ry, () => {
        const shape = new THREE.Shape()
        shape.moveTo(-0.035, 0)
        shape.lineTo(0.045, -0.03)
        shape.lineTo(0.045, 0.03)
        shape.closePath()
        k.add(new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: false }), S(sponge, 'satin'), 0, 0, 0, [-Math.PI / 2, 0, 0])
        k.add(new THREE.ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: false }), S(top, 'gloss'), 0, 0.05, 0, [-Math.PI / 2, 0, 0])
      })

    // Top shelf: croissants and pains au chocolat on a tray, scones.
    k.box(0.36, 0.006, 0.5, S(0x2a2622, 'satin'), -2.43, FLOOR + 0.975, -0.33)
    for (let c = 0; c < 4; c++) croissant(-2.52 + (c % 2) * 0.15, 0.978, -0.5 + Math.floor(c / 2) * 0.14 + (c % 2) * 0.03, 0.3 + c)
    for (let c = 0; c < 3; c++) {
      k.box(0.09, 0.03, 0.055, crust, -2.36, FLOOR + 0.993, -0.2 + c * 0.0, [0, 0.2 * c, 0])
      k.box(0.092, 0.004, 0.01, S(0x3a2214, 'satin'), -2.36, FLOOR + 1.009, -0.2, [0, 0.2 * c, 0])
    }
    for (const z of [0.18, 0.32, 0.46]) k.cyl(0.032, 0.035, S(0xd9a868, 'matte'), -2.42, FLOOR + 0.995, z, { seg: 7 })
    tagAt(0, 0.97, -0.45)
    tagAt(1, 0.97, -0.2)
    tagAt(7, 0.97, 0.32)
    // Middle shelf: muffins, cinnamon rolls, cookies.
    const tops = [0x5a3424, 0x6d4c8a, 0x8a5a30, 0x5a3424, 0x6d4c8a, 0x8a5a30]
    for (let c = 0; c < 6; c++) muffin(-2.5 + (c % 2) * 0.12, 0.666, -0.52 + Math.floor(c / 2) * 0.09, tops[c]!)
    plate(-2.42, 0.666, -0.03, 0.1)
    for (let c = 0; c < 3; c++) roll(-2.45 + (c % 2) * 0.07, 0.672, -0.07 + c * 0.04)
    cookies(-2.42, 0.666, 0.25)
    cookies(-2.48, 0.666, 0.42)
    tagAt(2, 0.66, -0.45)
    tagAt(3, 0.66, -0.03)
    tagAt(4, 0.66, 0.33)
    // Bottom: a whole cake, slices on plates, a banana loaf.
    plate(-2.5, 0.362, -0.42, 0.13)
    k.cyl(0.1, 0.08, S(0x4a2a1a, 'satin'), -2.5, FLOOR + 0.408, -0.42, { seg: 20 })
    k.cyl(0.1, 0.012, S(0xf2e6d4, 'gloss'), -2.5, FLOOR + 0.454, -0.42, { seg: 20 })
    for (let b = 0; b < 8; b++) k.ball(0.009, S(0xa8202c, 'gloss'), -2.5 + Math.cos(b) * 0.075, FLOOR + 0.466, -0.42 + Math.sin(b) * 0.075, undefined, 6)
    for (const [z, sp, tp] of [
      [-0.14, 0xf3e2b8, 0xf6efe2],
      [0.04, 0xf3e2b8, 0xc6474f],
    ] as const) {
      plate(-2.38, 0.362, z)
      slice(-2.38, 0.362, z, 0.6, sp, tp)
    }
    k.box(0.22, 0.07, 0.1, S(0x8a5a2c, 'satin'), -2.48, FLOOR + 0.398, 0.32)
    k.cyl(0.05, 0.22, S(0x7a4a22, 'satin'), -2.48, FLOOR + 0.433, 0.32, { rot: [0, Math.PI / 2, Math.PI / 2], arc: [0, Math.PI], seg: 10 })
    for (let s = 0; s < 2; s++) k.box(0.02, 0.08, 0.1, S(0xd9a868, 'satin'), -2.33, FLOOR + 0.402, 0.25 + s * 0.13, [0, 0.4, 0.15])
    tagAt(5, 0.35, -0.1)
    tagAt(6, 0.35, 0.32)
    // On top: a cake under a glass dome.
    k.lathe(
      [
        [0.09, 0],
        [0.03, 0.01],
        [0.02, 0.09],
        [0.12, 0.1],
        [0.12, 0.11],
      ],
      ceramic,
      -2.45,
      FLOOR + caseTop + 0.03,
      0.3,
      16,
    )
    k.cyl(0.095, 0.07, S(0xf2d9a6, 'satin'), -2.45, FLOOR + caseTop + 0.175, 0.3, { seg: 18 })
    k.cyl(0.096, 0.012, S(0xfaf3e6, 'gloss'), -2.45, FLOOR + caseTop + 0.214, 0.3, { seg: 18 })
    k.lathe(
      [
        [0.125, 0],
        [0.12, 0.14],
        [0.07, 0.2],
        [0.0, 0.215],
      ],
      GL(0xe8eef0),
      -2.45,
      FLOOR + caseTop + 0.14,
      0.3,
      18,
    )
    k.ball(0.014, S(0xe8eef0, 'gloss'), -2.45, FLOOR + caseTop + 0.36, 0.3)
  }

  // The till, a card reader, a tip jar; a jar of biscotti and a vase further along.
  k.group(-2.42, FLOOR + TOP, 0.88, Math.PI / 2, () => {
    k.cyl(0.05, 0.012, black, 0, 0.006, 0, { seg: 14 })
    k.cyl(0.012, 0.08, black, 0, 0.05, 0, { seg: 8 })
    k.group(
      0,
      0.1,
      0,
      0,
      () => {
        k.box(0.24, 0.17, 0.012, black, 0, 0, 0)
        k.plane(0.22, 0.15, lit(till, 0.9), 0, 0, 0.0065, 'z')
      },
      -1.0,
    )
  })
  k.group(-2.38, FLOOR + TOP, 1.12, Math.PI / 2 + 0.3, () => {
    k.box(0.07, 0.03, 0.11, black, 0, 0.015, 0, [-0.3, 0, 0])
    k.box(0.04, 0.003, 0.03, G(0x9fe0ff, 1.0), 0, 0.032, 0.02, [-0.3, 0, 0])
  })
  k.cyl(0.05, 0.13, GL(0xe6ecee), -2.3, FLOOR + TOP + 0.065, 1.3, { seg: 14 })
  for (let c = 0; c < 5; c++) k.cyl(0.012, 0.003, brass, -2.3 + (c % 2) * 0.015, FLOOR + TOP + 0.005 + c * 0.004, 1.29 + c * 0.006, { seg: 8 })
  k.cyl(0.06, 0.18, GL(0xe6ecee), -2.45, FLOOR + TOP + 0.09, 1.62, { seg: 14 })
  for (let c = 0; c < 9; c++) k.box(0.09, 0.012, 0.025, S(0xd9a868, 'satin'), -2.45, FLOOR + TOP + 0.02 + c * 0.015, 1.62, [0.3, c * 0.7, 0.2])
  k.cyl(0.062, 0.02, oak, -2.45, FLOOR + TOP + 0.19, 1.62, { seg: 14 })
  k.cyl(0.035, 0.12, ceramic, -2.4, FLOOR + TOP + 0.06, 2.0, { r2: 0.045, seg: 12 })
  for (let s = 0; s < 5; s++) {
    k.cyl(0.003, 0.18, S(0x4c7d3a, 'satin'), -2.4 + Math.sin(s * 1.3) * 0.02, FLOOR + TOP + 0.2, 2.0 + Math.cos(s * 1.3) * 0.02, { rot: [Math.sin(s) * 0.2, 0, Math.cos(s) * 0.2], seg: 4 })
    k.ball(0.02, S([0xf2c14e, 0xf6efe2, 0xe07a5f][s % 3]!, 'satin'), -2.4 + Math.sin(s * 1.3) * 0.05, FLOOR + TOP + 0.29, 2.0 + Math.cos(s * 1.3) * 0.05, undefined, 8)
  }
  // Pick up: a raised ledge on the barista's side, a sign, two drinks waiting.
  k.box(0.3, 0.16, 0.65, marble, BACKX + 0.15, FLOOR + TOP + 0.08, (2.3 + BAR1) / 2)
  k.plane(0.2, 0.055, lit(pickup, 0.95), BACKX + 0.3 + 0.001, FLOOR + TOP + 0.08, 2.62, 'x')
  const togo = (x: number, y: number, z: number) => {
    k.cyl(0.042, 0.13, paper, x, y + 0.065, z, { r2: 0.031, seg: 14 })
    k.cyl(0.0396, 0.05, kraft, x, y + 0.065, z, { r2: 0.0354, seg: 14 })
    k.cyl(0.044, 0.012, ceramic, x, y + 0.136, z, { seg: 14 })
    k.cyl(0.036, 0.012, ceramic, x, y + 0.148, z, { r2: 0.042, seg: 14 })
  }
  togo(BACKX + 0.15, FLOOR + TOP + 0.16, 2.45)
  togo(BACKX + 0.15, FLOOR + TOP + 0.16, 2.58)
  // An iced latte: coffee settling under the milk, a green straw.
  k.cyl(0.045, 0.15, GL(0xe6ecee), BACKX + 0.15, FLOOR + TOP + 0.235, 2.8, { r2: 0.034, seg: 14 })
  k.cyl(0.04, 0.08, S(0x6b3f22, 'satin'), BACKX + 0.15, FLOOR + TOP + 0.205, 2.8, { r2: 0.035, seg: 14 })
  k.cyl(0.043, 0.04, S(0xe9dccb, 'satin'), BACKX + 0.15, FLOOR + TOP + 0.265, 2.8, { r2: 0.04, seg: 14 })
  k.cyl(0.004, 0.24, S(0x3f7d4a, 'gloss'), BACKX + 0.16, FLOOR + TOP + 0.3, 2.8, { rot: [0.15, 0, -0.12], seg: 5 })

  // Pendants over the counter: one over the pastry case, one over pick up.
  pendant(-2.43, -0.1, 1.95, S(0x1f3a2f, 'gloss'))
  pendant(-2.43, 2.6, 1.95, S(0x1f3a2f, 'gloss'), TOP + 0.002)
  k.pool(1.0, 0.8, 0xffc98a, 0.24, -2.43, FLOOR + 1.35 + 0.032, -0.03, 'up')

  // ---- the corner right of the bar: milk and sugar, water, the community board ----
  k.box(0.48, 0.86, 1.4, oak, -DEPTH + 0.24, FLOOR + 0.43, -1.95)
  k.box(0.5, 0.04, 1.42, marble, -DEPTH + 0.25, FLOOR + 0.88, -1.95)
  k.plane(0.12, 0.045, k.P(thanks), -DEPTH + 0.481, FLOOR + 0.7, -2.4, 'x')
  k.box(0.004, 0.05, 0.18, S(0x141414, 'matte'), -DEPTH + 0.482, FLOOR + 0.62, -2.4)
  for (let i = 0; i < 2; i++) {
    const z = -1.38 - i * 0.17
    k.cyl(0.055, 0.22, steel, -DEPTH + 0.2, FLOOR + 0.9 + 0.11, z, { seg: 14 })
    k.cyl(0.05, 0.04, black, -DEPTH + 0.2, FLOOR + 0.9 + 0.24, z, { r2: 0.056, seg: 14 })
    k.box(0.03, 0.02, 0.02, black, -DEPTH + 0.26, FLOOR + 0.9 + 0.235, z)
    k.plane(0.07, 0.028, k.P(carafeLabels[i]!), -DEPTH + 0.2 + 0.056, FLOOR + 0.9 + 0.12, z, 'x')
  }
  k.box(0.12, 0.06, 0.1, black, -DEPTH + 0.22, FLOOR + 0.93, -1.78)
  for (let p = 0; p < 6; p++) k.box(0.01, 0.05, 0.035, S([0xf3efe6, 0xb08a5e, 0xe9a5c0][p % 3]!, 'matte'), -DEPTH + 0.18 + p * 0.015, FLOOR + 0.96, -1.78)
  k.cyl(0.03, 0.09, steel, -DEPTH + 0.3, FLOOR + 0.945, -1.92, { seg: 10 })
  for (let s = 0; s < 8; s++) k.box(0.004, 0.14, 0.004, S(0xd9c3a0, 'matte'), -DEPTH + 0.3 + Math.sin(s) * 0.01, FLOOR + 1.0, -1.92 + Math.cos(s) * 0.01, [Math.sin(s * 2) * 0.1, 0, Math.cos(s * 2) * 0.1])
  k.cyl(0.045, 0.16, ceramic, -DEPTH + 0.17, FLOOR + 0.98, -2.05, { seg: 14 })
  k.box(0.1, 0.12, 0.14, steel, -DEPTH + 0.2, FLOOR + 0.96, -2.2)
  // The water jar on its stand, lemon slices in it, glasses beside.
  k.box(0.2, 0.08, 0.2, oak, -DEPTH + 0.2, FLOOR + 0.94, -2.42)
  k.cyl(0.09, 0.28, GL(0xd9ecf0), -DEPTH + 0.2, FLOOR + 1.12, -2.42, { seg: 16 })
  k.cyl(0.085, 0.2, GL(0xbfe0e8), -DEPTH + 0.2, FLOOR + 1.08, -2.42, { seg: 16 })
  for (let l = 0; l < 4; l++) k.cyl(0.03, 0.005, S(0xf2d54a, 'satin'), -DEPTH + 0.2 + Math.sin(l * 2) * 0.03, FLOOR + 1.0 + l * 0.045, -2.42 + Math.cos(l * 2) * 0.03, { rot: [l, 0, l * 0.7], seg: 10 })
  k.box(0.03, 0.025, 0.02, chrome, -DEPTH + 0.3, FLOOR + 1.0, -2.42)
  for (let g = 0; g < 3; g++) k.cyl(0.032, 0.1, GL(0xe6ecee), -DEPTH + 0.18, FLOOR + 0.95 + g * 0.012, -2.6, { r2: 0.028, seg: 12 })

  // The community board: cork in an oak frame, flyers, photos, and a corner of recipe cards.
  k.group(-DEPTH, FLOOR, 0, Math.PI / 2, () => {
    const nx = -NOTICE.z
    const { y, w, h } = NOTICE
    k.box(w + 0.06, h + 0.06, 0.02, oakDark, nx, y, 0.012)
    k.plane(w, h, k.P(cork), nx, y, NOTICE.face - 0.004, 'z')
    const pinned = (region: Region, pw: number, ph: number, dx: number, dy: number, rz: number, pin: number, z: number) => {
      k.plane(pw, ph, k.P(region), nx + dx, y + dy, NOTICE.face + z, [0, 0, rz])
      k.ball(0.007, S(pin, 'gloss'), nx + dx - Math.sin(rz) * (ph / 2 - 0.012), y + dy + Math.cos(rz) * (ph / 2 - 0.012), NOTICE.face + z + 0.006, undefined, 8)
    }
    pinned(flyers[0]!, 0.15, 0.206, -0.4, 0.1, 0.04, 0xe9c46a, 0.001)
    pinned(flyers[1]!, 0.14, 0.193, -0.2, -0.17, -0.05, 0xd8413a, 0.002)
    pinned(flyers[2]!, 0.13, 0.18, -0.03, 0.14, 0.02, 0x3d7acc, 0.001)
    pinned(polaroids[0]!, 0.085, 0.1, -0.47, -0.24, 0.08, 0x2e4a3d, 0.003)
    pinned(polaroids[1]!, 0.085, 0.1, 0.09, -0.2, -0.06, 0xe9c46a, 0.002)
    pinned(swap, 0.2, 0.05, 0.36, 0.3, -0.02, 0xd8413a, 0.001)
    pinned(smallCard, 0.076, 0.122, 0.21, 0.12, 0.08, 0x3d7acc, 0.002)
    pinned(smallCard, 0.076, 0.122, 0.48, -0.25, -0.07, 0xe9c46a, 0.002)
    k.shadow(w + 0.3, 0.3, nx, y - h / 2 - 0.05, 0.004, 0.3, 'z')
  })

  // ---- the right wall: a leather banquette, two tables, shelves of beans over it, the restroom ----
  {
    const z0 = -HALF
    k.box(2.0, 0.38, 0.55, oak, -1.75, FLOOR + 0.19, z0 + 0.275)
    k.box(2.0, 0.1, 0.52, leather, -1.75, FLOOR + 0.43, z0 + 0.29)
    for (let c = 0; c < 3; c++) k.box(0.64, 0.44, 0.1, leather, -2.42 + c * 0.66, FLOOR + 0.74, z0 + 0.1, [-0.1, 0, 0])
    for (const x of TABLES) {
      k.box(0.6, 0.03, 0.6, marble, x, FLOOR + 0.735, z0 + 0.88)
      k.cyl(0.03, 0.7, black, x, FLOOR + 0.37, z0 + 0.88, { seg: 8 })
      k.box(0.44, 0.025, 0.06, black, x, FLOOR + 0.013, z0 + 0.88)
      k.box(0.06, 0.025, 0.44, black, x, FLOOR + 0.013, z0 + 0.88)
      k.shadow(0.8, 0.8, x, FLOOR + 0.005, z0 + 0.88, 0.4)
      pendant(x, z0 + 0.88, 1.8, S(0xd9cdb8, 'matte'), 0.752)
    }
    // Shelves of beans and mugs to take home.
    for (const y of [1.5, 1.9]) {
      k.box(1.7, 0.03, 0.24, oak, -1.75, FLOOR + y, z0 + 0.12)
      for (const x of [-2.45, -1.05]) k.box(0.02, 0.1, 0.2, black, x, FLOOR + y - 0.065, z0 + 0.1)
    }
    for (let b = 0; b < 8; b++) {
      const x = -2.5 + b * 0.12
      const y = b < 4 ? 1.515 : 1.915
      const bx = b < 4 ? x : x - 0.48
      k.box(0.1, 0.17, 0.065, [kraft, S(0x1e1f21, 'matte'), S(0xf3efe6, 'matte'), kraft][b % 4]!, bx, FLOOR + y + 0.085, z0 + 0.14)
      k.plane(0.075, 0.1, k.P(bagLabels[b % 4]!), bx, FLOOR + y + 0.08, z0 + 0.1735, 'z')
    }
    for (let m = 0; m < 4; m++) {
      const x = -1.85 + m * 0.13
      k.cyl(0.04, 0.09, [ceramic, S(0x2e4a3d, 'gloss')][m % 2]!, x, FLOOR + 1.515 + 0.045, z0 + 0.12, { seg: 14 })
      k.ring(0.024, 0.007, [ceramic, S(0x2e4a3d, 'gloss')][m % 2]!, x, FLOOR + 1.56, z0 + 0.165, [0, Math.PI / 2, 0], Math.PI * 2, 10)
    }
    for (let t = 0; t < 3; t++) k.cyl(0.035, 0.2, S([0xc8553d, 0x264653, 0xe9c46a][t]!, 'gloss'), -1.45 + t * 0.1, FLOOR + 1.915 + 0.1, z0 + 0.12, { seg: 12 })
    k.cyl(0.06, 0.1, S(0xd9cdb8, 'matte'), -1.12, FLOOR + 1.965, z0 + 0.12, { r2: 0.05, seg: 12 })
    for (let l = 0; l < 7; l++) k.ball(0.04, S(0x4c7d3a, 'satin'), -1.12 + Math.sin(l * 2.1) * 0.05, FLOOR + 2.04 + (l % 3) * 0.03, z0 + 0.12 + Math.cos(l * 2.1) * 0.04, [1, 0.5, 0.7], 6)
    // A print over the shelves.
    k.box(0.5, 0.62, 0.025, black, -1.75, FLOOR + 2.5, z0 + 0.013)
    k.plane(0.42, 0.54, k.P(art[0]!), -1.75, FLOOR + 2.5, z0 + 0.027, 'z')
    // The restroom door, and the clock over it.
    k.box(0.9, 2.12, 0.04, oakDark, -3.55, FLOOR + 1.06, z0 + 0.02)
    k.box(0.8, 2.04, 0.04, greenGloss, -3.55, FLOOR + 1.02, z0 + 0.03)
    k.cyl(0.012, 0.12, brass, -3.25, FLOOR + 1.0, z0 + 0.07, { rot: [0, 0, Math.PI / 2], seg: 8 })
    k.plane(0.12, 0.16, k.P(restroom), -3.55, FLOOR + 1.55, z0 + 0.0505, 'z')
    k.cyl(0.19, 0.03, black, -3.55, FLOOR + 2.5, z0 + 0.02, { rot: [Math.PI / 2, 0, 0], seg: 24 })
    k.plane(0.33, 0.33, k.P(clockFace), -3.55, FLOOR + 2.5, z0 + 0.0355, 'z')
  }

  // ---- the middle: a two-top ----
  /** A bentwood café chair, facing +z in its own space. */
  const bentwood = (x: number, z: number, ry: number, look: Look = walnut) =>
    k.group(x, FLOOR, z, ry, () => {
      k.cyl(0.2, 0.03, look, 0, 0.46, 0, { seg: 18 })
      k.ring(0.2, 0.011, look, 0, 0.445, 0, [Math.PI / 2, 0, 0], Math.PI * 2, 20)
      for (const [lx, lz] of [
        [1, 1],
        [-1, 1],
        [1, -1],
        [-1, -1],
      ] as const)
        k.cyl(0.012, 0.46, look, lx * 0.14, 0.225, lz * 0.14, { seg: 6, rot: [-lz * 0.09, 0, lx * 0.09] })
      k.ring(0.155, 0.007, look, 0, 0.16, 0, [Math.PI / 2, 0, 0], Math.PI * 2, 20)
      for (const lx of [-1, 1]) k.cyl(0.011, 0.32, look, lx * 0.13, 0.61, -0.17, { seg: 6, rot: [-0.12, 0, 0] })
      k.ring(0.13, 0.011, look, 0, 0.77, -0.19, [-0.12, 0, 0], Math.PI, 16)
      k.ring(0.09, 0.008, look, 0, 0.7, -0.18, [-0.12, 0, 0], Math.PI, 14)
      k.shadow(0.55, 0.55, 0, 0.004, 0, 0.3)
    })
  for (const x of TABLES) bentwood(x, -HALF + 1.42, Math.PI)
  k.cyl(0.33, 0.03, marble, -1.3, FLOOR + 0.735, -1.2, { seg: 24 })
  k.cyl(0.03, 0.7, black, -1.3, FLOOR + 0.37, -1.2, { seg: 8 })
  k.cyl(0.2, 0.025, black, -1.3, FLOOR + 0.0125, -1.2, { r2: 0.22, seg: 16 })
  k.shadow(0.9, 0.9, -1.3, FLOOR + 0.005, -1.2, 0.4)
  bentwood(-0.78, -1.2, -Math.PI / 2)
  bentwood(-1.82, -1.2, Math.PI / 2)
  pendant(-1.3, -1.2, 1.85, S(0x1f3a2f, 'gloss'), 0.752)

  // Cups on the tables (each one steaming), a croissant on a plate, a closed laptop.
  const cupAndSaucer = (x: number, z: number) => {
    k.cyl(0.07, 0.008, ceramic, x, FLOOR + 0.754, z, { seg: 16 })
    k.cyl(0.045, 0.07, ceramic, x, FLOOR + 0.793, z, { r2: 0.035, seg: 14 })
    k.cyl(0.042, 0.003, S(0xc99a6a, 'satin'), x, FLOOR + 0.826, z, { seg: 14 })
    k.ring(0.022, 0.006, ceramic, x + 0.05, FLOOR + 0.795, z, [0, 0, 0], Math.PI * 2, 10)
  }
  const steaming: Array<[number, number, number]> = []
  cupAndSaucer(-1.2, -1.32)
  steaming.push([-1.2, 0.83, -1.32])
  cupAndSaucer(TABLES[0] + 0.1, -HALF + 0.75)
  steaming.push([TABLES[0] + 0.1, 0.83, -HALF + 0.75])
  cupAndSaucer(TABLES[1] + 0.05, -HALF + 0.98)
  steaming.push([TABLES[1] + 0.05, 0.83, -HALF + 0.98])
  k.cyl(0.08, 0.006, ceramic, -1.42, FLOOR + 0.753, -1.08, { seg: 16 })
  k.group(-1.42, FLOOR + 0.756, -1.08, 0.4, () => {
    k.ball(0.024, S(0xc8862e, 'satin'), 0, 0.018, 0, [1.5, 0.75, 1], 10)
    for (const s of [-1, 1]) k.ball(0.017, S(0xc8862e, 'satin'), s * 0.032, 0.014, 0.01, [1.2, 0.75, 1], 8)
  })
  k.box(0.32, 0.018, 0.22, S(0xc3c8ce, 'metal'), TABLES[0] - 0.08, FLOOR + 0.759, -HALF + 0.98, [0, 0.2, 0])

  // ---- the front left: armchairs on a rug, a floor lamp, a fig tree, prints on the brick ----
  k.plane(1.9, 1.4, k.P(rug), -1.08, FLOOR + 0.007, 2.62, 'up')
  const armchair = (x: number, z: number, ry: number, cloth: Look) =>
    k.group(x, FLOOR, z, ry, () => {
      k.box(0.74, 0.2, 0.72, cloth, 0, 0.27, 0)
      k.box(0.5, 0.12, 0.6, cloth, 0, 0.43, 0.05)
      k.box(0.74, 0.5, 0.16, cloth, 0, 0.64, -0.29, [-0.14, 0, 0])
      for (const s of [-1, 1]) k.box(0.13, 0.25, 0.72, cloth, s * 0.305, 0.5, 0)
      for (const [lx, lz] of [
        [1, 1],
        [-1, 1],
        [1, -1],
        [-1, -1],
      ] as const)
        k.cyl(0.018, 0.17, walnut, lx * 0.31, 0.085, lz * 0.3, { r2: 0.012, seg: 6 })
      k.shadow(0.95, 0.95, 0, 0.009, 0, 0.45)
    })
  armchair(-0.55, 3.02, Math.PI + 0.3, S(0x8a4a2a, 'satin'))
  armchair(-1.62, 3.05, Math.PI - 0.2, S(0x2f5546, 'fabric'))
  k.cyl(0.28, 0.03, walnut, -1.08, FLOOR + 0.42, 2.42, { seg: 20 })
  k.cyl(0.025, 0.4, walnut, -1.08, FLOOR + 0.2, 2.42, { seg: 8 })
  k.cyl(0.16, 0.02, walnut, -1.08, FLOOR + 0.01, 2.42, { seg: 14 })
  k.box(0.2, 0.03, 0.14, S(0x24345a, 'satin'), -1.01, FLOOR + 0.45, 2.35, [0, 0.4, 0])
  k.cyl(0.04, 0.09, ceramic, -1.18, FLOOR + 0.48, 2.49, { seg: 14 })
  k.ring(0.024, 0.007, ceramic, -1.135, FLOOR + 0.48, 2.49, [0, 0, 0], Math.PI * 2, 10)
  // The floor lamp between the chairs.
  k.cyl(0.13, 0.02, black, -1.1, FLOOR + 0.01, 3.38, { seg: 14 })
  k.cyl(0.012, 1.45, brass, -1.1, FLOOR + 0.74, 3.38, { seg: 8 })
  k.cyl(0.2, 0.26, S(0xf1e4c8, 'fabric'), -1.1, FLOOR + 1.55, 3.38, { r2: 0.24, seg: 20, open: true })
  k.cyl(0.19, 0.25, G(0xffd9a0, 1.1), -1.1, FLOOR + 1.55, 3.38, { r2: 0.23, seg: 20, open: true })
  k.ball(0.04, warm(2.4), -1.1, FLOOR + 1.47, 3.38)
  k.pool(1.4, 1.2, 0xffc98a, 0.22, -1.1, FLOOR + 0.012, 3.1, 'up')
  k.pool(1.3, 1.2, 0xffc98a, 0.2, -1.1, FLOOR + 1.9, HALF - 0.004, '-z')
  // A fiddle-leaf fig in the front right corner, past the banquette.
  k.lathe(
    [
      [0.16, 0],
      [0.2, 0.36],
      [0.21, 0.4],
    ],
    S(0xe8e2d6, 'matte'),
    FIG.x,
    FLOOR,
    FIG.z,
    16,
  )
  k.cyl(0.2, 0.02, S(0x2a1d14, 'matte'), FIG.x, FLOOR + 0.38, FIG.z, { seg: 16 })
  k.cyl(0.018, 1.1, S(0x5a4030, 'satin'), FIG.x, FLOOR + 0.9, FIG.z, { seg: 6 })
  for (let l = 0; l < 26; l++) {
    const a = l * 2.4
    const yy = 0.85 + (l / 26) * 0.95
    const rr = 0.12 + Math.sin(l) * 0.06 + (1 - l / 26) * 0.12
    k.ball(0.09, S(l % 3 ? 0x2f5a2e : 0x3d6b37, 'satin'), FIG.x + Math.cos(a) * rr, FLOOR + yy, FIG.z + Math.sin(a) * rr, [1, 0.14, 0.62], 8, [0.3 * Math.sin(l), a, 0.5])
  }
  // Two prints on the brick.
  k.group(-1.2, FLOOR, HALF, Math.PI, () => {
    for (const [dx, i] of [
      [-0.28, 1],
      [0.28, 2],
    ] as const) {
      k.box(0.42, 0.54, 0.025, oakDark, dx, 2.15, 0.013)
      k.plane(0.36, 0.48, k.P(art[i]!), dx, 2.15, 0.027, 'z')
    }
  })

  // ---- out on the pavement: an A-frame chalkboard ----
  k.group(1.2, FLOOR, -2.45, Math.PI / 2 - 0.35, () => {
    k.group(
      0,
      0,
      0.17,
      0,
      () => {
        k.box(0.52, 0.82, 0.022, oakDark, 0, 0.41, 0)
        k.plane(0.44, 0.7, k.P(aframe), 0, 0.42, 0.0115, 'z')
      },
      -0.2,
    )
    k.group(
      0,
      0,
      -0.17,
      0,
      () => {
        k.box(0.52, 0.82, 0.022, oakDark, 0, 0.41, 0)
        k.plane(0.44, 0.7, k.P(aframe), 0, 0.42, -0.0115, '-z')
      },
      0.2,
    )
    k.shadow(0.7, 0.6, 0, 0.004, 0, 0.35)
  })

  // ---- moving: steam off the cups, and the clock ----
  const root = new THREE.Group()
  const { wisps, fade } = steamTextures()
  const steamMat = new THREE.MeshBasicMaterial({ map: wisps, alphaMap: fade, transparent: true, depthWrite: false, opacity: 0.6 })
  const EYE = new THREE.Vector3(0.75, 1.62, 0.6)
  for (const [x, y, z] of steaming) k.plane(0.09, 0.26, M(steamMat), x, FLOOR + y + 0.13, z, [0, Math.atan2(EYE.x - x, EYE.z - z), 0])
  const clock = place(root, -3.55, FLOOR + 2.5, -HALF + 0.045, 0)
  const handMat = new THREE.MeshStandardMaterial({ color: 0x1d1e20, roughness: 0.5 })
  const hand = (len: number, w: number) => {
    const g = new THREE.BoxGeometry(w, len, 0.003)
    g.translate(0, len / 2 - 0.02, 0)
    const m = new THREE.Mesh(g, handMat)
    clock.add(m)
    return m
  }
  const hourHand = hand(0.1, 0.012)
  const minuteHand = hand(0.14, 0.008)
  minuteHand.position.z = 0.003

  // ---- going in: the menu board and the community board glow ----
  const hotspots: Hotspot[] = []
  const wall = place(root, -DEPTH, FLOOR, 0, Math.PI / 2)

  // My favourite orders: the middle board; you walk up to it.
  {
    const bx = -BOARD.z
    const glow = glowMesh(BOARD.w + 0.22, BOARD.h + 0.22)
    glow.position.set(bx, BOARD.y, 0.07)
    const hit = hitBox(BOARD.w + 0.1, BOARD.h + 0.1, 0.3)
    hit.position.set(bx, BOARD.y, 0.15)
    const anchor = new THREE.Object3D()
    anchor.position.set(bx, BOARD.y + BOARD.h / 2 + 0.04, 0.1)
    wall.add(glow, hit, anchor)
    wall.updateMatrix()
    const { y, w, h } = BOARD
    const z = BOARD.face + 0.0005
    const surface = [
      new THREE.Vector3(bx - w / 2, y + h / 2, z),
      new THREE.Vector3(bx + w / 2, y + h / 2, z),
      new THREE.Vector3(bx - w / 2, y - h / 2, z),
      new THREE.Vector3(bx + w / 2, y - h / 2, z),
    ].map((c) => c.applyMatrix4(wall.matrix))
    hotspots.push({ id: 'orders', label: 'My favourite orders', hit, glow, anchor, page: 'menu', sounds: { start: 'steam' }, approach: { surface } })
  }

  // My recipes: one card on the community board comes off, flies to you and turns over.
  {
    const nx = -NOTICE.z
    const glow = glowMesh(NOTICE.w + 0.24, NOTICE.h + 0.24)
    glow.position.set(nx, NOTICE.y, 0.06)
    const hit = hitBox(NOTICE.w + 0.1, NOTICE.h + 0.1, 0.3)
    hit.position.set(nx, NOTICE.y, 0.15)
    const anchor = new THREE.Object3D()
    anchor.position.set(nx, NOTICE.y + NOTICE.h / 2 + 0.06, 0.1)
    const card = new IndexCard(CARD.w, CARD.h, cardFront())
    card.root.position.set(nx + CARD.x, NOTICE.y + CARD.y, NOTICE.face + 0.003)
    card.root.rotation.z = -0.05
    wall.add(glow, hit, anchor, card.root)
    hotspots.push({ id: 'recipes', label: 'My recipes', hit, glow, anchor, page: 'card', sounds: { start: 'slide', open: 'open' }, fly: { item: card, out: new THREE.Vector3(0, -0.02, 0.12) } })
  }

  let lastMinute = -1
  return {
    // Well down from the ceiling: close under it, even a dark one shows a bright patch over the bar.
    light: { color: 0xffd2a0, intensity: 15, at: [-1.1, FLOOR + 2.4, 0.7] },
    // Just inside the door: the bar and its boards ahead, the pastry case on the right of the
    // counter, the community board in the corner beyond it.
    visit: { eye: EYE.clone(), look: new THREE.Vector3(-4.2, 1.5, -0.37), hotspots, root },
    update(time) {
      wisps.offset.y = -time * 0.09
      const now = new Date()
      const minute = now.getHours() * 60 + now.getMinutes()
      if (minute !== lastMinute) {
        lastMinute = minute
        minuteHand.rotation.z = -((minute % 60) / 60) * Math.PI * 2
        hourHand.rotation.z = -(((minute / 60) % 12) / 12) * Math.PI * 2
      }
    },
  }
}
