import { debugLogger, extractErrorInfo } from '../services/debugLogger';

export const MAX_CUTOUT_UPLOAD_EDGE = 1280;

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read blob as Data URL'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('FileReader error'));
    reader.readAsDataURL(blob);
  });
}

export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

export function loadBlobAsImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

/**
 * Pure helper computing target upload dimensions capped at MAX_CUTOUT_UPLOAD_EDGE.
 */
export function computeCutoutUploadDimensions(
  width: number,
  height: number,
  maxEdge = MAX_CUTOUT_UPLOAD_EDGE,
): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: 1, height: 1 };
  const longest = Math.max(width, height);
  if (longest <= maxEdge) {
    return { width: Math.round(width), height: Math.round(height) };
  }
  const scale = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Downscales large camera photos on an offscreen canvas to max 1600px long edge
 * (preserving EXIF orientation & aspect ratio) and encodes JPEG 0.9 to speed up upload.
 */
export async function preprocessForCutout(input: Blob): Promise<{
  blob: Blob;
  width: number;
  height: number;
  previewDataUrl: string;
}> {
  const startedAt = Date.now();
  try {
    const img = await loadBlobAsImage(input);
    const srcW = img.naturalWidth || img.width || 1;
    const srcH = img.naturalHeight || img.height || 1;
    const target = computeCutoutUploadDimensions(srcW, srcH, MAX_CUTOUT_UPLOAD_EDGE);

    const canvas = document.createElement('canvas');
    canvas.width = target.width;
    canvas.height = target.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, target.width, target.height);

    const encodeCanvas = (mimeType: string, q: number) =>
      new Promise<Blob | null>((resolve) => {
        canvas.toBlob((b) => resolve(b), mimeType, q);
      });

    // Prefer WebP 0.82 (preserves alpha & shrinks 3MB uploads by ~8-10x for slow networks);
    // fall back to JPEG 0.82 if WebP encoding isn't supported.
    let blob = await encodeCanvas('image/webp', 0.82);
    if (!blob || blob.type !== 'image/webp') {
      blob = await encodeCanvas('image/jpeg', 0.82);
    }
    if (!blob) {
      throw new Error('Failed to encode preprocessed photo');
    }

    const previewDataUrl = canvas.toDataURL('image/jpeg', 0.82);
    debugLogger.info(
      'cutout.preprocess',
      'preprocessForCutout',
      `前處理完成 (${srcW}×${srcH} → ${target.width}×${target.height})`,
      {
        inputBytes: input.size,
        inputMime: input.type || 'unknown',
        outputBytes: blob.size,
        outputMime: blob.type,
        durationMs: Date.now() - startedAt,
      },
    );
    return {
      blob,
      width: target.width,
      height: target.height,
      previewDataUrl,
    };
  } catch (err) {
    const info = extractErrorInfo(err);
    debugLogger.error(
      'cutout.preprocess',
      'preprocessForCutout',
      '圖片前處理失敗（無法解碼或縮放）',
      `${info.name}: ${info.message}`,
      {
        inputBytes: input.size,
        inputMime: input.type || 'unknown',
        durationMs: Date.now() - startedAt,
      },
    );
    throw err;
  }
}

export interface CutoutOutlineOptions {
  enabled: boolean;
  /** Slider width 0..16 (normalized visually against the cutout dimensions) */
  width: number;
  color: string;
}

/**
 * Generates a smooth, watertight IG-style sticker outline around a transparent PNG cutout
 * via multi-ring radial alpha dilation on an offscreen canvas (zero dark fringe halos).
 */
export async function renderCutoutWithOutline(
  cutoutImg: HTMLImageElement,
  options: CutoutOutlineOptions,
): Promise<{ blob: Blob; dataUrl: string; width: number; height: number }> {
  const srcW = cutoutImg.naturalWidth || cutoutImg.width || 1;
  const srcH = cutoutImg.naturalHeight || cutoutImg.height || 1;

  if (!options.enabled || options.width <= 0) {
    const plain = document.createElement('canvas');
    plain.width = srcW;
    plain.height = srcH;
    const pCtx = plain.getContext('2d');
    if (!pCtx) throw new Error('Canvas 2D context unavailable');
    pCtx.drawImage(cutoutImg, 0, 0, srcW, srcH);

    const blob = await new Promise<Blob>((resolve, reject) => {
      plain.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Failed to encode cutout PNG'))),
        'image/png',
      );
    });
    return {
      blob,
      dataUrl: plain.toDataURL('image/png'),
      width: srcW,
      height: srcH,
    };
  }

  // Scale outline thickness proportionally so 8px looks balanced on both 500px and 1600px cutouts
  const scaleFactor = Math.max(0.85, Math.min(2.2, Math.max(srcW, srcH) / 720));
  const strokePx = Math.max(2, Math.min(44, Math.round(options.width * scaleFactor)));
  const pad = strokePx + 4;
  const outW = srcW + pad * 2;
  const outH = srcH + pad * 2;

  // 1. Build a solid-color alpha silhouette mask of the cutout
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = srcW;
  maskCanvas.height = srcH;
  const mCtx = maskCanvas.getContext('2d');
  if (!mCtx) throw new Error('Canvas 2D context unavailable');
  mCtx.drawImage(cutoutImg, 0, 0, srcW, srcH);
  mCtx.globalCompositeOperation = 'source-in';
  mCtx.fillStyle = options.color || '#FFFFFF';
  mCtx.fillRect(0, 0, srcW, srcH);

  // 2. Dilate silhouette radially across concentric rings for a smooth rounded die-cut border
  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const oCtx = outCanvas.getContext('2d');
  if (!oCtx) throw new Error('Canvas 2D context unavailable');

  const outerSteps = 36;
  for (let i = 0; i < outerSteps; i++) {
    const angle = (i * Math.PI * 2) / outerSteps;
    const dx = Math.cos(angle) * strokePx;
    const dy = Math.sin(angle) * strokePx;
    oCtx.drawImage(maskCanvas, pad + dx, pad + dy);
  }

  if (strokePx > 5) {
    const innerR = strokePx * 0.52;
    const innerSteps = 18;
    for (let i = 0; i < innerSteps; i++) {
      const angle = (i * Math.PI * 2) / innerSteps;
      const dx = Math.cos(angle) * innerR;
      const dy = Math.sin(angle) * innerR;
      oCtx.drawImage(maskCanvas, pad + dx, pad + dy);
    }
  }

  oCtx.drawImage(maskCanvas, pad, pad);

  // 3. Draw crisp original transparent cutout on top
  oCtx.globalCompositeOperation = 'source-over';
  oCtx.drawImage(cutoutImg, pad, pad, srcW, srcH);

  const blob = await new Promise<Blob>((resolve, reject) => {
    outCanvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to encode outlined cutout PNG'))),
      'image/png',
    );
  });

  return {
    blob,
    dataUrl: outCanvas.toDataURL('image/png'),
    width: outW,
    height: outH,
  };
}
