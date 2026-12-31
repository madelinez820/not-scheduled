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
      gl_FragColor = vec4(texture(paint, vUv).rgb * (a * a * a * moon + b * b * b * lamp), 1.0);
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
  return scene
}
