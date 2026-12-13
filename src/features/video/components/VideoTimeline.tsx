import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type JSX,
} from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowLeftToLine,
  ArrowRight,
  ArrowRightToLine,
  Captions,
  Copy,
  Film,
  Flag,
  Layers,
  Magnet,
  Maximize2,
  Music,
  Plus,
  Scissors,
  Sparkles,
  Sticker,
  Trash2,
  Type,
  VolumeX,
  Wand2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  MAX_TIMELINE_ZOOM_PX_PER_SEC,
  MIN_TIMELINE_ZOOM_PX_PER_SEC,
  TRANSITION_PRESETS,
} from '../constants/videoConfig';
import { hasActiveSpeedCurve } from '../engine/speedCurveMath';
import {
  computeAnchoredScrollLeft,
  computeFitTimelineZoomPxPerSec,
  computeWheelZoomPxPerSec,
  formatTimecodeMs,
  getClipEffectiveDurationMs,
} from '../engine/timelineMath';
import { useTimelineDrag } from '../hooks/useTimelineDrag';
import { useVideoStore } from '../store/useVideoStore';

interface VideoTimelineProps {
  onSeek: (timeMs: number) => void;
  onRequestImportVideo: () => void;
  onOpenTransitions?: () => void;
  compact?: boolean;
}

function resolveRulerStepsMs(pxPerSec: number): { majorMs: number; minorMs: number } {
  if (pxPerSec >= 240) return { majorMs: 500, minorMs: 100 };
  if (pxPerSec >= 120) return { majorMs: 1000, minorMs: 200 };
  if (pxPerSec >= 55) return { majorMs: 2000, minorMs: 500 };
  if (pxPerSec >= 26) return { majorMs: 5000, minorMs: 1000 };
  if (pxPerSec >= 14) return { majorMs: 10_000, minorMs: 2000 };
  return { majorMs: 30_000, minorMs: 5000 };
}

export function VideoTimeline({
  onSeek,
  onRequestImportVideo,
  onOpenTransitions,
  compact = false,
}: VideoTimelineProps): JSX.Element {
  const clips = useVideoStore((s) => s.payload.clips);
  const audioClips = useVideoStore((s) => s.payload.audioClips);
  const overlays = useVideoStore((s) => s.payload.overlays);
  const pipTracks = useVideoStore((s) => s.payload.pipTracks);
  const effects = useVideoStore((s) => s.payload.effects);
  const subtitles = useVideoStore((s) => s.payload.subtitles);
  const markers = useVideoStore((s) => s.payload.markers ?? []);
  const currentTimeMs = useVideoStore((s) => s.currentTimeMs);
  const totalDurationMs = useVideoStore((s) => s.totalDurationMs);
  const isPlaying = useVideoStore((s) => s.isPlaying);
  const snapEnabled = useVideoStore((s) => s.snapEnabled);
  const activeSnapLineMs = useVideoStore((s) => s.activeSnapLineMs);
  const timelineZoomPxPerSec = useVideoStore((s) => s.timelineZoomPxPerSec);
  const selectedItem = useVideoStore((s) => s.selectedItem);

  const setSelectedItem = useVideoStore((s) => s.setSelectedItem);
  const setTimelineZoomPxPerSec = useVideoStore((s) => s.setTimelineZoomPxPerSec);
  const setSnapEnabled = useVideoStore((s) => s.setSnapEnabled);
  const splitSelectedClip = useVideoStore((s) => s.splitSelectedClip);
  const duplicateClip = useVideoStore((s) => s.duplicateClip);
  const duplicateOverlay = useVideoStore((s) => s.duplicateOverlay);
  const duplicateAudioClip = useVideoStore((s) => s.duplicateAudioClip);
  const duplicatePipClip = useVideoStore((s) => s.duplicatePipClip);
  const duplicateEffectClip = useVideoStore((s) => s.duplicateEffectClip);
  const trimClipToPlayheadAction = useVideoStore((s) => s.trimClipToPlayheadAction);
  const reorderClipsAction = useVideoStore((s) => s.reorderClipsAction);
  const removeClip = useVideoStore((s) => s.removeClip);
  const removeAudioClip = useVideoStore((s) => s.removeAudioClip);
  const removeOverlay = useVideoStore((s) => s.removeOverlay);
  const removePipClip = useVideoStore((s) => s.removePipClip);
  const removeEffectClip = useVideoStore((s) => s.removeEffectClip);
  const removeSubtitleCue = useVideoStore((s) => s.removeSubtitleCue);
  const addMarker = useVideoStore((s) => s.addMarker);
  const removeMarker = useVideoStore((s) => s.removeMarker);
  const showToast = useVideoStore((s) => s.showToast);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const pendingScrollLeftRef = useRef<number | null>(null);
  const drag = useTimelineDrag({ pxPerSec: timelineZoomPxPerSec, onSeek });

  const pxPerMs = timelineZoomPxPerSec / 1000;
  const displayDurationMs = Math.max(totalDurationMs, 10_000);
  const timelineWidthPx = Math.max(480, Math.round(displayDurationMs * pxPerMs) + 140);
  const playheadX = Math.round(currentTimeMs * pxPerMs);
  const snapLineX = activeSnapLineMs !== null ? Math.round(activeSnapLineMs * pxPerMs) : null;

  const selectedClipIndex =
    selectedItem?.kind === 'clip' ? clips.findIndex((c) => c.id === selectedItem.id) : -1;
  const selectedClip = selectedClipIndex >= 0 ? clips[selectedClipIndex] : null;

  // Apply cursor-anchored scrollLeft synchronously right after zoom re-renders timeline width
  useLayoutEffect(() => {
    if (pendingScrollLeftRef.current !== null && scrollRef.current) {
      scrollRef.current.scrollLeft = pendingScrollLeftRef.current;
      pendingScrollLeftRef.current = null;
    }
  }, [timelineZoomPxPerSec]);

  // Apply anchored zoom helper (shared by wheel, pinch, and +/- buttons)
  const zoomAnchoredAtOffset = useCallback(
    (nextZoom: number, anchorOffsetPx?: number) => {
      const el = scrollRef.current;
      const oldZoom = useVideoStore.getState().timelineZoomPxPerSec;
      if (nextZoom === oldZoom) return;
      if (el) {
        const anchor =
          anchorOffsetPx !== undefined
            ? anchorOffsetPx
            : Math.max(0, Math.min(el.clientWidth, Math.round(useVideoStore.getState().currentTimeMs * (oldZoom / 1000)) - el.scrollLeft));
        pendingScrollLeftRef.current = computeAnchoredScrollLeft(
          oldZoom,
          nextZoom,
          el.scrollLeft,
          anchor,
        );
      }
      setTimelineZoomPxPerSec(nextZoom);
    },
    [setTimelineZoomPxPerSec],
  );

  // Native non-passive Wheel + Two-Finger Pinch Zoom listener on timeline viewport
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      // Shift + Wheel => horizontal pan
      if (e.shiftKey && !e.ctrlKey && !e.metaKey) {
        const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
        if (delta !== 0) {
          e.preventDefault();
          el.scrollLeft += delta;
        }
        return;
      }

      // Horizontal trackpad swipe (without Ctrl/Meta pinch) => native horizontal scroll
      if (!e.ctrlKey && !e.metaKey && Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.15) {
        return;
      }

      // Vertical wheel OR trackpad Ctrl/Meta pinch => cursor-anchored timeline zoom!
      if (e.deltaY !== 0) {
        e.preventDefault();
        const rect = el.getBoundingClientRect();
        const anchorOffsetPx = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
        const curZoom = useVideoStore.getState().timelineZoomPxPerSec;
        const nextZoom = computeWheelZoomPxPerSec(curZoom, e.deltaY, {
          deltaMode: e.deltaMode,
          isPinch: e.ctrlKey || e.metaKey,
        });
        zoomAnchoredAtOffset(nextZoom, anchorOffsetPx);
      }
    };

    // Two-finger touch pinch-to-zoom on mobile/tablet
    let pinchStartDist = 0;
    let pinchStartZoom = 64;

    const getTouchDist = (t1: Touch, t2: Touch) =>
      Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        pinchStartDist = Math.max(10, getTouchDist(e.touches[0], e.touches[1]));
        pinchStartZoom = useVideoStore.getState().timelineZoomPxPerSec;
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinchStartDist > 0) {
        e.preventDefault();
        const dist = getTouchDist(e.touches[0], e.touches[1]);
        const ratio = dist / pinchStartDist;
        const rect = el.getBoundingClientRect();
        const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        const anchorOffsetPx = Math.max(0, Math.min(rect.width, midX - rect.left));
        zoomAnchoredAtOffset(Math.round(pinchStartZoom * ratio), anchorOffsetPx);
      }
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        pinchStartDist = 0;
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    el.addEventListener('touchstart', handleTouchStart, { passive: true });
    el.addEventListener('touchmove', handleTouchMove, { passive: false });
    el.addEventListener('touchend', handleTouchEnd, { passive: true });

    return () => {
      el.removeEventListener('wheel', handleWheel);
      el.removeEventListener('touchstart', handleTouchStart);
      el.removeEventListener('touchmove', handleTouchMove);
      el.removeEventListener('touchend', handleTouchEnd);
    };
  }, [zoomAnchoredAtOffset]);

  // Gently auto-follow playhead while playing so it never runs offscreen
  useEffect(() => {
    if (!isPlaying) return;
    const el = scrollRef.current;
    if (!el) return;
    const viewLeft = el.scrollLeft;
    const viewRight = viewLeft + el.clientWidth;
    if (playheadX > viewRight - 48 || playheadX < viewLeft) {
      el.scrollLeft = Math.max(0, playheadX - Math.round(el.clientWidth * 0.25));
    }
  }, [isPlaying, playheadX]);

  const { majorTicks, minorTicks } = useMemo(() => {
    const { majorMs, minorMs } = resolveRulerStepsMs(timelineZoomPxPerSec);
    const maxMs = Math.ceil(displayDurationMs / majorMs) * majorMs + majorMs;
    const majors: number[] = [];
    const minors: number[] = [];
    for (let ms = 0; ms <= maxMs; ms += minorMs) {
      if (ms % majorMs === 0) {
        majors.push(ms);
      } else {
        minors.push(ms);
      }
    }
    return { majorTicks: majors, minorTicks: minors };
  }, [displayDurationMs, timelineZoomPxPerSec]);

  const handleFitTimeline = () => {
    const el = scrollRef.current;
    const width = el?.clientWidth ?? 640;
    const fitZoom = computeFitTimelineZoomPxPerSec(totalDurationMs || 10_000, width, 64);
    pendingScrollLeftRef.current = 0;
    setTimelineZoomPxPerSec(fitZoom);
  };

  const handleSplit = () => {
    const res = splitSelectedClip(currentTimeMs);
    if (!res.ok) {
      showToast(res.error.message, 'error');
    } else {
      showToast('已於播放頭位置分割片段', 'success');
    }
  };

  const handleQuickTrimToPlayhead = (edge: 'start' | 'end') => {
    const targetId =
      selectedClip?.id ??
      clips.find((c) => {
        const end = c.timelineStartMs + getClipEffectiveDurationMs(c);
        return currentTimeMs >= c.timelineStartMs && currentTimeMs <= end;
      })?.id;
    if (!targetId) {
      showToast('請先選擇或將播放頭移至片段內', 'error');
      return;
    }
    const res = trimClipToPlayheadAction(targetId, edge, currentTimeMs);
    if (!res.ok) {
      showToast(res.error.message, 'error');
    } else {
      showToast(edge === 'start' ? '已裁切入點至播放頭' : '已裁切出點至播放頭', 'success');
    }
  };

  const handleDuplicateSelected = () => {
    if (!selectedItem) return;
    if (selectedItem.kind === 'clip') {
      const res = duplicateClip(selectedItem.id);
      if (!res.ok) showToast(res.error.message, 'error');
      else showToast('已複製影片片段', 'success');
    } else if (selectedItem.kind === 'overlay') {
      duplicateOverlay(selectedItem.id);
      showToast('已複製覆蓋層', 'success');
    } else if (selectedItem.kind === 'pip') {
      duplicatePipClip(selectedItem.id);
      showToast('已複製重疊圖層', 'success');
    } else if (selectedItem.kind === 'effect') {
      duplicateEffectClip(selectedItem.id);
      showToast('已複製特效區段', 'success');
    } else if (selectedItem.kind === 'audio') {
      duplicateAudioClip(selectedItem.id);
      showToast('已複製背景音樂', 'success');
    }
  };

  const handleToggleMarkerAtPlayhead = () => {
    if (totalDurationMs <= 0) return;
    const existing = markers.find((m) => Math.abs(m.timeMs - currentTimeMs) <= 180);
    if (existing) {
      removeMarker(existing.id);
      showToast(`已移除標記「${existing.label}」`);
    } else {
      addMarker(currentTimeMs);
      showToast('已新增時間軸標記', 'success');
    }
  };

  const handleDeleteSelected = () => {
    if (!selectedItem) return;
    if (selectedItem.kind === 'clip') {
      removeClip(selectedItem.id);
      showToast('已刪除影片片段');
    } else if (selectedItem.kind === 'audio') {
      removeAudioClip(selectedItem.id);
      showToast('已移除背景音樂');
    } else if (selectedItem.kind === 'pip') {
      removePipClip(selectedItem.id);
      showToast('已移除重疊素材');
    } else if (selectedItem.kind === 'effect') {
      removeEffectClip(selectedItem.id);
      showToast('已移除視覺特效');
    } else if (selectedItem.kind === 'subtitle') {
      removeSubtitleCue(selectedItem.id);
      showToast('已刪除字幕');
    } else {
      removeOverlay(selectedItem.id);
      showToast('已刪除覆蓋層');
    }
  };

  const zoomPercent = Math.round((timelineZoomPxPerSec / 64) * 100);
  const videoRowHeightClass = compact ? 'h-10' : 'h-14';
  const subRowHeightClass = compact ? 'h-7' : 'h-9';

  return (
    <section
      aria-label="多軌影片時間軸"
      data-testid="video-timeline"
      className={`${
        compact ? 'h-[152px]' : 'h-[220px] sm:h-[248px] lg:h-[272px]'
      } shrink-0 border-t border-white/10 bg-[#111319] flex flex-col select-none`}
    >
      {/* Timeline Action Bar — Full WCAG 2.2 AA single-pointer controls alongside wheel/pinch gestures */}
      <div className="px-2.5 sm:px-3 py-1.5 border-b border-white/8 flex items-center justify-between gap-2 overflow-x-auto scrollbar-none shrink-0">
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onRequestImportVideo}
            className="min-h-[32px] px-2.5 rounded-lg glass-capsule text-xs font-medium text-[#F4F5F7] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
            <span>新增片段</span>
          </button>

          <button
            type="button"
            disabled={clips.length === 0}
            onClick={handleSplit}
            title="於目前播放頭位置分割片段 (S)"
            className="min-h-[32px] px-2.5 rounded-lg glass-capsule text-xs font-medium text-[#F4F5F7] inline-flex items-center gap-1.5 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
          >
            <Scissors className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>分割</span>
          </button>

          {clips.length > 0 && (
            <div className="hidden md:flex items-center gap-1">
              <button
                type="button"
                onClick={() => handleQuickTrimToPlayhead('start')}
                aria-label="裁切片段開頭至播放頭"
                title="裁切片段開頭至播放頭 (Q)"
                className="h-8 px-2 rounded-lg bg-white/[0.06] border border-white/12 text-[11px] text-[#C5C9D4] hover:text-white inline-flex items-center gap-1 cursor-pointer"
              >
                <ArrowRightToLine className="w-3 h-3" aria-hidden="true" />
                <span className="hidden xl:inline">剪前方</span>
              </button>
              <button
                type="button"
                onClick={() => handleQuickTrimToPlayhead('end')}
                aria-label="裁切片段結尾至播放頭"
                title="裁切片段結尾至播放頭 (W)"
                className="h-8 px-2 rounded-lg bg-white/[0.06] border border-white/12 text-[11px] text-[#C5C9D4] hover:text-white inline-flex items-center gap-1 cursor-pointer"
              >
                <ArrowLeftToLine className="w-3 h-3" aria-hidden="true" />
                <span className="hidden xl:inline">剪後方</span>
              </button>
            </div>
          )}

          {selectedClip && (
            <>
              <span className="w-px h-4 bg-white/12 mx-0.5" aria-hidden="true" />
              <button
                type="button"
                disabled={selectedClipIndex <= 0}
                onClick={() => reorderClipsAction(selectedClipIndex, selectedClipIndex - 1)}
                aria-label="將選取片段往前移動"
                title="往前移動片段"
                className="w-8 h-8 rounded-lg glass-capsule flex items-center justify-center text-[#F4F5F7] disabled:opacity-30 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={selectedClipIndex < 0 || selectedClipIndex >= clips.length - 1}
                onClick={() => reorderClipsAction(selectedClipIndex, selectedClipIndex + 1)}
                aria-label="將選取片段往後移動"
                title="往後移動片段"
                className="w-8 h-8 rounded-lg glass-capsule flex items-center justify-center text-[#F4F5F7] disabled:opacity-30 cursor-pointer"
              >
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </>
          )}

          {selectedItem && (
            <>
              <button
                type="button"
                onClick={handleDuplicateSelected}
                aria-label="複製已選取項目"
                title="複製選取項目"
                className="w-8 h-8 rounded-lg glass-capsule flex items-center justify-center text-[#F4F5F7] cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleDeleteSelected}
                aria-label="刪除已選取項目"
                title="刪除選取項目 (Delete)"
                className="min-h-[32px] px-2 rounded-lg bg-[#EF4444]/14 border border-[#EF4444]/35 text-xs font-medium text-[#FCA5A5] hover:bg-[#EF4444]/24 inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span className="hidden lg:inline">刪除</span>
              </button>
            </>
          )}

          <span className="w-px h-4 bg-white/12 mx-0.5" aria-hidden="true" />

          <button
            type="button"
            disabled={totalDurationMs <= 0}
            onClick={handleToggleMarkerAtPlayhead}
            aria-label="新增或移除時間軸標記"
            title="於播放頭新增／移除標記 (M)"
            className="w-8 h-8 rounded-lg glass-capsule flex items-center justify-center text-[#E6C29F] disabled:opacity-35 cursor-pointer"
          >
            <Flag className="w-3.5 h-3.5" strokeWidth={1.8} aria-hidden="true" />
          </button>

          <button
            type="button"
            aria-pressed={snapEnabled}
            onClick={() => {
              const next = !snapEnabled;
              setSnapEnabled(next);
              showToast(next ? '已開啟磁吸對齊' : '已關閉磁吸對齊');
            }}
            aria-label="切換時間軸磁吸對齊"
            title={snapEnabled ? '磁吸對齊：開啟' : '磁吸對齊：關閉'}
            className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
              snapEnabled
                ? 'bg-white/18 border-white/30 text-white'
                : 'bg-white/[0.04] border-white/10 text-[#A6ABB8] hover:text-white'
            }`}
          >
            <Magnet className="w-3.5 h-3.5" strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>

        {/* Zoom Controls (Wheel + Pinch + Fit + Slider) */}
        <div
          className="flex items-center gap-1 sm:gap-1.5 shrink-0"
          title="於時間軸上滾動滑鼠滾輪即可依游標位置放大／縮小"
        >
          <button
            type="button"
            onClick={handleFitTimeline}
            aria-label="時間軸適應全覽"
            title="縮放以完整檢視全部時間軸"
            className="w-8 h-8 rounded-lg glass-capsule flex items-center justify-center text-[#C5C9D4] hover:text-white cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => zoomAnchoredAtOffset(Math.round(timelineZoomPxPerSec * 0.78))}
            aria-label="縮小時間軸"
            title="縮小時間軸 (-)"
            className="w-8 h-8 rounded-lg glass-capsule flex items-center justify-center text-[#C5C9D4] hover:text-white cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          </button>
          <input
            type="range"
            min={MIN_TIMELINE_ZOOM_PX_PER_SEC}
            max={MAX_TIMELINE_ZOOM_PX_PER_SEC}
            step={2}
            value={timelineZoomPxPerSec}
            aria-label="時間軸縮放倍率"
            onChange={(e) => zoomAnchoredAtOffset(Number(e.target.value))}
            className="hidden sm:block w-24 obsidian-slider"
          />
          <button
            type="button"
            onClick={() => zoomAnchoredAtOffset(Math.round(timelineZoomPxPerSec * 1.28))}
            aria-label="放大時間軸"
            title="放大時間軸 (+)"
            className="w-8 h-8 rounded-lg glass-capsule flex items-center justify-center text-[#C5C9D4] hover:text-white cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          </button>
          <span
            data-testid="timeline-zoom-readout"
            className="hidden md:inline-block min-w-[44px] text-right font-numeric text-[11px] text-[#C5C9D4]"
          >
            {zoomPercent}%
          </span>
        </div>
      </div>

      {/* Track Labels + Unified Vertically & Horizontally Scrollable Multi-Track Canvas */}
      <div
        ref={scrollRef}
        data-testid="timeline-scroll-viewport"
        className="relative flex-1 min-h-0 overflow-x-auto overflow-y-auto studio-scroll touch-pan-x"
      >
        <div className="flex min-w-max min-h-full">
          {/* Sticky left track legend */}
          <div className="sticky left-0 z-20 w-16 sm:w-20 shrink-0 border-r border-white/10 bg-[#0E1016] flex flex-col">
            <div className="sticky top-0 z-30 h-7 border-b border-white/8 bg-[#0E1016] flex items-center justify-center font-numeric text-[10px] text-[#A6ABB8] shrink-0">
              TIME
            </div>
            <div className="flex-1 flex flex-col py-1 px-1.5 gap-1">
              <div className={`${videoRowHeightClass} shrink-0 flex items-center gap-1.5 text-[11px] font-medium text-[#F4F5F7]`}>
                <Film className="w-3.5 h-3.5 shrink-0 text-[#F4F5F7]" strokeWidth={1.75} aria-hidden="true" />
                <span className="truncate">主影片</span>
              </div>
              {pipTracks.length > 0 && (
                <div className={`${subRowHeightClass} shrink-0 flex items-center gap-1.5 text-[11px] font-medium text-[#B8D1BF]`}>
                  <Layers className="w-3.5 h-3.5 shrink-0 text-[#7B9683]" strokeWidth={1.75} aria-hidden="true" />
                  <span className="truncate">重疊</span>
                </div>
              )}
              {effects.length > 0 && (
                <div className={`${subRowHeightClass} shrink-0 flex items-center gap-1.5 text-[11px] font-medium text-[#D1D8E3]`}>
                  <Wand2 className="w-3.5 h-3.5 shrink-0 text-[#A8B5C8]" strokeWidth={1.75} aria-hidden="true" />
                  <span className="truncate">特效</span>
                </div>
              )}
              <div className={`${subRowHeightClass} shrink-0 flex items-center gap-1.5 text-[11px] font-medium text-[#CBD8E6]`}>
                <Type className="w-3.5 h-3.5 shrink-0 text-[#9FB3C8]" strokeWidth={1.75} aria-hidden="true" />
                <span className="truncate">字貼</span>
              </div>
              {subtitles.length > 0 && (
                <div className={`${subRowHeightClass} shrink-0 flex items-center gap-1.5 text-[11px] font-medium text-[#E6DFCE]`}>
                  <Captions className="w-3.5 h-3.5 shrink-0 text-[#C8BFA8]" strokeWidth={1.75} aria-hidden="true" />
                  <span className="truncate">字幕</span>
                </div>
              )}
              <div className={`${subRowHeightClass} shrink-0 flex items-center gap-1.5 text-[11px] font-medium text-[#E6C29F]`}>
                <Music className="w-3.5 h-3.5 shrink-0 text-[#D4A373]" strokeWidth={1.75} aria-hidden="true" />
                <span className="truncate">音樂</span>
              </div>
            </div>
          </div>

          {/* Right Track Lanes + Time Ruler + Playhead */}
          <div
            style={{ width: `${timelineWidthPx}px` }}
            className="relative flex flex-col shrink-0"
          >
            {/* Interactive Time Ruler with Major/Minor Ticks & Markers */}
            <div
              role="slider"
              tabIndex={0}
              aria-label="時間軸播放頭位置"
              aria-valuemin={0}
              aria-valuemax={totalDurationMs}
              aria-valuenow={currentTimeMs}
              onPointerDown={(e) => drag.beginScrub(e, scrollRef.current)}
              onPointerMove={(e) => drag.moveScrub(e, scrollRef.current)}
              onPointerUp={drag.endScrub}
              onPointerCancel={drag.endScrub}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft') {
                  e.preventDefault();
                  onSeek(Math.max(0, currentTimeMs - 200));
                } else if (e.key === 'ArrowRight') {
                  e.preventDefault();
                  onSeek(Math.min(totalDurationMs, currentTimeMs + 200));
                }
              }}
              className="sticky top-0 z-15 relative h-7 border-b border-white/8 bg-[#13151C] cursor-pointer touch-none shrink-0"
            >
              {minorTicks.map((tickMs) => {
                const left = Math.round(tickMs * pxPerMs);
                return (
                  <span
                    key={`m-${tickMs}`}
                    style={{ left: `${left}px` }}
                    className="absolute bottom-0 w-px h-1.5 bg-white/10 pointer-events-none"
                  />
                );
              })}

              {majorTicks.map((tickMs) => {
                const left = Math.round(tickMs * pxPerMs);
                return (
                  <div
                    key={tickMs}
                    style={{ left: `${left}px` }}
                    className="absolute top-0 bottom-0 flex flex-col justify-between pointer-events-none"
                  >
                    <span className="pl-1 pt-0.5 font-numeric text-[10px] text-[#A6ABB8] whitespace-nowrap">
                      {formatTimecodeMs(tickMs, timelineZoomPxPerSec >= 240)}
                    </span>
                    <span className="w-px h-2.5 bg-white/24" />
                  </div>
                );
              })}

              {/* Interactive Timeline Markers */}
              {markers.map((marker) => {
                const left = Math.round(marker.timeMs * pxPerMs);
                return (
                  <button
                    key={marker.id}
                    type="button"
                    title={`${marker.label}（${formatTimecodeMs(marker.timeMs, true)}）— 點擊跳轉，雙擊刪除`}
                    aria-label={`標記 ${marker.label}`}
                    style={{ left: `${left}px` }}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSeek(marker.timeMs);
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      removeMarker(marker.id);
                      showToast(`已移除標記「${marker.label}」`);
                    }}
                    className="absolute top-0.5 -ml-2 z-20 w-4 h-4 flex items-center justify-center text-[#E6C29F] hover:text-white cursor-pointer"
                  >
                    <span className="w-2.5 h-2.5 rotate-45 bg-[#D4A373] border border-[#F4F5F7] rounded-[2px] shadow" />
                  </button>
                );
              })}
            </div>

            {/* Multi-Track Lanes */}
            <div className="relative flex-1 flex flex-col py-1 gap-1">
              {/* Track 1: Main Video Track (Ivory Filmstrip + Transition Badges) */}
              <div className={`relative ${videoRowHeightClass} shrink-0 bg-white/[0.02] border-y border-white/[0.05]`}>
                {clips.length === 0 ? (
                  <div className="h-full flex items-center pl-3 text-xs text-[#A6ABB8]">
                    點擊「新增片段」或拖放影片至預覽區（支援滾輪縮放時間軸）
                  </div>
                ) : (
                  clips.map((clip, clipIdx) => {
                    const effDur = getClipEffectiveDurationMs(clip);
                    const leftPx = Math.round(clip.timelineStartMs * pxPerMs);
                    const widthPx = Math.max(36, Math.round(effDur * pxPerMs));
                    const isSelected =
                      selectedItem?.kind === 'clip' && selectedItem.id === clip.id;
                    const hasNextClip = clipIdx < clips.length - 1;
                    const activeTrans =
                      clip.transitionOut && clip.transitionOut.type !== 'none'
                        ? TRANSITION_PRESETS.find((t) => t.type === clip.transitionOut?.type)
                        : null;

                    return (
                      <div key={clip.id}>
                        <div
                          style={{ left: `${leftPx}px`, width: `${widthPx}px` }}
                          onClick={() => setSelectedItem({ kind: 'clip', id: clip.id })}
                          className={`absolute top-0.5 bottom-0.5 rounded-lg overflow-hidden bg-[#1A1D26] transition-colors cursor-pointer ${
                            isSelected
                              ? 'ring-2 ring-[#F4F5F7] z-10'
                              : 'border border-white/22 hover:border-white/40'
                          }`}
                        >
                          {/* Thumbnail strip */}
                          <div className="absolute inset-0 flex overflow-hidden opacity-75">
                            {clip.thumbnails.length > 0 ? (
                              clip.thumbnails.map((src, idx) => (
                                <img
                                  key={idx}
                                  src={src}
                                  alt=""
                                  draggable={false}
                                  className="h-full flex-1 min-w-0 object-cover pointer-events-none"
                                />
                              ))
                            ) : (
                              <div className="w-full h-full bg-[#1C202B]" />
                            )}
                          </div>

                          {/* Top label & badges */}
                          <div className="relative z-10 h-full px-3.5 py-0.5 flex flex-col justify-between bg-gradient-to-b from-black/55 via-transparent to-black/65 pointer-events-none">
                            <span className="text-[11px] font-medium text-[#F4F5F7] truncate">
                              {clip.fileName}
                            </span>
                            {!compact && (
                              <div className="flex items-center gap-1">
                                {hasActiveSpeedCurve(clip) ? (
                                  <span className="px-1.5 py-0.2 rounded bg-black/75 border border-white/25 font-numeric text-[10px] text-[#F4F5F7] inline-flex items-center gap-0.5">
                                    <Activity className="w-2.5 h-2.5" aria-hidden="true" />
                                    <span>曲線</span>
                                  </span>
                                ) : (
                                  clip.speed !== 1 && (
                                    <span className="px-1.5 py-0.2 rounded bg-black/70 border border-white/20 font-numeric text-[10px] text-[#F4F5F7]">
                                      {clip.speed}x
                                    </span>
                                  )
                                )}
                                {clip.transform?.fitMode === 'cover' && (
                                  <span className="px-1 rounded bg-black/70 border border-white/18 text-[9px] text-[#C5C9D4]">
                                    填滿
                                  </span>
                                )}
                                {clip.muted && (
                                  <span className="p-0.5 rounded bg-black/70 text-[#FCA5A5]">
                                    <VolumeX className="w-2.5 h-2.5" aria-hidden="true" />
                                  </span>
                                )}
                                <span className="font-numeric text-[10px] text-[#E2E5EC] ml-auto">
                                  {formatTimecodeMs(effDur, true)}
                                </span>
                              </div>
                            )}
                          </div>

                          {/* Left Trim Handle */}
                          <div
                            role="button"
                            tabIndex={0}
                            aria-label={`調整 ${clip.fileName} 開頭修剪`}
                            onPointerDown={(e) => drag.beginClipTrim(e, clip, 'start')}
                            onPointerMove={drag.moveClipTrim}
                            onPointerUp={drag.endClipTrim}
                            onPointerCancel={drag.endClipTrim}
                            className={`absolute left-0 top-0 bottom-0 w-3 z-20 flex items-center justify-center cursor-ew-resize touch-none ${
                              isSelected ? 'bg-[#F4F5F7]/90' : 'bg-white/22 hover:bg-white/45'
                            }`}
                          >
                            <span className="w-0.5 h-4 rounded-full bg-[#0B0C10]" />
                          </div>

                          {/* Right Trim Handle */}
                          <div
                            role="button"
                            tabIndex={0}
                            aria-label={`調整 ${clip.fileName} 結尾修剪`}
                            onPointerDown={(e) => drag.beginClipTrim(e, clip, 'end')}
                            onPointerMove={drag.moveClipTrim}
                            onPointerUp={drag.endClipTrim}
                            onPointerCancel={drag.endClipTrim}
                            className={`absolute right-0 top-0 bottom-0 w-3 z-20 flex items-center justify-center cursor-ew-resize touch-none ${
                              isSelected ? 'bg-[#F4F5F7]/90' : 'bg-white/22 hover:bg-white/45'
                            }`}
                          >
                            <span className="w-0.5 h-4 rounded-full bg-[#0B0C10]" />
                          </div>
                        </div>

                        {/* Interactive Cut Transition Badge between adjacent clips */}
                        {hasNextClip && (
                          <button
                            type="button"
                            aria-label={
                              activeTrans
                                ? `編輯轉場：${activeTrans.label}`
                                : `於 ${clip.fileName} 後新增轉場`
                            }
                            title={
                              activeTrans
                                ? `轉場：${activeTrans.label} (${((clip.transitionOut?.durationMs ?? 500) / 1000).toFixed(1)}s)`
                                : '點擊設定轉場特效'
                            }
                            style={{ left: `${leftPx + widthPx}px` }}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedItem({ kind: 'clip', id: clip.id });
                              onOpenTransitions?.();
                            }}
                            className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 z-25 h-6 min-w-[24px] px-1 rounded-md border flex items-center justify-center gap-0.5 transition-transform hover:scale-110 cursor-pointer ${
                              activeTrans
                                ? 'bg-[#F4F5F7] text-[#0B0C10] border-white shadow-[0_2px_10px_rgba(0,0,0,0.65)]'
                                : 'bg-[#181B24]/95 text-[#C5C9D4] border-white/30 hover:border-white/60 hover:text-white'
                            }`}
                          >
                            <Sparkles className="w-3 h-3" strokeWidth={2} aria-hidden="true" />
                            {activeTrans && !compact && (
                              <span className="text-[9px] font-semibold leading-none">
                                {activeTrans.shortLabel}
                              </span>
                            )}
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Optional Track 2: PiP Video & Image Overlays (Muted Sage) */}
              {pipTracks.length > 0 && (
                <div className={`relative ${subRowHeightClass} shrink-0 bg-[#7B9683]/[0.05] border-y border-[#7B9683]/14`}>
                  {pipTracks.map((pip) => {
                    const leftPx = Math.round(pip.startMs * pxPerMs);
                    const widthPx = Math.max(
                      32,
                      Math.round((pip.endMs - pip.startMs) * pxPerMs),
                    );
                    const isSelected =
                      selectedItem?.kind === 'pip' && selectedItem.id === pip.id;

                    return (
                      <div
                        key={pip.id}
                        style={{ left: `${leftPx}px`, width: `${widthPx}px` }}
                        onPointerDown={(e) => drag.beginRangeDrag(e, 'pip', pip, 'move')}
                        onPointerMove={drag.moveRangeDrag}
                        onPointerUp={drag.endRangeDrag}
                        onPointerCancel={drag.endRangeDrag}
                        className={`absolute top-0.5 bottom-0.5 rounded-md bg-[#7B9683]/22 border px-2.5 flex items-center gap-1.5 cursor-grab active:cursor-grabbing touch-none ${
                          isSelected
                            ? 'border-[#B8D1BF] ring-1 ring-[#B8D1BF] z-10'
                            : 'border-[#7B9683]/45 hover:border-[#B8D1BF]/75'
                        }`}
                      >
                        <Layers className="w-3 h-3 shrink-0 text-[#B8D1BF]" aria-hidden="true" />
                        <span className="text-[11px] font-medium text-[#E5F2E8] truncate pointer-events-none">
                          {pip.fileName}
                        </span>
                        <div
                          onPointerDown={(e) => drag.beginRangeDrag(e, 'pip', pip, 'start')}
                          onPointerMove={drag.moveRangeDrag}
                          onPointerUp={drag.endRangeDrag}
                          onPointerCancel={drag.endRangeDrag}
                          className="absolute left-0 top-0 bottom-0 w-2.5 cursor-ew-resize hover:bg-[#B8D1BF]/45 rounded-l-md touch-none"
                        />
                        <div
                          onPointerDown={(e) => drag.beginRangeDrag(e, 'pip', pip, 'end')}
                          onPointerMove={drag.moveRangeDrag}
                          onPointerUp={drag.endRangeDrag}
                          onPointerCancel={drag.endRangeDrag}
                          className="absolute right-0 top-0 bottom-0 w-2.5 cursor-ew-resize hover:bg-[#B8D1BF]/45 rounded-r-md touch-none"
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Optional Track 3: Visual Effects (Muted Steel-Silver) */}
              {effects.length > 0 && (
                <div className={`relative ${subRowHeightClass} shrink-0 bg-white/[0.03] border-y border-white/10`}>
                  {effects.map((fx) => {
                    const leftPx = Math.round(fx.startMs * pxPerMs);
                    const widthPx = Math.max(
                      32,
                      Math.round((fx.endMs - fx.startMs) * pxPerMs),
                    );
                    const isSelected =
                      selectedItem?.kind === 'effect' && selectedItem.id === fx.id;

                    return (
                      <div
                        key={fx.id}
                        style={{ left: `${leftPx}px`, width: `${widthPx}px` }}
                        onPointerDown={(e) => drag.beginRangeDrag(e, 'effect', fx, 'move')}
                        onPointerMove={drag.moveRangeDrag}
                        onPointerUp={drag.endRangeDrag}
                        onPointerCancel={drag.endRangeDrag}
                        className={`absolute top-0.5 bottom-0.5 rounded-md bg-white/[0.12] border px-2.5 flex items-center gap-1.5 cursor-grab active:cursor-grabbing touch-none ${
                          isSelected
                            ? 'border-[#F4F5F7] ring-1 ring-[#F4F5F7] z-10'
                            : 'border-white/25 hover:border-white/50'
                        }`}
                      >
                        <Wand2 className="w-3 h-3 shrink-0 text-[#E2E5EC]" aria-hidden="true" />
                        <span className="text-[11px] font-medium text-[#F4F5F7] truncate pointer-events-none">
                          {fx.label}
                        </span>
                        <div
                          onPointerDown={(e) => drag.beginRangeDrag(e, 'effect', fx, 'start')}
                          onPointerMove={drag.moveRangeDrag}
                          onPointerUp={drag.endRangeDrag}
                          onPointerCancel={drag.endRangeDrag}
                          className="absolute left-0 top-0 bottom-0 w-2.5 cursor-ew-resize hover:bg-white/40 rounded-l-md touch-none"
                        />
                        <div
                          onPointerDown={(e) => drag.beginRangeDrag(e, 'effect', fx, 'end')}
                          onPointerMove={drag.moveRangeDrag}
                          onPointerUp={drag.endRangeDrag}
                          onPointerCancel={drag.endRangeDrag}
                          className="absolute right-0 top-0 bottom-0 w-2.5 cursor-ew-resize hover:bg-white/40 rounded-r-md touch-none"
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Track 4: Text & Sticker Overlays (Restrained Cool Slate-Silver) */}
              <div className={`relative ${subRowHeightClass} shrink-0 bg-[#9FB3C8]/[0.04] border-y border-[#9FB3C8]/12`}>
                {overlays.map((overlay) => {
                  const leftPx = Math.round(overlay.startMs * pxPerMs);
                  const widthPx = Math.max(
                    32,
                    Math.round((overlay.endMs - overlay.startMs) * pxPerMs),
                  );
                  const isSelected =
                    selectedItem?.kind === 'overlay' && selectedItem.id === overlay.id;
                  const label =
                    overlay.payload.type === 'text'
                      ? overlay.payload.text || '文字'
                      : overlay.payload.type === 'widget-sticker'
                        ? overlay.payload.title || '互動貼圖'
                        : overlay.payload.label || '去背貼圖';

                  return (
                    <div
                      key={overlay.id}
                      style={{ left: `${leftPx}px`, width: `${widthPx}px` }}
                      onPointerDown={(e) => drag.beginOverlayDrag(e, overlay, 'move')}
                      onPointerMove={drag.moveOverlayDrag}
                      onPointerUp={drag.endOverlayDrag}
                      onPointerCancel={drag.endOverlayDrag}
                      className={`absolute top-0.5 bottom-0.5 rounded-md bg-[#9FB3C8]/18 border px-2.5 flex items-center gap-1.5 cursor-grab active:cursor-grabbing touch-none ${
                        isSelected
                          ? 'border-[#CBD8E6] ring-1 ring-[#CBD8E6] z-10'
                          : 'border-[#9FB3C8]/38 hover:border-[#CBD8E6]/70'
                      }`}
                    >
                      {overlay.kind === 'text' ? (
                        <Type className="w-3 h-3 shrink-0 text-[#CBD8E6]" aria-hidden="true" />
                      ) : (
                        <Sticker className="w-3 h-3 shrink-0 text-[#CBD8E6]" aria-hidden="true" />
                      )}
                      <span className="text-[11px] font-medium text-[#E6EFF8] truncate pointer-events-none">
                        {label}
                      </span>

                      {/* Left/Right duration handles */}
                      <div
                        onPointerDown={(e) => drag.beginOverlayDrag(e, overlay, 'start')}
                        onPointerMove={drag.moveOverlayDrag}
                        onPointerUp={drag.endOverlayDrag}
                        onPointerCancel={drag.endOverlayDrag}
                        className="absolute left-0 top-0 bottom-0 w-2.5 cursor-ew-resize hover:bg-[#CBD8E6]/40 rounded-l-md touch-none"
                      />
                      <div
                        onPointerDown={(e) => drag.beginOverlayDrag(e, overlay, 'end')}
                        onPointerMove={drag.moveOverlayDrag}
                        onPointerUp={drag.endOverlayDrag}
                        onPointerCancel={drag.endOverlayDrag}
                        className="absolute right-0 top-0 bottom-0 w-2.5 cursor-ew-resize hover:bg-[#CBD8E6]/40 rounded-r-md touch-none"
                      />
                    </div>
                  );
                })}
              </div>

              {/* Optional Track 5: Subtitles (Soft Parchment Sand) */}
              {subtitles.length > 0 && (
                <div className={`relative ${subRowHeightClass} shrink-0 bg-[#C8BFA8]/[0.05] border-y border-[#C8BFA8]/14`}>
                  {subtitles.map((cue) => {
                    const leftPx = Math.round(cue.startMs * pxPerMs);
                    const widthPx = Math.max(
                      32,
                      Math.round((cue.endMs - cue.startMs) * pxPerMs),
                    );
                    const isSelected =
                      selectedItem?.kind === 'subtitle' && selectedItem.id === cue.id;

                    return (
                      <div
                        key={cue.id}
                        style={{ left: `${leftPx}px`, width: `${widthPx}px` }}
                        onPointerDown={(e) => drag.beginRangeDrag(e, 'subtitle', cue, 'move')}
                        onPointerMove={drag.moveRangeDrag}
                        onPointerUp={drag.endRangeDrag}
                        onPointerCancel={drag.endRangeDrag}
                        className={`absolute top-0.5 bottom-0.5 rounded-md bg-[#C8BFA8]/20 border px-2.5 flex items-center gap-1.5 cursor-grab active:cursor-grabbing touch-none ${
                          isSelected
                            ? 'border-[#F2EBDA] ring-1 ring-[#F2EBDA] z-10'
                            : 'border-[#C8BFA8]/42 hover:border-[#F2EBDA]/75'
                        }`}
                      >
                        <Captions className="w-3 h-3 shrink-0 text-[#E6DFCE]" aria-hidden="true" />
                        <span className="text-[11px] font-medium text-[#F4F0E6] truncate pointer-events-none">
                          {cue.text}
                        </span>
                        <div
                          onPointerDown={(e) => drag.beginRangeDrag(e, 'subtitle', cue, 'start')}
                          onPointerMove={drag.moveRangeDrag}
                          onPointerUp={drag.endRangeDrag}
                          onPointerCancel={drag.endRangeDrag}
                          className="absolute left-0 top-0 bottom-0 w-2.5 cursor-ew-resize hover:bg-[#F2EBDA]/45 rounded-l-md touch-none"
                        />
                        <div
                          onPointerDown={(e) => drag.beginRangeDrag(e, 'subtitle', cue, 'end')}
                          onPointerMove={drag.moveRangeDrag}
                          onPointerUp={drag.endRangeDrag}
                          onPointerCancel={drag.endRangeDrag}
                          className="absolute right-0 top-0 bottom-0 w-2.5 cursor-ew-resize hover:bg-[#F2EBDA]/45 rounded-r-md touch-none"
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Track 6: BGM Audio Track (Draggable + Trimmable + Fade Indicators) */}
              <div className={`relative ${subRowHeightClass} shrink-0 bg-[#D4A373]/[0.04] border-y border-[#D4A373]/12`}>
                {audioClips.map((audio) => {
                  const durMs = Math.max(200, audio.trimEndMs - audio.trimStartMs);
                  const leftPx = Math.round(audio.timelineStartMs * pxPerMs);
                  const widthPx = Math.max(40, Math.round(durMs * pxPerMs));
                  const isSelected =
                    selectedItem?.kind === 'audio' && selectedItem.id === audio.id;
                  const fadeInPx = Math.min(
                    Math.round(widthPx * 0.45),
                    Math.round((audio.fadeInMs ?? 0) * pxPerMs),
                  );
                  const fadeOutPx = Math.min(
                    Math.round(widthPx * 0.45),
                    Math.round((audio.fadeOutMs ?? 0) * pxPerMs),
                  );

                  return (
                    <div
                      key={audio.id}
                      style={{ left: `${leftPx}px`, width: `${widthPx}px` }}
                      onPointerDown={(e) => drag.beginAudioDrag(e, audio, 'move')}
                      onPointerMove={drag.moveAudioDrag}
                      onPointerUp={drag.endAudioDrag}
                      onPointerCancel={drag.endAudioDrag}
                      className={`absolute top-0.5 bottom-0.5 rounded-md bg-[#D4A373]/16 border px-2.5 flex items-center justify-between gap-1.5 overflow-hidden cursor-grab active:cursor-grabbing touch-none ${
                        isSelected
                          ? 'border-[#E6C29F] ring-1 ring-[#E6C29F] z-10'
                          : 'border-[#D4A373]/38 hover:border-[#E6C29F]/70'
                      }`}
                    >
                      {/* Fade-in / Fade-out visual ramps */}
                      {fadeInPx > 2 && (
                        <div
                          aria-hidden="true"
                          style={{
                            width: `${fadeInPx}px`,
                            clipPath: 'polygon(0 0, 100% 0, 0 100%)',
                          }}
                          className="absolute left-0 top-0 bottom-0 bg-black/40 pointer-events-none"
                        />
                      )}
                      {fadeOutPx > 2 && (
                        <div
                          aria-hidden="true"
                          style={{
                            width: `${fadeOutPx}px`,
                            clipPath: 'polygon(0 0, 100% 0, 100% 100%)',
                          }}
                          className="absolute right-0 top-0 bottom-0 bg-black/40 pointer-events-none"
                        />
                      )}

                      <span className="relative z-10 flex items-center gap-1.5 min-w-0 pointer-events-none">
                        <Music className="w-3 h-3 shrink-0 text-[#E6C29F]" aria-hidden="true" />
                        <span className="text-[11px] font-medium text-[#F3DEC7] truncate">
                          {audio.title}
                        </span>
                      </span>
                      <span className="relative z-10 font-numeric text-[10px] text-[#E6C29F] shrink-0 pointer-events-none">
                        {audio.muted ? '靜音' : `${Math.round(audio.volume * 100)}%`}
                      </span>

                      {/* Left/Right BGM Trim Handles */}
                      <div
                        onPointerDown={(e) => drag.beginAudioDrag(e, audio, 'start')}
                        onPointerMove={drag.moveAudioDrag}
                        onPointerUp={drag.endAudioDrag}
                        onPointerCancel={drag.endAudioDrag}
                        className="absolute left-0 top-0 bottom-0 w-2.5 z-20 cursor-ew-resize hover:bg-[#E6C29F]/45 rounded-l-md touch-none"
                      />
                      <div
                        onPointerDown={(e) => drag.beginAudioDrag(e, audio, 'end')}
                        onPointerMove={drag.moveAudioDrag}
                        onPointerUp={drag.endAudioDrag}
                        onPointerCancel={drag.endAudioDrag}
                        className="absolute right-0 top-0 bottom-0 w-2.5 z-20 cursor-ew-resize hover:bg-[#E6C29F]/45 rounded-r-md touch-none"
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Active Magnetic Snap Guide Line */}
            {snapLineX !== null && (
              <div
                aria-hidden="true"
                style={{ transform: `translateX(${snapLineX}px)` }}
                className="pointer-events-none absolute top-0 bottom-0 left-0 z-25 w-[1.5px] bg-[#F4F5F7]/80 shadow-[0_0_8px_rgba(244,245,247,0.75)]"
              />
            )}

            {/* Full-Height Slender Crimson Playhead Needle */}
            <div
              style={{ transform: `translateX(${playheadX}px)` }}
              className="pointer-events-none absolute top-0 bottom-0 left-0 z-30"
            >
              <div className="w-3.5 h-3.5 -ml-[7px] rounded-b-md bg-[#EF4444] shadow-[0_2px_8px_rgba(239,68,68,0.45)]" />
              <div className="w-[2px] -ml-[1px] h-full bg-[#EF4444]" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
