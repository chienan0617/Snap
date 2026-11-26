import type { AspectRatioId } from '../types/editor';

export interface RatioDefinition {
  id: AspectRatioId;
  label: string;
  shortLabel: string;
  description: string;
  /** Width / height ratio; null for 'original' */
  aspectRatio: number | null;
  /** Logical 1x export width/height when aspectRatio is fixed */
  baseWidth: number;
  baseHeight: number;
}

export const RATIO_REGISTRY: readonly RatioDefinition[] = [
  {
    id: '9:16',
    label: '9:16 限動',
    shortLabel: '9:16',
    description: 'Instagram 限時動態／Reels 滿版直式',
    aspectRatio: 9 / 16,
    baseWidth: 1080,
    baseHeight: 1920,
  },
  {
    id: '4:5',
    label: '4:5 貼文',
    shortLabel: '4:5',
    description: 'Instagram 推薦直式貼文比例',
    aspectRatio: 4 / 5,
    baseWidth: 1080,
    baseHeight: 1350,
  },
  {
    id: '1:1',
    label: '1:1 正方',
    shortLabel: '1:1',
    description: '經典方形社群視覺比例',
    aspectRatio: 1,
    baseWidth: 1080,
    baseHeight: 1080,
  },
  {
    id: '16:9',
    label: '16:9 橫式',
    shortLabel: '16:9',
    description: '寬螢幕電影感橫式比例',
    aspectRatio: 16 / 9,
    baseWidth: 1920,
    baseHeight: 1080,
  },
  {
    id: 'original',
    label: '符合原圖',
    shortLabel: '原圖',
    description: '完整保留匯入照片原始長寬比',
    aspectRatio: null,
    baseWidth: 1080,
    baseHeight: 1080,
  },
] as const;

export const MAX_EXPORT_PIXELS = 16_000_000; // iOS Safari safe canvas area ceiling
export const MAX_ORIGINAL_EDGE = 3840;

export function getRatioDefinition(id: AspectRatioId): RatioDefinition {
  return RATIO_REGISTRY.find((r) => r.id === id) ?? RATIO_REGISTRY[0];
}

/**
 * Computes the logical design canvas dimensions (normalized around 1080 short edge)
 * used internally by the canvas stage so text sizes and corner radii stay consistent.
 */
export function resolveLogicalCanvasSize(
  ratioId: AspectRatioId,
  photoWidth: number,
  photoHeight: number,
): { width: number; height: number } {
  const def = getRatioDefinition(ratioId);
  if (def.aspectRatio !== null) {
    return { width: def.baseWidth, height: def.baseHeight };
  }

  if (photoWidth > 0 && photoHeight > 0) {
    const shortEdge = Math.min(photoWidth, photoHeight);
    const scale = 1080 / shortEdge;
    return {
      width: Math.max(360, Math.round(photoWidth * scale)),
      height: Math.max(360, Math.round(photoHeight * scale)),
    };
  }

  return { width: 1080, height: 1920 };
}

/**
 * Computes the safe pixel dimensions for the offscreen export pipeline,
 * clamping to <= 16MP to guarantee stability on iOS Safari.
 */
export function resolveExportCanvasSize(
  ratioId: AspectRatioId,
  photoWidth: number,
  photoHeight: number,
  scale: 1 | 2,
): { width: number; height: number } {
  let width: number;
  let height: number;

  if (ratioId === 'original' && photoWidth > 0 && photoHeight > 0) {
    const baseW = scale === 1 ? Math.min(photoWidth, 2160) : Math.min(photoWidth, MAX_ORIGINAL_EDGE);
    const ratio = photoHeight / photoWidth;
    width = Math.round(baseW);
    height = Math.round(baseW * ratio);
  } else {
    const logical = resolveLogicalCanvasSize(ratioId, photoWidth, photoHeight);
    width = logical.width * scale;
    height = logical.height * scale;
  }

  const totalPixels = width * height;
  if (totalPixels > MAX_EXPORT_PIXELS) {
    const factor = Math.sqrt(MAX_EXPORT_PIXELS / totalPixels);
    width = Math.floor(width * factor);
    height = Math.floor(height * factor);
  }

  return { width: Math.max(1, width), height: Math.max(1, height) };
}
