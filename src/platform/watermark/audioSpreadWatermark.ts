import {
  bitsToPacket,
  decodeWatermarkPacket,
  encodeWatermarkPacket,
  packetToBits,
  WATERMARK_PACKET_BITS,
} from './watermarkPayload';
import type { WatermarkPayload } from './watermarkTypes';

const FRAME_SAMPLES = 2048;
const SLOTS_PER_FRAME = 4;
const FRAMES_PER_PACKET = WATERMARK_PACKET_BITS / SLOTS_PER_FRAME; // 88 / 4 = 22 (~1.02s @ 44.1kHz)
const MIN_ACTIVE_RMS = 0.0015;
const MAX_ANALYZE_FRAMES = 900; // ~41 seconds cap for fast verification

/**
 * Four disjoint mid-frequency tone quartets in 1.8 kHz - 4.2 kHz (well preserved by
 * 128/192/320 kbps MP3 & AAC psychoacoustic codecs). Each quartet uses second-order
 * differential scoring: D = (M0 - M1) - (M2 - M3), which cancels linear spectral tilt.
 */
const SLOT_FREQUENCIES_HZ: readonly (readonly [number, number, number, number])[] = [
  [1800, 1890, 1980, 2070],
  [2500, 2590, 2680, 2770],
  [3200, 3290, 3380, 3470],
  [3900, 3990, 4080, 4170],
];

interface ToneTable {
  cos: Float32Array;
  sin: Float32Array;
  wCos: Float32Array;
  wSin: Float32Array;
}

interface SampleRateCacheEntry {
  window: Float32Array;
  windowSum: number;
  slots: readonly (readonly [ToneTable, ToneTable, ToneTable, ToneTable])[];
}

const sampleRateCache = new Map<number, SampleRateCacheEntry>();

function getToneTables(sampleRate: number): SampleRateCacheEntry {
  const sr = Math.max(8000, Math.round(sampleRate));
  const cached = sampleRateCache.get(sr);
  if (cached) return cached;

  const win = new Float32Array(FRAME_SAMPLES);
  let winSum = 0;
  for (let n = 0; n < FRAME_SAMPLES; n += 1) {
    const w = 0.5 * (1 - Math.cos((2 * Math.PI * n) / FRAME_SAMPLES));
    win[n] = w;
    winSum += w;
  }

  const slots = SLOT_FREQUENCIES_HZ.map((quartet) => {
    const tables = quartet.map((freqHz): ToneTable => {
      const cos = new Float32Array(FRAME_SAMPLES);
      const sin = new Float32Array(FRAME_SAMPLES);
      const wCos = new Float32Array(FRAME_SAMPLES);
      const wSin = new Float32Array(FRAME_SAMPLES);
      const omega = (2 * Math.PI * freqHz) / sr;
      for (let n = 0; n < FRAME_SAMPLES; n += 1) {
        const c = Math.cos(omega * n);
        const s = Math.sin(omega * n);
        cos[n] = c;
        sin[n] = s;
        wCos[n] = win[n] * c;
        wSin[n] = win[n] * s;
      }
      return { cos, sin, wCos, wSin };
    });
    return tables as unknown as readonly [ToneTable, ToneTable, ToneTable, ToneTable];
  });

  const entry: SampleRateCacheEntry = {
    window: win,
    windowSum: winSum,
    slots,
  };
  sampleRateCache.set(sr, entry);
  return entry;
}

function measureToneComplex(
  samples: Float32Array,
  offset: number,
  table: ToneTable,
  invNorm: number,
): { mag: number; cosPhase: number; sinPhase: number } {
  let re = 0;
  let im = 0;
  const { wCos, wSin } = table;
  for (let n = 0; n < FRAME_SAMPLES; n += 1) {
    const s = samples[offset + n];
    re += s * wCos[n];
    im -= s * wSin[n];
  }
  re *= invNorm;
  im *= invNorm;
  const mag = Math.hypot(re, im);
  if (mag > 1e-7) {
    return { mag, cosPhase: re / mag, sinPhase: im / mag };
  }
  return { mag: 0, cosPhase: 1, sinPhase: 0 };
}

export interface AudioWatermarkEmbedStats {
  watermarkedFrames: number;
  skippedSilentFrames: number;
}

/**
 * Embeds an inaudible, MP3/AAC-resilient spread-spectrum watermark into floating-point
 * PCM audio channels (mutates channel buffers in place; pass cloned Float32Arrays if non-destructive).
 *
 * Uses Hann-windowed coherent tone micro-reinforcement across 4 slope-cancelling frequency
 * quartets per 2048-sample frame, skipped automatically on silent frames so silence stays dead quiet.
 */
export function embedAudioSpreadWatermark(
  channels: readonly Float32Array[],
  sampleRate: number,
  payload: WatermarkPayload,
): AudioWatermarkEmbedStats {
  if (channels.length === 0 || channels[0].length < FRAME_SAMPLES) {
    return { watermarkedFrames: 0, skippedSilentFrames: 0 };
  }

  const length = channels[0].length;
  const totalFrames = Math.floor(length / FRAME_SAMPLES);
  const bits = packetToBits(encodeWatermarkPacket(payload));
  const tables = getToneTables(sampleRate);
  const invNorm = 2 / tables.windowSum;
  const frameDelta = new Float32Array(FRAME_SAMPLES);
  const monoRef = new Float32Array(FRAME_SAMPLES);

  let watermarkedFrames = 0;
  let skippedSilentFrames = 0;

  for (let frameIdx = 0; frameIdx < totalFrames; frameIdx += 1) {
    const offset = frameIdx * FRAME_SAMPLES;

    // Measure mono mixdown reference so stereo downmix stays 100% phase-coherent
    let sumSq = 0;
    const invCh = 1 / channels.length;
    for (let n = 0; n < FRAME_SAMPLES; n += 1) {
      let sample = 0;
      for (let ch = 0; ch < channels.length; ch += 1) {
        sample += channels[ch][offset + n];
      }
      sample *= invCh;
      monoRef[n] = sample;
      sumSq += sample * sample;
    }

    const rms = Math.sqrt(sumSq / FRAME_SAMPLES);
    if (rms < MIN_ACTIVE_RMS) {
      skippedSilentFrames += 1;
      continue;
    }

    frameDelta.fill(0);
    let modified = false;
    const framePhase = frameIdx % FRAMES_PER_PACKET;
    // Psychoacoustically masked target margin (-31 dB to -40 dB below local signal RMS)
    const targetMargin = Math.max(0.0014, Math.min(0.0075, 0.028 * rms));

    for (let slot = 0; slot < SLOTS_PER_FRAME; slot += 1) {
      const bitIdx = framePhase * SLOTS_PER_FRAME + slot;
      const targetSign = bits[bitIdx] === 1 ? 1 : -1;
      const quartet = tables.slots[slot];

      const t0 = measureToneComplex(monoRef, 0, quartet[0], invNorm);
      const t1 = measureToneComplex(monoRef, 0, quartet[1], invNorm);
      const t2 = measureToneComplex(monoRef, 0, quartet[2], invNorm);
      const t3 = measureToneComplex(monoRef, 0, quartet[3], invNorm);

      const diff = t0.mag - t1.mag - (t2.mag - t3.mag);
      const signedDiff = targetSign * diff;
      if (signedDiff >= targetMargin) continue;

      // Boost the two positive-contributing tones coherently in phase with existing energy
      const boost = Math.min(0.011, (targetMargin - signedDiff) / 1.45);
      const idxA = targetSign > 0 ? 0 : 1;
      const idxB = targetSign > 0 ? 3 : 2;
      const toneA = idxA === 0 ? t0 : t1;
      const toneB = idxB === 3 ? t3 : t2;
      const tabA = quartet[idxA];
      const tabB = quartet[idxB];

      for (let n = 0; n < FRAME_SAMPLES; n += 1) {
        const sigA = tabA.wCos[n] * toneA.cosPhase - tabA.wSin[n] * toneA.sinPhase;
        const sigB = tabB.wCos[n] * toneB.cosPhase - tabB.wSin[n] * toneB.sinPhase;
        frameDelta[n] += boost * (sigA + sigB);
      }
      modified = true;
    }

    if (modified) {
      for (let ch = 0; ch < channels.length; ch += 1) {
        const buf = channels[ch];
        for (let n = 0; n < FRAME_SAMPLES; n += 1) {
          const v = buf[offset + n] + frameDelta[n];
          buf[offset + n] = v > 1 ? 1 : v < -1 ? -1 : v;
        }
      }
    }

    watermarkedFrames += 1;
  }

  return { watermarkedFrames, skippedSilentFrames };
}

/**
 * Helper to create a watermarked AudioBuffer-like channel set without mutating source AudioBuffer.
 */
export function cloneAndWatermarkAudioChannels(
  buffer: {
    numberOfChannels: number;
    sampleRate: number;
    length: number;
    getChannelData(channel: number): Float32Array;
  },
  payload: WatermarkPayload,
): {
  channels: Float32Array[];
  stats: AudioWatermarkEmbedStats;
} {
  const chCount = Math.max(1, buffer.numberOfChannels);
  const channels: Float32Array[] = [];
  for (let ch = 0; ch < chCount; ch += 1) {
    channels.push(new Float32Array(buffer.getChannelData(ch)));
  }
  const stats = embedAudioSpreadWatermark(channels, buffer.sampleRate, payload);
  return { channels, stats };
}

export interface AudioWatermarkExtractResult {
  payload: WatermarkPayload | null;
  confidence: number;
  sampledFrames: number;
}

function tryDecodeAtSubframeShift(
  mono: Float32Array,
  sampleRate: number,
  sampleShift: number,
): AudioWatermarkExtractResult {
  const usableSamples = mono.length - sampleShift;
  const totalFrames = Math.min(MAX_ANALYZE_FRAMES, Math.floor(usableSamples / FRAME_SAMPLES));
  if (totalFrames < FRAMES_PER_PACKET) {
    return { payload: null, confidence: 0, sampledFrames: 0 };
  }

  const tables = getToneTables(sampleRate);
  const invNorm = 2 / tables.windowSum;

  // Precompute normalized slot scores per frame once for this shift
  const frameScores = new Float32Array(totalFrames * SLOTS_PER_FRAME);
  const frameActive = new Uint8Array(totalFrames);
  let activeCount = 0;

  for (let frameIdx = 0; frameIdx < totalFrames; frameIdx += 1) {
    const offset = sampleShift + frameIdx * FRAME_SAMPLES;
    let sumSq = 0;
    for (let n = 0; n < FRAME_SAMPLES; n += 1) {
      const s = mono[offset + n];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / FRAME_SAMPLES);
    if (rms < MIN_ACTIVE_RMS) continue;

    frameActive[frameIdx] = 1;
    activeCount += 1;

    const base = frameIdx * SLOTS_PER_FRAME;
    for (let slot = 0; slot < SLOTS_PER_FRAME; slot += 1) {
      const quartet = tables.slots[slot];
      const m0 = measureToneComplex(mono, offset, quartet[0], invNorm).mag;
      const m1 = measureToneComplex(mono, offset, quartet[1], invNorm).mag;
      const m2 = measureToneComplex(mono, offset, quartet[2], invNorm).mag;
      const m3 = measureToneComplex(mono, offset, quartet[3], invNorm).mag;
      const denom = m0 + m1 + m2 + m3 + 0.0005;
      frameScores[base + slot] = (m0 - m1 - (m2 - m3)) / denom;
    }
  }

  if (activeCount < FRAMES_PER_PACKET) {
    return { payload: null, confidence: 0, sampledFrames: activeCount };
  }

  const bitVotes = new Float64Array(WATERMARK_PACKET_BITS);
  const bitCounts = new Uint32Array(WATERMARK_PACKET_BITS);
  const bits = new Uint8Array(WATERMARK_PACKET_BITS);

  // Check cyclic frame alignments (phase 0 first, then 1..21 for trimmed/delayed audio)
  for (let phase = 0; phase < FRAMES_PER_PACKET; phase += 1) {
    bitVotes.fill(0);
    bitCounts.fill(0);

    for (let frameIdx = 0; frameIdx < totalFrames; frameIdx += 1) {
      if (!frameActive[frameIdx]) continue;
      const aligned = (frameIdx - phase + FRAMES_PER_PACKET * 1024) % FRAMES_PER_PACKET;
      const scoreBase = frameIdx * SLOTS_PER_FRAME;
      const bitBase = aligned * SLOTS_PER_FRAME;
      for (let slot = 0; slot < SLOTS_PER_FRAME; slot += 1) {
        bitVotes[bitBase + slot] += frameScores[scoreBase + slot];
        bitCounts[bitBase + slot] += 1;
      }
    }

    let missing = false;
    let strengthSum = 0;
    for (let b = 0; b < WATERMARK_PACKET_BITS; b += 1) {
      if (bitCounts[b] === 0) {
        missing = true;
        break;
      }
      const avg = bitVotes[b] / bitCounts[b];
      bits[b] = avg >= 0 ? 1 : 0;
      strengthSum += Math.abs(avg);
    }
    if (missing) continue;

    const decoded = decodeWatermarkPacket(bitsToPacket(bits));
    if (decoded) {
      const meanStrength = strengthSum / WATERMARK_PACKET_BITS;
      const confidence = Math.max(58, Math.min(100, Math.round(50 + meanStrength * 140)));
      return {
        payload: decoded,
        confidence,
        sampledFrames: activeCount,
      };
    }
  }

  return { payload: null, confidence: 0, sampledFrames: activeCount };
}

/**
 * Extracts and validates the frequency-domain audio watermark.
 * Automatically searches sub-frame sample offsets and cyclic 22-frame phase alignments
 * to survive MP3/AAC encoder padding delays and arbitrary start trimming.
 */
export function extractAudioSpreadWatermark(
  channels: readonly Float32Array[],
  sampleRate: number,
): AudioWatermarkExtractResult {
  if (channels.length === 0 || channels[0].length < FRAME_SAMPLES * FRAMES_PER_PACKET) {
    return { payload: null, confidence: 0, sampledFrames: 0 };
  }

  const maxSamples = Math.min(
    channels[0].length,
    (MAX_ANALYZE_FRAMES + 2) * FRAME_SAMPLES,
  );
  const mono = new Float32Array(maxSamples);
  const invCh = 1 / channels.length;
  for (let n = 0; n < maxSamples; n += 1) {
    let sum = 0;
    for (let ch = 0; ch < channels.length; ch += 1) {
      sum += channels[ch][n];
    }
    mono[n] = sum * invCh;
  }

  // Test zero shift first (exact hit for WAV), then 256-sample steps to catch MP3/AAC delay
  const shifts = [0, 1024, 512, 1536, 256, 768, 1280, 1792];
  let maxSampled = 0;

  for (const shift of shifts) {
    const res = tryDecodeAtSubframeShift(mono, sampleRate, shift);
    if (res.sampledFrames > maxSampled) maxSampled = res.sampledFrames;
    if (res.payload) return res;
  }

  return { payload: null, confidence: 0, sampledFrames: maxSampled };
}
