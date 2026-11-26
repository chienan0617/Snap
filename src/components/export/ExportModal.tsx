import { useEffect, useState } from 'react';
import { Check, Copy, Download, Loader2, Share2, ShieldCheck, X } from 'lucide-react';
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
import { useEditorStore } from '../../store/useEditorStore';
import type { ExportFormat, ExportScale } from '../../types/editor';

export function ExportModal() {
  const open = useEditorStore((s) => s.exportModalOpen);
  const doc = useEditorStore((s) => s.doc);
  const setExportModalOpen = useEditorStore((s) => s.setExportModalOpen);
  const showToast = useEditorStore((s) => s.showToast);

  const [format, setFormat] = useState<ExportFormat>('png');
  const [scale, setScale] = useState<ExportScale>(1);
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
      return;
    }

    let cancelled = false;
    setRendering(true);
    setErrorMessage(null);

    const run = async () => {
      try {
        let sourceImg: HTMLImageElement | null = null;
        if (doc.photoSrc) {
          sourceImg = getCachedImage(doc.photoSrc) ?? (await loadImageElement(doc.photoSrc));
        }

        const rendered = await renderExportCanvas(doc, sourceImg, scale);
        if (cancelled) return;

        setResult(rendered);
        setPreviewUrl(rendered.canvas.toDataURL('image/jpeg', 0.9));
      } catch {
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
  }, [open, doc, scale]);

  if (!open) return null;

  const handleDownload = async () => {
    if (!result || busyAction) return;
    setBusyAction(true);
    try {
      const blob = await exportCanvasToBlob(result.canvas, format);
      const filename = buildExportFileName(doc.photoName, format);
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
      const blob = await exportCanvasToBlob(result.canvas, format);
      const filename = buildExportFileName(doc.photoName, format);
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
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-6 bg-[#050609]/76 backdrop-blur-md"
      onClick={() => setExportModalOpen(false)}
    >
      <div
        className="w-full sm:max-w-2xl max-h-[92dvh] overflow-y-auto studio-scroll rounded-t-3xl sm:rounded-3xl glass-panel p-5 sm:p-6 safe-bottom"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-white/10">
          <div>
            <h2 id="export-modal-title" className="text-base font-semibold text-[#F4F5F7]">
              {COPY.exportModal.title}
            </h2>
            <p className="mt-1 text-xs text-[#B4B8C2]">{COPY.exportModal.subtitle}</p>
          </div>
          <button
            type="button"
            aria-label={COPY.exportModal.close}
            onClick={() => setExportModalOpen(false)}
            className="w-10 h-10 rounded-full glass-capsule flex items-center justify-center text-[#B4B8C2] hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-[1fr_240px] gap-5 items-start">
          {/* Live watermarked preview */}
          <div className="w-full rounded-2xl bg-[#0B0C10]/85 border border-white/10 p-3 flex flex-col items-center justify-center min-h-[260px] sm:min-h-[340px]">
            {rendering ? (
              <div className="flex flex-col items-center gap-2.5 text-[#B4B8C2]">
                <Loader2 className="w-6 h-6 animate-spin" strokeWidth={1.75} aria-hidden="true" />
                <span className="text-xs">{COPY.exportModal.rendering}</span>
              </div>
            ) : errorMessage ? (
              <p className="text-xs text-red-400 text-center px-4">{errorMessage}</p>
            ) : previewUrl ? (
              <img
                src={previewUrl}
                alt="含右下角 CA 浮水印的匯出成品預覽"
                className="max-h-[320px] sm:max-h-[380px] w-auto object-contain rounded-lg shadow-[0_12px_32px_rgba(0,0,0,0.65)]"
              />
            ) : null}

            {result && !rendering && (
              <div className="mt-3 w-full flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-[#B4B8C2]">
                <span className="font-numeric">
                  {result.width} × {result.height} px
                </span>
                <span className="inline-flex items-center gap-1.5 text-[#B4B8C2]">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#F4F5F7]" strokeWidth={1.75} aria-hidden="true" />
                  <span>
                    {result.watermarkTheme.mode === 'dark-on-light'
                      ? '右下偏亮 · 已適配深色 CA 浮水印'
                      : '右下偏暗 · 已適配淺色 CA 浮水印'}
                  </span>
                </span>
              </div>
            )}
          </div>

          {/* Export options & actions */}
          <div className="space-y-4">
            <div className="space-y-2">
              <span className="block text-xs font-medium text-[#B4B8C2]">
                {COPY.exportModal.formatLabel}
              </span>
              <div className="grid grid-cols-2 gap-2">
                {(['png', 'jpeg'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    aria-pressed={format === fmt}
                    onClick={() => setFormat(fmt)}
                    className={`min-h-[42px] rounded-xl text-xs font-medium cursor-pointer glass-capsule ${
                      format === fmt ? 'glass-capsule-active text-white' : 'text-[#B4B8C2]'
                    }`}
                  >
                    {fmt === 'png' ? 'PNG 無損' : 'JPEG 92%'}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-medium text-[#B4B8C2]">
                {COPY.exportModal.resolutionLabel}
              </span>
              <div className="grid grid-cols-1 gap-2">
                {([1, 2] as const).map((sc) => (
                  <button
                    key={sc}
                    type="button"
                    aria-pressed={scale === sc}
                    onClick={() => setScale(sc)}
                    className={`min-h-[42px] px-3 rounded-xl flex items-center justify-between text-xs font-medium cursor-pointer glass-capsule ${
                      scale === sc ? 'glass-capsule-active text-white' : 'text-[#B4B8C2]'
                    }`}
                  >
                    <span>{sc === 1 ? COPY.exportModal.scale1x : COPY.exportModal.scale2x}</span>
                    <span className="font-numeric text-[11px]">{sc}x</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="h-px bg-white/10" />

            <div className="space-y-2">
              <button
                type="button"
                disabled={rendering || !result || busyAction}
                onClick={handleDownload}
                className="w-full min-h-[46px] px-4 rounded-full bg-[#F4F5F7] text-[#0B0C10] text-sm font-semibold flex items-center justify-center gap-2 hover:bg-white active:scale-[0.98] disabled:opacity-45 transition-all cursor-pointer"
              >
                <Download className="w-4 h-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                <span>{COPY.exportModal.download}</span>
              </button>

              <button
                type="button"
                disabled={rendering || !result || busyAction}
                onClick={handleCopy}
                className="w-full min-h-[44px] px-4 rounded-full glass-capsule text-[#F4F5F7] text-xs font-medium flex items-center justify-center gap-2 disabled:opacity-45 cursor-pointer"
              >
                {copiedFlag ? (
                  <>
                    <Check className="w-4 h-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                    <span>{COPY.exportModal.copied}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span>{COPY.exportModal.copy}</span>
                  </>
                )}
              </button>

              {webShareSupported && (
                <button
                  type="button"
                  disabled={rendering || !result || busyAction}
                  onClick={handleShare}
                  className="w-full min-h-[44px] px-4 rounded-full glass-capsule text-[#F4F5F7] text-xs font-medium flex items-center justify-center gap-2 disabled:opacity-45 cursor-pointer"
                >
                  <Share2 className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>{COPY.exportModal.share}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
