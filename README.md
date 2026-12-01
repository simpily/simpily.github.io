# 夜遊 · Night Wander (draft)

A personal site you scroll through. You miss the last train at 00:28, climb the stairs to the
street, cross the road past a row of shops, get into a taxi that drives over a long bridge, and
end on a mountain watching the sun come up over the city.

Everything is built in code with three.js: no 3D models or image files yet. The walk is real Causeway Bay:
you come up on Hennessy Road, cross it, and walk down Jardine's Bazaar to the taxi: building footprints, roads and floor counts come
from OpenStreetMap (© OpenStreetMap contributors, ODbL). Heights the map doesn't have, and all
facades, signs and shops, are made up.

## Run

```sh
npm install
npm run dev      # http://localhost:5173
npm run build    # typecheck + production build to dist/
```

The page doesn't scroll. Scrolling (or ↓, space, a swipe, or the Next button) asks for the next
stop, and the walk there plays out on its own: the platform, the lane's mouth, each shop, the
bridge, then the summit, where the sun comes up by itself. Scrolling up goes back a stop.

URL options: `?t=0.4` jumps to the stop at or before that point in the walk (0 to 1), `?debug` shows a small HUD
(frame rate, draw calls, camera), `?tier=low` forces the lighter phone version, `?freeze`
stops ambient motion.

## Map data

`src/data/causeway-bay.json` is generated from an OpenStreetMap export by
`scripts/osm-convert.mjs`. To refresh it, download the area from the Overpass API (buildings,
highways and railways in the box 22.2755,114.1780 to 22.2850,114.1905) and run:

```sh
node scripts/osm-convert.mjs path/to/overpass.json
```

The credit line on the page is required by the map licence; keep it.

## Where things are

- `src/director.ts`: the stops and how long each walk between them takes. Start here to change
  pacing.
- `src/beats.ts`: which part of the walk is which, the clock, the fades and the text slots.
- `src/shops.ts`: the ten shops along Jardine's Bazaar, which side and how far along. Five are
  placeholders that will hold the site's sections; the rest dress the lane.
- `src/scenes/alley.ts`: the lane's path from the map, and wall lookups for placing shops.
- `src/scenes/shops3d.ts`: one shop inside and out (front, awning, signs, interior and props).
- `src/scenes/city.ts`: the station, the train, the stairs, Hennessy Road (tram tracks, crossing,
  lamps, signs), the shops, a tram and the taxi.
- `src/scenes/buildings.ts`: the real buildings and roads from the map, with shopfront podiums,
  rooftop tanks and masts, canopies, AC units and LED billboards.
- `src/scenes/bridge.ts`: the taxi ride. The taxi stays still and the bridge loops past it, so
  the ride lasts until the visitor scrolls on or presses **Next**.
- `src/scenes/summit.ts`: the lookout at sunrise.
- `src/common.ts`: rain, the taxi body and interior, and the sky dome.
- `src/textures.ts`: every texture, drawn on canvases at load time.
- `src/main.ts`: renderer, glow effect, scrolling, the overlay and clicking on shops.
