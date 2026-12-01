import * as THREE from 'three'
import type { Reveal } from './interiors/shared'

/*
 * An index card pinned to a board. In its own space the front faces +z, the top is +y, the origin
 * is its middle. Opening it turns it over (about its upright axis), so its blank back comes round
 * to face you; the page laid over that back then takes over. The pin goes with it.
 */

/** Card stock, mostly lit from within, like the book's paper: up close it should be the colour of
 *  the HTML card laid over it, whatever light the room throws on it. */
const cardMat = (map: THREE.Texture | null, color = 0xffffff) => {
  const m = new THREE.MeshStandardMaterial({ color, map, roughness: 0.9, emissive: color, emissiveMap: map, emissiveIntensity: 0.45 })
  m.userData.flat = true
  return m
}

/** The back: what the page is laid over. Ruled like the front, with nothing written on it. */
function blankBack(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 384
  const x = c.getContext('2d')!
  x.fillStyle = '#fbf6ea'
  x.fillRect(0, 0, 256, 384)
  x.fillStyle = 'rgba(214,86,74,0.55)'
  x.fillRect(0, 58, 256, 2)
  x.fillStyle = 'rgba(96,140,196,0.3)'
  for (let y = 86; y < 384; y += 22) x.fillRect(0, y, 256, 1)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)

export class IndexCard implements Reveal {
  readonly root = new THREE.Group()
  private readonly turn = new THREE.Group()
  private amount = 0

  constructor(
    readonly w: number,
    readonly h: number,
    front: THREE.Texture,
    pin = 0xd8413a,
  ) {
    const t = 0.0009
    const edge = cardMat(null, 0xf3ecdc)
    const faces = [edge, edge, edge, edge, cardMat(front), cardMat(blankBack())]
    const paper = new THREE.Mesh(new THREE.BoxGeometry(w, h, t), faces)
    // A push pin through the top: a short needle, a waisted body and a round head.
    const pinMat = new THREE.MeshStandardMaterial({ color: pin, roughness: 0.3, metalness: 0.05 })
    const needle = new THREE.Mesh(new THREE.CylinderGeometry(0.0007, 0.0007, 0.006, 6), new THREE.MeshStandardMaterial({ color: 0xc9ccd0, metalness: 0.9, roughness: 0.3 }))
    needle.rotation.x = Math.PI / 2
    needle.position.set(0, h / 2 - 0.012, 0)
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0055, 0.008, 12), pinMat)
    body.rotation.x = Math.PI / 2
    body.position.set(0, h / 2 - 0.012, t / 2 + 0.004)
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.004, 14), pinMat)
    head.rotation.x = Math.PI / 2
    head.position.set(0, h / 2 - 0.012, t / 2 + 0.01)
    this.turn.add(paper, needle, body, head)
    this.root.add(this.turn)
  }

  /** 0 front up (pinned) .. 1 turned over, back to you. */
  get open(): number {
    return this.amount
  }
  set open(f: number) {
    this.amount = f
    this.turn.rotation.y = Math.PI * ease(Math.min(1, Math.max(0, f)))
  }

  get shown(): { w: number; h: number } {
    return { w: this.w, h: this.h }
  }
  /** Held back by half its width while it turns, so its edge doesn't swing into the camera. */
  get swing(): number {
    return this.w * 0.6
  }
  surface(): THREE.Vector3[] {
    const { w, h } = this
    const z = 0.0006
    return [new THREE.Vector3(-w / 2, h / 2, z), new THREE.Vector3(w / 2, h / 2, z), new THREE.Vector3(-w / 2, -h / 2, z), new THREE.Vector3(w / 2, -h / 2, z)]
  }
}
