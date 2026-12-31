// Where Earth and the Sun stood in the Moon's own sky on 24 December 1968.
// Prints the constants used in src/flight.js:  node tools/ephemeris.mjs
import * as A from 'astronomy-engine'

const at = new Date('1968-12-24T16:39:39Z')
const time = A.MakeTime(at)

// The Moon's axes in J2000: north pole, and the meridian that faces Earth on average.
const axis = A.RotationAxis(A.Body.Moon, time)
const north = axis.north
const node = norm(cross({ x: 0, y: 0, z: 1 }, north))
const east = cross(north, node)
const w = (axis.spin * Math.PI) / 180
const prime = add(scale(node, Math.cos(w)), scale(east, Math.sin(w)))
const ninety = cross(north, prime)

const moon = A.GeoVector(A.Body.Moon, time, false)
const sun = A.GeoVector(A.Body.Sun, time, true)
report('Earth', scale(moon, -1))
report('Sun', add(sun, scale(moon, -1)))

function report(name, v) {
  const p = { x: dot(v, prime), y: dot(v, ninety), z: dot(v, north) }
  const r = Math.hypot(p.x, p.y, p.z)
  const lat = (Math.asin(p.z / r) * 180) / Math.PI
  const lon = (Math.atan2(p.y, p.x) * 180) / Math.PI
  console.log(`${name}: overhead at ${lat.toFixed(3)} N ${lon.toFixed(3)} E, ${(r * A.KM_PER_AU).toFixed(0)} km`)
}
function dot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z }
function cross(a, b) { return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x } }
function scale(a, s) { return { x: a.x * s, y: a.y * s, z: a.z * s } }
function add(a, b) { return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z } }
function norm(a) { return scale(a, 1 / Math.hypot(a.x, a.y, a.z)) }
