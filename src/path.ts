import * as THREE from 'three'

/** A camera key: at scroll t, stand at `p` and look at `l`. Two equal keys in a row make a hold. */
export interface Key {
  t: number
  p: [number, number, number]
  l: [number, number, number]
}

const catmull = (p0: number, p1: number, p2: number, p3: number, u: number) => {
  const u2 = u * u
  const u3 = u2 * u
  return (
    0.5 *
    (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 + (-p0 + 3 * p1 - 3 * p2 + p3) * u3)
  )
}

/**
 * Pose at t along a keyed path. Positions and look targets are Catmull-Rom splines through the
 * keys, so the walk curves smoothly. Two equal keys in a row make an exact hold.
 */
export function poseAt(keys: Key[], t: number, pos: THREE.Vector3, look: THREE.Vector3): void {
  const first = keys[0]!
  const last = keys[keys.length - 1]!
  if (t <= first.t) {
    pos.set(...first.p)
    look.set(...first.l)
    return
  }
  if (t >= last.t) {
    pos.set(...last.p)
    look.set(...last.l)
    return
  }
  let i = 0
  while (i < keys.length - 2 && t > keys[i + 1]!.t) i++
  const k0 = keys[Math.max(0, i - 1)]!
  const k1 = keys[i]!
  const k2 = keys[i + 1]!
  const k3 = keys[Math.min(keys.length - 1, i + 2)]!
  // Linear in t: the director handles easing in and out, so walking speed stays even.
  const u = (t - k1.t) / (k2.t - k1.t)
  const axis = (key: 'p' | 'l', j: 0 | 1 | 2) => catmull(k0[key][j], k1[key][j], k2[key][j], k3[key][j], u)
  pos.set(axis('p', 0), axis('p', 1), axis('p', 2))
  look.set(axis('l', 0), axis('l', 1), axis('l', 2))
}
