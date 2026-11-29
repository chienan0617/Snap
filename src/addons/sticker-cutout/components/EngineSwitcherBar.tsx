import { ArrowRight, Check, Cloud, RefreshCw, Scissors, ShieldCheck } from 'lucide-react';
import { ENABLE_LOCAL_CUTOUT_MODEL } from '../config/model-config';
import type { CutoutEngine } from '../types/cutout.types';

export interface EngineSwitcherBarProps {
  engine: CutoutEngine;
  hasStarted: boolean;
  hasCloudCachedResult?: boolean;
  disabled?: boolean;
  layout?: 'vertical' | 'grid';
  onStartCloudflare: () => void;
  onStartLocalSam2: () => void;
  onRerunCloudflare?: () => void;
}

export function EngineSwitcherBar({
  engine,
  hasStarted,
  hasCloudCachedResult = false,
  disabled = false,
  layout = 'vertical',
  onStartCloudflare,
  onStartLocalSam2,
  onRerunCloudflare,
}: EngineSwitcherBarProps) {
  const cloudActive = hasStarted && engine === 'cloudflare-auto';
  const samActive = ENABLE_LOCAL_CUTOUT_MODEL && hasStarted && engine === 'local-sam2';

  const cloudBadge = hasCloudCachedResult ? '已完成' : '不留雲端';
  const localBadge = samActive ? '使用中' : '點選微調';

  // Single-choice UI when local model is disabled (no mention of local mode or backend AI)
  if (!ENABLE_LOCAL_CUTOUT_MODEL) {
    if (layout === 'grid') {
      return (
        <div className="space-y-2.5">
          <button
            type="button"
            disabled={disabled}
            onClick={onStartCloudflare}
            className="w-full min-h-[50px] px-5 rounded-full btn-primary-ivory text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45"
          >
            <Scissors className="w-4 h-4 shrink-0" strokeWidth={2.1} aria-hidden="true" />
            <span>{hasCloudCachedResult ? '檢視裁剪結果' : '開始裁剪'}</span>
          </button>

          <p className="flex items-center justify-center gap-1.5 text-[11px] text-[#A6ABB8] leading-snug">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-[#C5C9D4]" strokeWidth={1.85} aria-hidden="true" />
            <span>照片僅供即時處理，不保留於雲端，保護你的隱私</span>
          </p>
        </div>
      );
    }

    return (
      <div className="space-y-2.5">
        {!cloudActive ? (
          <>
            <button
              type="button"
              disabled={disabled}
              onClick={onStartCloudflare}
              className="w-full min-h-[48px] px-4 rounded-2xl btn-primary-ivory text-[13px] font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45"
            >
              <Scissors className="w-4 h-4 shrink-0" strokeWidth={2.1} aria-hidden="true" />
              <span>{hasCloudCachedResult ? '檢視裁剪結果' : '開始裁剪'}</span>
            </button>

            <p className="flex items-start gap-1.5 text-[11px] text-[#A6ABB8] leading-relaxed px-0.5">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-[#C5C9D4] mt-0.5" strokeWidth={1.85} aria-hidden="true" />
              <span>照片僅供即時裁剪處理，不會保留在雲端，確保個人隱私安全。</span>
            </p>
          </>
        ) : (
          <div className="p-3.5 rounded-2xl bg-white/[0.06] border border-white/14 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-white/[0.1] border border-white/14 flex items-center justify-center text-[#F4F5F7] shrink-0">
                <Check className="w-4 h-4" strokeWidth={2.2} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="text-[13px] font-semibold text-[#F4F5F7] leading-tight truncate">
                  裁剪完成
                </div>
                <div className="text-[11px] text-[#A6ABB8] mt-0.5">
                  照片不保留於雲端，可於下方微調樣式
                </div>
              </div>
            </div>

            {onRerunCloudflare && (
              <button
                type="button"
                disabled={disabled}
                onClick={onRerunCloudflare}
                className="shrink-0 min-h-[34px] px-3 rounded-full glass-capsule text-[11px] font-medium text-[#F4F5F7] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <RefreshCw className="w-3 h-3" strokeWidth={1.9} aria-hidden="true" />
                <span>重裁</span>
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  if (layout === 'grid') {
    return (
      <div className="grid grid-cols-2 gap-2.5" role="group" aria-label="選擇裁剪方式">
        {/* Mobile Mode Card 1: 雲端快速 */}
        <button
          type="button"
          disabled={disabled}
          onClick={onStartCloudflare}
          className={`min-h-[120px] p-3.5 rounded-2xl text-left flex flex-col justify-between gap-2.5 border transition-all cursor-pointer active:scale-[0.98] disabled:opacity-45 ${
            cloudActive
              ? 'bg-[#F4F5F7] text-[#0B0C10] border-white shadow-[0_10px_28px_-10px_rgba(255,255,255,0.28)]'
              : 'bg-white/[0.06] hover:bg-white/[0.1] border-white/16 text-[#F4F5F7]'
          }`}
        >
          <div className="flex items-center justify-between gap-1.5">
            <span
              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                cloudActive
                  ? 'bg-[#0B0C10]/10 text-[#0B0C10]'
                  : 'bg-white/[0.08] border border-white/12 text-[#F4F5F7]'
              }`}
            >
              <Cloud className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-medium shrink-0 ${
                cloudActive
                  ? 'bg-[#0B0C10]/12 text-[#0B0C10]'
                  : 'bg-white/[0.08] text-[#C5C9D4]'
              }`}
            >
              {cloudBadge}
            </span>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[13px] font-semibold leading-tight">雲端快速</span>
              <ArrowRight
                className={`w-3.5 h-3.5 shrink-0 ${cloudActive ? 'text-[#0B0C10]' : 'text-[#A6ABB8]'}`}
                strokeWidth={2}
                aria-hidden="true"
              />
            </div>
            <p
              className={`text-[11px] leading-snug ${
                cloudActive ? 'text-[#0B0C10]/72' : 'text-[#A6ABB8]'
              }`}
            >
              照片不保留於雲端，即時處理保護隱私
            </p>
          </div>
        </button>

        {/* Mobile Mode Card 2: 本機調整 */}
        <button
          type="button"
          disabled={disabled}
          onClick={onStartLocalSam2}
          className={`min-h-[120px] p-3.5 rounded-2xl text-left flex flex-col justify-between gap-2.5 border transition-all cursor-pointer active:scale-[0.98] disabled:opacity-45 ${
            samActive
              ? 'bg-[#F4F5F7] text-[#0B0C10] border-white shadow-[0_10px_28px_-10px_rgba(255,255,255,0.28)]'
              : 'bg-white/[0.06] hover:bg-white/[0.1] border-white/16 text-[#F4F5F7]'
          }`}
        >
          <div className="flex items-center justify-between gap-1.5">
            <span
              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                samActive
                  ? 'bg-[#0B0C10]/10 text-[#0B0C10]'
                  : 'bg-white/[0.08] border border-white/12 text-[#F4F5F7]'
              }`}
            >
              <Scissors className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-medium shrink-0 ${
                samActive
                  ? 'bg-[#0B0C10]/12 text-[#0B0C10]'
                  : 'bg-white/[0.08] text-[#C5C9D4]'
              }`}
            >
              {localBadge}
            </span>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[13px] font-semibold leading-tight">本機調整</span>
              <ArrowRight
                className={`w-3.5 h-3.5 shrink-0 ${samActive ? 'text-[#0B0C10]' : 'text-[#A6ABB8]'}`}
                strokeWidth={2}
                aria-hidden="true"
              />
            </div>
            <p
              className={`text-[11px] leading-snug ${
                samActive ? 'text-[#0B0C10]/72' : 'text-[#A6ABB8]'
              }`}
            >
              手動點選保留或排除區域
            </p>
          </div>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2" role="group" aria-label="選擇裁剪方式">
      {/* Desktop Card 1: 雲端快速 */}
      <div className="space-y-1.5">
        <button
          type="button"
          disabled={disabled}
          aria-pressed={cloudActive}
          onClick={onStartCloudflare}
          className={`w-full p-3.5 rounded-2xl text-left border transition-all cursor-pointer disabled:opacity-45 ${
            cloudActive
              ? 'bg-[#F4F5F7] text-[#0B0C10] border-white shadow-[0_12px_28px_-12px_rgba(255,255,255,0.24)]'
              : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/12 hover:border-white/24 text-[#F4F5F7]'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                  cloudActive
                    ? 'bg-[#0B0C10]/10 text-[#0B0C10]'
                    : 'bg-white/[0.07] border border-white/10 text-[#F4F5F7]'
                }`}
              >
                <Cloud className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="text-[13px] font-semibold leading-tight truncate">雲端快速</div>
                <div
                  className={`text-[11px] mt-0.5 ${
                    cloudActive ? 'text-[#0B0C10]/70' : 'text-[#A6ABB8]'
                  }`}
                >
                  即時處理・不保留於雲端
                </div>
              </div>
            </div>

            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-medium shrink-0 flex items-center gap-1 ${
                cloudActive
                  ? 'bg-[#0B0C10]/12 text-[#0B0C10]'
                  : 'bg-white/[0.08] text-[#C5C9D4]'
              }`}
            >
              {cloudActive && <Check className="w-3 h-3" strokeWidth={2.4} aria-hidden="true" />}
              <span>{cloudBadge}</span>
            </span>
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px]">
            <span className={cloudActive ? 'text-[#0B0C10]/75' : 'text-[#A6ABB8]'}>
              {hasCloudCachedResult
                ? '照片不保留於雲端，本次結果僅存於本機預覽'
                : '照片不保留於雲端，處理後即清除以保護隱私'}
            </span>
            {!cloudActive && (
              <span className="inline-flex items-center gap-1 font-medium text-[#F4F5F7] shrink-0">
                <span>{hasCloudCachedResult ? '檢視結果' : '開始裁剪'}</span>
                <ArrowRight className="w-3 h-3" strokeWidth={2} aria-hidden="true" />
              </span>
            )}
          </div>
        </button>

        {cloudActive && hasCloudCachedResult && onRerunCloudflare && (
          <div className="flex justify-end">
            <button
              type="button"
              disabled={disabled}
              onClick={onRerunCloudflare}
              className="px-2.5 py-1 rounded-full text-[11px] font-medium text-[#A6ABB8] hover:text-[#F4F5F7] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 transition-colors"
            >
              <RefreshCw className="w-3 h-3" strokeWidth={1.85} aria-hidden="true" />
              <span>重新執行雲端快速</span>
            </button>
          </div>
        )}
      </div>

      {/* Desktop Card 2: 本機調整 */}
      <button
        type="button"
        disabled={disabled}
        aria-pressed={samActive}
        onClick={onStartLocalSam2}
        className={`w-full p-3.5 rounded-2xl text-left border transition-all cursor-pointer disabled:opacity-45 ${
          samActive
            ? 'bg-[#F4F5F7] text-[#0B0C10] border-white shadow-[0_12px_28px_-12px_rgba(255,255,255,0.24)]'
            : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/12 hover:border-white/24 text-[#F4F5F7]'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                samActive
                  ? 'bg-[#0B0C10]/10 text-[#0B0C10]'
                  : 'bg-white/[0.07] border border-white/10 text-[#F4F5F7]'
              }`}
            >
              <Scissors className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="text-[13px] font-semibold leading-tight truncate">本機調整</div>
              <div
                className={`text-[11px] mt-0.5 ${
                  samActive ? 'text-[#0B0C10]/70' : 'text-[#A6ABB8]'
                }`}
              >
                手動點選精準微調
              </div>
            </div>
          </div>

          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-medium shrink-0 inline-flex items-center gap-1 ${
              samActive
                ? 'bg-[#0B0C10]/12 text-[#0B0C10]'
                : 'bg-white/[0.08] text-[#C5C9D4]'
            }`}
          >
            {samActive && <Check className="w-3 h-3" strokeWidth={2.4} aria-hidden="true" />}
            <span>{localBadge}</span>
          </span>
        </div>

        <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px]">
          <span className={samActive ? 'text-[#0B0C10]/75' : 'text-[#A6ABB8]'}>
            點選保留 ＋ 或排除 － 任意物件區域
          </span>
          {!samActive && (
            <span className="inline-flex items-center gap-1 font-medium text-[#F4F5F7] shrink-0">
              <span>進入調整</span>
              <ArrowRight className="w-3 h-3" strokeWidth={2} aria-hidden="true" />
            </span>
          )}
        </div>
      </button>
    </div>
  );
}
