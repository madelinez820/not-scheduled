import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'

// The camera, and the film magazines floating about the right-hand side of the cabin.
// Centimetres, in the cabin's own frame. The lens points along -z.
const FLOATING = [
  // letter, where it hangs, which way it is turned, how it tumbles
  ['D', [176, 22, -46], [0.9, 0.4, 0.2], [0.07, -0.05, 0.04]],
  ['B', [128, -5, -66], [0.5, -0.9, 0.1], [-0.05, 0.08, 0.03]],
  ['F', [112, -14, -44], [2.6, 0.5, 0.7], [0.1, 0.06, -0.05]],
  ['G', [104, 16, -30], [0.2, 1.2, -0.4], [0.04, -0.09, 0.06]],
]
export const filmOf = (letter) => (letter === 'B' ? 'colour' : 'black')

const LOWERED = { at: [13, -17.5, -38], turn: [0.5, 0.5, -0.12] }
const RAISED = { at: [0, -9.2, -14], turn: [0, 0, 0] }
const READING = { at: [-1, -0.5, -25], turn: [1.12, 0.12, 0.05] }

const ease = (x) => x * x * (3 - 2 * x)

export async function loadKit(renderer) {
  const base = import.meta.env.BASE_URL + 'kit/'
  const { scene: parts } = await new GLTFLoader().setDRACOLoader(new DRACOLoader()).loadAsync(base + 'kit.glb')
  const images = new THREE.TextureLoader()
  const picture = async (name) => {
    const t = await images.loadAsync(`${base}label-${name}.webp`)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = renderer.capabilities.getMaxAnisotropy()
    return new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -2 })
  }
  const letters = ['B', 'D', 'E', 'F', 'G']
  const [slide, barrel, ...labels] = await Promise.all(['slide', 'lens', ...letters].map(picture))
  const label = Object.fromEntries(letters.map((l, i) => [l, labels[i]]))
  const materials = [slide, barrel, ...labels]
  for (const o of parts.children) materials.push(o.material)

  const sticker = (material, w, h, at, turn) => {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material)
    s.position.set(...at)
    s.rotation.set(...turn)
    return s
  }
  function magazine(letter) {
    const m = new THREE.Group()
    m.add(parts.getObjectByName('magazine').clone())
    m.add(sticker(label[letter], 5.1, 3.4, [0, 4.83, 5.1], [-Math.PI / 2, 0, 0.02]))
    m.add(sticker(label[letter], 3.3, 2.2, [0.1, 1.0, 9.63], [0, 0, -0.03]))
    m.add(sticker(slide, 5.2, 1.36, [0, 0.4, -0.08], [0, Math.PI, 0.02]))
    m.userData.letter = letter
    return m
  }

  const loose = new THREE.Scene()
  const held = new THREE.Scene()
  held.matrixAutoUpdate = false // it rides along with your head
  const camera = new THREE.Group()
  for (const name of ['body', 'lens', 'sight']) camera.add(parts.getObjectByName(name))
  const scale = new THREE.Mesh(new THREE.CylinderGeometry(3.77, 3.77, 2.48, 96, 1, true), barrel)
  scale.rotation.x = -Math.PI / 2
  scale.position.z = -14.5
  camera.add(scale)
  held.add(camera)

  const kit = { loose, held, loaded: null, reading: null, raise: 0, wantRaised: false, busy: false }
  const spin = new THREE.Quaternion()
  const euler = new THREE.Euler()
  const place = new THREE.Vector3()
  const other = new THREE.Vector3()
  const turnA = new THREE.Quaternion()
  const turnB = new THREE.Quaternion()

  function float(m, home, tumble, speed = [0, 0, 0]) {
    m.userData.home = new THREE.Vector3(...home)
    m.userData.tumble = new THREE.Vector3(...tumble)
    m.userData.speed = new THREE.Vector3(...speed)
    loose.add(m)
  }

  kit.reset = () => {
    for (const m of [...loose.children]) loose.remove(m)
    if (kit.loaded) camera.remove(kit.loaded)
    if (kit.reading) held.remove(kit.reading)
    kit.reading = null
    kit.busy = kit.wantRaised = false
    kit.raise = 0
    kit.loaded = magazine('E')
    camera.add(kit.loaded)
    for (const [letter, home, turn, tumble] of FLOATING) {
      const m = magazine(letter)
      m.position.set(...home)
      m.rotation.set(...turn)
      float(m, home, tumble)
    }
  }

  kit.light = (env, strength) => {
    for (const m of materials) {
      m.envMap = env
      m.envMapIntensity = strength
    }
  }

  // Which magazine is under this ray?
  const sphere = new THREE.Sphere(new THREE.Vector3(), 7.5)
  kit.at = (ray) => {
    let best = null
    let near = 1e9
    for (const m of loose.children) {
      sphere.center.set(0, 0, 4.8).applyQuaternion(m.quaternion).add(m.position)
      const d = sphere.center.distanceTo(ray.origin)
      if (d < near && ray.intersectsSphere(sphere)) [best, near] = [m, d]
    }
    return best
  }

  kit.take = (m, eye) => {
    if (kit.reading) kit.letGo(eye)
    loose.remove(m)
    // from the cabin's frame into the hand's
    m.applyMatrix4(eye.matrixWorldInverse)
    m.userData.from = { at: m.position.clone(), turn: m.quaternion.clone(), t: 0 }
    kit.reading = m
    held.add(m)
  }

  const push = new THREE.Vector3()
  function release(m, eye, away) {
    m.applyMatrix4(eye.matrixWorld)
    push.set(...away).applyQuaternion(eye.quaternion)
    const home = m.position.clone().addScaledVector(push, 14)
    // stay inside the cabin
    home.x = Math.min(178, Math.max(60, home.x))
    home.z = Math.min(-28, Math.max(-90, home.z))
    float(m, home.toArray(), [0.12, 0.2, -0.1], push.multiplyScalar(9).toArray())
  }
  kit.letGo = (eye) => {
    const m = kit.reading
    held.remove(m)
    kit.reading = null
    release(m, eye, [-0.9, 0.25, -0.5])
  }

  // Old magazine off the back, new one on.
  kit.load = (eye, onSnap) => {
    kit.swap = { t: 0, fresh: kit.reading, onSnap, eye }
    kit.busy = true
    kit.reading = null
  }

  const pose = (o, p, at, turn) => {
    o.position.lerpVectors(place.set(...p[0].at), other.set(...p[1].at), at)
    o.quaternion.slerpQuaternions(turnA.setFromEuler(euler.set(...p[0].turn)), turnB.setFromEuler(euler.set(...p[1].turn)), turn)
  }

  kit.update = (dt, now, eye) => {
    for (const m of loose.children) {
      const { home, tumble, speed } = m.userData
      speed.addScaledVector(place.subVectors(home, m.position), dt * 0.05).multiplyScalar(1 - dt * 0.12)
      m.position.addScaledVector(speed, dt)
      m.quaternion.premultiply(spin.setFromEuler(euler.set(tumble.x * dt, tumble.y * dt, tumble.z * dt)))
    }
    kit.raise = Math.min(1, Math.max(0, kit.raise + (kit.wantRaised ? dt : -dt) / 0.42))
    const narrow = 0.2 + 0.8 * Math.min(1, eye.aspect / 1.1)
    const low = { at: [LOWERED.at[0] * narrow, LOWERED.at[1], LOWERED.at[2]], turn: LOWERED.turn }
    const r = ease(kit.raise)
    pose(camera, [low, RAISED], r, ease(Math.min(1, kit.raise * 1.25)))
    camera.position.y += Math.sin(now * 0.7) * 0.25 * (1 - r)
    camera.rotation.z += Math.sin(now * 0.53) * 0.012 * (1 - r)

    if (kit.reading) {
      const m = kit.reading
      const f = m.userData.from
      f.t = Math.min(1, f.t + dt / 0.5)
      m.position.lerpVectors(f.at, place.set(...READING.at), ease(f.t))
      m.quaternion.slerpQuaternions(f.turn, turnA.setFromEuler(euler.set(...READING.turn)), ease(f.t))
      m.position.y += Math.sin(now * 0.9) * 0.2
    }
    if (kit.swap) {
      const s = kit.swap
      s.t += dt
      const old = kit.loaded
      if (old) {
        old.position.z = ease(Math.min(1, s.t / 0.35)) * 9
        if (s.t >= 0.35) {
          old.applyMatrix4(camera.matrix)
          camera.remove(old)
          release(old, eye, [0.7, 0.5, -0.4])
          kit.loaded = null
          // carry the new one over from wherever the hand is
          held.remove(s.fresh)
          s.fresh.applyMatrix4(camera.matrix.clone().invert())
          s.fresh.userData.from = { at: s.fresh.position.clone(), turn: s.fresh.quaternion.clone() }
          camera.add(s.fresh)
        }
      } else {
        const k = Math.min(1, (s.t - 0.35) / 0.55)
        const { at, turn } = s.fresh.userData.from
        s.fresh.quaternion.slerpQuaternions(turn, turnA.identity(), ease(Math.min(1, k * 1.5)))
        // line up behind the body first, then push home
        place.set(0, 0, 9)
        if (k < 0.7) s.fresh.position.lerpVectors(at, place, ease(k / 0.7))
        else s.fresh.position.set(0, 0, 9 * (1 - (k - 0.7) / 0.3))
        if (k === 1) {
          kit.loaded = s.fresh
          kit.swap = null
          kit.busy = false
          s.onSnap()
        }
      }
    }
    camera.updateMatrix()
    held.matrix.copy(eye.matrixWorld)
    held.updateMatrixWorld(true)
  }
  return kit
}
