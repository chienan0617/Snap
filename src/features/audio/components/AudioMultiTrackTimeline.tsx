import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type JSX,
} from 'react';
import { AudioLines, Film, Plus, Upload } from 'lucide-react';
import { MAX_AUDIO_TRACKS } from '../constants/audioConfig';
import { formatAudioTimecodeMs } from '../engine/audioTimelineMath';
import { useWaveformDrag } from '../hooks/useWaveformDrag';
import { useAudioStore } from '../store/useAudioStore';
import type { AudioClip, WaveformPeaks } from '../types/audio.types';
import { AudioTrackHeader } from './AudioTrackHeader';
import { WaveformClipView } from './WaveformClipView';

interface AudioMultiTrackTimelineProps {
  isCompact: boolean;
  isImporting: boolean;
  mediaVersion: number;
  getPeaks: (assetId: string) => WaveformPeaks | null;
  onSeek: (timeMs: number) => void;
  onImportFiles: (files: FileList | File[], preferredTrackId?: string) => void;
  onRequestFilePicker: () => void;
  onOpenTrackEq: () => void;
}

function chooseRulerStepSec(zoomPxPerSec: number): number {
  if (zoomPxPerSec >= 120) return 1;
  if (zoomPxPerSec >= 55) return 2;
  if (zoomPxPerSec >= 26) return 5;
  if (zoomPxPerSec >= 12) return 10;
  return 30;
}

export function AudioMultiTrackTimeline({
  isCompact,
  isImporting,
  mediaVersion,
  getPeaks,
  onSeek,
  onImportFiles,
  onRequestFilePicker,
  onOpenTrackEq,
}: AudioMultiTrackTimelineProps): JSX.Element {
  const tracks = useAudioStore((s) => s.payload.tracks);
  const clips = useAudioStore((s) => s.payload.clips);
  const currentTimeMs = useAudioStore((s) => s.currentTimeMs);
  const totalDurationMs = useAudioStore((s) => s.totalDurationMs);
  const zoomPxPerSec = useAudioStore((s) => s.zoomPxPerSec);
  const selectedTrackId = useAudioStore((s) => s.selectedTrackId);
  const selectedClipId = useAudioStore((s) => s.selectedClipId);
  const missingAssetIds = useAudioStore((s) => s.missingAssetIds);

  const addTrack = useAudioStore((s) => s.addTrack);
  const setSelectedTrackId = useAudioStore((s) => s.setSelectedTrackId);
  const setSelectedClipId = useAudioStore((s) => s.setSelectedClipId);
  const showToast = useAudioStore((s) => s.showToast);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [scrollLeftPx, setScrollLeftPx] = useState(0);
  const [containerWidthPx, setContainerWidthPx] = useState(1000);
  const [isDragOver, setIsDragOver] = useState(false);

  const headerWidthPx = isCompact ? 96 : 180;
  const trackRowHeightPx = isCompact ? 84 : 96;

  // Measure visible scroll viewport width for strict Canvas virtualization
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;

    const updateSize = () => setContainerWidthPx(el.clientWidth || 1000);
    updateSize();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateSize);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  const rafScrollRef = useRef<number | null>(null);
  const handleScroll = useCallback(() => {
    if (rafScrollRef.current !== null) return;
    rafScrollRef.current = requestAnimationFrame(() => {
      rafScrollRef.current = null;
      const el = scrollContainerRef.current;
      if (el) setScrollLeftPx(el.scrollLeft);
    });
  }, []);

  useEffect(() => {
    return () => {
      if (rafScrollRef.current !== null) cancelAnimationFrame(rafScrollRef.current);
    };
  }, []);

  const { dragPreview, handleRulerPointerDown, startClipMove, startClipTrim } = useWaveformDrag({
    zoomPxPerSec,
    trackRowHeightPx,
    headerWidthPx,
    scrollContainerRef,
    onSeek,
  });

  // Compute virtualized visible time range [viewportStartMs, viewportEndMs]
  const visibleLaneWidthPx = Math.max(240, containerWidthPx - headerWidthPx);
  const viewportStartMs = Math.max(0, Math.floor((scrollLeftPx / Math.max(1, zoomPxPerSec)) * 1000));
  const viewportEndMs = Math.ceil(((scrollLeftPx + visibleLaneWidthPx) / Math.max(1, zoomPxPerSec)) * 1000);

  // Timeline visual duration: at least 30s or totalDuration + 15s breathing room
  const displayDurationSec = Math.max(30, Math.ceil(totalDurationMs / 1000) + 15);
  const timelineLaneWidthPx = Math.max(
    visibleLaneWidthPx,
    Math.ceil(displayDurationSec * zoomPxPerSec),
  );

  // Compute only visible ruler ticks (60fps even for 30-min projects)
  const rulerTicks = useMemo(() => {
    const stepSec = chooseRulerStepSec(zoomPxPerSec);
    const startSec = Math.max(0, Math.floor(viewportStartMs / 1000 / stepSec) * stepSec);
    const endSec = Math.min(displayDurationSec, Math.ceil(viewportEndMs / 1000 / stepSec) * stepSec + stepSec);
    const ticks: number[] = [];
    for (let sec = startSec; sec <= endSec; sec += stepSec) {
      ticks.push(sec);
    }
    return ticks;
  }, [displayDurationSec, viewportEndMs, viewportStartMs, zoomPxPerSec]);

  const missingSet = useMemo(() => new Set(missingAssetIds), [missingAssetIds]);
  const hasAnySolo = useMemo(() => tracks.some((t) => t.solo), [tracks]);

  // Apply active drag preview visually without spamming Zustand undo stack
  const effectiveClips = useMemo(() => {
    if (!dragPreview) return clips;
    return clips.map((c): AudioClip => {
      if (c.id !== dragPreview.clipId) return c;
      return {
        ...c,
        trackId: dragPreview.trackId,
        timelineStartMs: dragPreview.timelineStartMs,
        trimStartMs: dragPreview.trimStartMs,
        trimEndMs: dragPreview.trimEndMs,
      };
    });
  }, [clips, dragPreview]);

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!isDragOver) setIsDragOver(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsDragOver(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onImportFiles(e.dataTransfer.files);
    }
  };

  const playheadLeftPx = headerWidthPx + (currentTimeMs / 1000) * zoomPxPerSec;

  return (
    <section
      aria-label="多軌音訊波形時間軸"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative flex-1 min-h-0 flex flex-col bg-[#0B0C10] overflow-hidden"
    >
      {/* Drag-and-drop highlight overlay */}
      {isDragOver && (
        <div className="absolute inset-3 z-40 rounded-2xl border-2 border-dashed border-white/55 bg-[#0B0C10]/85 backdrop-blur-md flex flex-col items-center justify-center gap-2 pointer-events-none">
          <Upload className="w-7 h-7 text-[#F4F5F7]" strokeWidth={1.75} aria-hidden="true" />
          <p className="text-sm font-semibold text-[#F4F5F7]">放開以匯入音檔或從 MP4 / MOV 抽取音軌</p>
        </div>
      )}

      {/* Synchronized Horizontal & Vertical Multi-Track Scroll Stage */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="relative flex-1 min-h-0 overflow-auto studio-scroll"
      >
        <div
          style={{ width: `${headerWidthPx + timelineLaneWidthPx}px` }}
          className="relative min-h-full flex flex-col"
        >
          {/* Sticky Top Row: Track Count Corner + Interactive Time Ruler */}
          <div className="sticky top-0 z-20 flex h-8 border-b border-white/12 bg-[#111319] shrink-0">
            <div
              style={{ width: `${headerWidthPx}px` }}
              className="sticky left-0 z-30 shrink-0 h-full px-3 border-r border-white/12 bg-[#111319] flex items-center justify-between text-[11px] font-numeric text-[#A6ABB8]"
            >
              <span>{tracks.length} / {MAX_AUDIO_TRACKS} 軌</span>
            </div>

            <div
              role="slider"
              tabIndex={0}
              aria-label="時間軸播放頭位置"
              aria-valuemin={0}
              aria-valuemax={Math.max(1000, totalDurationMs)}
              aria-valuenow={currentTimeMs}
              onPointerDown={handleRulerPointerDown}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft') {
                  e.preventDefault();
                  onSeek(currentTimeMs - 1000);
                } else if (e.key === 'ArrowRight') {
                  e.preventDefault();
                  onSeek(currentTimeMs + 1000);
                }
              }}
              style={{ width: `${timelineLaneWidthPx}px` }}
              className="relative h-full bg-[#0F1117] cursor-ew-resize select-none"
            >
              {rulerTicks.map((sec) => (
                <div
                  key={sec}
                  style={{ left: `${sec * zoomPxPerSec}px` }}
                  className="absolute top-0 bottom-0 flex flex-col justify-between pointer-events-none"
                >
                  <span className="pl-1.5 pt-1 font-numeric text-[10px] text-[#A6ABB8]">
                    {formatAudioTimecodeMs(sec * 1000, false)}
                  </span>
                  <span className="w-px h-2 bg-white/22" />
                </div>
              ))}
            </div>
          </div>

          {/* Multi-Track Rows (up to 12 tracks) */}
          <div className="relative flex-1">
            {tracks.map((track, idx) => {
              const trackClips = effectiveClips.filter((c) => c.trackId === track.id);
              const isSilenced = track.muted || (hasAnySolo && !track.solo);

              return (
                <div key={track.id} className="flex">
                  <AudioTrackHeader
                    track={track}
                    trackIndex={idx}
                    clipCount={trackClips.length}
                    isSelected={selectedTrackId === track.id}
                    isCompact={isCompact}
                    hasAnySolo={hasAnySolo}
                    canDeleteTrack={tracks.length > 1}
                    onSelectTrack={() => setSelectedTrackId(track.id)}
                    onOpenTrackEq={onOpenTrackEq}
                  />

                  <div
                    onClick={() => {
                      setSelectedTrackId(track.id);
                      setSelectedClipId(null);
                    }}
                    style={{
                      width: `${timelineLaneWidthPx}px`,
                      height: `${trackRowHeightPx}px`,
                    }}
                    className={`relative border-b border-white/8 transition-colors ${
                      selectedTrackId === track.id ? 'bg-[#12151D]' : 'bg-[#0D0F14]'
                    }`}
                  >
                    {/* Subtle vertical grid lines aligned to visible ruler ticks */}
                    {rulerTicks.map((sec) => (
                      <span
                        key={sec}
                        style={{ left: `${sec * zoomPxPerSec}px` }}
                        className="absolute top-0 bottom-0 w-px bg-white/[0.04] pointer-events-none"
                      />
                    ))}

                    {trackClips.map((clip) => (
                      <WaveformClipView
                        key={`${clip.id}-${mediaVersion}`}
                        clip={clip}
                        trackColorHex={track.colorHex}
                        peaks={getPeaks(clip.mediaAssetId)}
                        zoomPxPerSec={zoomPxPerSec}
                        viewportStartMs={viewportStartMs}
                        viewportEndMs={viewportEndMs}
                        isSelected={selectedClipId === clip.id}
                        isSilenced={isSilenced}
                        isMissingAsset={missingSet.has(clip.mediaAssetId)}
                        isDragging={dragPreview?.clipId === clip.id}
                        onSelect={() => setSelectedClipId(clip.id)}
                        onStartMove={(e) => startClipMove(e, clip)}
                        onStartTrimLeft={(e) => startClipTrim(e, clip, 'left')}
                        onStartTrimRight={(e) => startClipTrim(e, clip, 'right')}
                      />
                    ))}
                  </div>
                </div>
              );
            })}

            {/* Add Track Row (disabled at 12 tracks -> EC-02) */}
            <div className="flex border-b border-white/8 bg-[#0D0F14]/70">
              <div
                style={{ width: `${headerWidthPx}px` }}
                className="sticky left-0 z-10 shrink-0 px-2.5 py-2.5 border-r border-white/10 bg-[#111319]"
              >
                <button
                  type="button"
                  disabled={tracks.length >= MAX_AUDIO_TRACKS}
                  onClick={() => {
                    const res = addTrack();
                    if (!res.ok) showToast(res.error.message, 'error');
                  }}
                  title={
                    tracks.length >= MAX_AUDIO_TRACKS
                      ? `已達 ${MAX_AUDIO_TRACKS} 軌上限`
                      : '新增獨立音軌'
                  }
                  className="w-full min-h-[38px] px-2 rounded-xl glass-capsule text-xs font-medium text-[#F4F5F7] inline-flex items-center justify-center gap-1.5 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                  <span className="truncate">
                    {isCompact ? '新增' : `新增音軌 (${tracks.length}/${MAX_AUDIO_TRACKS})`}
                  </span>
                </button>
              </div>
              <div style={{ width: `${timelineLaneWidthPx}px` }} className="flex-1" />
            </div>
          </div>

          {/* Signature Slender Crimson Playhead Needle spanning Ruler + All Tracks */}
          {clips.length > 0 && (
            <div
              aria-hidden="true"
              style={{ transform: `translate3d(${playheadLeftPx}px, 0, 0)` }}
              className="absolute top-0 bottom-0 left-0 w-px bg-[#EF4444] z-30 pointer-events-none will-change-transform"
            >
              <span className="absolute top-0 left-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-b-sm bg-[#EF4444] shadow-[0_2px_8px_rgba(239,68,68,0.55)]" />
            </div>
          )}
        </div>
      </div>

      {/* Empty Stage Dropzone Overlay when zero clips exist */}
      {clips.length === 0 && (
        <div className="pointer-events-none absolute inset-x-0 bottom-4 top-28 sm:top-32 flex items-center justify-center p-4 z-30">
          <div className="pointer-events-auto max-w-md w-full rounded-2xl glass-panel p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-white/[0.06] border border-white/14 flex items-center justify-center mx-auto text-[#F4F5F7]">
              <AudioLines className="w-6 h-6" strokeWidth={1.6} aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-[16px] font-semibold text-[#F4F5F7]">
                拖放音檔或影片至此開始多軌混音
              </h2>
              <p className="text-xs text-[#C5C9D4] leading-relaxed">
                支援 MP3、WAV、M4A、OGG、FLAC，並可直接拖入 MP4／MOV 影片自動抽出音軌（最多 12 軌、30 分鐘、單檔上限 200MB）。
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-1">
              <button
                type="button"
                disabled={isImporting}
                onClick={onRequestFilePicker}
                className="min-h-[44px] px-5 rounded-full btn-primary-ivory text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                <Upload className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
                <span>{isImporting ? '解碼匯入中…' : '選擇音檔或 MP4 / MOV'}</span>
              </button>
            </div>
            <div className="flex items-center justify-center gap-3 text-[11px] text-[#A6ABB8]">
              <span className="inline-flex items-center gap-1">
                <Film className="w-3.5 h-3.5" aria-hidden="true" />
                <span>影片原音抽取</span>
              </span>
              <span>·</span>
              <span>100% 純本機運算</span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
