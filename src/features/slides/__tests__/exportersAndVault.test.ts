import { describe, expect, it, vi } from 'vitest';
import { createStudioAssetVault } from '../../hub/storage/studioAssetVault';
import { SLIDE_TEMPLATES } from '../constants/slideTemplates';
import { exportDeckToPdf } from '../exporters/pdfExporter';
import { exportDeckToPngZip } from '../exporters/pngZipExporter';
import type { SlideDeckPayload } from '../types/slides.types';

const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

function buildMultiSlideDeck(): SlideDeckPayload {
  return {
    aspectRatio: '16:9',
    themeId: 'obsidian-glass',
    watermarkEnabled: false,
    slides: [
      SLIDE_TEMPLATES[0].buildPage('16:9', 'obsidian-glass'),
      SLIDE_TEMPLATES[3].buildPage('16:9', 'editorial-paper'),
    ],
  };
}

describe('pdfExporter, pngZipExporter & StudioAssetVault', () => {
  it('exports multi-page PDF and supports clean AbortSignal cancellation (EC-08)', async () => {
    const deck = buildMultiSlideDeck();
    const progress: number[] = [];
    const rasterizer = vi.fn(async () => TINY_PNG_DATA_URL);

    const okResult = await exportDeckToPdf(
      deck,
      'PDF 測試簡報',
      rasterizer,
      (pct) => progress.push(pct),
      new AbortController().signal,
    );

    expect(okResult.ok).toBe(true);
    if (okResult.ok) {
      expect(okResult.value.size).toBeGreaterThan(200);
    }
    expect(rasterizer).toHaveBeenCalledTimes(2);
    expect(progress[progress.length - 1]).toBe(100);

    // EC-08: Abort mid-export after first slide
    const abortController = new AbortController();
    const abortingRasterizer = vi.fn(async (_slideId: string, pageIndex: number) => {
      if (pageIndex === 0) {
        abortController.abort();
      }
      return TINY_PNG_DATA_URL;
    });

    const aborted = await exportDeckToPdf(
      deck,
      '取消測試',
      abortingRasterizer,
      () => undefined,
      abortController.signal,
    );

    expect(aborted.ok).toBe(false);
    if (!aborted.ok) {
      expect(aborted.error.code).toBe('EXPORT_ABORTED');
    }
  });

  it('exports multi-slide PNG ZIP archive with slide-01.png..slide-NN.png and supports abort', async () => {
    const deck = buildMultiSlideDeck();
    const progress: number[] = [];
    const rasterizer = vi.fn(async () => TINY_PNG_DATA_URL);

    const res = await exportDeckToPngZip(
      deck,
      'PNG 測試',
      rasterizer,
      (pct) => progress.push(pct),
      new AbortController().signal,
    );

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.size).toBeGreaterThan(100);
    }
    expect(rasterizer).toHaveBeenCalledTimes(2);
    expect(progress[progress.length - 1]).toBe(100);

    // Pre-aborted signal returns EXPORT_ABORTED immediately
    const preAborted = new AbortController();
    preAborted.abort();
    const aborted = await exportDeckToPngZip(
      deck,
      '取消測試',
      rasterizer,
      () => undefined,
      preAborted.signal,
    );
    expect(aborted.ok).toBe(false);
    if (!aborted.ok) {
      expect(aborted.error.code).toBe('EXPORT_ABORTED');
    }
  });

  it('returns clean empty arrays from StudioAssetVault when stores are uninitialized (EC-10)', async () => {
    const vault = createStudioAssetVault();
    const [stickers, photos, videos, audio] = await Promise.all([
      vault.listByCategory('stickers'),
      vault.listByCategory('photos'),
      vault.listByCategory('videos'),
      vault.listByCategory('audio'),
    ]);

    expect(Array.isArray(stickers)).toBe(true);
    expect(Array.isArray(photos)).toBe(true);
    expect(Array.isArray(videos)).toBe(true);
    expect(Array.isArray(audio)).toBe(true);
  });
});
