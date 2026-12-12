/**
 * Multi-Engine Procedural Background Music Synthesizer
 *
 * Generates genuinely distinct, royalty-free stereo WAV stems for 18 musical
 * genres & content styles. Each genre uses its own bespoke combination of
 * acoustic/physical-modeled instruments, rhythmic grooves, melodic phrasing,
 * and spatial FX rather than sharing a single synth template:
 *
 *  - Karplus-Strong plucked acoustic guitar strums & pizzicato strings
 *  - Expressive felt piano & FM Rhodes electric piano
 *  - Authentic Indian sitar (meend slides + jawari buzz), tanpura drone & pitched tabla
 *  - Orchestral bowed strings, brass swells & reverberant Taiko impacts
 *  - Heavy gliding 808 trap bass + 32nd-note triplet hi-hat rolls
 *  - Distorted 808 phonk cowbell + sidechained gym sub-drive
 *  - Percussive funk slap bass, wah guitar chops & horn stabs
 *  - Swung coffeehouse walking upright bass, brushed drums & jazz chords
 *  - Dark suspense cello drone, heartbeat sub-pulse & stereo sonar pings
 *  - 80s retro synthwave resonant filter sweep + gated snare
 *  - Wooden marimba, woodblock & finger snaps for comedy / corporate / tech
 */

const SAMPLE_RATE = 24_000;
const TWO_PI = Math.PI * 2;

const wavCache = new Map<string, string>();

// ---------------------------------------------------------------------------
// Core Math, PRNG & Encoding Utilities
// ---------------------------------------------------------------------------

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return (state / 0xffffffff) * 2 - 1;
  };
}

interface StereoBuffer {
  left: Float32Array;
  right: Float32Array;
  sampleRate: number;
  length: number;
}

function createStereoBuffer(durationSec: number): StereoBuffer {
  const length = Math.max(1, Math.floor(durationSec * SAMPLE_RATE));
  return {
    left: new Float32Array(length),
    right: new Float32Array(length),
    sampleRate: SAMPLE_RATE,
    length,
  };
}

function panGains(pan: number): [number, number] {
  const clamped = Math.max(-1, Math.min(1, pan));
  const angle = (clamped + 1) * 0.25 * Math.PI;
  return [Math.cos(angle), Math.sin(angle)];
}

function mixSample(buf: StereoBuffer, idx: number, sample: number, pan = 0): void {
  if (idx < 0 || idx >= buf.length) return;
  const [gL, gR] = panGains(pan);
  buf.left[idx] += sample * gL;
  buf.right[idx] += sample * gR;
}

function uint8ToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function encodeStereoWav(buf: StereoBuffer): string {
  const numFrames = buf.length;
  const numChannels = 2;
  const bytesPerSample = 2;
  const dataSize = numFrames * numChannels * bytesPerSample;
  const out = new ArrayBuffer(44 + dataSize);
  const view = new DataView(out);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i += 1) {
      view.setUint8(offset + i, s.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, buf.sampleRate, true);
  view.setUint32(28, buf.sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numFrames; i += 1) {
    const l = Math.max(-1, Math.min(1, buf.left[i]));
    const r = Math.max(-1, Math.min(1, buf.right[i]));
    view.setInt16(offset, Math.round(l * 32767), true);
    view.setInt16(offset + 2, Math.round(r * 32767), true);
    offset += 4;
  }

  return `data:audio/wav;base64,${uint8ToBase64(new Uint8Array(out))}`;
}

// ---------------------------------------------------------------------------
// Acoustic & Physical-Modeled Instrument Primitives
// ---------------------------------------------------------------------------

/**
 * Karplus-Strong physical-modeled plucked string (acoustic guitar, ukulele,
 * plucked folk harp, or muted pizzicato).
 */
function addKarplusPluck(
  buf: StereoBuffer,
  startSec: number,
  midi: number,
  durationSec: number,
  gain: number,
  opts: {
    brightness?: number;
    damping?: number;
    pan?: number;
    seed?: number;
    pickNoise?: number;
  } = {},
): void {
  const freq = midiToFreq(midi);
  const period = Math.max(4, Math.round(buf.sampleRate / freq));
  const startIdx = Math.floor(startSec * buf.sampleRate);
  const totalSamples = Math.min(
    buf.length - startIdx,
    Math.floor(durationSec * buf.sampleRate),
  );
  if (totalSamples <= 0 || startIdx < 0) return;

  const rng = createRng((opts.seed ?? 1337) + Math.round(startSec * 1000) + midi * 97);
  const delayLine = new Float32Array(period);
  const brightness = opts.brightness ?? 0.52;
  const damping = opts.damping ?? 0.994;
  const pickNoise = opts.pickNoise ?? 1.0;

  // Filtered noise burst excitation (simulates plectrum/finger pluck)
  let prevNoise = 0;
  for (let i = 0; i < period; i += 1) {
    const white = rng() * pickNoise;
    prevNoise = prevNoise * (1 - brightness) + white * brightness;
    delayLine[i] = prevNoise + Math.sin((TWO_PI * i) / period) * 0.25;
  }

  const [gL, gR] = panGains(opts.pan ?? 0);
  let readPtr = 0;
  for (let i = 0; i < totalSamples; i += 1) {
    const nextPtr = (readPtr + 1) % period;
    const current = delayLine[readPtr];
    const next = delayLine[nextPtr];
    // Averaging low-pass feedback filter creates realistic string harmonic decay
    const filtered = (current * (1 - brightness * 0.45) + next * (brightness * 0.45)) * damping;
    delayLine[readPtr] = filtered;
    readPtr = nextPtr;

    // Gentle fade-out at end of note so strings don't click
    const tailFade =
      i > totalSamples - 400 ? Math.max(0, (totalSamples - i) / 400) : 1;
    const out = current * gain * tailFade;
    const idx = startIdx + i;
    buf.left[idx] += out * gL;
    buf.right[idx] += out * gR;
  }
}

/**
 * Strummed acoustic guitar chord (staggers individual strings 14–22ms like a real pick).
 */
function addGuitarStrum(
  buf: StereoBuffer,
  startSec: number,
  chordMidis: number[],
  durationSec: number,
  gain: number,
  direction: 'down' | 'up' = 'down',
  brightness = 0.58,
  pan = 0,
): void {
  const notes = direction === 'down' ? chordMidis : [...chordMidis].reverse();
  const strumStep = direction === 'down' ? 0.017 : 0.013;
  notes.forEach((midi, idx) => {
    const stringPan = pan + (idx - (notes.length - 1) / 2) * 0.1;
    addKarplusPluck(buf, startSec + idx * strumStep, midi, durationSec, gain / Math.sqrt(notes.length), {
      brightness: brightness * (direction === 'up' ? 1.08 : 0.96),
      damping: 0.9945,
      pan: stringPan,
      seed: 4000 + idx * 53,
    });
  });
}

/**
 * Warm Felt Piano (soft hammer thump + gently decaying inharmonic overtones).
 */
function addFeltPianoNote(
  buf: StereoBuffer,
  startSec: number,
  midi: number,
  durationSec: number,
  gain: number,
  pan = 0,
  brightness = 0.6,
): void {
  const freq = midiToFreq(midi);
  const startIdx = Math.floor(startSec * buf.sampleRate);
  const totalSamples = Math.min(buf.length - startIdx, Math.floor(durationSec * buf.sampleRate));
  if (totalSamples <= 0 || startIdx < 0) return;

  const [gL, gR] = panGains(pan);
  const rng = createRng(Math.round(startSec * 500) + midi * 31);
  // Higher piano strings decay faster than bass strings
  const decayRate = 0.95 + Math.max(0, (midi - 48) / 36) * 1.45;

  for (let i = 0; i < totalSamples; i += 1) {
    const t = i / buf.sampleRate;
    const attack = Math.min(1, t / 0.012);
    const bodyEnv = attack * Math.exp(-t * decayRate);
    const upperEnv = attack * Math.exp(-t * (decayRate * 2.7));
    const feltThump = Math.exp(-t * 95) * rng() * 0.08;

    const w = TWO_PI * freq * t;
    const s =
      (Math.sin(w) * 0.68 +
        Math.sin(w * 2.0012) * 0.24 * brightness * upperEnv +
        Math.sin(w * 3.0038) * 0.09 * brightness * upperEnv +
        Math.sin(w * 4.008) * 0.03 * brightness * Math.exp(-t * decayRate * 4.5)) *
        bodyEnv +
      feltThump;

    const tailFade = i > totalSamples - 600 ? (totalSamples - i) / 600 : 1;
    const out = s * gain * tailFade;
    const idx = startIdx + i;
    buf.left[idx] += out * gL;
    buf.right[idx] += out * gR;
  }
}

/**
 * Classic FM Rhodes Electric Piano (bell tine transient + warm vibrato body).
 */
function addRhodesNote(
  buf: StereoBuffer,
  startSec: number,
  midi: number,
  durationSec: number,
  gain: number,
  pan = 0,
  tineAmount = 0.85,
  tremoloHz = 3.2,
): void {
  const freq = midiToFreq(midi);
  const startIdx = Math.floor(startSec * buf.sampleRate);
  const totalSamples = Math.min(buf.length - startIdx, Math.floor(durationSec * buf.sampleRate));
  if (totalSamples <= 0 || startIdx < 0) return;

  const [gL, gR] = panGains(pan);
  for (let i = 0; i < totalSamples; i += 1) {
    const t = i / buf.sampleRate;
    const attack = Math.min(1, t / 0.006);
    const bodyEnv = attack * Math.exp(-t * 1.65);
    const tineEnv = Math.exp(-t * 16.0) * tineAmount;
    const modIndex = 1.6 * tineEnv;
    const w = TWO_PI * freq * t;
    const fmBody = Math.sin(w + modIndex * Math.sin(w * 7.0));
    const warmSub = Math.sin(w) * 0.55 + Math.sin(w * 2) * 0.16 * Math.exp(-t * 3.8);
    const trem = 1 - 0.14 * (0.5 + 0.5 * Math.sin(TWO_PI * tremoloHz * t));
    const tailFade = i > totalSamples - 500 ? (totalSamples - i) / 500 : 1;

    const out = (fmBody * 0.5 + warmSub * 0.5) * bodyEnv * trem * gain * tailFade;
    const idx = startIdx + i;
    buf.left[idx] += out * gL;
    buf.right[idx] += out * gR;
  }
}

/**
 * Wooden Marimba / Xylophone (fundamental + crisp 4th harmonic mallet knock).
 */
function addMarimbaNote(
  buf: StereoBuffer,
  startSec: number,
  midi: number,
  gain: number,
  pan = 0,
  brightness = 0.7,
): void {
  const freq = midiToFreq(midi);
  const startIdx = Math.floor(startSec * buf.sampleRate);
  const totalSamples = Math.min(buf.length - startIdx, Math.floor(0.42 * buf.sampleRate));
  if (totalSamples <= 0 || startIdx < 0) return;

  const [gL, gR] = panGains(pan);
  for (let i = 0; i < totalSamples; i += 1) {
    const t = i / buf.sampleRate;
    const attack = Math.min(1, t / 0.003);
    const fund = Math.sin(TWO_PI * freq * t) * Math.exp(-t * 10.5);
    // Authentic marimba overtone sits near 4x fundamental (two octaves up)
    const fourth = Math.sin(TWO_PI * freq * 3.98 * t) * Math.exp(-t * 36) * 0.32 * brightness;
    const mallet = Math.sin(TWO_PI * freq * 9.2 * t) * Math.exp(-t * 110) * 0.14 * brightness;
    const out = (fund + fourth + mallet) * attack * gain;
    const idx = startIdx + i;
    buf.left[idx] += out * gL;
    buf.right[idx] += out * gR;
  }
}

/**
 * Staccato Pizzicato Violin / Cello Pluck (ideal for quirky comedy & playful explainers).
 */
function addPizzicatoNote(
  buf: StereoBuffer,
  startSec: number,
  midi: number,
  gain: number,
  pan = 0,
): void {
  const freq = midiToFreq(midi);
  const startIdx = Math.floor(startSec * buf.sampleRate);
  const totalSamples = Math.min(buf.length - startIdx, Math.floor(0.32 * buf.sampleRate));
  if (totalSamples <= 0 || startIdx < 0) return;

  const [gL, gR] = panGains(pan);
  for (let i = 0; i < totalSamples; i += 1) {
    const t = i / buf.sampleRate;
    const attack = Math.min(1, t / 0.004);
    const env = Math.exp(-t * 14.5);
    const w = TWO_PI * freq * t;
    const body =
      Math.sin(w) * 0.62 +
      Math.sin(w * 2) * 0.34 * Math.exp(-t * 22) +
      Math.sin(w * 3) * 0.18 * Math.exp(-t * 32) +
      Math.sin(w * 4) * 0.08 * Math.exp(-t * 48);
    const fingerPop = Math.sin(TWO_PI * 260 * t) * Math.exp(-t * 95) * 0.15;
    const out = (body * env + fingerPop) * attack * gain;
    const idx = startIdx + i;
    buf.left[idx] += out * gL;
    buf.right[idx] += out * gR;
  }
}

/**
 * Authentic Indian Sitar Note with Meend (pitch slide) & Jawari buzzing overtones.
 */
function addSitarNote(
  buf: StereoBuffer,
  startSec: number,
  midi: number,
  fromMidi: number,
  durationSec: number,
  gain: number,
  pan = 0,
): void {
  const fStart = midiToFreq(fromMidi);
  const fEnd = midiToFreq(midi);
  const startIdx = Math.floor(startSec * buf.sampleRate);
  const totalSamples = Math.min(buf.length - startIdx, Math.floor(durationSec * buf.sampleRate));
  if (totalSamples <= 0 || startIdx < 0) return;

  const [gL, gR] = panGains(pan);
  let phase = 0;
  const slideSec = Math.min(0.085, durationSec * 0.25);

  for (let i = 0; i < totalSamples; i += 1) {
    const t = i / buf.sampleRate;
    const slideFrac = Math.min(1, t / Math.max(0.001, slideSec));
    const easedSlide = 1 - Math.pow(1 - slideFrac, 3);
    const vibrato = t > slideSec ? Math.sin(TWO_PI * 5.6 * t) * 0.0045 : 0;
    const freq = (fStart + (fEnd - fStart) * easedSlide) * (1 + vibrato);
    phase += (TWO_PI * freq) / buf.sampleRate;

    const attack = Math.min(1, t / 0.007);
    const env = attack * Math.exp(-t * 2.4);
    // Jawari curved-bridge buzz produces rich resonant odd/even harmonics via waveshaping
    const jawariIndex = 1.9 * Math.exp(-t * 3.1) + 0.45;
    const raw =
      Math.sin(phase + jawariIndex * Math.sin(phase * 2.0)) * 0.58 +
      Math.sin(phase * 3.0) * 0.24 * Math.exp(-t * 4.2) +
      Math.sin(phase * 5.0) * 0.14 * Math.exp(-t * 5.8);
    const tailFade = i > totalSamples - 400 ? (totalSamples - i) / 400 : 1;
    const out = Math.tanh(raw * 1.45) * env * gain * tailFade;
    const idx = startIdx + i;
    buf.left[idx] += out * gL;
    buf.right[idx] += out * gR;
  }
}

/**
 * Continuous Indian Tanpura Drone (shimmering Sa-Pa-Sa harmonic bed).
 */
function addTanpuraDrone(buf: StereoBuffer, tonicMidi: number, gain: number): void {
  const freqs = [
    midiToFreq(tonicMidi - 12),
    midiToFreq(tonicMidi - 5),
    midiToFreq(tonicMidi),
    midiToFreq(tonicMidi) * 1.003,
  ];
  for (let i = 0; i < buf.length; i += 1) {
    const t = i / buf.sampleRate;
    const swell = 0.78 + 0.22 * Math.sin(TWO_PI * 0.35 * t);
    let sL = 0;
    let sR = 0;
    for (let k = 0; k < freqs.length; k += 1) {
      const w = TWO_PI * freqs[k] * t;
      const buzz = Math.sin(w + 0.65 * Math.sin(w * 2)) * 0.5 + Math.sin(w * 3) * 0.15;
      if (k % 2 === 0) sL += buzz;
      else sR += buzz;
    }
    buf.left[i] += sL * 0.35 * gain * swell;
    buf.right[i] += sR * 0.35 * gain * swell;
  }
}

/**
 * Iconic TR-808 Metallic Phonk Cowbell (540Hz / 800Hz dual-square FM ratio + overdrive).
 */
function addPhonkCowbellNote(
  buf: StereoBuffer,
  startSec: number,
  midi: number,
  gain: number,
  pan = 0,
): void {
  const f1 = midiToFreq(midi);
  const f2 = f1 * 1.4815; // Exact TR-808 metallic ratio
  const startIdx = Math.floor(startSec * buf.sampleRate);
  const totalSamples = Math.min(buf.length - startIdx, Math.floor(0.28 * buf.sampleRate));
  if (totalSamples <= 0 || startIdx < 0) return;

  const [gL, gR] = panGains(pan);
  let lp = 0;
  for (let i = 0; i < totalSamples; i += 1) {
    const t = i / buf.sampleRate;
    const env = Math.exp(-t * 14.5) * 0.85 + Math.exp(-t * 48) * 0.35;
    const sq1 = Math.sin(TWO_PI * f1 * t) >= 0 ? 1 : -1;
    const sq2 = Math.sin(TWO_PI * f2 * t) >= 0 ? 1 : -1;
    const raw = (sq1 * 0.55 + sq2 * 0.45) * env;
    lp += (raw - lp) * 0.32;
    const driven = Math.tanh((raw - lp * 0.45) * 2.8);
    const out = driven * gain;
    const idx = startIdx + i;
    buf.left[idx] += out * gL;
    buf.right[idx] += out * gR;
  }
}

/**
 * Gliding 808 Sub-Bass (authentic trap/hip-hop portamento & warm saturation).
 */
function add808GlideNote(
  buf: StereoBuffer,
  startSec: number,
  midi: number,
  fromMidi: number,
  durationSec: number,
  gain: number,
  drive = 1.9,
): void {
  const fFrom = midiToFreq(fromMidi);
  const fTo = midiToFreq(midi);
  const startIdx = Math.floor(startSec * buf.sampleRate);
  const totalSamples = Math.min(buf.length - startIdx, Math.floor(durationSec * buf.sampleRate));
  if (totalSamples <= 0 || startIdx < 0) return;

  let phase = 0;
  const glideSec = Math.min(0.09, durationSec * 0.2);
  for (let i = 0; i < totalSamples; i += 1) {
    const t = i / buf.sampleRate;
    const glide = Math.min(1, t / Math.max(0.001, glideSec));
    const punchSweep = Math.exp(-t * 44) * 58;
    const freq = fFrom + (fTo - fFrom) * glide + punchSweep;
    phase += (TWO_PI * freq) / buf.sampleRate;

    const env = Math.min(1, t / 0.004) * Math.exp(-t * 1.9);
    const tailFade = i > totalSamples - 350 ? (totalSamples - i) / 350 : 1;
    const sub = Math.tanh(Math.sin(phase) * drive) * env * gain * tailFade;
    const idx = startIdx + i;
    buf.left[idx] += sub;
    buf.right[idx] += sub;
  }
}

/**
 * Percussive Funk Slap Bass (snappy thumb attack + midrange resonant pop).
 */
function addSlapBassNote(
  buf: StereoBuffer,
  startSec: number,
  midi: number,
  durationSec: number,
  gain: number,
  slapPop = false,
): void {
  const freq = midiToFreq(midi);
  const startIdx = Math.floor(startSec * buf.sampleRate);
  const totalSamples = Math.min(buf.length - startIdx, Math.floor(durationSec * buf.sampleRate));
  if (totalSamples <= 0 || startIdx < 0) return;

  const rng = createRng(Math.round(startSec * 1000) + midi * 17);
  for (let i = 0; i < totalSamples; i += 1) {
    const t = i / buf.sampleRate;
    const env = Math.min(1, t / 0.003) * Math.exp(-t * (slapPop ? 8.5 : 5.8));
    const brightEnv = Math.exp(-t * 26);
    const w = TWO_PI * freq * t;
    const thumb =
      Math.sin(w) * 0.65 +
      Math.sin(w * 2) * 0.38 * brightEnv +
      Math.sin(w * 3) * 0.25 * brightEnv +
      Math.sin(w * 5) * 0.16 * Math.exp(-t * 45);
    const stringSlap = (slapPop ? 0.32 : 0.16) * Math.exp(-t * 95) * rng();
    const tailFade = i > totalSamples - 250 ? (totalSamples - i) / 250 : 1;
    const out = Math.tanh((thumb * env + stringSlap) * 1.5) * gain * tailFade;
    const idx = startIdx + i;
    buf.left[idx] += out;
    buf.right[idx] += out;
  }
}

/**
 * Warm Acoustic Upright Walking Double Bass (Coffeehouse Jazz & Podcast Bed).
 */
function addUprightBassNote(
  buf: StereoBuffer,
  startSec: number,
  midi: number,
  durationSec: number,
  gain: number,
): void {
  const freq = midiToFreq(midi);
  const startIdx = Math.floor(startSec * buf.sampleRate);
  const totalSamples = Math.min(buf.length - startIdx, Math.floor(durationSec * buf.sampleRate));
  if (totalSamples <= 0 || startIdx < 0) return;

  for (let i = 0; i < totalSamples; i += 1) {
    const t = i / buf.sampleRate;
    const env = Math.min(1, t / 0.012) * Math.exp(-t * 3.4);
    const w = TWO_PI * freq * t;
    const wood =
      Math.sin(w) * 0.78 +
      Math.sin(w * 2) * 0.26 * Math.exp(-t * 9) +
      Math.sin(w * 3) * 0.08 * Math.exp(-t * 18);
    const tailFade = i > totalSamples - 300 ? (totalSamples - i) / 300 : 1;
    const out = wood * env * gain * tailFade;
    const idx = startIdx + i;
    buf.left[idx] += out;
    buf.right[idx] += out;
  }
}

/**
 * Lush Orchestral Bowed Strings Ensemble (slow expressive swell + vibrato + wide stereo).
 */
function addBowedStringsChord(
  buf: StereoBuffer,
  startSec: number,
  chordMidis: number[],
  durationSec: number,
  gain: number,
  attackSec = 0.55,
  bright = 0.65,
): void {
  const startIdx = Math.floor(startSec * buf.sampleRate);
  const totalSamples = Math.min(buf.length - startIdx, Math.floor(durationSec * buf.sampleRate));
  if (totalSamples <= 0 || startIdx < 0) return;

  const perVoiceGain = gain / Math.sqrt(chordMidis.length);
  chordMidis.forEach((midi, voiceIdx) => {
    const baseFreq = midiToFreq(midi);
    const pan = (voiceIdx / Math.max(1, chordMidis.length - 1)) * 1.1 - 0.55;
    const [gL, gR] = panGains(pan);
    const detuneA = 1 - 0.0028;
    const detuneB = 1 + 0.0031;
    let lpState = 0;

    for (let i = 0; i < totalSamples; i += 1) {
      const t = i / buf.sampleRate;
      const atk = Math.min(1, t / Math.max(0.05, attackSec));
      const rel =
        i > totalSamples - Math.floor(0.45 * buf.sampleRate)
          ? Math.max(0, (totalSamples - i) / (0.45 * buf.sampleRate))
          : 1;
      const env = atk * atk * rel;
      const vib = 1 + 0.0042 * Math.sin(TWO_PI * (4.8 + voiceIdx * 0.3) * t);

      // Soft band-limited sawtooth pair for warm bowed string timbre
      const pA = (t * baseFreq * detuneA * vib) % 1;
      const pB = (t * baseFreq * detuneB * vib + 0.37) % 1;
      const saw = (pA * 2 - 1) * 0.5 + (pB * 2 - 1) * 0.5;
      const cutoff = 0.08 + bright * 0.14 * atk;
      lpState += (saw - lpState) * cutoff;

      const out = lpState * env * perVoiceGain;
      const idx = startIdx + i;
      buf.left[idx] += out * gL;
      buf.right[idx] += out * gR;
    }
  });
}

/**
 * Punchy Brass / Horn Stab (Funk horns or Cinematic low brass fifths).
 */
function addBrassStab(
  buf: StereoBuffer,
  startSec: number,
  chordMidis: number[],
  durationSec: number,
  gain: number,
  cinematic = false,
): void {
  const startIdx = Math.floor(startSec * buf.sampleRate);
  const totalSamples = Math.min(buf.length - startIdx, Math.floor(durationSec * buf.sampleRate));
  if (totalSamples <= 0 || startIdx < 0) return;

  const perVoice = gain / Math.sqrt(chordMidis.length);
  chordMidis.forEach((midi, vIdx) => {
    const freq = midiToFreq(midi);
    const pan = (vIdx - (chordMidis.length - 1) / 2) * 0.28;
    const [gL, gR] = panGains(pan);
    let lp = 0;

    for (let i = 0; i < totalSamples; i += 1) {
      const t = i / buf.sampleRate;
      const atk = Math.min(1, t / (cinematic ? 0.22 : 0.025));
      const rel = Math.exp(-t * (cinematic ? 1.15 : 5.5));
      const env = atk * rel;
      const p1 = (t * freq * 0.998) % 1;
      const p2 = (t * freq * 1.0025 + 0.21) % 1;
      const raw = (p1 * 2 - 1) * 0.55 + (p2 * 2 - 1) * 0.45;
      // Brass filter opens fast then warms down
      const filterAlpha = Math.min(0.65, 0.12 + (cinematic ? 0.32 : 0.48) * atk * Math.exp(-t * 2.5));
      lp += (raw - lp) * filterAlpha;
      const tailFade = i > totalSamples - 350 ? (totalSamples - i) / 350 : 1;
      const out = Math.tanh(lp * 1.7) * env * perVoice * tailFade;
      const idx = startIdx + i;
      buf.left[idx] += out * gL;
      buf.right[idx] += out * gR;
    }
  });
}

/**
 * Resonant Filter-Swept Synthwave / House Sawtooth Note.
 */
function addFilteredSynthNote(
  buf: StereoBuffer,
  startSec: number,
  midi: number,
  durationSec: number,
  gain: number,
  opts: { cutoffStart?: number; cutoffEnd?: number; resonance?: number; pan?: number; wave?: 'saw' | 'pulse' } = {},
): void {
  const freq = midiToFreq(midi);
  const startIdx = Math.floor(startSec * buf.sampleRate);
  const totalSamples = Math.min(buf.length - startIdx, Math.floor(durationSec * buf.sampleRate));
  if (totalSamples <= 0 || startIdx < 0) return;

  const [gL, gR] = panGains(opts.pan ?? 0);
  const cutStart = opts.cutoffStart ?? 0.48;
  const cutEnd = opts.cutoffEnd ?? 0.08;
  const res = opts.resonance ?? 0.42;
  let low = 0;
  let band = 0;

  for (let i = 0; i < totalSamples; i += 1) {
    const t = i / buf.sampleRate;
    const progress = i / totalSamples;
    const env = Math.min(1, t / 0.005) * Math.exp(-t * (2.6 / Math.max(0.15, durationSec)));
    const p1 = (t * freq * 0.997) % 1;
    const p2 = (t * freq * 1.003 + 0.5) % 1;
    const osc =
      opts.wave === 'pulse'
        ? (p1 < 0.35 ? 1 : -1) * 0.5 + (p2 < 0.5 ? 1 : -1) * 0.5
        : (p1 * 2 - 1) * 0.55 + (p2 * 2 - 1) * 0.45;

    // Chamberlin State Variable Filter for authentic analog filter bite
    const f = Math.max(0.03, Math.min(0.75, cutEnd + (cutStart - cutEnd) * Math.exp(-progress * 4.5)));
    low += f * band;
    const high = osc - low - (1 - res) * band;
    band += f * high;

    const tailFade = i > totalSamples - 200 ? (totalSamples - i) / 200 : 1;
    const out = Math.tanh(low * 1.35) * env * gain * tailFade;
    const idx = startIdx + i;
    buf.left[idx] += out * gL;
    buf.right[idx] += out * gR;
  }
}

/**
 * Crystalline Glass / Bell Shimmer (Ambient Focus & Mystery Tension Pings).
 */
function addBellShimmer(
  buf: StereoBuffer,
  startSec: number,
  midi: number,
  durationSec: number,
  gain: number,
  pan = 0,
  eerie = false,
): void {
  const freq = midiToFreq(midi);
  const startIdx = Math.floor(startSec * buf.sampleRate);
  const totalSamples = Math.min(buf.length - startIdx, Math.floor(durationSec * buf.sampleRate));
  if (totalSamples <= 0 || startIdx < 0) return;

  const [gL, gR] = panGains(pan);
  const ratio2 = eerie ? 2.756 : 2.0;
  const ratio3 = eerie ? 5.404 : 3.005;

  for (let i = 0; i < totalSamples; i += 1) {
    const t = i / buf.sampleRate;
    const atk = Math.min(1, t / 0.008);
    const env = atk * Math.exp(-t * (eerie ? 1.4 : 2.1));
    const w = TWO_PI * freq * t;
    const s =
      Math.sin(w) * 0.65 +
      Math.sin(w * ratio2) * 0.25 * Math.exp(-t * 2.8) +
      Math.sin(w * ratio3) * 0.14 * Math.exp(-t * 4.5);
    const tailFade = i > totalSamples - 400 ? (totalSamples - i) / 400 : 1;
    const out = s * env * gain * tailFade;
    const idx = startIdx + i;
    buf.left[idx] += out * gL;
    buf.right[idx] += out * gR;
  }
}

// ---------------------------------------------------------------------------
// Genre-Specific Drums & Acoustic Percussion Primitives
// ---------------------------------------------------------------------------

function addKick(
  buf: StereoBuffer,
  startSec: number,
  gain: number,
  style: 'tight' | 'deep' | 'slammed' | 'soft' | 'cajon' = 'tight',
): void {
  const startIdx = Math.floor(startSec * buf.sampleRate);
  const dur = style === 'deep' || style === 'slammed' ? 0.32 : 0.22;
  const totalSamples = Math.min(buf.length - startIdx, Math.floor(dur * buf.sampleRate));
  if (totalSamples <= 0 || startIdx < 0) return;

  const startHz = style === 'cajon' ? 145 : style === 'soft' ? 118 : style === 'slammed' ? 195 : 160;
  const endHz = style === 'cajon' ? 68 : style === 'deep' ? 40 : style === 'slammed' ? 46 : 48;
  const pitchDecay = style === 'slammed' ? 32 : style === 'cajon' ? 28 : 24;
  const ampDecay = style === 'deep' ? 6.5 : style === 'cajon' ? 13 : 9.5;

  let phase = 0;
  for (let i = 0; i < totalSamples; i += 1) {
    const t = i / buf.sampleRate;
    const freq = endHz + (startHz - endHz) * Math.exp(-t * pitchDecay);
    phase += (TWO_PI * freq) / buf.sampleRate;
    const click = style === 'soft' ? 0 : Math.exp(-t * 180) * (style === 'slammed' ? 0.35 : 0.18);
    const raw = (Math.sin(phase) + click) * Math.exp(-t * ampDecay);
    const shaped = style === 'slammed' ? Math.tanh(raw * 2.4) : Math.tanh(raw * 1.2);
    const idx = startIdx + i;
    buf.left[idx] += shaped * gain;
    buf.right[idx] += shaped * gain;
  }
}

function addSnareOrClap(
  buf: StereoBuffer,
  startSec: number,
  gain: number,
  style: 'snare' | 'clap' | 'gated80s' | 'brush' | 'rim' | 'snap' = 'snare',
  pan = 0,
): void {
  const startIdx = Math.floor(startSec * buf.sampleRate);
  const dur = style === 'gated80s' ? 0.36 : style === 'brush' ? 0.24 : style === 'rim' || style === 'snap' ? 0.09 : 0.2;
  const totalSamples = Math.min(buf.length - startIdx, Math.floor(dur * buf.sampleRate));
  if (totalSamples <= 0 || startIdx < 0) return;

  const rng = createRng(Math.round(startSec * 10000) + style.length * 911);
  const [gL, gR] = panGains(pan);
  let prev = 0;

  for (let i = 0; i < totalSamples; i += 1) {
    const t = i / buf.sampleRate;
    const white = rng();
    const hp = white - prev * 0.72;
    prev = white;
    let s = 0;

    if (style === 'clap') {
      // Multi-burst staggered handclap
      const burst =
        Math.exp(-Math.abs(t - 0.0) * 180) +
        Math.exp(-Math.abs(t - 0.011) * 180) * 0.85 +
        Math.exp(-Math.abs(t - 0.022) * 160) * 0.9;
      const tail = Math.exp(-t * 17) * 0.7;
      s = hp * (burst * 0.65 + tail);
    } else if (style === 'gated80s') {
      const body = Math.sin(TWO_PI * 190 * t) * Math.exp(-t * 18) * 0.45;
      const gate = t < 0.24 ? 1 : Math.exp(-(t - 0.24) * 55);
      s = (hp * 0.75 + body) * gate * Math.exp(-t * 3.2);
    } else if (style === 'brush') {
      const env = Math.min(1, t / 0.025) * Math.exp(-t * 11.5);
      s = hp * env * 0.65;
    } else if (style === 'rim') {
      s = (Math.sin(TWO_PI * 820 * t) * 0.6 + Math.sin(TWO_PI * 1680 * t) * 0.35 + hp * 0.2) * Math.exp(-t * 58);
    } else if (style === 'snap') {
      s = (Math.sin(TWO_PI * 2450 * t) * 0.45 + hp * 0.65) * Math.exp(-t * 68);
    } else {
      const body = Math.sin(TWO_PI * 185 * t) * Math.exp(-t * 24) * 0.45;
      s = body + hp * Math.exp(-t * 19) * 0.7;
    }

    const idx = startIdx + i;
    buf.left[idx] += s * gain * gL;
    buf.right[idx] += s * gain * gR;
  }
}

/**
 * Metallic FM Hi-Hat / Ride Cymbal (uses 6 inharmonic metallic partials + filtered air).
 */
function addMetallicHat(
  buf: StereoBuffer,
  startSec: number,
  gain: number,
  open = false,
  pan = 0.15,
): void {
  const startIdx = Math.floor(startSec * buf.sampleRate);
  const dur = open ? 0.26 : 0.065;
  const totalSamples = Math.min(buf.length - startIdx, Math.floor(dur * buf.sampleRate));
  if (totalSamples <= 0 || startIdx < 0) return;

  const rng = createRng(Math.round(startSec * 9000) + (open ? 77 : 13));
  const [gL, gR] = panGains(pan);
  const decay = open ? 11.5 : 58;
  let prev = 0;

  for (let i = 0; i < totalSamples; i += 1) {
    const t = i / buf.sampleRate;
    const white = rng();
    const hp = white - prev * 0.88;
    prev = white;
    const metal =
      (Math.sin(TWO_PI * 3140 * t) +
        Math.sin(TWO_PI * 4680 * t) +
        Math.sin(TWO_PI * 6310 * t) +
        Math.sin(TWO_PI * 8420 * t)) *
      0.16;
    const s = (hp * 0.68 + metal * 0.45) * Math.exp(-t * decay);
    const idx = startIdx + i;
    buf.left[idx] += s * gain * gL;
    buf.right[idx] += s * gain * gR;
  }
}

function addWoodblock(buf: StereoBuffer, startSec: number, high: boolean, gain: number, pan = 0): void {
  const startIdx = Math.floor(startSec * buf.sampleRate);
  const totalSamples = Math.min(buf.length - startIdx, Math.floor(0.09 * buf.sampleRate));
  if (totalSamples <= 0 || startIdx < 0) return;

  const f = high ? 1120 : 810;
  const [gL, gR] = panGains(pan);
  for (let i = 0; i < totalSamples; i += 1) {
    const t = i / buf.sampleRate;
    const s = (Math.sin(TWO_PI * f * t) * 0.78 + Math.sin(TWO_PI * f * 2.42 * t) * 0.25) * Math.exp(-t * 54);
    const idx = startIdx + i;
    buf.left[idx] += s * gain * gL;
    buf.right[idx] += s * gain * gR;
  }
}

/**
 * Authentic Indian Tabla (Bayan pitch-gliding bass drum + Dayan resonant melodic ring).
 */
function addTablaHit(
  buf: StereoBuffer,
  startSec: number,
  stroke: 'dha' | 'ge' | 'na' | 'tin' | 'te',
  tonicMidi: number,
  gain: number,
): void {
  const startIdx = Math.floor(startSec * buf.sampleRate);
  const totalSamples = Math.min(buf.length - startIdx, Math.floor(0.32 * buf.sampleRate));
  if (totalSamples <= 0 || startIdx < 0) return;

  const dayanFreq = midiToFreq(tonicMidi); // Tuned to Sa
  const rng = createRng(Math.round(startSec * 7777) + stroke.charCodeAt(0));
  let bayanPhase = 0;

  for (let i = 0; i < totalSamples; i += 1) {
    const t = i / buf.sampleRate;
    let sL = 0;
    let sR = 0;

    // Left-hand Bayan (characteristic upward then downward wrist-pressure pitch bend)
    if (stroke === 'dha' || stroke === 'ge') {
      const bend = 1 + 0.42 * Math.sin(Math.min(Math.PI, t * 22)) * Math.exp(-t * 5);
      const bayanHz = 82 * bend;
      bayanPhase += (TWO_PI * bayanHz) / buf.sampleRate;
      const bayan = Math.sin(bayanPhase) * Math.exp(-t * 7.2) * 0.85;
      sL += bayan * 0.8;
      sR += bayan * 0.45;
    }

    // Right-hand Dayan (tuned resonant harmonic membrane)
    if (stroke === 'dha' || stroke === 'na' || stroke === 'tin') {
      const ring =
        (Math.sin(TWO_PI * dayanFreq * t) * 0.55 +
          Math.sin(TWO_PI * dayanFreq * 1.995 * t) * 0.35 +
          Math.sin(TWO_PI * dayanFreq * 2.98 * t) * 0.16) *
        Math.exp(-t * (stroke === 'tin' ? 6.5 : 10.5));
      const rimClick = Math.exp(-t * 140) * rng() * 0.25;
      sL += (ring + rimClick) * 0.42;
      sR += (ring + rimClick) * 0.85;
    } else if (stroke === 'te') {
      // Muted crisp slap
      const slap = (Math.sin(TWO_PI * dayanFreq * 1.4 * t) * 0.4 + rng() * 0.5) * Math.exp(-t * 62);
      sL += slap * 0.45;
      sR += slap * 0.72;
    }

    const idx = startIdx + i;
    buf.left[idx] += sL * gain;
    buf.right[idx] += sR * gain;
  }
}

/**
 * Massive Orchestral Taiko / Cinematic War Drum Impact.
 */
function addTaikoImpact(buf: StereoBuffer, startSec: number, gain: number): void {
  const startIdx = Math.floor(startSec * buf.sampleRate);
  const totalSamples = Math.min(buf.length - startIdx, Math.floor(0.95 * buf.sampleRate));
  if (totalSamples <= 0 || startIdx < 0) return;

  const rng = createRng(Math.round(startSec * 3333) + 42);
  let phase = 0;
  let lpNoise = 0;
  for (let i = 0; i < totalSamples; i += 1) {
    const t = i / buf.sampleRate;
    const freq = 42 + 74 * Math.exp(-t * 14);
    phase += (TWO_PI * freq) / buf.sampleRate;
    const body = Math.sin(phase) * Math.exp(-t * 2.6);
    lpNoise += (rng() - lpNoise) * 0.08;
    const skin = lpNoise * Math.exp(-t * 7.5) * 0.75;
    const s = Math.tanh((body + skin) * 1.6) * gain;
    const idx = startIdx + i;
    buf.left[idx] += s;
    buf.right[idx] += s;
  }
}

/**
 * Ominous Lub-Dub Sub Heartbeat (Mystery / True Crime / Thriller).
 */
function addHeartbeatPulse(buf: StereoBuffer, startSec: number, gain: number): void {
  const beats = [
    { offset: 0, hz: 54, amp: 1.0 },
    { offset: 0.24, hz: 46, amp: 0.68 },
  ];
  for (const b of beats) {
    const startIdx = Math.floor((startSec + b.offset) * buf.sampleRate);
    const totalSamples = Math.min(buf.length - startIdx, Math.floor(0.26 * buf.sampleRate));
    if (totalSamples <= 0 || startIdx < 0) continue;
    let phase = 0;
    for (let i = 0; i < totalSamples; i += 1) {
      const t = i / buf.sampleRate;
      const freq = b.hz + 28 * Math.exp(-t * 28);
      phase += (TWO_PI * freq) / buf.sampleRate;
      const s = Math.sin(phase) * Math.min(1, t / 0.015) * Math.exp(-t * 11) * gain * b.amp;
      const idx = startIdx + i;
      buf.left[idx] += s;
      buf.right[idx] += s;
    }
  }
}

// ---------------------------------------------------------------------------
// Spatial & Mastering Effects (Reverb, Ping-Pong Delay, Lo-Fi Vinyl, Sidechain)
// ---------------------------------------------------------------------------

function applyHallReverb(buf: StereoBuffer, wetMix: number, decay = 0.56): void {
  const tapsL = [
    Math.floor(0.037 * buf.sampleRate),
    Math.floor(0.071 * buf.sampleRate),
    Math.floor(0.119 * buf.sampleRate),
    Math.floor(0.183 * buf.sampleRate),
  ];
  const tapsR = [
    Math.floor(0.043 * buf.sampleRate),
    Math.floor(0.079 * buf.sampleRate),
    Math.floor(0.131 * buf.sampleRate),
    Math.floor(0.199 * buf.sampleRate),
  ];
  const revL = new Float32Array(buf.length);
  const revR = new Float32Array(buf.length);

  let dampL = 0;
  let dampR = 0;
  for (let i = 0; i < buf.length; i += 1) {
    let accL = 0;
    let accR = 0;
    for (let t = 0; t < tapsL.length; t += 1) {
      const idxL = i - tapsL[t];
      const idxR = i - tapsR[t];
      const w = Math.pow(decay, t + 1);
      if (idxL >= 0) accL += (buf.left[idxL] + revR[idxL] * 0.42) * w;
      if (idxR >= 0) accR += (buf.right[idxR] + revL[idxR] * 0.42) * w;
    }
    dampL += (accL * 0.45 - dampL) * 0.35;
    dampR += (accR * 0.45 - dampR) * 0.35;
    revL[i] = dampL;
    revR[i] = dampR;
  }

  for (let i = 0; i < buf.length; i += 1) {
    buf.left[i] = buf.left[i] * (1 - wetMix * 0.25) + revL[i] * wetMix;
    buf.right[i] = buf.right[i] * (1 - wetMix * 0.25) + revR[i] * wetMix;
  }
}

function applyPingPongDelay(buf: StereoBuffer, delaySec: number, feedback: number, wetMix: number): void {
  const delaySamples = Math.max(1, Math.floor(delaySec * buf.sampleRate));
  const delL = new Float32Array(buf.length);
  const delR = new Float32Array(buf.length);

  for (let i = 0; i < buf.length; i += 1) {
    const prev = i - delaySamples;
    if (prev >= 0) {
      delL[i] = buf.right[prev] * 0.65 + delR[prev] * feedback;
      delR[i] = buf.left[prev] * 0.65 + delL[prev] * feedback;
    }
  }
  for (let i = 0; i < buf.length; i += 1) {
    buf.left[i] += delL[i] * wetMix;
    buf.right[i] += delR[i] * wetMix;
  }
}

function applyLoFiTexture(buf: StereoBuffer, crackleGain = 0.045): void {
  const rng = createRng(90909);
  let lpL = 0;
  let lpR = 0;
  for (let i = 0; i < buf.length; i += 1) {
    // Warm analog roll-off
    lpL += (buf.left[i] - lpL) * 0.28;
    lpR += (buf.right[i] - lpR) * 0.28;
    // Gentle vinyl dust & occasional pop
    const r = rng();
    const pop = Math.abs(r) > 0.9965 ? r * 0.55 : r * 0.06;
    const hiss = rng() * 0.014;
    buf.left[i] = Math.tanh((lpL + (pop + hiss) * crackleGain) * 1.15);
    buf.right[i] = Math.tanh((lpR + (pop * 0.8 + hiss) * crackleGain) * 1.15);
  }
}

function applySidechainPump(buf: StereoBuffer, beatSec: number, depth = 0.55): void {
  for (let i = 0; i < buf.length; i += 1) {
    const t = i / buf.sampleRate;
    const beatFrac = (t % beatSec) / beatSec;
    // Duck immediately on beat downbeat, recover smoothly
    const duck = 1 - depth * Math.exp(-beatFrac * 6.5);
    buf.left[i] *= duck;
    buf.right[i] *= duck;
  }
}

function finalizeAndNormalize(buf: StereoBuffer, targetRms = 0.19): void {
  // Seamless loop boundary crossfade (first/last 60ms)
  const fadeSamples = Math.min(Math.floor(0.06 * buf.sampleRate), Math.floor(buf.length / 8));
  for (let i = 0; i < fadeSamples; i += 1) {
    const a = i / fadeSamples;
    buf.left[i] *= a;
    buf.right[i] *= a;
    const endIdx = buf.length - 1 - i;
    buf.left[endIdx] *= a;
    buf.right[endIdx] *= a;
  }

  let sumSq = 0;
  let peak = 0;
  for (let i = 0; i < buf.length; i += 1) {
    const l = buf.left[i];
    const r = buf.right[i];
    sumSq += l * l + r * r;
    const absMax = Math.max(Math.abs(l), Math.abs(r));
    if (absMax > peak) peak = absMax;
  }
  const rms = Math.sqrt(sumSq / Math.max(1, buf.length * 2));
  const gain = rms > 1e-5 ? Math.min(targetRms / rms, 0.88 / Math.max(0.01, peak)) : 1;

  for (let i = 0; i < buf.length; i += 1) {
    buf.left[i] = Math.tanh(buf.left[i] * gain * 1.05);
    buf.right[i] = Math.tanh(buf.right[i] * gain * 1.05);
  }
}

// ---------------------------------------------------------------------------
// 18 Dedicated Genre-Specific Composition Engines
// ---------------------------------------------------------------------------

/** 1. Product Launch Pulse — Crisp modern SaaS tech pluck + marimba + tight rim/snaps */
function synthProductPulse(): StereoBuffer {
  const bpm = 118;
  const beat = 60 / bpm;
  const bars = 4;
  const buf = createStereoBuffer(bars * 4 * beat);
  const chords = [
    [60, 64, 67, 71], // Cmaj7
    [57, 60, 64, 67], // Am7
    [53, 57, 60, 64], // Fmaj7
    [55, 59, 62, 67], // G6
  ];
  const roots = [36, 33, 41, 43];
  const marimbaPattern = [0, 2, 3, 1, 2, 3, 2, 0];

  for (let bar = 0; bar < bars; bar += 1) {
    const barStart = bar * 4 * beat;
    const chord = chords[bar];
    // Syncopated crisp synth plucks on 1, 2.5, 3.5
    for (const off of [0, 1.5, 2.5]) {
      chord.forEach((m, idx) =>
        addFilteredSynthNote(buf, barStart + off * beat, m, beat * 0.7, 0.16, {
          cutoffStart: 0.56,
          cutoffEnd: 0.12,
          pan: (idx - 1.5) * 0.22,
          wave: 'pulse',
        }),
      );
    }
    // Tight punchy bass on 1, 2.5, 3
    for (const off of [0, 1.5, 2, 3.5]) {
      addFilteredSynthNote(buf, barStart + off * beat, roots[bar], beat * 0.45, 0.34, {
        cutoffStart: 0.25,
        cutoffEnd: 0.08,
      });
    }
    // Bright marimba tech counter-melody
    for (let step = 0; step < 8; step += 1) {
      if (step === 3) continue;
      const note = chord[marimbaPattern[step] % chord.length] + 12;
      addMarimbaNote(buf, barStart + step * 0.5 * beat, note, 0.24, step % 2 === 0 ? -0.35 : 0.35, 0.85);
    }
    // Clean tech drums: tight kick + finger snaps + crisp 16th hi-hats
    addKick(buf, barStart, 0.48, 'tight');
    addKick(buf, barStart + 2.5 * beat, 0.4, 'tight');
    addSnareOrClap(buf, barStart + 1 * beat, 0.34, 'snap', 0.1);
    addSnareOrClap(buf, barStart + 3 * beat, 0.38, 'snap', -0.1);
    addSnareOrClap(buf, barStart + 1.75 * beat, 0.22, 'rim', 0.25);
    for (let s = 0; s < 8; s += 1) {
      addMetallicHat(buf, barStart + s * 0.5 * beat, s % 2 === 1 ? 0.15 : 0.09, s === 7, 0.2);
    }
  }
  applyPingPongDelay(buf, beat * 0.75, 0.25, 0.14);
  finalizeAndNormalize(buf, 0.2);
  return buf;
}

/** 2. Lo-Fi Creator Chill — Dusty Rhodes chords + swung boom-bap + vinyl crackle */
function synthLofiCreator(): StereoBuffer {
  const bpm = 82;
  const beat = 60 / bpm;
  const bars = 4;
  const buf = createStereoBuffer(bars * 4 * beat);
  const chords = [
    [53, 57, 60, 64, 67], // Fmaj9
    [52, 55, 59, 62, 67], // Em7(9)
    [50, 53, 57, 60, 64], // Dm9
    [48, 52, 55, 59, 62], // Cmaj9
  ];
  const roots = [41, 40, 38, 36];
  const melody = [72, 69, 67, 64, 67, 69, 64, 62];

  for (let bar = 0; bar < bars; bar += 1) {
    const barStart = bar * 4 * beat;
    // Lazy strummed Rhodes 9th chords
    chords[bar].forEach((m, idx) => {
      addRhodesNote(buf, barStart + idx * 0.025, m, beat * 3.8, 0.22, (idx - 2) * 0.22, 0.75, 2.4);
    });
    // Warm sub bass
    addUprightBassNote(buf, barStart, roots[bar], beat * 2.2, 0.34);
    addUprightBassNote(buf, barStart + 2.62 * beat, roots[bar] + 7, beat * 1.1, 0.24);
    // Sparse dreamy Rhodes melody notes
    addRhodesNote(buf, barStart + 1.62 * beat, melody[bar * 2], beat * 1.2, 0.18, -0.35, 1.1, 3.0);
    addRhodesNote(buf, barStart + 3.1 * beat, melody[bar * 2 + 1], beat * 0.9, 0.16, 0.35, 1.0, 3.0);
    // Swung boom-bap drums (62% swing)
    addKick(buf, barStart, 0.45, 'soft');
    addKick(buf, barStart + 2.62 * beat, 0.38, 'soft');
    addSnareOrClap(buf, barStart + 1.02 * beat, 0.3, 'brush', -0.05);
    addSnareOrClap(buf, barStart + 3.02 * beat, 0.32, 'brush', 0.05);
    for (let s = 0; s < 8; s += 1) {
      const swing = s % 2 === 1 ? 0.12 * beat : 0;
      addMetallicHat(buf, barStart + s * 0.5 * beat + swing, s % 2 === 0 ? 0.11 : 0.07, false, 0.25);
    }
  }
  applyHallReverb(buf, 0.24, 0.48);
  applyLoFiTexture(buf, 0.055);
  finalizeAndNormalize(buf, 0.19);
  return buf;
}

/** 3. Upbeat Pop Energy — Bouncy bright piano stabs + four-on-the-floor + disco hats */
function synthUpbeatPop(): StereoBuffer {
  const bpm = 124;
  const beat = 60 / bpm;
  const bars = 4;
  const buf = createStereoBuffer(bars * 4 * beat);
  const chords = [
    [55, 59, 62, 67], // G
    [62, 66, 69, 74], // D
    [52, 55, 59, 64], // Em
    [60, 64, 67, 72], // C
  ];
  const roots = [43, 38, 40, 36];
  const hook = [74, 76, 79, 76, 74, 71, 72, 74];

  for (let bar = 0; bar < bars; bar += 1) {
    const barStart = bar * 4 * beat;
    // Bouncy upbeat piano rhythm (1, 1.75, 2.5, 3.5)
    for (const off of [0, 0.75, 1.5, 2.5, 3.5]) {
      chords[bar].forEach((m, idx) =>
        addFeltPianoNote(buf, barStart + off * beat, m, beat * 0.55, 0.2, (idx - 1.5) * 0.2, 1.0),
      );
    }
    // Pumping octave pop bass
    for (let b = 0; b < 4; b += 1) {
      addFilteredSynthNote(buf, barStart + b * beat, roots[bar], beat * 0.45, 0.34, {
        cutoffStart: 0.42,
        cutoffEnd: 0.14,
      });
      addFilteredSynthNote(buf, barStart + (b + 0.5) * beat, roots[bar] + 12, beat * 0.4, 0.24, {
        cutoffStart: 0.52,
        cutoffEnd: 0.18,
      });
    }
    // Catchy bright pop hook
    addBellShimmer(buf, barStart + 0.5 * beat, hook[bar * 2], beat * 0.8, 0.2, 0.3, false);
    addBellShimmer(buf, barStart + 2.0 * beat, hook[bar * 2 + 1], beat * 0.9, 0.22, -0.3, false);
    // Four-on-the-floor kick + claps on 2 & 4 + offbeat open disco hats
    for (let b = 0; b < 4; b += 1) {
      addKick(buf, barStart + b * beat, 0.52, 'tight');
      addMetallicHat(buf, barStart + (b + 0.5) * beat, 0.2, true, 0.22);
    }
    addSnareOrClap(buf, barStart + 1 * beat, 0.36, 'clap', 0);
    addSnareOrClap(buf, barStart + 3 * beat, 0.38, 'clap', 0);
  }
  applyHallReverb(buf, 0.14, 0.42);
  finalizeAndNormalize(buf, 0.21);
  return buf;
}

/** 4. Cinematic Epic Rise — Bowed strings orchestra + brass fifths + booming Taiko drums */
function synthCinematicRise(): StereoBuffer {
  const bpm = 86;
  const beat = 60 / bpm;
  const bars = 4;
  const buf = createStereoBuffer(bars * 4 * beat);
  const chords = [
    [50, 57, 62, 65], // Dm
    [46, 53, 58, 62], // Bb
    [48, 55, 60, 64], // C
    [45, 52, 57, 61], // A (epic tension)
  ];
  const brass = [
    [38, 45],
    [34, 41],
    [36, 43],
    [33, 40],
  ];

  for (let bar = 0; bar < bars; bar += 1) {
    const barStart = bar * 4 * beat;
    const swellGain = 0.24 + bar * 0.055; // Builds tension across 4 bars!
    addBowedStringsChord(buf, barStart, chords[bar], beat * 4.15, swellGain, 0.55, 0.55 + bar * 0.12);
    addBrassStab(buf, barStart, brass[bar], beat * 3.5, 0.24 + bar * 0.04, true);

    // High dramatic string ostinato on bars 3–4
    if (bar >= 2) {
      for (let s = 0; s < 8; s += 1) {
        const note = chords[bar][2 + (s % 2)] + 12;
        addPizzicatoNote(buf, barStart + s * 0.5 * beat, note, 0.16, s % 2 === 0 ? -0.45 : 0.45);
      }
    }

    // Massive reverberant Taiko war drums (no dance kick/hats!)
    addTaikoImpact(buf, barStart, 0.62);
    addTaikoImpact(buf, barStart + 2.5 * beat, 0.46);
    if (bar === 3) {
      addTaikoImpact(buf, barStart + 3.25 * beat, 0.42);
      addTaikoImpact(buf, barStart + 3.5 * beat, 0.52);
      addTaikoImpact(buf, barStart + 3.75 * beat, 0.6);
    }
  }
  applyHallReverb(buf, 0.52, 0.66);
  finalizeAndNormalize(buf, 0.2);
  return buf;
}

/** 5. Corporate Clean Minimal — Wooden marimba + palm-muted acoustic plucks + gentle shaker */
function synthCorporateMinimal(): StereoBuffer {
  const bpm = 108;
  const beat = 60 / bpm;
  const bars = 4;
  const buf = createStereoBuffer(bars * 4 * beat);
  const chords = [
    [57, 60, 64, 67], // Am7
    [53, 57, 60, 64], // Fmaj7
    [60, 64, 67, 72], // C
    [55, 59, 62, 67], // G
  ];
  const roots = [45, 41, 48, 43];

  for (let bar = 0; bar < bars; bar += 1) {
    const barStart = bar * 4 * beat;
    // Clean rhythmic wooden marimba pattern (signature corporate explainer sound)
    const pattern = [0, 2, 1, 3, 2, 1, 3, 2];
    for (let s = 0; s < 8; s += 1) {
      const m = chords[bar][pattern[s] % chords[bar].length];
      addMarimbaNote(buf, barStart + s * 0.5 * beat, m, s % 2 === 0 ? 0.34 : 0.22, (s % 2 === 0 ? -0.25 : 0.25), 0.72);
    }
    // Muted acoustic guitar harmonic pulse
    addKarplusPluck(buf, barStart, chords[bar][0] - 12, beat * 1.4, 0.25, { brightness: 0.38, damping: 0.99, pan: -0.3 });
    addKarplusPluck(buf, barStart + 2 * beat, chords[bar][1] - 12, beat * 1.4, 0.22, { brightness: 0.38, damping: 0.99, pan: 0.3 });
    // Soft upright root bass
    addUprightBassNote(buf, barStart, roots[bar], beat * 1.8, 0.3);
    addUprightBassNote(buf, barStart + 2 * beat, roots[bar], beat * 1.8, 0.26);
    // Light tasteful percussion (soft kick + finger snaps + light shaker)
    addKick(buf, barStart, 0.34, 'soft');
    addKick(buf, barStart + 2 * beat, 0.3, 'soft');
    addSnareOrClap(buf, barStart + 1 * beat, 0.22, 'snap', 0.15);
    addSnareOrClap(buf, barStart + 3 * beat, 0.24, 'snap', -0.15);
    for (let s = 0; s < 8; s += 1) {
      addSnareOrClap(buf, barStart + s * 0.5 * beat, 0.08, 'brush', 0.35);
    }
  }
  applyHallReverb(buf, 0.16, 0.42);
  finalizeAndNormalize(buf, 0.18);
  return buf;
}

/** 6. Modern Trap / Hip-Hop — Gliding saturated 808s + 32nd triplet hi-hat rolls + dark bells */
function synthModernHipHop(): StereoBuffer {
  const bpm = 92;
  const beat = 60 / bpm;
  const bars = 4;
  const buf = createStereoBuffer(bars * 4 * beat);
  const bassNotes = [40, 40, 36, 38]; // E1, E1, C1, D1
  const bellMotif = [
    [64, 67, 71, 72],
    [64, 67, 71, 69],
    [60, 64, 67, 71],
    [62, 66, 69, 67],
  ];

  for (let bar = 0; bar < bars; bar += 1) {
    const barStart = bar * 4 * beat;
    const root = bassNotes[bar];
    const nextRoot = bassNotes[(bar + 1) % bars];
    // Heavy saturated gliding 808 pattern
    add808GlideNote(buf, barStart, root, root, beat * 1.4, 0.62, 2.2);
    add808GlideNote(buf, barStart + 1.75 * beat, root, root, beat * 0.9, 0.54, 2.1);
    add808GlideNote(buf, barStart + 3.25 * beat, nextRoot + 12, root, beat * 0.7, 0.48, 2.4);

    // Sparse haunting dark trap bell + felt piano motif
    const m = bellMotif[bar];
    addBellShimmer(buf, barStart, m[0], beat * 1.4, 0.2, -0.35, true);
    addBellShimmer(buf, barStart + 1.5 * beat, m[1], beat * 1.1, 0.18, 0.35, true);
    addFeltPianoNote(buf, barStart + 2.5 * beat, m[2], beat * 1.2, 0.2, -0.2, 0.5);
    addBellShimmer(buf, barStart + 3.5 * beat, m[3], beat * 0.9, 0.16, 0.4, false);

    // Half-time trap clap on beat 3 (half-time feel) + punchy kick
    addKick(buf, barStart, 0.55, 'deep');
    addKick(buf, barStart + 1.75 * beat, 0.45, 'deep');
    addSnareOrClap(buf, barStart + 2 * beat, 0.48, 'clap', 0);
    addSnareOrClap(buf, barStart + 2 * beat, 0.32, 'snare', 0);

    // Authentic trap hi-hats with rapid 32nd-note triplet rolls!
    for (let s = 0; s < 8; s += 1) {
      addMetallicHat(buf, barStart + s * 0.5 * beat, 0.17, false, 0.22);
    }
    // Signature trap roll on beat 1.5 and beat 3.5
    for (let r = 0; r < 4; r += 1) {
      addMetallicHat(buf, barStart + 1.5 * beat + r * (beat / 8), 0.15 - r * 0.015, false, -0.2 + r * 0.12);
    }
    for (let r = 0; r < 6; r += 1) {
      addMetallicHat(buf, barStart + 3.5 * beat + r * (beat / 12), 0.16, false, 0.25 - r * 0.08);
    }
  }
  applyHallReverb(buf, 0.16, 0.45);
  finalizeAndNormalize(buf, 0.21);
  return buf;
}

/** 7. Acoustic Morning Folk — Genuine Karplus-Strong strummed guitar + fingerpicked folk melody */
function synthAcousticMorning(): StereoBuffer {
  const bpm = 104;
  const beat = 60 / bpm;
  const bars = 4;
  const buf = createStereoBuffer(bars * 4 * beat);
  // Real open acoustic guitar chord voicings (D, A, Bm, G)
  const guitarChords = [
    [50, 57, 62, 66], // D
    [45, 52, 57, 61, 64], // A
    [47, 54, 59, 62, 66], // Bm
    [43, 50, 55, 59, 62, 67], // G
  ];
  const folkMelody = [
    [66, 69, 74, 73],
    [69, 64, 69, 71],
    [71, 74, 73, 69],
    [67, 71, 74, 69],
  ];

  for (let bar = 0; bar < bars; bar += 1) {
    const barStart = bar * 4 * beat;
    const chord = guitarChords[bar];
    // Authentic folk strumming pattern: Down (1), Down (2), Up (2.5), Up (3.5), Down (4)
    addGuitarStrum(buf, barStart, chord, beat * 1.4, 0.36, 'down', 0.62, -0.18);
    addGuitarStrum(buf, barStart + 1 * beat, chord, beat * 0.75, 0.28, 'down', 0.56, -0.15);
    addGuitarStrum(buf, barStart + 1.5 * beat, chord.slice(1), beat * 1.1, 0.24, 'up', 0.68, -0.1);
    addGuitarStrum(buf, barStart + 2.5 * beat, chord.slice(1), beat * 0.85, 0.25, 'up', 0.66, -0.1);
    addGuitarStrum(buf, barStart + 3 * beat, chord, beat * 1.0, 0.3, 'down', 0.58, -0.16);

    // Bright fingerpicked acoustic top melody on the right
    folkMelody[bar].forEach((m, idx) => {
      addKarplusPluck(buf, barStart + (idx + 0.5) * beat, m, beat * 1.1, 0.24, {
        brightness: 0.72,
        damping: 0.995,
        pan: 0.38,
        seed: 7100 + bar * 17 + idx,
      });
    });

    // Warm acoustic cajon thump & soft shaker
    addKick(buf, barStart, 0.38, 'cajon');
    addKick(buf, barStart + 2 * beat, 0.34, 'cajon');
    addSnareOrClap(buf, barStart + 1 * beat, 0.22, 'rim', 0.15);
    addSnareOrClap(buf, barStart + 3 * beat, 0.24, 'rim', -0.15);
    for (let s = 0; s < 8; s += 1) {
      addSnareOrClap(buf, barStart + s * 0.5 * beat, s % 2 === 0 ? 0.11 : 0.06, 'brush', 0.3);
    }
  }
  applyHallReverb(buf, 0.18, 0.44);
  finalizeAndNormalize(buf, 0.2);
  return buf;
}

/** 8. Desi Fusion Groove — Authentic Sitar (meend slides), Tanpura drone & real Tabla taal */
function synthDesiFusion(): StereoBuffer {
  const bpm = 108;
  const beat = 60 / bpm;
  const bars = 4;
  const buf = createStereoBuffer(bars * 4 * beat);
  const tonicMidi = 60; // C4 (Sa)

  // Continuous warm Tanpura drone in Sa-Pa
  addTanpuraDrone(buf, tonicMidi, 0.22);

  // Raga Bhupali (C D E G A C) expressive Sitar phrases with authentic meend slides
  const sitarPhrases: Array<Array<{ beatOff: number; midi: number; from: number; dur: number }>> = [
    [
      { beatOff: 0, midi: 64, from: 62, dur: 1.0 },
      { beatOff: 1, midi: 67, from: 64, dur: 1.0 },
      { beatOff: 2, midi: 69, from: 67, dur: 0.75 },
      { beatOff: 2.75, midi: 72, from: 69, dur: 1.25 },
    ],
    [
      { beatOff: 0, midi: 74, from: 72, dur: 1.0 },
      { beatOff: 1, midi: 72, from: 74, dur: 0.75 },
      { beatOff: 1.75, midi: 69, from: 72, dur: 1.0 },
      { beatOff: 2.75, midi: 67, from: 69, dur: 1.25 },
    ],
    [
      { beatOff: 0, midi: 64, from: 67, dur: 0.75 },
      { beatOff: 0.75, midi: 62, from: 64, dur: 0.75 },
      { beatOff: 1.5, midi: 60, from: 62, dur: 1.0 },
      { beatOff: 2.5, midi: 67, from: 60, dur: 1.5 },
    ],
    [
      { beatOff: 0, midi: 69, from: 67, dur: 0.75 },
      { beatOff: 0.75, midi: 67, from: 69, dur: 0.75 },
      { beatOff: 1.5, midi: 64, from: 67, dur: 1.0 },
      { beatOff: 2.5, midi: 60, from: 62, dur: 1.5 },
    ],
  ];

  // Authentic Keherwa 8-matra Tabla groove (Dha Ge Na Ti | Na Ka Dhi Na)
  const tablaPattern: Array<'dha' | 'ge' | 'na' | 'tin' | 'te'> = [
    'dha', 'ge', 'na', 'te', 'na', 'te', 'dha', 'na',
  ];

  for (let bar = 0; bar < bars; bar += 1) {
    const barStart = bar * 4 * beat;
    for (const note of sitarPhrases[bar]) {
      addSitarNote(buf, barStart + note.beatOff * beat, note.midi, note.from, note.dur * beat, 0.34, 0.14);
    }
    // Deep fusion root support on downbeats
    addUprightBassNote(buf, barStart, bar === 2 ? 43 : 36, beat * 2.0, 0.24);
    for (let s = 0; s < 8; s += 1) {
      addTablaHit(buf, barStart + s * 0.5 * beat, tablaPattern[s], tonicMidi, s === 0 || s === 6 ? 0.56 : 0.42);
    }
  }
  applyHallReverb(buf, 0.24, 0.5);
  finalizeAndNormalize(buf, 0.2);
  return buf;
}

/** 9. Ambient Focus Flow — Zero drums, ethereal floating pads + glass bell harmonics + wide delay */
function synthAmbientFocus(): StereoBuffer {
  const bpm = 68;
  const beat = 60 / bpm;
  const bars = 4;
  const buf = createStereoBuffer(bars * 4 * beat);
  const chords = [
    [51, 58, 63, 67], // Eb
    [48, 55, 60, 63], // Cm
    [56, 63, 68, 72], // Ab
    [58, 65, 70, 74], // Bb
  ];
  const shimmerNotes = [75, 79, 82, 79, 77, 75, 74, 70];

  for (let bar = 0; bar < bars; bar += 1) {
    const barStart = bar * 4 * beat;
    addBowedStringsChord(buf, barStart, chords[bar], beat * 4.3, 0.24, 0.9, 0.32);
    // Gentle floating crystalline glass-bell notes with wide stereo echo
    addBellShimmer(buf, barStart + 0.5 * beat, shimmerNotes[bar * 2], beat * 2.8, 0.18, -0.5, false);
    addBellShimmer(buf, barStart + 2.5 * beat, shimmerNotes[bar * 2 + 1], beat * 2.6, 0.16, 0.5, false);
  }
  applyPingPongDelay(buf, beat * 0.75, 0.45, 0.28);
  applyHallReverb(buf, 0.58, 0.72);
  finalizeAndNormalize(buf, 0.17);
  return buf;
}

/** 10. High-Hype Drive (Phonk / Gym Beast Mode) — Distorted 808 cowbell melody + slammed bass */
function synthHighHypeGym(): StereoBuffer {
  const bpm = 138;
  const beat = 60 / bpm;
  const bars = 4;
  const buf = createStereoBuffer(bars * 4 * beat);
  // Iconic dark minor phonk cowbell hook (F minor)
  const cowbellBars = [
    [65, 65, 68, 65, 72, 71, 68, 65],
    [65, 65, 68, 72, 75, 72, 68, 65],
    [63, 63, 67, 63, 70, 68, 67, 63],
    [61, 61, 65, 68, 72, 71, 68, 64],
  ];
  const bassRoots = [41, 41, 39, 37]; // F, F, Eb, Db

  for (let bar = 0; bar < bars; bar += 1) {
    const barStart = bar * 4 * beat;
    // Slammed overdriven phonk 808 bass
    add808GlideNote(buf, barStart, bassRoots[bar], bassRoots[bar], beat * 1.9, 0.65, 3.2);
    add808GlideNote(buf, barStart + 2 * beat, bassRoots[bar], bassRoots[bar], beat * 1.9, 0.62, 3.2);
    // Iconic distorted 808 cowbell melody
    for (let s = 0; s < 8; s += 1) {
      addPhonkCowbellNote(buf, barStart + s * 0.5 * beat, cowbellBars[bar][s], 0.34, s % 2 === 0 ? -0.18 : 0.18);
    }
    // Relentless driving gym kick + sharp clap + fast hats
    for (let b = 0; b < 4; b += 1) {
      addKick(buf, barStart + b * beat, 0.62, 'slammed');
    }
    addSnareOrClap(buf, barStart + 1 * beat, 0.44, 'clap', 0);
    addSnareOrClap(buf, barStart + 3 * beat, 0.46, 'clap', 0);
    for (let s = 0; s < 16; s += 1) {
      addMetallicHat(buf, barStart + s * 0.25 * beat, s % 2 === 0 ? 0.15 : 0.08, s === 14, 0.15);
    }
  }
  applySidechainPump(buf, beat, 0.38);
  finalizeAndNormalize(buf, 0.23);
  return buf;
}

/** 11. Luxury Fashion Lounge — Silky Deep House Rhodes + rubbery organ bass + sidechain pump */
function synthLuxuryLounge(): StereoBuffer {
  const bpm = 116;
  const beat = 60 / bpm;
  const bars = 4;
  const buf = createStereoBuffer(bars * 4 * beat);
  const chords = [
    [58, 61, 65, 68, 72], // Bbm9
    [56, 59, 63, 66, 70], // Abm9
    [54, 58, 61, 65, 68], // Gbmaj9
    [53, 57, 60, 64, 67], // F7/9
  ];
  const bassLine = [46, 46, 44, 42];

  for (let bar = 0; bar < bars; bar += 1) {
    const barStart = bar * 4 * beat;
    // Deep house syncopated Rhodes chord stabs (1, 1.75, 2.75)
    for (const off of [0, 0.75, 2.75]) {
      chords[bar].forEach((m, idx) =>
        addRhodesNote(buf, barStart + off * beat, m, beat * 1.4, 0.18, (idx - 2) * 0.28, 0.9, 4.0),
      );
    }
    // Rubbery FM house organ bass
    for (const off of [0, 0.75, 1.5, 2.25, 3.0, 3.5]) {
      const note = off === 3.5 ? bassLine[bar] + 7 : bassLine[bar];
      addFilteredSynthNote(buf, barStart + off * beat, note, beat * 0.42, 0.36, {
        cutoffStart: 0.32,
        cutoffEnd: 0.09,
        wave: 'pulse',
      });
    }
    // Smooth four-on-the-floor deep house drums
    for (let b = 0; b < 4; b += 1) {
      addKick(buf, barStart + b * beat, 0.5, 'deep');
      addMetallicHat(buf, barStart + (b + 0.5) * beat, 0.18, true, -0.22);
    }
    addSnareOrClap(buf, barStart + 1 * beat, 0.28, 'snap', 0.2);
    addSnareOrClap(buf, barStart + 3 * beat, 0.3, 'clap', -0.15);
  }
  applySidechainPump(buf, beat, 0.48);
  applyPingPongDelay(buf, beat * 0.75, 0.34, 0.22);
  applyHallReverb(buf, 0.24, 0.5);
  finalizeAndNormalize(buf, 0.2);
  return buf;
}

/** 12. Warm Podcast Underscore — Ultra-clean low-mid Rhodes + upright bass (stays out of voice range) */
function synthPodcastBed(): StereoBuffer {
  const bpm = 90;
  const beat = 60 / bpm;
  const bars = 4;
  const buf = createStereoBuffer(bars * 4 * beat);
  const chords = [
    [48, 52, 55, 59], // Low warm Cmaj7
    [45, 48, 52, 55], // Am7
    [41, 45, 48, 52], // Fmaj7
    [43, 47, 50, 55], // G6
  ];
  const roots = [36, 33, 41, 43];

  for (let bar = 0; bar < bars; bar += 1) {
    const barStart = bar * 4 * beat;
    chords[bar].forEach((m, idx) => {
      addRhodesNote(buf, barStart, m, beat * 3.8, 0.2, (idx - 1.5) * 0.25, 0.28, 1.5);
    });
    addUprightBassNote(buf, barStart, roots[bar], beat * 2.0, 0.36);
    addUprightBassNote(buf, barStart + 2 * beat, roots[bar] + 7, beat * 1.8, 0.28);
    // Gentle unobtrusive pulse
    addKick(buf, barStart, 0.26, 'soft');
    addKick(buf, barStart + 2.5 * beat, 0.2, 'soft');
    addSnareOrClap(buf, barStart + 1 * beat, 0.14, 'brush', -0.2);
    addSnareOrClap(buf, barStart + 3 * beat, 0.14, 'brush', 0.2);
  }
  applyHallReverb(buf, 0.22, 0.45);
  finalizeAndNormalize(buf, 0.16);
  return buf;
}

/** 13. Emotional Felt Piano — Heartfelt solo felt piano + warm cello swell, ZERO drums */
function synthEmotionalPiano(): StereoBuffer {
  const bpm = 72;
  const beat = 60 / bpm;
  const bars = 4;
  const buf = createStereoBuffer(bars * 4 * beat);
  // Classic emotional storytelling progression: F -> C/E -> Dm -> Bb
  const leftHand = [
    [41, 48, 53],
    [40, 48, 55],
    [38, 45, 50],
    [34, 46, 53],
  ];
  const rightMelody = [
    [65, 69, 72, 69],
    [67, 72, 76, 72],
    [69, 72, 74, 69],
    [65, 69, 70, 69],
  ];
  const celloNotes = [41, 40, 38, 34];

  for (let bar = 0; bar < bars; bar += 1) {
    const barStart = bar * 4 * beat;
    // Expressive broken left-hand piano arpeggio
    leftHand[bar].forEach((m, idx) => {
      addFeltPianoNote(buf, barStart + idx * 0.5 * beat, m, beat * 3.6, 0.3, -0.25 + idx * 0.08, 0.48);
    });
    // Tender lyrical right-hand melody with slight human rubato timing
    rightMelody[bar].forEach((m, idx) => {
      const rubato = idx === 2 ? 0.035 : idx === 3 ? 0.02 : 0;
      addFeltPianoNote(buf, barStart + idx * beat + rubato, m, beat * 2.1, 0.34, 0.22, 0.65);
    });
    // Warm emotional solo cello bed underneath
    addBowedStringsChord(buf, barStart, [celloNotes[bar], celloNotes[bar] + 12], beat * 4.2, 0.16, 0.8, 0.28);
  }
  applyHallReverb(buf, 0.46, 0.64);
  finalizeAndNormalize(buf, 0.18);
  return buf;
}

/** 14. Quirky Comedy & Skits — Staccato pizzicato strings + playful xylophone + woodblock pops */
function synthQuirkyComedy(): StereoBuffer {
  const bpm = 118;
  const beat = 60 / bpm;
  const bars = 4;
  const buf = createStereoBuffer(bars * 4 * beat);
  // Playful tiptoe bassline with cheeky chromatic walkup on bar 4
  const pizzBass = [
    [48, 55, 52, 55],
    [45, 52, 48, 52],
    [41, 48, 45, 48],
    [43, 44, 45, 47],
  ];
  const xylophone = [
    [72, 76, 79, 76, 74, 72],
    [69, 72, 76, 72, 71, 69],
    [65, 69, 72, 76, 74, 72],
    [71, 72, 74, 76, 79, 84],
  ];

  for (let bar = 0; bar < bars; bar += 1) {
    const barStart = bar * 4 * beat;
    // Bouncy staccato pizzicato cello/violin
    for (let b = 0; b < 4; b += 1) {
      addPizzicatoNote(buf, barStart + b * beat, pizzBass[bar][b], 0.42, -0.22);
      // Offbeat cheeky pizzicato chord chop
      addPizzicatoNote(buf, barStart + (b + 0.5) * beat, pizzBass[bar][b] + 12, 0.26, 0.28);
      addPizzicatoNote(buf, barStart + (b + 0.5) * beat, pizzBass[bar][b] + 16, 0.22, 0.35);
    }
    // Playful bouncing xylophone/marimba riffs
    const xNotes = xylophone[bar];
    const offsets = [0, 0.5, 1.0, 2.0, 2.5, 3.25];
    offsets.forEach((off, idx) => {
      addMarimbaNote(buf, barStart + off * beat, xNotes[idx], 0.3, idx % 2 === 0 ? 0.32 : -0.32, 1.1);
    });
    // Comedic woodblock & finger-snap rhythm (no heavy drums!)
    addWoodblock(buf, barStart + 0.5 * beat, true, 0.32, -0.35);
    addWoodblock(buf, barStart + 1.5 * beat, false, 0.28, 0.35);
    addSnareOrClap(buf, barStart + 1 * beat, 0.3, 'snap', 0.1);
    addSnareOrClap(buf, barStart + 3 * beat, 0.32, 'snap', -0.1);
    addWoodblock(buf, barStart + 3.75 * beat, true, 0.34, 0.2);
  }
  applyHallReverb(buf, 0.1, 0.34);
  finalizeAndNormalize(buf, 0.2);
  return buf;
}

/** 15. Dark Tension & Mystery — Eerie cello drone + sub heartbeat + stereo sonar pings */
function synthMysterySuspense(): StereoBuffer {
  const bpm = 76;
  const beat = 60 / bpm;
  const bars = 4;
  const buf = createStereoBuffer(bars * 4 * beat);
  // Unsettling C# minor / Phrygian tension clusters
  const drones = [
    [37, 44, 52], // C#m
    [37, 44, 53], // C# + D natural minor-second dissonance!
    [37, 43, 52], // Tritone tension
    [37, 44, 52],
  ];
  const sonarNotes = [73, 74, 79, 73];

  for (let bar = 0; bar < bars; bar += 1) {
    const barStart = bar * 4 * beat;
    // Ominous low bowed cello drone
    addBowedStringsChord(buf, barStart, drones[bar], beat * 4.4, 0.28, 0.9, 0.25);
    // Slow suspenseful lub-dub heartbeat every 2 beats
    addHeartbeatPulse(buf, barStart, 0.62);
    addHeartbeatPulse(buf, barStart + 2 * beat, 0.54);
    // Eerie metallic sonar / tension pings bouncing across stereo field
    addBellShimmer(buf, barStart + 1.5 * beat, sonarNotes[bar], beat * 2.6, 0.24, bar % 2 === 0 ? -0.65 : 0.65, true);
    if (bar === 1 || bar === 3) {
      addBellShimmer(buf, barStart + 3.25 * beat, sonarNotes[bar] + 12, beat * 1.8, 0.14, bar % 2 === 0 ? 0.55 : -0.55, true);
    }
  }
  applyPingPongDelay(buf, beat * 0.75, 0.52, 0.36);
  applyHallReverb(buf, 0.55, 0.7);
  finalizeAndNormalize(buf, 0.18);
  return buf;
}

/** 16. Swung Coffeehouse Jazz — Walking upright bass + brushed snare + warm jazz 9th chords */
function synthJazzCafe(): StereoBuffer {
  const bpm = 96;
  const beat = 60 / bpm;
  const bars = 4;
  const buf = createStereoBuffer(bars * 4 * beat);
  // Classic ii-V-I-vi jazz turnaround in Bb major (Cm9 -> F13 -> Bbmaj9 -> G7#5)
  const chords = [
    [60, 63, 67, 70, 74], // Cm9
    [57, 63, 65, 69, 74], // F13
    [58, 62, 65, 69, 72], // Bbmaj9
    [59, 63, 65, 67, 70], // G7alt
  ];
  // Authentic walking upright bassline (quarter notes leading chromatically into next chord)
  const walkingBass = [
    [36, 39, 43, 42], // C Eb G Gb -> F
    [41, 45, 48, 47], // F A C B -> Bb
    [46, 50, 53, 48], // Bb D F C -> G
    [43, 47, 50, 37], // G B D Db -> C
  ];
  const vibeFills = [77, 74, 72, 70, 74, 72, 69, 67];

  for (let bar = 0; bar < bars; bar += 1) {
    const barStart = bar * 4 * beat;
    // Walking upright double bass on every single quarter note
    for (let b = 0; b < 4; b += 1) {
      addUprightBassNote(buf, barStart + b * beat, walkingBass[bar][b], beat * 0.96, 0.44);
    }
    // Syncopated swung jazz Rhodes comping (1, 2.66)
    for (const off of [0, 2.66]) {
      chords[bar].forEach((m, idx) =>
        addRhodesNote(buf, barStart + off * beat + idx * 0.014, m, beat * 1.15, 0.18, -0.28 + idx * 0.12, 0.65, 2.2),
      );
    }
    // Warm vibraphone/marimba jazz accents
    addMarimbaNote(buf, barStart + 1.66 * beat, vibeFills[bar * 2], 0.2, 0.4, 0.5);
    addMarimbaNote(buf, barStart + 3.66 * beat, vibeFills[bar * 2 + 1], 0.18, 0.32, 0.5);

    // Classic jazz ride/brush triplet swing pattern (ding | ding-da | ding | ding-da)
    for (let b = 0; b < 4; b += 1) {
      addMetallicHat(buf, barStart + b * beat, 0.12, b % 2 === 1, 0.35);
      if (b === 1 || b === 3) {
        addMetallicHat(buf, barStart + (b + 0.66) * beat, 0.09, false, 0.35);
        addSnareOrClap(buf, barStart + b * beat, 0.26, 'brush', -0.2);
      }
    }
    addKick(buf, barStart, 0.22, 'soft');
  }
  applyHallReverb(buf, 0.24, 0.48);
  finalizeAndNormalize(buf, 0.19);
  return buf;
}

/** 17. Neon Retro Synthwave — Rolling 16th analog bass + gated 80s snare + soaring lead */
function synthCyberSynthwave(): StereoBuffer {
  const bpm = 116;
  const beat = 60 / bpm;
  const bars = 4;
  const buf = createStereoBuffer(bars * 4 * beat);
  const bassRoots = [33, 29, 36, 31]; // A1, F1, C2, G1
  const padChords = [
    [57, 60, 64, 69],
    [53, 57, 60, 65],
    [60, 64, 67, 72],
    [55, 59, 62, 67],
  ];
  const leadNotes = [
    [76, 79, 81, 76],
    [72, 76, 77, 72],
    [79, 76, 74, 72],
    [74, 76, 79, 74],
  ];

  for (let bar = 0; bar < bars; bar += 1) {
    const barStart = bar * 4 * beat;
    // Iconic 80s rolling 16th-note analog bass with sweeping resonant filter
    for (let s = 0; s < 16; s += 1) {
      const oct = s % 4 === 2 ? 12 : 0;
      const sweep = 0.2 + 0.38 * (0.5 + 0.5 * Math.sin(TWO_PI * (bar * 16 + s) / 32));
      addFilteredSynthNote(buf, barStart + s * 0.25 * beat, bassRoots[bar] + oct, beat * 0.23, 0.34, {
        cutoffStart: sweep + 0.18,
        cutoffEnd: 0.09,
        resonance: 0.55,
      });
    }
    // Wide 80s analog polysynth pad
    addBowedStringsChord(buf, barStart, padChords[bar], beat * 4.0, 0.16, 0.2, 0.72);
    // Soaring retro neon lead
    leadNotes[bar].forEach((m, idx) => {
      addFilteredSynthNote(buf, barStart + idx * beat, m, beat * 0.85, 0.22, {
        cutoffStart: 0.65,
        cutoffEnd: 0.22,
        resonance: 0.45,
        pan: idx % 2 === 0 ? -0.3 : 0.3,
        wave: 'pulse',
      });
    });
    // Punchy 80s kick + HUGE gated-reverb snare on 2 & 4
    for (let b = 0; b < 4; b += 1) {
      addKick(buf, barStart + b * beat, 0.52, 'tight');
    }
    addSnareOrClap(buf, barStart + 1 * beat, 0.5, 'gated80s', 0);
    addSnareOrClap(buf, barStart + 3 * beat, 0.52, 'gated80s', 0);
    for (let s = 0; s < 8; s += 1) {
      addMetallicHat(buf, barStart + s * 0.5 * beat, 0.14, s === 7, 0.2);
    }
  }
  applyPingPongDelay(buf, beat * 0.75, 0.38, 0.24);
  applyHallReverb(buf, 0.24, 0.52);
  finalizeAndNormalize(buf, 0.21);
  return buf;
}

/** 18. Funky Slap Bass & Horns — Syncopated slap bass + funky guitar chops + punchy horn stabs */
function synthFunkGroove(): StereoBuffer {
  const bpm = 114;
  const beat = 60 / bpm;
  const bars = 4;
  const buf = createStereoBuffer(bars * 4 * beat);
  // E Dorian funk groove (Em7 -> A9)
  const hornChords = [
    [64, 67, 71, 74], // Em7
    [62, 66, 69, 73], // A13/D
    [64, 67, 71, 74],
    [67, 71, 74, 78], // Gmaj7 turnaround
  ];
  const guitarChords = [
    [59, 62, 64, 67],
    [57, 61, 64, 67],
    [59, 62, 64, 67],
    [59, 62, 66, 69],
  ];

  for (let bar = 0; bar < bars; bar += 1) {
    const barStart = bar * 4 * beat;
    const isB = bar % 2 === 1;
    const root = isB ? 45 : 40; // A1 or E1
    // Signature syncopated slap-and-pop bassline
    addSlapBassNote(buf, barStart, root, beat * 0.45, 0.52, false);
    addSlapBassNote(buf, barStart + 0.75 * beat, root + 12, beat * 0.32, 0.46, true);
    addSlapBassNote(buf, barStart + 1.5 * beat, root + 7, beat * 0.4, 0.46, false);
    addSlapBassNote(buf, barStart + 2.25 * beat, root + 10, beat * 0.32, 0.44, true);
    addSlapBassNote(buf, barStart + 2.75 * beat, root + 12, beat * 0.35, 0.46, true);
    addSlapBassNote(buf, barStart + 3.5 * beat, root + 5, beat * 0.4, 0.44, false);

    // Tight rhythmic funk guitar 16th-note scratches & chops
    for (const off of [0.5, 1.25, 2.0, 2.5, 3.25]) {
      addGuitarStrum(buf, barStart + off * beat, guitarChords[bar], beat * 0.22, 0.28, 'up', 0.85, 0.32);
    }

    // Punchy funk brass horn stabs on beats 1 and 3.5!
    addBrassStab(buf, barStart, hornChords[bar], beat * 0.42, 0.34, false);
    addBrassStab(buf, barStart + 3.5 * beat, hornChords[bar], beat * 0.38, 0.32, false);

    // Crisp funk pocket drums
    addKick(buf, barStart, 0.52, 'tight');
    addKick(buf, barStart + 1.5 * beat, 0.4, 'tight');
    addKick(buf, barStart + 2.5 * beat, 0.46, 'tight');
    addSnareOrClap(buf, barStart + 1 * beat, 0.4, 'snare', -0.08);
    addSnareOrClap(buf, barStart + 1 * beat, 0.28, 'clap', 0.12);
    addSnareOrClap(buf, barStart + 3 * beat, 0.42, 'snare', -0.08);
    addSnareOrClap(buf, barStart + 3 * beat, 0.3, 'clap', 0.12);
    for (let s = 0; s < 16; s += 1) {
      addMetallicHat(buf, barStart + s * 0.25 * beat, s % 4 === 2 ? 0.18 : 0.09, s === 14, -0.22);
    }
  }
  applyHallReverb(buf, 0.12, 0.36);
  finalizeAndNormalize(buf, 0.21);
  return buf;
}

// ---------------------------------------------------------------------------
// Preset Registry & Public API
// ---------------------------------------------------------------------------

const SYNTH_ENGINES: Record<string, () => StereoBuffer> = {
  'product-pulse': synthProductPulse,
  'lofi-creator': synthLofiCreator,
  'upbeat-pop': synthUpbeatPop,
  'cinematic-rise': synthCinematicRise,
  'corporate-minimal': synthCorporateMinimal,
  'modern-hiphop': synthModernHipHop,
  'acoustic-morning': synthAcousticMorning,
  'desi-fusion': synthDesiFusion,
  'ambient-focus': synthAmbientFocus,
  'high-hype-gym': synthHighHypeGym,
  'luxury-lounge': synthLuxuryLounge,
  'podcast-bed': synthPodcastBed,
  'emotional-piano': synthEmotionalPiano,
  'quirky-comedy': synthQuirkyComedy,
  'mystery-suspense': synthMysterySuspense,
  'jazz-cafe': synthJazzCafe,
  'cyber-synthwave': synthCyberSynthwave,
  'funk-groove': synthFunkGroove,
};

export const SUPPORTED_MUSIC_PRESET_IDS = Object.keys(SYNTH_ENGINES);

export function getMusicPresetDataUrl(presetId: string): string | null {
  if (!presetId || presetId === 'none' || presetId === 'custom') return null;
  const cached = wavCache.get(presetId);
  if (cached) return cached;

  const engine = SYNTH_ENGINES[presetId] ?? SYNTH_ENGINES['product-pulse'];
  const stereo = engine();
  const dataUrl = encodeStereoWav(stereo);
  wavCache.set(presetId, dataUrl);
  return dataUrl;
}

export function clearMusicSynthCache(): void {
  wavCache.clear();
}
