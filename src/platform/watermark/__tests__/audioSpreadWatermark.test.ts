import { describe, expect, it } from 'vitest';
import {
  areWatermarkPayloadsEqual,
  createWatermarkPayload,
  embedAudioSpreadWatermark,
  extractAudioSpreadWatermark,
} from '../index';

function buildSyntheticStereoAudio(sampleRate: number, durationSec: number): [Float32Array, Float32Array] {
  const length = Math.floor(sampleRate * durationSec);
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  let seed = 0x2468ace0;

  // Leave first 0.25s completely silent to verify silence-skipping guardrail
  const silentSamples = Math.floor(sampleRate * 0.25);
  for (let n = silentSamples; n < length; n += 1) {
    const t = n / sampleRate;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = ((seed >>> 24) / 255 - 0.5) * 0.04;
    const base =
      0.28 * Math.sin(2 * Math.PI * 220 * t) +
      0.18 * Math.sin(2 * Math.PI * 440 * t) +
      0.12 * Math.sin(2 * Math.PI * 880 * t) +
      0.06 * Math.sin(2 * Math.PI * 1760 * t) +
      0.04 * Math.sin(2 * Math.PI * 3100 * t);
    left[n] = Math.max(-0.95, Math.min(0.95, base + noise));
    right[n] = Math.max(-0.95, Math.min(0.95, base * 0.96 - noise * 0.8));
  }
  return [left, right];
}

function computeSnrDb(orig: Float32Array, modified: Float32Array): number {
  let sigPower = 0;
  let errPower = 0;
  for (let i = 0; i < orig.length; i += 1) {
    sigPower += orig[i] * orig[i];
    const d = modified[i] - orig[i];
    errPower += d * d;
  }
  if (errPower <= 1e-12) return 120;
  return 10 * Math.log10(sigPower / errPower);
}

describe('audioSpreadWatermark mid-frequency acoustic engine', () => {
  const sampleRate = 44100;
  const payload = createWatermarkPayload('audio', 'f40c', Date.UTC(2026, 11, 13, 10, 15, 0));

  it('embeds inaudibly (SNR >= 28 dB), keeps silence untouched, and decodes cleanly', () => {
    const [origL, origR] = buildSyntheticStereoAudio(sampleRate, 4.5);
    const wmL = new Float32Array(origL);
    const wmR = new Float32Array(origR);

    const stats = embedAudioSpreadWatermark([wmL, wmR], sampleRate, payload);
    expect(stats.watermarkedFrames).toBeGreaterThan(60);
    expect(stats.skippedSilentFrames).toBeGreaterThanOrEqual(4);

    // Verify silence intro stays strictly zero (no hum/clicks in quiet passages)
    for (let i = 0; i < 8192; i += 1) {
      expect(wmL[i]).toBe(0);
      expect(wmR[i]).toBe(0);
    }

    const snrDb = computeSnrDb(origL, wmL);
    expect(snrDb).toBeGreaterThanOrEqual(28);

    const extracted = extractAudioSpreadWatermark([wmL, wmR], sampleRate);
    expect(extracted.payload).not.toBeNull();
    expect(areWatermarkPayloadsEqual(extracted.payload, payload)).toBe(true);
    expect(extracted.confidence).toBeGreaterThanOrEqual(60);
  });

  it('survives MP3/AAC encoder padding delay (+1105 samples), mono downmix, gain scaling, and 16-bit quantization', () => {
    const [wmL, wmR] = buildSyntheticStereoAudio(sampleRate, 5.0);
    embedAudioSpreadWatermark([wmL, wmR], sampleRate, payload);

    // Simulate MP3/AAC encoder leading delay (1105 samples) + mono mix + 0.5x gain + 16-bit quantization
    const delaySamples = 1105;
    const delayedMono = new Float32Array(delaySamples + wmL.length);
    for (let i = 0; i < wmL.length; i += 1) {
      const mono = 0.25 * (wmL[i] + wmR[i]);
      const q16 = Math.round(mono * 32767) / 32767;
      delayedMono[delaySamples + i] = q16;
    }

    const extracted = extractAudioSpreadWatermark([delayedMono], sampleRate);
    expect(extracted.payload).not.toBeNull();
    expect(areWatermarkPayloadsEqual(extracted.payload, payload)).toBe(true);
  });

  it('returns null for unwatermarked audio', () => {
    const [cleanL, cleanR] = buildSyntheticStereoAudio(sampleRate, 4.0);
    const extracted = extractAudioSpreadWatermark([cleanL, cleanR], sampleRate);
    expect(extracted.payload).toBeNull();
  });
});
