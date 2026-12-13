import { toPng } from 'html-to-image';
import { formatExportFileNameWithHex } from '../../../platform/exportFileName';
import {
  isNativePlatform,
  saveBlobNatively,
  shareBlobNatively,
} from '../../../platform/nativeBridge';
import { ensureFontsLoaded } from '../../../registries/fonts';
import { resolveSlideFontByFamily } from '../constants/slideConfig';
import type { SlideDeckPayload } from '../types/slides.types';

export type SlideRasterizerFn = (
  slideId: string,
  pageIndex: number,
  signal: AbortSignal,
) => Promise<string>;

/**
 * Preloads all Google Fonts referenced by text elements in a deck before rasterization.
 */
export async function preloadDeckFonts(deck: SlideDeckPayload): Promise<void> {
  const fontIds: string[] = ['sans'];
  for (const page of deck.slides) {
    for (const el of page.elements) {
      if (el.type === 'text') {
        const def = resolveSlideFontByFamily(el.fontFamily);
        fontIds.push(el.fontId ?? def.id);
      }
    }
  }
  await ensureFontsLoaded(fontIds);
}

/**
 * Captures a clean offscreen slide stage DOM node at high resolution via html-to-image.
 * Automatically retries at lower pixelRatio if 2x rasterization fails under memory pressure.
 */
export async function rasterizeSlideNodeToPng(
  node: HTMLElement,
  width: number,
  height: number,
  pixelRatio = 2,
): Promise<string> {
  const baseOptions = {
    width,
    height,
    cacheBust: true,
    skipAutoScale: true,
    style: {
      transform: 'none',
      transformOrigin: 'top left',
    },
  };

  try {
    return await toPng(node, {
      ...baseOptions,
      pixelRatio,
    });
  } catch {
    // Retry once at 1x pixelRatio and skipping external font embed glitches
    return await toPng(node, {
      ...baseOptions,
      pixelRatio: 1,
      skipFonts: true,
    });
  }
}

export function sanitizeExportFilename(title: string, ext: string, hexId?: string): string {
  const cleaned = title
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '_')
    .slice(0, 64);
  const base = cleaned || 'ca-studio-slides';
  return formatExportFileNameWithHex(base, ext, hexId);
}

/**
 * Triggers file download on Web or native Android save via Capacitor bridge.
 */
export async function deliverExportedBlob(
  blob: Blob,
  fileName: string,
  shareTitle = 'CA Studio 簡報作品',
  mode: 'download' | 'share' = 'download',
): Promise<void> {
  if (isNativePlatform()) {
    if (mode === 'share') {
      await shareBlobNatively(blob, fileName, shareTitle);
      return;
    }
    await saveBlobNatively(blob, fileName);
    return;
  }

  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
