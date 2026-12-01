import * as THREE from 'three'
import { rain, sky, type World } from '../common'
import { buildTaxi, EYE, SIDE_GLASS_X } from '../taxi'
import { Hologram } from '../hologram'
import { events, type CarPass } from '../events'
import { flyby } from '../plane'
import { tickRain } from '../glassRain'
import { rng } from '../textures'
import { building, lightColor, lights, ridge, towers, type Placement } from './far'
import { ledPanels } from './panels'
import { mirrorWater, reflectable, REFLECT, skyEnvironment } from '../reflection'

/*
 * The taxi crosses a long cable-stayed bridge at blue hour. The taxi never moves: the world runs
 * past it on a loop (a treadmill), so the ride lasts as long as the visitor wants. Every moving
 * thing's position is a closed form of wall-clock time, wrapped into a window of length LOOP.
 *
 * Bridge space: deck surface at y = 0, water at y = -40, the taxi in the left carriageway (Hong
 * Kong drives on the left) at x = -6, facing -z.
 */

const SPEED = 24 // m/s, about 86 km/h
const LOOP = 3200
const Z_MIN = -3000
// Low enough that, from the back seat, a band of harbour shows between the deck's edge and the
// far shore, with the skyline mirrored in it.
const WATER_Y = -40
/** The taxi sits in the left lane; you look out from its back seat. */
/*
 * The road: two lanes each way (traffic keeps left), a median with the pylons, hard shoulders.
 * Across the deck: median edge lines at ±1.6, lane dividers at ±5.3, edge lines at ±9, parapets
 * at ±10.6. The taxi is in the inner lane of the left carriageway; faster cars overtake on its
 * left, in the outer lane, right past your window.
 */
const DECK_W = 22
const INNER = 3.45
const OUTER = 7.15
const CAR = new THREE.Vector3(-INNER, 0, 0)
/** You lean toward the left window, a little left of the usual eye point. */
const WINDOW_SEAT = CAR.clone().add(EYE).add(new THREE.Vector3(-0.22, -0.04, 0.02))

const wrap = (z: number) => ((((z - Z_MIN) % LOOP) + LOOP) % LOOP) + Z_MIN

export function buildBridge(renderer: THREE.WebGLRenderer, lowTier: boolean): World {
  const scene = new THREE.Scene()
  // Well past midnight: one even, dark sky, with the haze the same colour, so the far city
  // fades into the night instead of into a pale band along the horizon.
  const NIGHT_SKY = 0x0a1222
  scene.background = new THREE.Color(NIGHT_SKY)
  scene.fog = new THREE.FogExp2(NIGHT_SKY, 0.0004)
  const r = rng(77)

  const sk = sky(5000)
  sk.uniforms.uTop.value.set(NIGHT_SKY)
  sk.uniforms.uHorizon.value.set(NIGHT_SKY)
  sk.uniforms.uBottom.value.set(NIGHT_SKY)
  sk.uniforms.uSunSize.value = 0
  scene.add(sk.mesh)
  const hills = ridge(4300, -40, 850, 5, 0x0a0f1a)
  scene.add(hills)
  // Enough light to read the night by: a cool fill from the sky, and the city's glow off the low
  // cloud, falling on the faces of the towers that look toward the bridge so they keep their shape.
  scene.add(new THREE.HemisphereLight(0x6a86bd, 0x1a1c26, 1.6))
  const glow = new THREE.DirectionalLight(0x9db0dc, 0.8)
  glow.position.set(700, 900, 450)
  scene.add(glow)

  const movers: Array<(offset: number) => void> = []

  // ---- water and distant land -------------------------------------------------------------------
  // Calm water: it mirrors the blue-hour sky, brightest where you look flattest across it.
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x0a1424,
    roughness: 0.14,
    metalness: 0,
    envMap: skyEnvironment(renderer, sk).update(),
  })
  const water = new THREE.Mesh(new THREE.PlaneGeometry(12000, 12000), waterMat)
  water.rotation.x = -Math.PI / 2
  water.position.y = WATER_Y
  scene.add(water)
  const landMat = new THREE.MeshStandardMaterial({ color: 0x0b0d12, roughness: 1 })
  for (const side of [-1, 1]) {
    const land = new THREE.Mesh(new THREE.BoxGeometry(2400, 6, 9000), landMat)
    land.position.set(side * (380 + 1200), WATER_Y + 1, -1500)
    scene.add(land)
  }

  // Cities on both shores: towers and streetlights, running past on the loop.
  // Buildings on a street grid along both shores: offices on the waterfront, estates behind
  // them, older low streets further back.
  const places: Placement[] = []
  const CELL = LOOP / 66
  const density = lowTier ? 0.5 : 1
  for (const side of [-1, 1]) {
    for (let dist = 400; dist < 2200; dist += 48) {
      const p = 0.9 * Math.exp(-(dist - 400) / 800) * density
      for (let cz = Z_MIN; cz < Z_MIN + LOOP - 1; cz += CELL) {
        if (r() > p) continue
        // Leave the port's stretch of the right shore low.
        if (side === 1 && dist < 460) continue
        // Business districts come and go along the shore, as they do in the real harbour.
        const district = 0.5 + 0.5 * Math.sin(cz * 0.0021 + side * 1.3)
        const rise = Math.exp(-(dist - 400) / 450) * (0.45 + 0.55 * district)
        places.push(...building(r, side * (dist + 24), cz + CELL / 2, 46, rise))
      }
    }
  }
  const city = towers(places, WATER_Y + 3, 9)
  scene.add(city.group)
  // Light shows on the office towers across the water, moving with them.
  const show = ledPanels(places, WATER_Y + 3, (scene.fog as THREE.FogExp2).density)
  scene.add(show.group)
  movers.push((off) => {
    for (let i = 0; i < places.length; i++) city.place(i, wrap(places[i]!.z + off))
    city.commit()
    show.place((i) => wrap(places[i]!.z + off))
  })

  const nLights = lowTier ? 3000 : 7000
  const lightBase = new Float32Array(nLights * 3)
  const lightPos = new Float32Array(nLights * 3)
  const lightCol = new Float32Array(nLights * 3)
  const c = new THREE.Color()
  for (let i = 0; i < nLights; i++) {
    const side = r() < 0.5 ? -1 : 1
    // Waterfront roads get a dense string of lights; the rest scatter inland.
    const front = r() < 0.35
    const x = side * (front ? 385 + r() * 25 : 400 + Math.pow(r(), 1.3) * 1800)
    lightBase.set([x, WATER_Y + 4 + r() * (front ? 3 : 40), Z_MIN + r() * LOOP], i * 3)
    lightColor(r, c).toArray(lightCol, i * 3)
  }
  const shoreLights = lights(lightPos, lightCol, 7)
  scene.add(shoreLights)
  movers.push((off) => {
    for (let i = 0; i < nLights; i++) {
      lightPos[i * 3] = lightBase[i * 3]!
      lightPos[i * 3 + 1] = lightBase[i * 3 + 1]!
      lightPos[i * 3 + 2] = wrap(lightBase[i * 3 + 2]! + off)
    }
    shoreLights.geometry.attributes.position!.needsUpdate = true
  })

  // A container port on the right shore: stacks of boxes and red gantry cranes.
  const boxes = 900
  const portBase: Array<[number, number, number, number]> = []
  const port = new THREE.InstancedMesh(new THREE.BoxGeometry(6, 2.6, 12), new THREE.MeshStandardMaterial({ roughness: 0.8 }), boxes)
  const palette = [0x9b2b25, 0x2b5d8c, 0x2f7a4d, 0xb0742a, 0x6b6f75, 0x8a2f5f]
  for (let i = 0; i < boxes; i++) {
    const lane = Math.floor(r() * 12)
    portBase.push([180 + lane * 9, WATER_Y + 4.3 + Math.floor(r() * 4) * 2.6, Z_MIN + r() * LOOP, 0])
    port.setColorAt(i, c.set(palette[Math.floor(r() * palette.length)]!).multiplyScalar(0.6))
  }
  const portLand = new THREE.Mesh(new THREE.BoxGeometry(200, 6, 9000), landMat)
  portLand.position.set(230, WATER_Y + 1, -1500)
  scene.add(port, portLand)
  const pm = new THREE.Matrix4()
  movers.push((off) => {
    portBase.forEach(([x, y, z], i) => {
      pm.makeTranslation(x, y, wrap(z + off))
      port.setMatrixAt(i, pm)
    })
    port.instanceMatrix.needsUpdate = true
  })
  port.frustumCulled = false

  const craneMat = new THREE.MeshStandardMaterial({ color: 0xa3231b, emissive: 0x3a0806, roughness: 0.6 })
  const cranes: THREE.Group[] = []
  for (let i = 0; i < 10; i++) {
    const g = new THREE.Group()
    const leg = new THREE.BoxGeometry(1.2, 50, 1.2)
    for (const [x, z] of [
      [0, -8],
      [0, 8],
      [24, -8],
      [24, 8],
    ] as const) {
      const m = new THREE.Mesh(leg, craneMat)
      m.position.set(x, 25, z)
      g.add(m)
    }
    const boom = new THREE.Mesh(new THREE.BoxGeometry(80, 2.4, 2.4), craneMat)
    boom.position.set(-10, 50, 0)
    g.add(boom)
    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.8, 8, 6),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.4, 0.3) }),
    )
    beacon.position.set(12, 52, 0)
    g.add(beacon)
    g.position.set(165, WATER_Y + 4, Z_MIN + (i / 10) * LOOP)
    g.userData.base = g.position.z
    cranes.push(g)
    scene.add(g)
  }
  movers.push((off) => {
    for (const g of cranes) g.position.z = wrap((g.userData.base as number) + off)
  })

  // ---- the bridge ---------------------------------------------------------------------------------
  const roadCanvas = document.createElement('canvas')
  roadCanvas.width = 256
  roadCanvas.height = 256
  {
    const x = roadCanvas.getContext('2d')
    if (!x) throw new Error('2D canvas unavailable')
    x.fillStyle = '#25272c'
    x.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 3000; i++) {
      const v = 20 + Math.floor(r() * 30)
      x.fillStyle = `rgb(${v},${v},${v + 3})`
      x.fillRect(r() * 256, r() * 256, 2, 2)
    }
    // The texture spans the deck across and DECK_W metres along: dashed lane dividers, solid
    // white edge lines, yellow lines along the median.
    const mx = (m: number) => ((m + DECK_W / 2) / DECK_W) * 256
    x.fillStyle = '#d8d8d0'
    for (const lane of [-5.3, 5.3]) {
      for (let s = 0; s < DECK_W; s += DECK_W / 2) x.fillRect(mx(lane) - 1.5, (s / DECK_W) * 256, 3.5, (4 / DECK_W) * 256)
    }
    for (const edge of [-9, 9]) x.fillRect(mx(edge) - 1.5, 0, 3.5, 256)
    x.fillStyle = '#d6ad1e'
    for (const edge of [-1.6, 1.6]) x.fillRect(mx(edge) - 1.5, 0, 3.5, 256)
  }
  const roadTex = new THREE.CanvasTexture(roadCanvas)
  roadTex.colorSpace = THREE.SRGBColorSpace
  roadTex.wrapS = roadTex.wrapT = THREE.RepeatWrapping
  roadTex.anisotropy = 8
  const DECK_LEN = 3400
  roadTex.repeat.set(1, DECK_LEN / DECK_W)
  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(DECK_W, 3, DECK_LEN),
    [null, null, new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.55, metalness: 0.1 }), null, null, null].map(
      (m) => m ?? new THREE.MeshStandardMaterial({ color: 0x3b3f46, roughness: 0.9 }),
    ),
  )
  deck.position.set(0, -1.5, Z_MIN + DECK_LEN / 2 - 200)
  scene.add(deck)
  movers.push((off) => {
    // The markings run past toward the back of the car.
    roadTex.offset.y = (off / DECK_W) % 1
  })

  // Parapets along the edges and the median, with a post every 4 m so the speed reads.
  const postGeo = new THREE.BoxGeometry(0.25, 1.2, 0.25)
  const postMat = new THREE.MeshStandardMaterial({ color: 0x8d939c, roughness: 0.6, metalness: 0.4 })
  const railXs = [-10.6, -1.1, 1.1, 10.6]
  const POST_STEP = 4
  const postsPer = 160 // 640 m of posts near the taxi; further away they are too small to matter
  const posts = new THREE.InstancedMesh(postGeo, postMat, railXs.length * postsPer)
  posts.frustumCulled = false
  scene.add(posts)
  const railMat = new THREE.MeshStandardMaterial({ color: 0x9aa1ab, roughness: 0.4, metalness: 0.6 })
  for (const x of railXs) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.16, DECK_LEN), railMat)
    rail.position.set(x, 1.15, deck.position.z)
    scene.add(rail)
  }
  const tm = new THREE.Matrix4()
  movers.push((off) => {
    const shift = off % POST_STEP
    let k = 0
    for (const x of railXs) {
      for (let i = 0; i < postsPer; i++) {
        tm.makeTranslation(x, 0.6, 40 - i * POST_STEP + shift)
        posts.setMatrixAt(k++, tm)
      }
    }
    posts.instanceMatrix.needsUpdate = true
  })

  // Lamp posts: every 40 m along both edges and the median.
  const LAMP_STEP = 40
  const lampXs = [-10.2, 0, 10.2]
  const lampsPer = LOOP / LAMP_STEP
  const poleGeo = new THREE.BoxGeometry(0.22, 11, 0.22)
  poleGeo.translate(0, 5.5, 0)
  const headGeo = new THREE.BoxGeometry(1.6, 0.2, 0.5)
  const poles = new THREE.InstancedMesh(poleGeo, postMat, lampXs.length * lampsPer)
  const heads = new THREE.InstancedMesh(
    headGeo,
    new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xffc27a, emissiveIntensity: 5 }),
    lampXs.length * lampsPer * 2,
  )
  poles.frustumCulled = heads.frustumCulled = false
  scene.add(poles, heads)
  movers.push((off) => {
    let p = 0
    let h = 0
    for (const x of lampXs) {
      for (let i = 0; i < lampsPer; i++) {
        const z = wrap(-i * LAMP_STEP + off)
        tm.makeTranslation(x, 0, z)
        poles.setMatrixAt(p++, tm)
        // Median lamps light both carriageways; edge lamps lean over the road.
        const arms = x === 0 ? [-0.9, 0.9] : [x < 0 ? 0.9 : -0.9]
        for (const a of arms) {
          tm.makeTranslation(x + a, 11, z)
          heads.setMatrixAt(h++, tm)
        }
      }
    }
    heads.count = h
    poles.instanceMatrix.needsUpdate = true
    heads.instanceMatrix.needsUpdate = true
  })
  // One warm light that sweeps over the cab each time a lamp passes overhead.
  const sweep = new THREE.PointLight(0xffb36b, 0, 30, 2)
  scene.add(sweep)
  movers.push((off) => {
    const phase = (off % LAMP_STEP) / LAMP_STEP
    sweep.position.set(-9.3, 10.5, -20 + phase * LAMP_STEP)
    sweep.intensity = 320 * Math.pow(Math.sin(phase * Math.PI), 2)
  })

  // Pylons on the median, every 800 m, each with a fan of stay cables.
  const PYLON_STEP = 800
  const pylonMat = new THREE.MeshStandardMaterial({ color: 0x98a1ad, roughness: 0.7, metalness: 0.2 })
  const cableMat = new THREE.LineBasicMaterial({ color: 0xd6deea, transparent: true, opacity: 0.75 })
  const pylons: THREE.Group[] = []
  for (let i = 0; i < LOOP / PYLON_STEP; i++) {
    const g = new THREE.Group()
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 4.2, 230 - WATER_Y, 16), pylonMat)
    shaft.position.y = (230 + WATER_Y) / 2
    g.add(shaft)
    // Uplight wash on the lower shaft.
    const wash = new THREE.Mesh(
      new THREE.CylinderGeometry(4.3, 4.3, 30, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 0.75, 1.1), transparent: true, opacity: 0.18, depthWrite: false }),
    )
    wash.position.y = 15
    g.add(wash)
    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(1.2, 10, 8),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 0.4, 0.3) }),
    )
    beacon.position.y = 231
    g.add(beacon)
    g.userData.beacon = beacon
    const pts: number[] = []
    for (let k = 0; k < 22; k++) {
      const top = 120 + k * 4.5
      const reach = 30 + k * 17
      for (const dir of [-1, 1]) for (const x of [-10.3, 10.3]) pts.push(0, top, 0, x, 1.2, dir * reach)
    }
    const cg = new THREE.BufferGeometry()
    cg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
    g.add(new THREE.LineSegments(cg, cableMat))
    g.userData.base = -300 - i * PYLON_STEP
    pylons.push(g)
    scene.add(g)
  }
  movers.push((off) => {
    for (const g of pylons) g.position.z = wrap((g.userData.base as number) + off)
  })

  // Other traffic: ordinary cars built from the taxi's body, in many colours, without its sign.
  // Faster cars overtake every so often in the outer lane beside you; one keeps its distance
  // ahead in your lane; oncoming cars pass on the other carriageway.
  const paints = [0xe8e8e6, 0x22262e, 0x6a7a8a, 0x2f4a6a, 0x7a1f24, 0xc9c4b8, 0x3a5a4a, 0xb8b8b4, 0x1c1c1e, 0x9a7a4a]
  const traffic = [
    // Overtaking in the outer lane: they come up from behind and pull ahead.
    ...[0, 1, 2, 3].map((i) => ({ lane: -OUTER, dir: -1, z0: 120 - i * 230, v: -(5 + i * 1.3), span: 920 })),
    // Ahead of you in your lane, matching your speed give or take.
    { lane: -INNER, dir: -1, z0: -38, v: 0, span: 0 },
    // Oncoming, both lanes.
    ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ lane: i % 2 ? INNER : OUTER, dir: 1, z0: -i * 190, v: SPEED * 2 + (i % 3) * 3, span: 1520 })),
  ].map((t, i) => {
    const car = buildTaxi({ body: paints[i % paints.length], sign: false, cabin: false, lamps: false })
    car.group.rotation.y = t.dir > 0 ? Math.PI : 0
    scene.add(car.group)
    return { ...t, group: car.group, lastZ: NaN }
  })
  // You sit at about z 0.7: a car going by there is heard (an overtake past your window, or a
  // car on the other carriageway rushing the other way).
  const passAt = CAR.z + 0.7
  const updateTraffic = (time: number) => {
    for (const car of traffic) {
      let z: number
      if (car.span === 0) {
        // Drifts a car length or two back and forth.
        z = car.z0 + Math.sin(time * 0.05) * 6
      } else {
        // Wrap within a window that runs from well behind you to far ahead.
        z = ((((car.z0 + car.v * time - 120) % car.span) + car.span) % car.span) - car.span + 120
      }
      car.group.position.set(car.lane, 0, z)
      if (car.span !== 0 && Math.abs(z - car.lastZ) < 20 && (car.lastZ - passAt) * (z - passAt) <= 0 && car.lastZ !== z) {
        const overtaking = car.dir < 0
        const detail: CarPass = overtaking ? { pan: -0.2, gain: 0.8, quick: false } : { pan: 0.55, gain: car.lane === INNER ? 0.4 : 0.28, quick: true }
        events.dispatchEvent(new CustomEvent('car-pass', { detail }))
      }
      car.lastZ = z
    }
  }

  // A Pearl Pacific airliner crossing the view out of the window every couple of minutes.
  const plane = flyby(new THREE.Vector3(-3020, 520, 1550), new THREE.Vector3(400, 380, -3370), 70, 120, 25)
  scene.add(plane.group)

  // ---- the cab --------------------------------------------------------------------------------------
  const cab = buildTaxi({ rain: true })
  cab.group.position.copy(CAR)
  scene.add(cab.group)
  // The radio's playlist, projected onto the inside of your window.
  const holo = new Hologram()
  const HOLO_Y = 1.185
  holo.mesh.position.set(SIDE_GLASS_X + 0.012, HOLO_Y, 0.63)
  holo.mesh.rotation.y = Math.PI / 2
  cab.doorMount.add(holo.mesh)
  const drops = rain(lowTier ? 800 : 2000, new THREE.Vector3(30, 18, 40), 0.18)
  scene.add(drops.mesh)
  const drift = new THREE.Vector3(0, 0, SPEED * 0.6)
  drops.hole(new THREE.Vector3(CAR.x, 1.0, CAR.z), 2.4)

  // The harbour mirrors the towers, their light shows, the shore lights and the hills, smeared
  // a little by the swell (and every light, so what it mirrors is lit as it is above the water).
  reflectable(city.group, show.group, shoreLights, hills)
  scene.traverse((o) => {
    if ((o as THREE.Light).isLight) o.layers.enable(REFLECT)
  })
  const mirror = mirrorWater(water, waterMat, { scale: lowTier ? 0.35 : 0.5, streak: 0.004, ripple: 0.0025, samples: lowTier ? 0 : 4 })

  const look = new THREE.Vector3()
  return {
    scene,
    pickables: [],
    hologram: holo,
    update(_t, time, camera) {
      const off = time * SPEED
      for (const move of movers) move(off)
      updateTraffic(time)
      const wasUp = plane.group.visible
      plane.update(time)
      if (plane.group.visible && !wasUp) events.dispatchEvent(new CustomEvent('plane', { detail: { duration: 70 } }))
      city.tick(time)
      show.tick(time)
      tickRain(time)
      mirror.tick(time)
      for (const g of pylons) {
        const b = g.userData.beacon as THREE.Mesh
        b.visible = Math.floor(time * 1.2) % 2 === 0
      }
      cab.setFare(31.5 + time * 0.08)

      // You sit by the left window and look out of it, at the harbour and the city: wide open sky
      // and skyline, with room for an overlay (a playlist) in the window. The head drifts a
      // little, slowly, and the car's ride adds a faint shake.
      const yaw = THREE.MathUtils.degToRad(55 + 4 * Math.sin(time * 0.05) + 2 * Math.sin(time * 0.13))
      const pitch = THREE.MathUtils.degToRad(-3 + 1.5 * Math.sin(time * 0.07))
      camera.position.copy(WINDOW_SEAT)
      const shake = Math.sin(time * 9.3) * 0.004 + Math.sin(time * 3.1) * 0.006
      camera.position.y += shake
      // The hologram is light from a projector beside you, which rides with your head more than
      // with the door: it takes most of the shake, so it stays steady in your view.
      holo.mesh.position.y = HOLO_Y + shake * 0.7
      look.set(
        WINDOW_SEAT.x - Math.sin(yaw) * 20,
        WINDOW_SEAT.y + Math.tan(pitch) * 20,
        WINDOW_SEAT.z - Math.cos(yaw) * 20,
      )
      camera.lookAt(look)
      drops.set(time, camera.position, drift)
    },
  }
}
