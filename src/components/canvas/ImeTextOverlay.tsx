import { useEffect, useRef, useState } from 'react';
import { AlignCenter, AlignLeft, AlignRight, Check, Pipette } from 'lucide-react';
import { COPY } from '../../constants/copy.zh-TW';
import { hexToRgb, isLightHexColor } from '../../engine/paletteExtractor';
import { FONT_REGISTRY, getFontDefinition } from '../../registries/fonts';
import { STUDIO_CLASSIC_SWATCHES, useEditorStore } from '../../store/useEditorStore';
import type { TextAlign, TextStyleVariant } from '../../types/editor';

interface ImeTextOverlayProps {
  isMobile: boolean;
}

const STYLE_CYCLE: readonly TextStyleVariant[] = ['plain', 'solid', 'glass', 'neon'];
const ALIGN_CYCLE: readonly TextAlign[] = ['center', 'left', 'right'];

export function ImeTextOverlay({ isMobile }: ImeTextOverlayProps) {
  const editingTextId = useEditorStore((s) => s.editingTextId);
  const layer = useEditorStore(
    (s) => s.doc.textLayers.find((l) => l.id === s.editingTextId) ?? null,
  );
  const palette = useEditorStore((s) => s.doc.palette);
  const updateTextLayer = useEditorStore((s) => s.updateTextLayer);
  const deleteTextLayer = useEditorStore((s) => s.deleteTextLayer);
  const setEditingTextId = useEditorStore((s) => s.setEditingTextId);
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

  const commitAndClose = () => {
    const trimmed = draftText.trim();
    if (!trimmed) {
      deleteTextLayer(layer.id);
    } else {
      updateTextLayer(layer.id, { text: draftText });
    }
    setEditingTextId(null);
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
          ? '0 2px 12px rgba(0, 0, 0, 0.5)'
          : 'none',
    borderRadius: layer.styleVariant === 'solid' || layer.styleVariant === 'glass' ? '14px' : '0px',
    padding: layer.styleVariant === 'solid' || layer.styleVariant === 'glass' ? '10px 16px' : '6px 8px',
  };

  const AlignIcon =
    layer.align === 'left' ? AlignLeft : layer.align === 'right' ? AlignRight : AlignCenter;

  const swatches = Array.from(new Set([...palette.swatches, ...STUDIO_CLASSIC_SWATCHES])).slice(
    0,
    10,
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="文字編輯疊層"
      className="fixed inset-0 z-40 flex flex-col justify-between bg-[#0B0C10]/76 backdrop-blur-md"
      onClick={commitAndClose}
    >
      {/* Top editing controls */}
      <div
        className="safe-top px-4 pt-3 pb-2 flex items-center justify-between gap-2"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="切換文字對齊"
            onClick={cycleAlign}
            className="w-11 h-11 rounded-full glass-bar flex items-center justify-center text-[#F4F5F7] cursor-pointer"
          >
            <AlignIcon className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={cycleStyle}
            className="min-h-[44px] px-4 rounded-full glass-bar text-xs font-medium text-[#F4F5F7] cursor-pointer"
          >
            {COPY.text.styles[layer.styleVariant]}
          </button>
        </div>

        <button
          type="button"
          onClick={commitAndClose}
          className="min-h-[44px] px-5 rounded-full btn-primary-ivory text-sm font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          <Check className="w-4 h-4" strokeWidth={2.2} aria-hidden="true" />
          <span>{COPY.text.doneEditing}</span>
        </button>
      </div>

      {/* Center area: Mobile left vertical size slider + synchronized native IME textarea */}
      <div
        className="relative flex-1 flex items-center justify-center px-5 sm:px-20"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Left vertical glass font-size slider (IG Story signature interaction) */}
        <div className="absolute left-3 sm:left-6 top-1/2 -translate-y-1/2 flex flex-col items-center gap-2 py-3 px-1.5 rounded-full glass-bar">
          <span className="font-numeric text-[11px] text-[#D1D5DF]">{layer.fontSize}</span>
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

        <div className="w-full max-w-[540px] pl-14 sm:pl-0 flex flex-col items-center">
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
            className="w-full resize-none outline-none focus-visible:outline-none placeholder:text-white/40 transition-colors"
          />
          <span className="mt-3 text-[11px] text-[#B4B8C2]">
            {isMobile
              ? '支援注音／倉頡直接換行，點右上角完成套用'
              : '支援注音／倉頡直接換行 · Ctrl / Cmd + Enter 完成'}
          </span>
        </div>
      </div>

      {/* Bottom quick font & color bar */}
      <div
        className="safe-bottom px-4 pt-2 pb-4 space-y-3 bg-gradient-to-t from-[#0B0C10] via-[#0B0C10]/85 to-transparent"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Fonts */}
        <div className="flex items-center justify-start sm:justify-center gap-2 overflow-x-auto scrollbar-none pb-1">
          {FONT_REGISTRY.map((font) => {
            const active = layer.fontId === font.id;
            return (
              <button
                key={font.id}
                type="button"
                aria-pressed={active}
                onClick={() => updateTextLayer(layer.id, { fontId: font.id })}
                style={{ fontFamily: font.fontFamily }}
                className={`shrink-0 min-h-[38px] px-3.5 rounded-full text-xs font-medium cursor-pointer glass-capsule ${
                  active ? 'glass-capsule-active text-white' : 'text-[#B4B8C2]'
                }`}
              >
                {font.label}
              </button>
            );
          })}
        </div>

        {/* Swatches + eyedropper */}
        <div className="flex items-center justify-start sm:justify-center gap-2 overflow-x-auto scrollbar-none pb-1">
          <button
            type="button"
            aria-label={COPY.background.eyedropper}
            onClick={() => {
              commitAndClose();
              setEyedropperTarget('text-color');
            }}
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
