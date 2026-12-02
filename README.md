<div align="center">

# 夜遊 · Night Wander

**A personal site you walk through, one night in Causeway Bay.**

Miss the last train · climb out into the rain · browse five little shops · ride a taxi over the bridge · watch the sun come up

[**Take the walk →**](https://simpily.github.io)

![three.js](https://img.shields.io/badge/three.js-r187-111?logo=threedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white)
![No 3D models](https://img.shields.io/badge/3D%20models-none%2C%20all%20code-ff4d6d)

<img src="docs/screens/2-street.jpg" alt="Hennessy Road at night in the rain, seen from the station exit, with the crossing and its reflections in the puddles" width="820">

</div>

---

## The walk

It's 00:28 and the last train has just pulled out. Scroll, and the night plays out one stop at a time.

<table>
  <tr>
    <td width="50%"><img src="docs/screens/1-platform.jpg" alt="An empty tiled subway platform under fluorescent strips"><br><sub><b>末班車 · Last train.</b> The doors slide shut and you're left on the platform.</sub></td>
    <td width="50%"><img src="docs/screens/3-lane.jpg" alt="A narrow lane of shop signs and string lights, wet and reflecting"><br><sub><b>街 · The street.</b> Up the stairs, across Hennessy Road, and down a lane of glowing signs.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screens/7-bridge.jpg" alt="The city skyline from inside a taxi on a bridge, with a music player projected on the window"><br><sub><b>橋 · The bridge.</b> A taxi ride over the water, a playlist on the window.</sub></td>
    <td><img src="docs/screens/8-sunrise.jpg" alt="The sun rising over mountains and a dense city, seen from a lookout"><br><sub><b>山頂 · The summit.</b> Out at the lookout as the sun comes up.</sub></td>
  </tr>
</table>

## The shops

Five of the shops along the lane open. Step inside one and two things in it glow; click one and it comes to you.

<table>
  <tr>
    <td width="33%"><img src="docs/screens/5-bookstore.jpg" alt="Inside a wood-panelled bookstore with a table of picks and a sleeping cat"></td>
    <td width="33%"><img src="docs/screens/4-cafe.jpg" alt="A café front at night with an espresso bar inside"></td>
    <td width="33%"><img src="docs/screens/6-netcafe.jpg" alt="Inside a net café: a hall-of-fame trophy wall and a VIP gaming pod"></td>
  </tr>
</table>

| Shop | What's inside |
| --- | --- |
| 書店 **Bookstore** | My favourite books, and my own works |
| 電器 **Electronics** | My desk and electronics setup |
| 咖啡 **Café** | My favourite orders and recipes |
| 網吧 **Net café** | My clips, and a trophy wall |
| 健身 **24/7 Fitness** | My training journey and lifts |

## Made of code

- **No 3D models and almost no images.** Every building, sign, book, trophy and cup is built from
  primitives in TypeScript; every texture is drawn on a canvas at load time.
- **A real street.** Footprints, roads and floor counts come from OpenStreetMap
  (© OpenStreetMap contributors, ODbL). Heights it doesn't have, and every facade, sign and shop,
  are made up. No real brands.
- **Weather you can see and hear.** Rain streaks, drops running down the taxi glass, rings on the
  puddles, and a layered soundscape: muffled rain underground, open rain on the street, quieter
  rain behind a shop's glass.
- **Light enough for a phone.** A lighter tier kicks in on phones (or with `?tier=low`).

## Run it

```sh
npm install
npm run dev      # http://localhost:5173
npm run build    # typecheck + production build to dist/
```

Pushing to `main` builds and deploys to GitHub Pages (`.github/workflows/deploy.yml`).

### Getting around

| Input | Does |
| --- | --- |
| Scroll, <kbd>↓</kbd>, <kbd>Space</kbd>, swipe | On to the next stop |
| Scroll up, <kbd>↑</kbd> | Back a stop |
| Click a shop | Go inside (<kbd>Esc</kbd> or a scroll to come back out) |
| Click / <kbd>Enter</kbd> on dialogue | Finish the line, or move to the next |

| URL option | Does |
| --- | --- |
| `?t=0.4` | Start at the stop at or before that point in the walk (0 to 1) |
| `?debug` | A small HUD: frame rate, draw calls, camera |
| `?tier=low` | Force the lighter phone version |
| `?freeze` | Stop ambient motion |

## Filling in the shops

Everything the shops show lives in `src/data/`. The arrays start empty; add an entry and it shows up.

| File | Shows up in |
| --- | --- |
| `shelf.ts` | The bookstore's favourites and own works |
| `setup.ts` | The electronics shop's desk setup |
| `cafe.ts` | The café's menu board and recipe cards |
| `games.ts` | The net café's clips and trophy plaque |
| `training.ts` | The gym's journey board and training log |

Photos and clips go in `public/img/` (and `public/video/`), referenced as `img/...`.

## Where things are

<details>
<summary>A map of the source</summary>

- `src/director.ts`: the stops and how long each walk between them takes. Start here to change pacing.
- `src/beats.ts`: which part of the walk is which, the clock, the fades and the text slots.
- `src/dialogue.ts`: the lines said along the way.
- `src/sound.ts`: the soundscape and its mixer.
- `src/shops.ts`: the ten shops along Jardine's Bazaar, which side and how far along. Five hold the
  site's sections; the rest dress the lane.
- `src/scenes/city.ts`: the station, the train, the stairs, Hennessy Road, the lane and the taxi.
- `src/scenes/buildings.ts`: the real buildings and roads from the map.
- `src/scenes/shops3d.ts`: one shop inside and out; `src/scenes/interiors/` furnishes each of the five.
- `src/visit.ts` and `src/pages.ts`: going into a shop, and the pages its things open into.
- `src/scenes/bridge.ts`: the taxi ride. The taxi stays still and the bridge loops past it.
- `src/scenes/summit.ts`: the lookout at sunrise.
- `src/scenes/far.ts`: the distant skyline, its windows lighting up and going dark.
- `src/common.ts`: rain, the taxi body and interior, and the sky dome.
- `src/puddles.ts`: rain rings on the street's reflections.
- `src/textures.ts`: every texture, drawn on canvases at load time.
- `src/main.ts`: renderer, glow, scrolling, the overlay and clicking on shops.
- `docs/shop-build-plans.md`: how each shop was planned and built.

</details>

<details>
<summary>Refreshing the map data</summary>

`src/data/causeway-bay.json` is generated from an OpenStreetMap export by
`scripts/osm-convert.mjs`. Download the area from the Overpass API (buildings, highways and
railways in the box 22.2755,114.1780 to 22.2850,114.1905) and run:

```sh
node scripts/osm-convert.mjs path/to/overpass.json
```

The credit line on the page is required by the map licence; keep it.

</details>
