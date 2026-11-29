import { ArrowLeft, Cloud, HardDriveDownload, Loader2 } from 'lucide-react';
import type { ModelLoadProgress } from '../types/cutout.types';

export interface ModelLoadingOverlayProps {
  progress: ModelLoadProgress | null;
  fallbackNotice: string | null;
  onSwitchToCloudflare: () => void;
  onCancel?: () => void;
}

function formatMb(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1);
}

export function ModelLoadingOverlay({
  progress,
  fallbackNotice,
  onSwitchToCloudflare,
  onCancel,
}: ModelLoadingOverlayProps) {
  const hasKnownTotal = Boolean(progress && progress.totalBytes > 0);
  const percent = progress && hasKnownTotal ? Math.min(100, Math.max(0, progress.percent)) : 0;
  const sourceLabel = progress?.source === 'r2' ? 'Cloudflare R2' : 'Hugging Face CDN';

  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center p-4 bg-[#090A0E]/82 backdrop-blur-md animate-overlay-in">
      <div className="w-full max-w-[368px] rounded-[24px] bg-[#13151C]/96 border border-white/14 p-5 space-y-4 shadow-[0_28px_68px_-16px_rgba(0,0,0,0.86)]">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-white/[0.08] border border-white/14 flex items-center justify-center text-[#F4F5F7] shrink-0">
            {hasKnownTotal ? (
              <HardDriveDownload className="w-5 h-5" strokeWidth={1.8} aria-hidden="true" />
            ) : (
              <Loader2 className="w-5 h-5 animate-spin" strokeWidth={1.8} aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[13px] font-semibold text-[#F4F5F7] truncate">
                載入 SAM 2.1 本機模型
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-white/[0.08] border border-white/12 text-[11px] font-numeric text-[#C5C9D4] shrink-0">
                {sourceLabel}
              </span>
            </div>
            <p className="text-xs leading-relaxed text-[#A6ABB8]">
              首次下載後會自動快取於瀏覽器，往後離線皆可免費無限次精修局部去背。
            </p>
          </div>
        </div>

        {fallbackNotice && (
          <div className="px-3 py-2 rounded-xl bg-amber-500/12 border border-amber-400/25 text-xs text-amber-100 leading-relaxed">
            {fallbackNotice}
          </div>
        )}

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs font-numeric text-[#C5C9D4]">
            <span className="truncate max-w-[190px]">
              {progress?.file ? progress.file.split('/').pop() : '準備下載權重…'}
            </span>
            {hasKnownTotal && progress ? (
              <span>
                {percent}% · {formatMb(progress.loadedBytes)} / {formatMb(progress.totalBytes)} MB
              </span>
            ) : (
              <span>連線中…</span>
            )}
          </div>

          <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
            {hasKnownTotal ? (
              <div
                style={{ width: `${percent}%` }}
                className="h-full rounded-full bg-[#F4F5F7] transition-[width] duration-200"
              />
            ) : (
              <div className="h-full w-1/2 rounded-full bg-[#F4F5F7]/80 animate-pulse" />
            )}
          </div>
        </div>

        <div className="flex flex-col gap-2 pt-0.5">
          <button
            type="button"
            onClick={onSwitchToCloudflare}
            className="w-full min-h-[44px] px-4 rounded-full glass-capsule text-xs font-medium text-[#F4F5F7] flex items-center justify-center gap-2 cursor-pointer"
          >
            <Cloud className="w-4 h-4 shrink-0" strokeWidth={1.85} aria-hidden="true" />
            <span>改用 Cloudflare 一鍵自動去背</span>
          </button>

          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="w-full min-h-[38px] px-3 rounded-full text-xs font-medium text-[#A6ABB8] hover:text-[#F4F5F7] flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />
              <span>返回重選去背方式</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
