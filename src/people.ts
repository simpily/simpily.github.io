import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

/*
 * People, built from rounded parts: head with hair and eyes, neck, torso, arms with hands, legs
 * and shoes, sometimes a backpack or a phone. Each part carries its colour as a vertex colour,
 * so a whole crowd merges into one mesh and one draw call.
 *
 * Person space: feet on the ground at the origin, facing +z, about 1.55 to 1.8 m tall.
 */

export type Pose = 'stand' | 'standPole' | 'standPhone' | 'sit' | 'sitPhone' | 'walk'

const SKIN = ['#f1d3b8', '#e8c3a0', '#dcae86', '#c99470', '#f4dcc8', '#b87d58']
const HAIR = ['#141010', '#1f1611', '#2b1e15', '#3d2a1d', '#0c0c0e', '#5a3d27']
const TOPS = ['#2f4a6a', '#c9483f', '#e8e4da', '#3a3c42', '#6a8a5a', '#d9a03a', '#8a5a9a', '#1f2a3a', '#b8c4cc', '#a33a52']
const BOTTOMS = ['#22262e', '#3a4a6a', '#2f2f33', '#7a6a52', '#14161a', '#4a5a7a']
const SHOES = ['#f2f2f0', '#141414', '#5a3a2a', '#2a2a30']

const pick = <T>(r: () => number, list: T[]): T => list[Math.floor(r() * list.length)]!

/** Rough material for people: lit by the scene, plus a little of their own colour as glow
 *  (`selfLit`), so a crowd inside a lit carriage reads without needing real lights. */
export function peopleMaterial(selfLit = 0): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 })
  if (selfLit > 0) {
    m.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += vColor.rgb * ${selfLit.toFixed(2)};`,
      )
    }
    m.customProgramCacheKey = () => `people-${selfLit}`
  }
  return m
}

/**
 * One person's geometry, in person space, with vertex colours. For 'walk', the legs are left out of
 * the body and built separately so they can swing: `userData.legs` holds the left and right leg,
 * each hinged at the hip (its origin), and `userData.hip` the hip's height.
 */
export function person(r: () => number, pose: Pose): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  let into = parts
  const color = new THREE.Color()
  const add = (geo: THREE.BufferGeometry, hex: string, m: THREE.Matrix4) => {
    const g = (geo.index ? geo.toNonIndexed() : geo).applyMatrix4(m)
    g.deleteAttribute('uv')
    color.set(hex)
    const n = g.attributes.position!.count
    const cols = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) color.toArray(cols, i * 3)
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3))
    into.push(g)
  }
  const M = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
    new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new THREE.Vector3(sx, sy, sz),
    )
  /** A limb as a capsule from point a to point b. */
  const limb = (a: THREE.Vector3, b: THREE.Vector3, radius: number, hex: string) => {
    const len = a.distanceTo(b)
    const geo = new THREE.CapsuleGeometry(radius, Math.max(0.01, len - radius * 2 + 0.02), 4, 10)
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize())
    const mid = a.clone().add(b).multiplyScalar(0.5)
    add(geo, hex, new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1)))
  }
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

  const skin = pick(r, SKIN)
  const hair = pick(r, HAIR)
  const top = pick(r, TOPS)
  const bottom = pick(r, BOTTOMS)
  const shoe = pick(r, SHOES)
  const scale = 0.9 + r() * 0.14
  const sitting = pose === 'sit' || pose === 'sitPhone'
  const phone = pose === 'standPhone' || pose === 'sitPhone'

  // Heights of the key joints (before scaling).
  const hip = sitting ? 0.47 : 0.9
  const shoulder = hip + 0.52
  const headY = shoulder + 0.25

  // Legs and shoes.
  const walking = pose === 'walk'
  const legParts: THREE.BufferGeometry[][] = [[], []]
  for (const side of [-1, 1]) {
    if (walking) into = legParts[side < 0 ? 0 : 1]!
    const x = side * 0.1
    if (sitting) {
      // Thigh forward along the seat, shin down to the floor.
      limb(V(x, hip, 0), V(x, hip, 0.42), 0.075, bottom)
      limb(V(x, hip, 0.42), V(x, 0.08, 0.46), 0.065, bottom)
      add(new THREE.BoxGeometry(0.1, 0.08, 0.25), shoe, M(x, 0.04, 0.53))
    } else {
      limb(V(x, hip, 0), V(x + side * 0.01, 0.1, 0.01), 0.075, bottom)
      add(new THREE.BoxGeometry(0.1, 0.08, 0.26), shoe, M(x, 0.04, 0.05))
    }
  }
  into = parts
  // Hips and torso (a little broader than deep), and a jacket hem line.
  add(new THREE.BoxGeometry(0.34, 0.16, 0.2), bottom, M(0, hip + 0.04, 0))
  add(new THREE.CapsuleGeometry(0.16, 0.3, 4, 12), top, M(0, hip + 0.3, 0, 0, 0, 0, 1.12, 1, 0.78))
  // Neck, head, eyes and hair.
  add(new THREE.CylinderGeometry(0.048, 0.055, 0.1, 10), skin, M(0, shoulder + 0.07, 0))
  const tilt = phone ? 0.35 : 0
  add(new THREE.SphereGeometry(0.105, 16, 12), skin, M(0, headY, 0.01, tilt, 0, 0, 0.94, 1.12, 1))
  for (const side of [-1, 1]) {
    add(new THREE.SphereGeometry(0.014, 6, 5), '#1a1412', M(side * 0.036, headY + 0.015 - tilt * 0.03, 0.095 - tilt * 0.02))
  }
  add(new THREE.SphereGeometry(0.113, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), hair, M(0, headY + 0.01, -0.012, -0.25 + tilt, 0, 0, 0.98, 1.12, 1.04))
  if (r() < 0.35) {
    // Longer hair down the back of the neck.
    add(new THREE.CapsuleGeometry(0.085, 0.16, 4, 10), hair, M(0, headY - 0.13, -0.06, 0.15, 0, 0, 1.05, 1, 0.7))
  }
  // Arms: upper arm and forearm as capsules, hands as small spheres.
  for (const side of [-1, 1]) {
    const sh = V(side * 0.21, shoulder - 0.02, 0)
    let elbow: THREE.Vector3
    let hand: THREE.Vector3
    if (pose === 'standPole' && side > 0) {
      // Reaching up to the rail.
      elbow = V(side * 0.26, shoulder + 0.25, 0.02)
      hand = V(side * 0.24, shoulder + 0.52, 0.04)
    } else if (phone && side > 0) {
      elbow = V(side * 0.22, shoulder - 0.27, 0.06)
      hand = V(side * 0.06, shoulder - 0.2, 0.3)
    } else if (phone) {
      elbow = V(side * 0.22, shoulder - 0.27, 0.06)
      hand = V(side * 0.02, shoulder - 0.22, 0.29)
    } else if (sitting) {
      elbow = V(side * 0.23, shoulder - 0.28, 0.04)
      hand = V(side * 0.16, hip + 0.06, 0.3)
    } else {
      elbow = V(side * 0.24, shoulder - 0.28, 0)
      hand = V(side * 0.23, shoulder - 0.55, 0.03)
    }
    limb(sh, elbow, 0.05, top)
    limb(elbow, hand, 0.042, r() < 0.4 ? top : skin)
    add(new THREE.SphereGeometry(0.045, 8, 6), skin, M(hand.x, hand.y, hand.z))
  }
  if (phone) {
    add(new THREE.BoxGeometry(0.075, 0.015, 0.15), '#1c2430', M(0.04, shoulder - 0.19, 0.31, -0.6))
    add(new THREE.BoxGeometry(0.065, 0.004, 0.13), '#9fc4ff', M(0.04, shoulder - 0.18, 0.31, -0.6))
  }
  if (!sitting && r() < 0.3) {
    // A backpack.
    add(new THREE.BoxGeometry(0.3, 0.38, 0.16), pick(r, ['#2a2d33', '#5a6a7a', '#7a3a2a', '#3a5a3a']), M(0, hip + 0.32, -0.19))
  }

  const merged = mergeGeometries(parts, false)!
  merged.scale(scale, scale, scale)
  if (walking) {
    merged.userData.legs = legParts.map((l) => mergeGeometries(l, false)!.translate(0, -hip, 0).scale(scale, scale, scale))
    merged.userData.hip = hip * scale
  }
  return merged
}
