import type { Hologram } from './hologram'
import type { ShopVisit } from './scenes/interiors'
import * as THREE from 'three'
import { rng } from './textures'

/** Every scene implements this. `update` also places the camera. */
export interface World {
  scene: THREE.Scene
  update(t: number, time: number, camera: THREE.PerspectiveCamera): void
  /** Objects a click can open, each with `userData.shop` set. */
  pickables: THREE.Object3D[]
  /** Things that open a link in a new tab when clicked, each with `userData.link` set. */
  links?: THREE.Object3D[]
  /** The shops you can go into, by shop id, each with the shop's group (its space is room space). */
  visits?: Record<string, ShopVisit & { group: THREE.Object3D }>
  /** A display in the scene that takes clicks (the taxi radio's hologram). */
  hologram?: Hologram
  /** Mirror planes that must re-render at the new size. */
  resize?(w: number, h: number): void
}

/**
 * Rain as falling line streaks. Each drop's position is a closed form of time inside a box that
 * follows the camera, so nothing is simulated frame to frame.
 */
export function rain(count: number, box: THREE.Vector3, opacity = 0.35): {
  mesh: THREE.LineSegments
  set(time: number, center: THREE.Vector3, drift: THREE.Vector3): void
  /** Keep the rain out of a sphere (the inside of the taxi). Radius 0 turns it off. */
  hole(center: THREE.Vector3, radius: number): void
  /** Keep the rain out of rooms (up to 16): each given by the inverse of its world matrix, all
   *  spanning min..max in their own space. */
  keepOut(rooms: THREE.Matrix4[], min: THREE.Vector3, max: THREE.Vector3): void
} {
  const r = rng(99)
  const seeds = new Float32Array(count * 2 * 3)
  const ends = new Float32Array(count * 2)
  for (let i = 0; i < count; i++) {
    const sx = r()
    const sy = r()
    const sz = r()
    for (let e = 0; e < 2; e++) {
      seeds.set([sx, sy, sz], (i * 2 + e) * 3)
      ends[i * 2 + e] = e
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(seeds, 3))
  geo.setAttribute('aEnd', new THREE.BufferAttribute(ends, 1))
  const uniforms = {
    uTime: { value: 0 },
    uCenter: { value: new THREE.Vector3() },
    uBox: { value: box.clone() },
    uVel: { value: new THREE.Vector3(0.6, -11, 0) },
    uDrift: { value: new THREE.Vector3() },
    uOpacity: { value: opacity },
    uHole: { value: new THREE.Vector4(0, 0, 0, 0) },
    uRooms: { value: Array.from({ length: 16 }, () => new THREE.Matrix4()) },
    uRoomCount: { value: 0 },
    uRoomMin: { value: new THREE.Vector3() },
    uRoomMax: { value: new THREE.Vector3() },
  }
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute float aEnd;
      uniform float uTime;
      uniform vec3 uCenter, uBox, uVel, uDrift;
      varying float vEnd;
      varying vec3 vWorld;
      void main() {
        vec3 v = uVel + uDrift;
        // Start inside the box, fall with v, wrap around the box that follows the camera.
        vec3 p = position * uBox + v * uTime * (0.85 + position.x * 0.3);
        p = mod(p - (uCenter - uBox * 0.5), uBox) + (uCenter - uBox * 0.5);
        p -= normalize(v) * aEnd * 0.55;
        vEnd = aEnd;
        vWorld = p;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform vec4 uHole;
      uniform mat4 uRooms[16];
      uniform int uRoomCount;
      uniform vec3 uRoomMin, uRoomMax;
      varying float vEnd;
      varying vec3 vWorld;
      void main() {
        if (uHole.w > 0.0 && distance(vWorld, uHole.xyz) < uHole.w) discard;
        for (int i = 0; i < 16; i++) {
          if (i >= uRoomCount) break;
          vec3 q = (uRooms[i] * vec4(vWorld, 1.0)).xyz;
          if (all(greaterThan(q, uRoomMin)) && all(lessThan(q, uRoomMax))) discard;
        }
        gl_FragColor = vec4(0.78, 0.86, 1.0, uOpacity * (1.0 - vEnd * 0.7));
      }
    `,
  })
  const mesh = new THREE.LineSegments(geo, mat)
  mesh.frustumCulled = false
  return {
    mesh,
    set(time, center, drift) {
      uniforms.uTime.value = time
      uniforms.uCenter.value.copy(center)
      uniforms.uDrift.value.copy(drift)
    },
    hole(center, radius) {
      uniforms.uHole.value.set(center.x, center.y, center.z, radius)
    },
    keepOut(rooms, min, max) {
      const n = Math.min(16, rooms.length)
      for (let i = 0; i < n; i++) uniforms.uRooms.value[i]!.copy(rooms[i]!)
      uniforms.uRoomCount.value = n
      uniforms.uRoomMin.value.copy(min)
      uniforms.uRoomMax.value.copy(max)
    },
  }
}

/**
 * A gradient sky dome with a sun. Colours are uniforms so the summit can move from night to
 * sunrise as you scroll.
 */
export function sky(radius = 4000): {
  mesh: THREE.Mesh
  uniforms: {
    uTop: { value: THREE.Color }
    uHorizon: { value: THREE.Color }
    uBottom: { value: THREE.Color }
    uSunDir: { value: THREE.Vector3 }
    uSunColor: { value: THREE.Color }
    uSunSize: { value: number }
    uDisc: { value: number }
  }
} {
  const uniforms = {
    uTop: { value: new THREE.Color(0x0a1630) },
    uHorizon: { value: new THREE.Color(0x2c4a7a) },
    uBottom: { value: new THREE.Color(0x050810) },
    uSunDir: { value: new THREE.Vector3(0, -1, 0) },
    uSunColor: { value: new THREE.Color(0xffb15c) },
    uSunSize: { value: 0.0 },
    // 1 draws the sun's sharp disc and tight halo; 0 keeps only its broad glow.
    uDisc: { value: 1.0 },
  }
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop, uHorizon, uBottom, uSunColor, uSunDir;
      uniform float uSunSize, uDisc;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = h > 0.0
          ? mix(uHorizon, uTop, pow(smoothstep(0.0, 0.55, h), 0.7))
          : mix(uHorizon, uBottom, smoothstep(0.0, 0.12, -h));
        // Glow around the sun, warmest near the horizon. The disc has a soft edge and only shows
        // above the horizon, so it can't wink through gaps in the skyline below it.
        float s = max(dot(d, normalize(uSunDir)), 0.0);
        float above = smoothstep(-0.01, 0.03, h) * uDisc;
        col += uSunColor * (pow(s, 6.0) * 0.35 + pow(s, 64.0) * 0.6 * above) * uSunSize;
        col += uSunColor * smoothstep(0.9988, 0.9996, s) * 2.2 * uSunSize * above;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 24), mat)
  mesh.frustumCulled = false
  mesh.renderOrder = -1
  return { mesh, uniforms }
}
