import { describe, expect, it } from 'vitest';
import {
  areWatermarkPayloadsEqual,
  createWatermarkPayload,
  embedImageDctWatermark,
  extractImageDctWatermark,
} from '../index';

function buildSyntheticPhotoRgba(width: number, height: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4);
  let seed = 0x98765432;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const grain = ((seed >>> 24) / 255 - 0.5) * 14;
      // Mix darkroom obsidian area (left third), smooth gradient (middle), and textured photo (right)
      const isDarkPanel = x < width / 3;
      const baseR = isDarkPanel
        ? 14
        : 40 + (x / width) * 160 + Math.sin(x * 0.08) * 28 + Math.cos(y * 0.06) * 22;
      const baseG = isDarkPanel
        ? 16
        : 35 + (y / height) * 150 + Math.cos((x + y) * 0.05) * 24;
      const baseB = isDarkPanel ? 22 : 50 + ((width - x) / width) * 130 + grain;

      const idx = (y * width + x) * 4;
      rgba[idx] = Math.max(0, Math.min(255, Math.round(baseR + grain)));
      rgba[idx + 1] = Math.max(0, Math.min(255, Math.round(baseG + grain)));
      rgba[idx + 2] = Math.max(0, Math.min(255, Math.round(baseB + grain)));
      rgba[idx + 3] = 255;
    }
  }
  return rgba;
}

function computePsnr(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  let sumSq = 0;
  let count = 0;
  for (let i = 0; i < a.length; i += 4) {
    for (let c = 0; c < 3; c += 1) {
      const diff = a[i + c] - b[i + c];
      sumSq += diff * diff;
      count += 1;
    }
  }
  const mse = sumSq / Math.max(1, count);
  if (mse <= 1e-9) return 100;
  return 10 * Math.log10((255 * 255) / mse);
}

describe('imageDctWatermark 8x8 DCT mid-frequency engine', () => {
  const width = 384;
  const height = 256;
  const payload = createWatermarkPayload('photo', 'b7e4', Date.UTC(2026, 11, 13, 10, 0, 0));

  it('embeds imperceptibly (PSNR >= 40 dB) and recovers exact payload cleanly', () => {
    const original = buildSyntheticPhotoRgba(width, height);
    const watermarked = new Uint8ClampedArray(original);

    const stats = embedImageDctWatermark(watermarked, width, height, payload);
    expect(stats.embeddedBlocks).toBe((width / 8) * (height / 8));
    expect(stats.skippedTransparentBlocks).toBe(0);

    const psnr = computePsnr(original, watermarked);
    expect(psnr).toBeGreaterThanOrEqual(40);

    const extracted = extractImageDctWatermark(watermarked, width, height);
    expect(extracted.payload).not.toBeNull();
    expect(areWatermarkPayloadsEqual(extracted.payload, payload)).toBe(true);
    expect(extracted.confidence).toBeGreaterThanOrEqual(70);
  });

  it('survives lossy quantization noise, brightness/contrast shifts, and right-bottom cropping', () => {
    const watermarked = buildSyntheticPhotoRgba(width, height);
    embedImageDctWatermark(watermarked, width, height, payload);

    // Attack 1: Simulate lossy re-compression quantization + additive noise (+/- 4 levels)
    const noisy = new Uint8ClampedArray(watermarked.length);
    let seed = 0x55aa33cc;
    for (let i = 0; i < watermarked.length; i += 4) {
      for (let c = 0; c < 3; c += 1) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const noise = ((seed >>> 24) % 9) - 4;
        const shifted = watermarked[i + c] * 1.1 + 12 + noise;
        noisy[i + c] = Math.max(0, Math.min(255, Math.round(shifted)));
      }
      noisy[i + 3] = 255;
    }
    const noisyRes = extractImageDctWatermark(noisy, width, height);
    expect(areWatermarkPayloadsEqual(noisyRes.payload, payload)).toBe(true);

    // Attack 2: Crop 30% off the right & bottom edges
    const cropW = 264;
    const cropH = 176;
    const cropped = new Uint8ClampedArray(cropW * cropH * 4);
    for (let y = 0; y < cropH; y += 1) {
      const srcStart = y * width * 4;
      const dstStart = y * cropW * 4;
      cropped.set(watermarked.subarray(srcStart, srcStart + cropW * 4), dstStart);
    }
    const cropRes = extractImageDctWatermark(cropped, cropW, cropH);
    expect(areWatermarkPayloadsEqual(cropRes.payload, payload)).toBe(true);
  });

  it('preserves transparent & anti-aliased cutout edges bit-for-bit while watermarking opaque subject', () => {
    const rgba = buildSyntheticPhotoRgba(width, height);
    // Make outer border transparent (alpha = 0) and a ring semi-transparent (alpha = 128)
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const idx = (y * width + x) * 4;
        if (x < 40 || x >= width - 40 || y < 32 || y >= height - 32) {
          rgba[idx] = 0;
          rgba[idx + 1] = 0;
          rgba[idx + 2] = 0;
          rgba[idx + 3] = 0;
        } else if (x < 48 || x >= width - 48) {
          rgba[idx + 3] = 128;
        }
      }
    }

    const before = new Uint8ClampedArray(rgba);
    const stickerPayload = createWatermarkPayload('sticker', '91d2', Date.UTC(2026, 11, 13, 10, 5, 0));
    const stats = embedImageDctWatermark(rgba, width, height, stickerPayload);
    expect(stats.skippedTransparentBlocks).toBeGreaterThan(0);
    expect(stats.embeddedBlocks).toBeGreaterThan(200);

    // Verify zero modification on all transparent / semi-transparent pixels
    for (let i = 0; i < rgba.length; i += 4) {
      if (before[i + 3] < 240) {
        expect(rgba[i]).toBe(before[i]);
        expect(rgba[i + 1]).toBe(before[i + 1]);
        expect(rgba[i + 2]).toBe(before[i + 2]);
        expect(rgba[i + 3]).toBe(before[i + 3]);
      }
    }

    const extracted = extractImageDctWatermark(rgba, width, height);
    expect(areWatermarkPayloadsEqual(extracted.payload, stickerPayload)).toBe(true);
  });

  it('returns null for unwatermarked images', () => {
    const clean = buildSyntheticPhotoRgba(width, height);
    const extracted = extractImageDctWatermark(clean, width, height);
    expect(extracted.payload).toBeNull();
  });
});
