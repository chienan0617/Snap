import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRightLeft,
  RefreshCw,
  Scissors,
  Terminal,
  X,
} from 'lucide-react';
import { useStickerCutout } from '../hooks/useStickerCutout';
import type { StickerCutoutModalProps } from '../types/cutout.types';
import { CutoutCanvasStage } from './CutoutCanvasStage';
import { EngineSwitcherBar } from './EngineSwitcherBar';
import { ModelLoadingOverlay } from './ModelLoadingOverlay';
import { StickerPostProcessBar } from './StickerPostProcessBar';

function StickerCutoutSession({
  sourceImage,
  onClose,
  onStickerCreated,
  onSaveOnly,
  replacePipId,
  defaultEngine,
  onQuotaUpdated,
  onOpenDebugLogs,
}: Omit<StickerCutoutModalProps, 'isOpen'>) {
  const { state, actions } = useStickerCutout(sourceImage, {
    defaultEngine,
    onQuotaUpdated,
  });

  const [actionBusy, setActionBusy] = useState(false);

  const handleCloseGuard = useCallback(() => {
    if (state.isExporting || actionBusy) return;
    onClose();
  }, [actionBusy, onClose, state.isExporting]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleCloseGuard();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleCloseGuard]);

  const canExport =
    !state.isExporting &&
    !actionBusy &&
    (state.engine === 'cloudflare-auto'
      ? state.status === 'cloud-ready' && Boolean(state.cloudPreviewImage)
      : state.status === 'ready' && Boolean(state.activeMask));

  const engineBusy =
    state.status === 'loading-model' ||
    state.status === 'encoding-image' ||
    state.status === 'compositing' ||
    state.isExporting;

  const handleDownloadPng = async () => {
    if (!canExport) return;
    setActionBusy(true);
    try {
      const result = await actions.exportSticker();
      const url = URL.createObjectURL(result.blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `ca-studio-sticker-${Date.now()}.png`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      globalThis.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      // Error already surfaced via hook state.error
    } finally {
      setActionBusy(false);
    }
  };

  const handleSaveOnly = async () => {
    if (!canExport || !onSaveOnly) return;
    setActionBusy(true);
    try {
      const result = await actions.exportSticker();
      await onSaveOnly(result);
      onClose();
    } catch {
      // Error surfaced via hook state.error
    } finally {
      setActionBusy(false);
    }
  };

  const handleConfirmSticker = async () => {
    if (!canExport) return;
    setActionBusy(true);
    try {
      const result = await actions.exportSticker();
      await onStickerCreated(result);
      onClose();
    } catch {
      // Error surfaced via hook state.error
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sticker-cutout-modal-title"
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center md:p-5 bg-[#050609]/80 backdrop-blur-md animate-backdrop-in"
      onClick={handleCloseGuard}
    >
      <div
        className="w-full h-[100dvh] md:h-auto md:max-h-[92dvh] md:max-w-[960px] flex flex-col md:rounded-[28px] bg-[#101218]/92 backdrop-blur-2xl border-t md:border border-white/15 px-4 pt-3 pb-4 md:p-5 safe-top safe-bottom shadow-[0_28px_72px_-16px_rgba(0,0,0,0.86)] animate-modal-in gap-3 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header: Title + Close */}
        <div className="flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Scissors className="w-4 h-4 text-[#F4F5F7] shrink-0" strokeWidth={1.9} aria-hidden="true" />
            <h2
              id="sticker-cutout-modal-title"
              className="text-[15px] font-semibold text-[#F4F5F7] truncate"
            >
              AI 去背貼圖工作台
            </h2>
          </div>

          <button
            type="button"
            aria-label="關閉視窗"
            disabled={state.isExporting || actionBusy}
            onClick={handleCloseGuard}
            className="w-11 h-11 md:w-9 md:h-9 rounded-full glass-capsule flex items-center justify-center text-[#C5C9D4] hover:text-white cursor-pointer shrink-0 disabled:opacity-40"
          >
            <X className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
          </button>
        </div>

        {/* Dual-Engine Switcher Header */}
        <div className="shrink-0">
          <EngineSwitcherBar
            engine={state.engine}
            onEngineChange={actions.setEngine}
            runtimeBackend={state.runtimeBackend}
            modelSource={state.modelSource}
            quota={state.quota}
            disabled={engineBusy}
          />
        </div>

        {/* Center Canvas Workspace Stage */}
        <div className="relative flex-1 min-h-[240px] flex flex-col">
          <CutoutCanvasStage
            engine={state.engine}
            status={state.status}
            image={state.sourceImageElement}
            activeMask={state.activeMask}
            cloudPreviewImage={state.cloudPreviewImage}
            points={state.points}
            activePointLabel={state.activePointLabel}
            postProcessOptions={state.postProcessOptions}
            onAddPoint={actions.addPoint}
            interactive={
              state.engine === 'local-sam2' &&
              (state.status === 'ready' || state.status === 'decoding-mask')
            }
          />

          {/* Conditional Model Loading Progress & Escape CTA */}
          {state.engine === 'local-sam2' && state.status === 'loading-model' && (
            <ModelLoadingOverlay
              progress={state.loadProgress}
              fallbackNotice={state.fallbackNotice}
              onSwitchToCloudflare={() => actions.setEngine('cloudflare-auto')}
            />
          )}

          {/* Error Degraded Overlay with Diagnostics & Cross-Engine Recovery CTA */}
          {state.error && (
            <div className="mt-2.5 rounded-2xl bg-red-500/[0.08] border border-red-400/28 p-3.5 space-y-2.5 shrink-0">
              <div className="flex items-start gap-2.5">
                <AlertCircle
                  className="w-4 h-4 text-red-300 shrink-0 mt-0.5"
                  strokeWidth={1.9}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-xs font-medium text-red-100 leading-relaxed">
                    {state.error.message}
                  </p>
                  {(state.error.stage || state.error.reason) && (
                    <p className="text-[11px] text-red-200/85 font-mono break-all leading-relaxed">
                      {state.error.stage ? `[${state.error.stage}] ` : ''}
                      {state.error.reason ?? ''}
                      {state.error.requestId ? ` · ID: ${state.error.requestId}` : ''}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={actions.retryCurrentEngine}
                  className="min-h-[40px] px-3.5 rounded-full glass-capsule text-xs font-medium text-[#F4F5F7] flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />
                  <span>重新嘗試</span>
                </button>

                {state.error.suggestEngine && state.error.suggestEngine !== state.engine && (
                  <button
                    type="button"
                    onClick={() => {
                      if (state.error?.suggestEngine) {
                        actions.setEngine(state.error.suggestEngine);
                      }
                    }}
                    className="min-h-[40px] px-4 rounded-full btn-primary-ivory text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                    <span>
                      {state.error.suggestEngine === 'local-sam2'
                        ? '改用免費本地 SAM 2.1'
                        : '改用 Cloudflare 自動去背'}
                    </span>
                  </button>
                )}

                {onOpenDebugLogs && (
                  <button
                    type="button"
                    onClick={onOpenDebugLogs}
                    className="min-h-[40px] px-3.5 rounded-full glass-capsule text-xs font-medium text-[#C5C9D4] hover:text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <Terminal className="w-3.5 h-3.5" strokeWidth={1.8} aria-hidden="true" />
                    <span>檢視完整日誌</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Bottom Interactive Controls & Post-Processing Bar */}
        <StickerPostProcessBar
          engine={state.engine}
          activePointLabel={state.activePointLabel}
          onPointLabelChange={actions.setActivePointLabel}
          selectedGranularity={state.selectedGranularity}
          onGranularityChange={actions.setSelectedGranularity}
          hasCandidates={state.candidates.length > 0}
          canUndo={state.points.length > 0}
          onUndo={actions.undoPoint}
          onClear={actions.clearPoints}
          options={state.postProcessOptions}
          onOptionsChange={actions.updatePostProcessOptions}
          canExport={canExport}
          isExporting={state.isExporting || actionBusy}
          isReplacingPip={Boolean(replacePipId)}
          onDownloadPng={() => void handleDownloadPng()}
          onSaveOnly={onSaveOnly ? () => void handleSaveOnly() : undefined}
          onConfirmSticker={() => void handleConfirmSticker()}
        />
      </div>
    </div>
  );
}

export function StickerCutoutModal(props: StickerCutoutModalProps) {
  if (!props.isOpen || !props.sourceImage) {
    return null;
  }

  return (
    <StickerCutoutSession
      sourceImage={props.sourceImage}
      onClose={props.onClose}
      onStickerCreated={props.onStickerCreated}
      onSaveOnly={props.onSaveOnly}
      replacePipId={props.replacePipId}
      defaultEngine={props.defaultEngine}
      onQuotaUpdated={props.onQuotaUpdated}
      onOpenDebugLogs={props.onOpenDebugLogs}
    />
  );
}
