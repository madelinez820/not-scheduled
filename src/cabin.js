import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'

// The inside of Columbia as the Smithsonian scanned it, with its real hatch shut.
// Units are centimetres. Two baked lights: the Moon through the windows, and a lamp.
export const light = {
  moon: { value: 1 },
  lamp: { value: 0.012 },
}

const wall = {
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D paint, moonMap, lampMap;
    uniform float moon, lamp;
    varying vec2 vUv;
    void main() {
      vec3 a = texture(moonMap, vUv).rgb, b = texture(lampMap, vUv).rgb;
      // the light was baked on the inside face; the backs of panels only show through cracks
      float inner = gl_FrontFacing ? 1.0 : 0.03;
      gl_FragColor = vec4(texture(paint, vUv).rgb * (a * a * a * moon + b * b * b * lamp) * inner, 1.0);
    }
  `,
}

// Switches and rivets: far too many for a picture, so each corner carries its own light.
const small = {
  vertexShader: /* glsl */ `
    attribute vec3 _moon, _lamp;
    uniform float moon, lamp;
    varying vec3 vColour;
    void main() {
      vColour = _moon * _moon * _moon * moon + _lamp * _lamp * _lamp * lamp;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    varying vec3 vColour;
    void main() { gl_FragColor = vec4(vColour, 1.0); }
  `,
}

// Half a million triangles is too many to draw when most are behind you. Deal them into
// half-metre blocks that share the same corners, so whole blocks can be skipped.
function deal(part, block = 50) {
  const { index, attributes } = part.geometry
  const { array: at } = attributes.position
  const hands = new Map()
  for (let i = 0; i < index.count; i += 3) {
    const v = index.getX(i) * 3
    const key = Math.round(at[v] / block) * 10000 + Math.round(at[v + 1] / block) * 100 + Math.round(at[v + 2] / block)
    if (!hands.has(key)) hands.set(key, [])
    hands.get(key).push(index.getX(i), index.getX(i + 1), index.getX(i + 2))
  }
  const box = new THREE.Box3()
  const p = new THREE.Vector3()
  return [...hands.values()].map((list) => {
    const g = new THREE.BufferGeometry()
    g.attributes = attributes
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(list), 1))
    box.makeEmpty()
    for (const v of list) box.expandByPoint(p.fromArray(at, v * 3))
    g.boundingSphere = box.getBoundingSphere(new THREE.Sphere())
    const m = new THREE.Mesh(g, part.material)
    m.matrixAutoUpdate = false
    return m
  })
}

export async function loadCabin(renderer) {
  const base = import.meta.env.BASE_URL + 'cabin/'
  const images = new THREE.TextureLoader()
  const picture = async (name, colour) => {
    const t = await images.loadAsync(`${base}${name}.webp`)
    t.flipY = false
    if (colour) t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = colour ? renderer.capabilities.getMaxAnisotropy() : 4
    renderer.initTexture(t)
    return { value: t }
  }
  const { scene } = await new GLTFLoader().setDRACOLoader(new DRACOLoader()).loadAsync(base + 'cabin.glb')
  await Promise.all(
    scene.children.map(async (part) => {
      if (part.name === 'small') {
        part.material = new THREE.ShaderMaterial({ ...small, side: THREE.DoubleSide, uniforms: light })
        return
      }
      const [paint, moonMap, lampMap] = await Promise.all([
        picture(`paint-${part.name}`, true),
        picture(`moon-${part.name}`),
        picture(`lamp-${part.name}`),
      ])
      part.material = new THREE.ShaderMaterial({ ...wall, side: THREE.DoubleSide, uniforms: { paint, moonMap, lampMap, ...light } })
    }),
  )
  const cabin = new THREE.Group()
  for (const part of scene.children) cabin.add(...deal(part))
  return cabin
}
