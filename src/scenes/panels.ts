import * as THREE from 'three'
import { rng } from '../textures'
import type { Placement } from './far'

/*
 * LED light shows on office towers, in the spirit of the harbourfront's nightly light show: each
 * tower facing the road carries a panel of light that plays its own slow pattern (rising bands,
 * a colour wash, a sweeping bar, waves, rings, fading blocks).
 *
 * Every edge and band is antialiased in the shader from screen-space derivatives, and patterns
 * that would get smaller than a few pixels fade to their average, so nothing crawls or sparkles
 * as the towers slide past. Panels add light (additive blending) over the facade behind them,
 * and fade into the haze with distance.
 */

/** Saturated LED colours: magenta, cyan, violet, amber, green, ice white, pink-red, blue. */
// (Linear values, deeply saturated, so they keep their colour through the tone mapping.)
const LED = [
  [1.0, 0.07, 0.55],
  [0.04, 0.72, 1.0],
  [0.42, 0.16, 1.0],
  [1.0, 0.42, 0.05],
  [0.08, 1.0, 0.32],
  [0.55, 0.78, 1.0],
  [1.0, 0.1, 0.2],
  [0.08, 0.25, 1.0],
] as const

interface Panel {
  /** Index of the tower (in `places`) the panel hangs on. */
  i: number
  /** Which face: +x, -x, +z, or the curved front of a round tower. */
  face: 'x' | '-x' | 'z' | 'arc'
  /** For a curved panel: which way its middle faces (radians about y, 0 = +z). */
  yaw?: number
}

export interface PanelOptions {
  seed?: number
  /**
   * Where the panels are seen from: each tower gets panels on the faces turned toward it. Without
   * one (the bridge), only towers on the left shore get panels, on the faces toward the road.
   */
  viewer?: THREE.Vector3
  /** How far a panel stands off its facade, so it stays in front of it at a distance. */
  lift?: (p: Placement) => number
}

const vertexShader = /* glsl */ `
  attribute vec4 aPanel;   // pattern, seed, layout, intensity
  attribute vec2 aSize;    // panel width and height in metres
  attribute vec3 aColA;
  attribute vec3 aColB;
  varying vec2 vUv;
  varying vec4 vPanel;
  varying vec2 vSize;
  varying vec3 vColA;
  varying vec3 vColB;
  varying float vDepth;
  void main() {
    vUv = uv;
    vPanel = aPanel;
    vSize = aSize;
    vColA = aColA;
    vColB = aColB;
    vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
    vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`

const fragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uFog;
  uniform float uGlow;
  uniform float uOff;
  varying vec2 vUv;
  varying vec4 vPanel;
  varying vec2 vSize;
  varying vec3 vColA;
  varying vec3 vColB;
  varying float vDepth;

  // 0 below edge, 1 above, with a one-pixel soft transition.
  float aa(float edge, float x) {
    float w = max(fwidth(x), 1e-4);
    return smoothstep(edge - w, edge + w, x);
  }
  // 1 inside a stripe of half-width hw (metres) repeating every period, centred on 0; fades to its
  // average coverage once the stripes get only a few pixels wide.
  float stripes(float x, float period, float hw) {
    float d = abs(fract(x / period + 0.5) - 0.5) * period;
    float w = max(fwidth(x), 1e-4);
    float s = 1.0 - smoothstep(hw - w, hw + w, d);
    return mix(s, 2.0 * hw / period, smoothstep(hw * 0.4, hw * 1.1, w));
  }

  void main() {
    vec2 m = vUv * vSize;                       // metres across and up the panel
    vec2 edge = min(vUv, 1.0 - vUv) * vSize;    // metres to the nearest side, top/bottom
    float seed = vPanel.y;
    float t = uTime * (0.75 + seed * 0.5) + seed * 97.0;
    int pattern = int(vPanel.x + 0.5);
    int shape = int(vPanel.z + 0.5);

    // Where the panel has LEDs.
    float mask;
    if (shape == 0) {
      // A big screen, inset from the corners.
      mask = aa(2.5, edge.x) * aa(4.0, edge.y);
    } else if (shape == 1) {
      // Light strips up both corners and a band round the top.
      mask = max(1.0 - aa(1.8, edge.x), aa(vSize.y - 4.0, m.y) * aa(0.6, edge.x));
      mask *= aa(0.4, edge.y);
    } else if (shape == 2) {
      // A band of light at every third floor.
      mask = stripes(m.y, 10.5, 1.4) * aa(1.2, edge.x) * aa(3.0, edge.y);
    } else {
      // Vertical fins of light.
      mask = stripes(m.x - vSize.x * 0.5, max(4.5, vSize.x / 7.0), 0.9) * aa(1.5, edge.x) * aa(3.0, edge.y);
    }

    // What the LEDs are showing: brightness p and the mix c between the panel's two colours.
    float p;
    float c;
    if (pattern == 0) {
      // Bands of colour rising up the tower.
      float ph = m.y / 26.0 - t * 0.22;
      p = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(ph * 6.2832), 1.6);
      c = 0.5 + 0.5 * sin(ph * 1.5708);
    } else if (pattern == 1) {
      // A slow colour wash rolling down the tower, breathing.
      p = (0.55 + 0.45 * sin(t * 0.45)) * (0.55 + 0.45 * sin(m.y / 30.0 + t * 0.5));
      c = 0.5 + 0.5 * sin(t * 0.21 + m.y / 70.0);
    } else if (pattern == 2) {
      // A bright bar sweeping diagonally across, over a dim glow.
      float s = (m.x + m.y * 0.5) / (vSize.x + vSize.y * 0.5);
      float pos = fract(t * 0.07) * 1.8 - 0.4;
      float bar = exp(-pow((s - pos) * 7.0, 2.0));
      p = 0.22 + 0.9 * bar;
      c = bar;
    } else if (pattern == 3) {
      // Crossing waves.
      float a = sin(m.x / 16.0 + m.y / 30.0 - t * 0.55);
      float b = sin(m.y / 21.0 - m.x / 25.0 + t * 0.4);
      p = 0.3 + 0.7 * (0.5 + 0.25 * (a + b));
      c = 0.5 + 0.5 * a;
    } else if (pattern == 4) {
      // Rings spreading out from the middle.
      float r = length(m - vSize * vec2(0.5, 0.55));
      p = 0.25 + 0.75 * pow(0.5 + 0.5 * sin(r / 9.0 - t * 0.9), 2.0);
      c = 0.5 + 0.5 * sin(r / 40.0 - t * 0.2);
    } else {
      // Large blocks, each fading in and out in its own time, with dark seams between them.
      vec2 blk = vec2(max(6.0, vSize.x / 3.0), 16.0);
      vec2 id = floor(m / blk);
      vec2 f = (fract(m / blk) - 0.5) * blk;
      float seam = aa(0.9, blk.x * 0.5 - abs(f.x)) * aa(0.9, blk.y * 0.5 - abs(f.y));
      float h = fract(sin(dot(id, vec2(12.9898, 78.233)) + seed * 43.0) * 43758.5453);
      p = (0.2 + 0.8 * pow(0.5 + 0.5 * sin(t * (0.35 + h * 0.4) + h * 6.2832), 2.0)) * seam;
      c = h;
    }

    vec3 col = mix(vColA, vColB, c) * p * mask * vPanel.w * uGlow;
    // Switching off: each tower has its moment (from its seed) in the shutdown; just before it, the
    // panel flickers on and off, then it's dark.
    float until = 0.12 + 0.82 * fract(seed * 7.13 + 0.17);
    float flick = step(0.45, fract(sin(floor(uTime * 15.0) * 12.9898 + seed * 78.233) * 43758.5453));
    float on = uOff < until - 0.07 ? 1.0 : uOff < until ? flick : 0.0;
    col *= on;
    // Fade into the haze (FogExp2, as the scene's fog).
    float fogK = exp(-uFog * uFog * vDepth * vDepth);
    gl_FragColor = vec4(col * fogK, 1.0);
  }
`

/**
 * LED panels on the office towers in `places` on the left shore (the one you look at), with
 * `baseY` the towers' ground height. Call `place(i => z)` with each tower's current z (they move
 * on the treadmill), and `tick(time)` every frame.
 */
export function ledPanels(places: Placement[], baseY: number, fogDensity: number, opts: PanelOptions = {}) {
  const r = rng(opts.seed ?? 5)
  const viewer = opts.viewer
  // The bridge's view: looking out to the left and ahead.
  const BRIDGE_FRONT = Math.atan2(0.82, 0.57)
  // One panel set per tower: on its lowest office shaft, which carries most of its height.
  const panels: Panel[] = []
  const seen = new Set<string>()
  for (let i = 0; i < places.length; i++) {
    const p = places[i]!
    const tall = p.style === 'office' || (p.style === 'residential' && p.h > 45)
    if (!tall || p.h < 40 || (!viewer && p.x > 0)) continue
    const key = `${Math.round(p.x)}:${Math.round(p.z)}`
    if (seen.has(key)) continue
    seen.add(key)
    if (r() > (p.style === 'office' ? 0.72 : 0.22)) continue
    if (!viewer) {
      if (p.shape === 'round') panels.push({ i, face: 'arc', yaw: BRIDGE_FRONT })
      else {
        panels.push({ i, face: 'x' })
        if (r() < 0.4) panels.push({ i, face: 'z' })
      }
      continue
    }
    const dx = viewer.x - p.x
    const dz = viewer.z - p.z
    if (p.shape === 'round') {
      panels.push({ i, face: 'arc', yaw: Math.atan2(dx, dz) })
      continue
    }
    // The face most turned toward the viewer, and now and then the next one round as well.
    const xFace = dx > 0 ? 'x' : '-x'
    const zFirst = Math.abs(dz) >= Math.abs(dx)
    if (zFirst && dz < 0) continue // (never the case here: the city lies ahead)
    panels.push({ i, face: zFirst ? 'z' : xFace })
    if (r() < 0.35 && Math.abs(zFirst ? dx : dz) > 0.25 * Math.abs(zFirst ? dz : dx)) panels.push({ i, face: zFirst ? xFace : 'z' })
  }

  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uFog: { value: fogDensity }, uGlow: { value: 1 }, uOff: { value: 0 } },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    // Panels sit a little off the facade; this keeps them in front of it even far away.
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  })

  const flat = panels.filter((p) => p.face !== 'arc')
  const arcs = panels.filter((p) => p.face === 'arc')
  // A curved panel over the front 150 degrees of a round tower (centred on +z, turned per tower
  // to face the view).
  const ARC = THREE.MathUtils.degToRad(150)
  const geos = {
    flat: new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0),
    arc: new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 1, true, -ARC / 2, ARC).translate(0, 0.5, 0),
  }

  const build = (list: Panel[], geo: THREE.BufferGeometry) => {
    const n = Math.max(1, list.length)
    const g = geo.clone()
    const aPanel = new Float32Array(n * 4)
    const aSize = new Float32Array(n * 2)
    const aColA = new Float32Array(n * 3)
    const aColB = new Float32Array(n * 3)
    // Panels on the same tower share their show.
    const show = new Map<number, [number, number, number, number, number]>()
    list.forEach((panel, k) => {
      const p = places[panel.i]!
      let s = show.get(panel.i)
      if (!s) {
        const a = Math.floor(r() * LED.length)
        let b = Math.floor(r() * LED.length)
        if (b === a) b = (b + 3) % LED.length
        const layout = panel.face === 'arc' ? (r() < 0.6 ? 0 : 2) : Math.floor(r() * 4)
        s = [Math.floor(r() * 6), r(), layout, a, b]
        show.set(panel.i, s)
      }
      const [pattern, sd, layout, a, b] = s
      // Screens fill a lot of facade, so they run a little dimmer than strips and bands.
      aPanel.set([pattern, sd, layout, layout === 0 ? 0.85 : 1.15], k * 4)
      const width = panel.face === 'x' || panel.face === '-x' ? p.d : panel.face === 'z' ? p.w : (Math.PI * p.w * ARC) / (2 * Math.PI)
      aSize.set([width, p.h], k * 2)
      aColA.set(LED[a]!, k * 3)
      aColB.set(LED[b]!, k * 3)
    })
    g.setAttribute('aPanel', new THREE.InstancedBufferAttribute(aPanel, 4))
    g.setAttribute('aSize', new THREE.InstancedBufferAttribute(aSize, 2))
    g.setAttribute('aColA', new THREE.InstancedBufferAttribute(aColA, 3))
    g.setAttribute('aColB', new THREE.InstancedBufferAttribute(aColB, 3))
    const mesh = new THREE.InstancedMesh(g, material, n)
    mesh.count = list.length
    mesh.frustumCulled = false
    mesh.renderOrder = 2
    return mesh
  }
  const flatMesh = build(flat, geos.flat)
  const arcMesh = build(arcs, geos.arc)
  const group = new THREE.Group()
  group.add(flatMesh, arcMesh)

  const m = new THREE.Matrix4()
  const rot = new THREE.Matrix4()
  const toX = new THREE.Matrix4().makeRotationY(Math.PI / 2)
  const toNegX = new THREE.Matrix4().makeRotationY(-Math.PI / 2)
  /** How far a panel stands off its facade: enough to stay in front of it at a distance. */
  const lift = opts.lift ?? ((p: Placement) => 0.8 + Math.abs(p.x) * 0.0016)
  return {
    group,
    count: panels.length,
    /** Move every panel to its tower's current z. */
    place(zOf: (i: number) => number) {
      flat.forEach((panel, k) => {
        const p = places[panel.i]!
        const z = zOf(panel.i)
        const y = baseY + (p.y ?? 0)
        if (panel.face === 'x' || panel.face === '-x') {
          const sign = panel.face === 'x' ? 1 : -1
          m.makeScale(p.d, p.h, 1)
          rot.copy(sign > 0 ? toX : toNegX)
          m.premultiply(rot)
          m.setPosition(p.x + sign * (p.w / 2 + lift(p)), y, z)
        } else {
          m.makeScale(p.w, p.h, 1)
          m.setPosition(p.x, y, z + p.d / 2 + lift(p))
        }
        flatMesh.setMatrixAt(k, m)
      })
      arcs.forEach((panel, k) => {
        const p = places[panel.i]!
        const s = p.w + 2 * lift(p)
        m.makeScale(s, p.h, s)
        rot.makeRotationY(panel.yaw ?? 0)
        m.premultiply(rot)
        m.setPosition(p.x, baseY + (p.y ?? 0), zOf(panel.i))
        arcMesh.setMatrixAt(k, m)
      })
      flatMesh.instanceMatrix.needsUpdate = true
      arcMesh.instanceMatrix.needsUpdate = true
    },
    tick(time: number) {
      material.uniforms.uTime!.value = time
    },
    /** Switching off, 0 (all on) to 1 (all off): towers go dark one by one, flickering first. */
    setOff(k: number) {
      material.uniforms.uOff!.value = k
      group.visible = k < 1
    },
    /** Overall brightness, 0 (switched off) to 1. */
    setGlow(k: number) {
      material.uniforms.uGlow!.value = k
      group.visible = k > 0.01
    },
  }
}
