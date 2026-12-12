import type { JSX } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import { useLongPressCompare } from '../hooks/useAdjustmentGestures';
import { useAdjustmentStore } from '../store/useAdjustmentStore';
import { HistogramBadge } from './HistogramBadge';

interface AdjustmentCanvasStageProps {
  onCanvasElement: (el: HTMLCanvasElement | null) => void;
}

export function AdjustmentCanvasStage({
  onCanvasElement,
}: AdjustmentCanvasStageProps): JSX.Element {
  const status = useAdjustmentStore((s) => s.status);
  const rendererBackend = useAdjustmentStore((s) => s.rendererBackend);
  const isComparingOriginal = useAdjustmentStore((s) => s.isComparingOriginal);
  const isHistogramVisible = useAdjustmentStore((s) => s.isHistogramVisible);
  const histogram = useAdjustmentStore((s) => s.histogram);
  const zoomLevel = useAdjustmentStore((s) => s.zoomLevel);
  const panOffset = useAdjustmentStore((s) => s.panOffset);
  const activeStyleFilterLabel = useAdjustmentStore((s) => s.activeStyleFilterLabel);

  const setComparingOriginal = useAdjustmentStore((s) => s.setComparingOriginal);
  const setPanOffset = useAdjustmentStore((s) => s.setPanOffset);
  const toggleZoom = useAdjustmentStore((s) => s.toggleZoom);

  const gestureHandlers = useLongPressCompare({
    zoomLevel,
    panOffset,
    onCompareChange: setComparingOriginal,
    onPanChange: setPanOffset,
    onToggleZoom: toggleZoom,
  });

  return (
    <div
      data-testid="adjustment-canvas-stage"
      {...gestureHandlers}
      className="relative flex-1 min-h-0 min-w-0 bg-[#0B0C10] flex items-center justify-center overflow-hidden select-none touch-none px-4 py-3 md:px-8 md:py-6"
    >
      {/* Top-left subtle status pills (Canvas 2D fallback & 2x inspect cue) */}
      <div className="pointer-events-none absolute top-3 left-3 z-20 flex flex-col items-start gap-1.5">
        {rendererBackend === 'canvas2d' && (
          <div
            data-testid="adjustment-degraded-badge"
            className="px-2.5 py-1 rounded-full glass-bar text-[11px] font-medium text-[#C5C9D4] animate-panel-in"
          >
            相容模式
          </div>
        )}
        {zoomLevel === 2 && (
          <div
            data-testid="adjustment-zoom-badge"
            className="px-2.5 py-1 rounded-full glass-bar font-numeric text-[11px] text-[#F4F5F7] animate-panel-in"
          >
            2× 細節檢視 · 拖曳平移
          </div>
        )}
      </div>

      {/* Top-center Before/After Original Preview Badge */}
      {isComparingOriginal && (
        <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-20">
          <div
            data-testid="adjustment-original-badge"
            className="px-3.5 py-1 rounded-full glass-bar border-white/30 text-xs font-semibold text-[#F4F5F7] animate-panel-in"
          >
            原圖
          </div>
        </div>
      )}

      {/* Top-right Realtime RGB / Luma Histogram Scope */}
      <div className="pointer-events-none absolute top-3 right-3 z-20">
        <HistogramBadge data={histogram} visible={isHistogramVisible} />
      </div>

      {/* Live Preview Canvas (remounts cleanly via key if WebGL2 degrades to Canvas 2D) */}
      <div
        style={{
          transform: `translate3d(${panOffset.x}px, ${panOffset.y}px, 0) scale(${zoomLevel})`,
          transition: 'transform 160ms var(--ease-obsidian)',
        }}
        className={`relative max-w-full max-h-full flex items-center justify-center ${
          zoomLevel === 2 ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'
        }`}
      >
        <canvas
          key={rendererBackend}
          ref={onCanvasElement}
          data-testid="adjustment-preview-canvas"
          aria-label="暗房即時調色預覽畫布"
          className="block max-w-full max-h-[calc(100dvh-290px)] md:max-h-[calc(100dvh-112px)] w-auto h-auto object-contain rounded-lg studio-stage-shadow"
        />
      </div>

      {/* Bottom-center WYSIWYG stacked style filter indicator */}
      {activeStyleFilterLabel && !isComparingOriginal && (
        <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 z-20">
          <div
            data-testid="adjustment-style-filter-pill"
            className="px-3 py-1 rounded-full glass-bar text-[11px] text-[#C5C9D4] flex items-center gap-1.5"
          >
            <Sparkles className="w-3 h-3 text-[#F4F5F7]" strokeWidth={1.75} aria-hidden="true" />
            <span>疊加風格濾鏡：{activeStyleFilterLabel}</span>
          </div>
        </div>
      )}

      {/* Minimal Initializing Mask (<200ms) */}
      {status === 'initializing' && (
        <div
          role="status"
          aria-live="polite"
          className="absolute inset-0 z-30 bg-[#0B0C10]/70 backdrop-blur-md flex items-center justify-center animate-backdrop-in"
        >
          <div className="px-4 py-2.5 rounded-full glass-bar flex items-center gap-2 text-xs font-medium text-[#F4F5F7]">
            <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} aria-hidden="true" />
            <span>載入影像引擎…</span>
          </div>
        </div>
      )}
    </div>
  );
}
