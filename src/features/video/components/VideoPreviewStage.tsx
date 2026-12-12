import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type JSX,
  type MutableRefObject,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  AlertTriangle,
  Film,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Upload,
} from 'lucide-react';
import { PREVIEW_ASPECT_DIMENSIONS } from '../constants/videoConfig';
import { formatTimecodeMs, getActiveOverlaysAtTime } from '../engine/timelineMath';
import { VideoPlaybackEngine } from '../engine/videoPlaybackEngine';
import { useVideoStore } from '../store/useVideoStore';

interface VideoPreviewStageProps {
  engineRef: MutableRefObject<VideoPlaybackEngine | null>;
  isImporting: boolean;
  onImportFiles: (files: FileList | File[]) => void;
  onRequestFilePicker: () => void;
  onTogglePlay: () => void;
  onStepFrame: (direction: -1 | 1) => void;
}

export function VideoPreviewStage({
  engineRef,
  isImporting,
  onImportFiles,
  onRequestFilePicker,
  onTogglePlay,
  onStepFrame,
}: VideoPreviewStageProps): JSX.Element {
  const aspectRatio = useVideoStore((s) => s.payload.aspectRatio);
  const clips = useVideoStore((s) => s.payload.clips);
  const overlays = useVideoStore((s) => s.payload.overlays);
  const currentTimeMs = useVideoStore((s) => s.currentTimeMs);
  const totalDurationMs = useVideoStore((s) => s.totalDurationMs);
  const isPlaying = useVideoStore((s) => s.isPlaying);
  const selectedItem = useVideoStore((s) => s.selectedItem);
  const missingAssetIds = useVideoStore((s) => s.missingAssetIds);

  const setSelectedItem = useVideoStore((s) => s.setSelectedItem);
  const updateOverlay = useVideoStore((s) => s.updateOverlay);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageBoxRef = useRef<HTMLDivElement | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const dragStateRef = useRef<{
    overlayId: string;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    rectW: number;
    rectH: number;
  } | null>(null);

  const dims = PREVIEW_ASPECT_DIMENSIONS[aspectRatio];

  // Mount VideoPlaybackEngine onto the visible preview canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    const engine = engineRef.current;
    if (!canvas || !engine) return;
    canvas.width = dims.width;
    canvas.height = dims.height;
    engine.mount(canvas);
    void engine.seekTo(useVideoStore.getState().currentTimeMs);
  }, [dims.height, dims.width, engineRef]);

  const activeOverlays = getActiveOverlaysAtTime(overlays, currentTimeMs);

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

  const handleOverlayPointerDown = (
    e: ReactPointerEvent<HTMLButtonElement>,
    overlayId: string,
    x: number,
    y: number,
  ) => {
    e.stopPropagation();
    const box = stageBoxRef.current?.getBoundingClientRect();
    if (!box || box.width <= 0 || box.height <= 0) return;
    setSelectedItem({ kind: 'overlay', id: overlayId });
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      overlayId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: x,
      originY: y,
      rectW: box.width,
      rectH: box.height,
    };
  };

  const handleOverlayPointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragStateRef.current;
    if (!drag) return;
    const dx = (e.clientX - drag.startClientX) / drag.rectW;
    const dy = (e.clientY - drag.startClientY) / drag.rectH;
    updateOverlay(
      drag.overlayId,
      {
        x: Math.max(0.05, Math.min(0.95, drag.originX + dx)),
        y: Math.max(0.05, Math.min(0.95, drag.originY + dy)),
      },
      false,
    );
  };

  const handleOverlayPointerUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragStateRef.current;
    if (!drag) return;
    dragStateRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const dx = (e.clientX - drag.startClientX) / drag.rectW;
    const dy = (e.clientY - drag.startClientY) / drag.rectH;
    if (Math.abs(dx) > 0.002 || Math.abs(dy) > 0.002) {
      updateOverlay(
        drag.overlayId,
        {
          x: Math.max(0.05, Math.min(0.95, drag.originX + dx)),
          y: Math.max(0.05, Math.min(0.95, drag.originY + dy)),
        },
        true,
      );
    }
  };

  const hasClips = clips.length > 0;

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative flex-1 min-h-0 flex flex-col items-center justify-between p-3 sm:p-4 bg-[#0B0C10] overflow-hidden select-none"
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
            className={`w-full max-w-[420px] rounded-3xl glass-panel px-6 py-8 sm:px-8 sm:py-10 flex flex-col items-center text-center transition-all ${
              dragOver ? 'border-white/50 scale-[1.01] bg-white/[0.08]' : ''
            }`}
          >
            <div className="w-12 h-12 rounded-2xl bg-white/[0.07] border border-white/15 flex items-center justify-center text-[#F4F5F7] mb-4">
              <Film className="w-6 h-6" strokeWidth={1.6} aria-hidden="true" />
            </div>
            <h2 className="text-base sm:text-lg font-semibold text-[#F4F5F7]">
              {dragOver ? '放開即可匯入影片片段' : '匯入影片開始剪輯'}
            </h2>
            <p className="mt-2 text-xs sm:text-sm text-[#C5C9D4] leading-relaxed max-w-[34ch]">
              可一次選取或拖放多段影片自動拼接，所有剪輯與 MP4 轉檔皆在你的裝置本機完成。
            </p>
            <button
              type="button"
              disabled={isImporting}
              onClick={onRequestFilePicker}
              className="mt-6 min-h-[46px] px-6 rounded-full btn-primary-ivory text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              <Upload className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
              <span>{isImporting ? '匯入處理中…' : '選擇影片片段'}</span>
            </button>
            <p className="mt-4 text-[11px] text-[#A6ABB8] font-numeric">
              MP4 · WebM · MOV ｜ 單檔上限 500MB ｜ 總長上限 10:00
            </p>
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

            {/* Direct-manipulation overlay drag handles (synchronized with canvas coordinates) */}
            {activeOverlays.map((item) => {
              const isSelected =
                selectedItem?.kind === 'overlay' && selectedItem.id === item.id;
              const label =
                item.payload.type === 'text'
                  ? item.payload.text.slice(0, 12) || '文字'
                  : item.payload.label || '貼圖';

              return (
                <button
                  key={item.id}
                  type="button"
                  aria-label={`拖曳調整覆蓋層：${label}`}
                  onPointerDown={(e) => handleOverlayPointerDown(e, item.id, item.x, item.y)}
                  onPointerMove={handleOverlayPointerMove}
                  onPointerUp={handleOverlayPointerUp}
                  onPointerCancel={handleOverlayPointerUp}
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
      <div className="mt-2.5 w-full max-w-md flex items-center justify-between gap-2 px-3 py-1.5 rounded-2xl glass-bar shrink-0">
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={!hasClips}
            onClick={() => onStepFrame(-1)}
            aria-label="上一幀"
            title="上一幀 (←)"
            className="w-9 h-9 rounded-xl flex items-center justify-center text-[#C5C9D4] hover:text-white hover:bg-white/10 disabled:opacity-35 cursor-pointer"
          >
            <SkipBack className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>

          <button
            type="button"
            disabled={!hasClips}
            onClick={onTogglePlay}
            aria-label={isPlaying ? '暫停播放' : '開始播放'}
            title="播放／暫停 (空白鍵)"
            className="w-10 h-10 rounded-full btn-primary-ivory flex items-center justify-center disabled:opacity-35 cursor-pointer"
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
            className="w-9 h-9 rounded-xl flex items-center justify-center text-[#C5C9D4] hover:text-white hover:bg-white/10 disabled:opacity-35 cursor-pointer"
          >
            <SkipForward className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <div className="font-numeric text-xs text-[#F4F5F7] flex items-center gap-1.5">
          <span>{formatTimecodeMs(currentTimeMs, true)}</span>
          <span className="text-[#A6ABB8]">/</span>
          <span className="text-[#C5C9D4]">{formatTimecodeMs(totalDurationMs, true)}</span>
        </div>

        <span className="hidden sm:inline-block font-numeric text-[11px] text-[#A6ABB8]">
          {clips.length} 片段
        </span>
      </div>
    </div>
  );
}
