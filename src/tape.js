// The crew's own onboard recording, 24 December 1968. Its first second is 75:46:26.8.
export const TAPE_START = 26.8

// [seconds after 75:46:00, who, words]. Words from NASA's onboard voice transcription.
export const LINES = [
  [57.2, 66.6, 'Anders', 'There is one dark hole, and I couldn’t get a quick enough look at it to see if it might be anything volcanic.'],
  [92.3, 97.6, 'Anders', 'Oh, my God! Look at that picture over there! Here’s the Earth coming up. Wow, is that pretty!'],
  [99.5, 102, 'Borman', 'Hey, don’t take that, it’s not scheduled.'],
  [105.6, 108, 'Anders', 'You got a color film, Jim?'],
  [108.4, 110, 'Anders', 'Hand me that roll of color quick, will you…'],
  [110.1, 111.4, 'Lovell', 'Oh man, that’s great!'],
  [111.5, 113.5, 'Anders', '…Hurry. Quick.'],
  [117.3, 118.7, 'Lovell', 'It’s down here?'],
  [118.8, 122.4, 'Anders', 'Just grab me a color. That color exterior.'],
  [122.6, 125, 'Anders', 'Hurry up!'],
  [127.4, 129, 'Borman', 'Got one?'],
  [129.2, 130.4, 'Anders', 'Yeah, I’m looking for one.'],
  [130.5, 133.2, 'Lovell', 'C 368.'],
  [133.4, 136, 'Anders', 'Anything, quick.'],
  [136.4, 138.4, 'Lovell', 'Here.'],
  [140.8, 144, 'Anders', 'Well, I think we missed it.'],
  [154.5, 156.4, 'Lovell', 'Hey, I got it right here!'],
  [156.5, 160, 'Anders', 'Let me get it out this window. It’s a lot clearer.'],
  [161.2, 164.2, 'Lovell', 'Bill, I got it framed; it’s very clear right here.'],
  [164.3, 165.6, 'Lovell', 'You got it?'],
  [165.7, 166.5, 'Anders', 'Yep.'],
  [166.5, 167.4, 'Borman', 'Well, take several of them.'],
  [167.4, 168.2, 'Lovell', 'Take several of them! Here, give it to me.'],
  [168.2, 172, 'Anders', 'Wait a minute, let’s get the right setting, here now; just calm down. Calm down, Lovell.'],
  [172.2, 176, 'Lovell', 'Well, I got it ri— Oh, that’s a beautiful shot.'],
  [178, 181, 'Lovell', '250 at f/11.'],
  [190.4, 191.3, 'Anders', 'Okay.'],
  [191.4, 192.8, 'Lovell', 'Now vary the exposure a little bit.'],
  [192.8, 194.8, 'Anders', 'I did. I took two of them.'],
  [194.9, 196.1, 'Lovell', 'You sure we got it now?'],
  [196.2, 198.4, 'Anders', 'Yeah, we’ll get— It’ll come up again, I think.'],
  [198.5, 201, 'Lovell', 'Just take another one, Bill.'],
]

export function lineAt(time) {
  return LINES.find(([from, to]) => time >= from && time < to)
}

let audio
let bytes
let source
let gain

export async function loadTape() {
  const r = await fetch(import.meta.env.BASE_URL + 'tape/onboard.mp3')
  if (!r.ok) throw new Error(`tape: ${r.status}`)
  bytes = await r.arrayBuffer()
}

// Plays from a given mission second. Returns a function that reads the mission clock off
// the sound card, so the picture can never drift from the voices.
export async function play(from) {
  audio ??= new AudioContext()
  await audio.resume()
  play.buffer ??= await audio.decodeAudioData(bytes)
  stop()
  source = new AudioBufferSourceNode(audio, { buffer: play.buffer })
  gain = new GainNode(audio, { gain: 0 })
  source.connect(gain).connect(audio.destination)
  const begin = audio.currentTime + 0.05
  source.start(begin, from - TAPE_START)
  gain.gain.setValueAtTime(0, begin)
  gain.gain.linearRampToValueAtTime(1.4, begin + 1.2)
  return () => from + Math.max(0, audio.currentTime - begin)
}

export function stop(fade = 0.05) {
  if (!source) return
  gain.gain.cancelScheduledValues(audio.currentTime)
  gain.gain.setTargetAtTime(0, audio.currentTime, fade / 3)
  source.stop(audio.currentTime + fade)
  source = null
}

// The 500EL: a hard slap as the mirror goes, then its motor pulls the film along.
export function clunk() {
  if (!audio) return
  const at = audio.currentTime
  const noise = (clunk.noise ??= (() => {
    const b = audio.createBuffer(1, audio.sampleRate, audio.sampleRate)
    const d = b.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    return b
  })())
  const hit = (when, hz, q, level, fall) => {
    const n = new AudioBufferSourceNode(audio, { buffer: noise })
    const f = new BiquadFilterNode(audio, { type: 'bandpass', frequency: hz, Q: q })
    const g = new GainNode(audio, { gain: 0 })
    n.connect(f).connect(g).connect(audio.destination)
    g.gain.setValueAtTime(level, when)
    g.gain.exponentialRampToValueAtTime(0.0005, when + fall)
    n.start(when, Math.random() * 0.5, fall + 0.05)
  }
  hit(at, 320, 1.2, 1.1, 0.09)
  hit(at + 0.004, 1900, 0.9, 0.5, 0.035)
  hit(at + 0.05, 700, 2, 0.5, 0.05)
  const motor = new OscillatorNode(audio, { type: 'sawtooth', frequency: 92 })
  const body = new BiquadFilterNode(audio, { type: 'bandpass', frequency: 640, Q: 1.1 })
  const g = new GainNode(audio, { gain: 0 })
  motor.connect(body).connect(g).connect(audio.destination)
  motor.frequency.linearRampToValueAtTime(128, at + 0.3)
  g.gain.setValueAtTime(0, at + 0.09)
  g.gain.linearRampToValueAtTime(0.16, at + 0.14)
  g.gain.setValueAtTime(0.16, at + 0.62)
  g.gain.linearRampToValueAtTime(0, at + 0.7)
  motor.start(at + 0.09)
  motor.stop(at + 0.72)
  hit(at + 0.7, 480, 2, 0.35, 0.05)
}

// A film magazine snapping on to the back of the camera.
export function snap() {
  if (!audio) return
  const n = new OscillatorNode(audio, { type: 'square', frequency: 180 })
  const f = new BiquadFilterNode(audio, { type: 'bandpass', frequency: 1400, Q: 3 })
  const g = new GainNode(audio, { gain: 0.5 })
  const at = audio.currentTime
  n.connect(f).connect(g).connect(audio.destination)
  n.frequency.exponentialRampToValueAtTime(40, at + 0.05)
  g.gain.exponentialRampToValueAtTime(0.001, at + 0.07)
  n.start(at)
  n.stop(at + 0.08)
}
