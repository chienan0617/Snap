import { RotateCcw } from 'lucide-react';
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

export function FilterPanel() {
  const filter = useEditorStore((s) => s.doc.filter);
  const adjustments = useEditorStore((s) => s.doc.adjustments);
  const photoSrc = useEditorStore((s) => s.doc.photoSrc);
  const subTab = useEditorStore((s) => s.filterSubTab);
  const setFilter = useEditorStore((s) => s.setFilter);
  const setAdjustments = useEditorStore((s) => s.setAdjustments);
  const resetAdjustments = useEditorStore((s) => s.resetAdjustments);
  const setFilterSubTab = useEditorStore((s) => s.setFilterSubTab);

  const anyAdjusted = hasActiveAdjustments(adjustments);

  return (
    <div className="space-y-4">
      {/* Sub-tabs: Style Presets vs Advanced Tone Adjustments */}
      <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-white/[0.04] border border-white/10">
        <button
          type="button"
          aria-pressed={subTab === 'presets'}
          onClick={() => setFilterSubTab('presets')}
          className={`min-h-[36px] rounded-lg text-xs font-medium transition-colors cursor-pointer ${
            subTab === 'presets'
              ? 'bg-white/16 text-white'
              : 'text-[#B4B8C2] hover:text-white'
          }`}
        >
          {COPY.filter.tabPresets}
        </button>
        <button
          type="button"
          aria-pressed={subTab === 'adjust'}
          onClick={() => setFilterSubTab('adjust')}
          className={`min-h-[36px] rounded-lg text-xs font-medium transition-colors cursor-pointer ${
            subTab === 'adjust'
              ? 'bg-white/16 text-white'
              : 'text-[#B4B8C2] hover:text-white'
          }`}
        >
          {COPY.filter.tabAdjust}
        </button>
      </div>

      {!photoSrc && (
        <p className="text-xs leading-relaxed text-[#B4B8C2]">{COPY.filter.noPhotoHint}</p>
      )}

      {subTab === 'presets' ? (
        <div className="space-y-4">
          {filter.filterId !== 'original' && photoSrc && (
            <section className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="filter-intensity-slider" className="text-[#B4B8C2]">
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
                      active ? 'glass-capsule-active text-white' : 'text-[#B4B8C2]'
                    }`}
                  >
                    <div className="w-full aspect-square rounded-lg overflow-hidden bg-[#16181F] relative">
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
        </div>
      ) : (
        <div className="space-y-3.5">
          {ADJUSTMENT_SLIDERS.map((item) => {
            const val = adjustments[item.key];
            const formatted = val > 0 && item.min < 0 ? `+${val}` : `${val}`;
            return (
              <div key={item.key} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor={`adj-${item.key}`} className="text-[#B4B8C2]">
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
            className="w-full min-h-[40px] px-3 rounded-xl glass-capsule flex items-center justify-center gap-1.5 text-xs font-medium text-[#B4B8C2] hover:text-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>{COPY.filter.resetAdjustments}</span>
          </button>
        </div>
      )}
    </div>
  );
}
