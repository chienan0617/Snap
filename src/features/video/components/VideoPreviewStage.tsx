import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type JSX,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  AlertTriangle,
  Camera,
  ChevronFirst,
  ChevronLast,
  Film,
  Pause,
  Play,
  Repeat,
  SkipBack,
  SkipForward,
  Upload,
} from 'lucide-react';
import { PREVIEW_ASPECT_DIMENSIONS } from '../constants/videoConfig';
import { hasActiveSpeedCurve } from '../engine/speedCurveMath';
import {
  formatTimecodeMs,
  getActiveClipAtTime,
  getActiveOverlaysAtTime,
  getActivePipClipsAtTime,
} from '../engine/timelineMath';
import { VideoPlaybackEngine } from '../engine/videoPlaybackEngine';
import { useVideoStore } from '../store/useVideoStore';

interface VideoPreviewStageProps {
  engine: VideoPlaybackEngine | null;
  isImporting: boolean;
  compact?: boolean;
  onImportFiles: (files: FileList | File[]) => void;
  onRequestFilePicker: () => void;
  onTogglePlay: () => void;
  onStepFrame: (direction: -1 | 1) => void;
  onJumpAdjacentCut?: (direction: -1 | 1) => void;
  onCaptureSnapshot?: () => void;
}

export function VideoPreviewStage({
  engine,
  isImporting,
  compact = false,
  onImportFiles,
  onRequestFilePicker,
  onTogglePlay,
  onStepFrame,
  onJumpAdjacentCut,
  onCaptureSnapshot,
}: VideoPreviewStageProps): JSX.Element {
  const aspectRatio = useVideoStore((s) => s.payload.aspectRatio);
  const clips = useVideoStore((s) => s.payload.clips);
  const overlays = useVideoStore((s) => s.payload.overlays);
  const pipTracks = useVideoStore((s) => s.payload.pipTracks);
  const currentTimeMs = useVideoStore((s) => s.currentTimeMs);
  const totalDurationMs = useVideoStore((s) => s.totalDurationMs);
  const isPlaying = useVideoStore((s) => s.isPlaying);
  const loopEnabled = useVideoStore((s) => s.loopEnabled);
  const comparingOriginal = useVideoStore((s) => s.comparingOriginal);
  const selectedItem = useVideoStore((s) => s.selectedItem);
  const missingAssetIds = useVideoStore((s) => s.missingAssetIds);

  const setSelectedItem = useVideoStore((s) => s.setSelectedItem);
  const setLoopEnabled = useVideoStore((s) => s.setLoopEnabled);
  const updateOverlay = useVideoStore((s) => s.updateOverlay);
  const updatePipClip = useVideoStore((s) => s.updatePipClip);
  const showToast = useVideoStore((s) => s.showToast);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageBoxRef = useRef<HTMLDivElement | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const dragStateRef = useRef<{
    targetKind: 'overlay' | 'pip';
    targetId: string;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    rectW: number;
    rectH: number;
  } | null>(null);

  const dims = PREVIEW_ASPECT_DIMENSIONS[aspectRatio];
  const hasClips = clips.length > 0;
  const activeClipInfo = hasClips ? getActiveClipAtTime(clips, currentTimeMs) : null;
  const activeSpeed = activeClipInfo?.instantaneousSpeed ?? 1;
  const activeUsesCurve = activeClipInfo ? hasActiveSpeedCurve(activeClipInfo.clip) : false;

  // Mount VideoPlaybackEngine onto the visible preview canvas whenever canvas or engine appears
  useEffect(() => {
    if (!hasClips || !engine) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = dims.width;
    canvas.height = dims.height;
    engine.mount(canvas);
    const st = useVideoStore.getState();
    engine.setPayload(st.projectId, st.payload);
    if (!st.isPlaying) {
      void engine.seekTo(st.currentTimeMs);
    }
  }, [dims.height, dims.width, engine, hasClips]);

  const activeOverlays = getActiveOverlaysAtTime(overlays, currentTimeMs);
  const activePips = getActivePipClipsAtTime(pipTracks, currentTimeMs);

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!dragOver) setDragOver(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setDragOver(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onImportFiles(e.dataTransfer.files);
    }
  };

  const handleStageItemPointerDown = (
    e: ReactPointerEvent<HTMLButtonElement>,
    targetKind: 'overlay' | 'pip',
    targetId: string,
    x: number,
    y: number,
  ) => {
    e.stopPropagation();
    const box = stageBoxRef.current?.getBoundingClientRect();
    if (!box || box.width <= 0 || box.height <= 0) return;
    setSelectedItem({ kind: targetKind, id: targetId });
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      targetKind,
      targetId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: x,
      originY: y,
      rectW: box.width,
      rectH: box.height,
    };
  };

  const handleStageItemPointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragStateRef.current;
    if (!drag) return;
    const dx = (e.clientX - drag.startClientX) / drag.rectW;
    const dy = (e.clientY - drag.startClientY) / drag.rectH;
    const nextPos = {
      x: Math.max(0.05, Math.min(0.95, drag.originX + dx)),
      y: Math.max(0.05, Math.min(0.95, drag.originY + dy)),
    };
    if (drag.targetKind === 'pip') {
      updatePipClip(drag.targetId, nextPos, false);
    } else {
      updateOverlay(drag.targetId, nextPos, false);
    }
  };

  const handleStageItemPointerUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragStateRef.current;
    if (!drag) return;
    dragStateRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const dx = (e.clientX - drag.startClientX) / drag.rectW;
    const dy = (e.clientY - drag.startClientY) / drag.rectH;
    if (Math.abs(dx) > 0.002 || Math.abs(dy) > 0.002) {
      const nextPos = {
        x: Math.max(0.05, Math.min(0.95, drag.originX + dx)),
        y: Math.max(0.05, Math.min(0.95, drag.originY + dy)),
      };
      if (drag.targetKind === 'pip') {
        updatePipClip(drag.targetId, nextPos, true);
      } else {
        updateOverlay(drag.targetId, nextPos, true);
      }
    }
  };

  return (
    <div
      data-testid="video-preview-stage"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`relative flex-1 min-h-0 flex flex-col items-center justify-between bg-[#0B0C10] overflow-hidden select-none ${
        compact ? 'p-2' : 'p-3 sm:p-4'
      }`}
    >
      {/* Missing OPFS asset warning banner (EC graceful recovery) */}
      {missingAssetIds.length > 0 && (
        <div
          role="alert"
          className="w-full max-w-lg mb-2 px-3.5 py-2 rounded-xl bg-[#EF4444]/12 border border-[#EF4444]/35 text-xs text-[#FECACA] flex items-center gap-2 shrink-0"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 text-[#EF4444]" aria-hidden="true" />
          <span>
            偵測到 {missingAssetIds.length} 個本地媒體檔已從瀏覽器清除，請重新匯入對應素材。
          </span>
        </div>
      )}

      {/* Preview Canvas Frame or Empty Dropzone */}
      <div className="relative flex-1 min-h-0 w-full flex items-center justify-center overflow-hidden">
        {!hasClips ? (
          <div
            className={`w-full max-w-[420px] rounded-3xl glass-panel flex flex-col items-center text-center transition-all ${
              compact ? 'px-4 py-4' : 'px-6 py-8 sm:px-8 sm:py-10'
            } ${
              dragOver ? 'border-white/50 scale-[1.01] bg-white/[0.08]' : ''
            }`}
          >
            <div
              className={`${
                compact ? 'w-9 h-9 mb-2 rounded-xl' : 'w-12 h-12 mb-4 rounded-2xl'
              } bg-white/[0.07] border border-white/15 flex items-center justify-center text-[#F4F5F7]`}
            >
              <Film className={compact ? 'w-4 h-4' : 'w-6 h-6'} strokeWidth={1.6} aria-hidden="true" />
            </div>
            <h2 className={`${compact ? 'text-sm' : 'text-base sm:text-lg'} font-semibold text-[#F4F5F7]`}>
              {dragOver ? '放開即可匯入影片片段' : '匯入影片開始剪輯'}
            </h2>
            {!compact && (
              <p className="mt-2 text-xs sm:text-sm text-[#C5C9D4] leading-relaxed max-w-[34ch]">
                可一次選取或拖放多段影片自動拼接，所有剪輯與 MP4 轉檔皆在你的裝置本機完成。
              </p>
            )}
            <button
              type="button"
              disabled={isImporting}
              onClick={onRequestFilePicker}
              className={`${
                compact ? 'mt-3 min-h-[38px] px-4 text-xs' : 'mt-6 min-h-[46px] px-6 text-sm'
              } rounded-full btn-primary-ivory font-semibold inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer`}
            >
              <Upload className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
              <span>{isImporting ? '匯入處理中…' : '選擇影片片段'}</span>
            </button>
            {!compact && (
              <p className="mt-4 text-[11px] text-[#A6ABB8] font-numeric">
                MP4 · WebM · MOV ｜ 單檔上限 500MB ｜ 總長上限 10:00
              </p>
            )}
          </div>
        ) : (
          <div
            ref={stageBoxRef}
            style={{ aspectRatio: `${dims.width} / ${dims.height}` }}
            className="relative h-full max-h-full max-w-full rounded-xl overflow-hidden bg-[#0E1015] studio-stage-shadow"
          >
            <canvas
              ref={canvasRef}
              width={dims.width}
              height={dims.height}
              className="block w-full h-full object-contain"
            />

            {comparingOriginal && (
              <div className="pointer-events-none absolute top-2.5 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full glass-bar text-[11px] font-medium text-[#F4F5F7]">
                原片對比中
              </div>
            )}

            {/* Direct-manipulation PiP drag handles */}
            {activePips.map(({ clip: pip }) => {
              const isSelected = selectedItem?.kind === 'pip' && selectedItem.id === pip.id;
              return (
                <button
                  key={pip.id}
                  type="button"
                  aria-label={`拖曳調整重疊圖層：${pip.fileName}`}
                  onPointerDown={(e) => handleStageItemPointerDown(e, 'pip', pip.id, pip.x, pip.y)}
                  onPointerMove={handleStageItemPointerMove}
                  onPointerUp={handleStageItemPointerUp}
                  onPointerCancel={handleStageItemPointerUp}
                  style={{
                    left: `${pip.x * 100}%`,
                    top: `${pip.y * 100}%`,
                    width: `${Math.min(92, Math.max(16, pip.scale * 100))}%`,
                    aspectRatio: `${pip.sourceWidth || 16} / ${pip.sourceHeight || 9}`,
                    transform: `translate(-50%, -50%) rotate(${pip.rotationDeg}deg)`,
                  }}
                  className={`absolute rounded-lg touch-none cursor-grab active:cursor-grabbing transition-colors ${
                    isSelected
                      ? 'border-2 border-[#7B9683] bg-[#7B9683]/10 shadow-[0_0_0_1px_rgba(123,150,131,0.55)]'
                      : 'border border-transparent hover:border-white/35'
                  }`}
                >
                  <span className="sr-only">{pip.fileName}</span>
                </button>
              );
            })}

            {/* Direct-manipulation overlay drag handles (synchronized with canvas coordinates) */}
            {activeOverlays.map((item) => {
              const isSelected =
                selectedItem?.kind === 'overlay' && selectedItem.id === item.id;
              const label =
                item.payload.type === 'text'
                  ? item.payload.text.slice(0, 12) || '文字'
                  : item.payload.type === 'widget-sticker'
                    ? item.payload.title.slice(0, 12) || '互動貼圖'
                    : item.payload.label || '貼圖';

              return (
                <button
                  key={item.id}
                  type="button"
                  aria-label={`拖曳調整覆蓋層：${label}`}
                  onPointerDown={(e) =>
                    handleStageItemPointerDown(e, 'overlay', item.id, item.x, item.y)
                  }
                  onPointerMove={handleStageItemPointerMove}
                  onPointerUp={handleStageItemPointerUp}
                  onPointerCancel={handleStageItemPointerUp}
                  style={{
                    left: `${item.x * 100}%`,
                    top: `${item.y * 100}%`,
                    transform: `translate(-50%, -50%) rotate(${item.rotationDeg}deg)`,
                  }}
                  className={`absolute min-w-[56px] min-h-[40px] px-3 py-1.5 rounded-lg touch-none cursor-grab active:cursor-grabbing transition-colors ${
                    isSelected
                      ? 'border border-[#CBD8E6] bg-[#9FB3C8]/12 shadow-[0_0_0_1px_rgba(203,216,230,0.45)]'
                      : 'border border-transparent hover:border-white/30'
                  }`}
                >
                  <span className="sr-only">{label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Transport Controls Bar */}
      <div
        className={`${
          compact ? 'mt-1.5 py-1 px-2.5' : 'mt-2.5 py-1.5 px-3'
        } w-full max-w-lg flex items-center justify-between gap-1.5 sm:gap-2 rounded-2xl glass-bar shrink-0`}
      >
        <div className="flex items-center gap-0.5 sm:gap-1">
          {onJumpAdjacentCut && (
            <button
              type="button"
              disabled={!hasClips}
              onClick={() => onJumpAdjacentCut(-1)}
              aria-label="跳至上一個切點或標記"
              title="上一個切點／標記"
              className="hidden sm:flex w-8 h-8 rounded-xl items-center justify-center text-[#C5C9D4] hover:text-white hover:bg-white/10 disabled:opacity-35 cursor-pointer"
            >
              <ChevronFirst className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            disabled={!hasClips}
            onClick={() => onStepFrame(-1)}
            aria-label="上一幀"
            title="上一幀 (←)"
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center text-[#C5C9D4] hover:text-white hover:bg-white/10 disabled:opacity-35 cursor-pointer"
          >
            <SkipBack className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>

          <button
            type="button"
            disabled={!hasClips}
            onClick={onTogglePlay}
            aria-label={isPlaying ? '暫停播放' : '開始播放'}
            title="播放／暫停 (空白鍵)"
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-full btn-primary-ivory flex items-center justify-center disabled:opacity-35 cursor-pointer"
          >
            {isPlaying ? (
              <Pause className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
            ) : (
              <Play className="w-4 h-4 ml-0.5" strokeWidth={2} aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            disabled={!hasClips}
            onClick={() => onStepFrame(1)}
            aria-label="下一幀"
            title="下一幀 (→)"
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center text-[#C5C9D4] hover:text-white hover:bg-white/10 disabled:opacity-35 cursor-pointer"
          >
            <SkipForward className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>

          {onJumpAdjacentCut && (
            <button
              type="button"
              disabled={!hasClips}
              onClick={() => onJumpAdjacentCut(1)}
              aria-label="跳至下一個切點或標記"
              title="下一個切點／標記"
              className="hidden sm:flex w-8 h-8 rounded-xl items-center justify-center text-[#C5C9D4] hover:text-white hover:bg-white/10 disabled:opacity-35 cursor-pointer"
            >
              <ChevronLast className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="font-numeric text-xs text-[#F4F5F7] flex items-center gap-1">
          <span>{formatTimecodeMs(currentTimeMs, true)}</span>
          <span className="text-[#A6ABB8]">/</span>
          <span className="text-[#C5C9D4]">{formatTimecodeMs(totalDurationMs, true)}</span>
        </div>

        <div className="flex items-center gap-1">
          {hasClips && (activeUsesCurve || Math.abs(activeSpeed - 1) > 0.01) && (
            <span
              title={activeUsesCurve ? '目前曲線即時速度' : '目前播放速度'}
              className="hidden sm:inline-block px-2 py-0.5 rounded-full bg-white/12 border border-white/18 font-numeric text-[11px] text-[#F4F5F7]"
            >
              {activeSpeed.toFixed(2)}x
            </span>
          )}

          <button
            type="button"
            aria-pressed={loopEnabled}
            onClick={() => {
              const next = !loopEnabled;
              setLoopEnabled(next);
              showToast(next ? '已開啟循環播放' : '已關閉循環播放');
            }}
            aria-label="切換循環播放"
            title={loopEnabled ? '循環播放：開啟 (L)' : '循環播放：關閉 (L)'}
            className={`w-8 h-8 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
              loopEnabled
                ? 'bg-white/20 text-white border border-white/30'
                : 'text-[#A6ABB8] hover:text-white hover:bg-white/10'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" strokeWidth={1.8} aria-hidden="true" />
          </button>

          {onCaptureSnapshot && (
            <button
              type="button"
              disabled={!hasClips}
              onClick={onCaptureSnapshot}
              aria-label="擷取目前影格為 PNG 圖片"
              title="擷取目前影格 (PNG)"
              className="w-8 h-8 rounded-xl flex items-center justify-center text-[#C5C9D4] hover:text-white hover:bg-white/10 disabled:opacity-35 cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" strokeWidth={1.8} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
