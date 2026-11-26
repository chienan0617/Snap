import { Pipette } from 'lucide-react';
import { COPY } from '../../constants/copy.zh-TW';
import { STUDIO_CLASSIC_SWATCHES, useEditorStore } from '../../store/useEditorStore';
import type { BackgroundMode } from '../../types/editor';

const BG_MODES: readonly { id: BackgroundMode; label: string }[] = [
  { id: 'smart-gradient', label: COPY.background.smartGradient },
  { id: 'solid', label: COPY.background.solid },
  { id: 'custom-gradient', label: COPY.background.customGradient },
  { id: 'blur', label: COPY.background.blur },
];

export function BackgroundPanel() {
  const background = useEditorStore((s) => s.doc.background);
  const palette = useEditorStore((s) => s.doc.palette);
  const hasPhoto = useEditorStore((s) => Boolean(s.doc.photoSrc));
  const eyedropperTarget = useEditorStore((s) => s.eyedropperTarget);
  const setBackground = useEditorStore((s) => s.setBackground);
  const setBackgroundMode = useEditorStore((s) => s.setBackgroundMode);
  const setEyedropperTarget = useEditorStore((s) => s.setEyedropperTarget);

  const toggleEyedropper = (target: 'background-solid' | 'gradient-start' | 'gradient-end') => {
    setEyedropperTarget(eyedropperTarget === target ? null : target);
  };

  const applySwatch = (hex: string) => {
    if (background.mode === 'custom-gradient' || background.mode === 'smart-gradient') {
      setBackground({ mode: 'custom-gradient', gradientStart: hex });
    } else {
      setBackground({ mode: 'solid', solidColor: hex });
    }
  };

  return (
    <div className="space-y-5">
      <section aria-labelledby="bg-mode-heading">
        <h3 id="bg-mode-heading" className="text-[13px] font-semibold text-[#F4F5F7] mb-2.5">
          {COPY.background.modeTitle}
        </h3>
        <div className="grid grid-cols-2 gap-2">
          {BG_MODES.map((item) => {
            const active = background.mode === item.id;
            const disabled = item.id === 'blur' && !hasPhoto;
            return (
              <button
                key={item.id}
                type="button"
                disabled={disabled}
                aria-pressed={active}
                onClick={() => setBackgroundMode(item.id)}
                className={`min-h-[44px] px-3 rounded-xl text-xs font-medium cursor-pointer glass-capsule disabled:opacity-40 disabled:cursor-not-allowed ${
                  active ? 'glass-capsule-active text-white' : 'text-[#B4B8C2]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
        {!hasPhoto && (
          <p className="mt-2 text-[11px] text-[#A6ABB8]">{COPY.background.blurNeedsPhoto}</p>
        )}
      </section>

      {background.mode === 'blur' && hasPhoto && (
        <section className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="bg-blur-slider" className="text-[#B4B8C2]">
              {COPY.background.blurStrength}
            </label>
            <span className="font-numeric text-[#F4F5F7]">{background.blurAmount}%</span>
          </div>
          <input
            id="bg-blur-slider"
            type="range"
            min={10}
            max={100}
            step={2}
            value={background.blurAmount}
            onChange={(e) => setBackground({ blurAmount: Number(e.target.value) })}
            className="obsidian-slider"
          />
        </section>
      )}

      {(background.mode === 'smart-gradient' || background.mode === 'custom-gradient') && (
        <section className="space-y-3.5">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1.5">
              <span className="block text-[11px] text-[#B4B8C2]">
                {COPY.background.gradientStart}
              </span>
              <div className="flex items-center gap-1.5">
                <label className="flex-1 min-h-[40px] px-2.5 rounded-xl glass-capsule flex items-center gap-2 cursor-pointer">
                  <input
                    type="color"
                    aria-label={COPY.background.gradientStart}
                    value={background.gradientStart}
                    onChange={(e) =>
                      setBackground({
                        mode: 'custom-gradient',
                        gradientStart: e.target.value.toUpperCase(),
                      })
                    }
                    className="w-5 h-5 rounded-full bg-transparent border-0 cursor-pointer"
                  />
                  <span className="font-numeric text-[11px] text-[#F4F5F7]">
                    {background.gradientStart}
                  </span>
                </label>
                <button
                  type="button"
                  aria-label={`${COPY.background.eyedropper}（${COPY.background.gradientStart}）`}
                  aria-pressed={eyedropperTarget === 'gradient-start'}
                  onClick={() => toggleEyedropper('gradient-start')}
                  className={`w-10 h-10 rounded-xl flex items-center justify-center cursor-pointer glass-capsule ${
                    eyedropperTarget === 'gradient-start'
                      ? 'glass-capsule-active text-white'
                      : 'text-[#B4B8C2]'
                  }`}
                >
                  <Pipette className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block text-[11px] text-[#B4B8C2]">
                {COPY.background.gradientEnd}
              </span>
              <div className="flex items-center gap-1.5">
                <label className="flex-1 min-h-[40px] px-2.5 rounded-xl glass-capsule flex items-center gap-2 cursor-pointer">
                  <input
                    type="color"
                    aria-label={COPY.background.gradientEnd}
                    value={background.gradientEnd}
                    onChange={(e) =>
                      setBackground({
                        mode: 'custom-gradient',
                        gradientEnd: e.target.value.toUpperCase(),
                      })
                    }
                    className="w-5 h-5 rounded-full bg-transparent border-0 cursor-pointer"
                  />
                  <span className="font-numeric text-[11px] text-[#F4F5F7]">
                    {background.gradientEnd}
                  </span>
                </label>
                <button
                  type="button"
                  aria-label={`${COPY.background.eyedropper}（${COPY.background.gradientEnd}）`}
                  aria-pressed={eyedropperTarget === 'gradient-end'}
                  onClick={() => toggleEyedropper('gradient-end')}
                  className={`w-10 h-10 rounded-xl flex items-center justify-center cursor-pointer glass-capsule ${
                    eyedropperTarget === 'gradient-end'
                      ? 'glass-capsule-active text-white'
                      : 'text-[#B4B8C2]'
                  }`}
                >
                  <Pipette className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="bg-angle-slider" className="text-[#B4B8C2]">
                {COPY.background.gradientAngle}
              </label>
              <span className="font-numeric text-[#F4F5F7]">{background.gradientAngle}°</span>
            </div>
            <input
              id="bg-angle-slider"
              type="range"
              min={0}
              max={360}
              step={5}
              value={background.gradientAngle}
              onChange={(e) => setBackground({ gradientAngle: Number(e.target.value) })}
              className="obsidian-slider"
            />
          </div>
        </section>
      )}

      {background.mode === 'solid' && (
        <section className="space-y-2">
          <div className="flex items-center gap-2">
            <label className="flex-1 min-h-[44px] px-3 rounded-xl glass-capsule flex items-center gap-2.5 cursor-pointer">
              <input
                type="color"
                aria-label={COPY.background.solid}
                value={background.solidColor}
                onChange={(e) => setBackground({ solidColor: e.target.value.toUpperCase() })}
                className="w-6 h-6 rounded-full bg-transparent border-0 cursor-pointer"
              />
              <span className="font-numeric text-xs text-[#F4F5F7]">{background.solidColor}</span>
            </label>
            <button
              type="button"
              aria-label={COPY.background.eyedropper}
              aria-pressed={eyedropperTarget === 'background-solid'}
              onClick={() => toggleEyedropper('background-solid')}
              className={`min-h-[44px] px-3 rounded-xl flex items-center gap-1.5 text-xs font-medium cursor-pointer glass-capsule ${
                eyedropperTarget === 'background-solid'
                  ? 'glass-capsule-active text-white'
                  : 'text-[#B4B8C2]'
              }`}
            >
              <Pipette className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              <span>{COPY.background.eyedropper}</span>
            </button>
          </div>
        </section>
      )}

      {background.mode !== 'blur' && (
        <>
          <div className="h-px bg-white/10" />
          <section className="space-y-2.5">
            <span className="block text-xs font-medium text-[#B4B8C2]">
              {COPY.background.extractedSwatches}
            </span>
            <div className="flex flex-wrap gap-2">
              {palette.swatches.map((hex) => (
                <button
                  key={`ext-${hex}`}
                  type="button"
                  aria-label={`套用色票 ${hex}`}
                  onClick={() => applySwatch(hex)}
                  style={{ backgroundColor: hex }}
                  className="w-9 h-9 rounded-full border border-white/25 hover:scale-105 transition-transform cursor-pointer"
                />
              ))}
            </div>
          </section>

          <section className="space-y-2.5">
            <span className="block text-xs font-medium text-[#B4B8C2]">
              {COPY.background.studioSwatches}
            </span>
            <div className="flex flex-wrap gap-2">
              {STUDIO_CLASSIC_SWATCHES.map((hex) => (
                <button
                  key={`cls-${hex}`}
                  type="button"
                  aria-label={`套用經典色票 ${hex}`}
                  onClick={() => applySwatch(hex)}
                  style={{ backgroundColor: hex }}
                  className="w-9 h-9 rounded-full border border-white/25 hover:scale-105 transition-transform cursor-pointer"
                />
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
