import * as THREE from 'three'

// A Hasselblad 500EL with the 250 mm lens: each frame takes in under 13 degrees.
export const FRAME = 12.85
const SIZE = 2048
const PASSES = 12

export const FILMS = {
  colour: { colour: 1, contrast: 1.34, grain: 0.03, speed: 1 },
  black: { colour: 0, contrast: 1.2, grain: 0.045, speed: 0.95 },
}

const filmShader = /* glsl */ `
  uniform sampler2D scene, mask;
  uniform float stops, haze, colour, contrast, grain, seed;
  varying vec2 vUv;

  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float clump(vec2 p) {
    return noise(p) + 0.6 * noise(p * 1.9 + 7.0) + 0.4 * noise(p * 3.7 + 19.0) - 1.0;
  }

  // How much of the lens sees past the window frame. The frame is a hand's width
  // away and the lens is set to infinity, so its edge melts across half the picture.
  float clear() {
    float open = 0.0;
    for (int i = 0; i < 48; i++) {
      float r = sqrt((float(i) + 0.5) / 48.0) * 0.26;
      float a = float(i) * 2.39996;
      open += textureLod(mask, (vUv + vec2(cos(a), sin(a)) * r) * 0.5 + 0.25, 3.5).r;
    }
    return open / 48.0;
  }
`

const develop = /* glsl */ `
  void main() {
    vec3 light = texture(scene, vUv).rgb;
    // light that bounces inside the lens, and off the back of the film
    vec3 near = textureLod(scene, vUv, 3.5).rgb;
    vec3 wide = textureLod(scene, vUv, 6.5).rgb;
    vec3 all = textureLod(scene, vUv, 9.0).rgb;
    light = light * 0.95 + near * vec3(0.045, 0.03, 0.02) + wide * 0.006;
    vec3 halo = textureLod(scene, vUv, 5.2).rgb;
    light = mix(light, halo * 0.3 + wide * 0.35 + all * 0.35, haze);
    light *= clear();
    vec2 v = vUv - 0.5;
    light *= 1.0 - 0.55 * dot(v, v);
    light *= exp2(stops);

    if (colour < 0.5) light = vec3(dot(light, vec3(0.3, 0.45, 0.25)));

    // the film's own curve: slow to start, slow to finish, steep in between
    vec3 x = pow(max(light, 0.0), vec3(contrast) * mix(vec3(1.0), vec3(1.03, 1.0, 0.97), colour));
    vec3 seen = x / (x + 0.45);
    seen += mix(vec3(0.0016), vec3(0.0009, 0.0011, 0.0015), colour);

    vec3 c = sRGBTransferOETF(vec4(seen, 1.0)).rgb;
    float grey = dot(c, vec3(0.33));
    float amount = grain * (0.35 + 1.6 * grey * (1.0 - grey) * 1.6);
    vec2 p = vUv * 1100.0 + seed * 91.0;
    vec3 g = mix(vec3(clump(p)), vec3(clump(p), clump(p + 40.0), clump(p + 80.0)) * 0.6 + clump(p + 9.0) * 0.4, colour);
    c += g * amount;
    gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
  }
`

export function makeDarkroom(renderer, outside, inside) {
  const lens = new THREE.PerspectiveCamera(FRAME, 1, 4, 5000)
  const close = new THREE.PerspectiveCamera(FRAME * 2, 1, 1, 200)
  const pass = new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.HalfFloatType, samples: 4 })
  const exposed = new THREE.WebGLRenderTarget(SIZE, SIZE, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
  })
  const mask = new THREE.WebGLRenderTarget(512, 512, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
  const print = new THREE.WebGLRenderTarget(SIZE, SIZE, { depthBuffer: false })
  const shut = new THREE.MeshBasicMaterial({ color: 0, side: THREE.DoubleSide })
  const uniforms = {
    scene: { value: exposed.texture },
    mask: { value: mask.texture },
    stops: { value: 0 },
    haze: { value: 0 },
    colour: { value: 1 },
    contrast: { value: 1 },
    grain: { value: 0 },
    seed: { value: 0 },
  }
  const sheet = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms,
      depthTest: false,
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: filmShader + develop,
    }),
  )
  sheet.frustumCulled = false
  const add = new THREE.Mesh(
    sheet.geometry,
    new THREE.ShaderMaterial({
      uniforms: { picture: { value: pass.texture } },
      depthTest: false,
      transparent: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      vertexShader: sheet.material.vertexShader,
      fragmentShader: `uniform sampler2D picture; varying vec2 vUv; void main() { gl_FragColor = vec4(texture(picture, vUv).rgb / ${PASSES}.0, 1.0); }`,
    }),
  )
  add.frustumCulled = false
  const adding = new THREE.Scene().add(add)
  const bench = new THREE.Scene().add(sheet)
  const still = new THREE.Camera()
  const white = new THREE.Color(1, 1, 1)
  const black = new THREE.Color(0, 0, 0)

  // look: which way the lens points outside. eye, head: where the camera is in the cabin.
  return function expose({ look, eye, head, film, aperture, haze = 0 }) {
    lens.quaternion.copy(look)
    outside.look(lens, 0.25)
    renderer.setClearColor(black, 1)
    renderer.setRenderTarget(exposed)
    renderer.clear()
    const { sharp } = outside.moon.material.uniforms
    sharp.value = 0.22
    for (let i = 0; i < PASSES; i++) {
      // step the lens by fractions of a pixel so the passes add up to one sharp frame
      lens.setViewOffset(SIZE, SIZE, ((i * 0.7549) % 1) - 0.5, ((i * 0.5698) % 1) - 0.5, SIZE, SIZE)
      renderer.setRenderTarget(pass)
      renderer.clear()
      renderer.render(outside.scene, lens)
      renderer.setRenderTarget(exposed)
      renderer.render(adding, still)
    }
    sharp.value = 1

    renderer.setRenderTarget(mask)
    renderer.setClearColor(white, 1)
    renderer.clear()
    if (eye) {
      close.position.copy(eye)
      close.quaternion.copy(head)
      inside.overrideMaterial = shut
      renderer.render(inside, close)
      inside.overrideMaterial = null
    }
    renderer.setClearColor(black, 1)

    const stock = FILMS[film]
    uniforms.stops.value = 2 * Math.log2(11 / aperture) + Math.log2(stock.speed)
    uniforms.haze.value = haze
    uniforms.colour.value = stock.colour
    uniforms.contrast.value = stock.contrast
    uniforms.grain.value = stock.grain
    uniforms.seed.value = Math.random()
    renderer.setRenderTarget(print)
    renderer.render(bench, still)

    const bytes = new Uint8Array(SIZE * SIZE * 4)
    renderer.readRenderTargetPixels(print, 0, 0, SIZE, SIZE, bytes)
    renderer.setRenderTarget(null)

    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = SIZE
    const pixels = new ImageData(SIZE, SIZE)
    const row = SIZE * 4
    for (let y = 0; y < SIZE; y++) pixels.data.set(bytes.subarray((SIZE - 1 - y) * row, (SIZE - y) * row), y * row)
    canvas.getContext('2d').putImageData(pixels, 0, 0)
    return canvas
  }
}
