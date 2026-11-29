// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import {
  compositeSticker,
  computeDownscaledDimensions,
  computeTightBoundingBox,
  MaskCompositorError,
} from '../services/mask-compositor';
import type { MaskCandidate, StickerPostProcessOptions } from '../types/cutout.types';

const DEFAULT_OPTS: StickerPostProcessOptions = {
  outlineWidthPx: 0,
  outlineColor: '#FFFFFF',
  featherRadiusPx: 0,
  tightCrop: true,
  paddingPx: 4,
};

describe('mask-compositor', () => {
  it('computes exact tight bounding box or null for transparent alpha planes', () => {
    const empty = new Uint8ClampedArray(10 * 10);
    expect(computeTightBoundingBox(empty, 10, 10)).toBeNull();

    const mask = new Uint8ClampedArray(10 * 10);
    mask[2 * 10 + 3] = 255; // (x=3, y=2)
    mask[6 * 10 + 8] = 255; // (x=8, y=6)
    expect(computeTightBoundingBox(mask, 10, 10)).toEqual({
      minX: 3,
      minY: 2,
      maxX: 8,
      maxY: 6,
    });
  });

  it('downscales oversized dimensions preserving aspect ratio without upscaling small photos', () => {
    expect(computeDownscaledDimensions(4000, 3000, 1536)).toEqual({ width: 1536, height: 1152 });
    expect(computeDownscaledDimensions(3000, 4000, 1024)).toEqual({ width: 768, height: 1024 });
    expect(computeDownscaledDimensions(900, 600, 1536)).toEqual({ width: 900, height: 600 });
  });

  it('throws EMPTY_MASK when exporting an all-zero mask', async () => {
    const emptyCandidate: MaskCandidate = {
      index: 0,
      data: new Uint8ClampedArray(16),
      width: 4,
      height: 4,
      iouScore: 0,
    };
    const fakeImg = { naturalWidth: 4, naturalHeight: 4, width: 4, height: 4 } as HTMLImageElement;

    await expect(compositeSticker(fakeImg, emptyCandidate, DEFAULT_OPTS)).rejects.toSatisfy(
      (err: unknown) => err instanceof MaskCompositorError && err.cutoutError.code === 'EMPTY_MASK',
    );
  });

  it('expands canvas bleed padding when outlineWidthPx > 0 so border-hugging subjects are never clipped', async () => {
    // Provide minimal 2D canvas mock inside jsdom (node-canvas is absent in lightweight CI)
    const createdCanvases: { width: number; height: number }[] = [];
    const origCreate = document.createElement.bind(document);
    const createSpy = vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName.toLowerCase() !== 'canvas') return origCreate(tagName);
      const state = { width: 100, height: 100 };
      createdCanvases.push(state);
      const mockCtx = {
        filter: 'none',
        globalCompositeOperation: 'source-over',
        fillStyle: '#FFFFFF',
        imageSmoothingEnabled: true,
        imageSmoothingQuality: 'high',
        drawImage: vi.fn(),
        fillRect: vi.fn(),
        createImageData: (w: number, h: number) => ({
          data: new Uint8ClampedArray(w * h * 4),
          width: w,
          height: h,
        }),
        putImageData: vi.fn(),
        getImageData: (x: number, y: number, w: number, h: number) => {
          void x;
          void y;
          const data = new Uint8ClampedArray(w * h * 4);
          // Mark center region opaque so tightCrop computes non-empty bounds
          data[3] = 255;
          data[(w * h - 1) * 4 + 3] = 255;
          return { data, width: w, height: h };
        },
      };
      const el = {
        get width() {
          return state.width;
        },
        set width(v: number) {
          state.width = v;
        },
        get height() {
          return state.height;
        },
        set height(v: number) {
          state.height = v;
        },
        getContext: () => mockCtx,
        toBlob: (cb: (b: Blob | null) => void) =>
          cb(new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' })),
        toDataURL: () => 'data:image/png;base64,iVBORw0KGgo=',
      };
      return el as unknown as HTMLCanvasElement;
    });

    try {
      const fullSubjectMask: MaskCandidate = {
        index: 2,
        data: new Uint8ClampedArray(100 * 100).fill(255),
        width: 100,
        height: 100,
        iouScore: 0.98,
      };
      const fakeImg = {
        naturalWidth: 100,
        naturalHeight: 100,
        width: 100,
        height: 100,
      } as HTMLImageElement;

      const res = await compositeSticker(fakeImg, fullSubjectMask, {
        outlineWidthPx: 12,
        outlineColor: '#FFFFFF',
        featherRadiusPx: 1,
        tightCrop: true,
        paddingPx: 8,
      });

      expect(res.blob.type).toBe('image/png');
      // At least one working canvas must exceed the 100x100 original size for outline bleed padding
      expect(createdCanvases.some((c) => c.width > 100 && c.height > 100)).toBe(true);
    } finally {
      createSpy.mockRestore();
    }
  });
});
