import { COPY } from '../../constants/copy.zh-TW';
import { FILTER_REGISTRY } from '../../registries/filters';
import { useEditorStore } from '../../store/useEditorStore';

export function FilterPanel() {
  const filter = useEditorStore((s) => s.doc.filter);
  const photoSrc = useEditorStore((s) => s.doc.photoSrc);
  const setFilter = useEditorStore((s) => s.setFilter);

  return (
    <div className="space-y-5">
      {!photoSrc && (
        <p className="text-xs leading-relaxed text-[#B4B8C2]">{COPY.filter.noPhotoHint}</p>
      )}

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
                        background:
                          'linear-gradient(145deg, #2C3340 0%, #151820 100%)',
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
  );
}
