import * as THREE from 'three'
import type { World } from './common'
import { buildPage } from './pages'
import type { Hotspot, Reveal, Toy } from './scenes/interiors'
import type { Sound } from './sound'

/*
 * Going into a shop. Only the camera goes in (no footsteps: you stay out in the lane): it glides
 * from where you stand to a spot inside (through the door, if the shop has a glass front), and
 * the things you can click there glow. A hotspot either comes to you (a book or a phone leaves its
 * place, flies up and opens) or you go to it (the camera walks up to a screen); either way its
 * content is laid over it in HTML. Esc, the close button or a click beside it puts it back; Esc
 * again, a scroll, or "Back to the street" takes the camera back out.
 */

type Visit = NonNullable<World['visits']>[string]

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const span = (x: number, a: number, b: number) => clamp01((x - a) / (b - a))
const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)
/** Out past the mark and settling back: a book popping off its shelf. */
const pop = (x: number) => {
  const c = 2.0
  return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2)
}
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const UP = new THREE.Vector3(0, 1, 0)
/** Each label's width, measured once it's on screen. */
const chipWidths = new WeakMap<HTMLElement, number>()

/** Seconds to go in and to come back out. */
const IN = 1.8
const OUT = 1.5
/** For something to come to you and go back. */
const FLY_IN = 2.4
const FLY_OUT = 1.7
/** For the camera to walk up to a screen and back. */
const WALK_UP = 1.5
const WALK_BACK = 1.2
/** A flight's timeline: off its place by OFF, in front of you by TO_YOU, then it opens. */
const OFF = 0.22
const TO_YOU = 0.66

interface Reading {
  spot: Hotspot
  /** 0 in its place (or you at your spot) .. 1 open in front of you. */
  p: number
  goal: 0 | 1
  shown: boolean
  /** For something that flies: where it lives, its world pose there, and just off it. */
  fly?: {
    item: Reveal
    parent: THREE.Object3D
    home: { pos: THREE.Vector3; quat: THREE.Quaternion }
    start: { pos: THREE.Vector3; quat: THREE.Quaternion }
    off: THREE.Vector3
  }
}

export interface VisitUI {
  layer: HTMLElement
  back: HTMLButtonElement
  spots: HTMLElement
  reader: HTMLElement
  /** The box laid over what's shown; its content is built per hotspot (pages.ts). */
  frame: HTMLElement
  close: HTMLButtonElement
}

/** How big something should be on screen: about 70% of the height, or 86% of a narrow screen's width. */
function fitDistance(cam: THREE.PerspectiveCamera, w: number, h: number): number {
  const tan = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)
  return Math.max(h / (0.7 * 2 * tan), w / (0.86 * 2 * tan * cam.aspect))
}

/** Along a smooth path from a, through via, to b (a Catmull-Rom curve, paced by distance). */
function through(out: THREE.Vector3, a: THREE.Vector3, via: THREE.Vector3, b: THREE.Vector3, t: number): THREE.Vector3 {
  const la = a.distanceTo(via)
  const lb = via.distanceTo(b)
  const split = la / Math.max(1e-6, la + lb)
  const across = b.clone().sub(a)
  const hermite = (p0: THREE.Vector3, m0: THREE.Vector3, p1: THREE.Vector3, m1: THREE.Vector3, u: number) => {
    const u2 = u * u
    const u3 = u2 * u
    return out
      .copy(p0)
      .multiplyScalar(2 * u3 - 3 * u2 + 1)
      .addScaledVector(m0, u3 - 2 * u2 + u)
      .addScaledVector(p1, -2 * u3 + 3 * u2)
      .addScaledVector(m1, u3 - u2)
  }
  if (t <= split) {
    const u = split > 0 ? t / split : 1
    return hermite(a, via.clone().sub(a), via, across.clone().multiplyScalar(la / (la + lb)), u)
  }
  const u = (t - split) / (1 - split)
  return hermite(via, across.clone().multiplyScalar(lb / (la + lb)), b, b.clone().sub(via), u)
}

export class Visitor {
  private visit: Visit | null = null
  /** 0 out in the lane .. 1 standing inside. */
  private k = 0
  private goal: 0 | 1 = 0
  private reading: Reading | null = null
  private hovered: Hotspot | null = null
  /** Whether what's open was asked for from the keyboard (it then takes the focus). */
  private byKeys = false
  private chipHovered: Hotspot | null = null
  private readonly chips = new Map<Hotspot, HTMLButtonElement>()
  private readonly glowAt = new Map<Hotspot, number>()
  private readonly ray = new THREE.Raycaster()
  private readonly dim: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  private readonly street = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() }
  private readonly inside = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() }
  private readonly near = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() }
  private readonly look = new THREE.Vector3()
  private readonly via = new THREE.Vector3()
  private readonly m = new THREE.Matrix4()
  private readonly v = new THREE.Vector3()
  private readonly fwd = new THREE.Vector3()
  private readonly target = new THREE.Vector3()
  private readonly ctrl = new THREE.Vector3()

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly scene: THREE.Scene,
    private readonly sound: Sound,
    private readonly ui: VisitUI,
  ) {
    // A veil behind what's open, so the room falls back and the page stands out.
    this.dim = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color: 0x04060b, transparent: true, opacity: 0, depthWrite: false, fog: false }),
    )
    this.dim.renderOrder = 20
    this.dim.frustumCulled = false
    this.dim.visible = false
    scene.add(this.dim)
    ui.back.addEventListener('click', (e) => {
      e.stopPropagation()
      this.leave()
    })
    ui.close.addEventListener('click', (e) => {
      e.stopPropagation()
      this.close()
    })
  }

  /** True from going in until the camera is back out in the lane. */
  get active(): boolean {
    return this.visit !== null
  }

  enter(visit: Visit): void {
    if (this.visit) return
    this.visit = visit
    this.goal = 1
    this.k = 0
    this.sound.doorbell()
    this.ui.spots.replaceChildren()
    this.chips.clear()
    for (const spot of visit.hotspots) {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'visit-spot'
      const dot = document.createElement('span')
      dot.className = 'visit-spot-dot'
      dot.setAttribute('aria-hidden', 'true')
      b.append(dot, spot.label)
      b.addEventListener('click', (e) => {
        e.stopPropagation()
        this.open(spot, e.detail === 0)
      })
      b.addEventListener('pointerenter', () => (this.chipHovered = spot))
      b.addEventListener('pointerleave', () => (this.chipHovered = null))
      this.ui.spots.append(b)
      this.chips.set(spot, b)
      this.glowAt.set(spot, 0)
    }
    this.ui.layer.hidden = false
    requestAnimationFrame(() => this.ui.layer.classList.add('in'))
  }

  /** Back out to the lane (putting away what's open first). */
  leave(): void {
    if (!this.visit) return
    this.close()
    this.goal = 0
    this.ui.layer.classList.remove('in')
  }

  /** Out at once: a jump to somewhere else in the night. */
  reset(): void {
    if (!this.visit) return
    const f = this.reading?.fly
    if (f) this.putBack(f)
    this.reading = null
    this.k = 0
    this.goal = 0
    this.finish()
  }

  /** Esc: put away what's open, or else go back out. Whether it did anything. */
  escape(): boolean {
    if (this.reading?.goal === 1) {
      this.close()
      return true
    }
    if (this.visit && this.goal === 1) {
      this.leave()
      return true
    }
    return false
  }

  /** Whether something clickable is under the pointer (normalized device coordinates). */
  hover(ndc: THREE.Vector2 | null): boolean {
    this.hovered = ndc ? this.spotAt(ndc) : null
    return this.hovered !== null || (ndc !== null && this.toyAt(ndc) !== null)
  }

  /** A click on the scene while in the shop. */
  clickAt(ndc: THREE.Vector2): void {
    if (this.reading) {
      // Beside what's open: put it away.
      if (this.reading.goal === 1 && this.reading.p >= 1) this.close()
      return
    }
    const spot = this.spotAt(ndc)
    if (spot) return this.open(spot)
    // Something to knock about: pushed the way you're looking.
    const toy = this.toyAt(ndc)
    if (toy) {
      toy.poke(this.camera.getWorldDirection(this.v))
      if (toy.sound) this.sound.cue(toy.sound)
    }
  }

  open(spot: Hotspot, byKeys = false): void {
    if (this.reading || !this.visit || this.goal !== 1) return
    this.byKeys = byKeys
    const r: Reading = { spot, p: 0, goal: 1, shown: false }
    if (spot.fly) {
      const root = spot.fly.item.root
      const parent = root.parent
      if (!parent) return
      const home = { pos: root.position.clone(), quat: root.quaternion.clone() }
      // Fly it in world space; it goes back to its place when it's done.
      this.scene.attach(root)
      const start = { pos: root.position.clone(), quat: root.quaternion.clone() }
      const off = spot.fly.out.clone().applyQuaternion(start.quat).add(start.pos)
      r.fly = { item: spot.fly.item, parent, home, start, off }
    }
    this.reading = r
    this.ui.frame.dataset.layout = spot.page
    this.ui.frame.replaceChildren(...buildPage(spot), this.ui.close)
    if (spot.sounds?.start) this.sound.cue(spot.sounds.start)
  }

  close(): void {
    const r = this.reading
    if (!r || r.goal === 0) return
    r.goal = 0
    this.ui.reader.classList.remove('open')
    this.ui.reader.hidden = true
    r.shown = false
  }

  /** Every frame, after the world has placed the camera out in the lane. */
  update(dt: number, time: number): void {
    const visit = this.visit
    if (!visit) return
    const quick = reduced.matches ? 3 : 1
    const cam = this.camera
    const r = this.reading
    const approach = r?.spot.approach

    // How far along what's open is (it runs first, so the camera can follow a walk-up).
    if (r) {
      const [up, back] = approach ? [WALK_UP, WALK_BACK] : [FLY_IN, FLY_OUT]
      const before = r.p
      r.p = clamp01(r.p + ((r.goal ? 1 : -1) * dt * quick) / (r.goal ? up : back))
      const opensAt = approach ? 1 : TO_YOU
      const cues = r.spot.sounds
      if (cues?.open && r.goal && before < opensAt && r.p >= opensAt) this.sound.cue(cues.open)
      if (cues?.shut && !r.goal && before > TO_YOU && r.p <= TO_YOU && !approach) this.sound.cue(cues.shut)
    }

    // The camera: from where the walk put it, in to the spot inside (through the door if there is
    // one), and on up to a screen when one is open.
    if (this.goal === 1) this.k = Math.min(1, this.k + (dt * quick) / IN)
    else if (!r) this.k = Math.max(0, this.k - (dt * quick) / OUT)
    this.street.pos.copy(cam.position)
    this.street.quat.copy(cam.quaternion)
    this.inside.pos.copy(visit.eye).applyMatrix4(visit.group.matrixWorld)
    this.look.copy(visit.look).applyMatrix4(visit.group.matrixWorld)
    this.m.lookAt(this.inside.pos, this.look, UP)
    this.inside.quat.setFromRotationMatrix(this.m)
    if (r && approach) {
      // Square on to the screen, as close as fits it, eased from where you stood.
      const [tl, tr, bl] = approach.surface.map((c) => c.clone().applyMatrix4(visit.group.matrixWorld)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3]
      const across = tr.clone().sub(tl)
      const upward = tl.clone().sub(bl)
      const centre = tl.clone().addScaledVector(across, 0.5).addScaledVector(upward, -0.5)
      const normal = across.clone().cross(upward).normalize()
      const d = fitDistance(cam, across.length(), upward.length())
      this.near.pos.copy(centre).addScaledVector(normal, d)
      this.m.lookAt(this.near.pos, centre, UP)
      this.near.quat.setFromRotationMatrix(this.m)
      const e = ease(r.p)
      this.inside.pos.lerp(this.near.pos, e)
      this.inside.quat.slerp(this.near.quat, e)
    }
    const e = ease(this.k)
    this.sound.indoors = this.k
    if (visit.via) {
      this.via.copy(visit.via).applyMatrix4(visit.group.matrixWorld)
      through(cam.position, this.street.pos, this.via, this.inside.pos, e)
    } else cam.position.lerpVectors(this.street.pos, this.inside.pos, e)
    // The head turns a little ahead of the feet, going in and coming out.
    const turn = this.goal === 1 ? ease(clamp01(this.k * 1.25)) : ease(clamp01(this.k * 1.25 - 0.25))
    cam.quaternion.slerpQuaternions(this.street.quat, this.inside.quat, turn)
    cam.updateMatrixWorld()
    if (this.goal === 0 && this.k <= 0 && !r) return this.finish()

    // Something flying.
    let behind = 0
    this.fwd.set(0, 0, -1).applyQuaternion(cam.quaternion)
    if (r?.fly) {
      const f = r.fly
      const item = f.item
      if (!r.goal && r.p <= 0) {
        this.putBack(f)
        this.reading = null
      } else {
        // In front of your eyes, as big as fits, held back a little while it opens.
        const opening = ease(span(r.p, TO_YOU, 1))
        const d = fitDistance(cam, item.shown.w, item.shown.h) + item.swing * Math.sin(Math.PI * opening)
        this.target.copy(cam.position).addScaledVector(this.fwd, d)
        const root = item.root
        if (r.p <= OFF) {
          root.position.lerpVectors(f.start.pos, f.off, pop(span(r.p, 0, OFF)))
          root.quaternion.copy(f.start.quat)
        } else {
          // A curve up and over to you, turning to face you on the way.
          const e2 = ease(span(r.p, OFF, TO_YOU))
          this.ctrl.lerpVectors(f.off, this.target, 0.5).addScaledVector(UP, 0.18)
          const a = 1 - e2
          root.position.set(0, 0, 0).addScaledVector(f.off, a * a).addScaledVector(this.ctrl, 2 * a * e2).addScaledVector(this.target, e2 * e2)
          root.quaternion.slerpQuaternions(f.start.quat, cam.quaternion, e2)
        }
        item.open = opening
        root.updateMatrixWorld(true)
        behind = this.v.copy(root.position).sub(cam.position).dot(this.fwd) + 0.2
      }
    } else if (r && approach) {
      if (!r.goal && r.p <= 0) this.reading = null
      else behind = this.surfaceCorners(r)[0]!.sub(cam.position).dot(this.fwd) + 0.12
    }

    // What's open: its page laid over it once it's there.
    const now = this.reading
    if (now && now.goal === 1 && now.p >= 1 && !now.shown) {
      now.shown = true
      this.ui.reader.hidden = false
      requestAnimationFrame(() => this.ui.reader.classList.add('open'))
      // Opened from the keyboard: take the focus into it.
      if (this.byKeys) this.ui.close.focus({ preventScroll: true })
    }
    if (now?.shown) this.placePage(this.surfaceCorners(now))

    // The veil, just behind what's open.
    const veil = now ? (now.fly ? 0.62 * ease(span(now.p, 0.12, 0.6)) : 0.5 * ease(span(now.p, 0.3, 1))) : 0
    this.dim.visible = veil > 0.002
    if (this.dim.visible) {
      const tan = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)
      const dd = Math.max(0.3, behind)
      this.dim.position.copy(cam.position).addScaledVector(this.fwd, dd)
      this.dim.quaternion.copy(cam.quaternion)
      this.dim.scale.set(2 * dd * tan * cam.aspect * 1.2, 2 * dd * tan * 1.2, 1)
      this.dim.material.opacity = veil
    }

    // The glow round each hotspot: in as you arrive, breathing, brighter under the pointer, gone
    // while something is open.
    const arrive = ease(span(this.k, 0.45, 1)) * (this.goal === 1 ? 1 : ease(span(this.k, 0.2, 1)))
    visit.hotspots.forEach((spot, i) => {
      const lit = this.hovered === spot || this.chipHovered === spot
      const breath = 0.5 + 0.5 * Math.sin(time * 2.4 + i * 1.9)
      const want = this.reading ? 0 : arrive * (lit ? 1 : 0.3 + 0.22 * breath)
      const was = this.glowAt.get(spot) ?? 0
      const next = was + (want - was) * Math.min(1, dt * (want > was ? 6 : 9))
      this.glowAt.set(spot, next)
      spot.glow.material.opacity = next
      spot.glow.visible = next > 0.003
      // Its label, floating over it (shown only to the keyboard).
      const chip = this.chips.get(spot)
      if (!chip) return
      spot.anchor.getWorldPosition(this.v).project(cam)
      const show = this.goal === 1 && this.k > 0.92 && !this.reading && this.v.z < 1
      chip.classList.toggle('show', show)
      chip.classList.toggle('lit', lit)
      chip.tabIndex = show ? 0 : -1
      // Kept on screen: on a narrow one a label would hang off the edge.
      const half = (chipWidths.get(chip) ?? (chipWidths.set(chip, chip.offsetWidth), chip.offsetWidth)) / 2
      const x = Math.min(innerWidth - 10 - half, Math.max(10 + half, ((this.v.x + 1) / 2) * innerWidth))
      chip.style.transform = `translate(${x}px, ${((1 - this.v.y) / 2) * innerHeight}px) translate(-50%, -100%)`
    })
  }

  private putBack(f: NonNullable<Reading['fly']>): void {
    f.item.open = 0
    f.parent.add(f.item.root)
    f.item.root.position.copy(f.home.pos)
    f.item.root.quaternion.copy(f.home.quat)
  }

  private finish(): void {
    const visit = this.visit
    this.sound.indoors = 0
    if (visit) for (const spot of visit.hotspots) spot.glow.visible = false
    this.visit = null
    this.hovered = null
    this.chipHovered = null
    this.chips.clear()
    this.ui.spots.replaceChildren()
    this.ui.layer.hidden = true
    this.ui.layer.classList.remove('in')
    this.ui.reader.hidden = true
    this.ui.reader.classList.remove('open')
    this.dim.visible = false
  }

  /** What's under the pointer, when you're inside with nothing open. */
  private spotAt(ndc: THREE.Vector2): Hotspot | null {
    const visit = this.visit
    if (!visit || this.goal !== 1 || this.k < 0.85 || this.reading) return null
    this.ray.setFromCamera(ndc, this.camera)
    const hit = this.ray.intersectObjects(
      visit.hotspots.map((s) => s.hit),
      false,
    )[0]
    return visit.hotspots.find((s) => s.hit === hit?.object) ?? null
  }

  /** A toy under the pointer, when you're inside with nothing open. */
  private toyAt(ndc: THREE.Vector2): Toy | null {
    const toys = this.visit?.toys
    if (!toys?.length || this.goal !== 1 || this.k < 0.85 || this.reading) return null
    this.ray.setFromCamera(ndc, this.camera)
    const hit = this.ray.intersectObjects(
      toys.map((t) => t.hit),
      false,
    )[0]
    return toys.find((t) => t.hit === hit?.object) ?? null
  }

  /** The corners of what's open, in world space. */
  private surfaceCorners(r: Reading): THREE.Vector3[] {
    if (r.fly) return r.fly.item.surface().map((c) => c.applyMatrix4(r.fly!.item.root.matrixWorld))
    const g = this.visit!.group.matrixWorld
    return (r.spot.approach?.surface ?? []).map((c) => c.clone().applyMatrix4(g))
  }

  /** Lay the page over what's open, exactly where it falls on the screen. */
  private placePage(corners: THREE.Vector3[]): void {
    let x0 = Infinity
    let y0 = Infinity
    let x1 = -Infinity
    let y1 = -Infinity
    for (const c of corners) {
      c.project(this.camera)
      const x = ((c.x + 1) / 2) * innerWidth
      const y = ((1 - c.y) / 2) * innerHeight
      x0 = Math.min(x0, x)
      x1 = Math.max(x1, x)
      y0 = Math.min(y0, y)
      y1 = Math.max(y1, y)
    }
    const s = this.ui.frame.style
    s.left = `${x0}px`
    s.top = `${y0}px`
    s.width = `${x1 - x0}px`
    s.height = `${y1 - y0}px`
    s.setProperty('--ph', `${y1 - y0}px`)
  }
}
