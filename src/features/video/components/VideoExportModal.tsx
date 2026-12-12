import { useEffect, useState, type JSX } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  HardDrive,
  Loader2,
  Share2,
  X,
} from 'lucide-react';
import {
  canUseWebShareFiles,
  shareBlobViaWebShare,
  triggerBlobDownload,
} from '../../../engine/exportPipeline';
import {
  DEFAULT_AUDIO_BITRATE_BPS,
  DEFAULT_VIDEO_BITRATE_BPS,
  EXPORT_FPS_OPTIONS,
  EXPORT_RESOLUTIONS,
  getExportDimensions,
} from '../constants/videoConfig';
import { formatTimecodeMs } from '../engine/timelineMath';
import { useVideoStore } from '../store/useVideoStore';
import type { ExportBackend, ExportFps, ExportResolution, ExportStage } from '../types/video.types';

interface VideoExportModalProps {
  isOpen: boolean;
  preferredBackend: ExportBackend;
  isStreamSaveSupported: boolean;
  onClose: () => void;
  onStartExport: (options: {
    resolution: ExportResolution;
    fps: ExportFps;
    watermarkEnabled: boolean;
    useStreamSave: boolean;
  }) => Promise<unknown>;
  onCancelExport: () => void;
}

const STAGE_LABELS: Record<ExportStage, string> = {
  audio: '音訊混音',
  video: '影片編碼',
  muxing: '封裝輸出',
};

export function VideoExportModal({
  isOpen,
  preferredBackend,
  isStreamSaveSupported,
  onClose,
  onStartExport,
  onCancelExport,
}: VideoExportModalProps): JSX.Element | null {
  const aspectRatio = useVideoStore((s) => s.payload.aspectRatio);
  const totalDurationMs = useVideoStore((s) => s.totalDurationMs);
  const watermarkEnabled = useVideoStore((s) => s.payload.watermarkEnabled);
  const exportState = useVideoStore((s) => s.exportState);

  const setWatermarkEnabled = useVideoStore((s) => s.setWatermarkEnabled);
  const resetExportState = useVideoStore((s) => s.resetExportState);
  const showToast = useVideoStore((s) => s.showToast);

  const [resolution, setResolution] = useState<ExportResolution>('720p');
  const [fps, setFps] = useState<ExportFps>(30);
  const [useStreamSave, setUseStreamSave] = useState(false);

  const webShareSupported = canUseWebShareFiles();
  const isRunning = exportState.status === 'running';
  const isDone = exportState.status === 'done';

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isRunning) {
        e.preventDefault();
        resetExportState();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isRunning, onClose, resetExportState]);

  if (!isOpen) return null;

  const dims = getExportDimensions(resolution, aspectRatio);
  const estimatedBytes =
    ((DEFAULT_VIDEO_BITRATE_BPS[resolution] + DEFAULT_AUDIO_BITRATE_BPS) / 8) *
    (totalDurationMs / 1000);
  const estimatedMb = Math.max(0.1, estimatedBytes / (1024 * 1024));
  const isLongVideo = totalDurationMs >= 180_000 || estimatedMb >= 100;

  const handleClose = () => {
    if (isRunning) return;
    resetExportState();
    onClose();
  };

  const handleStart = () => {
    void onStartExport({
      resolution,
      fps,
      watermarkEnabled,
      useStreamSave: useStreamSave && preferredBackend === 'webcodecs' && isStreamSaveSupported,
    });
  };

  const handleDownloadResult = () => {
    const res = exportState.result;
    if (!res || !res.blob) return;
    triggerBlobDownload(res.blob, res.fileName);
    showToast('已下載匯出影片', 'success');
  };

  const handleShareResult = async () => {
    const res = exportState.result;
    if (!res || !res.blob) return;
    try {
      await shareBlobViaWebShare(res.blob, res.fileName);
    } catch {
      // User dismissed share sheet
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="video-export-title"
      onClick={handleClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-6 bg-[#050609]/76 backdrop-blur-md animate-backdrop-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl glass-panel safe-bottom overflow-hidden animate-modal-in"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
          <div>
            <h2 id="video-export-title" className="text-[15px] font-semibold text-[#F4F5F7]">
              匯出影片
            </h2>
            <p className="mt-0.5 text-xs text-[#A6ABB8]">
              {preferredBackend === 'webcodecs'
                ? 'WebCodecs 硬體加速 MP4 編碼'
                : '相容匯出模式（瀏覽器原生錄製）'}
            </p>
          </div>
          <button
            type="button"
            disabled={isRunning}
            onClick={handleClose}
            aria-label="關閉匯出視窗"
            className="w-9 h-9 rounded-full glass-capsule flex items-center justify-center text-[#C5C9D4] hover:text-white disabled:opacity-35 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Configuration Form (visible when not running / not done) */}
          {!isRunning && !isDone && (
            <>
              <div className="space-y-2">
                <span className="block text-xs font-medium text-[#C5C9D4]">輸出畫質</span>
                <div className="grid grid-cols-2 gap-2">
                  {EXPORT_RESOLUTIONS.map((res) => {
                    const active = resolution === res;
                    const d = getExportDimensions(res, aspectRatio);
                    return (
                      <button
                        key={res}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setResolution(res)}
                        className={`min-h-[48px] px-3 py-2 rounded-xl border text-left transition-colors cursor-pointer ${
                          active
                            ? 'bg-white/18 border-white/40 text-white'
                            : 'bg-[#161922] border-white/10 text-[#C5C9D4] hover:text-white'
                        }`}
                      >
                        <span className="block font-numeric text-sm font-semibold">{res}</span>
                        <span className="block font-numeric text-[11px] opacity-80">
                          {d.width} × {d.height}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <span className="block text-xs font-medium text-[#C5C9D4]">影格率（FPS）</span>
                <div className="grid grid-cols-2 gap-2">
                  {EXPORT_FPS_OPTIONS.map((opt) => {
                    const active = fps === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setFps(opt)}
                        className={`min-h-[42px] px-3 rounded-xl border font-numeric text-xs font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'bg-white/18 border-white/40 text-white'
                            : 'bg-[#161922] border-white/10 text-[#C5C9D4] hover:text-white'
                        }`}
                      >
                        {opt} fps
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Watermark Toggle (Default OFF per user confirmation) */}
              <div className="flex items-center justify-between gap-3 py-2 border-y border-white/10">
                <div>
                  <span className="block text-xs font-medium text-[#F4F5F7]">
                    加入品牌浮水印
                  </span>
                  <span className="block text-[11px] text-[#A6ABB8]">
                    右下角疊加亮度自適應 CA 微浮水印
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={watermarkEnabled}
                  aria-label="加入品牌浮水印"
                  onClick={() => setWatermarkEnabled(!watermarkEnabled)}
                  className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
                    watermarkEnabled ? 'bg-[#F4F5F7]' : 'bg-white/16'
                  }`}
                >
                  <span
                    className={`block w-4 h-4 rounded-full transition-transform ${
                      watermarkEnabled
                        ? 'translate-x-6 bg-[#0B0C10]'
                        : 'translate-x-1 bg-[#F4F5F7]'
                    }`}
                  />
                </button>
              </div>

              {/* Optional direct-to-disk streaming toggle on Chromium */}
              {preferredBackend === 'webcodecs' && isStreamSaveSupported && (
                <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
                  <span className="inline-flex items-center gap-1.5 text-[#C5C9D4]">
                    <HardDrive className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>串流直接寫入磁碟（長片省記憶體）</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={useStreamSave}
                    onChange={(e) => setUseStreamSave(e.target.checked)}
                    className="w-4 h-4 accent-[#F4F5F7]"
                  />
                </label>
              )}

              {/* Summary strip */}
              <div className="rounded-xl bg-[#161922] border border-white/10 px-3.5 py-2.5 flex items-center justify-between text-xs">
                <span className="text-[#A6ABB8]">
                  總長 <strong className="font-numeric text-[#F4F5F7]">{formatTimecodeMs(totalDurationMs, true)}</strong>
                </span>
                <span className="font-numeric text-[#C5C9D4]">
                  {dims.width}×{dims.height} · 約 {estimatedMb.toFixed(1)} MB
                </span>
              </div>

              {isLongVideo && (
                <div className="rounded-xl bg-[#D4A373]/12 border border-[#D4A373]/35 px-3.5 py-2.5 text-xs text-[#F3DEC7] flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-[#D4A373] mt-0.5" aria-hidden="true" />
                  <span>長片匯出期間請保持視窗開啟，勿切換或關閉分頁以確保順利完成。</span>
                </div>
              )}

              {exportState.status === 'error' && exportState.error && (
                <div
                  role="alert"
                  className="rounded-xl bg-[#EF4444]/14 border border-[#EF4444]/35 px-3.5 py-2.5 text-xs text-[#FECACA]"
                >
                  {exportState.error.message}
                </div>
              )}

              {exportState.status === 'cancelled' && (
                <p className="text-xs text-[#A6ABB8] text-center">已取消上次匯出，可隨時重新開始。</p>
              )}

              <button
                type="button"
                onClick={handleStart}
                className="w-full min-h-[46px] rounded-full btn-primary-ivory text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
                <span>開始匯出</span>
              </button>
            </>
          )}

          {/* Running Progress View */}
          {isRunning && (
            <div className="py-4 space-y-5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-sm font-medium text-[#F4F5F7]">
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>{STAGE_LABELS[exportState.stage]}中…</span>
                </span>
                <span className="font-numeric text-sm font-semibold text-[#F4F5F7]">
                  {exportState.progress}%
                </span>
              </div>

              <div className="h-2 rounded-full bg-white/12 overflow-hidden">
                <div
                  style={{ width: `${exportState.progress}%` }}
                  className="h-full rounded-full bg-[#F4F5F7] transition-[width] duration-200"
                />
              </div>

              <div className="flex items-center justify-between text-[11px] text-[#A6ABB8]">
                {(['audio', 'video', 'muxing'] as const).map((st) => {
                  const active = exportState.stage === st;
                  return (
                    <span key={st} className={active ? 'text-[#F4F5F7] font-semibold' : ''}>
                      {STAGE_LABELS[st]}
                    </span>
                  );
                })}
              </div>

              <p className="text-xs text-[#A6ABB8] text-center">
                {exportState.backend === 'mediarecorder'
                  ? '相容匯出模式執行中，請保持視窗開啟。'
                  : '正在逐幀硬體加速編碼，請勿關閉分頁。'}
              </p>

              <button
                type="button"
                onClick={onCancelExport}
                className="w-full min-h-[44px] rounded-full bg-[#EF4444]/16 border border-[#EF4444]/40 text-xs font-semibold text-[#FCA5A5] hover:bg-[#EF4444]/26 cursor-pointer"
              >
                取消匯出
              </button>
            </div>
          )}

          {/* Completed View */}
          {isDone && exportState.result && (
            <div className="py-3 space-y-5 text-center">
              <CheckCircle2 className="w-10 h-10 text-[#F4F5F7] mx-auto" strokeWidth={1.6} aria-hidden="true" />
              <div>
                <h3 className="text-base font-semibold text-[#F4F5F7]">影片匯出完成</h3>
                <p className="mt-1 font-numeric text-xs text-[#A6ABB8]">
                  {exportState.result.fileName} · {(exportState.result.elapsedMs / 1000).toFixed(1)}s
                  {exportState.result.blob
                    ? ` · ${(exportState.result.blob.size / (1024 * 1024)).toFixed(2)} MB`
                    : ' · 已直接串流存檔'}
                </p>
              </div>

              <div className="flex flex-col gap-2">
                {exportState.result.blob && (
                  <button
                    type="button"
                    onClick={handleDownloadResult}
                    className="w-full min-h-[46px] rounded-full btn-primary-ivory text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Download className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
                    <span>下載影片</span>
                  </button>
                )}

                {exportState.result.blob && webShareSupported && (
                  <button
                    type="button"
                    onClick={() => void handleShareResult()}
                    className="w-full min-h-[44px] rounded-full glass-capsule text-xs font-medium text-[#F4F5F7] inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Share2 className="w-4 h-4" aria-hidden="true" />
                    <span>透過系統分享</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleClose}
                  className="w-full min-h-[42px] rounded-full glass-capsule text-xs font-medium text-[#C5C9D4] hover:text-white cursor-pointer"
                >
                  完成並返回剪輯
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
