import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

// The window panes. Sealant gassed out in orbit and fogged the hatch window badly and
// the side windows a little. The rendezvous windows stayed clear.
const FOG = { side: [0.035, 3], rendezvous: [0.008, 11], 'left-side': [0.035, 31], 'left-rendezvous': [0.008, 47], 'hatch-window': [0.1, 23] }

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
          float film = fog * (0.45 + 0.9 * edge) * (0.25 + 1.5 * cloud(p * 1.3));
          // where a glove or a nose has been
          float wipe = smoothstep(0.62, 0.9, cloud(p * 1.7 + 0.8 * cloud(p * 3.0) + 3.0)) * 0.05;
          float dust = smoothstep(0.985, 1.0, noise(p * 26.0)) * 0.1;
          float a = film + wipe * (0.3 + fog * 4.0) + dust * 0.6;
          // the Moon lights the film from below
          vec3 lit = vec3(0.30, 0.275, 0.245) * a;
          gl_FragColor = vec4(lit, a * 0.85);
        }
      `,
    })
  }

  // The scan has hairline gaps between its panels. Blank out everything that is not
  // behind a pane, so the Moon can never shine through one.
  const holes = new THREE.Scene()
  const hole = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide })
  for (const pane of scene.children) holes.add(new THREE.Mesh(pane.geometry, hole))
  const blank = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      depthWrite: false,
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.99999, 1.0); }',
      fragmentShader: 'void main() { gl_FragColor = vec4(0.004, 0.004, 0.0035, 1.0); }',
    }),
  )
  blank.frustumCulled = false
  blank.renderOrder = 1
  holes.add(blank)
  return { panes: scene, holes }
}
