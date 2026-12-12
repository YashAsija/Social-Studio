export interface WaveformData {
  peaks: number[];
  durationSec: number;
  sampleRate: number;
}

const MAX_CACHE_ENTRIES = 48;
const waveformCache = new Map<string, WaveformData>();

function makeCacheKey(audioUrl: string, barCount: number): string {
  const len = audioUrl.length;
  const head = audioUrl.slice(0, 64);
  const mid = len > 256 ? audioUrl.slice(Math.floor(len / 2), Math.floor(len / 2) + 32) : '';
  const tail = len > 64 ? audioUrl.slice(-48) : '';
  return `${barCount}:${len}:${head}:${mid}:${tail}`;
}

function cacheSet(key: string, data: WaveformData) {
  if (waveformCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = waveformCache.keys().next().value;
    if (oldest) waveformCache.delete(oldest);
  }
  waveformCache.set(key, data);
}

function decodeBase64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/\s+/g, '');
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(clean, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const binary = atob(clean);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function normalizePeaks(raw: number[]): number[] {
  if (raw.length === 0) return [];
  let maxVal = 0;
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] > maxVal) maxVal = raw[i];
  }
  if (maxVal <= 1e-6) {
    return raw.map(() => 0.1);
  }
  return raw.map((v) => {
    const norm = Math.pow(v / maxVal, 0.82);
    return Number(Math.min(1, Math.max(0.08, norm)).toFixed(3));
  });
}

/**
 * Zero-latency PCM WAV peak extractor supporting 8-bit, 16-bit PCM, and 32-bit float WAV
 * across mono/stereo with arbitrary chunk layouts. Works in both browser and Node.js.
 */
export function extractWavPeaksFromBytes(
  bytes: Uint8Array,
  barCount = 96,
): WaveformData | null {
  if (bytes.byteLength < 44) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  const ascii = (offset: number, len: number) => {
    let s = '';
    for (let i = 0; i < len && offset + i < bytes.byteLength; i++) {
      s += String.fromCharCode(bytes[offset + i]);
    }
    return s;
  };

  if (ascii(0, 4) !== 'RIFF' || ascii(8, 4) !== 'WAVE') {
    return null;
  }

  let audioFormat = 1;
  let numChannels = 1;
  let sampleRate = 24000;
  let bitsPerSample = 16;
  let dataOffset = -1;
  let dataSize = 0;

  let offset = 12;
  while (offset + 8 <= bytes.byteLength) {
    const chunkId = ascii(offset, 4);
    const chunkSize = view.getUint32(offset + 4, true);
    const bodyStart = offset + 8;

    if (chunkId === 'fmt ' && bodyStart + 16 <= bytes.byteLength) {
      audioFormat = view.getUint16(bodyStart, true);
      numChannels = Math.max(1, view.getUint16(bodyStart + 2, true));
      sampleRate = Math.max(8000, view.getUint32(bodyStart + 4, true));
      bitsPerSample = view.getUint16(bodyStart + 14, true);
    } else if (chunkId === 'data') {
      dataOffset = bodyStart;
      dataSize = Math.min(chunkSize, bytes.byteLength - bodyStart);
      break;
    }

    offset = bodyStart + chunkSize + (chunkSize % 2);
  }

  if (dataOffset < 0 || dataSize <= 0) return null;
  if (audioFormat !== 1 && audioFormat !== 3) return null;

  const bytesPerSample = Math.max(1, Math.floor(bitsPerSample / 8));
  const frameSize = bytesPerSample * numChannels;
  const totalFrames = Math.floor(dataSize / frameSize);
  if (totalFrames <= 0) return null;

  const safeBars = Math.max(12, Math.min(256, Math.round(barCount)));
  const framesPerBar = Math.max(1, Math.floor(totalFrames / safeBars));
  const stride = Math.max(1, Math.floor(framesPerBar / 64));
  const rawPeaks: number[] = new Array(safeBars).fill(0);

  for (let b = 0; b < safeBars; b++) {
    const startFrame = Math.floor((b / safeBars) * totalFrames);
    const endFrame = Math.min(totalFrames, Math.floor(((b + 1) / safeBars) * totalFrames));
    let sumSq = 0;
    let peak = 0;
    let count = 0;

    for (let f = startFrame; f < endFrame; f += stride) {
      const frameByteOffset = dataOffset + f * frameSize;
      let sampleSum = 0;
      for (let ch = 0; ch < numChannels; ch++) {
        const sOffset = frameByteOffset + ch * bytesPerSample;
        if (sOffset + bytesPerSample > bytes.byteLength) continue;
        let sample = 0;
        if (audioFormat === 3 && bitsPerSample === 32) {
          sample = view.getFloat32(sOffset, true);
        } else if (bitsPerSample === 16) {
          sample = view.getInt16(sOffset, true) / 32768;
        } else if (bitsPerSample === 8) {
          sample = (bytes[sOffset] - 128) / 128;
        }
        sampleSum += Math.abs(sample);
      }
      const amp = sampleSum / numChannels;
      sumSq += amp * amp;
      if (amp > peak) peak = amp;
      count += 1;
    }

    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    rawPeaks[b] = rms * 0.65 + peak * 0.35;
  }

  return {
    peaks: normalizePeaks(rawPeaks),
    durationSec: Number((totalFrames / sampleRate).toFixed(2)),
    sampleRate,
  };
}

export function extractWavPeaksFromDataUrl(
  dataUrl: string,
  barCount = 96,
): WaveformData | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:audio\/(?:x-)?wav(?:;[^,]*)?;base64,([\s\S]+)$/i);
  if (!match) return null;
  try {
    const bytes = decodeBase64ToBytes(match[1]);
    return extractWavPeaksFromBytes(bytes, barCount);
  } catch {
    return null;
  }
}

export function extractPeaksFromAudioBuffer(
  audioBuffer: AudioBuffer,
  barCount = 96,
): WaveformData {
  const safeBars = Math.max(12, Math.min(256, Math.round(barCount)));
  const channelCount = Math.max(1, audioBuffer.numberOfChannels);
  const channels: Float32Array[] = [];
  for (let c = 0; c < channelCount; c++) {
    channels.push(audioBuffer.getChannelData(c));
  }
  const totalSamples = audioBuffer.length;
  const samplesPerBar = Math.max(1, Math.floor(totalSamples / safeBars));
  const stride = Math.max(1, Math.floor(samplesPerBar / 64));
  const rawPeaks: number[] = new Array(safeBars).fill(0);

  for (let b = 0; b < safeBars; b++) {
    const start = Math.floor((b / safeBars) * totalSamples);
    const end = Math.min(totalSamples, Math.floor(((b + 1) / safeBars) * totalSamples));
    let sumSq = 0;
    let peak = 0;
    let count = 0;
    for (let i = start; i < end; i += stride) {
      let amp = 0;
      for (let c = 0; c < channelCount; c++) {
        amp += Math.abs(channels[c][i] || 0);
      }
      amp /= channelCount;
      sumSq += amp * amp;
      if (amp > peak) peak = amp;
      count += 1;
    }
    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    rawPeaks[b] = rms * 0.65 + peak * 0.35;
  }

  return {
    peaks: normalizePeaks(rawPeaks),
    durationSec: Number(audioBuffer.duration.toFixed(2)),
    sampleRate: audioBuffer.sampleRate,
  };
}

function buildFallbackWaveform(seedStr: string, barCount = 96): WaveformData {
  let seed = 2166136261;
  for (let i = 0; i < Math.min(120, seedStr.length); i++) {
    seed ^= seedStr.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  const peaks: number[] = [];
  for (let i = 0; i < barCount; i++) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    const rand = (Math.abs(seed) % 1000) / 1000;
    const contour = 0.55 + 0.35 * Math.sin((i / barCount) * Math.PI * 3.5);
    peaks.push(Number(Math.min(0.95, Math.max(0.12, rand * 0.55 + contour * 0.45)).toFixed(3)));
  }
  return { peaks, durationSec: 0, sampleRate: 44100 };
}

/**
 * Extracts normalized waveform bar amplitudes from any WAV or compressed audio URL
 * (MP3, M4A, OGG, WebM, WAV data URLs) with fast-path PCM WAV decoding and caching.
 */
export async function extractAudioWaveform(
  audioUrl: string,
  barCount = 96,
): Promise<WaveformData> {
  const key = makeCacheKey(audioUrl, barCount);
  const cached = waveformCache.get(key);
  if (cached) return cached;

  // Fast path: instant PCM WAV parsing (zero AudioContext overhead)
  const wavFast = extractWavPeaksFromDataUrl(audioUrl, barCount);
  if (wavFast) {
    cacheSet(key, wavFast);
    return wavFast;
  }

  // Browser Web Audio API decode for MP3/M4A/OGG/WebM/HTTPS audio
  if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      let ctx: AudioContext | null = null;
      try {
        const resp = await fetch(audioUrl);
        const arrayBuf = await resp.arrayBuffer();
        ctx = new AudioCtx();
        const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
        const result = extractPeaksFromAudioBuffer(decoded, barCount);
        cacheSet(key, result);
        return result;
      } catch {
        // fall through to deterministic fallback
      } finally {
        if (ctx) {
          await ctx.close().catch(() => undefined);
        }
      }
    }
  }

  return buildFallbackWaveform(audioUrl, barCount);
}

export function formatTimeMMSS(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}
