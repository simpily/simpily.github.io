import { smooth, span } from './beats'
import { DOORS_T, LOOKED_T } from './director'
import { events, type CarPass } from './events'
import { Radio, volumeGain } from './radio'

/*
 * The night's sound. Recorded loops and one-shots (public/audio), plus layers made here in Web
 * Audio, all mixed by where you are on the walk (t):
 *
 * - the platform: a low station hum; rain far overhead, muffled; the last train pulling out
 * - up the stairs, the rain opens up; on the street, the city's low hum, and a tram going by while
 *   you look around
 * - in the taxi: rain drumming on the roof, the road's rumble and the engine, and the radio
 *   playing the "Ending Song" playlist (radio.ts) on the bridge, once its title has closed
 * - at the summit: wind, and birds once the sun is coming up
 *
 * Footsteps are recorded steps on concrete, shaped for where you walk: echoing underground,
 * splashing on the wet street, dry on the summit's stone. Made here, as one-off sounds: the MTR door
 * chime, the crossing signal (slow ticks while you wait,
 * the rapid clatter while you cross), the taxi door's hinge and thunk, and on the bridge the
 * cars going by your window and the airliner's rumble.
 *
 * Browsers only allow sound after a click, tap or key, so the mix starts on the first one.
 */

const FILES = {
  rain: 'audio/rain.mp3',
  roof: 'audio/car-roof-rain.mp3',
  wind: 'audio/wind.mp3',
  train: 'audio/train-leaving.mp3',
  tram: 'audio/tram.mp3',
  doorbell: 'audio/doorbell.mp3',
  /** Eleven recorded steps on concrete, one every half second (see footstep()). */
  steps: 'audio/footsteps.m4a',
  /** The chime earbuds make as noise cancelling comes on: played as the music starts. */
  anc: 'audio/noise-control-on.mp3',
} as const
type FileKey = keyof typeof FILES

/** Where things happen on the walk. */
const AT = {
  surfaced: [0.135, 0.163], // up the stairs: the rain opens up
  tram: 0.176, // the tram passes as you glance down the road
  intoTaxi: [0.6, 0.625],
  driving: [0.628, 0.65],
  pullUp: [0.858, 0.868],
  outOfTaxi: [0.87, 0.885],
  rail: 0.912,
  /** The crossing: you wait at the kerb, then walk over. */
  crossing: [0.15, 0.31],
  /** The taxi door: opens, then shuts behind you (street, then summit). */
  doorOpen: [0.583, 0.869],
  doorShut: [0.622, 0.887],
  /** The radio: no earlier than the taxi ride (it waits for the bridge's title), off as you pull up. */
  radio: [0.624, 0.857],
}

/** The groups of sound the listener can set the volume of (the music is the radio's own). */
export type MixGroup = 'master' | 'rain' | 'ambience' | 'effects'
const MIX_KEY = 'nw-mix-2'
const MASTER_LEVEL = 0.85

export class Sound {
  /** Volume settings, 0..1 (0.75 leaves a group as mixed), kept between visits. The rain and the
   *  city start lower, so the music and the footsteps come through. */
  readonly mix: Record<MixGroup, number> = { master: 0.75, rain: 0.4, ambience: 0.35, effects: 0.75 }
  /** How far into a shop you are, 0 (out in the lane) to 1 (inside); set by the visit. The rain
   *  drops back and is heard through the glass. */
  indoors = 0
  /** A bus per group: rain (street and roof), ambience (station, city, road, wind, birds, the
   *  train, tram, passing cars and the plane), effects (footsteps, doors, the crossing, chimes). */
  private buses: Partial<Record<Exclude<MixGroup, 'master'>, GainNode>> = {}
  /** The taxi's radio (its controls are on screen while you ride). */
  readonly radio = new Radio()
  /** Set by the page once the bridge's title has come and gone: only then does the radio play. */
  radioCue = false
  /** Whether the music was on last frame, and when the noise-cancelling chime last played. */
  private wasListening = false
  private ancAt = -Infinity
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private buffers: Partial<Record<FileKey, AudioBuffer>> = {}
  private layers: Record<string, GainNode> = {}
  private rainFilter: BiquadFilterNode | null = null
  /** The rain heard muffled (through the station roof, a shop's glass) and in the open: crossfaded. */
  private rainMuffled: GainNode | null = null
  private rainOpen: GainNode | null = null
  private enabledFlag: boolean
  private lastT = -1
  private nextBird = 0
  private dawn = 0
  private noiseBuf: AudioBuffer | null = null
  private echo: AudioNode | null = null
  private nextTick = 0
  private stepDist = 0
  private lastPos: { x: number; y: number; z: number } | null = null

  constructor() {
    let saved: string | null = null
    try {
      saved = localStorage.getItem('nw-sound')
    } catch {
      /* storage unavailable */
    }
    this.enabledFlag = saved !== 'off'
    try {
      const m = JSON.parse(localStorage.getItem(MIX_KEY) ?? '{}') as Partial<Record<MixGroup, unknown>>
      for (const k of Object.keys(this.mix) as MixGroup[]) {
        const v = Number(m[k])
        if (m[k] !== undefined && Number.isFinite(v)) this.mix[k] = Math.min(1, Math.max(0, v))
      }
    } catch {
      /* storage unavailable, or nothing saved */
    }
    events.addEventListener('car-pass', (e) => this.whoosh((e as CustomEvent<CarPass>).detail))
    events.addEventListener('plane', (e) => this.planeRumble((e as CustomEvent<{ duration: number }>).detail.duration))
  }

  get enabled(): boolean {
    return this.enabledFlag
  }

  /** Whether sound is actually playing (enabled, and unlocked by a click or key). */
  get running(): boolean {
    return !!this.ctx && this.ctx.state === 'running' && this.enabledFlag
  }

  setEnabled(on: boolean): void {
    this.enabledFlag = on
    try {
      localStorage.setItem('nw-sound', on ? 'on' : 'off')
    } catch {
      /* storage unavailable */
    }
    if (on) this.unlock()
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.masterLevel(), this.ctx.currentTime, 0.15)
  }

  /** City & wind sits back on the bridge (set by update): 1 elsewhere, 0.5 there. */
  private ambienceScale = 1

  private busLevel(group: Exclude<MixGroup, 'master'>): number {
    return volumeGain(this.mix[group]) * (group === 'ambience' ? this.ambienceScale : 1)
  }

  private masterLevel(): number {
    return this.enabledFlag ? MASTER_LEVEL * volumeGain(this.mix.master) : 0
  }

  /** Set a group's volume (0..1) and remember it. */
  setMix(group: MixGroup, v: number): void {
    this.mix[group] = Math.min(1, Math.max(0, v))
    try {
      localStorage.setItem(MIX_KEY, JSON.stringify(this.mix))
    } catch {
      /* storage unavailable */
    }
    const ctx = this.ctx
    if (!ctx) return
    if (group === 'master') this.master?.gain.setTargetAtTime(this.masterLevel(), ctx.currentTime, 0.04)
    else this.buses[group]?.gain.setTargetAtTime(this.busLevel(group), ctx.currentTime, 0.04)
  }

  /** Start the audio (call from a click, tap or key). */
  unlock(): void {
    if (!this.enabledFlag) return
    if (!this.ctx) this.build()
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume()
  }

  private build() {
    const ctx = new AudioContext()
    this.ctx = ctx
    const master = ctx.createGain()
    this.master = master
    master.gain.value = this.masterLevel()
    // A gentle limiter so overlapping layers never clip.
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -10
    comp.ratio.value = 4
    master.connect(comp).connect(ctx.destination)
    this.radio.connect(ctx, master)
    for (const group of ['rain', 'ambience', 'effects'] as const) {
      const bus = ctx.createGain()
      bus.gain.value = this.busLevel(group)
      bus.connect(master)
      this.buses[group] = bus
    }
    const rainBus = this.buses.rain!
    const ambience = this.buses.ambience!
    const effects = this.buses.effects!

    const layer = (name: string) => {
      const g = ctx.createGain()
      g.gain.value = 0
      g.connect(name === 'rain' || name === 'roof' ? rainBus : ambience)
      this.layers[name] = g
      return g
    }

    // ---- recorded loops ----
    this.rainFilter = ctx.createBiquadFilter()
    this.rainFilter.type = 'lowpass'
    this.rainFilter.frequency.value = 650
    const rainLayer = layer('rain')
    this.rainMuffled = ctx.createGain()
    this.rainOpen = ctx.createGain()
    this.rainOpen.gain.value = 0
    this.rainFilter.connect(this.rainMuffled).connect(rainLayer)
    this.rainOpen.connect(rainLayer)
    layer('roof')
    layer('wind')
    for (const key of Object.keys(FILES) as FileKey[]) {
      fetch(FILES[key])
        .then((r) => r.arrayBuffer())
        .then((b) => ctx.decodeAudioData(b))
        .then((buf) => {
          this.buffers[key] = buf
          if (key === 'rain' || key === 'roof' || key === 'wind') {
            const src = ctx.createBufferSource()
            src.buffer = buf
            src.loop = true
            if (key === 'rain') {
              src.connect(this.rainFilter!)
              src.connect(this.rainOpen!)
            } else src.connect(this.layers[key]!)
            src.start(0, Math.random() * buf.duration)
          }
        })
        .catch(() => {
          /* a missing sound is not worth breaking the page over */
        })
    }

    // ---- made here ----
    const noise = this.noise(ctx)
    this.noiseBuf = noise
    // An echo for underground: a short slap-back off the tiled walls.
    {
      const delay = ctx.createDelay(1)
      delay.delayTime.value = 0.16
      const fb = ctx.createGain()
      fb.gain.value = 0.32
      const tone = ctx.createBiquadFilter()
      tone.type = 'lowpass'
      tone.frequency.value = 2200
      const wet = ctx.createGain()
      wet.gain.value = 0.45
      delay.connect(tone).connect(fb).connect(delay)
      tone.connect(wet).connect(effects)
      this.echo = delay
    }
    // The station: a low hum of fans and lights.
    {
      const lp = ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = 160
      const src = ctx.createBufferSource()
      src.buffer = noise
      src.loop = true
      src.connect(lp).connect(layer('hum'))
      src.start()
      const tone = ctx.createOscillator()
      tone.frequency.value = 100
      const tg = ctx.createGain()
      tg.gain.value = 0.05
      tone.connect(tg).connect(this.layers.hum!)
      tone.start()
    }
    // The city: a far-off wash of traffic.
    {
      const lp = ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = 380
      const src = ctx.createBufferSource()
      src.buffer = noise
      src.loop = true
      src.loopStart = 1
      src.connect(lp).connect(layer('traffic'))
      src.start(0, 1.3)
    }
    // The taxi: the road's rumble, tyre hiss on the wet surface, and the engine.
    {
      const rumble = ctx.createBiquadFilter()
      rumble.type = 'lowpass'
      rumble.frequency.value = 140
      const hiss = ctx.createBiquadFilter()
      hiss.type = 'bandpass'
      hiss.frequency.value = 1400
      hiss.Q.value = 0.6
      const hissGain = ctx.createGain()
      hissGain.gain.value = 0.12
      const src = ctx.createBufferSource()
      src.buffer = noise
      src.loop = true
      const road = layer('road')
      src.connect(rumble).connect(road)
      src.connect(hiss).connect(hissGain).connect(road)
      src.start(0, 2.1)
      const engine = ctx.createOscillator()
      engine.type = 'sawtooth'
      engine.frequency.value = 46
      const elp = ctx.createBiquadFilter()
      elp.type = 'lowpass'
      elp.frequency.value = 110
      const eg = ctx.createGain()
      eg.gain.value = 0.08
      engine.connect(elp).connect(eg).connect(road)
      engine.start()
    }
    layer('birds') // chirps are scheduled into this
  }

  /** Four seconds of white noise, shared by the generated layers. */
  private noise(ctx: AudioContext): AudioBuffer {
    const buf = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    return buf
  }

  private oneShot(key: FileKey, gain: number, group: 'ambience' | 'effects') {
    const ctx = this.ctx
    const buf = this.buffers[key]
    const bus = this.buses[group]
    if (!ctx || !buf || !bus) return
    const src = ctx.createBufferSource()
    src.buffer = buf
    const g = ctx.createGain()
    g.gain.value = gain
    src.connect(g).connect(bus)
    src.start()
  }

  /** A bird: a few quick, falling chirps somewhere off to one side. */
  private bird(ctx: AudioContext) {
    const now = ctx.currentTime
    const pan = ctx.createStereoPanner()
    pan.pan.value = Math.random() * 1.6 - 0.8
    pan.connect(this.layers.birds!)
    const base = 2600 + Math.random() * 1800
    const notes = 1 + Math.floor(Math.random() * 4)
    for (let i = 0; i < notes; i++) {
      const t0 = now + i * (0.11 + Math.random() * 0.06)
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(base * (1.15 + Math.random() * 0.2), t0)
      osc.frequency.exponentialRampToValueAtTime(base * (0.8 + Math.random() * 0.1), t0 + 0.08)
      const g = ctx.createGain()
      g.gain.setValueAtTime(0, t0)
      g.gain.linearRampToValueAtTime(0.18, t0 + 0.01)
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.1)
      osc.connect(g).connect(pan)
      osc.start(t0)
      osc.stop(t0 + 0.12)
    }
  }

  // ---- one-off sounds, made here --------------------------------------------------------------------

  /** A burst of noise through a filter, with a quick attack and an exponential decay. */
  private burst(o: { at?: number; dur: number; gain: number; type: BiquadFilterType; freq: number; q?: number; pan?: number; echo?: boolean }) {
    const ctx = this.ctx
    if (!ctx || !this.master || !this.noiseBuf) return
    const t0 = o.at ?? ctx.currentTime
    const src = ctx.createBufferSource()
    src.buffer = this.noiseBuf
    const f = ctx.createBiquadFilter()
    f.type = o.type
    f.frequency.value = o.freq
    f.Q.value = o.q ?? 0.8
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t0)
    g.gain.exponentialRampToValueAtTime(o.gain, t0 + 0.004)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur)
    const pan = ctx.createStereoPanner()
    pan.pan.value = o.pan ?? 0
    src.connect(f).connect(g).connect(pan).connect(this.buses.effects!)
    if (o.echo && this.echo) pan.connect(this.echo)
    src.start(t0, Math.random() * 3)
    src.stop(t0 + o.dur + 0.05)
  }

  /** A pitched blip: a sine (or other wave) with its own envelope. */
  private tone(o: { at?: number; freq: number; to?: number; dur: number; gain: number; type?: OscillatorType; attack?: number }) {
    const ctx = this.ctx
    if (!ctx || !this.master) return
    const t0 = o.at ?? ctx.currentTime
    const osc = ctx.createOscillator()
    osc.type = o.type ?? 'sine'
    osc.frequency.setValueAtTime(o.freq, t0)
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t0 + o.dur)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t0)
    g.gain.exponentialRampToValueAtTime(o.gain, t0 + (o.attack ?? 0.005))
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur)
    osc.connect(g).connect(this.buses.effects!)
    osc.start(t0)
    osc.stop(t0 + o.dur + 0.05)
  }

  /** The MTR's door chime: two tones, back and forth, before the doors close. */
  doorChime(): void {
    const ctx = this.ctx
    if (!ctx || ctx.state !== 'running') return
    const t0 = ctx.currentTime + 0.05
    const notes = [1318.5, 1046.5, 1318.5, 1046.5, 1318.5, 1046.5]
    notes.forEach((f, i) => {
      this.tone({ at: t0 + i * 0.26, freq: f, dur: 0.42, gain: 0.16, attack: 0.01 })
      this.tone({ at: t0 + i * 0.26, freq: f * 2, dur: 0.2, gain: 0.03, attack: 0.01 })
    })
  }

  /** One footstep on a surface. */
  private footstep(surface: 'tile' | 'wet' | 'stone') {
    const pan = (Math.random() - 0.5) * 0.2
    const pitch = 0.85 + Math.random() * 0.3
    if (this.recordedStep(surface, pan)) return
    // (Until the recording has loaded: made here.)
    if (surface === 'tile') {
      this.burst({ dur: 0.09, gain: 0.32, type: 'bandpass', freq: 900 * pitch, q: 1.2, pan, echo: true })
      this.burst({ dur: 0.05, gain: 0.18, type: 'highpass', freq: 3200, pan, echo: true })
    } else if (surface === 'wet') {
      this.burst({ dur: 0.08, gain: 0.26, type: 'lowpass', freq: 600 * pitch, pan })
      // The splash off the wet pavement.
      this.burst({ at: (this.ctx?.currentTime ?? 0) + 0.015, dur: 0.14, gain: 0.12, type: 'highpass', freq: 2800, pan })
    } else {
      this.burst({ dur: 0.07, gain: 0.26, type: 'bandpass', freq: 650 * pitch, q: 0.9, pan })
      this.burst({ dur: 0.04, gain: 0.08, type: 'highpass', freq: 4000, pan })
    }
  }

  private lastStep = -1

  /**
   * A recorded step: one of the eleven, never the same twice running, a touch higher or lower each
   * time. Underground it rings off the tiles; on the street it's softened and splashes; at the
   * summit it's as recorded. Returns false if the recording hasn't loaded.
   */
  private recordedStep(surface: 'tile' | 'wet' | 'stone', pan: number): boolean {
    const ctx = this.ctx
    const buf = this.buffers.steps
    if (!ctx || !buf || !this.master) return false
    const SLOTS = 11
    let k = Math.floor(Math.random() * SLOTS)
    if (k === this.lastStep) k = (k + 1 + Math.floor(Math.random() * (SLOTS - 1))) % SLOTS
    this.lastStep = k
    const now = ctx.currentTime
    const src = ctx.createBufferSource()
    src.buffer = buf
    src.playbackRate.value = 0.94 + Math.random() * 0.12
    const tone = ctx.createBiquadFilter()
    const g = ctx.createGain()
    const p = ctx.createStereoPanner()
    p.pan.value = pan
    if (surface === 'tile') {
      // Hard soles on the station floor: brighter, and into the echo.
      tone.type = 'highshelf'
      tone.frequency.value = 2500
      tone.gain.value = 3
      g.gain.value = 0.85
    } else if (surface === 'wet') {
      // A wet pavement takes the edge off the heel; the splash is added on top.
      tone.type = 'lowpass'
      tone.frequency.value = 4200
      g.gain.value = 0.8
      this.burst({ at: now + 0.02, dur: 0.14, gain: 0.07, type: 'highpass', freq: 3000, pan })
    } else {
      tone.type = 'lowpass'
      tone.frequency.value = 9000
      g.gain.value = 0.7
    }
    g.gain.value *= 0.85 + Math.random() * 0.3
    src.connect(tone).connect(g).connect(p).connect(this.buses.effects!)
    if (surface === 'tile' && this.echo) p.connect(this.echo)
    src.start(now, k * 0.5 + 0.06, 0.38)
    return true
  }

  /** The train's doors: the air hiss as they start to slide, or the rubber-edged thud as they meet. */
  private trainDoors(shut: boolean) {
    if (!shut) {
      this.burst({ dur: 1.1, gain: 0.05, type: 'bandpass', freq: 3800, q: 0.7, echo: true })
      return
    }
    this.tone({ freq: 95, to: 60, dur: 0.22, gain: 0.32, attack: 0.003 })
    this.burst({ dur: 0.12, gain: 0.2, type: 'lowpass', freq: 520, echo: true })
    this.burst({ dur: 0.05, gain: 0.07, type: 'bandpass', freq: 1800, q: 1.5, echo: true })
  }

  /** The crossing signal's tick: a hollow wooden knock. */
  private crossingTick(gain: number) {
    this.tone({ freq: 1550, to: 1400, dur: 0.05, gain: 0.22 * gain, type: 'triangle', attack: 0.002 })
    this.burst({ dur: 0.03, gain: 0.15 * gain, type: 'bandpass', freq: 2400, q: 6 })
  }

  /** The taxi door: a latch click and a hinge's creak as it opens; a heavy thunk as it shuts. */
  private taxiDoor(shut: boolean) {
    const ctx = this.ctx
    if (!ctx || !this.master) return
    const now = ctx.currentTime
    if (!shut) {
      this.burst({ dur: 0.03, gain: 0.3, type: 'bandpass', freq: 3200, q: 4 })
      // The hinge: a buzzy tone wavering in pitch, heard through a narrow band.
      const osc = ctx.createOscillator()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(170, now + 0.05)
      osc.frequency.linearRampToValueAtTime(210, now + 0.25)
      osc.frequency.linearRampToValueAtTime(150, now + 0.5)
      const bp = ctx.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.value = 950
      bp.Q.value = 4
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, now + 0.05)
      g.gain.exponentialRampToValueAtTime(0.08, now + 0.12)
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.55)
      osc.connect(bp).connect(g).connect(this.buses.effects!)
      osc.start(now + 0.05)
      osc.stop(now + 0.6)
    } else {
      this.tone({ freq: 95, to: 50, dur: 0.28, gain: 0.7, attack: 0.003 })
      this.burst({ dur: 0.12, gain: 0.45, type: 'lowpass', freq: 500 })
      this.burst({ at: now + 0.04, dur: 0.03, gain: 0.25, type: 'bandpass', freq: 2800, q: 4 })
    }
  }

  /** A car going by your window on the bridge: a swell of tyre roar sweeping past. */
  private whoosh(d: CarPass) {
    const ctx = this.ctx
    if (!ctx || ctx.state !== 'running' || !this.master || !this.noiseBuf || !this.enabledFlag) return
    const now = ctx.currentTime
    const dur = d.quick ? 0.9 : 2.6
    const src = ctx.createBufferSource()
    src.buffer = this.noiseBuf
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.Q.value = 0.7
    bp.frequency.setValueAtTime(450, now)
    bp.frequency.linearRampToValueAtTime(1100, now + dur * 0.45)
    bp.frequency.linearRampToValueAtTime(380, now + dur)
    const pan = ctx.createStereoPanner()
    pan.pan.setValueAtTime(d.pan * 0.4, now)
    pan.pan.linearRampToValueAtTime(d.pan, now + dur)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, now)
    g.gain.exponentialRampToValueAtTime(0.5 * d.gain, now + dur * 0.45)
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur)
    src.connect(bp).connect(pan).connect(g).connect(this.buses.ambience!)
    src.start(now, Math.random() * 2)
    src.stop(now + dur + 0.05)
  }

  /** An airliner going over: a low roar building to its pass and dying away. */
  private planeRumble(duration: number) {
    const ctx = this.ctx
    if (!ctx || ctx.state !== 'running' || !this.master || !this.noiseBuf || !this.enabledFlag) return
    const now = ctx.currentTime
    const src = ctx.createBufferSource()
    src.buffer = this.noiseBuf
    src.loop = true
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(140, now)
    lp.frequency.linearRampToValueAtTime(320, now + duration * 0.5)
    lp.frequency.linearRampToValueAtTime(110, now + duration)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, now)
    g.gain.exponentialRampToValueAtTime(0.3, now + duration * 0.5)
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    src.connect(lp).connect(g).connect(this.buses.ambience!)
    src.start(now)
    src.stop(now + duration + 0.1)
  }

  /** Each layer's current level (for checking the mix). */
  levels(): Record<string, number> {
    const out: Record<string, number> = {}
    for (const [k, g] of Object.entries(this.layers)) out[k] = Math.round(g.gain.value * 100) / 100
    out.state = this.ctx ? (this.ctx.state === 'running' ? 1 : 0) : -1
    return out
  }

  /** The shop door's bell, as you go in. */
  doorbell(): void {
    this.oneShot('doorbell', 0.8, 'effects')
  }

  /** A hotspot's sound: a book's (below), a key tapped, a phone unlocking, milk being steamed, a
   *  burst of typing, an achievement unlocking, or a trophy lifted off glass. */
  cue(kind: 'slide' | 'open' | 'shut' | 'tap' | 'unlock' | 'steam' | 'keys' | 'chime' | 'clink' | 'clank' | 'thud'): void {
    if (kind === 'slide' || kind === 'open' || kind === 'shut') return this.book(kind)
    if (kind === 'steam') return this.steam()
    if (kind === 'keys' || kind === 'chime' || kind === 'clink') return this.game(kind)
    if (kind === 'clank' || kind === 'thud') return this.gym(kind)
    const ctx = this.ctx
    const bus = this.buses.effects
    if (!ctx || ctx.state !== 'running' || !this.noiseBuf || !bus || !this.enabledFlag) return
    const now = ctx.currentTime
    // A key: two short clicks, down and up. The phone: one soft click and a little rising tone.
    const clicks = kind === 'tap' ? [0, 0.07] : [0]
    for (const at of clicks) {
      const src = ctx.createBufferSource()
      src.buffer = this.noiseBuf
      const f = ctx.createBiquadFilter()
      f.type = 'bandpass'
      f.frequency.value = kind === 'tap' ? 3200 : 2400
      f.Q.value = 1.2
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, now + at)
      g.gain.exponentialRampToValueAtTime(kind === 'tap' ? 0.35 : 0.25, now + at + 0.003)
      g.gain.exponentialRampToValueAtTime(0.0001, now + at + 0.04)
      src.connect(f).connect(g).connect(bus)
      src.start(now + at, Math.random() * 3)
      src.stop(now + at + 0.06)
    }
    if (kind === 'unlock') {
      const o = ctx.createOscillator()
      o.type = 'sine'
      o.frequency.setValueAtTime(880, now + 0.05)
      o.frequency.exponentialRampToValueAtTime(1320, now + 0.2)
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, now + 0.05)
      g.gain.exponentialRampToValueAtTime(0.06, now + 0.08)
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.32)
      o.connect(g).connect(bus)
      o.start(now + 0.05)
      o.stop(now + 0.35)
    }
  }

  /** A steam wand behind the counter: a hiss that rises as the milk stretches, then a soft tail. */
  steam(): void {
    const ctx = this.ctx
    const bus = this.buses.effects
    if (!ctx || ctx.state !== 'running' || !this.noiseBuf || !bus || !this.enabledFlag) return
    const now = ctx.currentTime
    const dur = 1.3
    const src = ctx.createBufferSource()
    src.buffer = this.noiseBuf
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 1800
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.Q.value = 0.9
    bp.frequency.setValueAtTime(3200, now)
    bp.frequency.exponentialRampToValueAtTime(6400, now + dur * 0.7)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, now)
    g.gain.exponentialRampToValueAtTime(0.07, now + 0.12)
    g.gain.setValueAtTime(0.07, now + dur * 0.6)
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur)
    src.connect(hp).connect(bp).connect(g).connect(bus)
    // The noise is 4 s long: start early enough in it to last.
    src.start(now, Math.random() * 2)
    src.stop(now + dur + 0.05)
  }

  /** The net café's: a short burst of typing on a mechanical keyboard, the two rising notes of an
   *  achievement, or a metal cup's ring as it's lifted. */
  game(kind: 'keys' | 'chime' | 'clink'): void {
    const ctx = this.ctx
    if (!ctx || ctx.state !== 'running' || !this.noiseBuf || !this.buses.effects || !this.enabledFlag) return
    const now = ctx.currentTime
    if (kind === 'keys') {
      // Uneven, as typing is: a run of clicks, each a little brighter or duller than the last.
      let at = 0.02
      for (let i = 0; i < 11; i++) {
        this.burst({ at: now + at, dur: 0.035, gain: 0.1 + Math.random() * 0.08, type: 'bandpass', freq: 2600 + Math.random() * 1600, q: 1.4, pan: (Math.random() - 0.5) * 0.3 })
        at += 0.045 + Math.random() * 0.07 + (i === 5 ? 0.12 : 0)
      }
      return
    }
    if (kind === 'chime') {
      // Two bell-like notes a fifth apart, the second held, with a glint over the top.
      const t0 = now + 0.04
      this.tone({ at: t0, freq: 987.8, dur: 0.32, gain: 0.07, attack: 0.008 })
      this.tone({ at: t0, freq: 1975.5, dur: 0.18, gain: 0.015, attack: 0.008 })
      this.tone({ at: t0 + 0.13, freq: 1480, dur: 0.9, gain: 0.08, attack: 0.008 })
      this.tone({ at: t0 + 0.13, freq: 2960, dur: 0.5, gain: 0.018, attack: 0.008 })
      this.tone({ at: t0 + 0.2, freq: 4440, dur: 0.35, gain: 0.008, attack: 0.02 })
      return
    }
    // A metal cup: a few out-of-tune partials that ring and fade, the highest first.
    const t0 = now + 0.02
    for (const [f, g, d] of [
      [1730, 0.05, 1.1],
      [1730 * 2.76, 0.022, 0.6],
      [1730 * 5.4, 0.01, 0.3],
    ] as const) {
      this.tone({ at: t0, freq: f, dur: d, gain: g, attack: 0.003 })
    }
    this.burst({ at: t0, dur: 0.03, gain: 0.08, type: 'highpass', freq: 5000 })
  }

  /** The gym's: iron plates knocking together, or a fist into a heavy bag. */
  gym(kind: 'clank' | 'thud'): void {
    const ctx = this.ctx
    if (!ctx || ctx.state !== 'running' || !this.noiseBuf || !this.buses.effects || !this.enabledFlag) return
    const t0 = ctx.currentTime + 0.01
    if (kind === 'clank') {
      // Two plates meeting: a dull knock and a short metallic ring, then a smaller second touch.
      for (const [at, g] of [
        [0, 1],
        [0.11, 0.45],
      ] as const) {
        this.burst({ at: t0 + at, dur: 0.06, gain: 0.22 * g, type: 'bandpass', freq: 900, q: 1.2 })
        this.tone({ at: t0 + at, freq: 412, dur: 0.35, gain: 0.05 * g, type: 'triangle', attack: 0.002 })
        this.tone({ at: t0 + at, freq: 1137, dur: 0.22, gain: 0.025 * g, attack: 0.002 })
      }
      return
    }
    // A heavy bag: a deep body thump with a slap of leather on top, and the chain's jingle after.
    this.tone({ at: t0, freq: 120, to: 55, dur: 0.28, gain: 0.32, attack: 0.003 })
    this.burst({ at: t0, dur: 0.09, gain: 0.3, type: 'lowpass', freq: 700 })
    this.burst({ at: t0, dur: 0.03, gain: 0.12, type: 'bandpass', freq: 2400, q: 0.9 })
    for (let i = 0; i < 4; i++) this.burst({ at: t0 + 0.12 + i * 0.05 + Math.random() * 0.02, dur: 0.025, gain: 0.03, type: 'highpass', freq: 5200 })
  }

  /** A book: drawn off its shelf (a soft scrape), opening (a swish of paper), or shut (a thump). */
  book(kind: 'slide' | 'open' | 'shut'): void {
    const ctx = this.ctx
    const bus = this.buses.effects
    if (!ctx || ctx.state !== 'running' || !this.noiseBuf || !bus || !this.enabledFlag) return
    const now = ctx.currentTime
    const [type, freq, to, q, peak, attack, dur]: [BiquadFilterType, number, number, number, number, number, number] =
      kind === 'slide'
        ? ['bandpass', 2600, 1800, 0.8, 0.09, 0.06, 0.34]
        : kind === 'open'
          ? ['bandpass', 1200, 3400, 0.7, 0.12, 0.08, 0.55]
          : ['lowpass', 520, 300, 0.9, 0.55, 0.004, 0.16]
    const src = ctx.createBufferSource()
    src.buffer = this.noiseBuf
    const f = ctx.createBiquadFilter()
    f.type = type
    f.Q.value = q
    f.frequency.setValueAtTime(freq, now)
    f.frequency.exponentialRampToValueAtTime(to, now + dur)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, now)
    g.gain.exponentialRampToValueAtTime(peak, now + attack)
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur)
    src.connect(f).connect(g).connect(bus)
    src.start(now, Math.random() * 3)
    src.stop(now + dur + 0.05)
  }

  /** Mix for where you are, and the sounds of what happens there; call every frame with where
   *  you are on the walk and where the camera is (for footsteps). */
  update(t: number, pos?: { x: number; y: number; z: number }): void {
    const ctx = this.ctx
    if (!ctx || ctx.state !== 'running') {
      this.lastT = t
      this.lastPos = null
      return
    }
    const now = ctx.currentTime
    // A jump to another part of the night (under the fade to black) snaps the mix straight there;
    // otherwise layers glide as you move.
    const jumped = this.lastT >= 0 && Math.abs(t - this.lastT) > 0.02
    const set = (name: string, v: number, lag = 0.4) => {
      const g = this.layers[name]?.gain
      if (!g) return
      if (jumped) {
        g.cancelScheduledValues(now)
        g.setValueAtTime(v, now)
      } else g.setTargetAtTime(v, now, lag)
    }

    const up = smooth(span(t, AT.surfaced[0], AT.surfaced[1]))
    const inTaxi = smooth(span(t, AT.intoTaxi[0], AT.intoTaxi[1])) * (1 - smooth(span(t, AT.outOfTaxi[0], AT.outOfTaxi[1])))
    const street = up * (1 - inTaxi) * (1 - smooth(span(t, 0.64, 0.66)))
    const driving = smooth(span(t, AT.driving[0], AT.driving[1])) * (1 - smooth(span(t, AT.pullUp[0], AT.pullUp[1])))
    const summit = smooth(span(t, AT.outOfTaxi[0], AT.outOfTaxi[1]))
    // The rain stops with the bridge: by the time the summit fades in, the sky is clear.
    const dry = smooth(span(t, 0.83, 0.85))
    const summitScene = smooth(span(t, 0.84, 0.86))
    // On the bridge, the city and the wind (and the road under the taxi) sit back to half.
    const onBridge = smooth(span(t, 0.64, 0.67)) * (1 - smooth(span(t, 0.83, 0.85)))
    this.ambienceScale = 1 - 0.5 * onBridge
    const amb = this.buses.ambience?.gain
    if (amb) {
      if (jumped) {
        amb.cancelScheduledValues(now)
        amb.setValueAtTime(this.busLevel('ambience'), now)
      } else amb.setTargetAtTime(this.busLevel('ambience'), now, 0.4)
    }
    this.dawn = span(t, AT.rail, 1)

    // Rain: muffled overhead on the platform, all around on the street, gone at the summit. Up the
    // stairs the muffled rain crossfades into the open (equal power, so there's no dip or swell),
    // and in a shop it drops back behind the glass again.
    const rainOut = (1 - inTaxi) * (1 - summit)
    const inside = smooth(this.indoors)
    set('rain', rainOut * (0.35 + 0.65 * up) * (1 - 0.55 * inside))
    const open = up * (1 - inside)
    const fade = (g: GainNode | null, v: number) => {
      if (!g) return
      if (jumped) {
        g.gain.cancelScheduledValues(now)
        g.gain.setValueAtTime(v, now)
      } else g.gain.setTargetAtTime(v, now, 0.25)
    }
    fade(this.rainMuffled, Math.cos((open * Math.PI) / 2))
    fade(this.rainOpen, Math.sin((open * Math.PI) / 2))
    set('hum', 0.5 * (1 - up))
    set('traffic', 0.35 * street * (1 - 0.5 * inside))
    // The radio, while you ride (and the sound is on); the rain on the roof sits back under it.
    const onAir = this.enabledFlag && this.radioCue && t > AT.radio[0] && t < AT.radio[1]
    this.radio.setOnAir(onAir, jumped && !onAir)
    // As the music comes on (or back on, from pause), the earbuds' noise-cancelling chime, and the
    // rain on the roof drops away with it, a beat after the chime starts. Paused, the rain comes back.
    const listening = this.radio.onAir && !this.radio.held
    if (listening && !this.wasListening && !jumped) {
      this.oneShot('anc', 0.75, 'effects')
      this.ancAt = now
    }
    this.wasListening = listening
    const cancelling = listening && now - this.ancAt > 0.3 ? 1 : 0
    set('roof', 0.9 * inTaxi * (1 - dry) * (1 - 0.65 * cancelling), cancelling ? 0.15 : 0.8)
    set('road', 0.55 * driving)
    // Wind: faint through the taxi as it pulls up at the summit, full once you're out.
    set('wind', summitScene * (0.15 + 0.35 * summit + 0.3 * summit * span(t, 0.89, AT.rail)))
    set('birds', summit * smooth(span(this.dawn, 0.2, 0.6)))

    // One-shots, going forward through their moment.
    const crossed = (at: number) => this.lastT < at && t >= at && t - this.lastT < 0.02
    // The train's doors: a hiss as they start to close, a thud as they meet; then it pulls out.
    if (crossed(0.0003)) this.trainDoors(false)
    if (crossed(DOORS_T - 0.0002)) this.trainDoors(true)
    if (crossed(DOORS_T + 0.0001)) this.oneShot('train', 0.9, 'ambience')
    if (crossed(AT.tram)) this.oneShot('tram', 0.7, 'ambience')
    for (const at of AT.doorOpen) if (crossed(at)) this.taxiDoor(false)
    for (const at of AT.doorShut) if (crossed(at)) this.taxiDoor(true)

    // Footsteps: one every 1.9 m walked (not while riding, not on a jump).
    if (pos) {
      const last = this.lastPos
      this.lastPos = { x: pos.x, y: pos.y, z: pos.z }
      // (Not while watching the train go, riding, or standing at the rail.)
      const walking = t > 0.116 && t < AT.rail - 0.001 && inTaxi < 0.5 && !(t > 0.62 && t < 0.876) && !jumped
      if (last && walking) {
        const d = Math.hypot(pos.x - last.x, pos.y - last.y, pos.z - last.z)
        if (d < 1) this.stepDist += d
        if (this.stepDist > 1.9) {
          this.stepDist = 0
          this.footstep(t < AT.surfaced[1] ? 'tile' : summit > 0.5 ? 'stone' : 'wet')
        }
      } else this.stepDist = 0
    }

    // The crossing signal: slow ticks while you wait at the kerb, the rapid clatter while you cross.
    const nearCrossing = smooth(span(t, AT.crossing[0], AT.crossing[0] + 0.015)) * (1 - smooth(span(t, AT.crossing[1] - 0.03, AT.crossing[1])))
    if (nearCrossing > 0.05 && now > this.nextTick) {
      const walk = t > LOOKED_T - 0.004 && t < 0.262
      this.crossingTick(nearCrossing * (walk ? 0.8 : 1))
      this.nextTick = now + (walk ? 0.085 : 1.05)
    }

    // Birds more often as the sun climbs.
    if (summit > 0.5 && this.dawn > 0.2 && now > this.nextBird) {
      this.bird(ctx)
      this.nextBird = now + 0.6 + Math.random() * (3.5 - 2.5 * this.dawn)
    }
    this.lastT = t
  }
}
