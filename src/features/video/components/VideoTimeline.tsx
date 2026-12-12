import { useMemo, useRef, type JSX } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Film,
  Music,
  Plus,
  Scissors,
  Sticker,
  Trash2,
  Type,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { formatTimecodeMs, getClipEffectiveDurationMs } from '../engine/timelineMath';
import { useTimelineDrag } from '../hooks/useTimelineDrag';
import { useVideoStore } from '../store/useVideoStore';

interface VideoTimelineProps {
  onSeek: (timeMs: number) => void;
  onRequestImportVideo: () => void;
}

const TRIM_STEP_MS = 200;

export function VideoTimeline({
  onSeek,
  onRequestImportVideo,
}: VideoTimelineProps): JSX.Element {
  const clips = useVideoStore((s) => s.payload.clips);
  const audioClips = useVideoStore((s) => s.payload.audioClips);
  const overlays = useVideoStore((s) => s.payload.overlays);
  const currentTimeMs = useVideoStore((s) => s.currentTimeMs);
  const totalDurationMs = useVideoStore((s) => s.totalDurationMs);
  const timelineZoomPxPerSec = useVideoStore((s) => s.timelineZoomPxPerSec);
  const selectedItem = useVideoStore((s) => s.selectedItem);

  const setSelectedItem = useVideoStore((s) => s.setSelectedItem);
  const setTimelineZoomPxPerSec = useVideoStore((s) => s.setTimelineZoomPxPerSec);
  const splitSelectedClip = useVideoStore((s) => s.splitSelectedClip);
  const reorderClipsAction = useVideoStore((s) => s.reorderClipsAction);
  const trimClipAction = useVideoStore((s) => s.trimClipAction);
  const removeClip = useVideoStore((s) => s.removeClip);
  const removeAudioClip = useVideoStore((s) => s.removeAudioClip);
  const removeOverlay = useVideoStore((s) => s.removeOverlay);
  const showToast = useVideoStore((s) => s.showToast);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const drag = useTimelineDrag({ pxPerSec: timelineZoomPxPerSec, onSeek });

  const pxPerMs = timelineZoomPxPerSec / 1000;
  const displayDurationMs = Math.max(totalDurationMs, 10_000);
  const timelineWidthPx = Math.max(480, Math.round(displayDurationMs * pxPerMs) + 120);
  const playheadX = Math.round(currentTimeMs * pxPerMs);

  const selectedClipIndex =
    selectedItem?.kind === 'clip' ? clips.findIndex((c) => c.id === selectedItem.id) : -1;
  const selectedClip = selectedClipIndex >= 0 ? clips[selectedClipIndex] : null;

  const rulerTicks = useMemo(() => {
    const stepSec = timelineZoomPxPerSec >= 100 ? 1 : timelineZoomPxPerSec >= 48 ? 2 : 5;
    const totalSec = Math.ceil(displayDurationMs / 1000) + stepSec;
    const ticks: number[] = [];
    for (let s = 0; s <= totalSec; s += stepSec) {
      ticks.push(s * 1000);
    }
    return ticks;
  }, [displayDurationMs, timelineZoomPxPerSec]);

  const handleSplit = () => {
    const res = splitSelectedClip(currentTimeMs);
    if (!res.ok) {
      showToast(res.error.message, 'error');
    } else {
      showToast('已於播放頭位置分割片段', 'success');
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
    } else {
      removeOverlay(selectedItem.id);
      showToast('已刪除覆蓋層');
    }
  };

  const handleNudgeTrim = (edge: 'start' | 'end', deltaMs: number) => {
    if (!selectedClip) return;
    const nextStart =
      edge === 'start' ? selectedClip.trimStartMs + deltaMs : selectedClip.trimStartMs;
    const nextEnd =
      edge === 'end' ? selectedClip.trimEndMs + deltaMs : selectedClip.trimEndMs;
    const res = trimClipAction(selectedClip.id, nextStart, nextEnd, true);
    if (!res.ok) showToast(res.error.message, 'error');
  };

  return (
    <section
      aria-label="多軌影片時間軸"
      className="h-[220px] sm:h-[248px] lg:h-[268px] shrink-0 border-t border-white/10 bg-[#111319] flex flex-col select-none"
    >
      {/* Timeline Action Bar — Full WCAG 2.2 AA single-pointer controls alongside gestures */}
      <div className="px-3 py-1.5 border-b border-white/8 flex items-center justify-between gap-2 overflow-x-auto scrollbar-none shrink-0">
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onRequestImportVideo}
            className="min-h-[34px] px-2.5 rounded-lg glass-capsule text-xs font-medium text-[#F4F5F7] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
            <span>新增片段</span>
          </button>

          <button
            type="button"
            disabled={clips.length === 0}
            onClick={handleSplit}
            title="於目前播放頭位置分割片段"
            className="min-h-[34px] px-2.5 rounded-lg glass-capsule text-xs font-medium text-[#F4F5F7] inline-flex items-center gap-1.5 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
          >
            <Scissors className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>分割</span>
          </button>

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

              <div className="hidden xl:flex items-center gap-1 ml-1">
                <button
                  type="button"
                  onClick={() => handleNudgeTrim('start', TRIM_STEP_MS)}
                  className="h-8 px-2 rounded-lg bg-white/[0.06] border border-white/12 text-[11px] font-numeric text-[#C5C9D4] hover:text-white cursor-pointer"
                  title="片段開頭內縮 0.2 秒"
                >
                  入點 +0.2s
                </button>
                <button
                  type="button"
                  onClick={() => handleNudgeTrim('end', -TRIM_STEP_MS)}
                  className="h-8 px-2 rounded-lg bg-white/[0.06] border border-white/12 text-[11px] font-numeric text-[#C5C9D4] hover:text-white cursor-pointer"
                  title="片段結尾內縮 0.2 秒"
                >
                  出點 -0.2s
                </button>
              </div>
            </>
          )}

          {selectedItem && (
            <button
              type="button"
              onClick={handleDeleteSelected}
              aria-label="刪除已選取項目"
              title="刪除選取項目"
              className="min-h-[34px] px-2.5 rounded-lg bg-[#EF4444]/14 border border-[#EF4444]/35 text-xs font-medium text-[#FCA5A5] hover:bg-[#EF4444]/24 inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span className="hidden sm:inline">刪除</span>
            </button>
          )}
        </div>

        {/* Zoom Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setTimelineZoomPxPerSec(timelineZoomPxPerSec - 16)}
            aria-label="縮小時間軸"
            className="w-8 h-8 rounded-lg glass-capsule flex items-center justify-center text-[#C5C9D4] hover:text-white cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          </button>
          <input
            type="range"
            min={24}
            max={180}
            step={4}
            value={timelineZoomPxPerSec}
            aria-label="時間軸縮放倍率"
            onChange={(e) => setTimelineZoomPxPerSec(Number(e.target.value))}
            className="hidden sm:block w-20 obsidian-slider"
          />
          <button
            type="button"
            onClick={() => setTimelineZoomPxPerSec(timelineZoomPxPerSec + 16)}
            aria-label="放大時間軸"
            className="w-8 h-8 rounded-lg glass-capsule flex items-center justify-center text-[#C5C9D4] hover:text-white cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Track Labels + Horizontally Scrollable Multi-Track Canvas */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Sticky left track legend */}
        <div className="w-16 sm:w-20 shrink-0 border-r border-white/10 bg-[#0E1016] flex flex-col z-10">
          <div className="h-7 border-b border-white/8 flex items-center justify-center font-numeric text-[10px] text-[#A6ABB8]">
            TIME
          </div>
          <div className="flex-1 flex flex-col justify-around py-1.5 px-1.5 gap-1">
            <div className="h-14 flex items-center gap-1.5 text-[11px] font-medium text-[#F4F5F7]">
              <Film className="w-3.5 h-3.5 shrink-0 text-[#F4F5F7]" strokeWidth={1.75} aria-hidden="true" />
              <span className="truncate">主影片</span>
            </div>
            <div className="h-9 flex items-center gap-1.5 text-[11px] font-medium text-[#CBD8E6]">
              <Type className="w-3.5 h-3.5 shrink-0 text-[#9FB3C8]" strokeWidth={1.75} aria-hidden="true" />
              <span className="truncate">字貼</span>
            </div>
            <div className="h-9 flex items-center gap-1.5 text-[11px] font-medium text-[#E6C29F]">
              <Music className="w-3.5 h-3.5 shrink-0 text-[#D4A373]" strokeWidth={1.75} aria-hidden="true" />
              <span className="truncate">配樂</span>
            </div>
          </div>
        </div>

        {/* Scrollable timeline tracks area */}
        <div
          ref={scrollRef}
          className="relative flex-1 overflow-x-auto overflow-y-hidden studio-scroll touch-pan-x"
        >
          <div
            style={{ width: `${timelineWidthPx}px` }}
            className="relative h-full flex flex-col"
          >
            {/* Interactive Time Ruler */}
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
              className="relative h-7 border-b border-white/8 bg-[#13151C] cursor-pointer touch-none shrink-0"
            >
              {rulerTicks.map((tickMs) => {
                const left = Math.round(tickMs * pxPerMs);
                return (
                  <div
                    key={tickMs}
                    style={{ left: `${left}px` }}
                    className="absolute top-0 bottom-0 flex flex-col justify-between pointer-events-none"
                  >
                    <span className="pl-1 pt-0.5 font-numeric text-[10px] text-[#A6ABB8]">
                      {formatTimecodeMs(tickMs)}
                    </span>
                    <span className="w-px h-2 bg-white/18" />
                  </div>
                );
              })}
            </div>

            {/* Three Horizontal Tracks */}
            <div className="relative flex-1 flex flex-col justify-around py-1.5 gap-1">
              {/* Track 1: Main Video Track (Ivory Filmstrip) */}
              <div className="relative h-14 bg-white/[0.02] border-y border-white/[0.05]">
                {clips.length === 0 ? (
                  <div className="h-full flex items-center pl-3 text-xs text-[#A6ABB8]">
                    點擊「新增片段」或拖放影片至預覽區
                  </div>
                ) : (
                  clips.map((clip) => {
                    const effDur = getClipEffectiveDurationMs(clip);
                    const leftPx = Math.round(clip.timelineStartMs * pxPerMs);
                    const widthPx = Math.max(36, Math.round(effDur * pxPerMs));
                    const isSelected =
                      selectedItem?.kind === 'clip' && selectedItem.id === clip.id;

                    return (
                      <div
                        key={clip.id}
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
                        <div className="relative z-10 h-full px-3 py-1 flex flex-col justify-between bg-gradient-to-b from-black/55 via-transparent to-black/60 pointer-events-none">
                          <span className="text-[11px] font-medium text-[#F4F5F7] truncate">
                            {clip.fileName}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {clip.speed !== 1 && (
                              <span className="px-1.5 py-0.2 rounded bg-black/70 border border-white/20 font-numeric text-[10px] text-[#F4F5F7]">
                                {clip.speed}x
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
                          className={`absolute left-0 top-0 bottom-0 w-3.5 z-20 flex items-center justify-center cursor-ew-resize touch-none ${
                            isSelected ? 'bg-[#F4F5F7]/90' : 'bg-white/25 hover:bg-white/50'
                          }`}
                        >
                          <span className="w-0.5 h-5 rounded-full bg-[#0B0C10]" />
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
                          className={`absolute right-0 top-0 bottom-0 w-3.5 z-20 flex items-center justify-center cursor-ew-resize touch-none ${
                            isSelected ? 'bg-[#F4F5F7]/90' : 'bg-white/25 hover:bg-white/50'
                          }`}
                        >
                          <span className="w-0.5 h-5 rounded-full bg-[#0B0C10]" />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Track 2: Text & Cutout Sticker Overlays (Restrained Cool Slate-Silver) */}
              <div className="relative h-9 bg-[#9FB3C8]/[0.04] border-y border-[#9FB3C8]/12">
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

              {/* Track 3: BGM Audio Track (Restrained Warm Muted Amber) */}
              <div className="relative h-9 bg-[#D4A373]/[0.04] border-y border-[#D4A373]/12">
                {audioClips.map((audio) => {
                  const durMs = Math.max(200, audio.trimEndMs - audio.trimStartMs);
                  const leftPx = Math.round(audio.timelineStartMs * pxPerMs);
                  const widthPx = Math.max(40, Math.round(durMs * pxPerMs));
                  const isSelected =
                    selectedItem?.kind === 'audio' && selectedItem.id === audio.id;

                  return (
                    <button
                      key={audio.id}
                      type="button"
                      style={{ left: `${leftPx}px`, width: `${widthPx}px` }}
                      onClick={() => setSelectedItem({ kind: 'audio', id: audio.id })}
                      className={`absolute top-0.5 bottom-0.5 rounded-md bg-[#D4A373]/16 border px-2.5 flex items-center justify-between gap-1.5 text-left cursor-pointer ${
                        isSelected
                          ? 'border-[#E6C29F] ring-1 ring-[#E6C29F] z-10'
                          : 'border-[#D4A373]/38 hover:border-[#E6C29F]/70'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <Music className="w-3 h-3 shrink-0 text-[#E6C29F]" aria-hidden="true" />
                        <span className="text-[11px] font-medium text-[#F3DEC7] truncate">
                          {audio.title}
                        </span>
                      </span>
                      <span className="font-numeric text-[10px] text-[#E6C29F] shrink-0">
                        {audio.muted ? '靜音' : `${Math.round(audio.volume * 100)}%`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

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
