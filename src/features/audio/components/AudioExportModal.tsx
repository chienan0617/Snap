import { useEffect, useState, type JSX } from 'react';
import {
  CheckCircle2,
  Clapperboard,
  Download,
  Loader2,
  Music,
  X,
} from 'lucide-react';
import {
  DEFAULT_AUDIO_SAMPLE_RATE,
  DEFAULT_MP3_BITRATE_KBPS,
  MP3_BITRATE_OPTIONS,
} from '../constants/audioConfig';
import { formatAudioTimecodeMs } from '../engine/audioTimelineMath';
import { triggerAudioBlobDownload } from '../hooks/useAudioStudioActions';
import { useAudioStore } from '../store/useAudioStore';
import type {
  AudioExportFormat,
  AudioExportResult,
  Mp3BitrateKbps,
} from '../types/audio.types';

interface AudioExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStartExport: (params: {
    format: AudioExportFormat;
    mp3BitrateKbps: Mp3BitrateKbps;
    sampleRate: 44100 | 48000;
    fileName: string;
    saveToVideoBgmLibrary: boolean;
  }) => Promise<AudioExportResult | null>;
  onCancelExport: () => void;
  onNavigateToVideoBgm: () => void;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function getStageLabel(stage: 'mixing' | 'encoding' | 'saving', format: AudioExportFormat): string {
  if (stage === 'mixing') return '離線多軌混音中…';
  if (stage === 'encoding') {
    return format === 'mp3' ? 'MP3 背景編碼中（Web Worker）…' : '封裝無損 16-bit WAV…';
  }
  return '寫入 CA Studio 影片配樂庫…';
}

export function AudioExportModal({
  isOpen,
  onClose,
  onStartExport,
  onCancelExport,
  onNavigateToVideoBgm,
}: AudioExportModalProps): JSX.Element | null {
  const projectTitle = useAudioStore((s) => s.title);
  const totalDurationMs = useAudioStore((s) => s.totalDurationMs);
  const exportState = useAudioStore((s) => s.exportState);
  const resetExportState = useAudioStore((s) => s.resetExportState);

  // Confirmed defaults: MP3 192kbps, 44.1kHz, Save to Video BGM checked ON
  const [format, setFormat] = useState<AudioExportFormat>('mp3');
  const [mp3BitrateKbps, setMp3BitrateKbps] = useState<Mp3BitrateKbps>(DEFAULT_MP3_BITRATE_KBPS);
  const [sampleRate, setSampleRate] = useState<44100 | 48000>(DEFAULT_AUDIO_SAMPLE_RATE);
  const [fileName, setFileName] = useState(projectTitle || 'ca-studio-mix');
  const [saveToVideoBgm, setSaveToVideoBgm] = useState(true);

  const isRunning = exportState.status === 'running';

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape' && !isRunning) {
        resetExportState();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isRunning, onClose, resetExportState]);

  if (!isOpen) return null;

  const handleClose = () => {
    if (isRunning) return;
    resetExportState();
    onClose();
  };

  const handleStart = () => {
    void onStartExport({
      format,
      mp3BitrateKbps,
      sampleRate,
      fileName: fileName.trim() || projectTitle || 'ca-studio-mix',
      saveToVideoBgmLibrary: saveToVideoBgm,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="audio-export-modal-title"
      className="fixed inset-0 z-50 bg-[#050609]/76 backdrop-blur-md flex items-center justify-center p-4 animate-backdrop-in"
    >
      <div className="w-full max-w-md rounded-2xl glass-panel overflow-hidden animate-modal-in">
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
          <div>
            <h2
              id="audio-export-modal-title"
              className="text-[16px] font-semibold text-[#F4F5F7]"
            >
              匯出混音成品
            </h2>
            <p className="mt-0.5 font-numeric text-xs text-[#A6ABB8]">
              總時長 {formatAudioTimecodeMs(totalDurationMs, true)} · 立體聲混音
            </p>
          </div>
          <button
            type="button"
            disabled={isRunning}
            onClick={handleClose}
            aria-label="關閉匯出視窗"
            className="w-9 h-9 rounded-full glass-capsule flex items-center justify-center text-[#C5C9D4] hover:text-white disabled:opacity-30 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 space-y-5">
          {/* Format Toggle */}
          <div className="space-y-2">
            <span className="block text-xs font-medium text-[#C5C9D4]">音訊格式</span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isRunning}
                aria-pressed={format === 'mp3'}
                onClick={() => setFormat('mp3')}
                className={`min-h-[54px] px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer disabled:opacity-50 ${
                  format === 'mp3'
                    ? 'bg-white/16 border-white/40 text-white'
                    : 'bg-[#13151B] border-white/10 text-[#C5C9D4] hover:border-white/25'
                }`}
              >
                <span className="block text-xs font-semibold">MP3 通用音檔</span>
                <span className="block mt-0.5 text-[11px] text-[#A6ABB8]">
                  輕量好分享 · Worker 背景編碼
                </span>
              </button>

              <button
                type="button"
                disabled={isRunning}
                aria-pressed={format === 'wav'}
                onClick={() => setFormat('wav')}
                className={`min-h-[54px] px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer disabled:opacity-50 ${
                  format === 'wav'
                    ? 'bg-white/16 border-white/40 text-white'
                    : 'bg-[#13151B] border-white/10 text-[#C5C9D4] hover:border-white/25'
                }`}
              >
                <span className="block text-xs font-semibold">WAV 無損音檔</span>
                <span className="block mt-0.5 text-[11px] text-[#A6ABB8]">
                  16-bit PCM 原音無壓縮
                </span>
              </button>
            </div>
          </div>

          {/* MP3 Bitrate Selector */}
          {format === 'mp3' && (
            <div className="space-y-2">
              <span className="block text-xs font-medium text-[#C5C9D4]">MP3 音質位元率</span>
              <div className="grid grid-cols-3 gap-2">
                {MP3_BITRATE_OPTIONS.map((kbps) => {
                  const active = mp3BitrateKbps === kbps;
                  return (
                    <button
                      key={kbps}
                      type="button"
                      disabled={isRunning}
                      aria-pressed={active}
                      onClick={() => setMp3BitrateKbps(kbps)}
                      className={`min-h-[40px] rounded-xl font-numeric text-xs font-medium border transition-colors cursor-pointer disabled:opacity-50 ${
                        active
                          ? 'bg-white/20 border-white/40 text-white'
                          : 'bg-[#13151B] border-white/10 text-[#C5C9D4] hover:text-white'
                      }`}
                    >
                      {kbps} kbps
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Sample Rate & File Name */}
          <div className="grid grid-cols-12 gap-3">
            <label className="col-span-7 space-y-1.5">
              <span className="block text-xs font-medium text-[#C5C9D4]">檔案名稱</span>
              <input
                type="text"
                disabled={isRunning}
                maxLength={48}
                value={fileName}
                onChange={(e) => setFileName(e.target.value)}
                placeholder={projectTitle || 'ca-studio-mix'}
                className="w-full h-10 px-3 rounded-xl bg-[#13151B] border border-white/15 text-xs text-[#F4F5F7] focus:outline-none focus:border-white/40 disabled:opacity-50"
              />
            </label>

            <div className="col-span-5 space-y-1.5">
              <span className="block text-xs font-medium text-[#C5C9D4]">取樣率</span>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#13151B] border border-white/12 h-10">
                {([44100, 48000] as const).map((sr) => (
                  <button
                    key={sr}
                    type="button"
                    disabled={isRunning}
                    aria-pressed={sampleRate === sr}
                    onClick={() => setSampleRate(sr)}
                    className={`rounded-lg font-numeric text-[11px] font-medium cursor-pointer disabled:opacity-50 ${
                      sampleRate === sr
                        ? 'bg-white/18 text-white'
                        : 'text-[#A6ABB8] hover:text-white'
                    }`}
                  >
                    {sr === 44100 ? '44.1k' : '48k'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Cross-Workspace Shared BGM Toggle */}
          <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[#13151B] border border-white/12 cursor-pointer">
            <input
              type="checkbox"
              disabled={isRunning}
              checked={saveToVideoBgm}
              onChange={(e) => setSaveToVideoBgm(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[#F4F5F7] rounded cursor-pointer"
            />
            <div className="min-w-0">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-[#F4F5F7]">
                <Music className="w-3.5 h-3.5 text-[#D4A373]" aria-hidden="true" />
                <span>同時存為 CA Studio 影片配樂</span>
              </span>
              <span className="block mt-0.5 text-[11px] text-[#A6ABB8] leading-relaxed">
                寫入本機共享配樂庫，可於「影片剪輯 → 配樂 → 來自音樂剪輯」立即套用。
              </span>
            </div>
          </label>

          {/* Progress / Status Feedback */}
          {isRunning && (
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#F4F5F7] inline-flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  <span>{getStageLabel(exportState.stage, format)}</span>
                </span>
                <span className="font-numeric text-[#C5C9D4]">{exportState.progress}%</span>
              </div>
              <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                <div
                  style={{ width: `${exportState.progress}%` }}
                  className="h-full rounded-full bg-[#F4F5F7] transition-[width] duration-150"
                />
              </div>
            </div>
          )}

          {exportState.status === 'cancelled' && (
            <div
              role="status"
              className="rounded-xl bg-[#D4A373]/14 border border-[#D4A373]/38 px-3.5 py-2.5 text-xs text-[#F3DEC7]"
            >
              已取消匯出並立即釋放背景編碼資源，可隨時重新開始。
            </div>
          )}

          {exportState.status === 'error' && exportState.error && (
            <div
              role="alert"
              className="rounded-xl bg-[#EF4444]/14 border border-[#EF4444]/38 px-3.5 py-2.5 text-xs text-[#FECACA]"
            >
              {exportState.error.message}
            </div>
          )}

          {exportState.status === 'done' && exportState.result && (
            <div
              role="status"
              className="rounded-xl bg-[#7B9683]/16 border border-[#7B9683]/42 p-3.5 space-y-2"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-[#E3EFE6]">
                <CheckCircle2 className="w-4 h-4 text-[#7B9683] shrink-0" aria-hidden="true" />
                <span>匯出完成：{exportState.result.fileName}</span>
              </div>
              <p className="font-numeric text-[11px] text-[#C5C9D4]">
                檔案大小 {formatFileSize(exportState.result.blob.size)} · 時長{' '}
                {formatAudioTimecodeMs(exportState.result.durationMs, true)}
                {exportState.result.sharedBgmId ? ' · 已同步加入影片配樂庫' : ''}
              </p>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-5 py-4 border-t border-white/10 flex items-center justify-end gap-2.5 flex-wrap">
          {isRunning ? (
            <button
              type="button"
              onClick={onCancelExport}
              className="w-full min-h-[44px] rounded-xl bg-[#EF4444]/18 border border-[#EF4444]/40 text-xs font-semibold text-[#FECACA] hover:bg-[#EF4444]/28 cursor-pointer"
            >
              取消匯出
            </button>
          ) : exportState.status === 'done' && exportState.result ? (
            <>
              <button
                type="button"
                onClick={() => {
                  if (exportState.result) {
                    triggerAudioBlobDownload(exportState.result.blob, exportState.result.fileName);
                  }
                }}
                className="min-h-[44px] px-4 rounded-xl glass-capsule text-xs font-semibold text-[#F4F5F7] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>下載音檔</span>
              </button>

              {exportState.result.sharedBgmId ? (
                <button
                  type="button"
                  onClick={() => {
                    resetExportState();
                    onClose();
                    onNavigateToVideoBgm();
                  }}
                  className="flex-1 min-h-[44px] px-4 rounded-xl btn-primary-ivory text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Clapperboard className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                  <span>立即前往影片剪輯使用</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleClose}
                  className="flex-1 min-h-[44px] px-4 rounded-xl btn-primary-ivory text-xs font-semibold cursor-pointer"
                >
                  完成
                </button>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleClose}
                className="min-h-[44px] px-4 rounded-xl glass-capsule text-xs font-medium text-[#C5C9D4] hover:text-white cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleStart}
                className="flex-1 min-h-[44px] px-5 rounded-xl btn-primary-ivory text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                <span>
                  開始匯出 {format === 'wav' ? 'WAV' : `MP3 (${mp3BitrateKbps}k)`}
                </span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
