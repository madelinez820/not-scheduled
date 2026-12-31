import { Matrix4, Vector3 } from 'three'

// Seconds are counted from 75:46:00 mission elapsed time, 24 December 1968.
// World space is fixed to the Moon, in kilometres: x points at the middle of the
// near side, y at 90 degrees east, z at the north pole.
export const MOON_RADIUS = 1737.4

const rad = Math.PI / 180
const sphere = (lon, lat, r = 1) =>
  new Vector3(Math.cos(lat * rad) * Math.cos(lon * rad), Math.cos(lat * rad) * Math.sin(lon * rad), Math.sin(lat * rad)).multiplyScalar(r)

// From tools/ephemeris.mjs.
export const EARTH = sphere(7.823, 2.751, 378127)
export const SUN = sphere(120.518, -1.525)

// Longitude, latitude and roll every four seconds from 28.8 s, as worked out by
// NASA's visualisation studio from the crew's own photographs.
const START = 28.8
const STEP = 3.998
const TRACK = [
  [120.56, -11.69, 0.3], [120.36, -11.68, 0.7], [120.15, -11.66, 1.3], [119.94, -11.65, 2.5],
  [119.74, -11.63, 4.6], [119.53, -11.62, 7.6], [119.32, -11.6, 11.5], [119.12, -11.59, 16.3],
  [118.91, -11.57, 22.2], [118.7, -11.56, 29.4], [118.5, -11.54, 37.3], [118.29, -11.53, 45.5],
  [118.08, -11.51, 53.2], [117.88, -11.5, 60.5], [117.67, -11.48, 67.6], [117.46, -11.46, 74.7],
  [117.26, -11.45, 81.9], [117.05, -11.43, 89], [116.84, -11.42, 96.4], [116.64, -11.4, 103.8],
  [116.43, -11.38, 111.3], [116.22, -11.36, 118.8], [116.02, -11.35, 126.3], [115.81, -11.33, 134.1],
  [115.6, -11.31, 142.4], [115.4, -11.3, 150.4], [115.19, -11.28, 157.9], [114.99, -11.26, 164.2],
  [114.78, -11.24, 169.3], [114.57, -11.22, 173.6], [114.37, -11.21, 177], [114.16, -11.19, 179.2],
  [113.95, -11.17, 179.9], [113.75, -11.15, 179.7], [113.54, -11.13, 179.1], [113.34, -11.11, 178.4],
  [113.13, -11.09, 177.9], [112.92, -11.07, 177.7], [112.72, -11.05, 178.1], [112.51, -11.04, 179],
  [112.31, -11.02, 179.9], [112.1, -11, 180.7], [111.9, -10.98, 180.9],
]
const ALTITUDE = 110

function sample(i, time) {
  const last = TRACK.length - 1
  const x = Math.min(Math.max((time - START) / STEP, 0), last)
  const k = Math.min(Math.floor(x), last - 1)
  const f = x - k
  const p = (n) => TRACK[Math.min(Math.max(n, 0), last)][i]
  const [a, b, c, d] = [p(k - 1), p(k), p(k + 1), p(k + 2)]
  return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)))
}

const down = new Vector3()
const ahead = new Vector3()
const right = new Vector3()
const hatch = new Vector3()
const basis = new Matrix4()

// The nose pointed straight down at the Moon while the ship rolled about it.
// Cabin axes: x to the crew's right, y to the nose, z out through the hatch.
export function fly(time, position, attitude) {
  // Longitude and latitude run at a steady rate, so read them off the ends.
  const x = (time - START) / (STEP * (TRACK.length - 1))
  const lon = 120.565 - 8.672 * x
  const lat = -11.695 + 0.715 * x
  position.copy(sphere(lon, lat, MOON_RADIUS + ALTITUDE))

  down.copy(position).normalize().negate()
  ahead.copy(sphere(lon - 0.2, lat + 0.0165)).sub(sphere(lon, lat))
  ahead.addScaledVector(down, -ahead.dot(down)).normalize()
  const abeam = new Vector3().crossVectors(ahead, down)

  const roll = sample(2, time) * rad
  right.copy(abeam).multiplyScalar(Math.cos(roll)).addScaledVector(ahead, Math.sin(roll))
  hatch.crossVectors(right, down)
  attitude.setFromRotationMatrix(basis.makeBasis(right, down, hatch))
}
