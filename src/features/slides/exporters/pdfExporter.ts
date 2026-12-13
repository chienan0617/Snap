import {
  createWatermarkPayload,
  embedWatermarkIntoPngDataUrl,
  encodeWatermarkMetadataTag,
  type WatermarkPayload,
} from '../../../platform/watermark';
import { getSlideLogicalSize } from '../engine/slideGeometry';
import type { Result, SlideDeckPayload, SlidesError } from '../types/slides.types';
import { preloadDeckFonts, type SlideRasterizerFn } from './slideRasterizer';

/**
 * Exports a SlideDeckPayload to a high-resolution multi-page PDF Blob
 * by rasterizing each clean slide stage node and embedding into jsPDF.
 */
export async function exportDeckToPdf(
  deck: SlideDeckPayload,
  title: string,
  rasterizeSlide: SlideRasterizerFn,
  onProgress: (pct: number) => void,
  signal: AbortSignal,
  watermarkPayload?: WatermarkPayload,
): Promise<Result<Blob, SlidesError>> {
  if (signal.aborted) {
    return {
      ok: false,
      error: { code: 'EXPORT_ABORTED', message: '已取消 PDF 匯出。', recoverable: true },
    };
  }

  try {
    onProgress(5);
    await preloadDeckFonts(deck);

    if (signal.aborted) {
      return {
        ok: false,
        error: { code: 'EXPORT_ABORTED', message: '已取消 PDF 匯出。', recoverable: true },
      };
    }

    const { jsPDF } = await import('jspdf');
    const logicalSize = getSlideLogicalSize(deck.aspectRatio);
    const orientation: 'landscape' | 'portrait' =
      logicalSize.width >= logicalSize.height ? 'landscape' : 'portrait';

    const pdf = new jsPDF({
      orientation,
      unit: 'px',
      format: [logicalSize.width, logicalSize.height],
      hotfixes: ['px_scaling'],
      compress: true,
    });
    const invisibleWatermark = watermarkPayload ?? createWatermarkPayload('slides');
    pdf.setProperties({
      title: title.trim() || 'CA Studio 簡報',
      creator: 'CA Studio Slides Studio',
      keywords: encodeWatermarkMetadataTag(invisibleWatermark),
    });

    const total = Math.max(1, deck.slides.length);

    for (let i = 0; i < deck.slides.length; i += 1) {
      if (signal.aborted) {
        return {
          ok: false,
          error: { code: 'EXPORT_ABORTED', message: '已取消 PDF 匯出。', recoverable: true },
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
            error: { code: 'EXPORT_ABORTED', message: '已取消 PDF 匯出。', recoverable: true },
          };
        }
        const detail = err instanceof Error ? err.message : '未知錯誤';
        return {
          ok: false,
          error: {
            code: 'RASTERIZE_FAILED',
            message: `第 ${i + 1} 頁光柵化失敗（${detail}），請檢查跨網域圖片或稍後再試。`,
            recoverable: true,
          },
        };
      }

      if (signal.aborted) {
        return {
          ok: false,
          error: { code: 'EXPORT_ABORTED', message: '已取消 PDF 匯出。', recoverable: true },
        };
      }

      if (i > 0) {
        pdf.addPage([logicalSize.width, logicalSize.height], orientation);
      }
      const { dataUrl: watermarkedPngDataUrl } = await embedWatermarkIntoPngDataUrl(
        pngDataUrl,
        invisibleWatermark,
      );
      pdf.addImage(
        watermarkedPngDataUrl,
        'PNG',
        0,
        0,
        logicalSize.width,
        logicalSize.height,
        undefined,
        'FAST',
      );
      onProgress(Math.round(10 + ((i + 1) / total) * 85));
    }

    const blob = pdf.output('blob');
    onProgress(100);
    return { ok: true, value: blob };
  } catch (err) {
    const detail = err instanceof Error ? err.message : '未知錯誤';
    return {
      ok: false,
      error: {
        code: 'RASTERIZE_FAILED',
        message: `PDF 封裝失敗（${detail}）。`,
        recoverable: true,
      },
    };
  }
}
