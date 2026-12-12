import { Eye, SlidersHorizontal } from 'lucide-react';
import { COPY } from '../../constants/copy.zh-TW';
import { countModifiedParams } from '../../features/adjustment';
import { FILTER_REGISTRY } from '../../registries/filters';
import { useEditorStore } from '../../store/useEditorStore';

interface FilterPanelProps {
  compact?: boolean;
  onOpenAdjustmentMode?: () => void;
}

export function FilterPanel({
  compact = false,
  onOpenAdjustmentMode,
}: FilterPanelProps) {
  const filter = useEditorStore((s) => s.doc.filter);
  const adjustments = useEditorStore((s) => s.doc.adjustments);
  const photoSrc = useEditorStore((s) => s.doc.photoSrc);
  const comparingOriginal = useEditorStore((s) => s.comparingOriginal);
  const setFilter = useEditorStore((s) => s.setFilter);
  const setComparingOriginal = useEditorStore((s) => s.setComparingOriginal);

  const modifiedAdjustmentCount = countModifiedParams(adjustments);
  const hasAnyGrade = filter.filterId !== 'original' || modifiedAdjustmentCount > 0;

  return (
    <div className={compact ? 'space-y-2.5' : 'space-y-4'}>
      {/* Header row + Press-and-Hold Compare Original */}
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[13px] font-semibold text-[#F4F5F7]">
          {COPY.filter.presetsTitle}
        </h3>

        {photoSrc && hasAnyGrade && (
          <button
            type="button"
            aria-label={COPY.filter.compareOriginal}
            title={COPY.filter.compareOriginal}
            onPointerDown={() => setComparingOriginal(true)}
            onPointerUp={() => setComparingOriginal(false)}
            onPointerLeave={() => setComparingOriginal(false)}
            onPointerCancel={() => setComparingOriginal(false)}
            className={`shrink-0 min-h-[34px] px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-medium cursor-pointer select-none glass-capsule ${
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
      )}

      {/* Clean shortcut into full-screen 15-parameter Adjustment Mode (replaces legacy 6 sliders) */}
      {onOpenAdjustmentMode && (
        <div className="pt-2 border-t border-white/10">
          <button
            type="button"
            disabled={!photoSrc}
            onClick={onOpenAdjustmentMode}
            className="w-full min-h-[40px] px-3 rounded-xl glass-capsule flex items-center justify-between gap-2 text-xs font-medium text-[#F4F5F7] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>調整參數</span>
            </span>
            <span className="font-numeric text-[11px] text-[#A6ABB8]">
              {modifiedAdjustmentCount > 0 ? `已調 ${modifiedAdjustmentCount} 項` : '15 項'}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
