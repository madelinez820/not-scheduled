import * as THREE from 'three'
import { loadOutside } from './outside.js'
import { arriving } from './moon.js'
import { loadCabin, light } from './cabin.js'
import { loadGlass } from './glass.js'
import { makeScreen } from './screen.js'
import { makeDarkroom, FRAME } from './photograph.js'
import { loadKit, filmOf } from './kit.js'
import { loadTape, play, stop, lineAt, clunk, snap } from './tape.js'
import { layOut } from './table.js'

const BEGIN = 57 // Anders: "There is one dark hole..."
const END = 202.5 // the tape runs out
const MOONLIGHT = 5 // eyes that have been in the dark for a while
const STOPS = ['f/5.6', 'f/8', 'f/11', 'f/16', 'f/22']
const APERTURE = [5.6, 8, 11, 16, 22]

// Where you can float to. yaw 0 faces the hatch, a quarter turn right faces the side window.
const WINDOWS = [
  { name: 'Side window', eye: [150, -18, -38], yaw: 1.5, pitch: -0.28, pane: [201, -1.7, -37], haze: 0.09 },
  { name: 'Rendezvous window', eye: [150, 14, -30], yaw: 0, pitch: -0.32, pane: [148.8, 20.1, -10.7], haze: 0 },
  { name: 'Hatch window', eye: [84, 14, -8], yaw: 0, pitch: -0.32, pane: [83.7, 27.5, 16.7], haze: 0.2 },
].map((w) => ({ ...w, eye: new THREE.Vector3(...w.eye), pane: new THREE.Vector3(...w.pane) }))

const $ = (id) => document.getElementById(id)
const canvas = $('view')
const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' })
renderer.autoClear = false
const screen = makeScreen(renderer)

arriving.show = () => {
  const part = arriving.got / arriving.of
  $('begin').textContent = part < 1 ? `Loading the Moon, ${Math.floor(part * 100)}%` : 'Loading the ship'
}
const [outside, cabin, glass, kit] = await Promise.all([loadOutside(renderer), loadCabin(renderer), loadGlass(), loadKit(renderer), loadTape()]).catch((problem) => {
  $('begin').textContent = 'Something did not load. Reload the page to try again.'
  throw problem
})
const inside = new THREE.Scene().add(cabin)
const expose = makeDarkroom(renderer, outside, inside)
light.moon.value = MOONLIGHT

const far = new THREE.PerspectiveCamera(60, 1, 4, 5000)
const near = new THREE.PerspectiveCamera(60, 1, 1, 500)
const hand = new THREE.PerspectiveCamera(60, 1, 0.5, 200)

// --- where you are and which way you face ---------------------------------------------------

const view = { at: new THREE.Vector3(), yaw: 0, pitch: 0, fov: 62 }
let here = 0
let travel = null
const basis = new THREE.Matrix4()
const forward = new THREE.Vector3()
const right = new THREE.Vector3()
const DOWN = new THREE.Vector3(0, -1, 0)

function aim(q, yaw, pitch) {
  const c = Math.cos(pitch)
  forward.set(c * Math.sin(yaw), -Math.sin(pitch), c * Math.cos(yaw))
  right.crossVectors(forward, DOWN).normalize()
  return q.setFromRotationMatrix(basis.makeBasis(right, right.clone().cross(forward), forward.clone().negate()))
}

const ease = (x) => x * x * x * (x * (6 * x - 15) + 10)
const shortest = (a) => Math.atan2(Math.sin(a), Math.cos(a))

function goTo(n) {
  drift.yaw = drift.pitch = 0
  const w = WINDOWS[n]
  const from = view.at.clone()
  const bend = from.clone().lerp(w.eye, 0.5)
  bend.z -= n === here ? 0 : 9
  travel = {
    t: 0,
    length: 0.7 + from.distanceTo(w.eye) / 60,
    path: new THREE.QuadraticBezierCurve3(from, bend, w.eye.clone()),
    yaw: view.yaw,
    pitch: view.pitch,
    turn: shortest(w.yaw - view.yaw),
    tip: w.pitch - view.pitch,
    steer: true,
  }
  here = n
  kit.light(reflections[n], 3)
}

// What a shiny black camera sees around it, once for each window.
const reflections = []
function takeReflections() {
  const cube = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType })
  const box = new THREE.CubeCamera(1, 500, cube)
  box.coordinateSystem = renderer.coordinateSystem
  box.updateCoordinateSystem()
  const prefilter = new THREE.PMREMGenerator(renderer)
  outside.at(110)
  outside.look(null)
  for (const w of WINDOWS) {
    box.position.copy(w.eye)
    box.updateMatrixWorld(true)
    box.children.forEach((side, face) => {
      far.projectionMatrix.makePerspective(4, -4, 4, -4, 4, 5000, renderer.coordinateSystem)
      far.projectionMatrixInverse.copy(far.projectionMatrix).invert()
      far.quaternion.copy(outside.attitude).multiply(side.getWorldQuaternion(new THREE.Quaternion()))
      renderer.setRenderTarget(cube, face)
      renderer.clear()
      renderer.render(outside.scene, far)
      renderer.clearDepth()
      renderer.render(glass.holes, side)
      renderer.clearDepth()
      renderer.render(inside, side)
    })
    reflections.push(prefilter.fromCubemap(cube.texture).texture)
  }
  renderer.setRenderTarget(null)
}
takeReflections()

// --- the state of the minute ------------------------------------------------------------------

let state = 'start' // start, flight, table
let clock = null
let time = 40
let aperture = 1
let frames = []
let wound = 0
let shutter = 0
let learned = {}

function set(s) {
  state = s
  document.body.dataset.state = s
}

function restart() {
  kit.reset()
  frames = []
  aperture = 1
  here = 0
  travel = null
  learned = {}
  view.at.copy(WINDOWS[0].eye)
  view.yaw = WINDOWS[0].yaw
  view.pitch = WINDOWS[0].pitch
  kit.light(reflections[0], 3)
}
restart()
set('start')

async function begin() {
  $('start').hidden = true
  $('table').hidden = true
  restart()
  clock = await play(BEGIN)
  set('flight')
  screen.uniforms.fade.value = 0
  canvas.focus()
}

const toEarth = new THREE.Vector3()
function press(now) {
  if (kit.raise < 1 || kit.busy || !kit.loaded || now < wound) return
  wound = now + 0.95
  shutter = 1
  clunk()
  const film = filmOf(kit.loaded.userData.letter)
  const eye = new THREE.Vector3(0, -9.2, -30).applyQuaternion(near.quaternion).add(near.position)
  const look = far.quaternion.clone()
  const picture = expose({ look, eye, head: near.quaternion, film, aperture: APERTURE[aperture], haze: WINDOWS[here].haze })
  // is the Earth really in it, and not behind the window frame?
  toEarth.copy(outside.toEarth).applyQuaternion(look.clone().invert())
  const k = 0.5 / Math.tan((FRAME * Math.PI) / 360)
  const x = 0.5 + (toEarth.x / -toEarth.z) * k
  const y = 0.5 - (toEarth.y / -toEarth.z) * k
  let earth = false
  if (toEarth.z < 0 && x > 0.02 && x < 0.98 && y > 0.02 && y < 0.98) {
    const s = picture.width
    const d = picture.getContext('2d').getImageData(x * s - 50, y * s - 50, 100, 100).data
    let bright = 0
    for (let i = 0; i < d.length; i += 4) bright += d[i] + d[i + 1] + d[i + 2] > 270
    earth = bright > 900
  }
  frames.push({ picture, film, letter: kit.loaded.userData.letter, stop: STOPS[aperture], time, window: WINDOWS[here].name, earth })
  learned.shot = true
}

function raise() {
  if (kit.busy) return
  if (kit.reading) kit.letGo(hand)
  kit.wantRaised = !kit.wantRaised
  learned.raised = true
}
function load() {
  if (!kit.reading || kit.busy) return
  kit.load(hand, () => snap())
  learned.loaded = true
}

function develop() {
  stop(1.2)
  set('table')
  kit.wantRaised = false
  layOut($('table'), frames, begin)
  $('table').hidden = false
}

// --- hands ----------------------------------------------------------------------------------------

const ACTIONS = {
  camera: ['Raise camera', raise],
  shutter: ['Shutter', () => press(performance.now() / 1000)],
  stop: [null, () => (aperture = (aperture + 1) % STOPS.length)],
  lower: ['Lower', raise],
  load: ['Load it', load],
  drop: ['Let go', () => kit.letGo(hand)],
}
let shown = ''
function hands() {
  const want = state !== 'flight' || kit.busy ? [] : kit.reading ? ['load', 'drop'] : kit.wantRaised ? ['shutter', 'stop', 'lower'] : ['camera']
  const key = want.join() + (want.includes('stop') ? aperture : '')
  if (key === shown) return
  shown = key
  const held = document.activeElement?.dataset?.act
  $('hands').replaceChildren(
    ...want.map((name) => {
      const b = document.createElement('button')
      b.dataset.act = name
      b.textContent = ACTIONS[name][0] ?? STOPS[aperture]
      if (name === 'stop') b.setAttribute('aria-label', `Aperture ${STOPS[aperture]}`)
      b.onclick = ACTIONS[name][1]
      return b
    }),
  )
  $('hands').querySelector(`[data-act="${held}"]`)?.focus()
}

const ray = new THREE.Raycaster()
const spot = new THREE.Vector2()
const seen = new THREE.Vector3()
function under(x, y) {
  spot.set((x / canvas.clientWidth) * 2 - 1, 1 - (y / canvas.clientHeight) * 2)
  ray.setFromCamera(spot, near)
  const m = kit.at(ray.ray)
  if (m) return { magazine: m, at: m.position, name: 'Film' }
  let best = null
  WINDOWS.forEach((w, n) => {
    // the window you are at counts only once you have turned away from it
    if (n === here && Math.abs(shortest(view.yaw - w.yaw)) + Math.abs(view.pitch - w.pitch) < 0.5) return
    seen.copy(w.pane).sub(ray.ray.origin)
    const away = ray.ray.direction.angleTo(seen)
    if (away < Math.atan(19 / seen.length()) && (!best || away < best.away)) best = { window: n, at: w.pane, name: w.name, away }
  })
  return best
}

let last = null
let moved = 0
const drift = { yaw: 0, pitch: 0, at: 0 } // your head keeps turning a little after a flick
let pointer = null
canvas.tabIndex = 0
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId)
  last = e
  moved = 0
  drift.yaw = drift.pitch = 0
})
canvas.addEventListener('pointermove', (e) => {
  pointer = e.pointerType === 'mouse' ? e : null
  if (!last || state !== 'flight') return
  const k = ((view.fov * Math.PI) / 180 / canvas.clientHeight) * (kit.wantRaised ? 1 : 2)
  const dx = e.clientX - last.clientX
  const dy = e.clientY - last.clientY
  view.yaw -= dx * k
  view.pitch = Math.max(-1.4, Math.min(1.4, view.pitch + dy * k))
  const gap = Math.max(4, e.timeStamp - last.timeStamp) / 1000
  drift.yaw += ((-dx * k) / gap - drift.yaw) * 0.4
  drift.pitch += ((dy * k) / gap - drift.pitch) * 0.4
  drift.at = e.timeStamp
  moved += Math.hypot(dx, dy)
  if (moved > 6 && travel) travel.steer = false
  if (moved > 80) learned.looked = true
  last = e
})
canvas.addEventListener('pointerup', (e) => {
  last = null
  if (e.timeStamp - drift.at > 60 || kit.wantRaised || moved < 7) drift.yaw = drift.pitch = 0
  if (moved > 6 || state !== 'flight' || kit.wantRaised || kit.busy) return
  const hit = under(e.clientX, e.clientY)
  if (hit?.magazine) kit.take(hit.magazine, near)
  else if (hit) {
    goTo(hit.window)
    learned.moved = true
  }
})
canvas.addEventListener('pointercancel', () => (last = null))
canvas.addEventListener('wheel', (e) => {
  if (kit.wantRaised) aperture = Math.max(0, Math.min(STOPS.length - 1, aperture + Math.sign(e.deltaY)))
})
const keys = new Set()
addEventListener('keydown', (e) => {
  if (state !== 'flight') return
  keys.add(e.key)
  if (e.key === ' ' && document.activeElement?.tagName !== 'BUTTON') {
    e.preventDefault()
    if (kit.wantRaised) press(performance.now() / 1000)
    else raise()
  } else if (e.key === 'Escape') {
    if (kit.reading) kit.letGo(hand)
    else if (kit.wantRaised) raise()
  }
})
addEventListener('keyup', (e) => keys.delete(e.key))

// --- every frame ------------------------------------------------------------------------------------

let said = ''
function speak() {
  const line = state === 'flight' ? lineAt(time) : null
  const key = line?.[3] ?? ''
  if (key === said) return
  said = key
  const who = document.createElement('span')
  who.textContent = line?.[2] === 'Anders' ? 'You' : line?.[2]
  $('caption').replaceChildren(...(line ? [who, line[3]] : []))
}

// The ship is turning, so a held camera loses the Earth in a quarter of a minute.
function slipped() {
  toEarth.copy(outside.toEarth).applyQuaternion(far.quaternion.clone().invert())
  const x = Math.atan2(toEarth.x, -toEarth.z)
  const y = Math.atan2(toEarth.y, -toEarth.z)
  const off = Math.max(Math.abs(x), Math.abs(y))
  if (off < 0.105 || off > 0.6) return ''
  const way = Math.abs(x) > Math.abs(y) ? (x < 0 ? 'to the left' : 'to the right') : y > 0 ? 'above' : 'below'
  return `The Earth is ${way}. Drag to bring it back`
}

function advise() {
  let text = ''
  if (state === 'flight' && time < 90) {
    if (!learned.looked) text = 'Drag to look around'
    else if (!learned.raised) text = 'Raise the camera and photograph a crater'
    else if (kit.wantRaised && !learned.shot) text = 'Line it up in the ring, then press Shutter'
  } else if (state === 'flight' && !kit.busy && !kit.reading) {
    const colour = filmOf(kit.loaded.userData.letter) === 'colour'
    if (!colour && time > 104) text = 'This film is black and white. Look behind you for a loose magazine and click it'
    else if (colour && here === 0 && time > 114) text = 'The Earth has left this window. Look round and click another'
    else if (kit.wantRaised) text = slipped()
  }
  if ($('hint').textContent !== text) $('hint').textContent = text
}

const wobble = new THREE.Vector3()
let before = performance.now()
const pace = []
let lastFrame = before
let coarse = 1
let late = 0
function tick(now) {
  const dt = Math.min(0.05, (now - before) / 1000)
  before = now
  const s = now / 1000
  // slow machines get a coarser picture instead of a jerky one
  pace.push(now - lastFrame)
  lastFrame = now
  if (pace.length === 40) {
    // the middle frame, so a hitch while something loads does not count
    late = pace.sort((a, b) => a - b)[20] > 21 ? late + 1 : 0
    if (late === 2 && coarse > 0.4) [coarse, late] = [coarse * 0.78, 0]
    pace.length = 0
  }
  const ratio = Math.min(Math.max(devicePixelRatio, 1.5), 2) * coarse
  const w = Math.round(canvas.clientWidth * ratio)
  const h = Math.round(canvas.clientHeight * ratio)
  if (canvas.width !== w || canvas.height !== h) {
    renderer.setSize(w, h, false)
    screen.resize(w, h)
  }

  if (state === 'flight') time = clock()
  else if (state === 'start') time = Math.min(BEGIN, time + dt * 0.5)
  if (state === 'flight' && time >= END) develop()
  const { fade } = screen.uniforms
  fade.value += ((state === 'table' ? 0 : 1) - fade.value) * Math.min(1, dt * 4)
  if (state === 'table' && fade.value < 0.01) return

  if (travel) {
    travel.t = Math.min(1, travel.t + dt / travel.length)
    const k = ease(travel.t)
    travel.path.getPoint(k, view.at)
    if (travel.steer) {
      view.yaw = travel.yaw + travel.turn * k
      view.pitch = travel.pitch + travel.tip * k
    }
    if (travel.t === 1) travel = null
  }
  if (!last && (drift.yaw || drift.pitch)) {
    view.yaw += drift.yaw * dt
    view.pitch = Math.max(-1.4, Math.min(1.4, view.pitch + drift.pitch * dt))
    const slow = Math.exp(-dt * 3.6)
    drift.yaw *= slow
    drift.pitch *= slow
  }
  const step = dt * (kit.wantRaised ? 0.35 : 1.6)
  if (keys.has('ArrowLeft')) view.yaw -= step
  if (keys.has('ArrowRight')) view.yaw += step
  if (keys.has('ArrowUp')) view.pitch += step
  if (keys.has('ArrowDown')) view.pitch -= step

  outside.at(time)
  wobble.set(Math.sin(s * 0.41) * 0.7, Math.sin(s * 0.33 + 1) * 0.6, Math.sin(s * 0.27 + 2) * 0.5)
  near.position.copy(view.at).add(wobble)
  shutter *= Math.exp(-dt * 14)
  const sway = kit.wantRaised ? 0.0016 : 0.004
  aim(near.quaternion, view.yaw + Math.sin(s * 0.5) * sway, view.pitch + Math.sin(s * 0.37 + 2) * sway + shutter * 0.006)
  far.quaternion.copy(outside.attitude).multiply(near.quaternion)
  hand.position.copy(near.position)
  hand.quaternion.copy(near.quaternion)

  // a tall phone needs a wider view to see as much
  const tall = Math.max(1, Math.min(1.25, 0.8 / (w / h)))
  const raised = kit.raise * kit.raise * (3 - 2 * kit.raise)
  view.fov = (62 * (1 - raised) + 23 * raised) * tall
  for (const c of [near, far, hand]) {
    c.fov = view.fov
    c.aspect = w / h
    c.updateProjectionMatrix()
    c.updateMatrixWorld()
  }
  kit.update(dt, s, hand)
  hands()
  speak()
  advise()

  const hit = pointer && !last && state === 'flight' && !kit.wantRaised && !kit.busy ? under(pointer.clientX, pointer.clientY) : null
  canvas.classList.toggle('can', !!hit)
  $('place').textContent = hit?.name ?? ''
  if (hit) $('place').style.transform = `translate(${pointer.clientX + 18}px, ${pointer.clientY - 34}px)`

  outside.look(far)
  renderer.setRenderTarget(screen.target)
  renderer.clear()
  renderer.render(outside.scene, far)
  renderer.clearDepth()
  renderer.render(glass.holes, near)
  renderer.clearDepth()
  renderer.render(inside, near)
  renderer.render(glass.panes, near)
  renderer.render(kit.loose, near)
  renderer.setRenderTarget(screen.held)
  renderer.setClearColor(0, 0)
  renderer.clear()
  if (state === 'flight') renderer.render(kit.held, hand)
  // a 7 mm pupil
  screen.uniforms.soft.value = ((raised * 0.35) / ((view.fov * Math.PI) / 180)) * h
  screen.uniforms.time.value = s
  screen.show()
}
renderer.setAnimationLoop(tick)

$('begin').textContent = 'Begin'
$('begin').disabled = false
$('begin').onclick = begin

if (import.meta.env.DEV) window.ns = { THREE, now: () => time, view, light, kit, outside, inside, glass, screen, renderer, expose, frames: () => frames, goTo, at: (t) => (clock = () => t), run: (t) => play(t).then((c) => (clock = c)), develop, tick, near, WINDOWS }
