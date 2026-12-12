import {
  NORMALIZE_MAX_GAIN,
  NORMALIZE_SILENCE_FLOOR,
  NORMALIZE_TARGET_DBFS,
  PEAKS_PER_SECOND_DESKTOP,
} from '../constants/audioConfig';
import type { AudioBufferLike, WaveformPeaks } from '../types/audio.types';

/**
 * Computes multi-channel min/max waveform peaks and global max absolute amplitude
 * without retaining or duplicating raw PCM buffers.
 */
export function computeWaveformPeaks(
  buffer: AudioBufferLike,
  peaksPerSecond: number = PEAKS_PER_SECOND_DESKTOP,
): { peaks: WaveformPeaks; peakAmplitude: number } {
  const safeRate =
    Number.isFinite(peaksPerSecond) && peaksPerSecond > 0
      ? Math.round(peaksPerSecond)
      : PEAKS_PER_SECOND_DESKTOP;

  const totalSamples = Math.max(0, Math.floor(buffer.length));
  const channelCount = Math.max(0, Math.floor(buffer.numberOfChannels));
  const sampleRate = buffer.sampleRate > 0 ? buffer.sampleRate : 44100;

  if (totalSamples === 0 || channelCount === 0) {
    return {
      peaks: {
        peaksPerSecond: safeRate,
        minPeaks: new Float32Array(0),
        maxPeaks: new Float32Array(0),
        durationMs: 0,
      },
      peakAmplitude: 0,
    };
  }

  const samplesPerPeak = Math.max(1, Math.floor(sampleRate / safeRate));
  const peakCount = Math.max(1, Math.ceil(totalSamples / samplesPerPeak));
  const minPeaks = new Float32Array(peakCount);
  const maxPeaks = new Float32Array(peakCount);

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < channelCount; ch += 1) {
    channels.push(buffer.getChannelData(ch));
  }

  let globalPeak = 0;

  for (let bucket = 0; bucket < peakCount; bucket += 1) {
    const startSample = bucket * samplesPerPeak;
    const endSample = Math.min(totalSamples, startSample + samplesPerPeak);

    let bucketMin = 1;
    let bucketMax = -1;
    let sawSample = false;

    for (let ch = 0; ch < channelCount; ch += 1) {
      const data = channels[ch];
      for (let i = startSample; i < endSample; i += 1) {
        const raw = data[i];
        const sample = Number.isFinite(raw) ? raw : 0;
        if (sample < bucketMin) bucketMin = sample;
        if (sample > bucketMax) bucketMax = sample;
        const abs = sample < 0 ? -sample : sample;
        if (abs > globalPeak) globalPeak = abs;
        sawSample = true;
      }
    }

    if (sawSample) {
      minPeaks[bucket] = Math.max(-1, Math.min(1, bucketMin));
      maxPeaks[bucket] = Math.max(-1, Math.min(1, bucketMax));
    } else {
      minPeaks[bucket] = 0;
      maxPeaks[bucket] = 0;
    }
  }

  const durationMs = Math.round((totalSamples / sampleRate) * 1000);

  return {
    peaks: {
      peaksPerSecond: safeRate,
      minPeaks,
      maxPeaks,
      durationMs,
    },
    peakAmplitude: Math.min(1, globalPeak),
  };
}

/**
 * Computes linear gain required to bring `peakAmplitude` to `targetDbFs` (default -1 dBFS).
 * Returns 1.0 safely for silence (< 0.001) or invalid inputs, and caps boost at +24 dB (15.85x).
 */
export function computeNormalizeGain(
  peakAmplitude: number,
  targetDbFs: number = NORMALIZE_TARGET_DBFS,
): number {
  if (!Number.isFinite(peakAmplitude) || peakAmplitude < NORMALIZE_SILENCE_FLOOR) {
    return 1.0;
  }
  const safeTargetDb = Number.isFinite(targetDbFs) ? targetDbFs : NORMALIZE_TARGET_DBFS;
  const targetLinear = Math.pow(10, safeTargetDb / 20);
  const rawGain = targetLinear / peakAmplitude;
  if (!Number.isFinite(rawGain) || rawGain <= 0) {
    return 1.0;
  }
  return Math.min(NORMALIZE_MAX_GAIN, rawGain);
}
