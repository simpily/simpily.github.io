// Turns an Overpass (OpenStreetMap) export of Causeway Bay into the small JSON the city scene
// reads: building footprints, road centrelines and tram lines in scene metres.
//
//   node scripts/osm-convert.mjs <overpass.json>  ->  src/data/causeway-bay.json
//
// Scene space: Hennessy Road runs along z with east at +z and north at +x. The road centre is at
// x = ROAD_X. z = 0 is the mouth of Jardine's Bazaar on the south side, where the walk crosses
// Hennessy Road from the station exit on the north side and turns into the alley.
// Map data © OpenStreetMap contributors, ODbL.

import { readFileSync, writeFileSync } from 'node:fs'

const LAT0 = 22.28
const LON0 = 114.184
const KX = Math.cos((LAT0 * Math.PI) / 180) * 111320
const KY = 110540
// Hennessy Road's centreline between its two carriageways, in east/north metres from LAT0/LON0.
const E0 = 36 // the mouth of Jardine's Bazaar, maps to z = 0
const N0 = 13.1
const ANGLE = Math.atan2(2.35, 70) // the road climbs slightly north going east
const ROAD_X = -41
const RADIUS = 520 // keep everything within this distance of the exit

const raw = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const cos = Math.cos(ANGLE)
const sin = Math.sin(ANGLE)
const toScene = (g) => {
  const e = (g.lon - LON0) * KX - E0
  const n = (g.lat - LAT0) * KY - N0
  const along = cos * e + sin * n
  const across = -sin * e + cos * n
  return [Math.round((ROAD_X + across) * 10) / 10, Math.round(along * 10) / 10]
}
// Keep everything within RADIUS of a point a little way down the alley.
const near = (pts) => pts.some(([x, z]) => Math.hypot(x - (ROAD_X - 40), z - 40) < RADIUS)
const area = (p) => {
  let a = 0
  for (let i = 0; i < p.length; i++) {
    const [x1, z1] = p[i]
    const [x2, z2] = p[(i + 1) % p.length]
    a += x1 * z2 - x2 * z1
  }
  return a / 2
}

const buildings = []
const roads = []
const trams = []
const ROAD_WIDTH = {
  motorway: 14, trunk: 13, primary: 12, secondary: 11, tertiary: 9, unclassified: 7,
  residential: 7, living_street: 6, service: 5, trunk_link: 7, primary_link: 7,
  secondary_link: 7, tertiary_link: 6, pedestrian: 6,
}

for (const el of raw.elements) {
  const t = el.tags ?? {}
  // Outer rings only; relations contribute their outer member ways.
  const rings =
    el.type === 'way'
      ? [el.geometry]
      : el.type === 'relation'
        ? (el.members ?? []).filter((m) => m.role === 'outer' && m.geometry).map((m) => m.geometry)
        : []
  if (t.building && t.building !== 'train_station' && t.location !== 'underground' && !String(t.layer ?? '').startsWith('-')) {
    for (const ring of rings) {
      if (!ring || ring.length < 4) continue
      let p = ring.map(toScene)
      if (p.length > 1 && p[0][0] === p.at(-1)[0] && p[0][1] === p.at(-1)[1]) p = p.slice(0, -1)
      if (!near(p) || Math.abs(area(p)) < 12) continue
      const levels = Number.parseFloat(t['building:levels'])
      const height = Number.parseFloat(t.height)
      buildings.push({
        p,
        levels: Number.isFinite(levels) ? levels : null,
        height: Number.isFinite(height) ? height : null,
        kind: t.building,
        // Raised structures (footbridges, canopies) start above the ground.
        minLevel: Number.parseFloat(t['building:min_level']) || 0,
      })
    }
  } else if (t.highway && ROAD_WIDTH[t.highway] && el.type === 'way') {
    const p = el.geometry.map(toScene)
    if (!near(p)) continue
    const lanes = Number.parseInt(t.lanes ?? '', 10)
    const w = Number.isFinite(lanes) && t.highway !== 'pedestrian' ? Math.max(ROAD_WIDTH[t.highway] * 0.6, lanes * 3.3) : ROAD_WIDTH[t.highway]
    // Flyovers and bridges are lifted; tunnels are skipped.
    if (t.tunnel && t.tunnel !== 'no') continue
    roads.push({
      p,
      w: Math.round(w * 10) / 10,
      raised: t.bridge && t.bridge !== 'no' ? 1 : 0,
      kind: t.highway,
      name: t['name:en'] ?? t.name ?? '',
    })
  } else if (t.railway === 'tram' && el.type === 'way') {
    const p = el.geometry.map(toScene)
    if (near(p)) trams.push(p)
  }
}

const out = { credit: '© OpenStreetMap contributors (ODbL)', roadX: ROAD_X, buildings, roads, trams }
writeFileSync(new URL('../src/data/causeway-bay.json', import.meta.url), JSON.stringify(out))
console.log(`buildings ${buildings.length}, roads ${roads.length}, tram lines ${trams.length}`)
console.log(`with levels ${buildings.filter((b) => b.levels).length}`)
