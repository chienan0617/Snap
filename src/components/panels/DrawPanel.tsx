import { Eraser, Highlighter, PenTool, Pipette, Sparkles, Trash2, Undo2 } from 'lucide-react';
import { COPY } from '../../constants/copy.zh-TW';
import { STUDIO_CLASSIC_SWATCHES, useEditorStore } from '../../store/useEditorStore';
import type { BrushMode } from '../../types/editor';

const BRUSH_MODES: readonly {
  id: BrushMode;
  label: string;
  Icon: typeof PenTool;
}[] = [
  { id: 'marker', label: COPY.draw.modes.marker, Icon: PenTool },
  { id: 'highlighter', label: COPY.draw.modes.highlighter, Icon: Highlighter },
  { id: 'neon', label: COPY.draw.modes.neon, Icon: Sparkles },
  { id: 'eraser', label: COPY.draw.modes.eraser, Icon: Eraser },
];

export function DrawPanel() {
  const brushSettings = useEditorStore((s) => s.brushSettings);
  const strokeCount = useEditorStore((s) => s.doc.brushStrokes.length);
  const palette = useEditorStore((s) => s.doc.palette);
  const eyedropperTarget = useEditorStore((s) => s.eyedropperTarget);

  const setBrushSettings = useEditorStore((s) => s.setBrushSettings);
  const undoLastStroke = useEditorStore((s) => s.undoLastStroke);
  const clearBrushStrokes = useEditorStore((s) => s.clearBrushStrokes);
  const setEyedropperTarget = useEditorStore((s) => s.setEyedropperTarget);
  const showToast = useEditorStore((s) => s.showToast);

  return (
    <div className="space-y-5">
      <section aria-labelledby="brush-mode-heading">
        <h3 id="brush-mode-heading" className="text-[13px] font-semibold text-[#F4F5F7] mb-2.5">
          {COPY.draw.modeTitle}
        </h3>
        <div className="grid grid-cols-2 gap-2">
          {BRUSH_MODES.map(({ id, label, Icon }) => {
            const active = brushSettings.mode === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                onClick={() => setBrushSettings({ mode: id })}
                className={`min-h-[44px] px-3 rounded-xl flex items-center justify-center gap-2 text-xs font-medium cursor-pointer glass-capsule ${
                  active ? 'glass-capsule-active text-white' : 'text-[#B4B8C2]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
        {brushSettings.mode === 'eraser' && (
          <p className="mt-2 text-[11px] leading-relaxed text-[#A6ABB8]">{COPY.draw.eraserHint}</p>
        )}
      </section>

      <section className="space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <label htmlFor="brush-size-slider" className="text-[#B4B8C2]">
            {COPY.draw.sizeLabel}
          </label>
          <span className="font-numeric text-[#F4F5F7]">{brushSettings.size}px</span>
        </div>
        <input
          id="brush-size-slider"
          type="range"
          min={4}
          max={48}
          step={1}
          value={brushSettings.size}
          onChange={(e) => setBrushSettings({ size: Number(e.target.value) })}
          className="obsidian-slider"
        />
      </section>

      {brushSettings.mode !== 'eraser' && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-semibold text-[#F4F5F7]">
              {COPY.draw.colorTitle}
            </span>
            <button
              type="button"
              aria-pressed={eyedropperTarget === 'draw-color'}
              onClick={() =>
                setEyedropperTarget(eyedropperTarget === 'draw-color' ? null : 'draw-color')
              }
              className={`min-h-[36px] px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-medium cursor-pointer glass-capsule ${
                eyedropperTarget === 'draw-color'
                  ? 'glass-capsule-active text-white'
                  : 'text-[#B4B8C2]'
              }`}
            >
              <Pipette className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>{COPY.background.eyedropper}</span>
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {palette.swatches.map((hex) => {
              const selected = brushSettings.color.toUpperCase() === hex.toUpperCase();
              return (
                <button
                  key={`br-ext-${hex}`}
                  type="button"
                  aria-label={`設定筆刷色彩 ${hex}`}
                  aria-pressed={selected}
                  onClick={() => setBrushSettings({ color: hex })}
                  style={{ backgroundColor: hex }}
                  className={`w-8 h-8 rounded-full border transition-transform cursor-pointer ${
                    selected
                      ? 'border-white ring-2 ring-white/50 scale-110'
                      : 'border-white/25 hover:scale-105'
                  }`}
                />
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {STUDIO_CLASSIC_SWATCHES.map((hex) => {
              const selected = brushSettings.color.toUpperCase() === hex.toUpperCase();
              return (
                <button
                  key={`br-cls-${hex}`}
                  type="button"
                  aria-label={`設定經典筆刷色彩 ${hex}`}
                  aria-pressed={selected}
                  onClick={() => setBrushSettings({ color: hex })}
                  style={{ backgroundColor: hex }}
                  className={`w-8 h-8 rounded-full border transition-transform cursor-pointer ${
                    selected
                      ? 'border-white ring-2 ring-white/50 scale-110'
                      : 'border-white/25 hover:scale-105'
                  }`}
                />
              );
            })}
            <label className="w-8 h-8 rounded-full border border-white/30 overflow-hidden cursor-pointer flex items-center justify-center bg-white/10">
              <input
                type="color"
                aria-label="自訂筆刷顏色"
                value={brushSettings.color}
                onChange={(e) => setBrushSettings({ color: e.target.value.toUpperCase() })}
                className="w-10 h-10 cursor-pointer border-0 bg-transparent"
              />
            </label>
          </div>
        </section>
      )}

      <div className="h-px bg-white/10" />

      <section className="space-y-2.5">
        <div className="flex items-center justify-between text-xs text-[#B4B8C2]">
          <span>{COPY.draw.strokeCount}</span>
          <span className="font-numeric text-[#F4F5F7]">{strokeCount}</span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={strokeCount === 0}
            onClick={undoLastStroke}
            className="min-h-[42px] px-3 rounded-xl glass-capsule flex items-center justify-center gap-1.5 text-xs font-medium text-[#F4F5F7] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>{COPY.draw.undoStroke}</span>
          </button>
          <button
            type="button"
            disabled={strokeCount === 0}
            onClick={() => {
              clearBrushStrokes();
              showToast(COPY.toasts.strokesCleared);
            }}
            className="min-h-[42px] px-3 rounded-xl glass-capsule flex items-center justify-center gap-1.5 text-xs font-medium text-[#EF4444] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>{COPY.draw.clearAll}</span>
          </button>
        </div>
      </section>
    </div>
  );
}
