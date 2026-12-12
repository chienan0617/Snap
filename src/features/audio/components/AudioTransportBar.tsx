import type { JSX } from 'react';
import {
  AlertTriangle,
  Film,
  Pause,
  Play,
  Plus,
  SkipBack,
  Volume2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { MAX_ZOOM_PX_PER_SEC, MIN_ZOOM_PX_PER_SEC } from '../constants/audioConfig';
import { formatAudioTimecodeMs } from '../engine/audioTimelineMath';
import { useAudioStore } from '../store/useAudioStore';

interface AudioTransportBarProps {
  isImporting: boolean;
  onTogglePlay: () => void;
  onRewind: () => void;
  onRequestImportFiles: () => void;
}

export function AudioTransportBar({
  isImporting,
  onTogglePlay,
  onRewind,
  onRequestImportFiles,
}: AudioTransportBarProps): JSX.Element {
  const isPlaying = useAudioStore((s) => s.isPlaying);
  const currentTimeMs = useAudioStore((s) => s.currentTimeMs);
  const totalDurationMs = useAudioStore((s) => s.totalDurationMs);
  const zoomPxPerSec = useAudioStore((s) => s.zoomPxPerSec);
  const masterVolume = useAudioStore((s) => s.payload.masterVolume);
  const mobilePerfWarningVisible = useAudioStore((s) => s.mobilePerfWarningVisible);

  const setZoomPxPerSec = useAudioStore((s) => s.setZoomPxPerSec);
  const setMasterVolume = useAudioStore((s) => s.setMasterVolume);
  const dismissMobilePerfWarning = useAudioStore((s) => s.dismissMobilePerfWarning);

  const hasAudio = totalDurationMs > 0;

  return (
    <div className="shrink-0 border-b border-white/10 bg-[#0F1117] z-10">
      <div className="px-3 sm:px-4 py-2 flex items-center justify-between gap-2 sm:gap-4 flex-wrap sm:flex-nowrap">
        {/* Left: Playback Transport + Tabular Timecode */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            disabled={!hasAudio}
            onClick={onRewind}
            aria-label="回到開頭"
            title="回到開頭 (Home)"
            className="w-10 h-10 sm:w-9 sm:h-9 rounded-xl glass-capsule flex items-center justify-center text-[#F4F5F7] disabled:opacity-35 cursor-pointer"
          >
            <SkipBack className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
          </button>

          <button
            type="button"
            disabled={!hasAudio}
            onClick={onTogglePlay}
            aria-label={isPlaying ? '暫停播放' : '開始播放'}
            title={isPlaying ? '暫停 (Space)' : '播放 (Space)'}
            className="w-10 h-10 sm:w-9 sm:h-9 rounded-xl btn-primary-ivory flex items-center justify-center disabled:opacity-35 cursor-pointer"
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-current" strokeWidth={2} aria-hidden="true" />
            ) : (
              <Play className="w-4 h-4 fill-current translate-x-[0.5px]" strokeWidth={2} aria-hidden="true" />
            )}
          </button>

          <div
            aria-live="off"
            className="px-2.5 py-1.5 rounded-xl bg-[#161922] border border-white/10 font-numeric text-xs text-[#F4F5F7] flex items-center gap-1.5 shrink-0"
          >
            <span>{formatAudioTimecodeMs(currentTimeMs, true)}</span>
            <span className="text-[#A6ABB8]">/</span>
            <span className="text-[#C5C9D4]">{formatAudioTimecodeMs(totalDurationMs, true)}</span>
          </div>
        </div>

        {/* Center/Right: Import Audio or Extract Video Audio + Master Gain + Timeline Zoom */}
        <div className="flex items-center gap-2 sm:gap-3 ml-auto">
          <button
            type="button"
            disabled={isImporting}
            onClick={onRequestImportFiles}
            className="min-h-[40px] sm:min-h-[36px] px-3 sm:px-3.5 rounded-xl glass-capsule text-xs font-medium text-[#F4F5F7] inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
            <span>{isImporting ? '解碼匯入中…' : '匯入音檔 / 影片抽音'}</span>
            <Film className="hidden sm:inline w-3.5 h-3.5 text-[#A6ABB8]" strokeWidth={1.75} aria-hidden="true" />
          </button>

          {/* Desktop Master Volume */}
          <div className="hidden xl:flex items-center gap-2 px-2.5 py-1 rounded-xl bg-[#161922] border border-white/10">
            <Volume2 className="w-3.5 h-3.5 text-[#C5C9D4] shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <input
              type="range"
              min={0}
              max={150}
              step={5}
              value={Math.round(masterVolume * 100)}
              aria-label="主輸出音量"
              onChange={(e) => setMasterVolume(Number(e.target.value) / 100, false)}
              onPointerUp={(e) => setMasterVolume(Number(e.currentTarget.value) / 100, true)}
              className="obsidian-slider !w-20 !h-6"
            />
            <span className="font-numeric text-[11px] text-[#C5C9D4] w-9 text-right">
              {Math.round(masterVolume * 100)}%
            </span>
          </div>

          {/* Timeline Zoom Controls */}
          <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#161922] border border-white/10">
            <button
              type="button"
              onClick={() => setZoomPxPerSec(zoomPxPerSec - 12)}
              disabled={zoomPxPerSec <= MIN_ZOOM_PX_PER_SEC}
              aria-label="縮小時間軸"
              className="w-6 h-6 rounded-md flex items-center justify-center text-[#C5C9D4] hover:text-white disabled:opacity-35 cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <input
              type="range"
              min={MIN_ZOOM_PX_PER_SEC}
              max={MAX_ZOOM_PX_PER_SEC}
              step={2}
              value={zoomPxPerSec}
              aria-label="時間軸縮放比例"
              onChange={(e) => setZoomPxPerSec(Number(e.target.value))}
              className="obsidian-slider !w-24 !h-6"
            />
            <button
              type="button"
              onClick={() => setZoomPxPerSec(zoomPxPerSec + 12)}
              disabled={zoomPxPerSec >= MAX_ZOOM_PX_PER_SEC}
              aria-label="放大時間軸"
              className="w-6 h-6 rounded-md flex items-center justify-center text-[#C5C9D4] hover:text-white disabled:opacity-35 cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Collapsible Mobile Long-Form Performance Safeguard Banner (> 10 min or > 250 MB) */}
      {mobilePerfWarningVisible && (
        <div
          role="status"
          aria-live="polite"
          className="mx-3 mb-2 rounded-xl bg-[#D4A373]/14 border border-[#D4A373]/38 px-3 py-2 flex items-center justify-between gap-2.5 text-xs text-[#F3DEC7]"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-[#D4A373] shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span className="leading-snug">
              偵測到行動端長篇音訊專案（超過 10 分鐘或 250MB 快取），已自動啟用精簡波形密度（50 peaks/s）維持流暢度。
            </span>
          </div>
          <button
            type="button"
            onClick={dismissMobilePerfWarning}
            aria-label="收合效能提示"
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/18 flex items-center justify-center text-[#F3DEC7] shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
