// The light table: your film beside the frames Anders really brought back.
const MET = (t) => {
  const s = Math.floor(75 * 3600 + 46 * 60 + t)
  return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}
const HIS = {
  // he held the camera sideways; turned here so the Moon is underfoot in both
  colour: { src: 'film/as08-14-2383.webp', name: 'AS08-14-2383', time: 159, window: 'rendezvous window', turn: true },
  black: { src: 'film/as08-13-2329.webp', name: 'AS08-13-2329', time: 97, window: 'side window' },
}

const el = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props)
  e.append(...kids)
  return e
}

function verdict(f) {
  if (!f) return 'You never pressed the shutter. It comes up again in two hours.'
  if (!f.earth) return 'There is no Earth in this one.'
  const gap = Math.round(f.time - HIS[f.film].time)
  const when = gap === 0 ? 'You pressed the shutter in the same second he did.' : `You pressed the shutter ${Math.abs(gap)} second${Math.abs(gap) === 1 ? '' : 's'} ${gap < 0 ? 'before' : 'after'} he did.`
  return when
}

export function layOut(root, frames, again) {
  const base = import.meta.env.BASE_URL
  const score = (f) => (f.earth ? 4 : 0) + (f.film === 'colour' ? 2 : 0) + (f.stop === 'f/11' ? 1 : 0)
  let pick = frames.reduce((a, b) => (!a || score(b) >= score(a) ? b : a), null)

  const mine = el('figure')
  const his = el('figure')
  const strip = el('div', { className: 'strip' })
  const say = el('p', { className: 'verdict' })
  const save = el('button', { textContent: 'Save this photograph' })

  function show(f) {
    pick = f
    const real = HIS[f?.film ?? 'colour']
    mine.replaceChildren(
      el('div', { className: 'film' }, ...(f ? [f.picture] : [])),
      el('figcaption', {}, el('b', { textContent: 'You' }), f ? `${MET(f.time)}, ${f.window.toLowerCase()}\nMagazine ${f.letter}, 1/250 at ${f.stop}` : ''),
    )
    his.replaceChildren(
      el('div', { className: 'film' }, el('img', { src: base + real.src, className: real.turn ? 'turned' : '', alt: 'The Earth above the Moon, photographed by Bill Anders' })),
      el('figcaption', {}, el('b', { textContent: 'Bill Anders' }), `${MET(real.time)}, ${real.window}\n${real.name}`),
    )
    say.textContent = verdict(f)
    save.hidden = !f
    ;[...strip.children].forEach((c, i) => c.setAttribute('aria-current', frames[i] === f))
  }

  strip.append(
    ...frames.map((f, i) => {
      const small = el('canvas', { width: 220, height: 220 })
      small.getContext('2d').drawImage(f.picture, 0, 0, 220, 220)
      return el('button', { onclick: () => show(f), ariaLabel: `Frame ${i + 1}, ${MET(f.time)}` }, small)
    }),
  )
  save.onclick = () =>
    pick.picture.toBlob((blob) => {
      const a = el('a', { href: URL.createObjectURL(blob), download: `earthrise-${MET(pick.time).replaceAll(':', '-')}.jpg` })
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 5000)
    }, 'image/jpeg', 0.94)

  root.replaceChildren(
    say,
    el('div', { className: 'pair' }, mine, his),
    strip,
    el('div', { className: 'after' }, save, el('button', { textContent: 'Go round again', onclick: again })),
  )
  show(pick)
}
