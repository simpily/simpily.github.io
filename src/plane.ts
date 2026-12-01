import * as THREE from 'three'
import { lights } from './scenes/far'

/*
 * "Pearl Pacific": a made-up Hong Kong airline. White airliner, jade belly band and cheatline,
 * a jade tail with a white brushstroke, the name along the front. It crosses the sky every so
 * often on its way in, blinking its navigation lights.
 *
 * Plane space: the nose points along +x, the right wing along -z, up is +y; about 64 m long.
 */

function finTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 256
  const x = c.getContext('2d')!
  x.fillStyle = '#0f6b5c'
  x.fillRect(0, 0, 256, 256)
  // A sweeping white brushstroke, wide at the base, tapering up the fin.
  x.fillStyle = '#f4f2ec'
  x.beginPath()
  x.moveTo(30, 230)
  x.bezierCurveTo(90, 170, 150, 120, 230, 40)
  x.bezierCurveTo(170, 140, 120, 190, 70, 240)
  x.closePath()
  x.fill()
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function fuselageTexture(): THREE.CanvasTexture {
  // Wrapped around the fuselage: u runs round it, v along it (0 = tail, 1 = nose).
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 1024
  const x = c.getContext('2d')!
  x.fillStyle = '#f2f1ed'
  x.fillRect(0, 0, 512, 1024)
  // Round the fuselage (as built below): u 0 is the right side, 0.25 the belly, 0.5 the left
  // side, 0.75 the crown. Jade belly band, with a thin cheatline above it on each side.
  x.fillStyle = '#0f6b5c'
  x.fillRect(80, 0, 96, 1024)
  x.fillRect(50, 0, 8, 1024)
  x.fillRect(198, 0, 8, 1024)
  // Passenger windows along both sides, just above the middle.
  x.fillStyle = '#20262c'
  for (let v = 120; v < 900; v += 18) {
    x.fillRect(488, v, 9, 11)
    x.fillRect(282, v, 9, 11)
  }
  // The name near the front, along both sides above the windows.
  x.fillStyle = '#0f6b5c'
  x.font = '700 40px "Helvetica Neue", Arial, sans-serif'
  x.textAlign = 'center'
  for (const [u, rot] of [
    [452, -Math.PI / 2],
    [318, Math.PI / 2],
  ] as const) {
    x.save()
    x.translate(u, 720)
    x.rotate(rot)
    x.fillText('PEARL PACIFIC', 0, 14)
    x.restore()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

export function buildPlane(): { group: THREE.Group; setLights(time: number): void } {
  const g = new THREE.Group()
  const white = new THREE.MeshStandardMaterial({ color: 0xf2f1ed, roughness: 0.45, metalness: 0.2 })
  const grey = new THREE.MeshStandardMaterial({ color: 0xb9bdc2, roughness: 0.4, metalness: 0.5 })
  const dark = new THREE.MeshStandardMaterial({ color: 0x1c1f24, roughness: 0.6 })
  const jade = new THREE.MeshStandardMaterial({ color: 0x0f6b5c, roughness: 0.5 })
  const R = 2.9
  const LEN = 50

  // Fuselage: a cylinder with the livery, a rounded nose and a tapering tail cone.
  const body = new THREE.Mesh(new THREE.CylinderGeometry(R, R, LEN, 32, 1, true), new THREE.MeshStandardMaterial({ map: fuselageTexture(), roughness: 0.45, metalness: 0.15 }))
  body.rotation.z = -Math.PI / 2
  g.add(body)
  const nose = new THREE.Mesh(new THREE.SphereGeometry(R, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), white)
  nose.rotation.z = -Math.PI / 2
  nose.scale.set(1, 1.6, 1)
  nose.position.x = LEN / 2
  g.add(nose)
  const cockpit = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.6, 3.2), dark)
  cockpit.position.set(LEN / 2 + 2.4, 1.2, 0)
  cockpit.rotation.z = -0.5
  g.add(cockpit)
  const tailCone = new THREE.Mesh(new THREE.ConeGeometry(R, 10, 24, 1, true), white)
  tailCone.rotation.z = Math.PI / 2
  tailCone.position.set(-LEN / 2 - 5, 0.6, 0)
  tailCone.scale.set(1, 1, 0.9)
  g.add(tailCone)

  /** A flat swept surface from a planform outline (x forward, z out), `thick` metres deep. */
  const surface = (pts: Array<[number, number]>, thick: number, mat: THREE.Material) => {
    const shape = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, z)))
    const geo = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: true, bevelThickness: thick * 0.3, bevelSize: 0.2, bevelSegments: 2 })
    geo.rotateX(Math.PI / 2) // planform into the x-z plane
    geo.translate(0, thick / 2, 0)
    return new THREE.Mesh(geo, mat)
  }
  // Wings, swept back, with winglets; two engines under them.
  for (const side of [-1, 1]) {
    const wing = surface(
      [
        [6, 0],
        [-4, 0],
        [-15, side * 31],
        [-12, side * 31],
      ],
      0.7,
      grey,
    )
    wing.position.set(0, -1.6, side * R * 0.6)
    g.add(wing)
    const winglet = surface(
      [
        [0, 0],
        [-3, 0],
        [-4.5, 3.5],
        [-2.5, 3.5],
      ],
      0.25,
      jade,
    )
    winglet.rotation.x = side > 0 ? -Math.PI / 2 : Math.PI / 2
    winglet.position.set(-11.5, -1.3, side * (R * 0.6 + 31))
    g.add(winglet)
    const engine = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.3, 6, 20), white)
    engine.rotation.z = -Math.PI / 2
    engine.position.set(2.5, -3.6, side * 11)
    g.add(engine)
    const intake = new THREE.Mesh(new THREE.CircleGeometry(1.3, 20), dark)
    intake.rotation.y = Math.PI / 2
    intake.position.set(5.55, -3.6, side * 11)
    g.add(intake)
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(4, 1.2, 0.4), grey)
    pylon.position.set(1.5, -2.5, side * 11)
    g.add(pylon)
    // Tailplane.
    const stab = surface(
      [
        [0, 0],
        [-5, 0],
        [-9, side * 10],
        [-7, side * 10],
      ],
      0.35,
      white,
    )
    stab.position.set(-LEN / 2 - 2, 0.8, side * 0.8)
    g.add(stab)
  }
  // The tail fin, jade with the white brushstroke on both sides.
  const finShape = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(-9, 0), new THREE.Vector2(-14, 12), new THREE.Vector2(-9.5, 12)])
  const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.5, bevelEnabled: false })
  // Map the fin texture across the fin's outline.
  const uv = finGeo.attributes.uv!
  const pos = finGeo.attributes.position!
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) + 14) / 14, pos.getY(i) / 12)
  finGeo.translate(0, 0, -0.25)
  const fin = new THREE.Mesh(finGeo, new THREE.MeshStandardMaterial({ map: finTexture(), roughness: 0.5 }))
  fin.position.set(-LEN / 2 + 1, R - 0.4, 0)
  g.add(fin)

  // Navigation lights: red on the left wingtip, green on the right, white strobes and a red beacon.
  const navPos = new Float32Array([
    -13, -1.3, R * 0.6 + 31, // right tip (flying along +x, the right wing is on +z): green
    -13, -1.3, -(R * 0.6 + 31), // left tip: red
    -LEN / 2 - 10, 0.8, 0, // tail strobe
    4, R + 0.2, 0, // beacon on top
  ])
  const navCol = new Float32Array([0.2, 3, 0.4, 3, 0.2, 0.15, 3, 3, 3, 3, 0.25, 0.15])
  const nav = lights(navPos, navCol, 9)
  g.add(nav)

  return {
    group: g,
    setLights(time) {
      // Strobe and beacon blink; the wingtip lights stay on.
      const strobe = time % 1.4 < 0.12 ? 3 : 0.05
      const beacon = time % 1.1 < 0.5 ? 3 : 0.1
      const c = nav.geometry.attributes.color as THREE.BufferAttribute
      c.setXYZ(2, strobe, strobe, strobe)
      c.setXYZ(3, beacon, beacon * 0.08, beacon * 0.05)
      c.needsUpdate = true
    },
  }
}

/**
 * A plane that crosses the sky every `period` seconds: from `from` to `to` in `duration`
 * seconds, nose along its track, hidden in between.
 */
export function flyby(from: THREE.Vector3, to: THREE.Vector3, duration: number, period: number, delay = 0) {
  const plane = buildPlane()
  const dir = to.clone().sub(from).normalize()
  // Nose (+x) along the track, wings level: turn to the heading, then pitch to the climb or descent.
  const yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-dir.z, dir.x))
  const pitch = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.asin(dir.y))
  plane.group.quaternion.copy(yaw).multiply(pitch)
  return {
    group: plane.group,
    update(time: number) {
      const k = (((time - delay) % period) + period) % period
      plane.group.visible = k < duration
      if (!plane.group.visible) return
      plane.group.position.copy(from).lerp(to, k / duration)
      plane.setLights(time)
    },
  }
}
