// The walk is a string of stops. Scrolling (or a key, a swipe, the Next button) doesn't move you
// directly: it asks for the next stop, and the walk there plays out on its own, at its own pace.
// Every scene still reads one number, t in 0..1; the director animates t between stops in time.

import { SECTION_SHOPS } from './shops'

export interface Stop {
  /** Where to rest. */
  t: number
  /** Seconds to get here from the previous stop. */
  dur: number
  /** What the stop is, for the hint and debugging. */
  name: string
  /** Carry straight on to the next stop on arrival (no input needed). */
  auto?: boolean
  /** With `auto`: seconds to stay still here before carrying on. */
  hold?: number
}

/**
 * Surfacing: the walk up from the platform stops on the pavement outside the exit (SURFACE_T),
 * you look around at the street until LOOKED_T, then carry on across the road.
 */
export const SURFACE_T = 0.17
export const LOOKED_T = 0.2
/** The train's doors slide shut between t 0 and DOORS_T; it pulls out after. */
export const DOORS_T = 0.004

/** Where each shop's hold sits on the path (city.ts builds its camera keys from the same). */
export const shopHoldT = (i: number) => 0.375 + i * 0.04

/**
 * The street is walked at an ordinary pace, about 1.45 m/s, looking about as you go: seconds for
 * each stretch, from the metres the camera covers (measured along its path, plus a second to get
 * going and slow down).
 */
const PACE = 1.45
const walk = (metres: number, min = 8) => Math.max(min, metres / PACE + 1)
/** Metres from the lane's mouth to the first shop's hold, then from each shop's hold to the next. */
const SHOP_METRES = [25.4, 7.9, 7.4, 16.3, 23.7]

export const STOPS: Stop[] = [
  { t: 0, dur: 0, name: 'arrive' },
  // The last train's doors slide shut as the chime sounds, a beat, then it pulls out: all on its
  // own when you arrive.
  { t: DOORS_T, dur: 2.2, name: 'doors', auto: true, hold: 0.7 },
  { t: 0.115, dur: 7, name: 'platform' },
  // Up the stairs and out onto the pavement; a look around at the street; then across Hennessy
  // Road and a slow walk to the mouth of the lane. One step carries you through all three.
  { t: SURFACE_T, dur: 9.5, name: 'surface', auto: true },
  { t: LOOKED_T, dur: 15, name: 'look around', auto: true },
  { t: 0.355, dur: walk(26.2), name: 'alley' },
  // One shop per step.
  ...SECTION_SHOPS.map((s, i) => ({ t: shopHoldT(i) + 0.007, dur: walk(SHOP_METRES[i] ?? 10), name: s.signEn.toLowerCase() })),
  // On to the taxi at the end of the lane (17.6 m) and in; it pulls away down the lane and the
  // street fades into the bridge.
  { t: 0.625, dur: walk(17.6), name: 'taxi', auto: true },
  { t: 0.705, dur: 6, name: 'bridge' },
  // The ride carries on over the bridge and fades up to the summit, where the taxi pulls up...
  { t: 0.868, dur: 12, name: 'summit', auto: true },
  // ...you get out and walk to the rail...
  // Stand still at the rail a moment before anything changes.
  { t: 0.912, dur: 22, name: 'rail', auto: true, hold: 3 },
  // ...and the sun comes up.
  { t: 1, dur: 40, name: 'sunrise' },
]

/** The first stop you can step back to: the platform, once the train has gone. */
const FIRST = STOPS.findIndex((s) => s.name === 'platform')

/**
 * Walking pace: speed up over about a second, hold a steady speed, slow down over about a second.
 * `a` is the share of the move spent accelerating (and decelerating).
 */
function walkEase(k: number, a: number): number {
  if (k < a) return (k * k) / (2 * a * (1 - a))
  if (k > 1 - a) return 1 - ((1 - k) * (1 - k)) / (2 * a * (1 - a))
  return (k - a / 2) / (1 - a)
}

export class Director {
  /** Current position along the walk. */
  t = 0
  /** Index of the stop we are at, or heading to. */
  index = 0
  /** How fast everything plays: 1 normal, 2 or 3 for the impatient. Can change mid-walk. */
  speed = 1
  private from = 0
  private to = 0
  private progress = 0
  private duration = 0
  private moving = false
  private lastNow: number | null = null
  /** Seconds (at normal speed) still to wait at an automatic stop (null: not waiting). */
  private holdLeft: number | null = null
  /** Set while something (a line of dialogue) must be read first: automatic stops don't carry on. */
  waiting = false
  /** Set while you're inside a shop: the walk stands still where it is until you come out. */
  paused = false

  /** True while walking between stops, or pausing at one before carrying on by itself. */
  get busy(): boolean {
    return this.moving || this.holdLeft !== null
  }
  get atEnd(): boolean {
    return this.index === STOPS.length - 1 && !this.moving
  }
  get stop(): Stop {
    return STOPS[this.index]!
  }

  /** Go to stop i. Forward takes the target's own time; back, the time of the stop being left. */
  goTo(i: number, _now?: number, rewind = 1): void {
    if (i < 0 || i >= STOPS.length) return
    const leaving = this.index
    const dur = i > leaving ? STOPS[i]!.dur : STOPS[leaving]!.dur
    this.from = this.t
    this.to = STOPS[i]!.t
    this.progress = 0
    // Going back is a quicker rewind, never a long wait.
    this.duration = Math.max(0.4, i > leaving ? dur : Math.min(dur, 9) / rewind)
    this.index = i
    this.moving = this.from !== this.to
  }

  next(now: number): void {
    if (this.moving) return
    this.holdLeft = null
    this.goTo(this.index + 1, now)
  }
  prev(now: number): void {
    // Nothing to go back to before the platform (the train has gone).
    if (this.moving || this.index <= FIRST) return
    this.holdLeft = null
    // Skip back over automatic stops, so you land somewhere you chose to be.
    let i = this.index - 1
    while (i > FIRST && STOPS[i]!.auto) i--
    this.goTo(i, now, 1.6)
  }

  /** Jump straight to the stop at or just before t (for ?t= links and testing). */
  jump(t: number): void {
    let i = 0
    while (i < STOPS.length - 1 && STOPS[i + 1]!.t <= t + 1e-6) i++
    this.index = i
    this.t = STOPS[i]!.t
    this.moving = false
    this.holdLeft = null
  }

  update(now: number): void {
    // Real time between frames (capped, so coming back to a background tab doesn't jump ahead).
    const dt = this.lastNow === null ? 0 : Math.min(0.5, Math.max(0, now - this.lastNow)) * this.speed
    this.lastNow = now
    if (this.paused) return
    if (this.holdLeft !== null && !this.waiting) {
      this.holdLeft -= dt
      if (this.holdLeft <= 0) {
        this.holdLeft = null
        this.goTo(this.index + 1)
      }
    }
    if (!this.moving) return
    this.progress = Math.min(1, this.progress + dt / this.duration)
    const accel = Math.min(0.3, 1.2 / this.duration)
    this.t = this.from + (this.to - this.from) * walkEase(this.progress, accel)
    if (this.progress >= 1) {
      this.moving = false
      this.t = this.to
      const stop = STOPS[this.index]!
      if (stop.auto) this.holdLeft = stop.hold ?? 0
    }
  }
}
