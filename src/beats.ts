// The timing of the walk. Scroll progress t runs from 0 to 1; every scene reads t from here.

export const BEATS = {
  station: [0, 0.14], // the last train pulls away
  stairs: [0.14, 0.26], // up the stairs to the street
  cross: [0.26, 0.37], // across the road
  shops: [0.37, 0.58], // along the shop fronts (placeholders for now)
  taxi: [0.58, 0.665], // into the taxi; it pulls away and the screen fades
  bridge: [0.665, 0.84], // the taxi drives over the bridge, looping until the visitor moves on
  summit: [0.882, 1], // the mountain at sunrise
} as const

/** Which of the three scenes is drawn at t. The gap between bridge and summit is the fade. */
export type SceneId = 'city' | 'bridge' | 'summit'
export function sceneAt(t: number): SceneId {
  if (t < BEATS.taxi[1]) return 'city'
  if (t < 0.85) return 'bridge'
  return 'summit'
}

/** Black-out amount for the cuts between scenes, 0..1. */
export function fadeAt(t: number): number {
  const bump = (a: number, b: number, c: number) => {
    if (t <= a || t >= c) return 0
    return t < b ? smooth((t - a) / (b - a)) : 1 - smooth((t - b) / (c - b))
  }
  // Out of the street into the taxi ride, and out of the bridge up to the summit.
  return Math.max(bump(0.64, 0.665, 0.69), bump(0.83, 0.85, 0.875))
}

/** Overlay text slots and when each one shows. */
export const SLOTS: Array<[string, number, number]> = [
  ['station', 0, 0.13],
  ['street', 0.3, 0.56],
  ['bridge', 0.7, 0.83],
  // The summit's name comes up once you're out of the taxi and walking toward the skyline, and
  // FIRST LIGHT as the sun clears the horizon.
  ['summit', 0.90, 0.925],
  ['sunrise', 0.925, 1.01],
]

/** The clock in the corner: 00:28 when the train leaves, sunrise at the end. */
const CLOCK: Array<[number, number]> = [
  [0, 28],
  [0.26, 34],
  [0.58, 41],
  [0.665, 43],
  [0.84, 5 * 60 + 31], // the ride compresses the night
  [1, 5 * 60 + 58],
]
/** The story's time at t, in minutes after midnight. */
export function minutesAt(t: number): number {
  for (let i = 0; i < CLOCK.length - 1; i++) {
    const [t0, m0] = CLOCK[i]!
    const [t1, m1] = CLOCK[i + 1]!
    if (t <= t1) return m0 + (m1 - m0) * Math.max(0, (t - t0) / (t1 - t0))
  }
  return CLOCK[CLOCK.length - 1]![1]
}

export function clockAt(t: number): string {
  let minutes = CLOCK[CLOCK.length - 1]![1]
  for (let i = 0; i < CLOCK.length - 1; i++) {
    const [t0, m0] = CLOCK[i]!
    const [t1, m1] = CLOCK[i + 1]!
    if (t <= t1) {
      minutes = m0 + (m1 - m0) * Math.max(0, (t - t0) / (t1 - t0))
      break
    }
  }
  const m = Math.floor(minutes)
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

export function smooth(x: number): number {
  const c = Math.min(1, Math.max(0, x))
  return c * c * (3 - 2 * c)
}

/** 0..1 progress of t through [a, b], clamped. */
export function span(t: number, a: number, b: number): number {
  return Math.min(1, Math.max(0, (t - a) / (b - a)))
}
