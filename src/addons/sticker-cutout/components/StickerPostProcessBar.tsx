import { useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Download,
  Minus,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { StudioColorTrigger } from '../../../components/ui/StudioColorPicker';
import type {
  CutoutEngine,
  MaskGranularity,
  PointLabel,
  StickerPostProcessOptions,
} from '../types/cutout.types';

export interface StickerPostProcessBarProps {
  engine: CutoutEngine;
  activePointLabel: PointLabel;
  onPointLabelChange: (label: PointLabel) => void;
  selectedGranularity: MaskGranularity;
  onGranularityChange: (g: MaskGranularity) => void;
  hasCandidates: boolean;
  canUndo: boolean;
  onUndo: () => void;
  onClear: () => void;
  options: StickerPostProcessOptions;
  onOptionsChange: (patch: Partial<StickerPostProcessOptions>) => void;
  canExport: boolean;
  isExporting: boolean;
  isReplacingPip?: boolean;
  onDownloadPng: () => void;
  onSaveOnly?: () => void;
  onConfirmSticker: () => void;
}

const GRANULARITY_ITEMS: readonly { value: MaskGranularity; label: string }[] = [
  { value: 0, label: '細部' },
  { value: 1, label: '局部' },
  { value: 2, label: '整體' },
];

export function StickerPostProcessBar({
  engine,
  activePointLabel,
  onPointLabelChange,
  selectedGranularity,
  onGranularityChange,
  hasCandidates,
  canUndo,
  onUndo,
  onClear,
  options,
  onOptionsChange,
  canExport,
  isExporting,
  isReplacingPip = false,
  onDownloadPng,
  onSaveOnly,
  onConfirmSticker,
}: StickerPostProcessBarProps) {
  const [mobileStyleOpen, setMobileStyleOpen] = useState(false);

  const outlineToggleButton = (
    <button
      type="button"
      role="switch"
      aria-checked={options.outlineWidthPx > 0}
      aria-label="白色貼紙描邊"
      onClick={() =>
        onOptionsChange({ outlineWidthPx: options.outlineWidthPx > 0 ? 0 : 8 })
      }
      className={`relative w-11 h-6 rounded-full transition-colors duration-200 shrink-0 cursor-pointer ${
        options.outlineWidthPx > 0 ? 'bg-[#F4F5F7]' : 'bg-white/16'
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full transition-transform duration-200 shadow-sm ${
          options.outlineWidthPx > 0
            ? 'translate-x-5 bg-[#0B0C10]'
            : 'translate-x-0 bg-[#F4F5F7]'
        }`}
      />
    </button>
  );

  const styleControlsBlock = (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-2xl bg-white/[0.04] border border-white/10">
      {/* Outline Width + Toggle + Bespoke Color Trigger */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <StudioColorTrigger
              value={options.outlineColor}
              title="描邊顏色"
              ariaLabel="描邊顏色"
              sizeClass="w-7 h-7"
              onChange={(hex) => onOptionsChange({ outlineColor: hex })}
            />
            <label htmlFor="addon-outline-width" className="text-xs font-medium text-[#F4F5F7]">
              貼紙描邊
            </label>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-numeric text-xs text-[#C5C9D4]">{options.outlineWidthPx}px</span>
            {outlineToggleButton}
          </div>
        </div>
        <input
          id="addon-outline-width"
          type="range"
          min={0}
          max={24}
          step={1}
          value={options.outlineWidthPx}
          onChange={(e) => onOptionsChange({ outlineWidthPx: Number(e.target.value) })}
          className="obsidian-slider"
        />
      </div>

      {/* Edge Feathering + Tight Crop Toggle */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="addon-feather-radius" className="text-xs font-medium text-[#F4F5F7]">
            邊緣微羽化
          </label>
          <div className="flex items-center gap-2">
            <span className="font-numeric text-xs text-[#C5C9D4]">{options.featherRadiusPx}px</span>
            <button
              type="button"
              aria-pressed={options.tightCrop}
              onClick={() => onOptionsChange({ tightCrop: !options.tightCrop })}
              className={`min-h-[26px] px-2 rounded-full text-[11px] font-medium border cursor-pointer transition-colors ${
                options.tightCrop
                  ? 'bg-white/20 border-white/35 text-white'
                  : 'bg-white/[0.06] border-white/12 text-[#A6ABB8]'
              }`}
            >
              緊密裁切
            </button>
          </div>
        </div>
        <input
          id="addon-feather-radius"
          type="range"
          min={0}
          max={6}
          step={0.5}
          value={options.featherRadiusPx}
          onChange={(e) => onOptionsChange({ featherRadiusPx: Number(e.target.value) })}
          className="obsidian-slider"
        />
      </div>
    </div>
  );

  return (
    <div className="space-y-2.5 shrink-0">
      {/* Local Interactive SAM 2.1 Controls */}
      {engine === 'local-sam2' && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Keep (+) / Exclude (-) Touch Buttons */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-pressed={activePointLabel === 1}
              onClick={() => onPointLabelChange(1)}
              className={`min-h-[44px] sm:min-h-[36px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 border cursor-pointer transition-colors ${
                activePointLabel === 1
                  ? 'bg-emerald-500/22 border-emerald-400/55 text-emerald-100'
                  : 'glass-capsule text-[#C5C9D4]'
              }`}
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={2.2} aria-hidden="true" />
              <span>保留</span>
            </button>

            <button
              type="button"
              aria-pressed={activePointLabel === 0}
              onClick={() => onPointLabelChange(0)}
              className={`min-h-[44px] sm:min-h-[36px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 border cursor-pointer transition-colors ${
                activePointLabel === 0
                  ? 'bg-red-500/22 border-red-400/55 text-red-100'
                  : 'glass-capsule text-[#C5C9D4]'
              }`}
            >
              <Minus className="w-3.5 h-3.5" strokeWidth={2.2} aria-hidden="true" />
              <span>排除</span>
            </button>
          </div>

          {/* Multimask Granularity Selector (細部 / 局部 / 整體) */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-white/[0.06] border border-white/12">
            {GRANULARITY_ITEMS.map((item) => {
              const selected = selectedGranularity === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  disabled={!hasCandidates}
                  aria-pressed={selected}
                  onClick={() => onGranularityChange(item.value)}
                  className={`min-h-[36px] sm:min-h-[30px] px-2.5 rounded-lg text-xs font-medium cursor-pointer disabled:opacity-35 transition-colors ${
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

          {/* Undo / Clear Point Stack */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!canUndo}
              aria-label="復原上一步"
              title="復原上一步"
              onClick={onUndo}
              className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] px-2.5 rounded-xl glass-capsule flex items-center justify-center gap-1 text-xs text-[#F4F5F7] disabled:opacity-35 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />
              <span className="hidden sm:inline">復原</span>
            </button>

            <button
              type="button"
              disabled={!canUndo}
              aria-label="全部清除"
              title="全部清除"
              onClick={onClear}
              className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] px-2.5 rounded-xl glass-capsule flex items-center justify-center gap-1 text-xs text-[#EF4444] disabled:opacity-35 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />
              <span className="hidden sm:inline">清除</span>
            </button>
          </div>
        </div>
      )}

      {/* Mobile collapsible toggle for post-processing sliders (< 768px keeps canvas spacious) */}
      <div className="md:hidden">
        <button
          type="button"
          aria-expanded={mobileStyleOpen}
          onClick={() => setMobileStyleOpen((prev) => !prev)}
          className="w-full min-h-[44px] px-3.5 rounded-xl glass-capsule flex items-center justify-between text-xs font-medium text-[#F4F5F7] cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={1.8} aria-hidden="true" />
            <span>邊緣樣式與白邊設定</span>
          </span>
          <span className="font-numeric text-[#C5C9D4]">
            描邊 {options.outlineWidthPx}px · 羽化 {options.featherRadiusPx}px
          </span>
        </button>
        {mobileStyleOpen && <div className="mt-2">{styleControlsBlock}</div>}
      </div>

      {/* Desktop persistent post-processing sliders */}
      <div className="hidden md:block">{styleControlsBlock}</div>

      {/* Primary Action Dock */}
      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <button
          type="button"
          disabled={!canExport || isExporting}
          onClick={onDownloadPng}
          className="flex-1 sm:flex-none min-h-[46px] px-4 rounded-full glass-capsule text-xs font-medium text-[#F4F5F7] flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer"
        >
          <Download className="w-4 h-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
          <span>下載透明 PNG</span>
        </button>

        {onSaveOnly && (
          <button
            type="button"
            disabled={!canExport || isExporting}
            onClick={onSaveOnly}
            className="flex-1 sm:flex-none min-h-[46px] px-4 rounded-full glass-capsule text-xs font-medium text-[#F4F5F7] flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer"
          >
            <BookmarkPlus className="w-4 h-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span>僅存入貼圖庫</span>
          </button>
        )}

        <button
          type="button"
          disabled={!canExport || isExporting}
          onClick={onConfirmSticker}
          className="w-full sm:flex-1 min-h-[46px] px-5 rounded-full btn-primary-ivory text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-40 cursor-pointer"
        >
          <Check className="w-4 h-4 shrink-0" strokeWidth={2.2} aria-hidden="true" />
          <span>{isReplacingPip ? '套用並替換' : '加入畫布貼圖'}</span>
        </button>
      </div>
    </div>
  );
}
