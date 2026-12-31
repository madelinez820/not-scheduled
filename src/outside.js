import * as THREE from 'three'
import { EARTH, fly } from './flight.js'
import { loadMoon } from './moon.js'

const EARTH_RADIUS = 6371
const EDGE = 1.12 // the cut-out reaches this many Earth radii

// Everything beyond the glass, seen from the ship. Distances are kilometres.
export async function loadOutside(renderer) {
  const scene = new THREE.Scene()
  const moon = await loadMoon(renderer)
  scene.add(moon)

  // Earth as Bill Anders' own frame recorded it, turned so the Moon is below it.
  const picture = await new THREE.TextureLoader().loadAsync(import.meta.env.BASE_URL + 'film/earth.webp')
  picture.colorSpace = THREE.SRGBColorSpace
  picture.anisotropy = 4
  const earth = new THREE.Mesh(
    new THREE.PlaneGeometry(2 * EDGE, 2 * EDGE),
    new THREE.MeshBasicMaterial({ map: picture, blending: THREE.AdditiveBlending, transparent: true, toneMapped: false }),
  )
  earth.frustumCulled = false
  scene.add(earth)

  // Film sees flatter ground and a brighter Earth than an eye does, and a photograph
  // averages many exposures, so it can ask for finer ground.
  function through(what) {
    const film = what === 'film'
    const { sharp, punch } = moon.material.uniforms
    sharp.value = film ? 0.22 : 1
    punch.value = film ? 0 : 1
    earth.material.color.setScalar(film ? 1.5 : 0.82)
  }
  through('eye')

  const ship = new THREE.Vector3()
  const attitude = new THREE.Quaternion()
  const toEarth = new THREE.Vector3()
  const up = new THREE.Vector3()
  const basis = new THREE.Matrix4()
  const x = new THREE.Vector3()
  const y = new THREE.Vector3()

  return {
    scene,
    moon,
    attitude,
    toEarth,
    through,
    // call before drawing: puts ground under whatever this camera can see
    look: (camera, detail) => moon.lay(ship, camera, detail),
    at(time) {
      fly(time, ship, attitude)
      toEarth.copy(EARTH).sub(ship)
      const distance = toEarth.length()
      toEarth.normalize()
      earth.position.copy(toEarth).multiplyScalar(3500)
      earth.scale.setScalar((EARTH_RADIUS / distance) * 3500)
      up.copy(ship).normalize()
      x.crossVectors(toEarth, up).normalize()
      y.crossVectors(x, toEarth)
      earth.quaternion.setFromRotationMatrix(basis.makeBasis(x, y, toEarth.clone().negate()))
    },
  }
}
