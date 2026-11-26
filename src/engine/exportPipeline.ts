import {
  buildWatermarkSvgDataUrl,
  computeRelativeLuminance,
  computeWatermarkLayout,
  resolveWatermarkTheme,
  type WatermarkTheme,
} from '../constants/watermarkLogo';
import { ensureFontsLoaded } from '../registries/fonts';
import { resolveExportCanvasSize, resolveLogicalCanvasSize } from '../registries/ratios';
import type { CanvasDocumentState, ExportFormat, ExportScale } from '../types/editor';
import { drawCanvasBackground } from './backgroundRenderer';
import { computeContainAndCoverScales } from './CanvasEngine';
import { renderFilteredImageCanvas } from './filterPipeline';
import { drawStyledTextAtOrigin } from './textRenderer';

export interface RenderedExportResult {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  watermarkTheme: WatermarkTheme;
  averageCornerLuminance: number;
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

/**
 * Samples the average relative luminance (0..255) in the bottom-right region
 * where the CA vector watermark will be stamped.
 */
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
  // Stride by 4 pixels for speed while retaining exact corner luminosity
  for (let i = 0; i < data.length; i += 16) {
    sum += computeRelativeLuminance(data[i], data[i + 1], data[i + 2]);
    count += 1;
  }
  return count > 0 ? sum / count : 0;
}

/**
 * Dedicated offscreen Export & Watermark Pipeline.
 * Completely independent from the editable Fabric canvas so the CA watermark
 * can never be accidentally moved, selected, or removed during editing.
 */
export async function renderExportCanvas(
  doc: CanvasDocumentState,
  sourceImage: HTMLImageElement | null,
  scale: ExportScale,
): Promise<RenderedExportResult> {
  await ensureFontsLoaded(doc.textLayers.map((layer) => layer.fontId));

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
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // 1. Background
  drawCanvasBackground(ctx, width, height, doc.background, sourceImage);

  // 2. Main Photo with filter + exact transform + corner radius clip
  if (sourceImage && doc.photoSrc) {
    const filteredCanvas = renderFilteredImageCanvas(
      sourceImage,
      doc.filter.filterId,
      doc.filter.intensity,
      Math.max(width, height) * 1.35,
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

  // 3. Vector Text Layers
  for (const layer of doc.textLayers) {
    ctx.save();
    ctx.translate(layer.x * width, layer.y * height);
    ctx.rotate((layer.angle * Math.PI) / 180);
    ctx.scale(layer.scale, layer.scale);
    drawStyledTextAtOrigin(ctx, layer, unitScale);
    ctx.restore();
  }

  // 4. Mandatory Luminance-Adaptive Bottom-Right CA Vector Watermark
  const wmRect = computeWatermarkLayout(width, height);
  const avgLum = sampleRegionAverageLuminance(
    ctx,
    wmRect.x,
    wmRect.y,
    wmRect.width,
    wmRect.height,
  );
  const wmTheme = resolveWatermarkTheme(avgLum);
  const wmImg = await loadSvgImage(buildWatermarkSvgDataUrl(wmTheme.fill));

  ctx.save();
  ctx.globalAlpha = wmTheme.opacity;
  ctx.shadowColor = wmTheme.shadowColor;
  ctx.shadowBlur = Math.max(2, Math.round(wmRect.height * 0.14));
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = Math.max(1, Math.round(wmRect.height * 0.04));
  ctx.drawImage(wmImg, wmRect.x, wmRect.y, wmRect.width, wmRect.height);
  ctx.restore();

  return {
    canvas,
    width,
    height,
    watermarkTheme: wmTheme,
    averageCornerLuminance: avgLum,
  };
}

export function exportCanvasToBlob(
  canvas: HTMLCanvasElement,
  format: ExportFormat,
): Promise<Blob> {
  const mimeType = format === 'png' ? 'image/png' : 'image/jpeg';
  const quality = format === 'jpeg' ? 0.92 : undefined;

  return new Promise((resolve, reject) => {
    canvas.toBlob(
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
}

export function buildExportFileName(baseName: string | null, format: ExportFormat): string {
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const cleanBase = baseName
    ? baseName.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9\u4e00-\u9fff_-]/g, '').slice(0, 28)
    : 'ca-studio';
  const prefix = cleanBase || 'ca-studio';
  return `${prefix}-ca-${stamp}.${format === 'png' ? 'png' : 'jpg'}`;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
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
  if (typeof navigator === 'undefined' || !navigator.clipboard || typeof ClipboardItem === 'undefined') {
    return false;
  }
  const pngBlob = await exportCanvasToBlob(canvas, 'png');
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
  return true;
}

export function canUseWebShareFiles(): boolean {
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
  const file = new File([blob], filename, { type: blob.type });
  await navigator.share({
    files: [file],
    title: 'CA Studio 作品',
  });
}
