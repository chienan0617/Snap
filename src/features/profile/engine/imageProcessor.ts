import type { ProfileResult } from '../types/profile.types';

export type ProfileImageKind = 'avatar' | 'cover';

export interface ProcessedProfileImage {
  dataUrl: string;
  ambientHex: string | null;
}

const ACCEPTED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/avif',
]);

export const MAX_UPLOAD_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB

const IMAGE_DIMENSIONS: Record<ProfileImageKind, { width: number; height: number; quality: number }> = {
  avatar: { width: 320, height: 320, quality: 0.88 },
  cover: { width: 1440, height: 480, quality: 0.86 },
};

function toHexChannel(value: number): string {
  return Math.max(0, Math.min(255, Math.round(value)))
    .toString(16)
    .padStart(2, '0');
}

function extractAmbientHex(ctx: CanvasRenderingContext2D, width: number, height: number): string | null {
  try {
    const sampleW = 24;
    const sampleH = 12;
    const sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = sampleW;
    sampleCanvas.height = sampleH;
    const sampleCtx = sampleCanvas.getContext('2d');
    if (!sampleCtx) return null;

    sampleCtx.drawImage(ctx.canvas, 0, 0, width, height, 0, 0, sampleW, sampleH);
    const { data } = sampleCtx.getImageData(0, 0, sampleW, sampleH);

    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let weightSum = 0;

    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a < 128) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      // Prefer subtly chromatic pixels while avoiding pure black/white clipping
      const satWeight = 1 + (maxC - minC) / 128;
      rSum += r * satWeight;
      gSum += g * satWeight;
      bSum += b * satWeight;
      weightSum += satWeight;
    }

    if (weightSum <= 0) return null;
    const r = rSum / weightSum;
    const g = gSum / weightSum;
    const b = bSum / weightSum;
    return `#${toHexChannel(r)}${toHexChannel(g)}${toHexChannel(b)}`;
  } catch {
    return null;
  }
}

function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Image decode failed'));
    };
    img.src = url;
  });
}

function encodeCanvasDataUrl(canvas: HTMLCanvasElement, quality: number): string {
  const webp = canvas.toDataURL('image/webp', quality);
  if (webp.startsWith('data:image/webp')) {
    return webp;
  }
  return canvas.toDataURL('image/jpeg', quality);
}

/**
 * Validates, center-crops, and resizes an uploaded profile image (avatar or cover)
 * into a lightweight DataURL, and extracts a subtle photo-reactive ambient hex for covers.
 */
export async function processProfileImageFile(
  file: File,
  kind: ProfileImageKind,
): Promise<ProfileResult<ProcessedProfileImage>> {
  const normalizedType = file.type.toLowerCase();
  if (!ACCEPTED_IMAGE_TYPES.has(normalizedType)) {
    return {
      ok: false,
      error: {
        code: 'INVALID_IMAGE',
        message: '請選擇 JPG、PNG、WebP 或 AVIF 格式的圖片檔案。',
      },
    };
  }

  if (file.size > MAX_UPLOAD_IMAGE_BYTES) {
    return {
      ok: false,
      error: {
        code: 'IMAGE_TOO_LARGE',
        message: '圖片檔案大小超過 15 MB 上限，請壓縮後再試。',
      },
    };
  }

  try {
    const img = await loadImageFromBlob(file);
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (srcW <= 0 || srcH <= 0) {
      return {
        ok: false,
        error: {
          code: 'IMAGE_PROCESS_FAILED',
          message: '無法讀取圖片尺寸，請改用其他圖片檔案。',
        },
      };
    }

    const spec = IMAGE_DIMENSIONS[kind];
    const targetAspect = spec.width / spec.height;
    const srcAspect = srcW / srcH;

    // Center-crop cover fit
    let cropX = 0;
    let cropY = 0;
    let cropW = srcW;
    let cropH = srcH;

    if (srcAspect > targetAspect) {
      cropW = srcH * targetAspect;
      cropX = (srcW - cropW) / 2;
    } else {
      cropH = srcW / targetAspect;
      cropY = (srcH - cropH) / 2;
    }

    const canvas = document.createElement('canvas');
    canvas.width = spec.width;
    canvas.height = spec.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return {
        ok: false,
        error: {
          code: 'IMAGE_PROCESS_FAILED',
          message: '瀏覽器暫時無法建立畫布處理圖片，請重新整理後再試。',
        },
      };
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, cropX, cropY, cropW, cropH, 0, 0, spec.width, spec.height);

    const dataUrl = encodeCanvasDataUrl(canvas, spec.quality);
    const ambientHex = kind === 'cover' ? extractAmbientHex(ctx, spec.width, spec.height) : null;

    return {
      ok: true,
      value: {
        dataUrl,
        ambientHex,
      },
    };
  } catch {
    return {
      ok: false,
      error: {
        code: 'IMAGE_PROCESS_FAILED',
        message: '圖片解析失敗，請確認檔案未損毀並重新選擇。',
      },
    };
  }
}
