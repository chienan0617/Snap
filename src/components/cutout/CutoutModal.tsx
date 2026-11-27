import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Copy,
  Loader2,
  RefreshCw,
  Scissors,
  Terminal,
  X,
} from 'lucide-react';
import { COPY } from '../../constants/copy.zh-TW';
import {
  loadBlobAsImage,
  preprocessForCutout,
  renderCutoutWithOutline,
} from '../../engine/cutoutProcessor';
import { debugLogger, extractErrorInfo } from '../../services/debugLogger';
import {
  PhotoStudioApiError,
  requestBackgroundRemoval,
} from '../../services/photoStudioApi';
import { useEditorStore } from '../../store/useEditorStore';
import type { SavedCutoutRecord } from '../../types/cutout';
import { StudioColorTrigger } from '../ui/StudioColorPicker';

interface CutoutModalProps {
  onSaveToLibrary: (record: SavedCutoutRecord) => Promise<void>;
  onRefreshQuota: () => Promise<void>;
}

type ModalPhase = 'preprocessing' | 'uploading' | 'ready' | 'error';

interface CutoutErrorDiagnostic {
  stage: string;
  code: string;
  status?: number;
  reason: string;
  url?: string;
  requestId?: string;
  durationMs?: number;
}

export function CutoutModal({ onSaveToLibrary, onRefreshQuota }: CutoutModalProps) {
  const session = useEditorStore((s) => s.cutoutModalSession);
  const quota = useEditorStore((s) => s.cutoutQuota);
  const closeCutoutModal = useEditorStore((s) => s.closeCutoutModal);
  const setCutoutQuota = useEditorStore((s) => s.setCutoutQuota);
  const addCutoutLayer = useEditorStore((s) => s.addCutoutLayer);
  const replacePipWithCutout = useEditorStore((s) => s.replacePipWithCutout);
  const setMobileSheetOpen = useEditorStore((s) => s.setMobileSheetOpen);
  const setDebugDrawerOpen = useEditorStore((s) => s.setDebugDrawerOpen);
  const showToast = useEditorStore((s) => s.showToast);

  const [phase, setPhase] = useState<ModalPhase>('preprocessing');
  const [sourcePreviewUrl, setSourcePreviewUrl] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorDiag, setErrorDiag] = useState<CutoutErrorDiagnostic | null>(null);
  const [copiedDiag, setCopiedDiag] = useState(false);
  const [runNonce, setRunNonce] = useState(0);

  // Raw cutout output from Cloudflare Images
  const [rawPngBlob, setRawPngBlob] = useState<Blob | null>(null);
  const [cutoutImg, setCutoutImg] = useState<HTMLImageElement | null>(null);

  // IG-style sticker outline controls (default enabled with crisp white border)
  const [outlineEnabled, setOutlineEnabled] = useState(true);
  const [outlineWidth, setOutlineWidth] = useState(8);
  const [outlineColor, setOutlineColor] = useState('#FFFFFF');

  // Rendered result (with or without outline)
  const [rendered, setRendered] = useState<{
    blob: Blob;
    dataUrl: string;
    width: number;
    height: number;
  } | null>(null);
  const [saving, setSaving] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  const handleCancelAndClose = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    closeCutoutModal();
  }, [closeCutoutModal]);

  // Escape key closes modal cleanly
  useEffect(() => {
    if (!session) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleCancelAndClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [session, handleCancelAndClose]);

  // Run preprocessing -> Cloudflare Images segmentation whenever session starts or retries
  useEffect(() => {
    if (!session) {
      setSourcePreviewUrl(null);
      setRawPngBlob(null);
      setCutoutImg(null);
      setRendered(null);
      setErrorMessage(null);
      setErrorDiag(null);
      setCopiedDiag(false);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    abortRef.current = controller;

    setPhase('preprocessing');
    setErrorMessage(null);
    setErrorDiag(null);
    setCopiedDiag(false);
    setRawPngBlob(null);
    setCutoutImg(null);
    setRendered(null);
    setOutlineEnabled(true);
    setOutlineWidth(8);
    setOutlineColor('#FFFFFF');

    const run = async () => {
      let currentStage = 'cutout.preprocess';
      try {
        const pre = await preprocessForCutout(session.sourceBlob);
        if (cancelled) return;
        setSourcePreviewUrl(pre.previewDataUrl);
        setPhase('uploading');
        currentStage = 'POST /photoStudio/removeBg';

        const { pngBlob, quota: nextQuota } = await requestBackgroundRemoval(
          pre.blob,
          controller.signal,
        );
        if (cancelled) return;

        if (nextQuota) {
          setCutoutQuota(nextQuota);
        } else {
          void onRefreshQuota();
        }

        currentStage = 'cutout.decodePng';
        const img = await loadBlobAsImage(pngBlob);
        if (cancelled) return;

        setRawPngBlob(pngBlob);
        setCutoutImg(img);
        setPhase('ready');
      } catch (err) {
        if (cancelled) return;
        if (err instanceof PhotoStudioApiError) {
          if (err.code === 'ABORTED') {
            closeCutoutModal();
            return;
          }
          if (err.code === 'RATE_LIMITED') {
            void onRefreshQuota();
          }
          setErrorMessage(err.userMessage);
          setErrorDiag({
            stage: err.stage,
            code: err.serverCode ?? err.code,
            status: err.status,
            reason: err.causeDetail ?? err.serverMessage ?? err.userMessage,
            url: err.url,
            requestId: err.requestId,
            durationMs: err.durationMs,
          });
          showToast(err.userMessage, 'error');
        } else {
          const info = extractErrorInfo(err);
          debugLogger.error(
            'cutout.modal',
            currentStage,
            '去背流程發生非預期錯誤',
            `${info.name}: ${info.message}`,
            { stack: info.stack },
          );
          const fallback = '去背處理失敗，請重新嘗試（本次未扣次數）。';
          setErrorMessage(fallback);
          setErrorDiag({
            stage: currentStage,
            code: info.name,
            reason: info.message,
          });
          showToast(fallback, 'error');
        }
        setPhase('error');
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
      }
    };

    void run();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [session, runNonce, closeCutoutModal, onRefreshQuota, setCutoutQuota, showToast]);

  // Re-render transparent cutout with sticker outline whenever outline parameters change
  useEffect(() => {
    if (!cutoutImg || phase !== 'ready') return;
    let cancelled = false;

    const timer = window.setTimeout(() => {
      void renderCutoutWithOutline(cutoutImg, {
        enabled: outlineEnabled,
        width: outlineWidth,
        color: outlineColor,
      })
        .then((res) => {
          if (!cancelled) setRendered(res);
        })
        .catch((err) => {
          const info = extractErrorInfo(err);
          debugLogger.error(
            'cutout.outline',
            'renderCutoutWithOutline',
            '貼紙描邊合成失敗',
            `${info.name}: ${info.message}`,
            { outlineEnabled, outlineWidth, outlineColor },
          );
        });
    }, 35);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [cutoutImg, phase, outlineEnabled, outlineWidth, outlineColor]);

  if (!session) return null;

  const persistLibraryRecord = async () => {
    if (!rawPngBlob || !rendered) return;
    const record: SavedCutoutRecord = {
      id: `cut_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      createdAt: Date.now(),
      pngBlob: rawPngBlob,
      outlinedBlob: rendered.blob,
      width: rendered.width,
      height: rendered.height,
      outlineEnabled,
      outlineWidth,
      outlineColor,
    };
    await onSaveToLibrary(record);
  };

  const handleConfirmCanvas = async () => {
    if (!rendered || saving) return;
    setSaving(true);
    try {
      try {
        await persistLibraryRecord();
      } catch (err) {
        const info = extractErrorInfo(err);
        debugLogger.warn(
          'storage.cutoutLibrary',
          'saveCutout',
          '去背貼圖已加入畫布，但存入本機貼圖庫失敗',
          `${info.name}: ${info.message}`,
        );
      }
      if (session.replacePipId) {
        replacePipWithCutout(session.replacePipId, {
          src: rendered.dataUrl,
          width: rendered.width,
          height: rendered.height,
        });
        showToast(COPY.cutout.replacedOnCanvas, 'success');
      } else {
        addCutoutLayer({
          src: rendered.dataUrl,
          width: rendered.width,
          height: rendered.height,
        });
        showToast(COPY.cutout.addedToCanvas, 'success');
      }
      setMobileSheetOpen(false);
      closeCutoutModal();
    } finally {
      setSaving(false);
    }
  };

  const handleSaveOnly = async () => {
    if (!rendered || saving) return;
    setSaving(true);
    try {
      await persistLibraryRecord();
      showToast(COPY.cutout.savedToLibrary, 'success');
      closeCutoutModal();
    } catch (err) {
      const info = extractErrorInfo(err);
      debugLogger.error(
        'storage.cutoutLibrary',
        'saveCutout',
        '儲存去背貼圖至本機失敗',
        `${info.name}: ${info.message}`,
      );
      showToast('儲存去背貼圖失敗，請檢查瀏覽器儲存空間。', 'error');
    } finally {
      setSaving(false);
    }
  };

  const isWorking = phase === 'preprocessing' || phase === 'uploading';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cutout-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-5 bg-[#050609]/76 backdrop-blur-md animate-backdrop-in"
      onClick={handleCancelAndClose}
    >
      <div
        className="w-full sm:max-w-[440px] max-h-[92dvh] overflow-y-auto studio-scroll rounded-t-[28px] sm:rounded-[28px] glass-panel px-5 pt-3.5 pb-5 sm:p-5 safe-bottom animate-modal-in space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile grab handle */}
        <div
          aria-hidden="true"
          className="w-9 h-1 rounded-full bg-white/18 mx-auto sm:hidden"
        />

        {/* Header: Title + Quiet Quota Badge + Close */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Scissors className="w-4 h-4 text-[#F4F5F7] shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <h2 id="cutout-modal-title" className="text-[15px] font-semibold text-[#F4F5F7] truncate">
              {COPY.cutout.title}
            </h2>
            {quota && (
              <span className="px-2 py-0.5 rounded-full bg-white/[0.07] border border-white/10 font-numeric text-[11px] text-[#C5C9D4] shrink-0">
                {COPY.cutout.quotaLabel} {quota.remaining}/{quota.limit}
              </span>
            )}
          </div>

          <button
            type="button"
            aria-label={COPY.exportModal.close}
            onClick={handleCancelAndClose}
            className="w-9 h-9 rounded-full glass-capsule flex items-center justify-center text-[#C5C9D4] hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
          </button>
        </div>

        {/* Stage: Shimmer Scan Preview (Processing) / Checkerboard Preview (Ready) / Error */}
        <div
          className={`relative w-full rounded-2xl border border-white/10 overflow-hidden flex items-center justify-center min-h-[250px] max-h-[42dvh] p-4 ${
            phase === 'ready' ? 'cutout-checkerboard' : 'bg-[#0B0C10]'
          }`}
        >
          {isWorking ? (
            <div className="relative flex flex-col items-center justify-center w-full h-full min-h-[218px]">
              {sourcePreviewUrl && (
                <img
                  src={sourcePreviewUrl}
                  alt=""
                  aria-hidden="true"
                  className="max-h-[34dvh] w-auto object-contain rounded-xl opacity-55"
                />
              )}
              {/* Frosted Shimmer Scan Beam */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-transparent via-white/25 to-transparent animate-cutout-scan"
              />
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5">
                <div className="px-4 py-2 rounded-full glass-bar flex items-center gap-2 text-xs font-medium text-[#F4F5F7]">
                  <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.9} aria-hidden="true" />
                  <span>
                    {phase === 'preprocessing' ? COPY.cutout.preprocessing : COPY.cutout.processing}
                  </span>
                </div>
              </div>
            </div>
          ) : phase === 'error' ? (
            <div className="py-4 px-2 w-full flex flex-col items-center text-center gap-3">
              <p className="text-xs leading-relaxed text-[#E6E8EE] max-w-[320px]">
                {errorMessage}
              </p>

              {errorDiag && (
                <div className="w-full text-left rounded-xl bg-red-500/[0.08] border border-red-400/25 p-3 space-y-1.5 text-[11px]">
                  <div className="flex items-center justify-between gap-2 text-red-200 font-semibold">
                    <span>{COPY.cutout.errorDetailTitle}</span>
                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-red-500/20">
                      {errorDiag.status ? `HTTP ${errorDiag.status} · ` : ''}
                      {errorDiag.code}
                    </span>
                  </div>
                  <div className="text-[#D2D6E0] leading-relaxed break-all">
                    <span className="text-[#A6ABB8]">{COPY.cutout.errorLocationLabel}：</span>
                    <span className="font-mono text-[#F4F5F7]">{errorDiag.stage}</span>
                  </div>
                  <div className="text-red-100 leading-relaxed break-words">
                    <span className="text-red-200/80">{COPY.cutout.errorReasonLabel}：</span>
                    {errorDiag.reason}
                  </div>
                  {errorDiag.url && (
                    <div className="text-[#C5C9D4] leading-relaxed break-all font-mono text-[10px]">
                      <span className="text-[#A6ABB8] font-sans text-[11px]">
                        {COPY.cutout.errorEndpointLabel}：
                      </span>
                      {errorDiag.url}
                    </div>
                  )}
                  {errorDiag.requestId && (
                    <div className="text-[#C5C9D4] font-mono text-[10px] break-all">
                      <span className="text-[#A6ABB8] font-sans text-[11px]">
                        {COPY.cutout.errorRequestIdLabel}：
                      </span>
                      {errorDiag.requestId}
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setRunNonce((n) => n + 1)}
                  className="min-h-[38px] px-4 rounded-full btn-primary-ivory text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                  <span>{COPY.cutout.retry}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDebugDrawerOpen(true)}
                  className="min-h-[38px] px-3.5 rounded-full glass-capsule text-xs font-medium text-[#F4F5F7] flex items-center gap-1.5 cursor-pointer"
                >
                  <Terminal className="w-3.5 h-3.5" strokeWidth={1.8} aria-hidden="true" />
                  <span>{COPY.cutout.openDebugLogs}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard
                      ?.writeText(debugLogger.formatReportText())
                      .then(() => {
                        setCopiedDiag(true);
                        showToast(COPY.cutout.diagnosticsCopied, 'success');
                        window.setTimeout(() => setCopiedDiag(false), 1800);
                      })
                      .catch(() => setDebugDrawerOpen(true));
                  }}
                  className="min-h-[38px] px-3.5 rounded-full glass-capsule text-xs font-medium text-[#C5C9D4] hover:text-white flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedDiag ? (
                    <Check className="w-3.5 h-3.5 text-emerald-300" strokeWidth={2.2} aria-hidden="true" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" strokeWidth={1.8} aria-hidden="true" />
                  )}
                  <span>{COPY.cutout.copyDiagnostics}</span>
                </button>
              </div>
            </div>
          ) : rendered ? (
            <img
              src={rendered.dataUrl}
              alt="AI 去背透明預覽"
              className="max-h-[36dvh] w-auto object-contain drop-shadow-[0_12px_28px_rgba(0,0,0,0.65)]"
            />
          ) : (
            <Loader2 className="w-5 h-5 animate-spin text-[#A6ABB8]" strokeWidth={1.75} aria-hidden="true" />
          )}
        </div>

        {/* Sticker Outline Controls (shown when segmentation succeeds) */}
        {phase === 'ready' && (
          <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/[0.09] space-y-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[13px] font-medium text-[#F4F5F7]">
                {COPY.cutout.outlineToggle}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={outlineEnabled}
                aria-label={COPY.cutout.outlineToggle}
                onClick={() => setOutlineEnabled((prev) => !prev)}
                className={`relative w-11 h-6 rounded-full transition-colors duration-200 shrink-0 cursor-pointer ${
                  outlineEnabled ? 'bg-[#F4F5F7]' : 'bg-white/16'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full transition-transform duration-200 shadow-sm ${
                    outlineEnabled
                      ? 'translate-x-5 bg-[#0B0C10]'
                      : 'translate-x-0 bg-[#F4F5F7]'
                  }`}
                />
              </button>
            </div>

            {outlineEnabled && (
              <div className="flex items-center gap-3 pt-1 border-t border-white/10">
                <StudioColorTrigger
                  value={outlineColor}
                  title={COPY.cutout.outlineColor}
                  ariaLabel={COPY.cutout.outlineColor}
                  sizeClass="w-8 h-8"
                  onChange={setOutlineColor}
                />
                <div className="flex-1 space-y-0.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <label htmlFor="cutout-outline-width" className="text-[#C5C9D4]">
                      {COPY.cutout.outlineWidth}
                    </label>
                    <span className="font-numeric text-[#F4F5F7]">{outlineWidth}px</span>
                  </div>
                  <input
                    id="cutout-outline-width"
                    type="range"
                    min={0}
                    max={16}
                    step={1}
                    value={outlineWidth}
                    onChange={(e) => setOutlineWidth(Number(e.target.value))}
                    className="obsidian-slider"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* Footer Actions */}
        {isWorking ? (
          <button
            type="button"
            onClick={handleCancelAndClose}
            className="w-full min-h-[44px] px-4 rounded-full glass-capsule text-xs font-medium text-[#F4F5F7] cursor-pointer"
          >
            {COPY.cutout.cancel}
          </button>
        ) : phase === 'ready' ? (
          <div className="space-y-2">
            <button
              type="button"
              disabled={!rendered || saving}
              onClick={() => void handleConfirmCanvas()}
              className="w-full min-h-[46px] px-5 rounded-full btn-primary-ivory text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-45 cursor-pointer"
            >
              <Check className="w-4 h-4 shrink-0" strokeWidth={2.2} aria-hidden="true" />
              <span>
                {session.replacePipId ? COPY.cutout.replaceOnCanvas : COPY.cutout.addToCanvas}
              </span>
            </button>

            <button
              type="button"
              disabled={!rendered || saving}
              onClick={() => void handleSaveOnly()}
              className="w-full min-h-[42px] px-4 rounded-full glass-capsule text-xs font-medium text-[#F4F5F7] flex items-center justify-center gap-1.5 disabled:opacity-45 cursor-pointer"
            >
              <BookmarkPlus className="w-3.5 h-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
              <span>{COPY.cutout.saveOnly}</span>
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
