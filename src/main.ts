import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { BEATS, SLOTS, clockAt, fadeAt, minutesAt, sceneAt, type SceneId } from './beats'
import { Dialogue, MOMENTS, OPENING, type Line } from './dialogue'
import { Sound, type MixGroup } from './sound'
import { Director } from './director'
import type { World } from './common'
import { buildBridge } from './scenes/bridge'
import { buildCity } from './scenes/city'
import { buildSummit } from './scenes/summit'
import { addRelief } from './textures'
import { closeTitle, fadeLoader, waitForEnter } from './loader'
import { SHOPS } from './shops'
import { Visitor } from './visit'

const params = new URLSearchParams(location.search)
const lowTier =
  params.get('tier') === 'low' ||
  (params.get('tier') !== 'high' && (matchMedia('(pointer: coarse)').matches || innerWidth < 760))
const debug = params.has('debug')
const freeze = params.has('freeze')

const $ = <T extends HTMLElement>(sel: string): T => {
  const el = document.querySelector<T>(sel)
  if (!el) throw new Error(`missing ${sel}`)
  return el
}

// ---- renderer and post ----------------------------------------------------------------------------
const canvas = $<HTMLCanvasElement>('#gl')
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !lowTier, powerPreference: 'high-performance' })
/** The sharpest the screen can use, and the current setting, which adapts to frame time. */
const maxRatio = Math.min(devicePixelRatio, lowTier ? 1.5 : 2)
let ratio = maxRatio
renderer.setPixelRatio(ratio)
renderer.setSize(innerWidth, innerHeight)
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.18
renderer.info.autoReset = false
renderer.outputColorSpace = THREE.SRGBColorSpace

const camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.1, 9000)

const worlds: Record<SceneId, World> = {
  city: buildCity(renderer, lowTier),
  bridge: buildBridge(renderer, lowTier),
  summit: buildSummit(renderer, lowTier),
}

// Multisampled render target: the composer bypasses the canvas's own antialiasing, so without this
// every edge would be jagged. Four samples on desktop; phones rely on the lower pixel budget.
const target = new THREE.WebGLRenderTarget(innerWidth * ratio, innerHeight * ratio, {
  type: THREE.HalfFloatType,
  samples: lowTier ? 0 : 4,
})
const composer = new EffectComposer(renderer, target)
const renderPass = new RenderPass(worlds.city.scene, camera)
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.3, 0.22, 1.35)
if (lowTier) bloom.resolution.set(innerWidth / 2, innerHeight / 2)
composer.addPass(renderPass)
composer.addPass(bloom)
composer.addPass(new OutputPass())
// The film grade, on the finished (tone-mapped) picture: split toning (teal shadows and warm
// magenta highlights at night, violet shadows and gold highlights at sunrise), a gentle S-curve,
// a touch more colour, a soft vignette and fine animated grain, stronger in the shadows.
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uSeed: { value: 0 }, uDawn: { value: 0 }, uAspect: { value: 1 } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uSeed;
    uniform float uDawn;
    uniform float uAspect;
    varying vec2 vUv;
    float hash(vec2 p) {
      vec3 q = fract(vec3(p.xyx) * 0.1031);
      q += dot(q, q.yzx + 33.33);
      return fract((q.x + q.y) * q.z);
    }
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      // Split toning.
      vec3 shadow = mix(vec3(-0.018, 0.010, 0.032), vec3(0.004, -0.004, 0.026), uDawn);
      vec3 high = mix(vec3(0.030, -0.006, 0.018), vec3(0.040, 0.016, -0.026), uDawn);
      c += shadow * (1.0 - smoothstep(0.0, 0.45, l)) + high * smoothstep(0.45, 1.0, l);
      // A gentle S-curve, and a little more saturation.
      c = clamp(c, 0.0, 1.0);
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.22);
      l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, 1.08);
      // Vignette, round whatever the screen's shape.
      vec2 d = (vUv - 0.5) * vec2(max(uAspect, 1.0), max(1.0 / uAspect, 1.0));
      c *= 1.0 - 0.32 * smoothstep(0.3, 0.9, length(d));
      // Grain: new every frame, fine, and mostly in the darker tones.
      vec2 px = gl_FragCoord.xy;
      float g = hash(px + uSeed * 917.0) + hash(px * 1.37 - uSeed * 531.0) - 1.0;
      c += g * 0.03 * (1.0 - 0.7 * smoothstep(0.1, 0.8, l));
      gl_FragColor = vec4(c, 1.0);
    }
  `,
})
composer.addPass(grade)

/** Portrait screens widen the view instead of changing the path. */
function fitFov() {
  const aspect = innerWidth / innerHeight
  camera.fov = aspect >= 1 ? 58 : Math.min(88, 58 / Math.pow(aspect, 0.55))
  camera.aspect = aspect
  camera.updateProjectionMatrix()
}
fitFov()
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight)
  composer.setSize(innerWidth, innerHeight)
  fitFov()
  for (const w of Object.values(worlds)) w.resize?.(innerWidth, innerHeight)
})

// ---- scrolling ------------------------------------------------------------------------------------
// The page doesn't scroll. A scroll, swipe, key or the Next button asks for the next stop and
// the walk there plays out on its own (director.ts).
const director = new Director()
const progress = () => director.t
const clockNow = () => performance.now() / 1000

// Lines of dialogue along the bottom. While one is on screen, every way of moving on (scroll,
// swipe, key, click) reads the next line instead.
const dialogue = new Dialogue(
  $('[data-ui="dialogue"]'),
  $('[data-ui="dialogue-name"]'),
  $('[data-ui="dialogue-text"]'),
  $('[data-ui="dialogue-live"]'),
  () => director.speed,
)

/** Whether the opening lines are still to play (they wait for the first title to close). */
let openingPending = false
/** Whether the opening lines haven't come up yet: until they have, you can't leave the platform. */
let openingDue = false
const seek = params.get('t')
if (seek !== null) director.jump(Number(seek))
/** Set once the loading screen has lifted: titles and the opening wait for it. */
let started = false
/** The walk begins: the first title, the train leaving, the opening lines. */
function begin() {
  started = true
  if (seek !== null) return
  // The doors' chime; the doors slide shut as it sounds, and then the last train pulls out.
  setTimeout(() => sound.doorChime(), 400)
  setTimeout(() => director.next(clockNow()), 900)
  openingPending = true // the opening lines play once the first title has closed
  openingDue = true
}

// Scrolling, swiping and the arrow keys move the walk on or back, but not while someone is
// talking: each line has to be clicked through first (the box gives a little shake to say so).
const forward = () => {
  if (!started) return // not while the loading screen is up
  if (dialogue.active) return dialogue.nudge()
  // On the platform, the opening lines come (and are read) before you head up the stairs.
  if (openingDue && director.t < 0.13) return
  // Inside a shop, a step takes you back out to the lane first.
  if (visitor.active) return visitor.leave()
  closeShop()
  director.next(clockNow())
}
const back = () => {
  if (!started) return
  if (dialogue.active) return dialogue.nudge()
  if (visitor.active) return visitor.leave()
  closeShop()
  director.prev(clockNow())
}

// Wheel and trackpad: one gesture, one step. A gesture ends when the wheel has been quiet for
// a moment, so a trackpad's long momentum tail doesn't trigger several steps.
let wheelSum = 0
let wheelArmed = true
let wheelQuiet = 0
addEventListener(
  'wheel',
  (e) => {
    if ((e.target as HTMLElement | null)?.closest?.('[data-ui="panel"], [data-ui="mixer"], [data-ui="reader"]')) return
    e.preventDefault()
    clearTimeout(wheelQuiet)
    wheelQuiet = window.setTimeout(() => {
      wheelArmed = true
      wheelSum = 0
    }, 260)
    if (!wheelArmed) return
    wheelSum += e.deltaY
    if (Math.abs(wheelSum) > 40) {
      wheelArmed = false
      if (wheelSum > 0) forward()
      else back()
    }
  },
  { passive: false },
)
// Touch: a swipe up moves on, a swipe down goes back.
let touchY: number | null = null
addEventListener(
  'touchstart',
  (e) => {
    // Scrolling a book's page isn't a step.
    const inBook = (e.target as HTMLElement | null)?.closest?.('[data-ui="reader"]')
    touchY = inBook ? null : (e.touches[0]?.clientY ?? null)
  },
  { passive: true },
)
addEventListener('touchend', (e) => {
  const y = e.changedTouches[0]?.clientY
  if (touchY === null || y === undefined) return
  const dy = touchY - y
  if (Math.abs(dy) > 45) (dy > 0 ? forward : back)()
  touchY = null
})
addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
  if (['ArrowDown', 'ArrowRight', 'PageDown', ' ', 'Enter'].includes(e.key) && !(e.target instanceof HTMLButtonElement)) {
    e.preventDefault()
    // Enter and Space are the keyboard's click: they read on through the dialogue.
    if (dialogue.active && (e.key === ' ' || e.key === 'Enter')) return dialogue.advance()
    forward()
  } else if (['ArrowUp', 'ArrowLeft', 'PageUp'].includes(e.key)) {
    e.preventDefault()
    back()
  }
})

// ---- sound ----------------------------------------------------------------------------------------
// Browsers allow sound only after a click, tap or key, so it starts on the first one.
const sound = new Sound()
const soundButton = $<HTMLButtonElement>('[data-ui="sound"]')
const showSound = () => {
  soundButton.setAttribute('aria-pressed', String(sound.running))
  soundButton.setAttribute('aria-label', sound.running ? 'Sound on; press to mute' : 'Sound off; press to turn on')
}
for (const type of ['pointerdown', 'keydown', 'touchend'] as const) {
  addEventListener(type, (e) => {
    // (The speaker button decides for itself.)
    if ((e.target as Element | null)?.closest?.('[data-ui="sound"]')) return
    sound.unlock()
    setTimeout(showSound, 100)
  }, { capture: true })
}
soundButton.addEventListener('click', (e) => {
  e.stopPropagation()
  sound.setEnabled(!sound.running)
  setTimeout(showSound, 100)
})
showSound()

// The taxi's radio, projected onto your window on the bridge: the playlist, and a click on a song
// or a control plays it (turning the sound on, if it was off).
const radio = sound.radio

// The volume menu under the speaker: one slider per kind of sound, the music's shared with the
// hologram's own slider.
const mixInputs = [...document.querySelectorAll<HTMLInputElement>('[data-mix]')]
const mixValue = (key: string) => (key === 'music' ? radio.volume : sound.mix[key as MixGroup])
const showMix = (key: string) => {
  const v = Math.round(mixValue(key) * 100)
  const input = mixInputs.find((i) => i.dataset.mix === key)
  if (input && document.activeElement !== input) input.value = String(v)
  const out = document.querySelector(`[data-mix-value="${key}"]`)
  if (out) out.textContent = String(v)
  input?.setAttribute('aria-label', `${input.closest('label')?.querySelector('.mixer-name')?.textContent ?? key} volume`)
}
for (const input of mixInputs) {
  const key = input.dataset.mix!
  showMix(key)
  input.addEventListener('input', () => {
    const v = Number(input.value) / 100
    if (key === 'music') radio.volume = v
    else sound.setMix(key as MixGroup, v)
    showMix(key)
  })
}
const hologram = worlds.bridge.hologram
if (hologram) {
  hologram.onAction = (a) => {
    if (!sound.enabled) {
      sound.setEnabled(true)
      setTimeout(showSound, 100)
    }
    if (a.kind === 'volume') {
      radio.volume = a.value
      showMix('music')
    }
    else if (a.kind === 'track') radio.go(a.index)
    else if (a.kind === 'prev') radio.prev()
    else if (a.kind === 'next') radio.next()
    else radio.toggle()
  }
}
let holoLast = 0

// ---- overlay --------------------------------------------------------------------------------------
const clock = $<HTMLButtonElement>('[data-ui="clock"]')
const hourHand = $('[data-ui="hour"]')
const minuteHand = $('[data-ui="minute"]')
const fade = $('#fade')
const credit = $('.credit')
credit.classList.add('away')
const next = $<HTMLButtonElement>('[data-ui="next"]')
const slots = [...document.querySelectorAll<HTMLElement>('[data-slot]')]
// Section titles open in the middle of the screen as you come into a section, stay a moment and
// close. They wait for any dialogue on screen to finish first.
const TITLE_HOLD = 4300
let titleSection: string | null = null
let titlePending: string | null = null
let titleTimer = 0
/** A title card opens, its name blinks twice, then it closes: the blink starts BLINK_LEAD ms before it closes. */
const BLINK_LEAD = 700
let blinkTimer = 0
/** Whether a title card is up (lines wait for it to close). */
let titleOpen = false
const showTitle = (name: string | null) => {
  titleOpen = name !== null
  clearTimeout(blinkTimer)
  for (const el of slots) {
    el.classList.toggle('show', el.dataset.slot === name)
    el.classList.remove('blink')
  }
}
const panel = $('[data-ui="panel"]')
const panelKicker = $('[data-ui="panel-kicker"]')
const panelTitle = $('[data-ui="panel-title"]')
const panelBody = $('[data-ui="panel-body"]')
const shopList = $<HTMLUListElement>('[data-ui="shop-list"]')
const debugBox = $('[data-ui="debug"]')
// The tip in the lane: shown while the shops are open; it opens by itself each time you reach them,
// for a few seconds, and the dot toggles it.
const tip = $('[data-ui="tip"]')
const tipDot = $<HTMLButtonElement>('[data-ui="tip-dot"]')
let tipTimer = 0
const openTip = (open: boolean) => {
  tip.classList.toggle('open', open)
  tipDot.setAttribute('aria-expanded', String(open))
}
tipDot.addEventListener('click', (e) => {
  e.stopPropagation()
  clearTimeout(tipTimer)
  openTip(!tip.classList.contains('open'))
})
debugBox.hidden = !debug

next.addEventListener('click', forward)
// Pressing the clock speeds the night up (1×, 2×, 3×, then back); the face reddens as it does.
const SPEEDS = [1, 2, 3]
let clockLabel = ''
const labelClock = (t: number) => {
  const speed = director.speed === 1 ? 'Normal speed; press to speed up.' : `${director.speed} times speed; press to change.`
  const label = `${clockAt(t)}. ${speed}`
  if (label !== clockLabel) clock.setAttribute('aria-label', (clockLabel = label))
}
// The parts of the night, beside the clock: click one to go straight there.
const chapterButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-jump]')]
// Going there fades through black: out, jump while it's dark, then back in.
const jumpFade = $('#jump-fade')
let jumping = false
for (const b of chapterButtons) {
  b.addEventListener('click', (e) => {
    e.stopPropagation()
    b.blur()
    if (jumping) return
    jumping = true
    jumpFade.classList.add('on')
    window.setTimeout(() => {
      closeShop()
      visitor.reset()
      while (dialogue.active) dialogue.advance()
      director.jump(Number(b.dataset.jump))
      // A moment in the dark, so the new place has drawn before it fades up.
      window.setTimeout(() => {
        jumpFade.classList.remove('on')
        window.setTimeout(() => (jumping = false), 800)
      }, 350)
    }, 520)
  })
}
clock.addEventListener('click', () => {
  director.speed = SPEEDS[(SPEEDS.indexOf(director.speed) + 1) % SPEEDS.length]!
  clock.dataset.speed = String(director.speed)
  labelClock(director.t)
})

function openShop(id: string) {
  const i = SHOPS.findIndex((s) => s.id === id)
  const shop = SHOPS[i]
  if (!shop) return
  // The shops furnished inside: the camera goes in instead.
  const visit = worlds.city.visits?.[id]
  if (visit) {
    closeShop()
    visitor.enter(visit)
    return
  }
  // The bell over the shop door as you go in.
  if (panel.hidden) sound.doorbell()
  panelKicker.textContent = `Shop ${String(i + 1).padStart(2, '0')} · placeholder`
  panelTitle.textContent = `${shop.sign} ${shop.signEn.charAt(0)}${shop.signEn.slice(1).toLowerCase()}`
  panelBody.textContent = `${shop.section}. Coming soon.`
  panel.style.setProperty('--accent', shop.color)
  panel.hidden = false
  $<HTMLButtonElement>('[data-ui="panel-close"]').focus({ preventScroll: true })
}
function closeShop() {
  panel.hidden = true
}
$('[data-ui="panel-close"]').addEventListener('click', closeShop)
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return
  if (!visitor.escape()) closeShop()
})

for (const shop of SHOPS) {
  const li = document.createElement('li')
  const b = document.createElement('button')
  b.type = 'button'
  b.textContent = worlds.city.visits?.[shop.id]
    ? `Go into shop: ${shop.signEn.toLowerCase()}`
    : `Open shop: ${shop.signEn.toLowerCase()} (placeholder)`
  b.addEventListener('click', () => openShop(shop.id))
  li.append(b)
  shopList.append(li)
}

// ---- going into a shop ----------------------------------------------------------------------------
// The camera glides in, the shelves you can click glow, and a book comes off one and opens (visit.ts).
const visitor = new Visitor(camera, worlds.city.scene, sound, {
  layer: $('[data-ui="visit"]'),
  back: $<HTMLButtonElement>('[data-ui="visit-back"]'),
  spots: $('[data-ui="visit-spots"]'),
  reader: $('[data-ui="reader"]'),
  frame: $('[data-ui="reader-spread"]'),
  close: $<HTMLButtonElement>('[data-ui="reader-close"]'),
})
let visitLast = 0

// ---- picking the shop signs -----------------------------------------------------------------------
const ray = new THREE.Raycaster()
const pointer = new THREE.Vector2()
let pointerSeen = false
let hovered: string | null = null
addEventListener('pointermove', (e) => {
  pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1)
  pointerSeen = true
})
const shopsOpen = (t: number) => t > BEATS.cross[1] - 0.02 && t < BEATS.shops[1]
/** The point on the radio's hologram under the pointer, if it's showing. */
function holoAt(t: number): THREE.Vector2 | null {
  if (!pointerSeen || !hologram || sceneAt(t) !== 'bridge' || !hologram.mesh.visible) return null
  ray.setFromCamera(pointer, camera)
  return ray.intersectObject(hologram.mesh, false)[0]?.uv ?? null
}
function pick(t: number): string | null {
  if (!pointerSeen || !shopsOpen(t)) return null
  ray.setFromCamera(pointer, camera)
  const hit = ray.intersectObjects(worlds.city.pickables, false)[0]
  return (hit?.object.userData.shop as string | undefined) ?? null
}
/** The link under the pointer (the handles painted on the summit's rail), if any. */
function linkAt(t: number): string | null {
  const links = worlds[sceneAt(t)].links
  if (!pointerSeen || !links?.length || fadeAt(t) > 0.5) return null
  ray.setFromCamera(pointer, camera)
  return (ray.intersectObjects(links, false)[0]?.object.userData.link as string | undefined) ?? null
}
// Dragging the hologram's volume slider.
canvas.addEventListener('pointerdown', (e) => {
  pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1)
  pointerSeen = true
  const uv = holoAt(progress())
  if (uv && hologram?.press(uv)) canvas.setPointerCapture(e.pointerId)
})
canvas.addEventListener('pointermove', (e) => {
  if (!hologram?.dragging) return
  pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1)
  hologram.drag(holoAt(progress()))
})
for (const type of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(type, () => hologram?.release())
canvas.addEventListener('click', (e) => {
  if (dialogue.active) return dialogue.advance()
  pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1)
  pointerSeen = true
  if (visitor.active) return visitor.clickAt(pointer)
  const t = progress()
  const uv = holoAt(t)
  if (uv && hologram?.click(uv)) return
  const link = linkAt(t)
  if (link) {
    window.open(link, '_blank', 'noopener')
    return
  }
  const id = pick(t)
  if (id) openShop(id)
})

// Relief for every textured surface (grout, window recesses, paving joints), then compile every
// scene's shaders up front, so moving between scenes doesn't hitch.
for (const w of Object.values(worlds)) addRelief(w.scene)
for (const w of Object.values(worlds)) renderer.compile(w.scene, camera)

// ---- adaptive quality -------------------------------------------------------------------------------
// Watch the frame time. If the device struggles, render fewer pixels; if it has headroom, more.
// A sharp image on a fast laptop, a smooth one on a slow phone, and less battery either way.
let lastMs = 0
let avg = 16.7
// Ignore the first seconds: loading and shader compiling make early frames slow, and reacting to
// them changed the resolution twice right at the start (each change flashed the screen).
let checkAt = performance.now() + 6000
let pending: number | null = null
function adapt(ms: number) {
  const dt = ms - lastMs
  lastMs = ms
  if (dt <= 0 || dt > 250 || document.hidden) return
  avg += (dt - avg) * 0.05
  if (ms < checkAt) return
  let next = ratio
  if (avg > 22 && ratio > 1) next = Math.max(1, ratio - 0.25)
  else if (avg < 13 && ratio < maxRatio) next = Math.min(maxRatio, ratio + 0.25)
  // Sharpening back up waits longer than backing off, so it doesn't flip back and forth.
  checkAt = ms + (next > ratio ? 5000 : 2000)
  if (next !== ratio) pending = next
}
/** Apply a resolution change before drawing, so the resized canvas is never shown blank. */
function applyPending() {
  if (pending === null) return
  ratio = pending
  pending = null
  renderer.setPixelRatio(ratio)
  composer.setPixelRatio(ratio)
  composer.setSize(innerWidth, innerHeight)
  for (const w of Object.values(worlds)) w.resize?.(innerWidth, innerHeight)
}

// ---- the loop -------------------------------------------------------------------------------------
let active: SceneId = 'city'
let frames = 0
let fpsAt = performance.now()
let fps = 0

/** While the loading screen's title closes, the city isn't drawn: the screen hides it anyway, and
 * leaving the page idle keeps the closing animation smooth. */
let renderPaused = false
/** Lines waiting to be said, the ones already said, and t at the last frame. */
const queued: Line[] = []
const said = new Set<(typeof MOMENTS)[number]>()
let lastT: number | null = null

function frame(ms: number) {
  if (renderPaused) {
    requestAnimationFrame(frame)
    return
  }
  director.waiting = dialogue.active || queued.length > 0
  director.paused = visitor.active
  director.update(ms / 1000)
  renderer.info.reset()
  const t = progress()
  const time = freeze ? 12 : ms / 1000

  const id = sceneAt(t)
  if (id !== active) {
    active = id
    renderPass.scene = worlds[id].scene
    camera.far = id === 'summit' ? 14000 : 9000
    camera.updateProjectionMatrix()
    closeShop()
    visitor.reset()
  }
  // Depth precision: out on the summit the view spans kilometres from a rail a metre away, so the
  // near plane can sit further out; inside the taxi (anywhere) it has to be close.
  const near = id === 'summit' && t > 0.884 ? 0.6 : 0.1
  if (camera.near !== near) {
    camera.near = near
    camera.updateProjectionMatrix()
  }
  worlds[id].update(t, time, camera)
  sound.update(t, camera.position)
  // Inside a shop the camera goes on in from where the walk left it (after the sound has had the
  // walk's position: only the camera goes in, so no footsteps).
  visitor.update(Math.min(0.1, visitLast ? (ms - visitLast) / 1000 : 0), ms / 1000)
  visitLast = ms

  // Overlay.
  const minutes = minutesAt(t)
  minuteHand.setAttribute('transform', `rotate(${((minutes % 60) * 6).toFixed(2)} 16 16)`)
  hourHand.setAttribute('transform', `rotate(${(((minutes / 60) % 12) * 30).toFixed(2)} 16 16)`)
  labelClock(t)
  fade.style.opacity = String(fadeAt(t))
  // While resting at a stop, invite the next step; while walking, stay out of the way.
  const resting = !director.busy && director.index > 0 && !director.atEnd
  // No titles until the walk has begun and the last train has pulled out (it's gone into the
  // tunnel by t 0.1): you watch it go first, then the station's name comes up.
  const section = started && t >= 0.1 ? (SLOTS.find(([, a, b]) => t >= a && t < b)?.[0] ?? null) : null
  if (section !== titleSection) {
    titleSection = section
    titlePending = section
    clearTimeout(titleTimer)
    showTitle(null)
    // The radio waits for the bridge's title to come and go (see below).
    sound.radioCue = false
  }
  if (titlePending && !dialogue.active) {
    const name = titlePending
    showTitle(name)
    titlePending = null
    // Open (its name is in by about 1.6 s), two blinks, then close.
    const hold = TITLE_HOLD / director.speed
    const blinkAt = Math.max(hold - BLINK_LEAD, 1600)
    blinkTimer = window.setTimeout(() => {
      for (const el of slots) if (el.dataset.slot === name) el.classList.add('blink')
    }, blinkAt)
    titleTimer = window.setTimeout(() => {
      showTitle(null)
      // As the first title closes, you watch the train go.
      if (name === 'station' && openingPending) {
        openingPending = false
        window.setTimeout(() => {
          openingDue = false
          dialogue.play(OPENING)
        }, 900)
      }
      // Once the bridge's title has closed (its brackets take about 0.8 s), the hologram comes up
      // on your window and the radio starts.
      if (name === 'bridge') {
        window.setTimeout(() => {
          if (titleSection === 'bridge') sound.radioCue = true
        }, 800)
      }
    }, blinkAt + BLINK_LEAD)
  }
  // Lines along the way: said once, as the walk passes their point going forward (a jump of more
  // than a step skips them), and only once any title card has closed.
  if (started && lastT !== null && t > lastT && t - lastT < 0.02) {
    for (const m of MOMENTS) if (!said.has(m) && lastT < m.at && t >= m.at - 1e-9) {
      said.add(m)
      queued.push(...m.lines)
    }
  }
  lastT = t
  if (queued.length && !dialogue.active && !titleOpen && !titlePending && !jumping) {
    dialogue.play(queued.splice(0))
  }
  for (const b of chapterButtons) {
    const here = b.dataset.part === (sceneAt(t) === 'city' ? (t < 0.13 ? 'station' : 'street') : sceneAt(t))
    if ((b.getAttribute('aria-current') === 'true') !== here) b.setAttribute('aria-current', String(here))
  }
  const invite = resting && !dialogue.active && !visitor.active
  if (next.hidden === invite) next.hidden = !invite
  shopList.hidden = !shopsOpen(t) || visitor.active
  // The OpenStreetMap credit, for the street's map: from coming up the stairs until the taxi
  // pulls away.
  const onStreet = t > 0.15 && t < 0.64
  if (credit.classList.contains('away') === onStreet) credit.classList.toggle('away', !onStreet)
  if (hologram) {
    // The projector comes on once the bridge has faded in, and stays on for the ride over it.
    const now = ms / 1000
    hologram.update(
      { index: radio.index, playing: radio.playing, progress: radio.progress, seconds: radio.seconds, volume: radio.volume },
      id === 'bridge' && t < 0.84 && fadeAt(t) < 0.15 && sound.radioCue,
      now,
      Math.min(0.1, now - holoLast),
    )
    holoLast = now
  }
  const tipShown = shopsOpen(t) && !dialogue.active && !visitor.active
  if (tip.hidden === tipShown) {
    tip.hidden = !tipShown
    clearTimeout(tipTimer)
    openTip(tipShown)
    if (tipShown) tipTimer = window.setTimeout(() => openTip(false), 6000)
  }
  if (!shopsOpen(t) && !panel.hidden) closeShop()

  hovered = visitor.active ? null : pick(t)
  const overSpot = visitor.active && visitor.hover(pointerSeen ? pointer : null)
  const overHolo = hologram ? hologram.point(holoAt(t)) : false
  document.body.classList.toggle('hovering', hovered !== null || overSpot || overHolo || linkAt(t) !== null)

  grade.uniforms.uSeed!.value = Math.random()
  grade.uniforms.uAspect!.value = innerWidth / innerHeight
  // The grade warms as the sun comes up at the summit.
  grade.uniforms.uDawn!.value = Math.min(1, Math.max(0, (t - 0.912) / (1 - 0.912)))
  applyPending()
  composer.render()
  adapt(ms)

  if (debug) {
    frames++
    if (ms - fpsAt > 500) {
      fps = Math.round((frames * 1000) / (ms - fpsAt))
      frames = 0
      fpsAt = ms
    }
    const info = renderer.info.render
    const p = camera.position
    debugBox.textContent =
      `t ${t.toFixed(3)}  ${id}\nfps ${fps}  calls ${info.calls}  tris ${(info.triangles / 1000).toFixed(0)}k\n` +
      `cam ${p.x.toFixed(1)} ${p.y.toFixed(1)} ${p.z.toFixed(1)}  tier ${lowTier ? 'low' : 'high'}  dpr ${ratio}`
  }
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)

// Everything is built and compiled. Let frames draw behind the loading screen for a moment:
// textures and buffers go up to the GPU on the first ones, and once those are past, how long the
// rest take decides the resolution. So any change of resolution happens here, out of sight, and
// never pops the picture once the walk is on screen.
const warmFrames: number[] = []
let warmLast = 0
const warmStart = performance.now()
checkAt = Infinity
const warmUp = (ms: number) => {
  if (warmLast) warmFrames.push(ms - warmLast)
  warmLast = ms
  if (warmFrames.length < 45 && ms - warmStart < 1600) return void requestAnimationFrame(warmUp)
  const steady = warmFrames
    .slice(8)
    .filter((d) => d > 0 && d < 250)
    .sort((a, b) => a - b)
  if (steady.length >= 8) {
    // Pixels cost roughly the square of the ratio: scale it to fit a 60 fps frame, only ever down.
    const median = steady[steady.length >> 1]!
    const fit = Math.max(1, Math.min(maxRatio, Math.floor(ratio * Math.sqrt(16.7 / median) * 4) / 4))
    if (fit < ratio) pending = fit
  }
  // Resize now, while the screen still covers everything, and let one frame draw at the new size;
  // then close the title with the page otherwise idle, and draw again for the fade.
  applyPending()
  requestAnimationFrame(() =>
    requestAnimationFrame(async () => {
      renderPaused = true
      // Wait for the visitor: their click starts the sound, so the night begins with it.
      await waitForEnter()
      sound.unlock()
      showSound()
      await closeTitle()
      renderPaused = false
      await fadeLoader()
      // Keep watching from here, but give the walk time to settle first.
      checkAt = performance.now() + 10000
      begin()
    }),
  )
}
requestAnimationFrame(warmUp)

// Dev hook for checking frames from the console or a test script.
Object.assign(window, {
  __scene: {
    director,
    camera,
    renderer,
    worlds,
    progress,
    sound,
    THREE,
    /** Jump to the stop at or before t (testing). */
    go: (t: number) => director.jump(t),
  },
})
