import * as THREE from 'three'

/*
 * Rain on a car's windows at speed. Two layers, drawn on a quad just outside the glass:
 *
 * - beads: small drops clinging to the glass, each slowly forming and drying away again
 * - streams: drops blown along the glass by the airflow (back along the side windows, up the
 *   windshield), each a bright head with a thinning trail behind it
 *
 * There is no real refraction: a drop is a faint lit body, a darker rim, a white highlight up and to
 * the left and a little warm light caught in its lower edge, which at night is what reads as water
 * on glass. Positions on the glass are in metres, so drops keep their size on every pane, and every
 * edge is antialiased from screen-space derivatives.
 */

const vertexShader = /* glsl */ `
  attribute vec2 glass;
  varying vec2 vP;
  void main() {
    vP = glass;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const fragmentShader = /* glsl */ `
  uniform float uTime;
  uniform vec2 uDir;
  uniform float uSpeed;
  uniform float uSeed;
  varying vec2 vP;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

  // Shading of one drop: d is the position in units of its radius (inside when length < 1), w the
  // size of a pixel in the same units. Returns premultiplied colour and coverage.
  vec4 drop(vec2 d, float w, float fade) {
    float r = length(d);
    float body = 1.0 - smoothstep(1.0 - w, 1.0 + w, r);
    float rim = smoothstep(0.6, 1.0, r) * body;
    float spec = (1.0 - smoothstep(0.16 - w, 0.16 + w, length(d - vec2(-0.32, 0.36)))) * body;
    float catchLight = smoothstep(0.4, 0.95, -d.y) * (1.0 - smoothstep(0.7, 1.0, r)) * body;
    vec3 col = vec3(0.6, 0.68, 0.8) * 0.06 * body;
    col += vec3(1.0) * 0.45 * spec;
    col += vec3(1.0, 0.8, 0.55) * 0.14 * catchLight;
    float a = body * 0.08 + rim * 0.22 + spec * 0.45;
    return vec4(col, a) * fade;
  }

  void main() {
    // The size of a pixel on the glass, in metres (from the smooth glass coordinates, so it holds
    // steady across cell and lane edges).
    float px = max(length(fwidth(vP)) * 0.7, 1e-5);
    vec4 acc = vec4(0.0);

    // Beads clinging to the glass: a chance of one per 2.2 cm cell, 2 to 5 mm across.
    {
      const float CELL = 0.022;
      vec2 cell = floor(vP / CELL);
      vec2 f = vP / CELL - cell - 0.5;
      float h = hash(cell + uSeed);
      vec2 off = vec2(hash(cell + uSeed + 1.3), hash(cell + uSeed + 2.7)) - 0.5;
      float rad = mix(0.07, 0.17, hash(cell + uSeed + 4.1));
      // Forms, stays, dries away; each bead on its own slow cycle.
      float life = 0.5 + 0.5 * sin(uTime * (0.12 + h * 0.25) + h * 50.0);
      float fade = smoothstep(0.15, 0.55, life) * step(0.45, h);
      vec4 d = drop((f - off * (0.8 - rad * 2.0)) / rad, px / (CELL * rad), fade);
      acc += d * (1.0 - acc.a);
    }

    // Streams blown along the glass in lanes 2.2 cm apart, many lanes empty.
    {
      vec2 dir = normalize(uDir);
      vec2 perp = vec2(-dir.y, dir.x);
      float along = dot(vP, dir);
      float across = dot(vP, perp);
      const float LANE = 0.022;
      float lane = floor(across / LANE);
      float h = hash(vec2(lane, uSeed + 9.1));
      const float PERIOD = 0.7;
      float speed = uSpeed * mix(0.6, 1.4, hash(vec2(lane, uSeed + 3.3)));
      // A little sideways wander as it runs.
      float wander = sin(along * 26.0 + lane * 3.1) * 0.002;
      float ac = across - (lane + 0.5) * LANE - wander;
      float k = fract((along - uTime * speed) / PERIOD + h * 7.0);
      float behind = (1.0 - k) * PERIOD;
      float rad = mix(0.0022, 0.0038, hash(vec2(lane, uSeed + 5.5)));
      float live = step(0.55, h);
      vec4 head = drop(vec2(rad - behind, ac) / rad, px / rad, live);
      acc += head * (1.0 - acc.a);
      // The trail it leaves, thinning and fading behind it.
      float trailLen = 0.06 + 0.1 * h;
      float t = clamp((behind - rad) / trailLen, 0.0, 1.0);
      float halfW = max(rad * 0.3 * (1.0 - t), 0.0);
      float trail = (1.0 - smoothstep(halfW - px, halfW + px, abs(ac))) * step(rad, behind) * (1.0 - t) * live;
      acc += vec4(vec3(0.75, 0.82, 0.92) * 0.12, 0.12) * trail * (1.0 - acc.a);
    }

    gl_FragColor = acc;
  }
`

/** The clock every pane of rain shares. */
const time = { value: 0 }

/** A rain layer for one pane: `dir` is the way the airflow pushes drops, in the pane's metres. */
export function rainMaterial(dir: THREE.Vector2, speed: number, seed: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: time, uDir: { value: dir }, uSpeed: { value: speed }, uSeed: { value: seed } },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    premultipliedAlpha: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  })
}

/**
 * A quad of rain over four corners (in order round the pane), with `glass` coordinates in metres
 * given per corner.
 */
export function rainPane(corners: THREE.Vector3[], glass: Array<[number, number]>, material: THREE.Material): THREE.Mesh {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(corners.flatMap((v) => [v.x, v.y, v.z]), 3))
  g.setAttribute('glass', new THREE.Float32BufferAttribute(glass.flat(), 2))
  g.setIndex([0, 1, 2, 0, 2, 3])
  const m = new THREE.Mesh(g, material)
  m.frustumCulled = false
  m.renderOrder = 3
  return m
}

/** Advance every pane's rain. */
export function tickRain(t: number): void {
  time.value = t
}
