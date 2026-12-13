import { useEffect, useState } from 'react';
import { Check, Copy, Download, Loader2, Share2, X } from 'lucide-react';
import { COPY } from '../../constants/copy.zh-TW';
import {
  buildExportFileName,
  canUseWebShareFiles,
  copyCanvasToClipboard,
  exportCanvasToBlob,
  renderExportCanvas,
  shareBlobViaWebShare,
  triggerBlobDownload,
  type RenderedExportResult,
} from '../../engine/exportPipeline';
import { getCachedImage, loadImageElement } from '../../engine/imageLoader';
import { createWatermarkPayload } from '../../platform/watermark';
import { debugLogger, extractErrorInfo } from '../../services/debugLogger';
import { useEditorStore } from '../../store/useEditorStore';

export function ExportModal() {
  const open = useEditorStore((s) => s.exportModalOpen);
  const doc = useEditorStore((s) => s.doc);
  const setExportModalOpen = useEditorStore((s) => s.setExportModalOpen);
  const showToast = useEditorStore((s) => s.showToast);

  const [includeWatermark, setIncludeWatermark] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [result, setResult] = useState<RenderedExportResult | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [copiedFlag, setCopiedFlag] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  const webShareSupported = canUseWebShareFiles();

  useEffect(() => {
    if (!open) {
      setResult(null);
      setPreviewUrl(null);
      setErrorMessage(null);
      setCopiedFlag(false);
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setExportModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, setExportModalOpen]);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    setRendering(true);
    setErrorMessage(null);

    const run = async () => {
      try {
        let sourceImg: HTMLImageElement | null = null;
        if (doc.photoSrc) {
          sourceImg = getCachedImage(doc.photoSrc) ?? (await loadImageElement(doc.photoSrc));
        }

        // Fixed lossless PNG at 1x resolution with optional watermark (default OFF)
        const rendered = await renderExportCanvas(doc, sourceImg, 1, includeWatermark);
        if (cancelled) return;

        setResult(rendered);
        setPreviewUrl(rendered.canvas.toDataURL('image/png'));
      } catch (err) {
        const info = extractErrorInfo(err);
        debugLogger.error(
          'export',
          'renderExportCanvas',
          '匯出合成畫布失敗',
          `${info.name}: ${info.message}`,
          { ratioId: doc.ratioId, pipCount: doc.pipLayers.length, stack: info.stack },
        );
        if (!cancelled) {
          setErrorMessage(COPY.exportModal.exportError);
        }
      } finally {
        if (!cancelled) setRendering(false);
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [open, doc, includeWatermark]);

  if (!open) return null;

  const handleDownload = async () => {
    if (!result || busyAction) return;
    setBusyAction(true);
    try {
      const watermark = createWatermarkPayload('photo');
      const blob = await exportCanvasToBlob(result.canvas, 'png', watermark);
      const filename = buildExportFileName(doc.photoName, 'png', watermark.hexId);
      triggerBlobDownload(blob, filename);
      showToast(COPY.toasts.downloaded, 'success');
    } catch {
      showToast(COPY.exportModal.exportError, 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleCopy = async () => {
    if (!result || busyAction) return;
    setBusyAction(true);
    try {
      const ok = await copyCanvasToClipboard(result.canvas);
      if (ok) {
        setCopiedFlag(true);
        showToast(COPY.toasts.copied, 'success');
        window.setTimeout(() => setCopiedFlag(false), 2000);
      } else {
        showToast(COPY.exportModal.copyUnsupported, 'error');
      }
    } catch {
      showToast(COPY.exportModal.copyUnsupported, 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleShare = async () => {
    if (!result || busyAction) return;
    setBusyAction(true);
    try {
      const watermark = createWatermarkPayload('photo');
      const blob = await exportCanvasToBlob(result.canvas, 'png', watermark);
      const filename = buildExportFileName(doc.photoName, 'png', watermark.hexId);
      await shareBlobViaWebShare(blob, filename);
      showToast(COPY.toasts.shared, 'success');
    } catch (err) {
      if ((err as DOMException)?.name !== 'AbortError') {
        showToast(COPY.exportModal.exportError, 'error');
      }
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-5 bg-[#050609]/76 backdrop-blur-md animate-backdrop-in"
      onClick={() => setExportModalOpen(false)}
    >
      <div
        className="w-full sm:max-w-[420px] max-h-[92dvh] overflow-y-auto studio-scroll rounded-t-[28px] sm:rounded-[28px] glass-panel px-5 pt-3.5 pb-5 sm:p-5 safe-bottom animate-modal-in space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile grab indicator */}
        <div
          aria-hidden="true"
          className="w-9 h-1 rounded-full bg-white/18 mx-auto sm:hidden"
        />

        {/* Minimal header: Title + PNG 1x dimensions pill + Close */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <h2 id="export-modal-title" className="text-[15px] font-semibold text-[#F4F5F7]">
              {COPY.exportModal.title}
            </h2>
            {result && (
              <span className="px-2 py-0.5 rounded-full bg-white/[0.07] border border-white/10 font-numeric text-[11px] text-[#C5C9D4] shrink-0">
                PNG · {result.width}×{result.height}
              </span>
            )}
          </div>

          <button
            type="button"
            aria-label={COPY.exportModal.close}
            onClick={() => setExportModalOpen(false)}
            className="w-9 h-9 rounded-full glass-capsule flex items-center justify-center text-[#C5C9D4] hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
          </button>
        </div>

        {/* Hero live preview gallery */}
        <div className="relative w-full rounded-2xl bg-[#0B0C10] border border-white/[0.08] p-3.5 flex items-center justify-center min-h-[240px]">
          {errorMessage ? (
            <p className="text-xs text-red-400 text-center px-4">{errorMessage}</p>
          ) : previewUrl ? (
            <img
              src={previewUrl}
              alt="匯出預覽"
              className={`max-h-[42dvh] w-auto object-contain rounded-lg shadow-[0_18px_48px_-12px_rgba(0,0,0,0.85)] transition-opacity duration-150 ${
                rendering ? 'opacity-75' : 'opacity-100'
              }`}
            />
          ) : (
            <div className="flex flex-col items-center gap-2 text-[#A6ABB8]">
              <Loader2 className="w-5 h-5 animate-spin" strokeWidth={1.75} aria-hidden="true" />
              <span className="text-xs">{COPY.exportModal.rendering}</span>
            </div>
          )}
        </div>

        {/* Single quiet toggle row: Watermark (default OFF) */}
        <button
          type="button"
          role="switch"
          aria-checked={includeWatermark}
          onClick={() => setIncludeWatermark((prev) => !prev)}
          className="w-full px-4 py-3 rounded-2xl bg-white/[0.04] hover:bg-white/[0.07] border border-white/[0.09] flex items-center justify-between gap-3 transition-colors cursor-pointer"
        >
          <span className="text-[13px] font-medium text-[#F4F5F7]">
            {COPY.exportModal.watermarkLabel}
          </span>
          <span
            aria-hidden="true"
            className={`relative w-11 h-6 rounded-full transition-colors duration-200 shrink-0 ${
              includeWatermark ? 'bg-[#F4F5F7]' : 'bg-white/16'
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full transition-transform duration-200 shadow-sm ${
                includeWatermark
                  ? 'translate-x-5 bg-[#0B0C10]'
                  : 'translate-x-0 bg-[#F4F5F7]'
              }`}
            />
          </span>
        </button>

        {/* Action dock: Primary Download PNG + Secondary Copy / Share */}
        <div className="space-y-2">
          <button
            type="button"
            disabled={rendering || !result || busyAction}
            onClick={handleDownload}
            className="w-full min-h-[48px] px-5 rounded-full btn-primary-ivory text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-45 cursor-pointer"
          >
            <Download className="w-4 h-4 shrink-0" strokeWidth={2} aria-hidden="true" />
            <span>{COPY.exportModal.download}</span>
          </button>

          <div className={`grid gap-2 ${webShareSupported ? 'grid-cols-2' : 'grid-cols-1'}`}>
            <button
              type="button"
              disabled={rendering || !result || busyAction}
              onClick={handleCopy}
              className="min-h-[42px] px-4 rounded-full glass-capsule text-[#F4F5F7] text-xs font-medium flex items-center justify-center gap-1.5 disabled:opacity-45 cursor-pointer"
            >
              {copiedFlag ? (
                <>
                  <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2.2} aria-hidden="true" />
                  <span>{COPY.exportModal.copied}</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>{COPY.exportModal.copy}</span>
                </>
              )}
            </button>

            {webShareSupported && (
              <button
                type="button"
                disabled={rendering || !result || busyAction}
                onClick={handleShare}
                className="min-h-[42px] px-4 rounded-full glass-capsule text-[#F4F5F7] text-xs font-medium flex items-center justify-center gap-1.5 disabled:opacity-45 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>{COPY.exportModal.share}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
