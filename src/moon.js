import * as THREE from 'three'
import { MOON_RADIUS, SUN } from './flight.js'

// The Moon is one patch of 48 x 48 quads, drawn a few hundred times: large patches
// far away, small ones close by. Heights are read in the vertex shader, slopes and
// brightness in the fragment shader.
const QUADS = 48
const MAX_TILES = 900
const NEAR = { west: 90, east: 122, south: -24, north: 8 }
const rad = Math.PI / 180

const vertexShader = /* glsl */ `
  uniform sampler2D nearHeight, farHeight;
  uniform vec4 nearBox;
  uniform vec3 eye;
  uniform float radius;
  attribute vec3 tile;      // west, south, size in degrees
  varying vec3 vUp, vRay;
  varying vec2 vLonLat;
  varying float vNear;

  float nearness(vec2 p) {
    vec2 a = smoothstep(vec2(0.0), vec2(1.2), p - nearBox.xz);
    vec2 b = smoothstep(vec2(0.0), vec2(1.2), nearBox.yw - p);
    return a.x * a.y * b.x * b.y;
  }

  void main() {
    vec2 p = tile.xy + position.xy * tile.z;
    p.y = clamp(p.y, -90.0, 90.0);
    vLonLat = p;
    vNear = nearness(p);
    float far = texture(farHeight, vec2(p.x / 360.0 + 0.5, p.y / 180.0 + 0.5)).r;
    float near = texture(nearHeight, (p - nearBox.xz) / (nearBox.yw - nearBox.xz)).r;
    float h = mix(far, near, vNear) - position.z * tile.z * 1.5;
    vec2 a = radians(p);
    vUp = vec3(cos(a.y) * cos(a.x), cos(a.y) * sin(a.x), sin(a.y));
    vRay = vUp * (radius + h) - eye;
    gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * vRay, 1.0);
  }
`

const fragmentShader = /* glsl */ `
  uniform sampler2D nearDetail, farColour, farHeight;
  uniform vec4 nearBox;
  uniform vec3 sun;
  uniform float sharp, punch;
  varying vec3 vUp, vRay;
  varying vec2 vLonLat;
  varying float vNear;

  vec3 hash3(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yxz + 33.33);
    return fract((q.xxy + q.yzz) * q.zyx);
  }

  float mottle(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash3(i).x, hash3(i + vec2(1, 0)).x, f.x), mix(hash3(i + vec2(0, 1)).x, hash3(i + vec2(1, 1)).x, f.x), f.y) - 0.5;
  }
  // The maps stop at about 100 m a pixel. Below that the ground is peppered with small
  // young craters, which show as bright specks. These are made up, not mapped: for each
  // doubling in size there are about four times fewer.
  float specks(vec2 km, float pixel) {
    float sum = 0.0;
    float cell = 0.55;
    for (int i = 0; i < 4; i++) {
      vec2 p = km / cell + float(i) * 17.3;
      vec2 id = floor(p);
      vec3 h = hash3(id);
      float r = mix(0.05, 0.17, h.z * h.z);
      float d = length(fract(p) - 0.25 - 0.5 * h.xy);
      float soft = pixel / cell;
      float dot_ = smoothstep(r + soft, r * 0.3, d) * min(1.0, r * r / (soft * soft + 1e-6));
      // they come in drifts, thrown out together, with bare ground between
      float drift = mottle(km * 0.045 + 3.0) + 0.6 * mottle(km * 0.19 + 8.0);
      sum += dot_ * step(fract(h.x * 91.7 + h.y * 47.3), 0.16 + 0.3 * drift) * (0.15 + 0.85 * h.z * h.z);
      cell *= 2.0;
    }
    return sum;
  }

  void main() {
    vec2 farUv = vec2(vLonLat.x / 360.0 + 0.5, vLonLat.y / 180.0 + 0.5);
    vec3 tint = texture(farColour, farUv).rgb;
    float shine = dot(tint, vec3(0.3333));

    // slopes from the coarse map
    vec2 px = 1.0 / vec2(textureSize(farHeight, 0));
    float cosLat = max(0.05, length(vUp.xy));
    float metre = radians(360.0) * 1737.4 * px.x;
    vec2 slope = vec2(
      texture(farHeight, farUv + vec2(px.x, 0.0)).r - texture(farHeight, farUv - vec2(px.x, 0.0)).r,
      texture(farHeight, farUv + vec2(0.0, px.y)).r - texture(farHeight, farUv - vec2(0.0, px.y)).r
    ) / (2.0 * metre * vec2(cosLat, 1.0));
    float albedo = shine * 0.24;
    float fresh = 0.0;

    if (vNear > 0.0) {
      // Near the edge of the Moon the ground is squashed a hundredfold, more than the
      // graphics card's own filter allows for, so photographs ask for a finer level
      // and average many exposures instead.
      vec2 at = (vLonLat - nearBox.xz) / (nearBox.yw - nearBox.xz);
      vec3 d = textureGrad(nearDetail, at, dFdx(at) * sharp, dFdy(at) * sharp).rgb;
      vec2 s = (d.rg * 255.0 - 128.0) / 127.0;
      slope = mix(slope, s * abs(s), vNear);
      albedo = mix(albedo, d.b * d.b * 0.22, vNear);
      fresh = vNear * smoothstep(0.13, 0.2, d.b * d.b * 0.22);
    }

    vec2 km = vLonLat * vec2(0.981, 1.0) * 30.323;
    vec2 span = fwidth(km);
    float pixel = min(span.x, span.y) * (0.4 + 0.6 * sharp);
    float s = specks(km, pixel);
    float rough = mottle(km * 2.3) + mottle(km * 5.1 + 9.0) * smoothstep(0.4, 0.05, pixel);
    // dust slides off steep walls and leaves clean, brighter rock
    float steep = smoothstep(0.16, 0.6, length(slope));
    albedo *= 1.0 + 0.08 * rough + 0.6 * s + 0.24 * steep;
    fresh = min(1.0, fresh + 0.7 * s + 0.3 * steep);

    vec3 up = normalize(vUp);
    vec3 east = normalize(vec3(-up.y, up.x, 0.0));
    vec3 north = cross(up, east);
    vec3 n = normalize(up - east * slope.x - north * slope.y);
    vec3 toEye = -normalize(vRay);

    // Lunar-Lambert: the Moon hardly darkens towards its edge, which is why it
    // looks like a disc and not a ball. It also flares when the Sun is behind you.
    float mu0 = max(dot(n, sun), 0.0);
    float mu = max(dot(up, toEye), 0.0) + 0.02;
    float phase = acos(clamp(dot(toEye, sun), -1.0, 1.0));
    float L = exp(-phase / 1.0);
    float light = L * 2.0 * mu0 / (mu0 + mu) + (1.0 - L) * mu0;
    light *= 0.62 + 0.38 * exp(-phase / 0.9) + 0.45 * exp(-phase / 0.09);

    // old ground is brownish grey, ground thrown out by young craters a cooler white
    vec3 colour = mix(vec3(1.0), tint / max(shine, 0.02), 0.25);
    colour *= mix(vec3(1.05, 0.985, 0.91), vec3(0.98, 1.0, 1.02), fresh);
    // film flattens the ground more than an eye does
    float value = 0.107 * pow(albedo / 0.107, 1.35 + 0.65 * punch) * (1.0 + 0.12 * punch);
    colour *= mix(vec3(1.0), vec3(1.05, 1.0, 0.94), punch);
    gl_FragColor = vec4(colour * value * light * 1.9, 1.0);
  }
`

function patchGeometry() {
  const position = []
  const index = []
  const row = QUADS + 3
  for (let j = 0; j < row; j++) {
    for (let i = 0; i < row; i++) {
      const x = Math.min(Math.max(i - 1, 0), QUADS)
      const y = Math.min(Math.max(j - 1, 0), QUADS)
      const skirt = i === 0 || j === 0 || i === row - 1 || j === row - 1
      position.push(x / QUADS, y / QUADS, skirt ? 1 : 0)
      if (i && j) {
        const a = (j - 1) * row + i - 1
        index.push(a, a + 1, a + row, a + 1, a + row + 1, a + row)
      }
    }
  }
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setIndex(index)
  g.setAttribute('tile', new THREE.InstancedBufferAttribute(new Float32Array(MAX_TILES * 3), 3).setUsage(THREE.DynamicDrawUsage))
  return g
}

// Most of the wait is the Moon, so the start screen counts its bytes.
export const arriving = { got: 0, of: 0, show() {} }

async function bitmap(url, options) {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${url}: ${r.status}`)
  arriving.of += Number(r.headers.get('content-length'))
  const count = new TransformStream({
    transform(piece, out) {
      arriving.got += piece.byteLength
      arriving.show()
      out.enqueue(piece)
    },
  })
  const file = await new Response(r.body.pipeThrough(count)).blob()
  return createImageBitmap(file, { colorSpaceConversion: 'none', premultiplyAlpha: 'none', ...options })
}

// Heights are stored as 16 bits split over red and green, a third of a metre a step.
async function heights(url) {
  const image = await bitmap(url)
  const { width, height } = image
  const c = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })
  c.drawImage(image, 0, 0)
  const half = new Uint16Array(width * height)
  for (let y = 0; y < height; y += 512) {
    const rows = Math.min(512, height - y)
    const d = c.getImageData(0, y, width, rows).data
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < width; i++) {
        const k = (j * width + i) * 4
        const km = ((d[k] * 256 + d[k + 1]) / 3 - 10000) / 1000
        half[(height - 1 - y - j) * width + i] = THREE.DataUtils.toHalfFloat(km)
      }
  }
  const t = new THREE.DataTexture(half, width, height, THREE.RedFormat, THREE.HalfFloatType)
  t.magFilter = t.minFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

async function picture(url, renderer, colour) {
  const max = renderer.capabilities.maxTextureSize
  const image = await bitmap(url, { imageOrientation: 'flipY', ...(max < 8192 ? { resizeWidth: 4096 } : {}) })
  const t = new THREE.Texture(image)
  t.flipY = false
  t.generateMipmaps = true
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.anisotropy = renderer.capabilities.getMaxAnisotropy()
  if (colour) t.colorSpace = THREE.SRGBColorSpace
  t.needsUpdate = true
  return t
}

export async function loadMoon(renderer) {
  const base = import.meta.env.BASE_URL + 'moon/'
  const [nearHeight, farHeight, nearDetail, farColour] = await Promise.all([
    heights(base + 'near-height.png'),
    heights(base + 'far-height.png'),
    picture(base + 'near-detail.avif', renderer),
    picture(base + 'far-colour.webp', renderer, true),
  ])
  farHeight.wrapS = THREE.RepeatWrapping
  farColour.wrapS = THREE.RepeatWrapping

  const eye = new THREE.Vector3()
  const geometry = patchGeometry()
  const tiles = geometry.attributes.tile
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        nearHeight: { value: nearHeight },
        farHeight: { value: farHeight },
        nearDetail: { value: nearDetail },
        farColour: { value: farColour },
        nearBox: { value: new THREE.Vector4(NEAR.west, NEAR.east, NEAR.south, NEAR.north) },
        radius: { value: MOON_RADIUS },
        eye: { value: eye },
        sun: { value: SUN },
        sharp: { value: 1 },
        punch: { value: 1 },
      },
    }),
  )
  mesh.frustumCulled = false

  let count = 0
  const middle = new THREE.Vector3()
  const frustum = new THREE.Frustum()
  const seen = new THREE.Matrix4()
  const bound = new THREE.Sphere()
  let looking = false
  let coarse = 0.3
  function visit(west, south, size, altitude) {
    const lat = (south + size / 2) * rad
    const lon = (west + size / 2) * rad
    middle.set(Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat))
    const reach = size * rad * 0.71
    const angle = middle.angleTo(eye)
    // nothing beyond the horizon, plus what a tall mountain could still show
    if (angle - reach > 0.46) return
    if (looking && size < 20) {
      bound.center.copy(middle).multiplyScalar(MOON_RADIUS).sub(eye)
      bound.radius = reach * MOON_RADIUS + 9
      if (!frustum.intersectsSphere(bound)) return
    }
    const distance = Math.hypot(altitude, Math.max(0, angle - reach) * MOON_RADIUS)
    if (size > 0.18 && size * rad * MOON_RADIUS > distance * coarse) {
      const s = size / 2
      visit(west, south, s, altitude)
      visit(west + s, south, s, altitude)
      visit(west, south + s, s, altitude)
      visit(west + s, south + s, s, altitude)
    } else if (count < MAX_TILES) tiles.setXYZ(count++, west, south, size)
  }

  // Lay out ground for one view: only what that lens can see, finer near by.
  mesh.lay = (position, camera, detail = 0.42) => {
    eye.copy(position)
    coarse = detail
    looking = !!camera
    if (camera) frustum.setFromProjectionMatrix(seen.multiplyMatrices(camera.projectionMatrix, seen.makeRotationFromQuaternion(camera.quaternion).transpose()))
    count = 0
    for (let w = -180; w < 180; w += 45) for (let s = -90; s < 90; s += 45) visit(w, s, 45, eye.length() - MOON_RADIUS)
    geometry.instanceCount = count
    tiles.needsUpdate = true
  }
  return mesh
}
