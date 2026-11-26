import { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Check,
  Copy,
  Crosshair,
  Pipette,
  Plus,
  Trash2,
} from 'lucide-react';
import { COPY } from '../../constants/copy.zh-TW';
import { hexToRgb, isLightHexColor } from '../../engine/paletteExtractor';
import { FONT_REGISTRY, getFontDefinition } from '../../registries/fonts';
import { STUDIO_CLASSIC_SWATCHES, useEditorStore } from '../../store/useEditorStore';
import type { TextAlign, TextStyleVariant } from '../../types/editor';
import { StudioColorTrigger } from '../ui/StudioColorPicker';

interface ImeTextOverlayProps {
  isMobile: boolean;
}

const STYLE_CYCLE: readonly TextStyleVariant[] = ['plain', 'solid', 'glass', 'neon'];
const ALIGN_CYCLE: readonly TextAlign[] = ['center', 'left', 'right'];

/**
 * Unified Add Text + Edit Text studio overlay.
 * - Background: subtle dim with ZERO blur so the underlying photo stays crisp.
 * - Top bar: style, alignment, add new text, duplicate, center, delete, and Done.
 * - Left edge: bare container-less floating vertical font-size slider directly on the image.
 * - Bottom bar: strictly TWO rows — Fonts and Colors only.
 */
export function ImeTextOverlay({ isMobile }: ImeTextOverlayProps) {
  const editingTextId = useEditorStore((s) => s.editingTextId);
  const textLayers = useEditorStore((s) => s.doc.textLayers);
  const layer = useEditorStore(
    (s) => s.doc.textLayers.find((l) => l.id === s.editingTextId) ?? null,
  );
  const palette = useEditorStore((s) => s.doc.palette);

  const addTextLayer = useEditorStore((s) => s.addTextLayer);
  const updateTextLayer = useEditorStore((s) => s.updateTextLayer);
  const deleteTextLayer = useEditorStore((s) => s.deleteTextLayer);
  const duplicateTextLayer = useEditorStore((s) => s.duplicateTextLayer);
  const centerTextLayer = useEditorStore((s) => s.centerTextLayer);
  const setSelectedTextId = useEditorStore((s) => s.setSelectedTextId);
  const setEditingTextId = useEditorStore((s) => s.setEditingTextId);
  const setMobileSheetOpen = useEditorStore((s) => s.setMobileSheetOpen);
  const setEyedropperTarget = useEditorStore((s) => s.setEyedropperTarget);

  const [draftText, setDraftText] = useState('');
  const isComposingRef = useRef(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (layer) {
      setDraftText(layer.text === '輸入文字' ? '' : layer.text);
      const timer = window.setTimeout(() => {
        const el = textareaRef.current;
        if (el) {
          el.focus();
          const len = el.value.length;
          el.setSelectionRange(len, len);
        }
      }, 30);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [editingTextId]);

  if (!editingTextId || !layer) return null;

  const fontDef = getFontDefinition(layer.fontId);

  const commitCurrentDraft = () => {
    const trimmed = draftText.trim();
    if (!trimmed) {
      deleteTextLayer(layer.id);
      return false;
    }
    updateTextLayer(layer.id, { text: draftText });
    return true;
  };

  const commitAndClose = () => {
    commitCurrentDraft();
    setEditingTextId(null);
    setMobileSheetOpen(false);
  };

  const handleAddAnotherText = () => {
    commitCurrentDraft();
    addTextLayer('輸入文字');
  };

  const handleSwitchLayer = (targetId: string) => {
    if (targetId === layer.id) return;
    commitCurrentDraft();
    setSelectedTextId(targetId);
    setEditingTextId(targetId);
  };

  const handleDuplicate = () => {
    const textToKeep = draftText.trim() ? draftText : '輸入文字';
    updateTextLayer(layer.id, { text: textToKeep });
    const copyId = duplicateTextLayer(layer.id);
    if (copyId) {
      setEditingTextId(copyId);
    }
  };

  const handleDelete = () => {
    const remaining = textLayers.filter((l) => l.id !== layer.id);
    deleteTextLayer(layer.id);
    if (remaining.length > 0) {
      const next = remaining[remaining.length - 1];
      setSelectedTextId(next.id);
      setEditingTextId(null);
    } else {
      setEditingTextId(null);
    }
    setMobileSheetOpen(false);
  };

  const handleEyedropper = () => {
    const textToKeep = draftText.trim() ? draftText : '輸入文字';
    updateTextLayer(layer.id, { text: textToKeep });
    setSelectedTextId(layer.id);
    setEditingTextId(null);
    setMobileSheetOpen(false);
    setEyedropperTarget('text-color');
  };

  const handleTextChange = (nextVal: string) => {
    setDraftText(nextVal);
    if (!isComposingRef.current && nextVal.trim()) {
      updateTextLayer(layer.id, { text: nextVal });
    }
  };

  const cycleStyle = () => {
    const idx = STYLE_CYCLE.indexOf(layer.styleVariant);
    const next = STYLE_CYCLE[(idx + 1) % STYLE_CYCLE.length];
    updateTextLayer(layer.id, { styleVariant: next });
  };

  const cycleAlign = () => {
    const idx = ALIGN_CYCLE.indexOf(layer.align);
    const next = ALIGN_CYCLE[(idx + 1) % ALIGN_CYCLE.length];
    updateTextLayer(layer.id, { align: next });
  };

  const rgb = hexToRgb(layer.color);
  const previewStyle: React.CSSProperties = {
    fontFamily: fontDef.fontFamily,
    fontWeight: fontDef.fontWeight,
    fontSize: isMobile
      ? `${Math.max(20, Math.min(54, Math.round(layer.fontSize * 0.56)))}px`
      : `${Math.max(22, Math.min(60, Math.round(layer.fontSize * 0.62)))}px`,
    lineHeight: layer.lineHeight,
    letterSpacing: `${(layer.letterSpacing / 1000).toFixed(3)}em`,
    textAlign: layer.align,
    color:
      layer.styleVariant === 'solid'
        ? isLightHexColor(layer.color)
          ? '#0B0C10'
          : '#FFFFFF'
        : layer.styleVariant === 'glass'
          ? '#FFFFFF'
          : layer.color,
    backgroundColor:
      layer.styleVariant === 'solid'
        ? layer.color
        : layer.styleVariant === 'glass'
          ? `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${isLightHexColor(layer.color) ? 0.28 : 0.48})`
          : 'transparent',
    backdropFilter: layer.styleVariant === 'glass' ? 'blur(16px)' : undefined,
    border:
      layer.styleVariant === 'glass' ? '1px solid rgba(255, 255, 255, 0.36)' : '1px solid transparent',
    textShadow:
      layer.styleVariant === 'neon'
        ? `0 0 12px rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.9), 0 0 28px rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.65)`
        : layer.styleVariant === 'plain'
          ? '0 2px 12px rgba(0, 0, 0, 0.55)'
          : 'none',
    borderRadius: layer.styleVariant === 'solid' || layer.styleVariant === 'glass' ? '14px' : '0px',
    padding: layer.styleVariant === 'solid' || layer.styleVariant === 'glass' ? '10px 16px' : '6px 8px',
  };

  const AlignIcon =
    layer.align === 'left' ? AlignLeft : layer.align === 'right' ? AlignRight : AlignCenter;

  const swatches = Array.from(new Set([...palette.swatches, ...STUDIO_CLASSIC_SWATCHES])).slice(
    0,
    9,
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="文字編輯疊層"
      className="fixed inset-0 z-40 flex flex-col justify-between bg-[#0B0C10]/42 animate-overlay-in"
      onClick={commitAndClose}
    >
      {/* Top bar: Style, Align, Add Text, Duplicate, Center, Delete, and Done */}
      <div
        className="safe-top px-4 pt-3 pb-2 flex flex-col gap-2"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={cycleStyle}
              aria-label={`文字樣式：${COPY.text.styles[layer.styleVariant]}`}
              className="min-h-[40px] px-3 rounded-full glass-bar text-xs font-medium text-[#F4F5F7] shrink-0 cursor-pointer"
            >
              {COPY.text.styles[layer.styleVariant]}
            </button>
            <button
              type="button"
              aria-label="切換文字對齊"
              onClick={cycleAlign}
              className="w-10 h-10 rounded-full glass-bar flex items-center justify-center text-[#F4F5F7] shrink-0 cursor-pointer"
            >
              <AlignIcon className="w-[18px] h-[18px]" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={COPY.text.addText}
              title={COPY.text.addText}
              onClick={handleAddAnotherText}
              className="w-10 h-10 rounded-full glass-bar flex items-center justify-center text-[#F4F5F7] shrink-0 cursor-pointer"
            >
              <Plus className="w-[18px] h-[18px]" strokeWidth={1.9} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={COPY.text.duplicateText}
              title={COPY.text.duplicateText}
              onClick={handleDuplicate}
              className="w-10 h-10 rounded-full glass-bar flex items-center justify-center text-[#F4F5F7] shrink-0 cursor-pointer"
            >
              <Copy className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={COPY.text.centerText}
              title={COPY.text.centerText}
              onClick={() => centerTextLayer(layer.id)}
              className="hidden sm:flex w-10 h-10 rounded-full glass-bar items-center justify-center text-[#F4F5F7] shrink-0 cursor-pointer"
            >
              <Crosshair className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={COPY.text.deleteText}
              title={COPY.text.deleteText}
              onClick={handleDelete}
              className="w-10 h-10 rounded-full glass-bar flex items-center justify-center text-[#EF4444] shrink-0 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            onClick={commitAndClose}
            className="min-h-[40px] px-4 rounded-full btn-primary-ivory text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Check className="w-4 h-4" strokeWidth={2.2} aria-hidden="true" />
            <span>{COPY.text.doneEditing}</span>
          </button>
        </div>

        {/* Multi-layer quick switcher (only shown when >1 text layer exists) */}
        {textLayers.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
            {textLayers.map((item, idx) => {
              const active = item.id === layer.id;
              const label = item.text.replace(/\s+/g, ' ').trim().slice(0, 8) || `文字 ${idx + 1}`;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleSwitchLayer(item.id)}
                  className={`shrink-0 min-h-[30px] px-3 rounded-full glass-bar text-[11px] font-medium cursor-pointer ${
                    active ? 'glass-capsule-active text-white' : 'text-[#C5C9D4]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Center area: Bare container-less left vertical size slider + synchronized native IME textarea */}
      <div
        className="relative flex-1 flex items-center justify-center px-5 sm:px-20"
        onClick={commitAndClose}
      >
        {/* Bare left floating vertical font-size slider (no outer box/container) */}
        <div
          className="absolute left-3 sm:left-6 top-1/2 -translate-y-1/2 flex flex-col items-center gap-1.5 z-10"
          onClick={(e) => e.stopPropagation()}
        >
          <span className="font-numeric text-[11px] font-semibold text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
            {layer.fontSize}
          </span>
          <input
            type="range"
            aria-label={COPY.text.fontSize}
            min={24}
            max={160}
            step={2}
            value={layer.fontSize}
            onChange={(e) => updateTextLayer(layer.id, { fontSize: Number(e.target.value) })}
            className="vertical-glass-slider"
          />
        </div>

        <div
          className="w-full max-w-[520px] pl-10 sm:pl-0 flex flex-col items-center"
          onClick={(e) => e.stopPropagation()}
        >
          <textarea
            ref={textareaRef}
            value={draftText}
            rows={Math.max(1, Math.min(6, draftText.split('\n').length))}
            placeholder={COPY.text.placeholder}
            onCompositionStart={() => {
              isComposingRef.current = true;
            }}
            onCompositionEnd={(e) => {
              isComposingRef.current = false;
              const val = e.currentTarget.value;
              setDraftText(val);
              if (val.trim()) {
                updateTextLayer(layer.id, { text: val });
              }
            }}
            onChange={(e) => handleTextChange(e.target.value)}
            onKeyDown={(e) => {
              // Strictly guard IME composition so Enter confirms Zhuyin/Cangjie cleanly
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                commitAndClose();
              }
            }}
            style={previewStyle}
            className="w-full resize-none outline-none focus-visible:outline-none placeholder:text-white/45 transition-colors"
          />
        </div>
      </div>

      {/* Bottom area: STRICTLY ONLY Font & Color rows */}
      <div
        className="safe-bottom px-4 pt-2 pb-4 space-y-2.5 bg-gradient-to-t from-[#0B0C10]/85 via-[#0B0C10]/45 to-transparent"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Row 1: Fonts (16 curated presets, horizontal scroll) */}
        <div className="flex items-center justify-start gap-1.5 overflow-x-auto scrollbar-none py-0.5 px-0.5">
          {FONT_REGISTRY.map((font) => {
            const active = layer.fontId === font.id;
            return (
              <button
                key={font.id}
                type="button"
                aria-pressed={active}
                onClick={() => updateTextLayer(layer.id, { fontId: font.id })}
                style={{ fontFamily: font.fontFamily, fontWeight: font.fontWeight }}
                className={`shrink-0 min-h-[36px] px-3.5 rounded-full text-xs cursor-pointer glass-bar ${
                  active ? 'glass-capsule-active text-white' : 'text-[#D1D5DF]'
                }`}
              >
                {font.label}
              </button>
            );
          })}
        </div>

        {/* Row 2: Colors (Custom color wheel at index 0) */}
        <div className="flex items-center justify-start sm:justify-center gap-2 overflow-x-auto scrollbar-none py-0.5 px-0.5">
          <StudioColorTrigger
            value={layer.color}
            title="自訂文字顏色"
            ariaLabel="自訂文字顏色"
            sizeClass="w-8 h-8"
            onChange={(hex) => updateTextLayer(layer.id, { color: hex })}
            onRequestEyedropper={handleEyedropper}
          />
          <button
            type="button"
            aria-label={COPY.background.eyedropper}
            onClick={handleEyedropper}
            className="shrink-0 w-9 h-9 rounded-full glass-bar flex items-center justify-center text-[#F4F5F7] cursor-pointer"
          >
            <Pipette className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
          {swatches.map((hex) => {
            const selected = layer.color.toUpperCase() === hex.toUpperCase();
            return (
              <button
                key={`ov-${hex}`}
                type="button"
                aria-label={`選擇文字顏色 ${hex}`}
                aria-pressed={selected}
                onClick={() => updateTextLayer(layer.id, { color: hex })}
                style={{ backgroundColor: hex }}
                className={`shrink-0 w-8 h-8 rounded-full border transition-transform cursor-pointer ${
                  selected ? 'border-white ring-2 ring-white/60 scale-110' : 'border-white/30'
                }`}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
