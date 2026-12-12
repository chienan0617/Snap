import { describe, expect, it } from 'vitest';
import { NORMALIZE_MAX_GAIN } from '../constants/audioConfig';
import { computeNormalizeGain, computeWaveformPeaks } from '../engine/peaksCalculator';
import type { AudioBufferLike } from '../types/audio.types';

function createFakeBuffer(channels: Float32Array[], sampleRate = 44100): AudioBufferLike {
  const length = channels[0]?.length ?? 0;
  return {
    sampleRate,
    length,
    duration: length / sampleRate,
    numberOfChannels: channels.length,
    getChannelData: (ch: number) => channels[ch],
  };
}

describe('peaksCalculator', () => {
  it('computes stereo sine wave min/max peaks and peakAmplitude accurately', () => {
    const sampleRate = 1000;
    const samples = new Float32Array(1000);
    for (let i = 0; i < samples.length; i += 1) {
      samples[i] = 0.5 * Math.sin((2 * Math.PI * 10 * i) / sampleRate);
    }
    const right = new Float32Array(samples.length);
    for (let i = 0; i < right.length; i += 1) {
      right[i] = -0.75 * Math.sin((2 * Math.PI * 10 * i) / sampleRate);
    }

    const { peaks, peakAmplitude } = computeWaveformPeaks(
      createFakeBuffer([samples, right], sampleRate),
      10,
    );

    expect(peaks.peaksPerSecond).toBe(10);
    expect(peaks.minPeaks.length).toBe(10);
    expect(peaks.maxPeaks.length).toBe(10);
    expect(peaks.durationMs).toBe(1000);
    expect(peakAmplitude).toBeCloseTo(0.75, 2);
    expect(peaks.maxPeaks[0]).toBeCloseTo(0.75, 2);
    expect(peaks.minPeaks[0]).toBeCloseTo(-0.75, 2);
  });

  it('handles empty AudioBuffer safely without throwing or NaN', () => {
    const { peaks, peakAmplitude } = computeWaveformPeaks(
      createFakeBuffer([new Float32Array(0)], 44100),
      100,
    );
    expect(peaks.minPeaks.length).toBe(0);
    expect(peaks.maxPeaks.length).toBe(0);
    expect(peaks.durationMs).toBe(0);
    expect(peakAmplitude).toBe(0);
  });

  it('returns safe 1.0 normalize gain for silence (EC-07) and caps boost at +24 dB', () => {
    expect(computeNormalizeGain(0)).toBe(1.0);
    expect(computeNormalizeGain(0.0005)).toBe(1.0);
    expect(computeNormalizeGain(Number.NaN)).toBe(1.0);

    // Very quiet signal (0.002) should cap at NORMALIZE_MAX_GAIN (15.85)
    expect(computeNormalizeGain(0.002)).toBe(NORMALIZE_MAX_GAIN);

    // Normal peak 0.5 normalized to -1 dBFS (~0.89125) -> ~1.7825
    const expected = Math.pow(10, -1 / 20) / 0.5;
    expect(computeNormalizeGain(0.5)).toBeCloseTo(expected, 4);
  });
});
