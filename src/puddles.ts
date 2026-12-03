/*
 * Rain on the puddles. The puddles are holes in the wet ground through which a mirror shows
 * (city.ts), so this is the mirror's shader with rings added: the ground is split into cells about
 * half a metre across, and in each a drop lands somewhere new every second or so. Its ring spreads
 * and fades, bending the reflection as it passes and catching a little light on its crest. Two
 * such layers, offset, so the drops don't line up. Far off the rings fade out (they'd only shimmer).
 *
 * Wet asphalt doesn't mirror a light as a point: it smears it into a long vertical streak. So the
 * reflection is also sampled up and down the screen, and each pixel keeps the brightest of those
 * samples (fading with distance along the streak): bright signs and lamps stretch into streaks,
 * while dark surroundings stay as they were.
 */

const RIPPLES = /* glsl */ `
  vec2 rHash22(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.xx + q.yz) * q.zy);
  }
  float rHash12(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  // The slope of the water (xy) and how much crest there is (z), at p (in cells), at time t.
  vec3 ripples(vec2 p, float t) {
    vec3 acc = vec3(0.0);
    vec2 cell = floor(p);
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 c = cell + vec2(float(i), float(j));
        float period = 0.8 + rHash12(c + 3.7) * 0.9;
        float tt = t / period + rHash12(c + 7.1);
        float age = fract(tt);
        // Each time round, the drop lands somewhere else in its cell.
        vec2 centre = c + rHash22(c + floor(tt) * vec2(17.3, 9.1));
        vec2 d = p - centre;
        float dist = length(d);
        float x = dist - age * 0.85;
        float fade = (1.0 - age) * (1.0 - age);
        float band = exp(-x * x * 70.0) * fade;
        acc.xy += d / (dist + 1e-4) * cos(x * 42.0) * band;
        acc.z += max(sin(x * 42.0), 0.0) * band;
      }
    }
    return acc;
  }
`

export const RippleReflectorShader = {
  name: 'RippleReflectorShader',
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    uTime: { value: 0 },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec2 vGround;
    varying float vDist;

    #include <common>
    #include <logdepthbuf_pars_vertex>

    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      vGround = (modelMatrix * vec4(position, 1.0)).xz;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vDist = -mv.z;
      gl_Position = projectionMatrix * mv;
      #include <logdepthbuf_vertex>
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform float uTime;
    varying vec4 vUv;
    varying vec2 vGround;
    varying float vDist;

    #include <logdepthbuf_pars_fragment>

    float blendOverlay(float base, float blend) {
      return base < 0.5 ? (2.0 * base * blend) : (1.0 - 2.0 * (1.0 - base) * (1.0 - blend));
    }
    vec3 blendOverlay(vec3 base, vec3 blend) {
      return vec3(blendOverlay(base.r, blend.r), blendOverlay(base.g, blend.g), blendOverlay(base.b, blend.b));
    }
    ${RIPPLES}

    void main() {
      #include <logdepthbuf_fragment>
      float near = smoothstep(26.0, 6.0, vDist);
      vec3 w = vec3(0.0);
      if (near > 0.0) {
        vec2 p = vGround / 0.45;
        w = ripples(p, uTime);
        #ifndef LOW_TIER
        w += ripples(p * 1.31 + vec2(11.3, 4.7), uTime * 1.07 + 2.3) * 0.8;
        #endif
        w *= near;
      }
      // Bend the reflection along the slope (in projected space, so scale by w).
      vec4 uv = vUv;
      uv.xy += w.xy * 0.005 * vUv.w;
      vec4 base = texture2DProj(tDiffuse, uv);
      // The streak: mostly toward you (down the screen), a little the other way; shorter far off.
      float len = 0.075 * mix(1.0, 0.45, smoothstep(6.0, 40.0, vDist));
      vec3 smear = base.rgb;
      #ifdef LOW_TIER
      const int TAPS = 6;
      #else
      const int TAPS = 12;
      #endif
      for (int i = 1; i <= TAPS; i++) {
        float k = float(i) / float(TAPS);
        // A wobble across the streak, so it reads as water rather than a smeared photo.
        float wob = sin(k * 9.0 + vGround.x * 3.1 + uTime * 1.7) * 0.0018;
        vec4 up = uv;
        up.xy += vec2(wob, len * k) * vUv.w;
        vec4 down = uv;
        down.xy += vec2(-wob, -len * 0.35 * k) * vUv.w;
        float fall = (1.0 - k) * (1.0 - k);
        smear = max(smear, texture2DProj(tDiffuse, up).rgb * fall);
        smear = max(smear, texture2DProj(tDiffuse, down).rgb * fall * 0.8);
      }
      base.rgb = mix(base.rgb, smear, 0.85);
      vec3 c = blendOverlay(base.rgb, color);
      // The crests catch the light: brighter where the reflection is bright, a faint sheen elsewhere.
      c += c * w.z * 0.45 + vec3(0.02, 0.024, 0.03) * w.z;
      gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
}
