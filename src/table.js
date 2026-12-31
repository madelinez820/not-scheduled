// The light table: your film beside the frames Anders really brought back.
const MET = (t) => {
  const s = Math.floor(75 * 3600 + 46 * 60 + t)
  return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}
const SHUTTER = 159 // 75:48:39, when Anders took the famous one
const HIS = {
  // he held the camera sideways; turned here so the Moon is underfoot in both
  colour: { src: 'film/as08-14-2383.webp', name: 'AS08-14-2383', who: 'Bill Anders', when: MET(159), window: 'rendezvous window', turn: true },
  // nobody wrote down the second for this one, so the page never compares it
  black: { src: 'film/as08-13-2329.webp', name: 'AS08-13-2329', who: 'Apollo 8', when: 'about 75:47:37', window: 'side window' },
}

const el = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props)
  e.append(...kids)
  return e
}

function verdict(f) {
  if (!f) return 'You never pressed the shutter. It comes up again in two hours.'
  if (!f.earth) return 'There is no Earth in this one.'
  if (f.film === 'black') return 'You have the Earth, in black and white.'
  const gap = Math.floor(f.time) - SHUTTER
  if (gap === 0) return 'You pressed the shutter in the same second he did.'
  return `You pressed the shutter ${Math.abs(gap)} second${Math.abs(gap) === 1 ? '' : 's'} ${gap < 0 ? 'before' : 'after'} he did.`
}

const mineSays = (f) => `${MET(f.time)}, ${f.window.toLowerCase()}\nMagazine ${f.letter}, 1/250 at ${f.stop}`
const hisSays = (h) => `${h.when}, ${h.window}\n${h.name}`

// Both frames on the light table, as one picture to send to someone.
function together(f, his, print) {
  const c = el('canvas', { width: 2400, height: 1560 })
  const g = c.getContext('2d')
  const lamp = g.createRadialGradient(1200, 640, 100, 1200, 700, 1700)
  lamp.addColorStop(0, '#f6f5f0')
  lamp.addColorStop(0.6, '#eceae2')
  lamp.addColorStop(1, '#d5d2c7')
  g.fillStyle = lamp
  g.fillRect(0, 0, 2400, 1560)
  g.fillStyle = '#1d1b17'
  g.textAlign = 'center'
  g.font = '64px Gorton'
  g.fillText(verdict(f), 1200, 128)
  g.textAlign = 'left'
  ;[[f.picture, 'You', mineSays(f), 100], [print, his.who, hisSays(his), 1230]].forEach(([picture, who, says, x], i) => {
    g.fillStyle = '#0c0b0a'
    g.fillRect(x, 210, 1070, 1070)
    g.save()
    g.translate(x + 535, 745)
    if (i && his.turn) g.rotate(Math.PI / 2)
    g.drawImage(picture, -510, -510, 1020, 1020)
    g.restore()
    g.fillStyle = '#1d1b17'
    g.font = '52px Gorton'
    g.fillText(who, x, 1360)
    g.font = '38px Gorton'
    says.split('\n').forEach((line, n) => g.fillText(line, x, 1420 + n * 50))
  })
  return c
}

function keep(canvas, name) {
  canvas.toBlob((blob) => {
    const a = el('a', { href: URL.createObjectURL(blob), download: name })
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  }, 'image/jpeg', 0.94)
}

export function layOut(root, frames, again) {
  const base = import.meta.env.BASE_URL
  // open on the best one; between equals, the nearest to his
  const score = (f) => (f.earth ? 4 : 0) + (f.film === 'colour' ? 2 : 0) + (f.stop === 'f/11' ? 1 : 0) - Math.abs(f.time - SHUTTER) / 1000
  let pick = frames.reduce((a, b) => (!a || score(b) > score(a) ? b : a), null)

  const mine = el('figure')
  const his = el('figure')
  const strip = el('div', { className: 'strip' })
  const say = el('p', { className: 'verdict' })
  const save = el('button', { textContent: 'Save yours' })
  const both = el('button', { textContent: 'Save both' })
  let print

  function show(f) {
    pick = f
    const real = HIS[f?.film ?? 'colour']
    mine.replaceChildren(
      el('div', { className: 'film' }, ...(f ? [f.picture] : [])),
      el('figcaption', {}, el('b', { textContent: 'You' }), f ? mineSays(f) : ''),
    )
    print = el('img', { src: base + real.src, className: real.turn ? 'turned' : '', alt: 'The Earth above the Moon, photographed from Apollo 8' })
    his.replaceChildren(
      el('div', { className: 'film' }, print),
      el('figcaption', {}, el('b', { textContent: real.who }), hisSays(real)),
    )
    say.textContent = verdict(f)
    save.hidden = both.hidden = !f
    ;[...strip.children].forEach((c, i) => c.setAttribute('aria-current', frames[i] === f))
  }

  strip.append(
    ...frames.map((f, i) => {
      const small = el('canvas', { width: 220, height: 220 })
      small.getContext('2d').drawImage(f.picture, 0, 0, 220, 220)
      return el('button', { onclick: () => show(f), ariaLabel: `Frame ${i + 1}, ${MET(f.time)}` }, small)
    }),
  )
  const stamp = () => MET(pick.time).replaceAll(':', '-')
  save.onclick = () => keep(pick.picture, `earthrise-${stamp()}.jpg`)
  both.onclick = async () => {
    await print.decode()
    keep(together(pick, HIS[pick.film], print), `earthrise-${stamp()}-beside-his.jpg`)
  }

  root.replaceChildren(
    say,
    el('div', { className: 'pair' }, mine, his),
    strip,
    el('div', { className: 'after' }, save, both, el('button', { textContent: 'Go round again', onclick: again })),
  )
  show(pick)
}
