import type { JSX } from 'react';
import {
  Activity,
  Check,
  Eye,
  Redo2,
  RotateCcw,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { countModifiedParams, isDefaultParams } from '../engine/mathUtils';
import { useAdjustmentStore } from '../store/useAdjustmentStore';

interface AdjustmentTopBarProps {
  onCancel: () => void;
  onForceDiscard: () => void;
  onConfirm: () => void;
}

export function AdjustmentTopBar({
  onCancel,
  onForceDiscard,
  onConfirm,
}: AdjustmentTopBarProps): JSX.Element {
  const draftParams = useAdjustmentStore((s) => s.draftParams);
  const status = useAdjustmentStore((s) => s.status);
  const undoCount = useAdjustmentStore((s) => s.undoStack.length);
  const redoCount = useAdjustmentStore((s) => s.redoStack.length);
  const isHistogramVisible = useAdjustmentStore((s) => s.isHistogramVisible);
  const isComparingOriginal = useAdjustmentStore((s) => s.isComparingOriginal);
  const pendingCancelConfirm = useAdjustmentStore((s) => s.pendingCancelConfirm);
  const zoomLevel = useAdjustmentStore((s) => s.zoomLevel);

  const undo = useAdjustmentStore((s) => s.undo);
  const redo = useAdjustmentStore((s) => s.redo);
  const resetAllParams = useAdjustmentStore((s) => s.resetAllParams);
  const toggleHistogram = useAdjustmentStore((s) => s.toggleHistogram);
  const setComparingOriginal = useAdjustmentStore((s) => s.setComparingOriginal);
  const setPendingCancelConfirm = useAdjustmentStore((s) => s.setPendingCancelConfirm);
  const toggleZoom = useAdjustmentStore((s) => s.toggleZoom);

  const isDefault = isDefaultParams(draftParams);
  const modifiedCount = countModifiedParams(draftParams);
  const busy = status === 'committing' || status === 'cancelling';

  return (
    <header className="relative z-30 shrink-0">
      {/* Desktop docked obsidian bar / Mobile frosted top bar */}
      <div className="safe-top md:pt-0 bg-[#111319] md:border-b md:border-white/12 px-2.5 py-2 md:px-4 md:h-[56px] flex items-center justify-between gap-2">
        {/* Left cluster: Cancel + Undo/Redo */}
        <div className="flex items-center gap-1 md:gap-1.5 min-w-0">
          <button
            type="button"
            disabled={busy}
            data-testid="adjustment-cancel-btn"
            aria-label="取消調整"
            onClick={onCancel}
            className="min-h-[40px] md:min-h-[36px] px-2.5 md:px-3.5 rounded-full glass-capsule text-xs font-medium text-[#F4F5F7] flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <X className="w-4 h-4 shrink-0" strokeWidth={1.85} aria-hidden="true" />
            <span className="hidden sm:inline">取消</span>
          </button>

          <span className="w-px h-4 bg-white/12 mx-0.5 hidden sm:block" aria-hidden="true" />

          <button
            type="button"
            disabled={busy || undoCount === 0}
            data-testid="adjustment-undo-btn"
            aria-label="復原上一步"
            title="復原 (Ctrl/Cmd+Z)"
            onClick={undo}
            className="w-10 h-10 md:w-9 md:h-9 rounded-full flex items-center justify-center text-[#F4F5F7] hover:bg-white/10 active:bg-white/16 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <Undo2 className="w-[18px] h-[18px]" strokeWidth={1.75} aria-hidden="true" />
          </button>

          <button
            type="button"
            disabled={busy || redoCount === 0}
            data-testid="adjustment-redo-btn"
            aria-label="重做下一步"
            title="重做 (Ctrl/Cmd+Shift+Z)"
            onClick={redo}
            className="w-10 h-10 md:w-9 md:h-9 rounded-full flex items-center justify-center text-[#F4F5F7] hover:bg-white/10 active:bg-white/16 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <Redo2 className="w-[18px] h-[18px]" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        {/* Center subtle title + modified counter (desktop) */}
        <div className="hidden lg:flex items-center gap-2 text-xs text-[#C5C9D4] select-none">
          <span className="font-semibold text-[#F4F5F7]">暗房調色</span>
          {modifiedCount > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-white/[0.08] border border-white/12 font-numeric text-[11px] text-[#F4F5F7]">
              已調 {modifiedCount} 項
            </span>
          )}
        </div>

        {/* Right cluster: Zoom, Histogram, Compare Original, Reset All, Confirm */}
        <div className="flex items-center gap-1 md:gap-1.5 shrink-0">
          <button
            type="button"
            disabled={busy}
            data-testid="adjustment-zoom-btn"
            aria-label={zoomLevel === 2 ? '恢復原始比例檢視' : '放大 2 倍檢視細節'}
            aria-pressed={zoomLevel === 2}
            title="切換 1× / 2× 細節放大（亦可雙擊畫布）"
            onClick={toggleZoom}
            className={`min-w-[40px] h-10 md:min-w-[36px] md:h-9 px-2 rounded-full flex items-center justify-center gap-1 text-xs font-numeric transition-colors cursor-pointer ${
              zoomLevel === 2
                ? 'glass-capsule glass-capsule-active text-white'
                : 'text-[#C5C9D4] hover:text-white hover:bg-white/10'
            }`}
          >
            {zoomLevel === 2 ? (
              <ZoomOut className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <ZoomIn className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{zoomLevel}×</span>
          </button>

          <button
            type="button"
            disabled={busy}
            data-testid="adjustment-histogram-toggle"
            aria-label="切換即時直方圖"
            aria-pressed={isHistogramVisible}
            title="即時直方圖"
            onClick={toggleHistogram}
            className={`w-10 h-10 md:w-9 md:h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
              isHistogramVisible
                ? 'glass-capsule glass-capsule-active text-white'
                : 'text-[#C5C9D4] hover:text-white hover:bg-white/10'
            }`}
          >
            <Activity className="w-[18px] h-[18px]" strokeWidth={1.75} aria-hidden="true" />
          </button>

          <button
            type="button"
            disabled={busy}
            data-testid="adjustment-compare-btn"
            aria-label="按住對比原圖"
            aria-pressed={isComparingOriginal}
            title="按住對比原圖（亦支援長按畫布或按住 Space）"
            onPointerDown={() => setComparingOriginal(true)}
            onPointerUp={() => setComparingOriginal(false)}
            onPointerLeave={() => setComparingOriginal(false)}
            onPointerCancel={() => setComparingOriginal(false)}
            className={`min-w-[40px] h-10 md:h-9 px-2 md:px-3 rounded-full flex items-center justify-center gap-1.5 text-xs font-medium select-none transition-colors cursor-pointer ${
              isComparingOriginal
                ? 'glass-capsule glass-capsule-active text-white'
                : 'text-[#C5C9D4] hover:text-white hover:bg-white/10'
            }`}
          >
            <Eye className="w-[18px] h-[18px] shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span className="hidden md:inline">原圖</span>
          </button>

          <button
            type="button"
            disabled={busy || isDefault}
            data-testid="adjustment-reset-all-btn"
            aria-label="重設全部參數"
            title="重設全部 15 項參數"
            onClick={resetAllParams}
            className="min-w-[40px] h-10 md:h-9 px-2 md:px-3 rounded-full flex items-center justify-center gap-1.5 text-xs font-medium text-[#C5C9D4] hover:text-white hover:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span className="hidden md:inline">重設</span>
          </button>

          <button
            type="button"
            disabled={busy}
            data-testid="adjustment-done-btn"
            aria-label="完成並套用調整"
            onClick={onConfirm}
            className="min-h-[40px] md:min-h-[36px] px-3.5 md:px-4 rounded-full btn-primary-ivory text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
          >
            <Check className="w-4 h-4 shrink-0" strokeWidth={2.2} aria-hidden="true" />
            <span>{status === 'committing' ? '套用中…' : '完成'}</span>
          </button>
        </div>
      </div>

      {/* Inline non-blocking discard confirmation strip when cancelling with unsaved edits */}
      {pendingCancelConfirm && (
        <div
          role="alertdialog"
          aria-label="確認捨棄未儲存的調色變更"
          data-testid="adjustment-discard-confirm"
          className="absolute left-1/2 -translate-x-1/2 top-full mt-2 z-40 w-[calc(100%-24px)] max-w-[420px] rounded-2xl glass-panel px-4 py-2.5 flex items-center justify-between gap-3 animate-panel-in"
        >
          <span className="text-xs font-medium text-[#F4F5F7]">
            尚有未套用的調色變更，確定要捨棄嗎？
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-testid="adjustment-keep-editing-btn"
              onClick={() => setPendingCancelConfirm(false)}
              className="min-h-[34px] px-3 rounded-full glass-capsule text-xs font-medium text-[#F4F5F7] cursor-pointer"
            >
              繼續編輯
            </button>
            <button
              type="button"
              data-testid="adjustment-confirm-discard-btn"
              onClick={onForceDiscard}
              className="min-h-[34px] px-3 rounded-full bg-[#EF4444]/85 hover:bg-[#EF4444] text-xs font-semibold text-white transition-colors cursor-pointer"
            >
              捨棄變更
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
