import * as THREE from 'three'

/** Small seeded random generator so the city looks the same on every visit. */
export function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('2D canvas unavailable')
  return [c, ctx]
}

function tex(c: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c)
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

const WARM = ['#ffd9a0', '#ffc778', '#fff1d0', '#ffb868']
const COOL = ['#cfe8ff', '#e8f4ff', '#a9d4ff']

/**
 * A tower facade, 4 window bays by 8 floors, meant to tile at 6 m by 24 m (1.5 m bays, 3 m
 * floors). Returns the colour map and an emissive map where only the lit windows glow. Windows
 * have frames, sills and a brighter top edge where the ceiling light is; some have curtains.
 */
export function facade(seed: number, base: string, lit = 0.3): { map: THREE.Texture; glow: THREE.Texture } {
  const r = rng(seed)
  const W = 512
  const H = 1024
  const [c, x] = canvas(W, H)
  const [g, y] = canvas(W, H)
  x.fillStyle = base
  x.fillRect(0, 0, W, H)
  // Mosaic tile texture and rain streaks.
  for (let i = 0; i < 2600; i++) {
    x.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '0,0,0'},${0.03 + r() * 0.04})`
    x.fillRect(Math.floor(r() * 128) * 4, Math.floor(r() * 256) * 4, 4, 4)
  }
  for (let i = 0; i < 70; i++) {
    x.fillStyle = `rgba(0,0,0,${0.05 + r() * 0.1})`
    x.fillRect(r() * W, r() * H, 2 + r() * 5, 30 + r() * 220)
  }
  y.fillStyle = '#000'
  y.fillRect(0, 0, W, H)
  const cols = 4
  const rows = 8
  const cw = W / cols
  const rh = H / rows
  for (let row = 0; row < rows; row++) {
    // Floor slab line.
    x.fillStyle = 'rgba(0,0,0,0.18)'
    x.fillRect(0, row * rh + rh - 6, W, 6)
    for (let col = 0; col < cols; col++) {
      const wx = col * cw + cw * 0.14
      const wy = row * rh + rh * 0.2
      const ww = cw * 0.72
      const wh = rh * 0.52
      const on = r() < lit
      // Frame and sill.
      x.fillStyle = '#c9ccd0'
      x.fillRect(wx - 4, wy - 4, ww + 8, wh + 8)
      x.fillStyle = 'rgba(0,0,0,0.35)'
      x.fillRect(wx - 6, wy + wh + 4, ww + 12, 5)
      // Glass.
      const glass = x.createLinearGradient(0, wy, 0, wy + wh)
      glass.addColorStop(0, on ? '#4a3d2a' : '#1b2230')
      glass.addColorStop(1, on ? '#2d251a' : '#0b0f16')
      x.fillStyle = glass
      x.fillRect(wx, wy, ww, wh)
      // Mullion: two panes.
      x.fillStyle = '#9aa0a6'
      x.fillRect(wx + ww / 2 - 2, wy, 4, wh)
      if (on) {
        const pal = r() < 0.78 ? WARM : COOL
        const lg = y.createLinearGradient(0, wy, 0, wy + wh)
        const col0 = pal[Math.floor(r() * pal.length)]!
        lg.addColorStop(0, col0)
        lg.addColorStop(1, 'rgba(60,40,20,0.6)')
        y.globalAlpha = 0.5 + r() * 0.5
        y.fillStyle = lg
        y.fillRect(wx, wy, ww, wh)
        y.globalAlpha = 1
        y.fillStyle = '#000'
        y.fillRect(wx + ww / 2 - 2, wy, 4, wh)
        // Curtains, blinds or a silhouette.
        const k = r()
        y.globalAlpha = 0.7
        if (k < 0.3) {
          y.fillRect(wx, wy, ww * (0.25 + r() * 0.2), wh)
        } else if (k < 0.5) {
          for (let b = 0; b < wh; b += 7) y.fillRect(wx, wy + b, ww, 2)
        } else if (k < 0.6) {
          y.fillRect(wx + ww * (0.2 + r() * 0.5), wy + wh * 0.3, ww * 0.12, wh * 0.7)
        }
        y.globalAlpha = 1
      }
    }
  }
  const map = tex(c)
  const glow = tex(g)
  map.wrapS = map.wrapT = glow.wrapS = glow.wrapT = THREE.RepeatWrapping
  map.anisotropy = glow.anisotropy = 8
  return { map, glow }
}

/** Small square wall tiles, the kind every underground station is lined with. */
export function tiles(base: string, band: string): THREE.Texture {
  const [c, x] = canvas(256, 256)
  x.fillStyle = base
  x.fillRect(0, 0, 256, 256)
  x.fillStyle = band
  x.fillRect(0, 150, 256, 60)
  const r = rng(7)
  for (let i = 0; i < 16; i++) {
    for (let j = 0; j < 16; j++) {
      x.fillStyle = `rgba(255,255,255,${r() * 0.06})`
      x.fillRect(i * 16 + 1, j * 16 + 1, 14, 14)
    }
  }
  x.strokeStyle = 'rgba(0,0,0,0.25)'
  x.lineWidth = 1
  for (let i = 0; i <= 16; i++) {
    x.beginPath()
    x.moveTo(i * 16, 0)
    x.lineTo(i * 16, 256)
    x.moveTo(0, i * 16)
    x.lineTo(256, i * 16)
    x.stroke()
  }
  const t = tex(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

/**
 * Wet asphalt or paving. `rough` is glossy (dark) in the puddles; `alpha` is see-through only in
 * the puddles (the rest is solid ground), so the mirror plane underneath shows as reflections in
 * the puddles and nowhere else.
 */
export function ground(
  seed: number,
  base: string,
  paving = false,
): { map: THREE.Texture; rough: THREE.Texture; alpha: THREE.Texture } {
  const r = rng(seed)
  const S = 512
  const [c, x] = canvas(S, S)
  const [rc, rx] = canvas(S, S)
  const [ac, ax] = canvas(S, S)
  x.fillStyle = base
  x.fillRect(0, 0, S, S)
  for (let i = 0; i < 9000; i++) {
    const v = Math.floor(r() * 40)
    x.fillStyle = `rgba(${v},${v},${v + 4},0.25)`
    x.fillRect(r() * S, r() * S, 2, 2)
  }
  if (paving) {
    x.strokeStyle = 'rgba(0,0,0,0.45)'
    x.lineWidth = 2
    for (let i = 0; i <= 8; i++) {
      x.beginPath()
      x.moveTo(i * 64, 0)
      x.lineTo(i * 64, S)
      x.moveTo(0, i * 64)
      x.lineTo(S, i * 64)
      x.stroke()
    }
  }
  rx.fillStyle = '#8a8a8a'
  rx.fillRect(0, 0, S, S)
  ax.fillStyle = '#ffffff'
  ax.fillRect(0, 0, S, S)
  const puddle = (ctx: CanvasRenderingContext2D, px: number, py: number, rad: number, rot: number, inner: string, outer: string) => {
    for (const [ox, oy] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S]] as const) {
      const g = ctx.createRadialGradient(px + ox, py + oy, rad * 0.15, px + ox, py + oy, rad)
      g.addColorStop(0, inner)
      g.addColorStop(0.62, inner)
      g.addColorStop(1, outer)
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.ellipse(px + ox, py + oy, rad * 1.6, rad, rot, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  // Puddles: fewer and bigger (a couple of metres across or more), each an irregular pool made of
  // a few overlapping lobes, with a fairly crisp wet edge.
  for (let i = 0; i < 9; i++) {
    const px = r() * S
    const py = r() * S
    const rad = 50 + r() * 85
    const rot = r() * Math.PI
    const lobes = 2 + Math.floor(r() * 3)
    for (let k = 0; k < lobes; k++) {
      const a = r() * Math.PI * 2
      const off = rad * 0.6 * r()
      const lx = px + Math.cos(a) * off
      const ly = py + Math.sin(a) * off
      const lr = rad * (0.5 + 0.5 * r())
      const lrot = rot + (r() - 0.5) * 0.8
      puddle(rx, lx, ly, lr, lrot, '#101010', 'rgba(138,138,138,0)')
      puddle(ax, lx, ly, lr, lrot, '#0e0e0e', 'rgba(255,255,255,0)')
    }
  }
  const map = tex(c)
  const rough = tex(rc, false)
  const alpha = tex(ac, false)
  for (const t of [map, rough, alpha]) t.wrapS = t.wrapT = THREE.RepeatWrapping
  return { map, rough, alpha }
}

export interface SignSpec {
  text: string
  sub?: string
  color: string
  vertical?: boolean
}

/**
 * A neon sign: glowing tube letters on a dark board. Used as both the colour map and the emissive
 * map, so the board stays dark and only the letters bloom.
 */
export function sign(spec: SignSpec): THREE.Texture {
  const vertical = spec.vertical ?? false
  const chars = [...spec.text]
  const W = vertical ? 160 : Math.max(256, chars.length * 120 + 80)
  const H = vertical ? chars.length * 140 + 80 : spec.sub ? 230 : 180
  const [c, x] = canvas(W, H)
  x.fillStyle = '#07080c'
  x.fillRect(0, 0, W, H)
  x.strokeStyle = spec.color
  x.globalAlpha = 0.35
  x.lineWidth = 4
  x.strokeRect(10, 10, W - 20, H - 20)
  x.globalAlpha = 1
  x.textAlign = 'center'
  x.textBaseline = 'middle'
  const font = (px: number) => `600 ${px}px "PingFang HK", "PingFang TC", "Noto Sans TC", "Heiti TC", sans-serif`
  const glowText = (s: string, px: number, cx: number, cy: number) => {
    x.font = font(px)
    // A tight glow and a bright core: crisp tubes, so bloom doesn't smear them into a blur.
    x.shadowColor = spec.color
    x.shadowBlur = 8
    x.fillStyle = spec.color
    x.fillText(s, cx, cy)
    x.shadowBlur = 0
    x.fillStyle = '#ffffff'
    x.globalAlpha = 0.7
    x.fillText(s, cx, cy)
    x.globalAlpha = 1
  }
  if (vertical) {
    chars.forEach((ch, i) => glowText(ch, 110, W / 2, 110 + i * 140))
  } else {
    glowText(spec.text, 110, W / 2, spec.sub ? 95 : H / 2)
    if (spec.sub) {
      x.font = `600 40px "Helvetica Neue", sans-serif`
      x.shadowColor = spec.color
      x.shadowBlur = 12
      x.fillStyle = spec.color
      x.fillText(spec.sub, W / 2, 185)
    }
  }
  return tex(c)
}

/*
 * Hong Kong shop signs, in the three looks the streets are full of:
 *
 * - neon: glass tubes on a black board, a double tube border, tube lettering with a white-hot core
 * - lightbox: a back-lit plastic panel in an aluminium frame, bold flat lettering, coloured bands
 * - lacquer: an old shop's board, gold Ming-style characters on dark red, black or green, framed
 *   in gold with small corner ornaments
 *
 * Each comes with the details real signs carry: the English name, a phone number, which floor
 * the shop is on, the year it opened. A seed picks those, so every sign is different but stays
 * the same on every visit. The texture doubles as the emissive map: the board's own colour is
 * what lights up.
 */
export type SignStyle = 'neon' | 'lightbox' | 'lacquer'
/**
 * Signs designed for one shop: an exquisite bookshop (gold and Times New Roman on green lacquer),
 * a minimal, cosy café (cream board, light lettering, a cup), a dark net café (black, one red neon
 * line) and a modern 24/7 gym (black, a lime flash, heavy italic).
 */
export type SignDesign = 'books' | 'cafe' | 'netcafe' | 'gym'

export interface ShopSignSpec {
  /** The Chinese name. */
  text: string
  /** The English name. */
  en?: string
  /** A short line of what's sold (fascia boards only). */
  tagline?: string
  /** Neon colour (or the accent for the other looks). */
  color: string
  style: SignStyle
  /** A shop's own design, in place of the style. */
  design?: SignDesign
  /** Picks the phone number, tags and second colours. */
  seed: number
  /** Lightbox colour scheme, 0..4 (red, white, yellow, blue, green). */
  palette?: number
  /** Lacquer board colour. */
  ground?: 'red' | 'black' | 'green'
}

const SANS_ZH = '"PingFang HK", "PingFang TC", "Noto Sans TC", "Heiti TC", sans-serif'
const SERIF_ZH = '"Songti TC", "Noto Serif TC", "PMingLiU", "MingLiU", serif'
const LATIN = '"Helvetica Neue", Arial, sans-serif'
const NEONS = ['#4fd8ff', '#ff4fa8', '#ffcf3d', '#7cff8f', '#b78cff', '#ff6a3d', '#3dffd0']
/** Lightbox schemes: panel, lettering, band, band lettering. */
const LIGHTBOX: Array<[string, string, string, string]> = [
  ['#b0141e', '#fff1cf', '#efcb3a', '#7a0d14'],
  ['#ddd6c6', '#bf1420', '#1d3f8a', '#f2efe6'],
  ['#e8b914', '#1a1a1a', '#b81420', '#fff1cf'],
  ['#1b4a99', '#f6f3ea', '#e8b914', '#0f2a5a'],
  ['#1d7343', '#fff4d8', '#ddd6c6', '#1d5a36'],
]
const LACQUER = { red: '#3a0b0e', black: '#0f0c0a', green: '#0e2a1d' }

/** The made-up details a sign carries, from its seed. */
function signDetails(seed: number) {
  const r = rng(seed * 7919 + 17)
  const digits = (n: number) => Array.from({ length: n }, () => Math.floor(r() * 10)).join('')
  const phone = `${2 + Math.floor(r() * 2)}${digits(3)} ${digits(4)}`
  const floor = ['地舖', '樓上', '二樓', '地下', '閣樓'][Math.floor(r() * 5)]!
  const number = `${3 + Math.floor(r() * 60)}號`
  const year = 1952 + Math.floor(r() * 45)
  const second = NEONS[Math.floor(r() * NEONS.length)]!
  return { phone, floor, number, year, second, r }
}

/** Shrink a font until the text fits the width. */
function fit(x: CanvasRenderingContext2D, text: string, weight: string, px: number, family: string, maxW: number): number {
  let size = px
  x.font = `${weight} ${size}px ${family}`
  while (size > 8 && x.measureText(text).width > maxW) {
    size -= 1
    x.font = `${weight} ${size}px ${family}`
  }
  return size
}

function roundRect(x: CanvasRenderingContext2D, l: number, t: number, w: number, h: number, rad: number) {
  x.beginPath()
  x.roundRect(l, t, w, h, rad)
}

/** A neon tube along the current path: a coloured glow, then a white-hot core. */
function tube(x: CanvasRenderingContext2D, color: string, width: number, glow = 10) {
  x.save()
  x.strokeStyle = color
  x.lineWidth = width
  x.shadowColor = color
  x.shadowBlur = glow
  x.stroke()
  x.shadowBlur = 0
  x.strokeStyle = '#ffffff'
  x.globalAlpha = 0.65
  x.lineWidth = Math.max(1, width * 0.3)
  x.stroke()
  x.restore()
}

/** Tube lettering: filled in the tube colour with a glow, the strokes' edges white-hot. */
function tubeText(x: CanvasRenderingContext2D, text: string, cx: number, cy: number, color: string, glow = 12) {
  x.save()
  x.fillStyle = color
  x.shadowColor = color
  x.shadowBlur = glow
  x.fillText(text, cx, cy)
  x.shadowBlur = 0
  x.strokeStyle = '#ffffff'
  x.globalAlpha = 0.55
  x.lineWidth = 1.6
  x.strokeText(text, cx, cy)
  x.restore()
}

/** Gold leaf: a vertical gradient, with a dark drop below so it reads as raised. */
function gold(x: CanvasRenderingContext2D, top: number, bottom: number): CanvasGradient {
  const g = x.createLinearGradient(0, top, 0, bottom)
  g.addColorStop(0, '#f8e3a0')
  g.addColorStop(0.45, '#d8a94a')
  g.addColorStop(0.55, '#c08a34')
  g.addColorStop(1, '#f1d283')
  return g
}

/** Fine grain across a lacquered board. */
function grain(x: CanvasRenderingContext2D, w: number, h: number, seed: number, vertical: boolean) {
  const r = rng(seed)
  x.save()
  x.globalAlpha = 0.07
  x.strokeStyle = '#000000'
  for (let i = 0; i < (vertical ? w : h) / 3; i++) {
    const at = r() * (vertical ? w : h)
    x.lineWidth = 0.5 + r() * 1.5
    x.beginPath()
    if (vertical) {
      x.moveTo(at, 0)
      x.bezierCurveTo(at + (r() - 0.5) * 10, h * 0.3, at + (r() - 0.5) * 10, h * 0.7, at, h)
    } else {
      x.moveTo(0, at)
      x.bezierCurveTo(w * 0.3, at + (r() - 0.5) * 6, w * 0.7, at + (r() - 0.5) * 6, w, at)
    }
    x.stroke()
  }
  x.restore()
}

/** Small gold diamonds at a frame's corners. */
function cornerOrnaments(x: CanvasRenderingContext2D, l: number, t: number, w: number, h: number, fill: CanvasGradient | string) {
  x.save()
  x.fillStyle = fill
  for (const [cx, cy] of [
    [l, t],
    [l + w, t],
    [l, t + h],
    [l + w, t + h],
  ] as const) {
    x.beginPath()
    x.moveTo(cx, cy - 9)
    x.lineTo(cx + 9, cy)
    x.lineTo(cx, cy + 9)
    x.lineTo(cx - 9, cy)
    x.closePath()
    x.fill()
  }
  x.restore()
}


const TIMES = '"Times New Roman", Times, serif'
const HEAVY = '"Arial Black", "Helvetica Neue", Arial, sans-serif'
const LIGHT = '"Helvetica Neue", "Avenir Next", Arial, sans-serif'
const CAFE_INK = '#3b2a20'
const NET_RED = '#ff2b3a'
const GYM_LIME = '#c8ff3d'

/** Text with extra space between the letters, centred on (cx, cy). Returns its width. */
function spaced(x: CanvasRenderingContext2D, text: string, cx: number, cy: number, gap: number, align: 'center' | 'left' | 'right' = 'center'): number {
  const chars = [...text]
  const widths = chars.map((ch) => x.measureText(ch).width)
  const total = widths.reduce((a, b) => a + b, 0) + gap * (chars.length - 1)
  let at = align === 'center' ? cx - total / 2 : align === 'left' ? cx : cx - total
  const keep = x.textAlign
  x.textAlign = 'left'
  chars.forEach((ch, i) => {
    x.fillText(ch, at, cy)
    at += widths[i]! + gap
  })
  x.textAlign = keep
  return total
}

/** The width `spaced` would draw. */
function spacedWidth(x: CanvasRenderingContext2D, text: string, gap: number): number {
  const chars = [...text]
  return chars.reduce((a, ch) => a + x.measureText(ch).width, 0) + gap * (chars.length - 1)
}

/** A coffee cup in line, `s` across, centred on (cx, cy), with a curl of steam. */
function cup(x: CanvasRenderingContext2D, cx: number, cy: number, s: number, color: string) {
  x.save()
  x.strokeStyle = color
  x.lineWidth = Math.max(2, s * 0.06)
  x.lineCap = 'round'
  x.lineJoin = 'round'
  const w = s * 0.62
  const top = cy - s * 0.05
  const bottom = cy + s * 0.38
  x.beginPath()
  x.moveTo(cx - w / 2, top)
  x.lineTo(cx + w / 2, top)
  x.quadraticCurveTo(cx + w / 2, bottom, cx, bottom)
  x.quadraticCurveTo(cx - w / 2, bottom, cx - w / 2, top)
  x.stroke()
  x.beginPath()
  x.arc(cx + w / 2 + s * 0.06, top + s * 0.14, s * 0.1, -Math.PI / 2, Math.PI / 2)
  x.stroke()
  x.beginPath()
  x.moveTo(cx - w / 2 - s * 0.08, bottom + s * 0.08)
  x.lineTo(cx + w / 2 + s * 0.08, bottom + s * 0.08)
  x.stroke()
  for (const o of [-0.12, 0.08]) {
    x.beginPath()
    x.moveTo(cx + s * o, top - s * 0.08)
    x.bezierCurveTo(cx + s * (o - 0.08), top - s * 0.2, cx + s * (o + 0.08), top - s * 0.3, cx + s * o, top - s * 0.44)
    x.stroke()
  }
  x.restore()
}

/** The blade signs of the shops with their own design. */
function bladeDesign(
  x: CanvasRenderingContext2D,
  spec: ShopSignSpec,
  d: ReturnType<typeof signDetails>,
  L: { W: number; H: number; P: number; HEAD: number; CELL: number; top: number; foot: number },
) {
  const { W, H, P, HEAD, CELL, top, foot } = L
  const chars = [...spec.text]
  if (spec.design === 'cafe') {
    // A cream board, warmly lit from above, light dark-brown lettering, a cup at the top.
    x.fillStyle = '#ece2d0'
    x.fillRect(0, 0, W, H)
    const lamp = x.createRadialGradient(W / 2, -40, 10, W / 2, -40, H * 0.9)
    lamp.addColorStop(0, 'rgba(255,240,214,0.55)')
    lamp.addColorStop(1, 'rgba(120,90,60,0.12)')
    x.fillStyle = lamp
    x.fillRect(0, 0, W, H)
    x.strokeStyle = 'rgba(59,42,32,0.45)'
    x.lineWidth = 1.5
    x.strokeRect(P, P, W - P * 2, H - P * 2)
    cup(x, W / 2, P + HEAD / 2 + 6, 54, CAFE_INK)
    x.fillStyle = CAFE_INK
    x.font = `300 136px ${SANS_ZH}`
    chars.forEach((ch, i) => x.fillText(ch, W / 2, top + CELL * i + CELL / 2 + 4))
    x.fillRect(W / 2 - 24, foot + 6, 48, 1.5)
    x.font = `300 46px ${LIGHT}`
    x.fillText((spec.en ?? '').toLowerCase(), W / 2, foot + 50)
    x.font = `400 17px ${LIGHT}`
    x.fillStyle = 'rgba(59,42,32,0.75)'
    spaced(x, 'COFFEE · CAKE', W / 2, foot + 92, 3)
  } else if (spec.design === 'netcafe') {
    // Black, one red neon line down the side, pale light lettering, the name in red.
    x.fillStyle = '#08080a'
    x.fillRect(0, 0, W, H)
    x.beginPath()
    x.moveTo(P + 10, P + 10)
    x.lineTo(P + 10, H - P - 10)
    tube(x, NET_RED, 3, 10)
    x.fillStyle = NET_RED
    x.font = `600 28px ${LIGHT}`
    spaced(x, '24H', W / 2 + 8, P + HEAD / 2, 6)
    x.fillStyle = '#efefef'
    x.font = `300 138px ${SANS_ZH}`
    chars.forEach((ch, i) => x.fillText(ch, W / 2 + 8, top + CELL * i + CELL / 2 + 4))
    x.fillStyle = NET_RED
    x.font = `500 24px ${LIGHT}`
    x.shadowColor = NET_RED
    x.shadowBlur = 8
    spaced(x, spec.en ?? '', W / 2 + 8, foot + 48, 5)
    x.shadowBlur = 0
    x.fillStyle = 'rgba(239,239,239,0.55)'
    x.font = `400 18px ${LIGHT}`
    x.fillText(d.phone, W / 2 + 8, foot + 92)
  } else {
    // The gym: black, a lime band with 24/7, heavy white characters, FITNESS in heavy italic.
    x.fillStyle = '#0d0e10'
    x.fillRect(0, 0, W, H)
    x.fillStyle = 'rgba(255,255,255,0.03)'
    for (let i = -H; i < W; i += 18) {
      x.beginPath()
      x.moveTo(i, H)
      x.lineTo(i + H, 0)
      x.lineTo(i + H + 6, 0)
      x.lineTo(i + 6, H)
      x.fill()
    }
    x.fillStyle = GYM_LIME
    x.beginPath()
    x.moveTo(P, P)
    x.lineTo(W - P, P)
    x.lineTo(W - P, P + HEAD - 12)
    x.lineTo(P, P + HEAD + 4)
    x.closePath()
    x.fill()
    x.fillStyle = '#0d0e10'
    x.font = `italic 900 40px ${HEAVY}`
    x.fillText('24/7', W / 2, P + HEAD / 2 - 2)
    x.fillStyle = '#ffffff'
    x.font = `900 146px ${SANS_ZH}`
    chars.forEach((ch, i) => x.fillText(ch, W / 2, top + CELL * i + CELL / 2 + 6))
    x.font = `italic 900 30px ${HEAVY}`
    fit(x, 'FITNESS', 'italic 900', 30, HEAVY, W - 60)
    x.fillText('FITNESS', W / 2, foot + 46)
    x.fillStyle = GYM_LIME
    x.fillRect(W / 2 - 50, foot + 70, 100, 5)
    x.fillStyle = 'rgba(255,255,255,0.6)'
    x.font = `600 16px ${LIGHT}`
    spaced(x, 'OPEN 24 HOURS', W / 2, foot + 98, 2)
  }
}

/** The fascia boards of the shops with their own design. */
function fasciaDesign(x: CanvasRenderingContext2D, spec: ShopSignSpec, d: ReturnType<typeof signDetails>, W: number, H: number) {
  x.textBaseline = 'middle'
  if (spec.design === 'books') {
    // Exquisite: deep green lacquer, a fine double gold rule, 書店 in gold Ming type and BOOKS in
    // widely spaced Times New Roman, a line of italic beneath, flourishes either side.
    x.fillStyle = '#0c2018'
    x.fillRect(0, 0, W, H)
    grain(x, W, H, spec.seed, false)
    const shade = x.createLinearGradient(0, 0, W, 0)
    shade.addColorStop(0, 'rgba(0,0,0,0.35)')
    shade.addColorStop(0.5, 'rgba(0,0,0,0)')
    shade.addColorStop(1, 'rgba(0,0,0,0.35)')
    x.fillStyle = shade
    x.fillRect(0, 0, W, H)
    const leaf = gold(x, 0, H)
    x.strokeStyle = leaf
    x.lineWidth = 2.5
    x.strokeRect(10, 10, W - 20, H - 20)
    x.lineWidth = 1
    x.strokeRect(18, 18, W - 36, H - 36)
    cornerOrnaments(x, 18, 18, W - 36, H - 36, leaf)
    // Measure the group: 書店 | BOOKS.
    x.font = `900 58px ${SERIF_ZH}`
    const zhW = x.measureText(spec.text).width
    x.font = `400 50px ${TIMES}`
    const en = spec.en ?? ''
    const enW = spacedWidth(x, en, 14)
    const gap = 30
    const groupW = zhW + gap * 2 + enW
    const left = W / 2 - groupW / 2
    const cy = 54
    x.textAlign = 'left'
    x.font = `900 58px ${SERIF_ZH}`
    x.fillStyle = 'rgba(0,0,0,0.5)'
    x.fillText(spec.text, left + 2, cy + 3)
    x.fillStyle = gold(x, cy - 30, cy + 30)
    x.fillText(spec.text, left, cy)
    x.fillStyle = leaf
    x.fillRect(left + zhW + gap - 0.5, cy - 24, 1, 48)
    x.font = `400 50px ${TIMES}`
    x.fillStyle = gold(x, cy - 26, cy + 26)
    spaced(x, en, left + zhW + gap * 2, cy + 3, 14, 'left')
    // Beneath: a line of italic.
    x.textAlign = 'center'
    x.font = `italic 400 19px ${TIMES}`
    x.fillStyle = '#d9bd78'
    x.fillText(`Fine & second-hand books  ·  Stationery  ·  Est. ${d.year}`, W / 2, 96)
    // Flourishes: a fine line out to each side, ending in a diamond and a dot.
    for (const side of [-1, 1]) {
      const inner = side < 0 ? left - 26 : left + groupW + 26
      const outer = side < 0 ? 48 : W - 48
      x.fillStyle = leaf
      x.fillRect(Math.min(inner, outer), cy - 0.5, Math.abs(outer - inner), 1)
      x.beginPath()
      x.moveTo(inner, cy - 6)
      x.lineTo(inner + side * 6, cy)
      x.lineTo(inner, cy + 6)
      x.lineTo(inner - side * 6, cy)
      x.closePath()
      x.fill()
      x.beginPath()
      x.arc(outer, cy, 2.5, 0, Math.PI * 2)
      x.fill()
    }
  } else if (spec.design === 'cafe') {
    // Minimal and cosy: a cream board under a warm lamp, a cup drawn in line, café in light type.
    x.fillStyle = '#ece2d0'
    x.fillRect(0, 0, W, H)
    const lamp = x.createRadialGradient(W * 0.3, -60, 20, W * 0.3, -60, W * 0.8)
    lamp.addColorStop(0, 'rgba(255,240,214,0.6)')
    lamp.addColorStop(1, 'rgba(120,90,60,0.14)')
    x.fillStyle = lamp
    x.fillRect(0, 0, W, H)
    x.strokeStyle = 'rgba(59,42,32,0.4)'
    x.lineWidth = 1.5
    x.strokeRect(12, 12, W - 24, H - 24)
    cup(x, 86, 66, 64, CAFE_INK)
    x.textAlign = 'left'
    x.fillStyle = CAFE_INK
    x.font = `300 70px ${LIGHT}`
    const name = (spec.en ?? '').toLowerCase()
    x.fillText(name, 140, 62)
    const after = 140 + x.measureText(name).width + 26
    x.font = `300 36px ${SANS_ZH}`
    x.fillText(spec.text, after, 66)
    x.textAlign = 'right'
    x.font = `400 19px ${LIGHT}`
    x.fillStyle = 'rgba(59,42,32,0.8)'
    spaced(x, 'COFFEE  ·  TEA  ·  CAKE', W - 48, 50, 3, 'right')
    x.font = `300 20px ${SANS_ZH}`
    x.fillText(spec.tagline ?? '', W - 48, 86)
  } else if (spec.design === 'netcafe') {
    // Dark and minimal: black, a red point of light, pale 網吧, NET CAFÉ in red, one red neon line.
    x.fillStyle = '#08080a'
    x.fillRect(0, 0, W, H)
    x.textAlign = 'left'
    x.fillStyle = NET_RED
    x.shadowColor = NET_RED
    x.shadowBlur = 12
    x.fillRect(48, 54, 10, 10)
    x.shadowBlur = 0
    x.fillStyle = '#efefef'
    x.font = `300 58px ${SANS_ZH}`
    const zh = spaced(x, spec.text, 82, 60, 10, 'left')
    x.fillStyle = NET_RED
    x.font = `500 26px ${LIGHT}`
    x.shadowColor = NET_RED
    x.shadowBlur = 8
    spaced(x, spec.en ?? '', 82 + zh + 34, 62, 9, 'left')
    spaced(x, '24H', W - 48, 62, 6, 'right')
    x.shadowBlur = 0
    x.beginPath()
    x.moveTo(40, H - 20)
    x.lineTo(W - 40, H - 20)
    tube(x, NET_RED, 2.5, 10)
  } else {
    // The gym: black with a faint diagonal texture, a lime flash carrying 24/7, FITNESS in heavy
    // white italic, and the Chinese name and hours on the right.
    x.fillStyle = '#0d0e10'
    x.fillRect(0, 0, W, H)
    x.fillStyle = 'rgba(255,255,255,0.03)'
    for (let i = -H; i < W; i += 22) {
      x.beginPath()
      x.moveTo(i, H)
      x.lineTo(i + H, 0)
      x.lineTo(i + H + 8, 0)
      x.lineTo(i + 8, H)
      x.fill()
    }
    x.fillStyle = GYM_LIME
    x.beginPath()
    x.moveTo(0, 0)
    x.lineTo(212, 0)
    x.lineTo(172, H)
    x.lineTo(0, H)
    x.closePath()
    x.fill()
    x.textAlign = 'left'
    x.fillStyle = '#0d0e10'
    x.font = `italic 900 62px ${HEAVY}`
    x.fillText('24/7', 30, 66)
    x.fillStyle = '#ffffff'
    x.font = `italic 900 70px ${HEAVY}`
    x.fillText('FITNESS', 224, 64)
    const fw = x.measureText('FITNESS').width
    x.fillStyle = GYM_LIME
    x.fillRect(228, 100, fw * 0.4, 6)
    x.textAlign = 'right'
    x.fillStyle = '#ffffff'
    x.font = `800 34px ${SANS_ZH}`
    x.fillText(`${spec.text}中心`, W - 44, 50)
    x.fillStyle = GYM_LIME
    x.font = `700 17px ${LIGHT}`
    spaced(x, 'OPEN 24 HOURS  ·  會員招募中', W - 44, 90, 2, 'right')
  }
}

/**
 * A vertical blade sign: the characters stacked down the board, a tag at the top (which floor,
 * or the shop's age) and the English name and phone number along the bottom. Returns the texture
 * and the board's height as a multiple of its width.
 */
export function bladeSign(spec: ShopSignSpec): { texture: THREE.Texture; aspect: number } {
  const chars = [...spec.text]
  const W = 256
  const P = 16
  const HEAD = 70
  const CELL = 190
  const FOOT = spec.en ? 132 : 86
  const H = P * 2 + HEAD + chars.length * CELL + FOOT
  const [c, x] = canvas(W, H)
  const d = signDetails(spec.seed)
  const top = P + HEAD
  const foot = top + chars.length * CELL
  x.textAlign = 'center'
  x.textBaseline = 'middle'

  if (spec.design === 'cafe' || spec.design === 'netcafe' || spec.design === 'gym') {
    bladeDesign(x, spec, d, { W, H, P, HEAD, CELL, top, foot })
  } else if (spec.style === 'neon') {
    const g = x.createLinearGradient(0, 0, 0, H)
    g.addColorStop(0, '#0a0b10')
    g.addColorStop(1, '#050608')
    x.fillStyle = g
    x.fillRect(0, 0, W, H)
    const second = d.second === spec.color ? NEONS[(NEONS.indexOf(d.second) + 2) % NEONS.length]! : d.second
    // Double tube border.
    roundRect(x, P, P, W - P * 2, H - P * 2, 16)
    tube(x, spec.color, 5, 12)
    roundRect(x, P + 13, P + 13, W - P * 2 - 26, H - P * 2 - 26, 10)
    tube(x, second, 3, 8)
    // The tag at the top, in a tube pill.
    x.font = `700 30px ${SANS_ZH}`
    roundRect(x, W / 2 - 62, P + 26, 124, 40, 20)
    tube(x, second, 2.5, 6)
    tubeText(x, d.floor, W / 2, P + 47, second, 6)
    // The characters.
    x.font = `700 150px ${SANS_ZH}`
    chars.forEach((ch, i) => tubeText(x, ch, W / 2, top + CELL * i + CELL / 2 + 4, spec.color, 14))
    // A tube rule, then the English name and the phone number.
    x.beginPath()
    x.moveTo(W / 2 - 70, foot + 6)
    x.lineTo(W / 2 + 70, foot + 6)
    tube(x, second, 2.5, 6)
    if (spec.en) {
      fit(x, spec.en, '700', 36, LATIN, W - 70)
      tubeText(x, spec.en, W / 2, foot + 46, second, 8)
    }
    x.font = `600 24px ${LATIN}`
    tubeText(x, d.phone, W / 2, foot + (spec.en ? 92 : 46), spec.color, 6)
  } else if (spec.style === 'lightbox') {
    const [panel, ink, band, bandInk] = LIGHTBOX[(spec.palette ?? Math.floor(d.r() * LIGHTBOX.length)) % LIGHTBOX.length]!
    // Aluminium frame, then the lit panel, a little brighter in the middle where the tubes are.
    x.fillStyle = '#8d939b'
    x.fillRect(0, 0, W, H)
    x.fillStyle = '#5d636b'
    x.fillRect(4, 4, W - 8, H - 8)
    x.fillStyle = panel
    x.fillRect(P - 4, P - 4, W - (P - 4) * 2, H - (P - 4) * 2)
    const hot = x.createLinearGradient(0, 0, W, 0)
    hot.addColorStop(0, 'rgba(0,0,0,0.16)')
    hot.addColorStop(0.5, 'rgba(255,255,255,0.08)')
    hot.addColorStop(1, 'rgba(0,0,0,0.16)')
    x.fillStyle = hot
    x.fillRect(P - 4, P - 4, W - (P - 4) * 2, H - (P - 4) * 2)
    // Bands top and bottom.
    x.fillStyle = band
    x.fillRect(P - 4, P - 4, W - (P - 4) * 2, HEAD - 6)
    x.fillRect(P - 4, foot + 4, W - (P - 4) * 2, H - foot - P)
    x.fillStyle = bandInk
    x.font = `800 32px ${SANS_ZH}`
    x.fillText(d.floor, W / 2, P + HEAD / 2 - 6)
    // The characters, bold and flat, with a thin keyline.
    x.font = `900 156px ${SANS_ZH}`
    x.lineJoin = 'round'
    chars.forEach((ch, i) => {
      const cy = top + CELL * i + CELL / 2 + 4
      x.strokeStyle = band
      x.lineWidth = 6
      x.strokeText(ch, W / 2, cy)
      x.fillStyle = ink
      x.fillText(ch, W / 2, cy)
    })
    x.fillStyle = bandInk
    if (spec.en) {
      fit(x, spec.en, '800', 34, LATIN, W - 60)
      x.fillText(spec.en, W / 2, foot + 42)
    }
    x.font = `700 24px ${LATIN}`
    x.fillText(`☎ ${d.phone}`, W / 2, foot + (spec.en ? 90 : 44))
  } else {
    // Lacquer.
    x.fillStyle = LACQUER[spec.ground ?? 'red']
    x.fillRect(0, 0, W, H)
    grain(x, W, H, spec.seed, true)
    const leaf = gold(x, 0, H)
    // Double gold frame with ornaments.
    x.strokeStyle = leaf
    x.lineWidth = 5
    x.strokeRect(P, P, W - P * 2, H - P * 2)
    x.lineWidth = 1.5
    x.strokeRect(P + 11, P + 11, W - P * 2 - 22, H - P * 2 - 22)
    cornerOrnaments(x, P, P, W - P * 2, H - P * 2, leaf)
    // The year the shop opened, in small gold characters.
    x.fillStyle = leaf
    if (spec.design === 'books') {
      x.font = `400 24px ${TIMES}`
      spaced(x, `EST. ${d.year}`, W / 2, P + 46, 4)
    } else {
      x.font = `700 26px ${SERIF_ZH}`
      x.fillText(`創立${d.year}`, W / 2, P + 46)
    }
    // The characters: gold leaf, raised.
    x.font = `900 150px ${SERIF_ZH}`
    chars.forEach((ch, i) => {
      const cy = top + CELL * i + CELL / 2 + 6
      x.fillStyle = 'rgba(0,0,0,0.55)'
      x.fillText(ch, W / 2 + 3, cy + 4)
      x.fillStyle = gold(x, cy - 75, cy + 75)
      x.fillText(ch, W / 2, cy)
    })
    // A gold rule, the English name and the phone number.
    x.fillStyle = leaf
    x.fillRect(W / 2 - 60, foot + 4, 120, 2)
    if (spec.en && spec.design === 'books') {
      x.font = `400 32px ${TIMES}`
      spaced(x, spec.en, W / 2, foot + 44, 8)
    } else if (spec.en) {
      fit(x, spec.en, '600', 30, `Georgia, "Times New Roman", serif`, W - 70)
      x.fillText(spec.en, W / 2, foot + 44)
    }
    x.font = `600 22px ${LATIN}`
    x.fillText(`電話 ${d.phone}`, W / 2, foot + (spec.en ? 90 : 44))
  }
  const t = tex(c)
  t.anisotropy = 8
  return { texture: t, aspect: H / W }
}

/**
 * A shop's fascia board, 8:1: a seal with the shop's first character on the left, the Chinese
 * name large, the English name and a line of what's sold beside it, and on the right the phone
 * number and the shop's address.
 */
export function fasciaSign(spec: ShopSignSpec): THREE.Texture {
  const W = 1024
  const H = 128
  const [c, x] = canvas(W, H)
  const d = signDetails(spec.seed)
  x.textBaseline = 'middle'
  if (spec.design) {
    fasciaDesign(x, spec, d, W, H)
    const t = tex(c)
    t.anisotropy = 8
    return t
  }
  const seal = spec.text[0] ?? ''
  const nameX = 136
  let ink = spec.color
  let sub = '#e9e4d8'

  if (spec.style === 'neon') {
    x.fillStyle = '#07080c'
    x.fillRect(0, 0, W, H)
    roundRect(x, 6, 6, W - 12, H - 12, 10)
    tube(x, spec.color, 4, 10)
    // The seal: a tube square around the first character.
    roundRect(x, 22, 18, 92, 92, 8)
    tube(x, d.second, 3, 8)
    x.textAlign = 'center'
    x.font = `700 64px ${SANS_ZH}`
    tubeText(x, seal, 68, 66, d.second, 8)
    x.textAlign = 'left'
    x.font = `700 80px ${SANS_ZH}`
    tubeText(x, spec.text, nameX, 66, spec.color, 12)
    sub = d.second
  } else if (spec.style === 'lightbox') {
    const [panel, inkC, band, bandInk] = LIGHTBOX[(spec.palette ?? 0) % LIGHTBOX.length]!
    x.fillStyle = '#8d939b'
    x.fillRect(0, 0, W, H)
    x.fillStyle = panel
    x.fillRect(6, 6, W - 12, H - 12)
    x.fillStyle = band
    x.fillRect(6, H - 22, W - 12, 16)
    // The seal: a band-coloured square with the first character.
    x.fillStyle = band
    x.fillRect(22, 16, 92, 88)
    x.fillStyle = bandInk
    x.textAlign = 'center'
    x.font = `900 66px ${SANS_ZH}`
    x.fillText(seal, 68, 62)
    x.textAlign = 'left'
    x.font = `900 82px ${SANS_ZH}`
    x.fillStyle = inkC
    x.fillText(spec.text, nameX, 60)
    ink = inkC
    sub = inkC
  } else {
    x.fillStyle = LACQUER[spec.ground ?? 'red']
    x.fillRect(0, 0, W, H)
    grain(x, W, H, spec.seed, false)
    const leaf = gold(x, 0, H)
    x.strokeStyle = leaf
    x.lineWidth = 4
    x.strokeRect(6, 6, W - 12, H - 12)
    x.lineWidth = 1.2
    x.strokeRect(14, 14, W - 28, H - 28)
    // The seal: a vermilion chop with the first character in cream.
    x.fillStyle = '#b3261e'
    x.fillRect(26, 22, 84, 84)
    x.strokeStyle = '#f3e3c3'
    x.lineWidth = 2
    x.strokeRect(31, 27, 74, 74)
    x.fillStyle = '#f3e3c3'
    x.textAlign = 'center'
    x.font = `900 58px ${SERIF_ZH}`
    x.fillText(seal, 68, 66)
    x.textAlign = 'left'
    x.font = `900 82px ${SERIF_ZH}`
    x.fillStyle = 'rgba(0,0,0,0.55)'
    x.fillText(spec.text, nameX + 3, 70)
    x.fillStyle = gold(x, 24, 108)
    x.fillText(spec.text, nameX, 66)
    ink = '#e8c675'
    sub = '#e8c675'
  }

  // Beside the name: a thin divider, the English name, and what's sold.
  x.textAlign = 'left'
  x.font = `${spec.style === 'lacquer' ? 900 : 800} 82px ${spec.style === 'lacquer' ? SERIF_ZH : SANS_ZH}`
  const after = nameX + x.measureText(spec.text).width + 30
  x.fillStyle = ink
  x.globalAlpha = 0.6
  x.fillRect(after, 28, 2, 72)
  x.globalAlpha = 1
  x.fillStyle = sub
  if (spec.en) {
    fit(x, spec.en, '800', 34, spec.style === 'lacquer' ? 'Georgia, serif' : LATIN, 330)
    x.fillText(spec.en, after + 24, 48)
  }
  if (spec.tagline) {
    fit(x, spec.tagline, '600', 26, spec.style === 'lacquer' ? SERIF_ZH : SANS_ZH, 330)
    x.globalAlpha = 0.85
    x.fillText(spec.tagline, after + 24, 88)
    x.globalAlpha = 1
  }
  // On the right: the phone number and the address.
  x.textAlign = 'right'
  x.fillStyle = sub
  x.font = `700 26px ${LATIN}`
  x.fillText(`電話 ${d.phone}`, W - 34, 48)
  x.font = `600 22px ${SANS_ZH}`
  x.globalAlpha = 0.8
  x.fillText(`渣甸坊${d.number} ${d.floor}`, W - 34, 86)
  x.globalAlpha = 1
  const t = tex(c)
  t.anisotropy = 8
  return t
}

/** A soft round dot used for distant lights. */
export function dot(): THREE.Texture {
  const [c, x] = canvas(64, 64)
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.25, 'rgba(255,255,255,0.8)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  x.fillStyle = g
  x.fillRect(0, 0, 64, 64)
  return tex(c)
}

/** A text panel for the taxi meter. Redrawn when the fare changes. */
export function meter(): { texture: THREE.CanvasTexture; draw: (fare: number) => void } {
  const [c, x] = canvas(256, 96)
  const texture = tex(c)
  let last = -1
  const draw = (fare: number) => {
    const shown = Math.floor(fare * 10)
    if (shown === last) return
    last = shown
    x.fillStyle = '#050505'
    x.fillRect(0, 0, 256, 96)
    x.font = '600 56px ui-monospace, Menlo, monospace'
    x.textAlign = 'right'
    x.textBaseline = 'middle'
    x.shadowColor = '#ff3b30'
    x.shadowBlur = 14
    x.fillStyle = '#ff4b3e'
    x.fillText((shown / 10).toFixed(1), 240, 52)
    x.font = '600 18px ui-monospace, Menlo, monospace'
    x.textAlign = 'left'
    x.fillText('$', 14, 30)
    texture.needsUpdate = true
  }
  draw(24)
  return { texture, draw }
}

/**
 * Curtain-wall office glass, 4 bays by 8 floors tiling at 6 m by 24 m: dark glass with mullions
 * and floor spandrels. Whole office floors are lit or dark together, the way towers look at night.
 */
export function officeFacade(seed: number, tint: string, litFloors = 0.45): { map: THREE.Texture; glow: THREE.Texture } {
  const r = rng(seed)
  const W = 512
  const H = 1024
  const [c, x] = canvas(W, H)
  const [g, y] = canvas(W, H)
  const rh = H / 8
  y.fillStyle = '#000'
  y.fillRect(0, 0, W, H)
  for (let row = 0; row < 8; row++) {
    const top = row * rh
    const grad = x.createLinearGradient(0, top, W, top + rh)
    grad.addColorStop(0, tint)
    grad.addColorStop(1, '#0b1118')
    x.fillStyle = grad
    x.fillRect(0, top, W, rh)
    // spandrel panel between floors
    x.fillStyle = '#5d6670'
    x.fillRect(0, top + rh * 0.78, W, rh * 0.22)
    const lit = r() < litFloors
    if (lit) {
      const cool = r() < 0.7
      // Ceiling lights in a lit office floor: a bright band with a few dark gaps.
      for (let b = 0; b < 16; b++) {
        if (r() < 0.15) continue
        y.fillStyle = cool ? '#dceaff' : '#ffe6bd'
        y.globalAlpha = 0.55 + r() * 0.35
        y.fillRect(b * 32, top + 4, 32, rh * 0.74)
      }
      y.globalAlpha = 1
    }
  }
  x.fillStyle = '#8d959e'
  for (let m = 0; m <= 16; m++) x.fillRect(m * 32 - 2, 0, 4, H)
  y.fillStyle = '#000'
  for (let m = 0; m <= 16; m++) y.fillRect(m * 32 - 2, 0, 4, H)
  for (let row = 0; row < 8; row++) y.fillRect(0, row * rh + rh * 0.78, W, rh * 0.22)
  const map = tex(c)
  const glow = tex(g)
  map.wrapS = map.wrapT = glow.wrapS = glow.wrapT = THREE.RepeatWrapping
  map.anisotropy = glow.anisotropy = 8
  return { map, glow }
}

/**
 * An older tenement block (tong lau): pastel paint, smaller barred windows, laundry poles.
 * Tiles at 6 m by 24 m like the others.
 */
export function tenementFacade(seed: number, paint: string): { map: THREE.Texture; glow: THREE.Texture } {
  const r = rng(seed)
  const W = 512
  const H = 1024
  const [c, x] = canvas(W, H)
  const [g, y] = canvas(W, H)
  x.fillStyle = paint
  x.fillRect(0, 0, W, H)
  for (let i = 0; i < 120; i++) {
    x.fillStyle = `rgba(30,25,20,${0.06 + r() * 0.12})`
    x.fillRect(r() * W, r() * H, 3 + r() * 8, 40 + r() * 260)
  }
  y.fillStyle = '#000'
  y.fillRect(0, 0, W, H)
  const cw = W / 4
  const rh = H / 8
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 4; col++) {
      const wx = col * cw + cw * 0.22
      const wy = row * rh + rh * 0.26
      const ww = cw * 0.56
      const wh = rh * 0.46
      const on = r() < 0.38
      x.fillStyle = on ? '#3d3122' : '#14181e'
      x.fillRect(wx, wy, ww, wh)
      if (on) {
        y.fillStyle = WARM[Math.floor(r() * WARM.length)]!
        y.globalAlpha = 0.5 + r() * 0.4
        y.fillRect(wx, wy, ww, wh)
        y.globalAlpha = 1
      }
      // Window grille.
      x.strokeStyle = 'rgba(40,40,40,0.9)'
      y.strokeStyle = '#000'
      x.lineWidth = y.lineWidth = 2
      for (let b = 1; b < 5; b++) {
        for (const ctx of [x, y]) {
          ctx.beginPath()
          ctx.moveTo(wx + (ww * b) / 5, wy)
          ctx.lineTo(wx + (ww * b) / 5, wy + wh)
          ctx.stroke()
        }
      }
      // Laundry pole with clothes.
      if (r() < 0.3) {
        x.fillStyle = '#777'
        x.fillRect(wx - 6, wy + wh + 6, ww + 12, 2)
        for (let k = 0; k < 5; k++) {
          x.fillStyle = ['#c9483f', '#3d6fb0', '#e0d7c2', '#6a9a5b', '#d1a03a'][Math.floor(r() * 5)]!
          x.fillRect(wx + r() * ww, wy + wh + 8, 6 + r() * 8, 12 + r() * 14)
        }
      }
    }
  }
  const map = tex(c)
  const glow = tex(g)
  map.wrapS = map.wrapT = glow.wrapS = glow.wrapT = THREE.RepeatWrapping
  map.anisotropy = glow.anisotropy = 8
  return { map, glow }
}

/**
 * Ground-floor shopfronts, tiling at 12 m by 4.5 m: three units, each either lit (a glowing
 * interior and a sign band) or shuttered for the night.
 */
export function shopfronts(seed: number): { map: THREE.Texture; glow: THREE.Texture } {
  const r = rng(seed)
  const W = 1024
  const H = 384
  const [c, x] = canvas(W, H)
  const [g, y] = canvas(W, H)
  x.fillStyle = '#26282c'
  x.fillRect(0, 0, W, H)
  y.fillStyle = '#000'
  y.fillRect(0, 0, W, H)
  const hues = ['#ffcf8a', '#ffe9c4', '#ff9fb0', '#9fe4ff', '#c8ff9f', '#fff6e0']
  for (let u = 0; u < 6; u++) {
    const ux = u * (W / 6) + 8
    const uw = W / 6 - 16
    // sign band
    const signHue = ['#ff4d6d', '#4fe3ff', '#ffcf3d', '#7cff8f', '#b78cff', '#ff7a3d'][Math.floor(r() * 6)]!
    x.fillStyle = '#111'
    x.fillRect(ux, 20, uw, 70)
    if (r() < 0.7) {
      y.fillStyle = signHue
      for (let k = 0; k < 2 + Math.floor(r() * 3); k++) y.fillRect(ux + 14 + k * 40, 34, 30, 42)
      x.fillStyle = signHue
      for (let k = 0; k < 2 + Math.floor(r() * 3); k++) x.fillRect(ux + 14 + k * 40, 34, 30, 42)
    }
    if (r() < 0.62) {
      // Open shop: bright interior with shelves and goods.
      const hue = hues[Math.floor(r() * hues.length)]!
      x.fillStyle = '#5a5045'
      x.fillRect(ux, 110, uw, H - 120)
      y.fillStyle = hue
      y.fillRect(ux, 110, uw, H - 120)
      y.fillStyle = 'rgba(0,0,0,0.45)'
      for (let s = 0; s < 4; s++) y.fillRect(ux + 6, 150 + s * 55, uw - 12, 6)
      for (let p = 0; p < 24; p++) {
        y.fillStyle = `rgba(0,0,0,${0.2 + r() * 0.4})`
        y.fillRect(ux + 8 + r() * (uw - 24), 120 + Math.floor(r() * 4) * 55, 8 + r() * 16, 26)
      }
      // a person at the counter
      if (r() < 0.4) {
        y.fillStyle = 'rgba(0,0,0,0.75)'
        y.fillRect(ux + uw * (0.3 + r() * 0.4), 200, 22, 140)
      }
    } else {
      // Rolling shutter.
      x.fillStyle = '#4a4d52'
      x.fillRect(ux, 110, uw, H - 120)
      x.fillStyle = 'rgba(0,0,0,0.35)'
      for (let s = 110; s < H - 10; s += 8) x.fillRect(ux, s, uw, 2)
      // graffiti-free, but the odd poster
      if (r() < 0.4) {
        x.fillStyle = ['#d8c9a8', '#c94a4a', '#3d6fb0'][Math.floor(r() * 3)]!
        x.fillRect(ux + 20 + r() * (uw - 80), 160 + r() * 120, 40, 56)
      }
    }
    // pillar
    x.fillStyle = '#1a1b1e'
    x.fillRect(u * (W / 6) - 8, 0, 16, H)
  }
  const map = tex(c)
  const glow = tex(g)
  map.wrapS = map.wrapT = glow.wrapS = glow.wrapT = THREE.RepeatWrapping
  map.anisotropy = glow.anisotropy = 8
  return { map, glow }
}

/** Four made-up LED billboard ads stacked in one texture; the billboard flips between them. */
export function billboards(): THREE.CanvasTexture {
  const W = 512
  const H = 1024
  const [c, x] = canvas(W, H)
  const ads: Array<[string, string, string, string]> = [
    ['#ff3d7a', '#3b0a5e', '夜市', 'NIGHT MARKET'],
    ['#00c2ff', '#002a5c', '新品', 'NEW SEASON'],
    ['#ffb400', '#5c1a00', '演唱會', 'LIVE TONIGHT'],
    ['#3dffb0', '#003a3a', '美食節', 'FOOD FESTIVAL'],
  ]
  ads.forEach(([a, b, zh, en], i) => {
    const top = i * (H / 4)
    const grad = x.createLinearGradient(0, top, W, top + H / 4)
    grad.addColorStop(0, b)
    grad.addColorStop(1, a)
    x.fillStyle = grad
    x.fillRect(0, top, W, H / 4)
    x.fillStyle = 'rgba(255,255,255,0.12)'
    for (let k = 0; k < 6; k++) {
      x.beginPath()
      x.arc(60 + k * 90, top + 200, 30 + k * 6, 0, Math.PI * 2)
      x.fill()
    }
    x.textAlign = 'center'
    x.fillStyle = '#ffffff'
    x.font = '700 96px "PingFang HK", "Noto Sans TC", sans-serif'
    x.fillText(zh, W / 2, top + 120)
    x.font = '700 40px "Helvetica Neue", sans-serif'
    x.fillText(en, W / 2, top + 190)
  })
  const t = tex(c)
  t.wrapT = THREE.RepeatWrapping
  t.repeat.set(1, 0.25)
  return t
}

/** Flat roof: weathered concrete with stains, tiling every 8 m. */
export function roof(seed: number): THREE.Texture {
  const r = rng(seed)
  const [c, x] = canvas(256, 256)
  x.fillStyle = '#4a4946'
  x.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 60; i++) {
    x.fillStyle = `rgba(0,0,0,${0.05 + r() * 0.15})`
    x.beginPath()
    x.arc(r() * 256, r() * 256, 6 + r() * 30, 0, Math.PI * 2)
    x.fill()
  }
  const t = tex(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

// ---- relief ----------------------------------------------------------------------------------------

/**
 * A normal map from a canvas, treating brightness as height: dark grout, window recesses and
 * paving joints sink, light tiles, frames and sills stand proud. Lighting then picks out the
 * relief, so flat surfaces read as having depth at no geometry cost.
 */
function normalFrom(src: HTMLCanvasElement, strength: number): THREE.CanvasTexture {
  const w = src.width
  const h = src.height
  const read = src.getContext('2d')!.getImageData(0, 0, w, h).data
  const height = new Float32Array(w * h)
  for (let i = 0; i < w * h; i++) height[i] = (read[i * 4]! * 0.3 + read[i * 4 + 1]! * 0.59 + read[i * 4 + 2]! * 0.11) / 255
  const [c, x] = canvas(w, h)
  const out = x.createImageData(w, h)
  const at = (px: number, py: number) => height[((py + h) % h) * w + ((px + w) % w)]!
  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      const dx = (at(px + 1, py) - at(px - 1, py)) * strength
      const dy = (at(px, py + 1) - at(px, py - 1)) * strength
      const len = Math.hypot(dx, dy, 1)
      const o = (py * w + px) * 4
      out.data[o] = ((-dx / len) * 0.5 + 0.5) * 255
      out.data[o + 1] = ((dy / len) * 0.5 + 0.5) * 255
      out.data[o + 2] = ((1 / len) * 0.5 + 0.5) * 255
      out.data[o + 3] = 255
    }
  }
  x.putImageData(out, 0, 0)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.NoColorSpace
  t.anisotropy = 4
  return t
}

const reliefCache = new WeakMap<object, THREE.CanvasTexture>()

/** A normal map matching `map` (same image, repeat, offset and wrapping). Shared per image. */
export function relief(map: THREE.Texture, strength = 2.5): THREE.Texture {
  const img = map.image as HTMLCanvasElement
  let base = reliefCache.get(img)
  if (!base) {
    base = normalFrom(img, strength)
    reliefCache.set(img, base)
  }
  const t = base.clone()
  t.wrapS = map.wrapS
  t.wrapT = map.wrapT
  t.repeat.copy(map.repeat)
  t.offset.copy(map.offset)
  t.needsUpdate = true
  return t
}

/**
 * Give every textured surface in a scene relief from its own texture, except lettering (signs,
 * menus, billboards: anything whose colour map is also its glow) and materials that opt out
 * with `userData.flat`.
 */
export function addRelief(root: THREE.Object3D, scale = 0.8): void {
  const done = new Set<THREE.Material>()
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    for (const m of mats) {
      const mat = m as THREE.MeshStandardMaterial
      if (done.has(mat) || !mat.isMeshStandardMaterial || !mat.map || mat.normalMap || mat.userData.flat) continue
      if (mat.emissiveMap && mat.emissiveMap.image === mat.map.image) continue
      if (!(mat.map.image instanceof HTMLCanvasElement)) continue
      done.add(mat)
      mat.normalMap = relief(mat.map)
      mat.normalScale.set(scale, scale)
      mat.needsUpdate = true
    }
  })
}
