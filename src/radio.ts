/*
 * The taxi's radio: the "Ending Song" playlist, playing on the bridge (once its title has come and
 * gone) until the taxi pulls up at the summit.
 *
 * Tracks stream from public/audio/ending-song through one <audio> element (so only what is played
 * is downloaded), routed into the night's Web Audio mix: a per-track gain evens out their loudness,
 * a gentle filter puts the sound in the car's speakers, and a level fades it in and out with the
 * ride. Leaving the taxi pauses the track where it is; getting back in carries on from there. When a
 * track ends, the next one starts, and after the last, the first.
 */

export interface Track {
  title: string
  artist: string
  file: string
  /** Gain in dB to bring the track to the playlist's level (measured: -14 LUFS, boosts capped at +5). */
  gain: number
  /** Running time in seconds. */
  length: number
}

export const PLAYLIST = {
  name: 'Ending Song',
  cover: 'img/ending-song.jpg',
  tracks: [
    { title: 'in the sea', artist: 'Kensuke Ushio', file: '01-in-the-sea.m4a', gain: 5, length: 66 },
    { title: 'Can I go home', artist: 'Arn', file: '02-can-i-go-home.m4a', gain: -4.2, length: 201 },
    { title: 'Glimpse of Us', artist: 'Joji', file: '03-glimpse-of-us.m4a', gain: -4.1, length: 234 },
    { title: 'think of you', artist: 'Arn', file: '04-think-of-you.m4a', gain: -3.1, length: 209 },
    { title: 'Promise', artist: 'Laufey', file: '05-promise.m4a', gain: -0.3, length: 234 },
    { title: 'Line My Palms', artist: 'Lumie', file: '06-line-my-palms.m4a', gain: 4, length: 123 },
    { title: 'Die For You', artist: 'Joji', file: '07-die-for-you.m4a', gain: -5.9, length: 212 },
    { title: 'Lovesick', artist: 'Laufey', file: '08-lovesick.m4a', gain: -3.8, length: 225 },
    { title: 'stupid song', artist: 'Olivia Rodrigo', file: '09-stupid-song.m4a', gain: -6.2, length: 210 },
    { title: 'Take A Bite', artist: 'beabadoobee', file: '10-take-a-bite.m4a', gain: -6.5, length: 159 },
    { title: 'Too Little, Too Late', artist: 'Laufey', file: '11-too-little-too-late.m4a', gain: -3.8, length: 234 },
    { title: 'cigarette smoke', artist: 'Olivia Rodrigo', file: '12-cigarette-smoke.m4a', gain: -3.5, length: 341 },
  ] as Track[],
}

const DIR = 'audio/ending-song/'
/** The radio's level in the mix while it's on. */
const ON_LEVEL = 0.55
/** The listener's volume setting, 0..1, kept between visits. */
const VOLUME_KEY = 'nw-radio-volume'
/** Gain for a volume setting: a curve that feels even to the ear; the default (0.75) is unity. */
export const volumeGain = (v: number) => 1.78 * v * v

export class Radio extends EventTarget {
  /** The track playing, or paused, now. */
  index = 0
  /** In the taxi, with the sound on: the radio is what you'd hear. */
  onAir = false
  /** Paused from the controls (the ride doesn't start it again by itself). */
  held = false
  private el: HTMLAudioElement
  private ctx: AudioContext | null = null
  private trackGain: GainNode | null = null
  private level: GainNode | null = null
  private userGain: GainNode | null = null
  private volumeValue = 0.75
  private stopTimer = 0
  private loaded = -1

  constructor() {
    super()
    try {
      const saved = Number(localStorage.getItem(VOLUME_KEY))
      if (localStorage.getItem(VOLUME_KEY) !== null && Number.isFinite(saved)) this.volumeValue = Math.min(1, Math.max(0, saved))
    } catch {
      /* storage unavailable */
    }
    this.el = new Audio()
    this.el.preload = 'none'
    this.el.addEventListener('ended', () => this.go(this.index + 1))
    this.el.addEventListener('play', () => this.changed())
    this.el.addEventListener('pause', () => this.changed())
    this.el.addEventListener('error', () => {
      // A track that won't load is skipped rather than leaving the radio silent.
      if (this.onAir && !this.held) setTimeout(() => this.go(this.index + 1), 400)
    })
    const ms = navigator.mediaSession
    if (ms) {
      ms.setActionHandler('previoustrack', () => this.prev())
      ms.setActionHandler('nexttrack', () => this.next())
      ms.setActionHandler('play', () => this.toggle())
      ms.setActionHandler('pause', () => this.toggle())
    }
  }

  get track(): Track {
    return PLAYLIST.tracks[this.index]!
  }

  get playing(): boolean {
    return !this.el.paused
  }

  /** The music's volume, 0..1 (the listener's setting, remembered on this device). */
  get volume(): number {
    return this.volumeValue
  }

  set volume(v: number) {
    this.volumeValue = Math.min(1, Math.max(0, v))
    if (this.userGain && this.ctx) this.userGain.gain.setTargetAtTime(volumeGain(this.volumeValue), this.ctx.currentTime, 0.04)
    try {
      localStorage.setItem(VOLUME_KEY, this.volumeValue.toFixed(2))
    } catch {
      /* storage unavailable */
    }
  }

  /** Seconds into the track. */
  get seconds(): number {
    return this.el.currentTime || 0
  }

  /** How far through the track, 0..1. */
  get progress(): number {
    const d = this.el.duration
    return d > 0 && Number.isFinite(d) ? this.el.currentTime / d : 0
  }

  /** Wire the radio into the mix (once the audio has started). */
  connect(ctx: AudioContext, out: AudioNode): void {
    if (this.ctx) return
    this.ctx = ctx
    const src = ctx.createMediaElementSource(this.el)
    this.trackGain = ctx.createGain()
    // A car's speakers: no deep sub-bass, the very top rolled off a little.
    const low = ctx.createBiquadFilter()
    low.type = 'highpass'
    low.frequency.value = 55
    const top = ctx.createBiquadFilter()
    top.type = 'lowpass'
    top.frequency.value = 10000
    top.Q.value = 0.5
    this.level = ctx.createGain()
    this.level.gain.value = 0
    this.userGain = ctx.createGain()
    this.userGain.gain.value = volumeGain(this.volumeValue)
    src.connect(this.trackGain).connect(low).connect(top).connect(this.level).connect(this.userGain).connect(out)
  }

  /**
   * Whether the radio should be on (in the taxi, with sound running). `snap` sets the level at
   * once (a jump under the fade to black) instead of fading.
   */
  setOnAir(on: boolean, snap = false): void {
    const ctx = this.ctx
    if (!ctx || !this.level) return
    const g = this.level.gain
    const now = ctx.currentTime
    if (on !== this.onAir) {
      this.onAir = on
      clearTimeout(this.stopTimer)
      g.cancelScheduledValues(now)
      g.setValueAtTime(g.value, now)
      if (on) {
        if (snap) g.setValueAtTime(ON_LEVEL, now)
        else g.setTargetAtTime(ON_LEVEL, now, 0.6)
        if (!this.held) this.play()
      } else {
        if (snap) g.setValueAtTime(0, now)
        else g.setTargetAtTime(0, now, 0.35)
        // Let it fade, then stop the stream where it is.
        this.stopTimer = window.setTimeout(() => this.el.pause(), snap ? 0 : 1800)
      }
      this.changed()
    }
  }

  toggle(): void {
    if (this.playing) {
      this.held = true
      this.el.pause()
    } else {
      this.held = false
      if (this.onAir) this.play()
    }
  }

  next(): void {
    this.go(this.index + 1)
  }

  /** Back to the start of the track, or (near its start) the one before. */
  prev(): void {
    if (this.el.currentTime > 3) {
      this.el.currentTime = 0
      return
    }
    this.go(this.index - 1)
  }

  /** Play track i (wrapping round the playlist). */
  go(i: number): void {
    const n = PLAYLIST.tracks.length
    this.index = ((i % n) + n) % n
    this.load()
    this.held = false
    if (this.onAir) this.play()
    this.changed()
  }

  private load() {
    if (this.loaded === this.index) return
    this.loaded = this.index
    this.el.src = DIR + this.track.file
    if (this.trackGain && this.ctx) this.trackGain.gain.setValueAtTime(10 ** (this.track.gain / 20), this.ctx.currentTime)
  }

  private play() {
    if (!this.ctx || this.ctx.state !== 'running') return
    clearTimeout(this.stopTimer)
    this.load()
    this.el.preload = 'auto'
    this.el.play().catch(() => {
      /* interrupted by a skip or a pause: nothing to do */
    })
  }

  private changed() {
    const ms = navigator.mediaSession
    if (ms && this.onAir && typeof MediaMetadata !== 'undefined') {
      ms.metadata = new MediaMetadata({
        title: this.track.title,
        artist: this.track.artist,
        album: PLAYLIST.name,
        artwork: [{ src: new URL(PLAYLIST.cover, location.href).href, type: 'image/jpeg' }],
      })
    }
    this.dispatchEvent(new Event('change'))
  }
}
