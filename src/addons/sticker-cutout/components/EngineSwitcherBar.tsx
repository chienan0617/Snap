import { Cloud, Cpu, Scissors } from 'lucide-react';
import type {
  CloudflareQuotaInfo,
  CutoutEngine,
  LocalRuntimeBackend,
  ModelSource,
} from '../types/cutout.types';

export interface EngineSwitcherBarProps {
  engine: CutoutEngine;
  onEngineChange: (engine: CutoutEngine) => void;
  runtimeBackend: LocalRuntimeBackend | null;
  modelSource: ModelSource | null;
  quota: CloudflareQuotaInfo | null;
  disabled?: boolean;
}

export function EngineSwitcherBar({
  engine,
  onEngineChange,
  runtimeBackend,
  modelSource,
  quota,
  disabled = false,
}: EngineSwitcherBarProps) {
  const localBadge = runtimeBackend
    ? `${runtimeBackend === 'webgpu' ? 'WebGPU' : 'WASM'} · ${modelSource === 'r2' ? 'R2' : 'HF'}`
    : '免費無上限';

  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div
        role="tablist"
        aria-label="選擇 AI 去背引擎"
        className="w-full sm:w-auto grid grid-cols-2 sm:inline-flex p-1 rounded-2xl bg-white/[0.06] border border-white/14 gap-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={engine === 'cloudflare-auto'}
          disabled={disabled}
          onClick={() => onEngineChange('cloudflare-auto')}
          className={`min-h-[44px] sm:min-h-[36px] px-3 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 ${
            engine === 'cloudflare-auto'
              ? 'bg-[#F4F5F7] text-[#0B0C10] shadow-sm font-semibold'
              : 'text-[#C5C9D4] hover:text-white'
          }`}
        >
          <Cloud className="w-3.5 h-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
          <span className="truncate">Cloudflare 自動</span>
          {quota && (
            <span
              className={`px-1.5 py-0.5 rounded-full font-numeric text-[11px] shrink-0 ${
                engine === 'cloudflare-auto'
                  ? 'bg-[#0B0C10]/12 text-[#0B0C10]'
                  : 'bg-white/10 text-[#C5C9D4]'
              }`}
            >
              {quota.remaining}/{quota.limit}
            </span>
          )}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={engine === 'local-sam2'}
          disabled={disabled}
          onClick={() => onEngineChange('local-sam2')}
          className={`min-h-[44px] sm:min-h-[36px] px-3 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 ${
            engine === 'local-sam2'
              ? 'bg-[#F4F5F7] text-[#0B0C10] shadow-sm font-semibold'
              : 'text-[#C5C9D4] hover:text-white'
          }`}
        >
          <Scissors className="w-3.5 h-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
          <span className="truncate">本地互動微調</span>
          <span
            className={`hidden xs:inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full font-numeric text-[11px] shrink-0 ${
              engine === 'local-sam2'
                ? 'bg-[#0B0C10]/12 text-[#0B0C10]'
                : 'bg-white/10 text-[#C5C9D4]'
            }`}
          >
            <Cpu className="w-3 h-3" strokeWidth={1.8} aria-hidden="true" />
            {localBadge}
          </span>
        </button>
      </div>
    </div>
  );
}
