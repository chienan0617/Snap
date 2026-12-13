import type { JSX } from 'react';
import { Eye, RotateCcw } from 'lucide-react';
import { FILTER_REGISTRY } from '../../../../registries/filters';
import { useVideoStore } from '../../store/useVideoStore';

export function FilterToolPanel(): JSX.Element {
  const clips = useVideoStore((s) => s.payload.clips);
  const styleFilterId = useVideoStore((s) => s.payload.styleFilterId);
  const styleFilterIntensity = useVideoStore((s) => s.payload.styleFilterIntensity);
  const comparingOriginal = useVideoStore((s) => s.comparingOriginal);

  const setStyleFilter = useVideoStore((s) => s.setStyleFilter);
  const setComparingOriginal = useVideoStore((s) => s.setComparingOriginal);

  const previewThumb = clips[0]?.thumbnails[0] ?? null;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#F4F5F7]">電影風格濾鏡</span>
        <div className="flex items-center gap-1.5">
          {styleFilterId && (
            <button
              type="button"
              aria-label="長按對比原片"
              onPointerDown={() => setComparingOriginal(true)}
              onPointerUp={() => setComparingOriginal(false)}
              onPointerLeave={() => setComparingOriginal(false)}
              onPointerCancel={() => setComparingOriginal(false)}
              className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 select-none glass-capsule cursor-pointer ${
                comparingOriginal ? 'glass-capsule-active text-white' : 'text-[#F4F5F7]'
              }`}
            >
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
              <span>對比原片</span>
            </button>
          )}
          {styleFilterId && (
            <button
              type="button"
              aria-label="重設為原圖"
              onClick={() => setStyleFilter('original', 100)}
              className="w-8 h-8 rounded-lg glass-capsule flex items-center justify-center text-[#C5C9D4] hover:text-white cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {styleFilterId && (
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[#C5C9D4]">濾鏡強度</span>
            <span className="font-numeric text-[#F4F5F7]">{styleFilterIntensity}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={styleFilterIntensity}
            aria-label="風格濾鏡強度"
            onChange={(e) => setStyleFilter(styleFilterId, Number(e.target.value))}
            className="obsidian-slider"
          />
        </div>
      )}

      {clips.length === 0 && (
        <p className="text-xs text-[#A6ABB8] leading-relaxed">
          匯入影片後即可套用 9 款 CA Studio 風格濾鏡，並自由微調套用強度。
        </p>
      )}

      <div className="grid grid-cols-3 gap-2">
        {FILTER_REGISTRY.map((preset) => {
          const active =
            (preset.id === 'original' && styleFilterId === null) ||
            styleFilterId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              disabled={clips.length === 0 && preset.id !== 'original'}
              aria-pressed={active}
              onClick={() =>
                setStyleFilter(
                  preset.id,
                  preset.id === 'original' ? 100 : styleFilterIntensity || 100,
                )
              }
              className={`rounded-xl p-1.5 flex flex-col items-center gap-1.5 border transition-colors cursor-pointer disabled:opacity-40 ${
                active
                  ? 'bg-white/20 border-white/40 text-white'
                  : 'bg-[#161922] border-white/10 text-[#C5C9D4] hover:text-white'
              }`}
            >
              <div className="w-full aspect-square rounded-lg overflow-hidden bg-[#101218] relative">
                {previewThumb ? (
                  <img
                    src={previewThumb}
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
                <span className="absolute bottom-1 right-1 px-1 py-0.2 rounded bg-black/65 font-numeric text-[9px] text-[#F4F5F7]">
                  {preset.shortTag}
                </span>
              </div>
              <span className="text-[11px] font-medium leading-tight truncate max-w-full">
                {preset.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
