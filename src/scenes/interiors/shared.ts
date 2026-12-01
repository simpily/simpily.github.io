import * as THREE from 'three'

/*
 * What the furnished shops share (interiors/*.ts). Room space is as in shops3d.ts: the opening at
 * x = 0 facing +x (toward the lane), the back wall at x = -DEPTH, the side walls at z = ±HALF, the
 * floor at FLOOR. Looking in from the lane, +z is on your left.
 */

export const DEPTH = 4.2
export const HALF = 3.6
export const H = 3.0
export const FLOOR = 0.02

/** Something that comes off its place, flies up to you and opens (a book, a phone, a card, a
 *  trophy). */
export interface Reveal {
  root: THREE.Group
  /** 0 shut (or asleep) .. 1 open (or awake). */
  open: number
  /** Its size once open, in its own space: what has to fit on the screen. */
  readonly shown: { w: number; h: number }
  /** How far it's held back while opening, so a swinging cover clears the camera. */
  readonly swing: number
  /** The four corners the page is laid over, in its own space: top left, top right, bottom left,
   *  bottom right. */
  surface(): THREE.Vector3[]
}

/** The sounds a hotspot can make (sound.ts). */
export type Cue = 'slide' | 'open' | 'shut' | 'tap' | 'unlock' | 'steam' | 'keys' | 'chime' | 'clink' | 'clank' | 'thud'

/** How a hotspot's content is laid out over what it shows (visit.ts, pages.ts). */
export type PageKind = 'spread' | 'screen' | 'phone' | 'menu' | 'card' | 'launcher' | 'plaque' | 'timeline' | 'log'

/** Something in the room that glows to say it can be clicked, and what it shows you. */
export interface Hotspot {
  /** Which content it shows (pages.ts). */
  id: string
  label: string
  /** An invisible box over it: what a click hits. */
  hit: THREE.Mesh
  /** A soft lit outline around it; visit.ts pulses its opacity. */
  glow: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  /** Where its label floats (for keyboard users). */
  anchor: THREE.Object3D
  page: PageKind
  sounds?: { start?: Cue; open?: Cue; shut?: Cue }
  /** Comes to you: the object, and how it first leaves its place (in the object's own space). */
  fly?: { item: Reveal; out: THREE.Vector3 }
  /** You go to it: the camera walks up to a surface (a screen, a board) given by its corners in
   *  room space (top left, top right, bottom left, bottom right). */
  approach?: { surface: THREE.Vector3[] }
}

/** Something in the room you can knock about for fun (a heavy bag): no glow and no page, just a
 *  pointer over it, and it moves when clicked. */
export interface Toy {
  /** An invisible box over it, that moves with it. */
  hit: THREE.Mesh
  /** Clicked: pushed along this direction (world space, the way the camera is looking). */
  poke(dir: THREE.Vector3): void
  sound?: Cue
}

/** Going into the shop: where the camera stands (in room space) and what can be clicked there. */
export interface ShopVisit {
  eye: THREE.Vector3
  look: THREE.Vector3
  /** A point the way in passes through (the door, in a shop with a glass front). */
  via?: THREE.Vector3
  hotspots: Hotspot[]
  toys?: Toy[]
  /** The real (unmerged) objects for all of that, to add to the shop. */
  root: THREE.Group
}

/** The room's one real light (each one costs every pixel in the scene, so the rest is faked). */
export interface Furnished {
  light: { color: number; intensity: number; at: [number, number, number] }
  visit?: ShopVisit
  /** Anything in the room that moves, every frame while you're nearby. */
  update?: (time: number) => void
}

export const canvasTexture = (w: number, h: number, paint: (x: CanvasRenderingContext2D) => void): THREE.CanvasTexture => {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  paint(c.getContext('2d')!)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

/** A group standing where a kit.group would, so real objects line up with the merged room. */
export function place(parent: THREE.Object3D, x: number, y: number, z: number, ry: number): THREE.Group {
  const g = new THREE.Group()
  g.position.set(x, y, z)
  g.rotation.y = ry
  parent.add(g)
  return g
}

/** A soft glowing outline, as a texture the size of the thing it goes round (px per metre). */
function glowFrame(w: number, h: number): THREE.CanvasTexture {
  const px = 200
  const c = document.createElement('canvas')
  c.width = Math.round(w * px)
  c.height = Math.round(h * px)
  const x = c.getContext('2d')!
  const inset = 18
  const round = (o: number) => {
    x.beginPath()
    x.roundRect(inset + o, inset + o, c.width - 2 * (inset + o), c.height - 2 * (inset + o), 14)
  }
  // A faint wash over the whole shelf, brightest toward its edges.
  const g = x.createRadialGradient(c.width / 2, c.height / 2, 0, c.width / 2, c.height / 2, Math.max(c.width, c.height) * 0.6)
  g.addColorStop(0, 'rgba(255,255,255,0.01)')
  g.addColorStop(1, 'rgba(255,255,255,0.06)')
  x.fillStyle = g
  round(0)
  x.fill()
  // The outline, blurred twice for a halo, then a crisp core.
  x.strokeStyle = '#fff'
  x.shadowColor = '#fff'
  for (const [blur, width, a] of [
    [16, 7, 0.5],
    [6, 4, 0.8],
    [0, 2, 1],
  ] as const) {
    x.shadowBlur = blur
    x.lineWidth = width
    x.globalAlpha = a
    round(0)
    x.stroke()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** A lit outline round a shelf: additive, warm, bright enough to bloom. */
export function glowMesh(w: number, h: number): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
  const mat = new THREE.MeshBasicMaterial({
    map: glowFrame(w, h),
    color: new THREE.Color(1.5, 1.1, 0.62),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  })
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat)
  m.renderOrder = 3
  m.visible = false
  return m
}


/** An invisible box a click can hit. */
export function hitBox(w: number, h: number, d: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial())
  m.visible = false
  return m
}
