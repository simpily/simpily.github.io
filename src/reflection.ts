import * as THREE from 'three'

/*
 * Water that mirrors the city. A second camera, mirrored below the water's surface, renders what
 * sits above it (only objects on the REFLECT layer: buildings, lights, hills) into a texture at
 * reduced resolution, every frame the water is drawn. The water's own material then blends that
 * image into its sky reflection with a Fresnel term, a slight ripple and a short vertical smear,
 * the way lights stretch on moving water.
 *
 * The reflection is cleared to transparent, so where nothing stands above the water (open sky)
 * the material keeps its own soft sky reflection.
 */

/**
 * A blurred reflection map of a scene's sky (from `sky()`), for water to mirror. The sun's sharp
 * disc is left out, so there is no glint to sparkle. Call `update()` after changing the sky.
 */
export function skyEnvironment(
  renderer: THREE.WebGLRenderer,
  sky: { mesh: THREE.Mesh; uniforms: Record<string, { value: unknown }> },
): { update(): THREE.Texture } {
  const pmrem = new THREE.PMREMGenerator(renderer)
  const envScene = new THREE.Scene()
  const mat = (sky.mesh.material as THREE.ShaderMaterial).clone()
  mat.uniforms.uDisc!.value = 0
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(100, 48, 24), mat))
  let target: THREE.WebGLRenderTarget | null = null
  return {
    update() {
      for (const k of ['uTop', 'uHorizon', 'uBottom', 'uSunColor', 'uSunDir']) {
        ;(mat.uniforms[k]!.value as THREE.Color | THREE.Vector3).copy(sky.uniforms[k]!.value as never)
      }
      mat.uniforms.uSunSize!.value = sky.uniforms.uSunSize!.value
      const next = pmrem.fromScene(envScene, 0, 1, 1000)
      target?.dispose()
      target = next
      return next.texture
    },
  }
}

/** Objects on this layer appear in water reflections. */
export const REFLECT = 1

/** Put an object and everything under it in water reflections. */
export function reflectable(...objects: THREE.Object3D[]): void {
  for (const o of objects) o.traverse((c) => c.layers.enable(REFLECT))
}

export interface ReflectionOptions {
  /** The reflection's resolution as a fraction of the screen's. */
  scale: number
  /** How far the reflection smears vertically, as a fraction of its height per tap. */
  streak: number
  /** How much the water's normal map bends the reflection. */
  distort?: number
  /** Ripple strength in texture space, for water without a normal map. */
  ripple?: number
  /** Multisampling for the reflection (0 on low-power devices). */
  samples?: number
}

export interface Reflection {
  /** Brightness of the reflection (like the material's envMapIntensity). */
  strength: number
  /** Call each frame with the clock, for the ripple. */
  tick(time: number): void
}

/**
 * Makes `water` (a horizontal mesh using `material`) mirror everything on the REFLECT layer.
 * Lights must be on the layer too, to light what it reflects.
 */
export function mirrorWater(water: THREE.Mesh, material: THREE.MeshStandardMaterial, opts: ReflectionOptions): Reflection {
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: opts.samples ?? 0 })
  const cam = new THREE.PerspectiveCamera()
  cam.layers.set(REFLECT)
  const textureMatrix = new THREE.Matrix4()
  const uniforms = {
    uReflMap: { value: target.texture },
    uReflMatrix: { value: textureMatrix },
    uReflStrength: { value: 1 },
    uReflStreak: { value: opts.streak },
    uReflDistort: { value: opts.distort ?? 0 },
    uReflRipple: { value: opts.ripple ?? 0 },
    uReflTime: { value: 0 },
  }

  const prev = material.onBeforeCompile
  material.onBeforeCompile = (shader, renderer) => {
    prev.call(material, shader, renderer)
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'uniform mat4 uReflMatrix;\nvarying vec4 vReflCoord;\nvarying vec2 vReflWorld;\nvoid main() {')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
  vec4 reflWorld = modelMatrix * vec4(transformed, 1.0);
  vReflCoord = uReflMatrix * reflWorld;
  vReflWorld = reflWorld.xz;`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        'void main() {',
        `uniform sampler2D uReflMap;
uniform float uReflStrength, uReflStreak, uReflDistort, uReflRipple, uReflTime;
varying vec4 vReflCoord;
varying vec2 vReflWorld;
void main() {`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
  {
    vec2 ruv = vReflCoord.xy / vReflCoord.w;
    #ifdef USE_NORMALMAP_TANGENTSPACE
      ruv += mapN.xy * uReflDistort;
    #endif
    // A slow ripple, faded out where its waves would get smaller than a pixel or two (so it can
    // never shimmer in the distance).
    float ph = vReflWorld.y * 0.09 + vReflWorld.x * 0.023 + uReflTime * 1.1;
    float fade = 1.0 - smoothstep(0.35, 1.2, fwidth(ph));
    ruv.x += sin(ph) * uReflRipple * fade;
    ruv.y += sin(ph * 0.73 + 1.7) * uReflRipple * 0.6 * fade;
    // A short vertical smear.
    vec4 refl = texture2D(uReflMap, ruv) * 0.3;
    refl += texture2D(uReflMap, ruv + vec2(0.0, uReflStreak)) * 0.22;
    refl += texture2D(uReflMap, ruv - vec2(0.0, uReflStreak)) * 0.22;
    refl += texture2D(uReflMap, ruv + vec2(0.0, 2.0 * uReflStreak)) * 0.13;
    refl += texture2D(uReflMap, ruv - vec2(0.0, 2.0 * uReflStreak)) * 0.13;
    float a = clamp(refl.a, 0.0, 1.0);
    // Water reflects more the flatter you look across it.
    float nv = saturate(dot(geometryNormal, geometryViewDir));
    float f0 = dot(material.specularColorBlended, vec3(0.3333));
    float fres = f0 + (1.0 - f0) * pow(1.0 - nv, 5.0);
    reflectedLight.indirectSpecular = reflectedLight.indirectSpecular * (1.0 - a) + max(refl.rgb, 0.0) * fres * uReflStrength;
  }`,
      )
  }
  const prevKey = material.customProgramCacheKey.bind(material)
  material.customProgramCacheKey = () => prevKey() + '|mirror|' + material.uuid

  const size = new THREE.Vector2()
  const worldPos = new THREE.Vector3()
  const camPos = new THREE.Vector3()
  const normal = new THREE.Vector3(0, 1, 0)
  const rot = new THREE.Matrix4()
  const lookAt = new THREE.Vector3()
  const view = new THREE.Vector3()
  const aim = new THREE.Vector3()
  const plane = new THREE.Plane()
  const clip = new THREE.Vector4()
  const q = new THREE.Vector4()
  const clearColor = new THREE.Color()

  water.onBeforeRender = (renderer, scene, camera) => {
    // Match the screen, at the reflection's scale.
    renderer.getDrawingBufferSize(size)
    const w = Math.max(64, Math.round(size.x * opts.scale))
    const h = Math.max(64, Math.round(size.y * opts.scale))
    if (target.width !== w || target.height !== h) target.setSize(w, h)

    // The mirrored camera (as three's Reflector does it).
    worldPos.setFromMatrixPosition(water.matrixWorld)
    camPos.setFromMatrixPosition(camera.matrixWorld)
    view.subVectors(worldPos, camPos)
    if (view.dot(normal) > 0) return // below the water
    view.reflect(normal).negate().add(worldPos)
    rot.extractRotation(camera.matrixWorld)
    lookAt.set(0, 0, -1).applyMatrix4(rot).add(camPos)
    aim.subVectors(worldPos, lookAt).reflect(normal).negate().add(worldPos)
    cam.position.copy(view)
    cam.up.set(0, 1, 0).applyMatrix4(rot).reflect(normal)
    cam.lookAt(aim)
    cam.far = (camera as THREE.PerspectiveCamera).far
    cam.updateMatrixWorld()
    cam.projectionMatrix.copy(camera.projectionMatrix)
    cam.projectionMatrix.elements[8]! *= -1
    cam.projectionMatrix.elements[12]! *= -1
    textureMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
    textureMatrix.multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse)

    // Clip away everything below the water with an oblique near plane.
    plane.setFromNormalAndCoplanarPoint(normal, worldPos).applyMatrix4(cam.matrixWorldInverse)
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant)
    const e = cam.projectionMatrix.elements
    q.x = (Math.sign(clip.x) + e[8]!) / e[0]!
    q.y = (Math.sign(clip.y) + e[9]!) / e[5]!
    q.z = -1
    q.w = (1 + e[10]!) / e[14]!
    clip.multiplyScalar(2 / clip.dot(q))
    e[2] = clip.x
    e[6] = clip.y
    e[10] = clip.z + 1
    e[14] = clip.w

    // Render into a transparent target: open sky stays empty, so the water keeps its own sky.
    const current = renderer.getRenderTarget()
    const shadows = renderer.shadowMap.autoUpdate
    const background = scene.background
    renderer.getClearColor(clearColor)
    const clearAlpha = renderer.getClearAlpha()
    renderer.shadowMap.autoUpdate = false
    scene.background = null
    renderer.setClearColor(0x000000, 0)
    renderer.setRenderTarget(target)
    renderer.state.buffers.depth.setMask(true)
    renderer.clear()
    renderer.render(scene, cam)
    renderer.setRenderTarget(current)
    renderer.setClearColor(clearColor, clearAlpha)
    scene.background = background
    renderer.shadowMap.autoUpdate = shadows
  }

  return {
    get strength() {
      return uniforms.uReflStrength.value
    },
    set strength(v: number) {
      uniforms.uReflStrength.value = v
    },
    tick(time) {
      uniforms.uReflTime.value = time
    },
  }
}
