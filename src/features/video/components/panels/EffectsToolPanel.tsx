import { useState, type JSX } from 'react';
import { Copy, Trash2, Wand2 } from 'lucide-react';
import { formatTimecodeMs } from '../../engine/timelineMath';
import {
  VIDEO_EFFECT_CATEGORIES,
  VIDEO_EFFECT_REGISTRY,
} from '../../engine/videoEffectsRenderer';
import { useVideoStore } from '../../store/useVideoStore';
import type { VideoEffectCategory, VideoEffectId } from '../../types/video.types';

function makeEffectId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `fx_${crypto.randomUUID()}`;
  }
  return `fx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function EffectsToolPanel(): JSX.Element {
  const [category, setCategory] = useState<'all' | VideoEffectCategory>('all');

  const clips = useVideoStore((s) => s.payload.clips);
  const effects = useVideoStore((s) => s.payload.effects);
  const currentTimeMs = useVideoStore((s) => s.currentTimeMs);
  const totalDurationMs = useVideoStore((s) => s.totalDurationMs);
  const selectedItem = useVideoStore((s) => s.selectedItem);

  const addEffectClip = useVideoStore((s) => s.addEffectClip);
  const updateEffectClip = useVideoStore((s) => s.updateEffectClip);
  const duplicateEffectClip = useVideoStore((s) => s.duplicateEffectClip);
  const removeEffectClip = useVideoStore((s) => s.removeEffectClip);
  const setSelectedItem = useVideoStore((s) => s.setSelectedItem);
  const showToast = useVideoStore((s) => s.showToast);

  const selectedEffect =
    selectedItem?.kind === 'effect'
      ? (effects.find((fx) => fx.id === selectedItem.id) ?? null)
      : null;

  const filteredEffects =
    category === 'all'
      ? VIDEO_EFFECT_REGISTRY
      : VIDEO_EFFECT_REGISTRY.filter((item) => item.category === category);

  const handleAddEffect = (effectId: VideoEffectId) => {
    const def = VIDEO_EFFECT_REGISTRY.find((e) => e.id === effectId) ?? VIDEO_EFFECT_REGISTRY[0];
    const startMs = Math.min(currentTimeMs, Math.max(0, totalDurationMs - 300));
    const endMs = Math.min(Math.max(totalDurationMs, 3000), startMs + 2500);
    addEffectClip({
      id: makeEffectId(),
      effectId: def.id,
      label: def.label,
      startMs,
      endMs: Math.max(startMs + 300, endMs),
      intensity: def.defaultIntensity,
      speed: def.defaultSpeed,
    });
    showToast(`已於時間軸套用「${def.label}」特效`, 'success');
  };

  return (
    <div className="space-y-4">
      {/* Category Filter */}
      <div className="grid grid-cols-4 gap-1.5">
        {VIDEO_EFFECT_CATEGORIES.map((cat) => {
          const active = category === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              aria-pressed={active}
              onClick={() => setCategory(cat.id)}
              className={`min-h-[32px] rounded-full text-[11px] font-medium glass-capsule cursor-pointer ${
                active ? 'glass-capsule-active text-white' : 'text-[#C5C9D4]'
              }`}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {/* Effect Preset Grid */}
      <div className="grid grid-cols-3 gap-2">
        {filteredEffects.map((fx) => (
          <button
            key={fx.id}
            type="button"
            disabled={clips.length === 0}
            title={fx.description}
            onClick={() => handleAddEffect(fx.id)}
            className="rounded-xl px-2 py-2.5 bg-[#161922] border border-white/10 hover:border-white/35 text-center transition-colors disabled:opacity-40 cursor-pointer"
          >
            <span className="block font-numeric text-[10px] text-[#A6ABB8]">{fx.shortTag}</span>
            <span className="block mt-0.5 text-[11px] font-medium text-[#F4F5F7] truncate">
              {fx.label}
            </span>
          </button>
        ))}
      </div>

      {/* Applied Effect List */}
      <section className="pt-3 border-t border-white/10 space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-[#F4F5F7] inline-flex items-center gap-1.5">
            <Wand2 className="w-3.5 h-3.5 text-[#C5C9D4]" aria-hidden="true" />
            <span>已套用特效軌</span>
          </span>
          <span className="font-numeric text-[11px] text-[#A6ABB8]">{effects.length} 段</span>
        </div>

        {effects.length === 0 ? (
          <p className="text-xs text-[#A6ABB8] leading-relaxed">
            點擊上方特效即可加入至目前播放頭區段，可自由調整區間長度、強度與律動速度。
          </p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {effects.map((fx) => {
              const active = selectedEffect?.id === fx.id;
              return (
                <button
                  key={fx.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedItem({ kind: 'effect', id: fx.id })}
                  className={`min-h-[32px] px-2.5 rounded-full text-[11px] inline-flex items-center gap-1.5 cursor-pointer glass-capsule ${
                    active ? 'glass-capsule-active text-white' : 'text-[#C5C9D4]'
                  }`}
                >
                  <span>{fx.label}</span>
                  <span className="font-numeric text-[10px] opacity-75">
                    {formatTimecodeMs(fx.startMs, true)}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {selectedEffect && (
          <div className="rounded-xl bg-[#161922] border border-white/16 p-3 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#F4F5F7]">{selectedEffect.label}</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="複製此特效"
                  onClick={() => {
                    duplicateEffectClip(selectedEffect.id);
                    showToast('已複製特效區段', 'success');
                  }}
                  className="p-1.5 rounded-lg text-[#C5C9D4] hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="移除此特效"
                  onClick={() => {
                    removeEffectClip(selectedEffect.id);
                    showToast('已移除特效');
                  }}
                  className="p-1.5 rounded-lg text-[#FCA5A5] hover:bg-[#EF4444]/20 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#C5C9D4]">特效強度</span>
                <span className="font-numeric text-[#F4F5F7]">{selectedEffect.intensity}%</span>
              </div>
              <input
                type="range"
                min={5}
                max={100}
                step={1}
                value={selectedEffect.intensity}
                aria-label="特效強度"
                onChange={(e) =>
                  updateEffectClip(selectedEffect.id, { intensity: Number(e.target.value) })
                }
                className="obsidian-slider"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#C5C9D4]">動畫速率</span>
                <span className="font-numeric text-[#F4F5F7]">
                  {selectedEffect.speed.toFixed(2)}x
                </span>
              </div>
              <input
                type="range"
                min={0.25}
                max={3}
                step={0.05}
                value={selectedEffect.speed}
                aria-label="特效動畫速率"
                onChange={(e) =>
                  updateEffectClip(selectedEffect.id, { speed: Number(e.target.value) })
                }
                className="obsidian-slider"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="block text-[11px] text-[#C5C9D4]">開始 (秒)</span>
                <input
                  type="number"
                  min={0}
                  max={Math.max(0, totalDurationMs / 1000)}
                  step={0.1}
                  value={Number((selectedEffect.startMs / 1000).toFixed(1))}
                  onChange={(e) => {
                    const sec = Number(e.target.value);
                    if (Number.isFinite(sec)) {
                      updateEffectClip(selectedEffect.id, { startMs: Math.round(sec * 1000) });
                    }
                  }}
                  className="w-full h-9 px-2.5 rounded-lg bg-[#0E1015] border border-white/15 font-numeric text-xs text-[#F4F5F7]"
                />
              </label>
              <label className="space-y-1">
                <span className="block text-[11px] text-[#C5C9D4]">結束 (秒)</span>
                <input
                  type="number"
                  min={0.3}
                  max={Math.max(0.3, totalDurationMs / 1000)}
                  step={0.1}
                  value={Number((selectedEffect.endMs / 1000).toFixed(1))}
                  onChange={(e) => {
                    const sec = Number(e.target.value);
                    if (Number.isFinite(sec)) {
                      updateEffectClip(selectedEffect.id, { endMs: Math.round(sec * 1000) });
                    }
                  }}
                  className="w-full h-9 px-2.5 rounded-lg bg-[#0E1015] border border-white/15 font-numeric text-xs text-[#F4F5F7]"
                />
              </label>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
