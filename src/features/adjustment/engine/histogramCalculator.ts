import type { HistogramData } from '../types/adjustment.types';

/**
 * Single linear pass O(N) RGBA -> 256-bin R/G/B/Rec.709 Luma histogram calculator.
 * Skips fully transparent pixels (a === 0) and computes shadow/highlight clipping ratios.
 */
export function computeHistogram(rgbaPixels: Uint8ClampedArray): HistogramData {
  const r = new Uint32Array(256);
  const g = new Uint32Array(256);
  const b = new Uint32Array(256);
  const luma = new Uint32Array(256);

  let validCount = 0;
  let clippedLow = 0;
  let clippedHigh = 0;

  for (let i = 0; i + 3 < rgbaPixels.length; i += 4) {
    const alpha = rgbaPixels[i + 3];
    if (alpha === 0) continue;

    const rv = rgbaPixels[i];
    const gv = rgbaPixels[i + 1];
    const bv = rgbaPixels[i + 2];
    const lv = Math.min(255, Math.max(0, Math.round(0.2126 * rv + 0.7152 * gv + 0.0722 * bv)));

    r[rv] += 1;
    g[gv] += 1;
    b[bv] += 1;
    luma[lv] += 1;

    validCount += 1;
    if (lv <= 2) clippedLow += 1;
    if (lv >= 253) clippedHigh += 1;
  }

  if (validCount === 0) {
    return {
      r,
      g,
      b,
      luma,
      maxCount: 1,
      clippedLowRatio: 0,
      clippedHighRatio: 0,
    };
  }

  // Prefer interior bins [1..254] for maxCount so extreme pure-black/pure-white spikes
  // do not flatten the readable midtone distribution; fall back to full range if needed.
  let interiorMax = 0;
  for (let bin = 1; bin <= 254; bin += 1) {
    if (r[bin] > interiorMax) interiorMax = r[bin];
    if (g[bin] > interiorMax) interiorMax = g[bin];
    if (b[bin] > interiorMax) interiorMax = b[bin];
    if (luma[bin] > interiorMax) interiorMax = luma[bin];
  }

  let fullMax = interiorMax;
  if (fullMax === 0) {
    for (const bin of [0, 255]) {
      if (r[bin] > fullMax) fullMax = r[bin];
      if (g[bin] > fullMax) fullMax = g[bin];
      if (b[bin] > fullMax) fullMax = b[bin];
      if (luma[bin] > fullMax) fullMax = luma[bin];
    }
  }

  return {
    r,
    g,
    b,
    luma,
    maxCount: Math.max(1, fullMax),
    clippedLowRatio: clippedLow / validCount,
    clippedHighRatio: clippedHigh / validCount,
  };
}
