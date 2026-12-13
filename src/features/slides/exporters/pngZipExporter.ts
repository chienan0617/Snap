import {
  createWatermarkPayload,
  embedWatermarkIntoPngDataUrl,
  encodeWatermarkMetadataTag,
  type WatermarkPayload,
} from '../../../platform/watermark';
import type { Result, SlideDeckPayload, SlidesError } from '../types/slides.types';
import { preloadDeckFonts, type SlideRasterizerFn } from './slideRasterizer';

/**
 * Exports every slide as a high-resolution PNG packaged into a .zip archive via JSZip.
 */
export async function exportDeckToPngZip(
  deck: SlideDeckPayload,
  _title: string,
  rasterizeSlide: SlideRasterizerFn,
  onProgress: (pct: number) => void,
  signal: AbortSignal,
  watermarkPayload?: WatermarkPayload,
): Promise<Result<Blob, SlidesError>> {
  if (signal.aborted) {
    return {
      ok: false,
      error: { code: 'EXPORT_ABORTED', message: '已取消 PNG ZIP 匯出。', recoverable: true },
    };
  }

  try {
    onProgress(5);
    await preloadDeckFonts(deck);

    if (signal.aborted) {
      return {
        ok: false,
        error: { code: 'EXPORT_ABORTED', message: '已取消 PNG ZIP 匯出。', recoverable: true },
      };
    }

    const JSZipModule = await import('jszip');
    const JSZipCtor = JSZipModule.default;
    const zip = new JSZipCtor();
    const invisibleWatermark = watermarkPayload ?? createWatermarkPayload('slides');

    const total = Math.max(1, deck.slides.length);

    for (let i = 0; i < deck.slides.length; i += 1) {
      if (signal.aborted) {
        return {
          ok: false,
          error: { code: 'EXPORT_ABORTED', message: '已取消 PNG ZIP 匯出。', recoverable: true },
        };
      }

      const slide = deck.slides[i];
      let pngDataUrl: string;
      try {
        pngDataUrl = await rasterizeSlide(slide.id, i, signal);
      } catch (err) {
        if (signal.aborted) {
          return {
            ok: false,
            error: { code: 'EXPORT_ABORTED', message: '已取消 PNG ZIP 匯出。', recoverable: true },
          };
        }
        const detail = err instanceof Error ? err.message : '未知錯誤';
        return {
          ok: false,
          error: {
            code: 'RASTERIZE_FAILED',
            message: `第 ${i + 1} 頁匯出 PNG 失敗（${detail}）。`,
            recoverable: true,
          },
        };
      }

      const { pngBytes } = await embedWatermarkIntoPngDataUrl(pngDataUrl, invisibleWatermark);
      const fileName = `slide-${String(i + 1).padStart(2, '0')}.png`;
      zip.file(fileName, pngBytes);

      onProgress(Math.round(10 + ((i + 1) / total) * 75));
    }

    if (signal.aborted) {
      return {
        ok: false,
        error: { code: 'EXPORT_ABORTED', message: '已取消 PNG ZIP 匯出。', recoverable: true },
      };
    }

    const blob = await zip.generateAsync(
      {
        type: 'blob',
        comment: encodeWatermarkMetadataTag(invisibleWatermark),
      },
      (meta) => {
        onProgress(Math.round(85 + meta.percent * 0.14));
      },
    );

    if (signal.aborted) {
      return {
        ok: false,
        error: { code: 'EXPORT_ABORTED', message: '已取消 PNG ZIP 匯出。', recoverable: true },
      };
    }

    onProgress(100);
    return { ok: true, value: blob };
  } catch (err) {
    const detail = err instanceof Error ? err.message : '未知錯誤';
    return {
      ok: false,
      error: {
        code: 'RASTERIZE_FAILED',
        message: `PNG ZIP 打包失敗（${detail}）。`,
        recoverable: true,
      },
    };
  }
}
