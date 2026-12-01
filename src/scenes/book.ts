import * as THREE from 'three'
import type { Region } from './kit'
import type { Reveal } from './interiors/shared'

/*
 * A hardback that opens. In its own space the front cover faces +z, the spine runs up the -x side
 * and the head is +y; the origin is the middle of the closed book. The front board hangs on a hinge
 * at the spine, and as the book opens the whole body slides right by half a page, so the open
 * spread is centred where the closed book was.
 */

/** Paper, mostly lit from within: up close it should look the colour of the HTML pages laid over it,
 *  whatever light the room throws on it. */
const PAPER = 0xf3ead6
const paperMat = (map?: THREE.Texture) => {
  const m = new THREE.MeshStandardMaterial({
    color: map ? 0xffffff : PAPER,
    map: map ?? null,
    roughness: 0.92,
    emissive: map ? 0xffffff : PAPER,
    emissiveMap: map ?? null,
    emissiveIntensity: 0.45,
  })
  m.userData.flat = true
  return m
}

/** The inside of the front board: the endpaper, with the cover cloth turned in round its outer edges. */
function endpaper(binding: number): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 176
  const x = c.getContext('2d')!
  x.fillStyle = `#${new THREE.Color(binding).getHexString()}`
  x.fillRect(0, 0, c.width, c.height)
  // The spine side is on the right (u runs away from the outer edge on this face once it's open).
  x.fillStyle = `#${new THREE.Color(PAPER).getHexString()}`
  x.fillRect(3, 3, c.width - 3, c.height - 6)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Point one face of a box's UVs (+x, -x, +y, -y, +z, -z = 0..5) at a region of an atlas. */
function mapFace(geo: THREE.BoxGeometry, face: number, r: Region) {
  const uv = geo.attributes.uv as THREE.BufferAttribute
  for (let i = face * 4; i < face * 4 + 4; i++) uv.setXY(i, r.u0 + uv.getX(i) * (r.u1 - r.u0), r.v0 + uv.getY(i) * (r.v1 - r.v0))
}

export class Book implements Reveal {
  readonly root = new THREE.Group()
  private readonly body = new THREE.Group()
  private readonly hinge = new THREE.Group()
  private amount = 0

  constructor(
    readonly w: number,
    readonly h: number,
    readonly t: number,
    o: {
      /** The front cover, a whole texture of its own (it comes right up to the screen). */
      cover: THREE.Texture
      /** The spine, printed in a room's atlas. */
      atlas: THREE.Texture
      spine: Region
      binding: number
    },
  ) {
    const c = 0.0035 // board thickness
    const binding = new THREE.MeshStandardMaterial({ color: o.binding, roughness: 0.6 })
    const print = new THREE.MeshStandardMaterial({ map: o.atlas, roughness: 0.55 })
    const face = new THREE.MeshStandardMaterial({ map: o.cover, roughness: 0.5 })
    for (const m of [binding, print, face]) m.userData.flat = true
    const page = paperMat()
    const inside = paperMat(endpaper(o.binding))
    const edge = new THREE.MeshStandardMaterial({ color: 0xe6dbc2, roughness: 0.95 })

    // Back board, spine, the block of pages.
    const back = new THREE.Mesh(new THREE.BoxGeometry(this.w, this.h, c), binding)
    back.position.z = -this.t / 2 + c / 2
    const spineGeo = new THREE.BoxGeometry(c, this.h, this.t)
    mapFace(spineGeo, 1, o.spine)
    const spine = new THREE.Mesh(spineGeo, [binding, print, binding, binding, binding, binding])
    spine.position.x = -this.w / 2 + c / 2
    const bw = this.w - c - 0.004
    const block = new THREE.Mesh(new THREE.BoxGeometry(bw, this.h - 0.008, this.t - 2 * c), [edge, edge, edge, edge, page, edge])
    block.position.x = -this.w / 2 + c + bw / 2
    // The front board, hinged at the spine: the cover outside, an endpaper in.
    const front = new THREE.Mesh(new THREE.BoxGeometry(this.w, this.h, c), [binding, binding, binding, binding, face, inside])
    front.position.x = this.w / 2
    this.hinge.position.set(-this.w / 2, 0, this.t / 2 - c / 2)
    this.hinge.add(front)
    this.body.add(back, spine, block, this.hinge)
    this.root.add(this.body)
  }

  /** How open it is, 0 (shut) to 1 (lying open, the spread centred on the root). */
  get open(): number {
    return this.amount
  }
  set open(f: number) {
    this.amount = f
    this.hinge.rotation.y = -Math.PI * 0.985 * f
    this.body.position.x = (this.w / 2) * f
  }

  /** Open, it's two pages wide. */
  get shown(): { w: number; h: number } {
    return { w: this.w * 2, h: this.h }
  }
  /** Held off by about a page while it opens, so the cover has room to swing. */
  get swing(): number {
    return this.w * 1.1
  }
  surface(): THREE.Vector3[] {
    return this.spread()
  }

  /** The open spread's corners in the root's space (left page then right, top then bottom). */
  spread(): THREE.Vector3[] {
    const { w, h, t } = this
    return [new THREE.Vector3(-w, h / 2, t / 2), new THREE.Vector3(w, h / 2, t / 2), new THREE.Vector3(-w, -h / 2, t / 2), new THREE.Vector3(w, -h / 2, t / 2)]
  }
}
