import type {
  CutoutError,
  MaskCandidate,
  StickerPostProcessOptions,
  StickerResult,
} from '../types/cutout.types';

export class MaskCompositorError extends Error {
  public readonly cutoutError: CutoutError;

  constructor(cutoutError: CutoutError) {
    super(cutoutError.message);
    this.name = 'MaskCompositorError';
    this.cutoutError = cutoutError;
  }
}

export interface BoundingBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function computeDownscaledDimensions(
  srcWidth: number,
  srcHeight: number,
  maxDimension: number,
): { width: number; height: number } {
  if (srcWidth <= 0 || srcHeight <= 0) {
    return { width: 1, height: 1 };
  }
  const longest = Math.max(srcWidth, srcHeight);
  if (longest <= maxDimension) {
    return { width: Math.round(srcWidth), height: Math.round(srcHeight) };
  }
  const scale = maxDimension / longest;
  return {
    width: Math.max(1, Math.round(srcWidth * scale)),
    height: Math.max(1, Math.round(srcHeight * scale)),
  };
}

/**
 * Computes tight non-transparent bounding box across an alpha plane (`width * height`)
 * or RGBA pixel plane (`length === width * height * 4`). Returns null when empty.
 */
export function computeTightBoundingBox(
  alphaOrRgbaData: Uint8ClampedArray,
  width: number,
  height: number,
  threshold = 8,
): BoundingBox | null {
  if (width <= 0 || height <= 0) return null;
  const isRgba = alphaOrRgbaData.length >= width * height * 4;
  const expectedLen = isRgba ? width * height * 4 : width * height;
  if (alphaOrRgbaData.length < expectedLen) return null;

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    const rowOffset = y * width;
    for (let x = 0; x < width; x++) {
      const alpha = isRgba
        ? alphaOrRgbaData[(rowOffset + x) * 4 + 3]
        : alphaOrRgbaData[rowOffset + x];
      if (alpha > threshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return null;
  }

  return { minX, minY, maxX, maxY };
}

function resolveSourceSize(source: HTMLImageElement | ImageBitmap): { width: number; height: number } {
  if ('naturalWidth' in source) {
    return {
      width: source.naturalWidth || source.width || 1,
      height: source.naturalHeight || source.height || 1,
    };
  }
  return {
    width: source.width || 1,
    height: source.height || 1,
  };
}

function createCanvas2D(
  width: number,
  height: number,
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new MaskCompositorError({
      code: 'DECODE_FAILED',
      message: '瀏覽器 Canvas 2D 環境不可用，無法處理影像。',
      recoverable: false,
      stage: 'mask-compositor -> createCanvas2D',
    });
  }
  return { canvas, ctx };
}

/**
 * Downscales oversized mobile/desktop images on an offscreen Canvas before passing
 * RGBA buffers into the SAM 2.1 encoder, while preserving aspect ratio.
 */
export function downscaleImageForEncoding(
  source: HTMLImageElement | ImageBitmap,
  maxDimension: number,
): { imageData: ImageData; width: number; height: number } {
  const orig = resolveSourceSize(source);
  const target = computeDownscaledDimensions(orig.width, orig.height, maxDimension);
  const { ctx } = createCanvas2D(target.width, target.height);

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, target.width, target.height);

  return {
    imageData: ctx.getImageData(0, 0, target.width, target.height),
    width: target.width,
    height: target.height,
  };
}

/**
 * Encodes an original/large image as compact WebP (falling back to JPEG) <= 1280px
 * before sending it over slow mobile links to Cloudflare `/photoStudio/removeBg`.
 */
export async function encodeSourceForCloudflare(
  source: HTMLImageElement | ImageBitmap,
  maxDimension: number,
): Promise<Blob> {
  const orig = resolveSourceSize(source);
  const target = computeDownscaledDimensions(orig.width, orig.height, maxDimension);
  const { canvas, ctx } = createCanvas2D(target.width, target.height);

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, target.width, target.height);

  const encode = (mime: string, q: number) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), mime, q));

  let blob = await encode('image/webp', 0.82);
  if (!blob || blob.type !== 'image/webp') {
    blob = await encode('image/jpeg', 0.82);
  }
  if (!blob) {
    throw new MaskCompositorError({
      code: 'ENCODE_FAILED',
      message: '無法將照片編碼為上傳格式，請重試。',
      recoverable: true,
      stage: 'mask-compositor -> encodeSourceForCloudflare',
    });
  }
  return blob;
}

/**
 * Extracts a MaskCandidate from an already-transparent PNG cutout (e.g. Cloudflare result)
 * so both Local SAM 2.1 and Cloudflare Auto share identical post-processing controls.
 */
export function extractAlphaMaskCandidate(img: HTMLImageElement | ImageBitmap): MaskCandidate {
  const { width, height } = resolveSourceSize(img);
  const { ctx } = createCanvas2D(width, height);
  ctx.drawImage(img, 0, 0, width, height);
  const rgba = ctx.getImageData(0, 0, width, height).data;
  const alpha = new Uint8ClampedArray(width * height);
  for (let i = 0; i < alpha.length; i++) {
    alpha[i] = rgba[i * 4 + 3];
  }
  return {
    index: 2,
    data: alpha,
    width,
    height,
    iouScore: 1,
  };
}

function buildScaledAlphaMaskCanvas(
  mask: MaskCandidate,
  targetWidth: number,
  targetHeight: number,
  featherRadiusPx: number,
): HTMLCanvasElement {
  const { canvas: lowCanvas, ctx: lowCtx } = createCanvas2D(mask.width, mask.height);
  const lowImg = lowCtx.createImageData(mask.width, mask.height);
  const expectedPixels = mask.width * mask.height;
  for (let i = 0; i < expectedPixels; i++) {
    const a = mask.data[i] ?? 0;
    const offset = i * 4;
    lowImg.data[offset] = 255;
    lowImg.data[offset + 1] = 255;
    lowImg.data[offset + 2] = 255;
    lowImg.data[offset + 3] = a;
  }
  lowCtx.putImageData(lowImg, 0, 0);

  const { canvas: fullCanvas, ctx: fullCtx } = createCanvas2D(targetWidth, targetHeight);
  fullCtx.imageSmoothingEnabled = true;
  fullCtx.imageSmoothingQuality = 'high';
  if (featherRadiusPx > 0) {
    fullCtx.filter = `blur(${featherRadiusPx}px)`;
  }
  fullCtx.drawImage(lowCanvas, 0, 0, targetWidth, targetHeight);
  fullCtx.filter = 'none';
  return fullCanvas;
}

/**
 * Composites high-resolution transparent cutout stickers with optional edge feathering,
 * multi-ring sticker outline dilation (zero dark fringes), outer margin protection when
 * subject touches image borders, and tight transparent-bound cropping.
 */
export async function compositeSticker(
  source: HTMLImageElement | ImageBitmap,
  mask: MaskCandidate,
  options: StickerPostProcessOptions,
): Promise<Omit<StickerResult, 'engineUsed' | 'runtimeBackend' | 'durationMs'>> {
  const bboxOnMask = computeTightBoundingBox(mask.data, mask.width, mask.height, 4);
  if (!bboxOnMask) {
    throw new MaskCompositorError({
      code: 'EMPTY_MASK',
      message: '目前選取範圍為空（沒有保留任何區域），請先點選要保留的主體再匯出。',
      recoverable: true,
      stage: 'mask-compositor -> validateMask',
    });
  }

  const orig = resolveSourceSize(source);
  const feather = Math.max(0, Math.min(6, options.featherRadiusPx));
  const rawOutline = Math.max(0, Math.min(24, options.outlineWidthPx));
  // Proportionally scale stroke against original resolution so 8px stays balanced on HD photos
  const scaleFactor = Math.max(0.85, Math.min(2.4, Math.max(orig.width, orig.height) / 800));
  const strokePx = rawOutline > 0 ? Math.max(2, Math.round(rawOutline * scaleFactor)) : 0;

  // 1. Scale mask to original resolution and apply optional feathering
  const maskCanvas = buildScaledAlphaMaskCanvas(mask, orig.width, orig.height, feather);

  // 2. Cut subject at full resolution using destination-in compositing
  const { canvas: subjectCanvas, ctx: subjectCtx } = createCanvas2D(orig.width, orig.height);
  subjectCtx.drawImage(source, 0, 0, orig.width, orig.height);
  subjectCtx.globalCompositeOperation = 'destination-in';
  subjectCtx.drawImage(maskCanvas, 0, 0, orig.width, orig.height);
  subjectCtx.globalCompositeOperation = 'source-over';

  // 3. Build working canvas expanded by `bleedPad` on every side so die-cut outlines
  //    never get clipped even when the subject touches original image edges.
  const bleedPad = strokePx > 0 ? strokePx + 4 : 0;
  const workW = orig.width + bleedPad * 2;
  const workH = orig.height + bleedPad * 2;
  const { canvas: workCanvas, ctx: workCtx } = createCanvas2D(workW, workH);

  if (strokePx > 0) {
    const { canvas: solidSilhouetteCanvas, ctx: silCtx } = createCanvas2D(orig.width, orig.height);
    silCtx.drawImage(maskCanvas, 0, 0);
    silCtx.globalCompositeOperation = 'source-in';
    silCtx.fillStyle = options.outlineColor || '#FFFFFF';
    silCtx.fillRect(0, 0, orig.width, orig.height);

    const outerSteps = 32;
    for (let i = 0; i < outerSteps; i++) {
      const angle = (i * Math.PI * 2) / outerSteps;
      const dx = Math.cos(angle) * strokePx;
      const dy = Math.sin(angle) * strokePx;
      workCtx.drawImage(solidSilhouetteCanvas, bleedPad + dx, bleedPad + dy);
    }
    if (strokePx > 5) {
      const innerR = strokePx * 0.52;
      const innerSteps = 16;
      for (let i = 0; i < innerSteps; i++) {
        const angle = (i * Math.PI * 2) / innerSteps;
        const dx = Math.cos(angle) * innerR;
        const dy = Math.sin(angle) * innerR;
        workCtx.drawImage(solidSilhouetteCanvas, bleedPad + dx, bleedPad + dy);
      }
    }
    workCtx.drawImage(solidSilhouetteCanvas, bleedPad, bleedPad);
  }

  workCtx.globalCompositeOperation = 'source-over';
  workCtx.drawImage(subjectCanvas, bleedPad, bleedPad);

  // 4. Tight bounding-box crop with configurable margin padding
  let outputCanvas = workCanvas;
  if (options.tightCrop) {
    const workRgba = workCtx.getImageData(0, 0, workW, workH).data;
    const tightBox = computeTightBoundingBox(workRgba, workW, workH, 4);
    if (!tightBox) {
      throw new MaskCompositorError({
        code: 'EMPTY_MASK',
        message: '目前選取範圍為空，請先點選要保留的主體區域。',
        recoverable: true,
        stage: 'mask-compositor -> tightCrop',
      });
    }

    const pad = Math.max(0, Math.round(options.paddingPx));
    const cropLeft = tightBox.minX;
    const cropTop = tightBox.minY;
    const cropW = tightBox.maxX - tightBox.minX + 1;
    const cropH = tightBox.maxY - tightBox.minY + 1;

    const finalW = cropW + pad * 2;
    const finalH = cropH + pad * 2;
    const { canvas: croppedCanvas, ctx: croppedCtx } = createCanvas2D(finalW, finalH);
    croppedCtx.drawImage(workCanvas, cropLeft, cropTop, cropW, cropH, pad, pad, cropW, cropH);
    outputCanvas = croppedCanvas;
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    outputCanvas.toBlob(
      (b) =>
        b
          ? resolve(b)
          : reject(
              new MaskCompositorError({
                code: 'ENCODE_FAILED',
                message: '產生透明 PNG 貼圖時發生錯誤。',
                recoverable: true,
                stage: 'mask-compositor -> toBlob',
              }),
            ),
      'image/png',
    );
  });

  return {
    blob,
    dataUrl: outputCanvas.toDataURL('image/png'),
    width: outputCanvas.width,
    height: outputCanvas.height,
  };
}
