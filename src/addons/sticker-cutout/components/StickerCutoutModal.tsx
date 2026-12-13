import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRightLeft,
  BookmarkPlus,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  RefreshCw,
  Scissors,
  SlidersHorizontal,
  Terminal,
  X,
} from 'lucide-react';
import { formatExportFileNameWithHex } from '../../../platform/exportFileName';
import {
  createWatermarkPayload,
  embedWatermarkIntoPngBlob,
} from '../../../platform/watermark';
import { ENABLE_LOCAL_CUTOUT_MODEL } from '../config/model-config';
import { useStickerCutout } from '../hooks/useStickerCutout';
import type { StickerCutoutModalProps } from '../types/cutout.types';
import { CutoutCanvasStage } from './CutoutCanvasStage';
import { EngineSwitcherBar } from './EngineSwitcherBar';
import { ModelLoadingOverlay } from './ModelLoadingOverlay';
import { Sam2RefinementDock, StickerStyleControls } from './StickerPostProcessBar';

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
  const [comparingOriginal, setComparingOriginal] = useState(false);
  const [mobileStyleOpen, setMobileStyleOpen] = useState(false);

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

  const hasCloudResult = Boolean(state.cloudPreviewImage && state.cloudPngBlob);
  const canExport =
    state.hasStarted &&
    !state.isExporting &&
    !actionBusy &&
    (state.engine === 'cloudflare-auto'
      ? state.status === 'cloud-ready' && Boolean(state.cloudPreviewImage)
      : state.status === 'ready' && Boolean(state.activeMask));

  const canCompare =
    state.hasStarted &&
    (state.engine === 'cloudflare-auto'
      ? Boolean(state.cloudPreviewImage)
      : Boolean(state.activeMask));

  const engineBusy =
    state.status === 'loading-model' ||
    state.status === 'encoding-image' ||
    state.status === 'cloud-processing' ||
    state.status === 'compositing' ||
    state.isExporting;

  const isProcessingPhase =
    state.hasStarted &&
    (state.status === 'cloud-processing' || state.status === 'encoding-image');

  const isSamInteractive =
    ENABLE_LOCAL_CUTOUT_MODEL &&
    state.hasStarted &&
    state.engine === 'local-sam2' &&
    (state.status === 'ready' || state.status === 'decoding-mask');

  const primaryCtaLabel = !state.hasStarted
    ? ENABLE_LOCAL_CUTOUT_MODEL
      ? '請先選擇裁剪方式'
      : '請先點擊上方開始裁剪'
    : state.engine === 'local-sam2' && !state.activeMask && state.status === 'ready'
      ? '請先點擊圖片中的主體'
      : replacePipId
        ? '套用並替換'
        : '加入畫布貼圖';

  const statusBadgeText = !state.hasStarted
    ? '原圖預覽 · 尚未開始'
    : state.engine === 'cloudflare-auto'
      ? state.status === 'cloud-ready'
        ? ENABLE_LOCAL_CUTOUT_MODEL
          ? '雲端快速 · 裁剪完成'
          : '裁剪完成'
        : '正在裁剪…'
      : '本機調整';

  const handleDownloadPng = async () => {
    if (!canExport) return;
    setActionBusy(true);
    try {
      const result = await actions.exportSticker();
      const watermark = createWatermarkPayload('sticker');
      const watermarkedBlob = await embedWatermarkIntoPngBlob(result.blob, watermark);
      const url = URL.createObjectURL(watermarkedBlob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = formatExportFileNameWithHex(
        `ca-studio-sticker-${Date.now()}`,
        'png',
        watermark.hexId,
      );
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      globalThis.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      // Error surfaced via hook state.error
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

  const renderErrorDiagnostics = (compact = false) => {
    if (!state.error) return null;
    const err = state.error;
    return (
      <div
        className={`rounded-2xl bg-red-500/[0.08] border border-red-400/28 ${
          compact ? 'p-3 space-y-2' : 'p-3.5 space-y-2.5'
        }`}
      >
        <div className="flex items-start gap-2">
          <AlertCircle
            className="w-4 h-4 text-red-300 shrink-0 mt-0.5"
            strokeWidth={1.9}
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-xs font-medium text-red-100 leading-relaxed">{err.message}</p>
            {(err.stage || err.reason) && (
              <p className="text-[11px] text-red-200/80 font-mono break-all leading-relaxed">
                {err.stage ? `[${err.stage}] ` : ''}
                {err.reason ?? ''}
                {err.requestId ? ` · ID: ${err.requestId}` : ''}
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

          {ENABLE_LOCAL_CUTOUT_MODEL && err.suggestEngine && err.suggestEngine !== state.engine && (
            <button
              type="button"
              onClick={() => {
                if (err.suggestEngine === 'local-sam2') {
                  void actions.startLocalSam2();
                } else {
                  void actions.startCloudflareCutout();
                }
              }}
              className="min-h-[40px] px-4 rounded-full btn-primary-ivory text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
              <span>
                {err.suggestEngine === 'local-sam2' ? '改用本機調整' : '改用雲端快速'}
              </span>
            </button>
          )}

          {onOpenDebugLogs && (
            <button
              type="button"
              onClick={onOpenDebugLogs}
              className="min-h-[40px] px-3 rounded-full glass-capsule text-xs font-medium text-[#C5C9D4] hover:text-white flex items-center gap-1.5 cursor-pointer"
            >
              <Terminal className="w-3.5 h-3.5" strokeWidth={1.8} aria-hidden="true" />
              <span>檢視日誌</span>
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sticker-cutout-modal-title"
      className="fixed inset-0 z-50 flex items-stretch md:items-center justify-center md:p-5 bg-[#050609]/84 backdrop-blur-md animate-backdrop-in"
      onClick={handleCloseGuard}
    >
      <div
        className="w-full h-[100dvh] md:h-[min(86dvh,760px)] md:max-w-[1060px] flex flex-col md:flex-row md:rounded-[28px] bg-[#090A0E] md:bg-[#111319] md:border md:border-white/14 overflow-hidden shadow-[0_32px_84px_-16px_rgba(0,0,0,0.88)] animate-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="sticker-cutout-modal-title" className="sr-only">
          {replacePipId ? '圖片去背替換工作台' : '製作去背貼圖工作台'}
        </h2>
        {/* MOBILE ONLY: Minimal Floating Darkroom Top Bar */}
        <header className="flex md:hidden items-center justify-between gap-2 px-3.5 pt-2.5 pb-1.5 safe-top bg-[#090A0E] shrink-0">
          <button
            type="button"
            aria-label="關閉視窗"
            disabled={state.isExporting || actionBusy}
            onClick={handleCloseGuard}
            className="w-11 h-11 rounded-full glass-capsule flex items-center justify-center text-[#F4F5F7] cursor-pointer shrink-0 disabled:opacity-40"
          >
            <X className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
          </button>

          {state.hasStarted ? (
            ENABLE_LOCAL_CUTOUT_MODEL ? (
              <button
                type="button"
                onClick={() => {
                  setMobileStyleOpen(false);
                  actions.resetToModePicker();
                }}
                className="min-h-[36px] px-3.5 rounded-full bg-white/[0.08] border border-white/14 flex items-center gap-1.5 text-xs font-medium text-[#F4F5F7] cursor-pointer"
              >
                <span className="truncate max-w-[180px]">{statusBadgeText}</span>
                <ArrowRightLeft className="w-3 h-3 text-[#A6ABB8] shrink-0" strokeWidth={1.9} aria-hidden="true" />
              </button>
            ) : (
              <div className="min-h-[36px] px-3.5 rounded-full bg-white/[0.08] border border-white/14 flex items-center gap-1.5 text-xs font-medium text-[#F4F5F7]">
                <span className="truncate max-w-[180px]">{statusBadgeText}</span>
              </div>
            )
          ) : (
            <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[#F4F5F7]">
              <Scissors className="w-3.5 h-3.5" strokeWidth={1.9} aria-hidden="true" />
              <span>{replacePipId ? '去背替換相片' : '製作去背貼圖'}</span>
            </div>
          )}

          <div className="w-11 flex items-center justify-end shrink-0">
            {canCompare ? (
              <button
                type="button"
                aria-label="按住比對原圖"
                onPointerDown={() => setComparingOriginal(true)}
                onPointerUp={() => setComparingOriginal(false)}
                onPointerLeave={() => setComparingOriginal(false)}
                onPointerCancel={() => setComparingOriginal(false)}
                className={`w-11 h-11 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                  comparingOriginal
                    ? 'bg-[#F4F5F7] text-[#0B0C10]'
                    : 'glass-capsule text-[#F4F5F7]'
                }`}
              >
                <Eye className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </header>

        {/* SHARED SINGLE HERO STAGE (Full-bleed left pane on desktop, primary upper stage on mobile) */}
        <div className="relative flex-1 min-w-0 min-h-0 bg-[#090A0E] flex flex-col">
          {/* Desktop Floating Stage HUD */}
          <div className="pointer-events-none hidden md:flex absolute top-3.5 inset-x-4 z-10 items-center justify-between gap-3">
            <div className="px-3 py-1.5 rounded-full bg-[#111319]/86 backdrop-blur-md border border-white/14 flex items-center gap-2 text-[11px] font-medium text-[#E6E8EE] shadow-md">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  state.hasStarted ? 'bg-emerald-400' : 'bg-[#A6ABB8]'
                }`}
                aria-hidden="true"
              />
              <span>{statusBadgeText}</span>
            </div>

            {canCompare && (
              <button
                type="button"
                aria-label="按住比對原圖"
                onPointerDown={() => setComparingOriginal(true)}
                onPointerUp={() => setComparingOriginal(false)}
                onPointerLeave={() => setComparingOriginal(false)}
                onPointerCancel={() => setComparingOriginal(false)}
                className={`pointer-events-auto min-h-[34px] px-3.5 rounded-full border flex items-center gap-1.5 text-xs font-medium cursor-pointer select-none transition-colors shadow-md ${
                  comparingOriginal
                    ? 'bg-[#F4F5F7] border-white text-[#0B0C10]'
                    : 'bg-[#111319]/86 backdrop-blur-md border-white/16 text-[#F4F5F7] hover:bg-white/14'
                }`}
              >
                <Eye className="w-3.5 h-3.5" strokeWidth={1.9} aria-hidden="true" />
                <span>按住比對原圖</span>
              </button>
            )}
          </div>

          <CutoutCanvasStage
            engine={state.engine}
            hasStarted={state.hasStarted}
            status={state.status}
            image={state.sourceImageElement}
            activeMask={state.activeMask}
            cloudPreviewImage={state.cloudPreviewImage}
            points={state.points}
            activePointLabel={state.activePointLabel}
            postProcessOptions={state.postProcessOptions}
            comparingOriginal={comparingOriginal}
            onAddPoint={actions.addPoint}
            onCancelProcessing={actions.resetToModePicker}
            interactive={isSamInteractive}
          />

          {/* Desktop Floating SAM 2.1 Refinement Pill Dock */}
          {isSamInteractive && (
            <div className="hidden md:flex absolute inset-x-0 bottom-4 z-10 justify-center px-4 pointer-events-none">
              <div className="pointer-events-auto">
                <Sam2RefinementDock
                  activePointLabel={state.activePointLabel}
                  onPointLabelChange={actions.setActivePointLabel}
                  selectedGranularity={state.selectedGranularity}
                  onGranularityChange={actions.setSelectedGranularity}
                  hasCandidates={state.candidates.length > 0}
                  canUndo={state.points.length > 0}
                  onUndo={actions.undoPoint}
                  onClear={actions.clearPoints}
                  variant="floating"
                />
              </div>
            </div>
          )}

          {/* SAM 2.1 First-Time Weight Download Overlay */}
          {ENABLE_LOCAL_CUTOUT_MODEL &&
            state.hasStarted &&
            state.engine === 'local-sam2' &&
            state.status === 'loading-model' && (
              <ModelLoadingOverlay
                progress={state.loadProgress}
                fallbackNotice={state.fallbackNotice}
                onSwitchToCloudflare={() => void actions.startCloudflareCutout()}
                onCancel={actions.resetToModePicker}
              />
            )}
        </div>

        {/* DESKTOP ONLY: Editorial Obsidian Right Inspector Pane */}
        <aside className="hidden md:flex w-[336px] shrink-0 bg-[#111319] border-l border-white/10 flex-col min-h-0">
          {/* Inspector Header */}
          <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Scissors className="w-4 h-4 text-[#F4F5F7] shrink-0" strokeWidth={1.9} aria-hidden="true" />
                <span className="text-[15px] font-semibold text-[#F4F5F7] truncate">
                  {replacePipId ? '圖片去背替換' : '製作去背貼圖'}
                </span>
              </div>
              <p className="text-[11px] text-[#A6ABB8] mt-0.5">
                {ENABLE_LOCAL_CUTOUT_MODEL
                  ? '自由選擇雲端快速或本機調整'
                  : '一鍵去背裁剪並自訂貼紙描邊'}
              </p>
            </div>

            <button
              type="button"
              aria-label="關閉視窗"
              disabled={state.isExporting || actionBusy}
              onClick={handleCloseGuard}
              className="w-9 h-9 rounded-full glass-capsule flex items-center justify-center text-[#C5C9D4] hover:text-white cursor-pointer shrink-0 disabled:opacity-40"
            >
              <X className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
            </button>
          </div>

          {/* Scrollable Inspector Controls */}
          <div className="flex-1 min-h-0 overflow-y-auto studio-scroll px-5 py-4 space-y-5">
            {/* Step 1: Explicit Engine Mode Picker */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-[11px] font-semibold tracking-wide text-[#C5C9D4]">
                  {ENABLE_LOCAL_CUTOUT_MODEL ? '裁剪方式' : '去背裁剪'}
                </h3>
                {!state.hasStarted && (
                  <span className="text-[11px] text-[#A6ABB8]">點擊後才會開始</span>
                )}
              </div>

              <EngineSwitcherBar
                engine={state.engine}
                hasStarted={state.hasStarted}
                hasCloudCachedResult={hasCloudResult}
                disabled={engineBusy}
                layout="vertical"
                onStartCloudflare={() => void actions.startCloudflareCutout()}
                onStartLocalSam2={() => void actions.startLocalSam2()}
                onRerunCloudflare={() => void actions.runCloudflareCutout()}
              />
            </section>

            {/* Error Diagnostics (if any) */}
            {state.error && renderErrorDiagnostics(false)}

            {/* Step 2: Die-Cut Styling Controls */}
            <section className="pt-4 border-t border-white/[0.08] space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-[11px] font-semibold tracking-wide text-[#C5C9D4]">
                  貼紙外觀
                </h3>
                {!canExport && (
                  <span className="text-[11px] text-[#A6ABB8]">完成裁剪後啟用</span>
                )}
              </div>

              <StickerStyleControls
                options={state.postProcessOptions}
                onOptionsChange={actions.updatePostProcessOptions}
                disabled={!canExport}
                idPrefix="desktop-sticker"
              />
            </section>
          </div>

          {/* Pinned Bottom Export Action Dock */}
          <div className="px-5 py-4 border-t border-white/[0.08] bg-[#111319] space-y-2 shrink-0">
            <button
              type="button"
              disabled={!canExport || state.isExporting || actionBusy}
              onClick={() => void handleConfirmSticker()}
              className="w-full min-h-[46px] px-5 rounded-full btn-primary-ivory text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-38 cursor-pointer"
            >
              <Check className="w-4 h-4 shrink-0" strokeWidth={2.2} aria-hidden="true" />
              <span>{primaryCtaLabel}</span>
            </button>

            <div className={`grid gap-2 ${onSaveOnly ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {onSaveOnly && (
                <button
                  type="button"
                  disabled={!canExport || state.isExporting || actionBusy}
                  onClick={() => void handleSaveOnly()}
                  className="min-h-[40px] px-3 rounded-full glass-capsule text-xs font-medium text-[#F4F5F7] flex items-center justify-center gap-1.5 disabled:opacity-35 cursor-pointer"
                >
                  <BookmarkPlus className="w-3.5 h-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                  <span>僅存入貼圖庫</span>
                </button>
              )}

              <button
                type="button"
                disabled={!canExport || state.isExporting || actionBusy}
                onClick={() => void handleDownloadPng()}
                className="min-h-[40px] px-3 rounded-full glass-capsule text-xs font-medium text-[#F4F5F7] flex items-center justify-center gap-1.5 disabled:opacity-35 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                <span>下載透明 PNG</span>
              </button>
            </div>
          </div>
        </aside>

        {/* MOBILE ONLY: Phase-Adaptive Contextual Bottom Glass Sheet */}
        {!(state.hasStarted && state.engine === 'local-sam2' && state.status === 'loading-model') && (
        <section
          aria-label="貼圖去背操作面板"
          className="flex md:hidden flex-col rounded-t-[28px] glass-sheet px-4 pt-3 pb-4 safe-bottom shrink-0 space-y-3"
        >
          {/* Phase 1: Explicit Start / Mode Picker (Zero Auto-Execution!) */}
          {!state.hasStarted && !state.error && (
            <>
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-[14px] font-semibold text-[#F4F5F7]">
                  {ENABLE_LOCAL_CUTOUT_MODEL ? '選擇裁剪方式' : '確認照片後開始裁剪'}
                </h3>
                <span className="text-[11px] text-[#A6ABB8]">點選後開始處理</span>
              </div>

              <EngineSwitcherBar
                engine={state.engine}
                hasStarted={state.hasStarted}
                hasCloudCachedResult={hasCloudResult}
                disabled={engineBusy}
                layout="grid"
                onStartCloudflare={() => void actions.startCloudflareCutout()}
                onStartLocalSam2={() => void actions.startLocalSam2()}
              />
            </>
          )}

          {/* Phase 2: Processing Feedback with Instant Cancel */}
          {isProcessingPhase && !state.error && (
            <div className="flex items-center justify-between gap-3 py-1">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#F4F5F7]">
                  {state.status === 'cloud-processing' ? '正在裁剪…' : '正在準備本機調整工具…'}
                </div>
                <p className="text-[11px] text-[#A6ABB8] mt-0.5">
                  {state.status === 'cloud-processing'
                    ? '照片僅供即時處理，不會保留在雲端'
                    : '準備完成後即可點擊畫面保留或排除區域'}
                </p>
              </div>
              <button
                type="button"
                onClick={actions.resetToModePicker}
                className="shrink-0 min-h-[44px] px-4 rounded-full glass-capsule text-xs font-medium text-[#F4F5F7] cursor-pointer"
              >
                {ENABLE_LOCAL_CUTOUT_MODEL ? '取消重選' : '取消'}
              </button>
            </div>
          )}

          {/* Phase 3: Error Diagnostics & Recovery */}
          {state.error && renderErrorDiagnostics(true)}

          {/* Phase 4: Active Editing & Export Dock */}
          {state.hasStarted && !isProcessingPhase && state.status !== 'loading-model' && !state.error && (
            <>
              {ENABLE_LOCAL_CUTOUT_MODEL && state.engine === 'local-sam2' && (
                <Sam2RefinementDock
                  activePointLabel={state.activePointLabel}
                  onPointLabelChange={actions.setActivePointLabel}
                  selectedGranularity={state.selectedGranularity}
                  onGranularityChange={actions.setSelectedGranularity}
                  hasCandidates={state.candidates.length > 0}
                  canUndo={state.points.length > 0}
                  onUndo={actions.undoPoint}
                  onClear={actions.clearPoints}
                  variant="compact"
                />
              )}

              {/* Compact Style Drawer Trigger (+ Quick Engine Switch when local mode enabled) */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-expanded={mobileStyleOpen}
                  disabled={!canExport}
                  onClick={() => setMobileStyleOpen((prev) => !prev)}
                  className="flex-1 min-h-[44px] px-3.5 rounded-2xl bg-white/[0.08] border border-white/14 flex items-center justify-between gap-2 text-xs font-medium text-[#F4F5F7] cursor-pointer disabled:opacity-40"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      style={{ backgroundColor: state.postProcessOptions.outlineColor }}
                      className="w-3.5 h-3.5 rounded-full border border-white/40 shrink-0"
                      aria-hidden="true"
                    />
                    <SlidersHorizontal className="w-3.5 h-3.5 shrink-0 text-[#C5C9D4]" strokeWidth={1.85} aria-hidden="true" />
                    <span className="truncate font-numeric">
                      描邊 {state.postProcessOptions.outlineWidthPx}px · 羽化{' '}
                      {state.postProcessOptions.featherRadiusPx}px
                    </span>
                  </span>
                  {mobileStyleOpen ? (
                    <ChevronDown className="w-4 h-4 text-[#C5C9D4] shrink-0" strokeWidth={1.9} aria-hidden="true" />
                  ) : (
                    <ChevronUp className="w-4 h-4 text-[#C5C9D4] shrink-0" strokeWidth={1.9} aria-hidden="true" />
                  )}
                </button>

                {ENABLE_LOCAL_CUTOUT_MODEL && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileStyleOpen(false);
                      if (state.engine === 'cloudflare-auto') {
                        void actions.startLocalSam2();
                      } else {
                        void actions.startCloudflareCutout();
                      }
                    }}
                    className="shrink-0 min-h-[44px] px-3.5 rounded-2xl bg-white/[0.08] border border-white/14 text-xs font-medium text-[#F4F5F7] flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />
                    <span>{state.engine === 'cloudflare-auto' ? '本機調整' : '雲端快速'}</span>
                  </button>
                )}
              </div>

              {mobileStyleOpen && canExport && (
                <div className="max-h-[34dvh] overflow-y-auto studio-scroll pt-1 pb-1">
                  <StickerStyleControls
                    options={state.postProcessOptions}
                    onOptionsChange={actions.updatePostProcessOptions}
                    idPrefix="mobile-sticker"
                  />
                </div>
              )}

              {/* Mobile Primary Action Row */}
              <div className="flex items-center gap-2 pt-0.5">
                <button
                  type="button"
                  aria-label="下載透明 PNG"
                  title="下載透明 PNG"
                  disabled={!canExport || state.isExporting || actionBusy}
                  onClick={() => void handleDownloadPng()}
                  className="w-12 h-12 rounded-full glass-capsule flex items-center justify-center text-[#F4F5F7] shrink-0 disabled:opacity-35 cursor-pointer"
                >
                  <Download className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
                </button>

                {onSaveOnly && (
                  <button
                    type="button"
                    aria-label="僅存入貼圖庫"
                    title="僅存入貼圖庫"
                    disabled={!canExport || state.isExporting || actionBusy}
                    onClick={() => void handleSaveOnly()}
                    className="w-12 h-12 rounded-full glass-capsule flex items-center justify-center text-[#F4F5F7] shrink-0 disabled:opacity-35 cursor-pointer"
                  >
                    <BookmarkPlus className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
                  </button>
                )}

                <button
                  type="button"
                  disabled={!canExport || state.isExporting || actionBusy}
                  onClick={() => void handleConfirmSticker()}
                  className="flex-1 min-h-[48px] px-5 rounded-full btn-primary-ivory text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-38 cursor-pointer"
                >
                  <Check className="w-4 h-4 shrink-0" strokeWidth={2.2} aria-hidden="true" />
                  <span>{primaryCtaLabel}</span>
                </button>
              </div>
            </>
          )}
        </section>
        )}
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
