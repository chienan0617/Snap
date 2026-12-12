import { describe, expect, it } from 'vitest';
import { computeHistogram } from '../engine/histogramCalculator';

describe('computeHistogram', () => {
  it('computes pure black image with 100% shadow clipping', () => {
    const pixels = new Uint8ClampedArray([
      0, 0, 0, 255,
      0, 0, 0, 255,
      0, 0, 0, 255,
      0, 0, 0, 255,
    ]);
    const hist = computeHistogram(pixels);
    expect(hist.luma[0]).toBe(4);
    expect(hist.r[0]).toBe(4);
    expect(hist.g[0]).toBe(4);
    expect(hist.b[0]).toBe(4);
    expect(hist.maxCount).toBe(4);
    expect(hist.clippedLowRatio).toBe(1);
    expect(hist.clippedHighRatio).toBe(0);
  });

  it('computes pure white image with 100% highlight clipping', () => {
    const pixels = new Uint8ClampedArray([
      255, 255, 255, 255,
      255, 255, 255, 255,
    ]);
    const hist = computeHistogram(pixels);
    expect(hist.luma[255]).toBe(2);
    expect(hist.maxCount).toBe(2);
    expect(hist.clippedLowRatio).toBe(0);
    expect(hist.clippedHighRatio).toBe(1);
  });

  it('computes pure red pixels with accurate Rec.709 luminance', () => {
    const pixels = new Uint8ClampedArray([
      255, 0, 0, 255,
      255, 0, 0, 255,
      255, 0, 0, 255,
    ]);
    const hist = computeHistogram(pixels);
    const expectedLuma = Math.round(0.2126 * 255); // 54
    expect(hist.r[255]).toBe(3);
    expect(hist.g[0]).toBe(3);
    expect(hist.b[0]).toBe(3);
    expect(hist.luma[expectedLuma]).toBe(3);
    expect(hist.clippedLowRatio).toBe(0);
    expect(hist.clippedHighRatio).toBe(0);
  });

  it('skips fully transparent pixels and guards against division by zero on empty arrays', () => {
    const empty = computeHistogram(new Uint8ClampedArray(0));
    expect(empty.maxCount).toBe(1);
    expect(empty.clippedLowRatio).toBe(0);
    expect(empty.clippedHighRatio).toBe(0);

    const transparent = computeHistogram(
      new Uint8ClampedArray([
        255, 255, 255, 0,
        0, 0, 0, 0,
      ]),
    );
    expect(transparent.maxCount).toBe(1);
    expect(transparent.luma[0]).toBe(0);
    expect(transparent.luma[255]).toBe(0);
  });

  it('normalizes maxCount from interior bins [1..254] so extreme borders do not flatten midtones', () => {
    const pixels = new Uint8ClampedArray([
      0, 0, 0, 255,
      0, 0, 0, 255,
      0, 0, 0, 255,
      0, 0, 0, 255,
      128, 128, 128, 255,
      128, 128, 128, 255,
    ]);
    const hist = computeHistogram(pixels);
    expect(hist.maxCount).toBe(2);
    expect(hist.clippedLowRatio).toBeCloseTo(4 / 6, 4);
  });
});
