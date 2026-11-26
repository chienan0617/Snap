import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Copy,
  Crosshair,
  Pencil,
  Pipette,
  Plus,
  Trash2,
} from 'lucide-react';
import { COPY } from '../../constants/copy.zh-TW';
import { FONT_REGISTRY } from '../../registries/fonts';
import { STUDIO_CLASSIC_SWATCHES, useEditorStore } from '../../store/useEditorStore';
import type { TextAlign, TextStyleVariant } from '../../types/editor';
import { StudioColorTrigger } from '../ui/StudioColorPicker';

const TEXT_STYLES: readonly { id: TextStyleVariant; label: string }[] = [
  { id: 'plain', label: COPY.text.styles.plain },
  { id: 'solid', label: COPY.text.styles.solid },
  { id: 'glass', label: COPY.text.styles.glass },
  { id: 'neon', label: COPY.text.styles.neon },
];

const TEXT_ALIGNS: readonly { id: TextAlign; label: string; Icon: typeof AlignLeft }[] = [
  { id: 'left', label: '靠左對齊', Icon: AlignLeft },
  { id: 'center', label: '置中對齊', Icon: AlignCenter },
  { id: 'right', label: '靠右對齊', Icon: AlignRight },
];

export function TextInspectorPanel() {
  const textLayers = useEditorStore((s) => s.doc.textLayers);
  const palette = useEditorStore((s) => s.doc.palette);
  const selectedTextId = useEditorStore((s) => s.selectedTextId);
  const eyedropperTarget = useEditorStore((s) => s.eyedropperTarget);

  const addTextLayer = useEditorStore((s) => s.addTextLayer);
  const updateTextLayer = useEditorStore((s) => s.updateTextLayer);
  const deleteTextLayer = useEditorStore((s) => s.deleteTextLayer);
  const duplicateTextLayer = useEditorStore((s) => s.duplicateTextLayer);
  const centerTextLayer = useEditorStore((s) => s.centerTextLayer);
  const setSelectedTextId = useEditorStore((s) => s.setSelectedTextId);
  const setEditingTextId = useEditorStore((s) => s.setEditingTextId);
  const setEyedropperTarget = useEditorStore((s) => s.setEyedropperTarget);

  const activeLayer = textLayers.find((l) => l.id === selectedTextId) ?? null;

  return (
    <div className="space-y-5">
      <button
        type="button"
        onClick={() => addTextLayer('輸入文字')}
        className="w-full min-h-[44px] px-4 rounded-full btn-primary-ivory text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
      >
        <Plus className="w-4 h-4 shrink-0" strokeWidth={2} aria-hidden="true" />
        <span>{COPY.text.addText}</span>
      </button>

      {textLayers.length > 0 && (
        <section aria-labelledby="text-layers-heading" className="space-y-2">
          <h3 id="text-layers-heading" className="text-xs font-medium text-[#B4B8C2]">
            {COPY.text.layersTitle}
          </h3>
          <div className="flex flex-wrap gap-2">
            {textLayers.map((layer) => {
              const selected = layer.id === selectedTextId;
              const preview = layer.text.replace(/\s+/g, ' ').trim().slice(0, 12) || '空白文字';
              return (
                <button
                  key={layer.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setSelectedTextId(layer.id)}
                  className={`min-h-[36px] max-w-full px-3 rounded-full text-xs truncate cursor-pointer glass-capsule ${
                    selected ? 'glass-capsule-active text-white' : 'text-[#B4B8C2]'
                  }`}
                >
                  {preview}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {!activeLayer ? (
        <p className="text-xs leading-relaxed text-[#A6ABB8]">{COPY.text.emptySelection}</p>
      ) : (
        <div className="space-y-5">
          {/* Quick layer actions */}
          <div className="grid grid-cols-4 gap-2">
            <button
              type="button"
              onClick={() => setEditingTextId(activeLayer.id)}
              title={COPY.text.editText}
              aria-label={COPY.text.editText}
              className="min-h-[44px] rounded-xl flex items-center justify-center text-[#F4F5F7] cursor-pointer glass-capsule"
            >
              <Pencil className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => centerTextLayer(activeLayer.id)}
              title={COPY.text.centerText}
              aria-label={COPY.text.centerText}
              className="min-h-[44px] rounded-xl flex items-center justify-center text-[#B4B8C2] cursor-pointer glass-capsule"
            >
              <Crosshair className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => duplicateTextLayer(activeLayer.id)}
              title={COPY.text.duplicateText}
              aria-label={COPY.text.duplicateText}
              className="min-h-[44px] rounded-xl flex items-center justify-center text-[#B4B8C2] cursor-pointer glass-capsule"
            >
              <Copy className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => deleteTextLayer(activeLayer.id)}
              title={COPY.text.deleteText}
              aria-label={COPY.text.deleteText}
              className="min-h-[44px] rounded-xl flex items-center justify-center text-[#EF4444] hover:bg-red-500/15 cursor-pointer glass-capsule"
            >
              <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>

          {/* Font family (16 curated presets in compact 2-column grid) */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="block text-[13px] font-semibold text-[#F4F5F7]">
                {COPY.text.fontTitle}
              </span>
              <span className="font-numeric text-[11px] text-[#A6ABB8]">
                {FONT_REGISTRY.length} 種
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 max-h-[220px] overflow-y-auto studio-scroll pr-1">
              {FONT_REGISTRY.map((font) => {
                const active = activeLayer.fontId === font.id;
                return (
                  <button
                    key={font.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updateTextLayer(activeLayer.id, { fontId: font.id })}
                    className={`min-h-[40px] px-2.5 py-1.5 rounded-xl flex flex-col items-start justify-center cursor-pointer glass-capsule ${
                      active ? 'glass-capsule-active text-white' : 'text-[#C5C9D4]'
                    }`}
                  >
                    <span
                      style={{ fontFamily: font.fontFamily, fontWeight: font.fontWeight }}
                      className="text-xs text-[#F4F5F7] truncate max-w-full leading-tight"
                    >
                      {font.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 4 IG Classic Text Styles */}
          <section className="space-y-2">
            <span className="block text-[13px] font-semibold text-[#F4F5F7]">
              {COPY.text.styleTitle}
            </span>
            <div className="grid grid-cols-2 gap-2">
              {TEXT_STYLES.map((st) => {
                const active = activeLayer.styleVariant === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updateTextLayer(activeLayer.id, { styleVariant: st.id })}
                    className={`min-h-[42px] px-3 rounded-xl text-xs font-medium cursor-pointer glass-capsule ${
                      active ? 'glass-capsule-active text-white' : 'text-[#B4B8C2]'
                    }`}
                  >
                    {st.label}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Alignment + Typography Metrics */}
          <section className="space-y-3">
            <span className="block text-[13px] font-semibold text-[#F4F5F7]">
              {COPY.text.alignTitle}
            </span>
            <div className="grid grid-cols-3 gap-2">
              {TEXT_ALIGNS.map(({ id, label, Icon }) => {
                const active = activeLayer.align === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-label={label}
                    aria-pressed={active}
                    onClick={() => updateTextLayer(activeLayer.id, { align: id })}
                    className={`min-h-[42px] rounded-xl flex items-center justify-center cursor-pointer glass-capsule ${
                      active ? 'glass-capsule-active text-white' : 'text-[#B4B8C2]'
                    }`}
                  >
                    <Icon className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                );
              })}
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="text-size-slider" className="text-[#B4B8C2]">
                  {COPY.text.fontSize}
                </label>
                <span className="font-numeric text-[#F4F5F7]">{activeLayer.fontSize}px</span>
              </div>
              <input
                id="text-size-slider"
                type="range"
                min={24}
                max={160}
                step={2}
                value={activeLayer.fontSize}
                onChange={(e) =>
                  updateTextLayer(activeLayer.id, { fontSize: Number(e.target.value) })
                }
                className="obsidian-slider"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="text-spacing-slider" className="text-[#B4B8C2]">
                  {COPY.text.letterSpacing}
                </label>
                <span className="font-numeric text-[#F4F5F7]">{activeLayer.letterSpacing}</span>
              </div>
              <input
                id="text-spacing-slider"
                type="range"
                min={-40}
                max={200}
                step={5}
                value={activeLayer.letterSpacing}
                onChange={(e) =>
                  updateTextLayer(activeLayer.id, { letterSpacing: Number(e.target.value) })
                }
                className="obsidian-slider"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="text-lineheight-slider" className="text-[#B4B8C2]">
                  {COPY.text.lineHeight}
                </label>
                <span className="font-numeric text-[#F4F5F7]">
                  {activeLayer.lineHeight.toFixed(2)}
                </span>
              </div>
              <input
                id="text-lineheight-slider"
                type="range"
                min={1}
                max={1.9}
                step={0.05}
                value={activeLayer.lineHeight}
                onChange={(e) =>
                  updateTextLayer(activeLayer.id, { lineHeight: Number(e.target.value) })
                }
                className="obsidian-slider"
              />
            </div>
          </section>

          {/* Colors + Photo-extracted swatches + Eyedropper */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-semibold text-[#F4F5F7]">
                {COPY.text.colorTitle}
              </span>
              <button
                type="button"
                aria-pressed={eyedropperTarget === 'text-color'}
                onClick={() =>
                  setEyedropperTarget(eyedropperTarget === 'text-color' ? null : 'text-color')
                }
                className={`min-h-[36px] px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-medium cursor-pointer glass-capsule ${
                  eyedropperTarget === 'text-color'
                    ? 'glass-capsule-active text-white'
                    : 'text-[#B4B8C2]'
                }`}
              >
                <Pipette className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>{COPY.background.eyedropper}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <StudioColorTrigger
                value={activeLayer.color}
                title="自訂文字顏色"
                ariaLabel="自訂文字顏色"
                sizeClass="w-8 h-8"
                onChange={(hex) => updateTextLayer(activeLayer.id, { color: hex })}
                onRequestEyedropper={() => setEyedropperTarget('text-color')}
              />
              {palette.swatches.map((hex) => {
                const selected = activeLayer.color.toUpperCase() === hex.toUpperCase();
                return (
                  <button
                    key={`tx-ext-${hex}`}
                    type="button"
                    aria-label={`設定文字色彩 ${hex}`}
                    aria-pressed={selected}
                    onClick={() => updateTextLayer(activeLayer.id, { color: hex })}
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
                const selected = activeLayer.color.toUpperCase() === hex.toUpperCase();
                return (
                  <button
                    key={`tx-cls-${hex}`}
                    type="button"
                    aria-label={`設定經典文字色彩 ${hex}`}
                    aria-pressed={selected}
                    onClick={() => updateTextLayer(activeLayer.id, { color: hex })}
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
          </section>
        </div>
      )}
    </div>
  );
}
