import * as THREE from 'three'
import { PLAYLIST } from './radio'

/*
 * The taxi's radio, projected onto the inside of your window as a hologram: the whole "Ending
 * Song" playlist, the song playing picked out with its progress, and prev / play / next.
 *
 * The page is drawn on a 2D canvas (cyan light on black) and laid on the glass with additive
 * blending, so the night outside shows through it. A shader makes it read as projected light:
 * faint scanlines, a slow bright band sweeping down, a little colour fringing, a shimmer, and a
 * power-on that opens from a line across the middle. Clicks on the glass come back as actions.
 */

export type HoloAction =
  | { kind: 'track'; index: number }
  | { kind: 'prev' }
  | { kind: 'toggle' }
  | { kind: 'next' }
  | { kind: 'volume'; value: number }

export interface HoloState {
  index: number
  playing: boolean
  /** 0..1 through the song playing. */
  progress: number
  /** Seconds into the song playing. */
  seconds: number
  /** The music's volume setting, 0..1. */
  volume: number
}

const W = 640
const H = 768
/** The pane's size on the glass, in metres. */
export const HOLO_SIZE = { w: (0.255 * W) / H, h: 0.255 }

const CYAN = '#a6f4ff'
const DIM = 'rgba(166, 244, 255, 0.5)'
const FAINT = 'rgba(166, 244, 255, 0.16)'
const FONT = '"Helvetica Neue", "PingFang HK", Arial, sans-serif'

const HEAD = 268 // the list starts below here
const ROW = 40
const LIST_X = 48
const LIST_W = W - 96
/** The row of controls under the header: buttons on the left, then the volume slider, whose track
 *  runs from VOL_X0 to VOL_X1. */
const CTRL_Y = 222
const VOL_X0 = 290
const VOL_X1 = W - 48
const VOL_Y = CTRL_Y

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const fragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uTime;
  uniform float uPower;
  varying vec2 vUv;

  float hash(float n) { return fract(sin(n) * 43758.5453); }

  void main() {
    vec2 uv = vUv;
    // Powering on: a bright line across the middle opens out to the full pane.
    float open = clamp(uPower * 1.25, 0.0, 1.0);
    float half_ = 0.5 * open * open + 0.004;
    float inside = 1.0 - smoothstep(half_ - 0.004, half_, abs(uv.y - 0.5));
    if (inside <= 0.0) discard;
    float line = smoothstep(0.02, 0.0, abs(uv.y - 0.5)) * (1.0 - open) * 2.0;

    // A slight sideways jitter now and then, as projections do.
    float glitch = step(0.985, hash(floor(uTime * 12.0))) * (hash(floor(uv.y * 40.0) + floor(uTime * 12.0)) - 0.5) * 0.01;
    uv.x += glitch;

    // Colour fringing: red a hair one way, blue the other.
    float ca = 0.0016;
    vec3 c;
    c.r = texture2D(uMap, uv + vec2(ca, 0.0)).r;
    c.g = texture2D(uMap, uv).g;
    c.b = texture2D(uMap, uv - vec2(ca, 0.0)).b;

    // Scanlines, a slow band of brighter light sweeping down, and a faint shimmer.
    float scan = 0.78 + 0.22 * sin(uv.y * ${(H / 2).toFixed(1)} * 6.2832);
    float band = smoothstep(0.12, 0.0, abs(fract(uTime * 0.11) * 1.4 - 0.2 - (1.0 - uv.y)));
    float shimmer = 0.94 + 0.06 * hash(floor(uTime * 24.0));
    // The edges of the projection fall away softly.
    float edge = smoothstep(0.0, 0.025, uv.x) * smoothstep(1.0, 0.975, uv.x) * smoothstep(0.0, 0.03, uv.y) * smoothstep(1.0, 0.97, uv.y);

    vec3 col = c * scan * shimmer * (1.0 + band * 0.25) * edge;
    // A faint wash of light over the whole pane, so it reads as a surface of light.
    col += vec3(0.05, 0.16, 0.2) * 0.12 * edge * (0.8 + band);
    col += vec3(0.6, 0.95, 1.0) * line;
    // Light, not paint: kept well under white so it stays a cyan glow on the glass.
    col *= vec3(0.55, 0.9, 1.0);
    gl_FragColor = vec4(col * inside * min(1.0, uPower * 3.0), 1.0);
  }
`

const backingShader = /* glsl */ `
  uniform float uPower;
  varying vec2 vUv;
  void main() {
    float open = clamp(uPower * 1.25, 0.0, 1.0);
    float inside = 1.0 - smoothstep(0.5 * open * open, 0.5 * open * open + 0.01, abs(vUv.y - 0.5));
    // Soft-edged, darkest in the middle.
    vec2 e = min(vUv, 1.0 - vUv);
    float soft = smoothstep(0.0, 0.07, e.x) * smoothstep(0.0, 0.07, e.y);
    gl_FragColor = vec4(0.01, 0.035, 0.055, 0.62 * soft * inside * uPower);
  }
`

/** "3:41" from seconds. */
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

export class Hologram {
  readonly mesh: THREE.Mesh
  /** What a click on the glass asks for. */
  onAction: (a: HoloAction) => void = () => {}
  private readonly canvas = document.createElement('canvas')
  private readonly g: CanvasRenderingContext2D
  private readonly tex: THREE.CanvasTexture
  private readonly mat: THREE.ShaderMaterial
  private readonly backing: THREE.Mesh
  private cover: HTMLCanvasElement | null = null
  private state: HoloState = { index: 0, playing: false, progress: 0, seconds: 0, volume: 0.75 }
  /** Dragging the volume slider. */
  private sliding = false
  private hover: string | null = null
  private power = 0
  private lastDraw = -1
  private dirty = true
  private readonly buttons: Array<{ id: string; x: number; y: number; r: number }> = [
    { id: 'prev', x: 72, y: CTRL_Y, r: 25 },
    { id: 'toggle', x: 138, y: CTRL_Y, r: 31 },
    { id: 'next', x: 204, y: CTRL_Y, r: 25 },
  ]

  constructor() {
    this.canvas.width = W
    this.canvas.height = H
    const g = this.canvas.getContext('2d')
    if (!g) throw new Error('2D canvas unavailable')
    this.g = g
    this.tex = new THREE.CanvasTexture(this.canvas)
    this.tex.colorSpace = THREE.SRGBColorSpace
    this.tex.anisotropy = 8
    // The canvas is see-through between the lines: weight its colour by its coverage on upload, or
    // the faintest fills would come out at full brightness.
    this.tex.premultiplyAlpha = true
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: this.tex }, uTime: { value: 0 }, uPower: { value: 0 } },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    })
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(HOLO_SIZE.w, HOLO_SIZE.h), this.mat)
    this.mesh.renderOrder = 4
    this.mesh.frustumCulled = false
    this.mesh.visible = false

    // A smoked film behind the light, so the songs stay readable against the lit skyline.
    this.backing = new THREE.Mesh(
      new THREE.PlaneGeometry(HOLO_SIZE.w * 1.04, HOLO_SIZE.h * 1.05),
      new THREE.ShaderMaterial({
        uniforms: { uPower: this.mat.uniforms.uPower! },
        vertexShader,
        fragmentShader: backingShader,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    )
    this.backing.position.z = -0.002
    this.backing.renderOrder = 3.5
    this.backing.frustumCulled = false
    this.mesh.add(this.backing)

    // The cover, turned into the hologram's light: its brightness, in cyan.
    const img = new Image()
    img.onload = () => {
      const c = document.createElement('canvas')
      c.width = c.height = 160
      const x = c.getContext('2d')!
      const s = Math.min(img.width, img.height)
      x.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 160, 160)
      const d = x.getImageData(0, 0, 160, 160)
      for (let i = 0; i < d.data.length; i += 4) {
        // Light where the drawing is light; its dark lines become gaps in the projection.
        const l = (0.3 * d.data[i]! + 0.59 * d.data[i + 1]! + 0.11 * d.data[i + 2]!) / 255
        const k = 0.25 + 0.75 * l
        d.data[i] = 120 * k
        d.data[i + 1] = 225 * k
        d.data[i + 2] = 255 * k
      }
      x.putImageData(d, 0, 0)
      this.cover = c
      this.dirty = true
    }
    img.src = PLAYLIST.cover
  }

  /** Per frame: what's playing, whether the projector is on, and the time (for its flicker). */
  update(state: HoloState, on: boolean, time: number, dt: number): void {
    this.power = THREE.MathUtils.clamp(this.power + (on ? dt / 0.9 : -dt / 0.35), 0, 1)
    this.mesh.visible = this.power > 0
    this.mat.uniforms.uPower!.value = this.power
    // It pops up: a little small to start, overshooting its size a touch, then settling.
    const k = Math.min(1, this.power * 1.25)
    const back = 1 + 2.4 * Math.pow(k - 1, 3) + 1.4 * Math.pow(k - 1, 2)
    this.mesh.scale.setScalar(on ? 0.9 + 0.1 * back : 1)
    this.mat.uniforms.uTime!.value = time
    if (!this.mesh.visible) return
    if (state.index !== this.state.index || state.playing !== this.state.playing || state.volume !== this.state.volume) this.dirty = true
    this.state = state
    // Redraw for the progress and the level bars, about ten times a second.
    if (this.dirty || time - this.lastDraw > 0.1 || time < this.lastDraw) {
      this.draw(time)
      this.lastDraw = time
      this.dirty = false
    }
  }

  /** What's under a point on the pane (uv from a raycast), or null. */
  private at(uv: THREE.Vector2): string | null {
    const x = uv.x * W
    const y = (1 - uv.y) * H
    for (const b of this.buttons) if (Math.hypot(x - b.x, y - b.y) < b.r + 6) return b.id
    if (x > VOL_X0 - 40 && x < VOL_X1 + 16 && Math.abs(y - VOL_Y) < 20) return 'volume'
    const row = Math.floor((y - HEAD) / ROW)
    if (x > LIST_X - 10 && x < LIST_X + LIST_W + 10 && row >= 0 && row < PLAYLIST.tracks.length) return `track:${row}`
    return null
  }

  /** The pointer over the pane (or off it, with null); returns whether it's over something. */
  point(uv: THREE.Vector2 | null): boolean {
    const id = uv && this.power > 0.9 ? this.at(uv) : null
    if (id !== this.hover) {
      this.hover = id
      this.dirty = true
    }
    return id !== null
  }

  /** The volume for a point on the slider. */
  private volumeAt(uv: THREE.Vector2): number {
    return THREE.MathUtils.clamp((uv.x * W - VOL_X0) / (VOL_X1 - VOL_X0), 0, 1)
  }

  /** Pointer down at uv: starts dragging the volume slider if it's there; returns whether it did. */
  press(uv: THREE.Vector2): boolean {
    if (this.power < 0.9 || this.at(uv) !== 'volume') return false
    this.sliding = true
    this.onAction({ kind: 'volume', value: this.volumeAt(uv) })
    return true
  }

  /** Pointer moved while pressed: the slider follows along the pane. */
  drag(uv: THREE.Vector2 | null): void {
    if (this.sliding && uv) this.onAction({ kind: 'volume', value: this.volumeAt(uv) })
  }

  get dragging(): boolean {
    return this.sliding
  }

  release(): void {
    this.sliding = false
  }

  /** A click at uv on the pane; returns whether it did something. */
  click(uv: THREE.Vector2): boolean {
    if (this.power < 0.9) return false
    const id = this.at(uv)
    if (!id) return false
    if (id === 'volume') this.onAction({ kind: 'volume', value: this.volumeAt(uv) })
    else if (id.startsWith('track:')) this.onAction({ kind: 'track', index: Number(id.slice(6)) })
    else this.onAction({ kind: id as 'prev' | 'toggle' | 'next' })
    this.dirty = true
    return true
  }

  private draw(time: number) {
    const g = this.g
    const { index, playing, progress, seconds } = this.state
    g.clearRect(0, 0, W, H)
    g.textBaseline = 'alphabetic'
    g.lineCap = 'round'
    g.lineJoin = 'round'

    // Corner brackets, as the titles have.
    g.strokeStyle = CYAN
    g.lineWidth = 3
    const k = 34
    const m = 14
    for (const [x, y, sx, sy] of [
      [m, m, 1, 1],
      [W - m, m, -1, 1],
      [m, H - m, 1, -1],
      [W - m, H - m, -1, -1],
    ] as const) {
      g.beginPath()
      g.moveTo(x, y + sy * k)
      g.lineTo(x, y)
      g.lineTo(x + sx * k, y)
      g.stroke()
    }

    // The header: cover, name, and what's playing, with the controls.
    if (this.cover) g.drawImage(this.cover, 44, 44, 136, 136)
    g.strokeStyle = DIM
    g.lineWidth = 2
    g.strokeRect(44, 44, 136, 136)

    const TX = 206
    const total = PLAYLIST.tracks.reduce((a, t) => a + t.length, 0)
    g.fillStyle = DIM
    g.font = `500 17px ${FONT}`
    g.letterSpacing = '5px'
    g.fillText('PLAYLIST', TX + 1, 72)
    g.letterSpacing = '0px'
    g.fillStyle = CYAN
    g.font = `700 42px ${FONT}`
    g.fillText(PLAYLIST.name, TX, 118)
    g.fillStyle = DIM
    g.font = `400 20px ${FONT}`
    g.fillText(`${PLAYLIST.tracks.length} songs · ${Math.round(total / 60)} min`, TX + 1, 150)
    const now = PLAYLIST.tracks[index]!
    g.fillStyle = CYAN
    g.font = `400 20px ${FONT}`
    g.fillText(`${playing ? 'Now playing' : 'Paused'} · ${clock(seconds)} / ${clock(now.length)}`, TX + 1, 178)

    for (const b of this.buttons) {
      const lit = this.hover === b.id
      g.strokeStyle = lit ? CYAN : DIM
      g.fillStyle = lit ? 'rgba(166, 244, 255, 0.1)' : 'rgba(166, 244, 255, 0)'
      g.lineWidth = 2
      g.beginPath()
      g.arc(b.x, b.y, b.r, 0, Math.PI * 2)
      g.fill()
      g.stroke()
      g.fillStyle = CYAN
      g.strokeStyle = CYAN
      g.lineWidth = 3.5
      const { x, y } = b
      if (b.id === 'toggle') {
        if (playing) {
          g.beginPath()
          g.moveTo(x - 7, y - 12)
          g.lineTo(x - 7, y + 12)
          g.moveTo(x + 7, y - 12)
          g.lineTo(x + 7, y + 12)
          g.stroke()
        } else {
          g.beginPath()
          g.moveTo(x - 8, y - 14)
          g.lineTo(x + 14, y)
          g.lineTo(x - 8, y + 14)
          g.closePath()
          g.fill()
        }
      } else {
        const s = b.id === 'next' ? 1 : -1
        g.beginPath()
        g.moveTo(x - s * 9, y - 11)
        g.lineTo(x + s * 6, y)
        g.lineTo(x - s * 9, y + 11)
        g.closePath()
        g.fill()
        g.beginPath()
        g.moveTo(x + s * 10, y - 11)
        g.lineTo(x + s * 10, y + 11)
        g.stroke()
      }
    }

    // Volume: a speaker, and a slider with a knob, lit while you point at or drag it.
    {
      const lit = this.hover === 'volume' || this.sliding
      const v = this.state.volume
      const sx = VOL_X0 - 26
      g.fillStyle = lit ? CYAN : DIM
      g.strokeStyle = lit ? CYAN : DIM
      g.lineWidth = 2.5
      g.beginPath()
      g.moveTo(sx - 9, VOL_Y - 5)
      g.lineTo(sx - 4, VOL_Y - 5)
      g.lineTo(sx + 3, VOL_Y - 11)
      g.lineTo(sx + 3, VOL_Y + 11)
      g.lineTo(sx - 4, VOL_Y + 5)
      g.lineTo(sx - 9, VOL_Y + 5)
      g.closePath()
      g.fill()
      for (let i = 1; i <= 2; i++) {
        if (v < i * 0.34) break
        g.beginPath()
        g.arc(sx + 4, VOL_Y, 6 + i * 5, -0.8, 0.8)
        g.stroke()
      }
      if (v === 0) {
        g.beginPath()
        g.moveTo(sx + 9, VOL_Y - 6)
        g.lineTo(sx + 19, VOL_Y + 6)
        g.moveTo(sx + 19, VOL_Y - 6)
        g.lineTo(sx + 9, VOL_Y + 6)
        g.stroke()
      }
      const kx = VOL_X0 + (VOL_X1 - VOL_X0) * v
      g.fillStyle = FAINT
      g.fillRect(VOL_X0, VOL_Y - 2, VOL_X1 - VOL_X0, 4)
      g.fillStyle = CYAN
      g.fillRect(VOL_X0, VOL_Y - 2, kx - VOL_X0, 4)
      g.beginPath()
      g.arc(kx, VOL_Y, lit ? 10 : 8, 0, Math.PI * 2)
      g.fill()
    }

    g.strokeStyle = FAINT
    g.lineWidth = 2
    g.beginPath()
    g.moveTo(LIST_X, HEAD - 8)
    g.lineTo(LIST_X + LIST_W, HEAD - 8)
    g.stroke()

    // The list: every song, the one playing lit, with its progress along the foot of its row.
    PLAYLIST.tracks.forEach((t, i) => {
      const y = HEAD + i * ROW
      const current = i === index
      const hovered = this.hover === `track:${i}`
      if (current || hovered) {
        g.fillStyle = current ? 'rgba(166, 244, 255, 0.07)' : 'rgba(166, 244, 255, 0.04)'
        g.fillRect(LIST_X - 10, y + 2, LIST_W + 20, ROW - 4)
      }
      const base = y + 27
      if (current && playing) {
        // Three level bars in place of the number.
        g.fillStyle = CYAN
        for (let j = 0; j < 3; j++) {
          const h = 6 + 14 * (0.5 + 0.5 * Math.sin(time * (7 + j * 2.3) + j * 1.7))
          g.fillRect(LIST_X + 4 + j * 8, base - h + 1, 5, h)
        }
      } else {
        g.fillStyle = current ? CYAN : DIM
        g.font = `400 20px ${FONT}`
        g.textAlign = 'right'
        g.fillText(String(i + 1).padStart(2, '0'), LIST_X + 28, base)
        g.textAlign = 'left'
      }
      g.fillStyle = current || hovered ? CYAN : 'rgba(166, 244, 255, 0.82)'
      g.font = `${current ? 600 : 500} 23px ${FONT}`
      g.fillText(t.title, LIST_X + 52, base)
      const tw = g.measureText(t.title).width
      g.fillStyle = DIM
      g.font = `400 19px ${FONT}`
      g.fillText(`  —  ${t.artist}`, LIST_X + 52 + tw, base)
      g.textAlign = 'right'
      g.fillText(clock(t.length), LIST_X + LIST_W, base)
      g.textAlign = 'left'
      if (current) {
        g.fillStyle = FAINT
        g.fillRect(LIST_X - 10, y + ROW - 4, LIST_W + 20, 2)
        g.fillStyle = CYAN
        g.fillRect(LIST_X - 10, y + ROW - 4, (LIST_W + 20) * progress, 2)
      }
    })
    this.tex.needsUpdate = true
  }
}
