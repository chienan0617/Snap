import { BUILTIN_BGM_CATALOG } from '../constants/videoConfig';

const SAMPLE_RATE = 22_050;
const CHANNELS = 1;

function encodeMonoFloatToWavBuffer(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const bytesPerSample = 2;
  const dataBytes = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, CHANNELS, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * CHANNELS * bytesPerSample, true);
  view.setUint16(32, CHANNELS * bytesPerSample, true);
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return buffer;
}

function deterministicNoise(index: number): number {
  const x = Math.sin(index * 12.9898 + 4.1414) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

function synthPresetSamples(presetId: string, durationMs: number): Float32Array {
  const totalSamples = Math.max(1, Math.round((durationMs / 1000) * SAMPLE_RATE));
  const out = new Float32Array(totalSamples);
  const durationSec = durationMs / 1000;

  if (presetId === 'sfx-shutter') {
    for (let i = 0; i < totalSamples; i += 1) {
      const t = i / SAMPLE_RATE;
      const click1 = Math.exp(-t * 95) * deterministicNoise(i) * 0.72;
      const click2 =
        t > 0.085 ? Math.exp(-(t - 0.085) * 110) * deterministicNoise(i + 999) * 0.55 : 0;
      const mech = Math.exp(-t * 45) * Math.sin(2 * Math.PI * 1240 * t) * 0.2;
      out[i] = Math.max(-0.95, Math.min(0.95, click1 + click2 + mech));
    }
    return out;
  }

  if (presetId === 'sfx-whoosh') {
    for (let i = 0; i < totalSamples; i += 1) {
      const t = i / SAMPLE_RATE;
      const norm = t / durationSec;
      const env = Math.sin(Math.PI * norm);
      const sweepFreq = 180 + Math.sin(Math.PI * norm) * 620;
      const air = deterministicNoise(i) * 0.32 * env * env;
      const body = Math.sin(2 * Math.PI * sweepFreq * t) * 0.25 * env;
      out[i] = (air + body) * 0.85;
    }
    return out;
  }

  if (presetId === 'sfx-chime') {
    for (let i = 0; i < totalSamples; i += 1) {
      const t = i / SAMPLE_RATE;
      const env1 = Math.exp(-t * 5.2);
      const env2 = t > 0.14 ? Math.exp(-(t - 0.14) * 4.4) : 0;
      const n1 = Math.sin(2 * Math.PI * 880 * t) * 0.42 * env1;
      const n2 = t > 0.14 ? Math.sin(2 * Math.PI * 1318.5 * (t - 0.14)) * 0.44 * env2 : 0;
      out[i] = n1 + n2;
    }
    return out;
  }

  if (presetId === 'sfx-sub-boom') {
    for (let i = 0; i < totalSamples; i += 1) {
      const t = i / SAMPLE_RATE;
      const freq = 115 * Math.exp(-t * 3.8) + 38;
      const env = Math.min(1, t * 40) * Math.exp(-t * 2.6);
      const punch = Math.exp(-t * 38) * deterministicNoise(i) * 0.25;
      out[i] = Math.sin(2 * Math.PI * freq * t) * 0.72 * env + punch;
    }
    return out;
  }

  if (presetId === 'bgm-midnight-pulse') {
    const chords = [
      [130.81, 196.0, 246.94, 293.66],
      [110.0, 164.81, 220.0, 261.63],
      [146.83, 220.0, 261.63, 329.63],
      [123.47, 185.0, 246.94, 293.66],
    ];
    for (let i = 0; i < totalSamples; i += 1) {
      const t = i / SAMPLE_RATE;
      const fade = Math.min(1, t / 0.25) * Math.min(1, (durationSec - t) / 0.35);
      const bar = Math.floor(t / 2.5) % chords.length;
      const beatFrac = (t * 2) % 1;
      const kick = Math.exp(-beatFrac * 18) * Math.sin(2 * Math.PI * (75 * Math.exp(-beatFrac * 8) + 42) * beatFrac) * 0.4;
      let pad = 0;
      for (const freq of chords[bar]) {
        pad += Math.sin(2 * Math.PI * freq * t) * 0.08;
      }
      out[i] = (kick + pad * (0.7 + 0.3 * Math.sin(2 * Math.PI * 0.5 * t))) * fade;
    }
    return out;
  }

  if (presetId === 'bgm-warm-keys') {
    const progression = [
      [261.63, 329.63, 392.0, 493.88],
      [220.0, 261.63, 329.63, 392.0],
      [174.61, 220.0, 261.63, 329.63],
      [196.0, 246.94, 293.66, 392.0],
    ];
    for (let i = 0; i < totalSamples; i += 1) {
      const t = i / SAMPLE_RATE;
      const fade = Math.min(1, t / 0.2) * Math.min(1, (durationSec - t) / 0.4);
      const chordIdx = Math.floor(t / 3.0) % progression.length;
      const localT = t % 3.0;
      const env = Math.min(1, localT * 28) * Math.exp(-localT * 1.15);
      let chord = 0;
      for (const f of progression[chordIdx]) {
        chord += (Math.sin(2 * Math.PI * f * t) + 0.25 * Math.sin(2 * Math.PI * f * 2 * t)) * 0.085;
      }
      out[i] = chord * env * fade;
    }
    return out;
  }

  // Default: bgm-obsidian-pad (warm ambient drone + subtle shimmer)
  const notes = [146.83, 220.0, 261.63, 329.63, 440.0];
  for (let i = 0; i < totalSamples; i += 1) {
    const t = i / SAMPLE_RATE;
    const fade = Math.min(1, t / 0.6) * Math.min(1, (durationSec - t) / 0.8);
    let sum = 0;
    for (let n = 0; n < notes.length; n += 1) {
      const lfo = 0.65 + 0.35 * Math.sin(2 * Math.PI * (0.14 + n * 0.05) * t);
      sum += Math.sin(2 * Math.PI * notes[n] * t) * 0.075 * lfo;
    }
    out[i] = sum * fade;
  }
  return out;
}

/**
 * Generates an offline, royalty-free WAV Blob for any entry in `BUILTIN_BGM_CATALOG`.
 */
export function generateBuiltinAudioWavBlob(presetId: string): Blob {
  const item = BUILTIN_BGM_CATALOG.find((b) => b.id === presetId) ?? BUILTIN_BGM_CATALOG[0];
  const samples = synthPresetSamples(item.id, item.durationMs);
  const wavBuffer = encodeMonoFloatToWavBuffer(samples, SAMPLE_RATE);
  return new Blob([wavBuffer], { type: 'audio/wav' });
}

/**
 * Generates a named WAV File ready to be imported into OPFS via `importAudioFile`.
 */
export function generateBuiltinAudioWavFile(presetId: string): File {
  const item = BUILTIN_BGM_CATALOG.find((b) => b.id === presetId) ?? BUILTIN_BGM_CATALOG[0];
  const blob = generateBuiltinAudioWavBlob(item.id);
  return new File([blob], `${item.title}.wav`, { type: 'audio/wav' });
}
