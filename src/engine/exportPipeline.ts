import {
  buildWatermarkSvgDataUrl,
  computeRelativeLuminance,
  computeWatermarkLayout,
  resolveWatermarkTheme,
  type WatermarkTheme,
} from '../constants/watermarkLogo';
import { formatExportFileNameWithHex } from '../platform/exportFileName';
import {
  isNativePlatform,
  saveBlobNatively,
  shareBlobNatively,
} from '../platform/nativeBridge';
import {
  createWatermarkPayload,
  embedCanvasDctWatermark,
  embedJpegWatermarkBytes,
  embedPngWatermarkBlob,
  type WatermarkPayload,
} from '../platform/watermark';
import { ensureFontsLoaded } from '../registries/fonts';
import { resolveExportCanvasSize, resolveLogicalCanvasSize } from '../registries/ratios';
import type { CanvasDocumentState, ExportFormat, ExportScale } from '../types/editor';
import { drawCanvasBackground } from './backgroundRenderer';
import { renderBrushLayerCanvas } from './brushRenderer';
import { computeContainAndCoverScales } from './CanvasEngine';
import { renderFilteredImageCanvas } from './filterPipeline';
import { getCachedImage, loadImageElement } from './imageLoader';
import { drawPipAtOrigin, type PipImageSource } from './pipRenderer';
import { drawStickerAtOrigin } from './stickerRenderer';
import { drawStyledTextAtOrigin } from './textRenderer';

export interface RenderedExportResult {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  includeWatermark: boolean;
  watermarkTheme: WatermarkTheme | null;
  averageCornerLuminance: number | null;
}

const watermarkImageCache = new Map<string, HTMLImageElement>();

function loadSvgImage(dataUrl: string): Promise<HTMLImageElement> {
  const cached = watermarkImageCache.get(dataUrl);
  if (cached && cached.complete) return Promise.resolve(cached);

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      watermarkImageCache.set(dataUrl, img);
      resolve(img);
    };
    img.onerror = (err) => reject(err);
    img.src = dataUrl;
  });
}

function drawRoundedRectClip(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): void {
  const r = Math.min(radius, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function sampleRegionAverageLuminance(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
): number {
  const safeW = Math.max(1, Math.min(ctx.canvas.width - x, w));
  const safeH = Math.max(1, Math.min(ctx.canvas.height - y, h));
  const data = ctx.getImageData(x, y, safeW, safeH).data;
  if (data.length === 0) return 0;

  let sum = 0;
  let count = 0;
  for (let i = 0; i < data.length; i += 16) {
    sum += computeRelativeLuminance(data[i], data[i + 1], data[i + 2]);
    count += 1;
  }
  return count > 0 ? sum / count : 0;
}

async function resolveOptionalImage(src: string | null): Promise<HTMLImageElement | null> {
  if (!src) return null;
  return getCachedImage(src) ?? (await loadImageElement(src).catch(() => null));
}

/**
 * Dedicated offscreen Export Pipeline.
 * Composites background, filtered/adjusted base photo, unified z-order foreground layers
 * (text, stickers, PiP), isolated brush ink layer, and optional luminance-adaptive CA watermark.
 */
export async function renderExportCanvas(
  doc: CanvasDocumentState,
  sourceImage: HTMLImageElement | null,
  scale: ExportScale = 1,
  includeWatermark = false,
): Promise<RenderedExportResult> {
  const fontsNeeded = [
    ...doc.textLayers.map((layer) => layer.fontId),
    ...(doc.stickerLayers.length > 0 ? ['sans', 'mono', 'handwriting'] : []),
    ...(doc.pipLayers.some((p) => p.mask === 'polaroid') ? ['handwriting'] : []),
  ];
  await ensureFontsLoaded(fontsNeeded);

  const logical = resolveLogicalCanvasSize(doc.ratioId, doc.photoWidth, doc.photoHeight);
  const { width, height } = resolveExportCanvasSize(
    doc.ratioId,
    doc.photoWidth,
    doc.photoHeight,
    scale,
  );
  const unitScale = width / logical.width;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // 1. Background
  drawCanvasBackground(ctx, width, height, doc.background, sourceImage);

  // 2. Main Photo with full-resolution 15-param Adjustment Pass -> Style Filter Pass -> transform
  if (sourceImage && doc.photoSrc) {
    const filteredCanvas = renderFilteredImageCanvas(
      sourceImage,
      doc.filter.filterId,
      doc.filter.intensity,
      undefined,
      doc.adjustments,
    );

    const imgW = filteredCanvas.width;
    const imgH = filteredCanvas.height;
    const { containScale, coverScale } = computeContainAndCoverScales(imgW, imgH, width, height);
    const appliedScale =
      doc.photoTransform.fitMode === 'cover'
        ? coverScale * doc.photoTransform.scale
        : containScale * doc.photoTransform.scale;

    const drawW = imgW * appliedScale;
    const drawH = imgH * appliedScale;
    const centerX = width / 2 + doc.photoTransform.offsetX * width;
    const centerY = height / 2 + doc.photoTransform.offsetY * height;
    const cornerRadiusPx = doc.photoTransform.cornerRadius * unitScale;

    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.rotate((doc.photoTransform.angle * Math.PI) / 180);

    if (cornerRadiusPx > 0.5) {
      drawRoundedRectClip(ctx, -drawW / 2, -drawH / 2, drawW, drawH, cornerRadiusPx);
      ctx.clip();
    }

    ctx.drawImage(filteredCanvas, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();
  }

  // Preload optional PiP & Sticker images in parallel
  const stickerImgMap = new Map<string, HTMLImageElement | null>();
  const pipImgMap = new Map<string, HTMLImageElement | null>();
  await Promise.all([
    ...doc.stickerLayers.map(async (st) => {
      stickerImgMap.set(st.id, await resolveOptionalImage(st.coverImageSrc));
    }),
    ...doc.pipLayers.map(async (pip) => {
      pipImgMap.set(pip.id, await resolveOptionalImage(pip.src));
    }),
  ]);

  // 3. Unified Z-Order Foreground Layers (Text, Stickers, PiP)
  const textById = new Map(doc.textLayers.map((l) => [l.id, l]));
  const stickerById = new Map(doc.stickerLayers.map((l) => [l.id, l]));
  const pipById = new Map(doc.pipLayers.map((l) => [l.id, l]));

  for (const ref of doc.layerOrder) {
    if (ref.kind === 'text') {
      const layer = textById.get(ref.id);
      if (!layer || !layer.visible) continue;
      ctx.save();
      ctx.translate(layer.x * width, layer.y * height);
      ctx.rotate((layer.angle * Math.PI) / 180);
      ctx.scale(layer.scale, layer.scale);
      drawStyledTextAtOrigin(ctx, layer, unitScale);
      ctx.restore();
    } else if (ref.kind === 'sticker') {
      const sticker = stickerById.get(ref.id);
      if (!sticker || !sticker.visible) continue;
      ctx.save();
      ctx.translate(sticker.x * width, sticker.y * height);
      ctx.rotate((sticker.angle * Math.PI) / 180);
      ctx.scale(sticker.scale, sticker.scale);
      drawStickerAtOrigin(ctx, sticker, unitScale, stickerImgMap.get(sticker.id) ?? null);
      ctx.restore();
    } else if (ref.kind === 'pip') {
      const pip = pipById.get(ref.id);
      if (!pip || !pip.visible) continue;
      // PiP overlays and cutout stickers strictly preserve original colors (Decision 4 / ADR-02)
      const pipSource: PipImageSource | null = pipImgMap.get(pip.id) ?? null;
      ctx.save();
      ctx.translate(pip.x * width, pip.y * height);
      ctx.rotate((pip.angle * Math.PI) / 180);
      ctx.scale(pip.scale, pip.scale);
      drawPipAtOrigin(ctx, pip, pipSource, unitScale);
      ctx.restore();
    }
  }

  // 4. Isolated Brush Ink Layer (supports partial destination-out eraser)
  if (doc.drawingVisible && doc.brushStrokes.length > 0) {
    const inkCanvas = renderBrushLayerCanvas(width, height, doc.brushStrokes);
    ctx.drawImage(inkCanvas, 0, 0, width, height);
  }

  // 5. Optional Luminance-Adaptive Bottom-Right CA Vector Watermark
  let wmTheme: WatermarkTheme | null = null;
  let avgLum: number | null = null;

  if (includeWatermark) {
    const wmRect = computeWatermarkLayout(width, height);
    avgLum = sampleRegionAverageLuminance(
      ctx,
      wmRect.x,
      wmRect.y,
      wmRect.width,
      wmRect.height,
    );
    wmTheme = resolveWatermarkTheme(avgLum);
    const wmImg = await loadSvgImage(buildWatermarkSvgDataUrl(wmTheme.fill));

    ctx.save();
    ctx.globalAlpha = wmTheme.opacity;
    ctx.shadowColor = wmTheme.shadowColor;
    ctx.shadowBlur = Math.max(2, Math.round(wmRect.height * 0.14));
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = Math.max(1, Math.round(wmRect.height * 0.04));
    ctx.drawImage(wmImg, wmRect.x, wmRect.y, wmRect.width, wmRect.height);
    ctx.restore();
  }

  return {
    canvas,
    width,
    height,
    includeWatermark,
    watermarkTheme: wmTheme,
    averageCornerLuminance: avgLum,
  };
}

export async function exportCanvasToBlob(
  canvas: HTMLCanvasElement,
  format: ExportFormat,
  watermarkPayload?: WatermarkPayload,
): Promise<Blob> {
  const mimeType = format === 'png' ? 'image/png' : 'image/jpeg';
  const quality = format === 'jpeg' ? 0.92 : undefined;
  const payload = watermarkPayload ?? createWatermarkPayload('photo');

  // Clone into an offscreen buffer so invisible DCT embedding never mutates preview canvases
  let encodeTarget: HTMLCanvasElement = canvas;
  if (typeof document !== 'undefined') {
    const workCanvas = document.createElement('canvas');
    workCanvas.width = canvas.width;
    workCanvas.height = canvas.height;
    const workCtx = workCanvas.getContext('2d', { willReadFrequently: true });
    if (workCtx) {
      workCtx.drawImage(canvas, 0, 0);
      embedCanvasDctWatermark(workCanvas, payload);
      encodeTarget = workCanvas;
    }
  }

  const rawBlob = await new Promise<Blob>((resolve, reject) => {
    encodeTarget.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode exported image'));
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality,
    );
  });

  if (format === 'png') {
    return embedPngWatermarkBlob(rawBlob, payload);
  }
  const bytes = new Uint8Array(await rawBlob.arrayBuffer());
  const tagged = embedJpegWatermarkBytes(bytes, payload);
  const copy = new Uint8Array(tagged.byteLength);
  copy.set(tagged);
  return new Blob([copy.buffer], { type: 'image/jpeg' });
}

export function buildExportFileName(
  baseName: string | null,
  format: ExportFormat,
  hexId?: string,
): string {
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const cleanBase = baseName
    ? baseName.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9\u4e00-\u9fff_-]/g, '').slice(0, 28)
    : 'ca-studio';
  const prefix = cleanBase || 'ca-studio';
  const ext = format === 'png' ? 'png' : 'jpg';
  return formatExportFileNameWithHex(`${prefix}-ca-${stamp}`, ext, hexId);
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  if (isNativePlatform()) {
    void saveBlobNatively(blob, filename).catch(() => undefined);
    return;
  }
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function copyCanvasToClipboard(canvas: HTMLCanvasElement): Promise<boolean> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.clipboard ||
    typeof ClipboardItem === 'undefined'
  ) {
    return false;
  }
  const pngBlob = await exportCanvasToBlob(canvas, 'png');
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
  return true;
}

export function canUseWebShareFiles(): boolean {
  if (isNativePlatform()) return true;
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false;
  if (typeof navigator.canShare !== 'function') return false;
  try {
    const probe = new File([new Uint8Array(1)], 'probe.png', { type: 'image/png' });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

export async function shareBlobViaWebShare(blob: Blob, filename: string): Promise<void> {
  if (isNativePlatform()) {
    await shareBlobNatively(blob, filename);
    return;
  }
  const file = new File([blob], filename, { type: blob.type });
  await navigator.share({
    files: [file],
    title: 'CA Studio 作品',
  });
}
