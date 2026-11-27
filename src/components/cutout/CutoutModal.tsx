import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Loader2,
  RefreshCw,
  Scissors,
  X,
} from 'lucide-react';
import { COPY } from '../../constants/copy.zh-TW';
import {
  loadBlobAsImage,
  preprocessForCutout,
  renderCutoutWithOutline,
} from '../../engine/cutoutProcessor';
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

export function CutoutModal({ onSaveToLibrary, onRefreshQuota }: CutoutModalProps) {
  const session = useEditorStore((s) => s.cutoutModalSession);
  const quota = useEditorStore((s) => s.cutoutQuota);
  const closeCutoutModal = useEditorStore((s) => s.closeCutoutModal);
  const setCutoutQuota = useEditorStore((s) => s.setCutoutQuota);
  const addCutoutLayer = useEditorStore((s) => s.addCutoutLayer);
  const replacePipWithCutout = useEditorStore((s) => s.replacePipWithCutout);
  const setMobileSheetOpen = useEditorStore((s) => s.setMobileSheetOpen);
  const showToast = useEditorStore((s) => s.showToast);

  const [phase, setPhase] = useState<ModalPhase>('preprocessing');
  const [sourcePreviewUrl, setSourcePreviewUrl] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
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
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    abortRef.current = controller;

    setPhase('preprocessing');
    setErrorMessage(null);
    setRawPngBlob(null);
    setCutoutImg(null);
    setRendered(null);
    setOutlineEnabled(true);
    setOutlineWidth(8);
    setOutlineColor('#FFFFFF');

    const run = async () => {
      try {
        const pre = await preprocessForCutout(session.sourceBlob);
        if (cancelled) return;
        setSourcePreviewUrl(pre.previewDataUrl);
        setPhase('uploading');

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
          showToast(err.userMessage, 'error');
        } else {
          const fallback = '去背處理失敗，請重新嘗試（本次未扣次數）。';
          setErrorMessage(fallback);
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
        .catch(() => undefined);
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
      await persistLibraryRecord();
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
            <div className="py-6 px-3 flex flex-col items-center text-center gap-3">
              <p className="text-xs leading-relaxed text-[#E6E8EE] max-w-[300px]">
                {errorMessage}
              </p>
              <button
                type="button"
                onClick={() => setRunNonce((n) => n + 1)}
                className="min-h-[38px] px-4 rounded-full glass-capsule text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.8} aria-hidden="true" />
                <span>{COPY.cutout.retry}</span>
              </button>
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
