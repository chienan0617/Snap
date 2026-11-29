import { Minus, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { StudioColorTrigger } from '../../../components/ui/StudioColorPicker';
import type {
  MaskGranularity,
  PointLabel,
  StickerPostProcessOptions,
} from '../types/cutout.types';

const GRANULARITY_ITEMS: readonly { value: MaskGranularity; label: string }[] = [
  { value: 0, label: '細部' },
  { value: 1, label: '局部' },
  { value: 2, label: '整體' },
];

const OUTLINE_QUICK_SWATCHES: readonly { hex: string; label: string }[] = [
  { hex: '#FFFFFF', label: '純白' },
  { hex: '#F5EFE6', label: '暖米白' },
  { hex: '#D4D8E2', label: '霧銀' },
  { hex: '#0B0C10', label: '曜石黑' },
];

export interface Sam2RefinementDockProps {
  activePointLabel: PointLabel;
  onPointLabelChange: (label: PointLabel) => void;
  selectedGranularity: MaskGranularity;
  onGranularityChange: (g: MaskGranularity) => void;
  hasCandidates: boolean;
  canUndo: boolean;
  onUndo: () => void;
  onClear: () => void;
  variant?: 'floating' | 'compact';
}

export function Sam2RefinementDock({
  activePointLabel,
  onPointLabelChange,
  selectedGranularity,
  onGranularityChange,
  hasCandidates,
  canUndo,
  onUndo,
  onClear,
  variant = 'floating',
}: Sam2RefinementDockProps) {
  const isCompact = variant === 'compact';

  return (
    <div
      className={
        isCompact
          ? 'flex items-center justify-between gap-2 overflow-x-auto scrollbar-none'
          : 'inline-flex items-center gap-2 px-2.5 py-2 rounded-full bg-[#13151C]/90 backdrop-blur-xl border border-white/16 shadow-[0_18px_48px_-12px_rgba(0,0,0,0.85)]'
      }
    >
      {/* Keep (+) / Exclude (-) Semantic Mode Toggle */}
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          aria-pressed={activePointLabel === 1}
          onClick={() => onPointLabelChange(1)}
          className={`${
            isCompact ? 'min-h-[44px] px-3 rounded-xl' : 'min-h-[34px] px-3 rounded-full'
          } text-xs font-semibold flex items-center gap-1.5 border cursor-pointer transition-colors ${
            activePointLabel === 1
              ? 'bg-emerald-500/22 border-emerald-400/55 text-emerald-100'
              : 'bg-white/[0.06] border-white/12 text-[#C5C9D4] hover:text-white'
          }`}
        >
          <Plus className="w-3.5 h-3.5" strokeWidth={2.2} aria-hidden="true" />
          <span>保留</span>
        </button>

        <button
          type="button"
          aria-pressed={activePointLabel === 0}
          onClick={() => onPointLabelChange(0)}
          className={`${
            isCompact ? 'min-h-[44px] px-3 rounded-xl' : 'min-h-[34px] px-3 rounded-full'
          } text-xs font-semibold flex items-center gap-1.5 border cursor-pointer transition-colors ${
            activePointLabel === 0
              ? 'bg-red-500/22 border-red-400/55 text-red-100'
              : 'bg-white/[0.06] border-white/12 text-[#C5C9D4] hover:text-white'
          }`}
        >
          <Minus className="w-3.5 h-3.5" strokeWidth={2.2} aria-hidden="true" />
          <span>排除</span>
        </button>
      </div>

      {!isCompact && <div aria-hidden="true" className="w-px h-5 bg-white/14 shrink-0" />}

      {/* Multimask Granularity Selector (細部 / 局部 / 整體) */}
      <div
        className={`flex items-center gap-0.5 p-1 bg-white/[0.06] border border-white/12 shrink-0 ${
          isCompact ? 'rounded-xl' : 'rounded-full'
        }`}
      >
        {GRANULARITY_ITEMS.map((item) => {
          const selected = selectedGranularity === item.value;
          return (
            <button
              key={item.value}
              type="button"
              disabled={!hasCandidates}
              aria-pressed={selected}
              onClick={() => onGranularityChange(item.value)}
              className={`${
                isCompact ? 'min-h-[36px] px-2.5 rounded-lg' : 'min-h-[28px] px-2.5 rounded-full'
              } text-xs font-medium cursor-pointer disabled:opacity-35 transition-colors ${
                selected
                  ? 'bg-[#F4F5F7] text-[#0B0C10] font-semibold'
                  : 'text-[#C5C9D4] hover:text-white'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {!isCompact && <div aria-hidden="true" className="w-px h-5 bg-white/14 shrink-0" />}

      {/* Undo / Clear Point Stack */}
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          disabled={!canUndo}
          aria-label="復原上一步"
          title="復原上一步"
          onClick={onUndo}
          className={`${
            isCompact
              ? 'min-w-[44px] min-h-[44px] rounded-xl'
              : 'min-w-[34px] min-h-[34px] px-2.5 rounded-full'
          } bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 flex items-center justify-center gap-1 text-xs text-[#F4F5F7] disabled:opacity-35 cursor-pointer transition-colors`}
        >
          <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />
          {!isCompact && <span>復原</span>}
        </button>

        <button
          type="button"
          disabled={!canUndo}
          aria-label="全部清除"
          title="全部清除"
          onClick={onClear}
          className={`${
            isCompact
              ? 'min-w-[44px] min-h-[44px] rounded-xl'
              : 'min-w-[34px] min-h-[34px] px-2.5 rounded-full'
          } bg-white/[0.06] hover:bg-red-500/18 border border-white/12 flex items-center justify-center gap-1 text-xs text-red-300 disabled:opacity-35 cursor-pointer transition-colors`}
        >
          <Trash2 className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />
          {!isCompact && <span>清除</span>}
        </button>
      </div>
    </div>
  );
}

export interface StickerStyleControlsProps {
  options: StickerPostProcessOptions;
  onOptionsChange: (patch: Partial<StickerPostProcessOptions>) => void;
  disabled?: boolean;
  idPrefix?: string;
}

export function StickerStyleControls({
  options,
  onOptionsChange,
  disabled = false,
  idPrefix = 'sticker-style',
}: StickerStyleControlsProps) {
  const outlineEnabled = options.outlineWidthPx > 0;

  return (
    <div
      className={`space-y-4 transition-opacity duration-200 ${
        disabled ? 'opacity-40 pointer-events-none select-none' : 'opacity-100'
      }`}
    >
      {/* 1. Die-cut Outline Toggle + Width Slider + Editorial Quick Swatches */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor={`${idPrefix}-outline-width`}
            className="text-xs font-medium text-[#F4F5F7]"
          >
            貼紙描邊
          </label>
          <div className="flex items-center gap-2.5">
            <span className="font-numeric text-xs text-[#C5C9D4]">{options.outlineWidthPx}px</span>
            <button
              type="button"
              role="switch"
              aria-checked={outlineEnabled}
              aria-label="切換貼紙描邊"
              onClick={() =>
                onOptionsChange({ outlineWidthPx: outlineEnabled ? 0 : 8 })
              }
              className={`relative w-10 h-6 rounded-full transition-colors duration-200 shrink-0 cursor-pointer ${
                outlineEnabled ? 'bg-[#F4F5F7]' : 'bg-white/16'
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full transition-transform duration-200 shadow-sm ${
                  outlineEnabled
                    ? 'translate-x-4 bg-[#0B0C10]'
                    : 'translate-x-0 bg-[#F4F5F7]'
                }`}
              />
            </button>
          </div>
        </div>

        <input
          id={`${idPrefix}-outline-width`}
          type="range"
          min={0}
          max={24}
          step={1}
          value={options.outlineWidthPx}
          onChange={(e) => onOptionsChange({ outlineWidthPx: Number(e.target.value) })}
          className="obsidian-slider"
        />

        {/* Outline Color Row: Quick Editorial Swatches + Bespoke StudioColorTrigger */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <span className="text-[11px] text-[#A6ABB8]">描邊色彩</span>
          <div className="flex items-center gap-2">
            {OUTLINE_QUICK_SWATCHES.map((swatch) => {
              const selected =
                options.outlineColor.toUpperCase() === swatch.hex.toUpperCase();
              return (
                <button
                  key={swatch.hex}
                  type="button"
                  aria-label={`描邊顏色 ${swatch.label}`}
                  title={swatch.label}
                  onClick={() =>
                    onOptionsChange({
                      outlineColor: swatch.hex,
                      outlineWidthPx: options.outlineWidthPx === 0 ? 8 : options.outlineWidthPx,
                    })
                  }
                  style={{ backgroundColor: swatch.hex }}
                  className={`w-6 h-6 rounded-full border cursor-pointer transition-transform ${
                    selected
                      ? 'border-white ring-2 ring-white/55 scale-105'
                      : 'border-white/30 hover:scale-105'
                  }`}
                />
              );
            })}
            <StudioColorTrigger
              value={options.outlineColor}
              title="自訂描邊顏色"
              ariaLabel="描邊顏色"
              sizeClass="w-7 h-7"
              onChange={(hex) =>
                onOptionsChange({
                  outlineColor: hex,
                  outlineWidthPx: options.outlineWidthPx === 0 ? 8 : options.outlineWidthPx,
                })
              }
            />
          </div>
        </div>
      </div>

      {/* 2. Edge Feathering Slider */}
      <div className="space-y-1.5 pt-3 border-t border-white/[0.08]">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor={`${idPrefix}-feather-radius`}
            className="text-xs font-medium text-[#F4F5F7]"
          >
            邊緣微羽化
          </label>
          <span className="font-numeric text-xs text-[#C5C9D4]">{options.featherRadiusPx}px</span>
        </div>
        <input
          id={`${idPrefix}-feather-radius`}
          type="range"
          min={0}
          max={6}
          step={0.5}
          value={options.featherRadiusPx}
          onChange={(e) => onOptionsChange({ featherRadiusPx: Number(e.target.value) })}
          className="obsidian-slider"
        />
      </div>

      {/* 3. Tight Crop Toggle Row */}
      <div className="flex items-center justify-between gap-3 pt-3 border-t border-white/[0.08]">
        <div className="min-w-0">
          <div className="text-xs font-medium text-[#F4F5F7]">緊密裁切透明邊界</div>
          <div className="text-[11px] text-[#A6ABB8] mt-0.5">
            自動移除多餘留白，縮放定位更準確
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={options.tightCrop}
          aria-label="緊密裁切透明邊界"
          onClick={() => onOptionsChange({ tightCrop: !options.tightCrop })}
          className={`relative w-10 h-6 rounded-full transition-colors duration-200 shrink-0 cursor-pointer ${
            options.tightCrop ? 'bg-[#F4F5F7]' : 'bg-white/16'
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full transition-transform duration-200 shadow-sm ${
              options.tightCrop
                ? 'translate-x-4 bg-[#0B0C10]'
                : 'translate-x-0 bg-[#F4F5F7]'
            }`}
          />
        </button>
      </div>
    </div>
  );
}
