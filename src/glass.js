import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

// The window panes. Sealant gassed out in orbit and fogged the hatch window badly and
// the side windows a little. The rendezvous windows stayed clear.
const FOG = { side: [0.04, 3], rendezvous: [0.008, 11], 'hatch-window': [0.16, 23] }

export async function loadGlass() {
  const { scene } = await new GLTFLoader().loadAsync(import.meta.env.BASE_URL + 'cabin/panes.glb')
  for (const pane of scene.children) {
    const [fog, seed] = FOG[pane.name]
    const box = new THREE.Box3().setFromObject(pane)
    const middle = box.getCenter(new THREE.Vector3())
    const size = box.getSize(new THREE.Vector3()).length() * 0.6
    pane.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { fog: { value: fog }, seed: { value: seed }, middle: { value: middle }, size: { value: size } },
      vertexShader: /* glsl */ `
        uniform vec3 middle;
        uniform float size;
        varying vec2 vPane;
        void main() {
          vec3 p = position - middle;
          vPane = vec2(p.x - p.z, p.y * 1.3) / size;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float fog, seed, size;
        varying vec2 vPane;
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
        float cloud(vec2 p) { return noise(p) * 0.5 + noise(p * 2.1 + 5.0) * 0.3 + noise(p * 4.3 + 9.0) * 0.2; }
        void main() {
          vec2 p = vPane * size / 10.0 + seed;
          // fog gathers toward the edge of the pane; a wiped patch in the middle
          float edge = smoothstep(0.05, 0.42, length(vPane));
          float film = fog * (0.45 + 0.9 * edge) * (0.55 + 0.9 * cloud(p * 1.3));
          // where a glove or a nose has been
          vec2 q = mat2(0.86, -0.5, 0.5, 0.86) * p;
          float wipe = smoothstep(0.6, 0.85, cloud(vec2(q.x * 1.1, q.y * 6.0) + 3.0)) * 0.05;
          float dust = smoothstep(0.985, 1.0, noise(p * 26.0)) * 0.1;
          float a = film + wipe * (0.3 + fog * 4.0) + dust * 0.6;
          // the Moon lights the film from below
          vec3 lit = vec3(0.30, 0.275, 0.245) * a;
          gl_FragColor = vec4(lit, a * 0.85);
        }
      `,
    })
  }
  return scene
}
