import { useState } from 'react';
import { Eye, RotateCcw } from 'lucide-react';
import { COPY } from '../../constants/copy.zh-TW';
import { hasActiveAdjustments } from '../../engine/filterPipeline';
import { FILTER_REGISTRY } from '../../registries/filters';
import { useEditorStore } from '../../store/useEditorStore';
import type { ToneAdjustments } from '../../types/editor';

const ADJUSTMENT_SLIDERS: readonly {
  key: keyof ToneAdjustments;
  label: string;
  min: number;
  max: number;
}[] = [
  { key: 'brightness', label: COPY.filter.adjustLabels.brightness, min: -50, max: 50 },
  { key: 'contrast', label: COPY.filter.adjustLabels.contrast, min: -50, max: 50 },
  { key: 'saturation', label: COPY.filter.adjustLabels.saturation, min: -100, max: 100 },
  { key: 'temperature', label: COPY.filter.adjustLabels.temperature, min: -50, max: 50 },
  { key: 'vignette', label: COPY.filter.adjustLabels.vignette, min: 0, max: 100 },
  { key: 'grain', label: COPY.filter.adjustLabels.grain, min: 0, max: 100 },
];

interface FilterPanelProps {
  compact?: boolean;
}

export function FilterPanel({ compact = false }: FilterPanelProps) {
  const filter = useEditorStore((s) => s.doc.filter);
  const adjustments = useEditorStore((s) => s.doc.adjustments);
  const basePhotoSrc = useEditorStore((s) => s.doc.photoSrc);
  const firstPipSrc = useEditorStore((s) => s.doc.pipLayers[0]?.src ?? null);
  const photoSrc = basePhotoSrc ?? firstPipSrc;
  const subTab = useEditorStore((s) => s.filterSubTab);
  const comparingOriginal = useEditorStore((s) => s.comparingOriginal);
  const setFilter = useEditorStore((s) => s.setFilter);
  const setAdjustments = useEditorStore((s) => s.setAdjustments);
  const resetAdjustments = useEditorStore((s) => s.resetAdjustments);
  const setFilterSubTab = useEditorStore((s) => s.setFilterSubTab);
  const setComparingOriginal = useEditorStore((s) => s.setComparingOriginal);

  const [activeAdjKey, setActiveAdjKey] = useState<keyof ToneAdjustments>('brightness');

  const anyAdjusted = hasActiveAdjustments(adjustments);
  const hasAnyGrade = filter.filterId !== 'original' || anyAdjusted;
  const activeAdj =
    ADJUSTMENT_SLIDERS.find((item) => item.key === activeAdjKey) ?? ADJUSTMENT_SLIDERS[0];

  return (
    <div className={compact ? 'space-y-2.5' : 'space-y-4'}>
      {/* Sub-tabs + Press-and-Hold Compare Original */}
      <div className="flex items-center gap-2">
        <div className="flex-1 grid grid-cols-2 gap-1 p-1 rounded-xl bg-white/[0.06] border border-white/14">
          <button
            type="button"
            aria-pressed={subTab === 'presets'}
            onClick={() => setFilterSubTab('presets')}
            className={`min-h-[34px] rounded-lg text-xs font-medium transition-all cursor-pointer ${
              subTab === 'presets'
                ? 'bg-white/22 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3)]'
                : 'text-[#C5C9D4] hover:text-white'
            }`}
          >
            {COPY.filter.tabPresets}
          </button>
          <button
            type="button"
            aria-pressed={subTab === 'adjust'}
            onClick={() => setFilterSubTab('adjust')}
            className={`min-h-[34px] rounded-lg text-xs font-medium transition-all cursor-pointer ${
              subTab === 'adjust'
                ? 'bg-white/22 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3)]'
                : 'text-[#C5C9D4] hover:text-white'
            }`}
          >
            {COPY.filter.tabAdjust}
          </button>
        </div>

        {photoSrc && hasAnyGrade && (
          <button
            type="button"
            aria-label={COPY.filter.compareOriginal}
            title={COPY.filter.compareOriginal}
            onPointerDown={() => setComparingOriginal(true)}
            onPointerUp={() => setComparingOriginal(false)}
            onPointerLeave={() => setComparingOriginal(false)}
            onPointerCancel={() => setComparingOriginal(false)}
            className={`shrink-0 min-h-[38px] px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-medium cursor-pointer select-none glass-capsule ${
              comparingOriginal ? 'glass-capsule-active text-white' : 'text-[#F4F5F7]'
            }`}
          >
            <Eye className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>原圖</span>
          </button>
        )}
      </div>

      {!photoSrc && (
        <p className="text-xs leading-relaxed text-[#C5C9D4]">{COPY.filter.noPhotoHint}</p>
      )}

      {subTab === 'presets' ? (
        <div className={compact ? 'space-y-2.5' : 'space-y-4'}>
          {filter.filterId !== 'original' && photoSrc && (
            <section className="space-y-0.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="filter-intensity-slider" className="text-[#C5C9D4]">
                  {COPY.filter.intensity}
                </label>
                <span className="font-numeric text-[#F4F5F7]">{filter.intensity}%</span>
              </div>
              <input
                id="filter-intensity-slider"
                type="range"
                min={0}
                max={100}
                step={1}
                value={filter.intensity}
                onChange={(e) => setFilter({ intensity: Number(e.target.value) })}
                className="obsidian-slider"
              />
            </section>
          )}

          {compact ? (
            /* Mobile compact single-row horizontal filmstrip so >= 65% of the photo stays visible */
            <div className="flex items-stretch gap-2 overflow-x-auto scrollbar-none pb-0.5">
              {FILTER_REGISTRY.map((preset) => {
                const active = filter.filterId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={!photoSrc && preset.id !== 'original'}
                    aria-pressed={active}
                    onClick={() =>
                      setFilter({
                        filterId: preset.id,
                        intensity: preset.id === 'original' ? 100 : filter.intensity || 100,
                      })
                    }
                    className={`shrink-0 w-[68px] rounded-xl p-1 flex flex-col items-center gap-1 cursor-pointer glass-capsule disabled:opacity-40 disabled:cursor-not-allowed ${
                      active ? 'glass-capsule-active text-white' : 'text-[#C5C9D4]'
                    }`}
                  >
                    <div className="w-full aspect-square rounded-lg overflow-hidden bg-[#16181F]">
                      {photoSrc ? (
                        <img
                          src={photoSrc}
                          alt=""
                          aria-hidden="true"
                          style={{ filter: preset.cssPreview }}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div
                          style={{
                            background: 'linear-gradient(145deg, #2C3340 0%, #151820 100%)',
                            filter: preset.cssPreview,
                          }}
                          className="w-full h-full"
                        />
                      )}
                    </div>
                    <span className="text-[11px] font-medium leading-tight truncate max-w-full">
                      {preset.label}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <section aria-labelledby="filter-presets-heading">
              <h3 id="filter-presets-heading" className="text-[13px] font-semibold text-[#F4F5F7] mb-2.5">
                {COPY.filter.presetsTitle}
              </h3>
              <div className="grid grid-cols-3 gap-2">
                {FILTER_REGISTRY.map((preset) => {
                  const active = filter.filterId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={!photoSrc && preset.id !== 'original'}
                      aria-pressed={active}
                      onClick={() =>
                        setFilter({
                          filterId: preset.id,
                          intensity: preset.id === 'original' ? 100 : filter.intensity || 100,
                        })
                      }
                      className={`group rounded-xl p-1.5 flex flex-col items-center gap-1.5 cursor-pointer glass-capsule disabled:opacity-40 disabled:cursor-not-allowed ${
                        active ? 'glass-capsule-active text-white' : 'text-[#C5C9D4]'
                      }`}
                    >
                      <div className="w-full aspect-square rounded-lg overflow-hidden bg-[#16181F]">
                        {photoSrc ? (
                          <img
                            src={photoSrc}
                            alt=""
                            aria-hidden="true"
                            style={{ filter: preset.cssPreview }}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div
                            style={{
                              background: 'linear-gradient(145deg, #2C3340 0%, #151820 100%)',
                              filter: preset.cssPreview,
                            }}
                            className="w-full h-full"
                          />
                        )}
                      </div>
                      <span className="text-[11px] font-medium leading-tight truncate max-w-full">
                        {preset.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      ) : compact ? (
        /* Mobile compact Lightroom-style single-slider tone selector */
        <div className="space-y-2.5">
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
            {ADJUSTMENT_SLIDERS.map((item) => {
              const selected = activeAdj.key === item.key;
              const val = adjustments[item.key];
              const badge = val > 0 && item.min < 0 ? `+${val}` : `${val}`;
              return (
                <button
                  key={item.key}
                  type="button"
                  disabled={!photoSrc}
                  aria-pressed={selected}
                  onClick={() => setActiveAdjKey(item.key)}
                  className={`shrink-0 min-h-[38px] px-3 rounded-xl flex items-center gap-1.5 text-xs font-medium cursor-pointer glass-capsule disabled:opacity-40 ${
                    selected ? 'glass-capsule-active text-white' : 'text-[#C5C9D4]'
                  }`}
                >
                  <span>{item.label}</span>
                  {val !== 0 && (
                    <span className="font-numeric text-[11px] text-[#F4F5F7]">{badge}</span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="space-y-0.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor={`adj-compact-${activeAdj.key}`} className="text-[#F4F5F7] font-medium">
                {activeAdj.label}
              </label>
              <div className="flex items-center gap-2">
                <span className="font-numeric text-[#F4F5F7]">
                  {adjustments[activeAdj.key] > 0 && activeAdj.min < 0
                    ? `+${adjustments[activeAdj.key]}`
                    : adjustments[activeAdj.key]}
                </span>
                {anyAdjusted && (
                  <button
                    type="button"
                    onClick={resetAdjustments}
                    className="text-[11px] text-[#C5C9D4] hover:text-white underline underline-offset-2 cursor-pointer"
                  >
                    {COPY.filter.resetAdjustments}
                  </button>
                )}
              </div>
            </div>
            <input
              id={`adj-compact-${activeAdj.key}`}
              type="range"
              disabled={!photoSrc}
              min={activeAdj.min}
              max={activeAdj.max}
              step={1}
              value={adjustments[activeAdj.key]}
              onChange={(e) => setAdjustments({ [activeAdj.key]: Number(e.target.value) })}
              className="obsidian-slider disabled:opacity-40"
            />
          </div>
        </div>
      ) : (
        <div className="space-y-3.5">
          {ADJUSTMENT_SLIDERS.map((item) => {
            const val = adjustments[item.key];
            const formatted = val > 0 && item.min < 0 ? `+${val}` : `${val}`;
            return (
              <div key={item.key} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor={`adj-${item.key}`} className="text-[#C5C9D4]">
                    {item.label}
                  </label>
                  <span className="font-numeric text-[#F4F5F7]">{formatted}</span>
                </div>
                <input
                  id={`adj-${item.key}`}
                  type="range"
                  disabled={!photoSrc}
                  min={item.min}
                  max={item.max}
                  step={1}
                  value={val}
                  onChange={(e) => setAdjustments({ [item.key]: Number(e.target.value) })}
                  className="obsidian-slider disabled:opacity-40"
                />
              </div>
            );
          })}

          <button
            type="button"
            disabled={!anyAdjusted}
            onClick={resetAdjustments}
            className="w-full min-h-[40px] px-3 rounded-xl glass-capsule flex items-center justify-center gap-1.5 text-xs font-medium text-[#C5C9D4] hover:text-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>{COPY.filter.resetAdjustments}</span>
          </button>
        </div>
      )}
    </div>
  );
}
