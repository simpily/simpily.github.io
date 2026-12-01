import * as THREE from 'three'
import { rayWall, roadsNamed } from './buildings'

/*
 * Jardine's Bazaar, the market lane off Hennessy Road, as a path you can walk. Distance `s` runs
 * from the south kerb of Hennessy Road (s = 0) down the lane, in metres.
 */

/** The lane's centreline from the map, ordered from its mouth on Hennessy Road. */
function centreline(): THREE.Vector2[] {
  const pieces = roadsNamed("Jardine's Bazaar")
  // Join the pieces into one chain, starting from the end nearest Hennessy Road (x ≈ -48).
  const pts: THREE.Vector2[] = []
  const remaining = pieces.map((p) => p.map(([x, z]) => new THREE.Vector2(x, z)))
  let start = remaining
    .flatMap((p) => [p[0]!, p[p.length - 1]!])
    .reduce((best, v) => (v.distanceTo(new THREE.Vector2(-48, 0)) < best.distanceTo(new THREE.Vector2(-48, 0)) ? v : best))
  while (remaining.length) {
    const i = remaining.findIndex((p) => p[0]!.distanceTo(start) < 0.5 || p[p.length - 1]!.distanceTo(start) < 0.5)
    if (i < 0) break
    let piece = remaining.splice(i, 1)[0]!
    if (piece[0]!.distanceTo(start) > 0.5) piece = [...piece].reverse()
    for (const v of piece) if (!pts.length || pts[pts.length - 1]!.distanceTo(v) > 0.1) pts.push(v)
    start = pts[pts.length - 1]!
  }
  return pts
}

export interface AlleyPoint {
  p: THREE.Vector2
  /** Unit direction of travel. */
  dir: THREE.Vector2
  /** Unit vector to the right when walking in. */
  right: THREE.Vector2
}

export function makeAlley(kerbX: number) {
  const raw = centreline()
  // Start where the lane crosses the kerb line of Hennessy Road.
  let first = 0
  while (first < raw.length - 1 && raw[first + 1]!.x > kerbX) first++
  const a = raw[first]!
  const b = raw[first + 1]!
  const k = (kerbX - a.x) / (b.x - a.x)
  const pts = [new THREE.Vector2(kerbX, a.y + (b.y - a.y) * k), ...raw.slice(first + 1)]
  const cum = [0]
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1]! + pts[i]!.distanceTo(pts[i - 1]!))
  const length = cum[cum.length - 1]!

  const at = (s: number): AlleyPoint => {
    const c = Math.min(Math.max(s, 0), length - 0.01)
    let i = 0
    while (i < pts.length - 2 && cum[i + 1]! < c) i++
    const p0 = pts[i]!
    const p1 = pts[i + 1]!
    const t = (c - cum[i]!) / (cum[i + 1]! - cum[i]!)
    const dir = p1.clone().sub(p0).normalize()
    const p = p0.clone().lerp(p1, t)
    // Past the ends, carry on in a straight line.
    if (s > c) p.addScaledVector(dir, s - c)
    if (s < 0) p.addScaledVector(dir, s)
    return { p, dir, right: new THREE.Vector2(-dir.y, dir.x) }
  }

  /** Distance from the centre at s to the wall on one side (-1 left, 1 right). */
  const wall = (s: number, side: -1 | 1, max = 14): number | null => {
    const { p, right } = at(s)
    return rayWall(p.x, p.y, right.x * side, right.y * side, max)
  }

  return { at, wall, length, points: pts }
}
