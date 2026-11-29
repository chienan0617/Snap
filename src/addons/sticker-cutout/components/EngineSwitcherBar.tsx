import { ArrowRight, Check, Cloud, Cpu, RefreshCw, Scissors } from 'lucide-react';
import type {
  CloudflareQuotaInfo,
  CutoutEngine,
  LocalRuntimeBackend,
  ModelSource,
} from '../types/cutout.types';

export interface EngineSwitcherBarProps {
  engine: CutoutEngine;
  hasStarted: boolean;
  hasCloudCachedResult?: boolean;
  runtimeBackend: LocalRuntimeBackend | null;
  modelSource: ModelSource | null;
  quota: CloudflareQuotaInfo | null;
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
  runtimeBackend,
  modelSource,
  quota,
  disabled = false,
  layout = 'vertical',
  onStartCloudflare,
  onStartLocalSam2,
  onRerunCloudflare,
}: EngineSwitcherBarProps) {
  const cloudActive = hasStarted && engine === 'cloudflare-auto';
  const samActive = hasStarted && engine === 'local-sam2';
  const quotaDepleted = Boolean(quota && quota.remaining <= 0 && !hasCloudCachedResult);

  const localBadge = runtimeBackend
    ? `${runtimeBackend === 'webgpu' ? 'WebGPU' : 'WASM'} · ${modelSource === 'r2' ? 'R2' : 'HF'}`
    : '免費無上限';

  const cloudBadge = hasCloudCachedResult
    ? '已生成'
    : quota
      ? `剩餘 ${quota.remaining}/${quota.limit}`
      : '消耗 1 次';

  if (layout === 'grid') {
    return (
      <div className="grid grid-cols-2 gap-2.5" role="group" aria-label="選擇 AI 去背方式">
        {/* Mobile Mode Card 1: Cloudflare AI Auto */}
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
              className={`px-2 py-0.5 rounded-full font-numeric text-[11px] font-medium truncate ${
                cloudActive
                  ? 'bg-[#0B0C10]/12 text-[#0B0C10]'
                  : quotaDepleted
                    ? 'bg-red-500/20 text-red-200 border border-red-400/30'
                    : 'bg-white/[0.08] text-[#C5C9D4]'
              }`}
            >
              {cloudBadge}
            </span>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[13px] font-semibold leading-tight">一鍵自動去背</span>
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
              Cloudflare AI 快速識別主體
            </p>
          </div>
        </button>

        {/* Mobile Mode Card 2: Local SAM 2.1 Interactive */}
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
              className={`px-2 py-0.5 rounded-full font-numeric text-[11px] font-medium truncate ${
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
              <span className="text-[13px] font-semibold leading-tight">手動點選主體</span>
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
              SAM 2.1 本機點選保留或排除
            </p>
          </div>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2" role="group" aria-label="選擇 AI 去背方式">
      {/* Desktop Card 1: Cloudflare AI Auto */}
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
                <div className="text-[13px] font-semibold leading-tight truncate">
                  一鍵自動去背
                </div>
                <div
                  className={`text-[11px] mt-0.5 ${
                    cloudActive ? 'text-[#0B0C10]/70' : 'text-[#A6ABB8]'
                  }`}
                >
                  Cloudflare AI 雲端識別
                </div>
              </div>
            </div>

            <span
              className={`px-2 py-0.5 rounded-full font-numeric text-[11px] font-medium shrink-0 flex items-center gap-1 ${
                cloudActive
                  ? 'bg-[#0B0C10]/12 text-[#0B0C10]'
                  : quotaDepleted
                    ? 'bg-red-500/20 text-red-200 border border-red-400/30'
                    : 'bg-white/[0.08] text-[#C5C9D4]'
              }`}
            >
              {cloudActive && <Check className="w-3 h-3" strokeWidth={2.4} aria-hidden="true" />}
              <span>{cloudBadge}</span>
            </span>
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px]">
            <span className={cloudActive ? 'text-[#0B0C10]/75' : 'text-[#A6ABB8]'}>
              {hasCloudCachedResult ? '已保留本次去背結果，切換不扣額度' : '快速分離整體主體與背景'}
            </span>
            {!cloudActive && (
              <span className="inline-flex items-center gap-1 font-medium text-[#F4F5F7] shrink-0">
                <span>{hasCloudCachedResult ? '檢視結果' : '開始去背'}</span>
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
              <span>重新執行雲端去背（消耗 1 次）</span>
            </button>
          </div>
        )}
      </div>

      {/* Desktop Card 2: Local SAM 2.1 Interactive */}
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
              <div className="text-[13px] font-semibold leading-tight truncate">
                手動點選主體
              </div>
              <div
                className={`text-[11px] mt-0.5 ${
                  samActive ? 'text-[#0B0C10]/70' : 'text-[#A6ABB8]'
                }`}
              >
                SAM 2.1 本機瀏覽器運算
              </div>
            </div>
          </div>

          <span
            className={`px-2 py-0.5 rounded-full font-numeric text-[11px] font-medium shrink-0 inline-flex items-center gap-1 ${
              samActive
                ? 'bg-[#0B0C10]/12 text-[#0B0C10]'
                : 'bg-white/[0.08] text-[#C5C9D4]'
            }`}
          >
            {samActive ? (
              <Check className="w-3 h-3" strokeWidth={2.4} aria-hidden="true" />
            ) : (
              <Cpu className="w-3 h-3" strokeWidth={1.85} aria-hidden="true" />
            )}
            <span>{localBadge}</span>
          </span>
        </div>

        <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px]">
          <span className={samActive ? 'text-[#0B0C10]/75' : 'text-[#A6ABB8]'}>
            點選保留 ＋ 或排除 － 任意物件局部
          </span>
          {!samActive && (
            <span className="inline-flex items-center gap-1 font-medium text-[#F4F5F7] shrink-0">
              <span>進入點選</span>
              <ArrowRight className="w-3 h-3" strokeWidth={2} aria-hidden="true" />
            </span>
          )}
        </div>
      </button>
    </div>
  );
}
