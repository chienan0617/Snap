import type { JSX } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Copy,
  Crosshair,
  Plus,
  Trash2,
} from 'lucide-react';
import { StudioColorTrigger } from '../../../../components/ui/StudioColorPicker';
import { FONT_REGISTRY, getFontDefinition } from '../../../../registries/fonts';
import { OVERLAY_ENTER_ANIMATIONS } from '../../constants/videoConfig';
import { useVideoStore } from '../../store/useVideoStore';
import type { VideoTextAlign, VideoTextStyleVariant } from '../../types/video.types';

const TEXT_COLORS = [
  '#FFFFFF',
  '#111216',
  '#F5E6CA',
  '#E6C29F',
  '#9FB3C8',
  '#D97757',
  '#7B9683',
  '#EF4444',
] as const;

const TEXT_STYLE_OPTIONS: readonly { id: VideoTextStyleVariant; label: string }[] = [
  { id: 'plain', label: '純文字' },
  { id: 'solid', label: '實色底' },
  { id: 'glass', label: '毛玻璃' },
  { id: 'neon', label: '霓虹框' },
];

const TEXT_ALIGN_OPTIONS: readonly {
  id: VideoTextAlign;
  label: string;
  Icon: typeof AlignLeft;
}[] = [
  { id: 'left', label: '靠左對齊', Icon: AlignLeft },
  { id: 'center', label: '置中對齊', Icon: AlignCenter },
  { id: 'right', label: '靠右對齊', Icon: AlignRight },
];

function makeTextId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `txt_${crypto.randomUUID()}`;
  }
  return `txt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function TextToolPanel(): JSX.Element {
  const overlays = useVideoStore((s) => s.payload.overlays);
  const currentTimeMs = useVideoStore((s) => s.currentTimeMs);
  const totalDurationMs = useVideoStore((s) => s.totalDurationMs);
  const selectedItem = useVideoStore((s) => s.selectedItem);

  const addOverlay = useVideoStore((s) => s.addOverlay);
  const updateOverlay = useVideoStore((s) => s.updateOverlay);
  const duplicateOverlay = useVideoStore((s) => s.duplicateOverlay);
  const removeOverlay = useVideoStore((s) => s.removeOverlay);
  const setSelectedItem = useVideoStore((s) => s.setSelectedItem);
  const showToast = useVideoStore((s) => s.showToast);

  const textOverlays = overlays.filter((o) => o.kind === 'text' && o.payload.type === 'text');
  const selectedText =
    selectedItem?.kind === 'overlay'
      ? (textOverlays.find((o) => o.id === selectedItem.id) ?? null)
      : (textOverlays[0] ?? null);

  const handleAddText = () => {
    const startMs = Math.min(currentTimeMs, Math.max(0, totalDurationMs - 500));
    const endMs = Math.min(Math.max(totalDurationMs, 3000), startMs + 2500);
    const defaultFont = getFontDefinition('sans');
    addOverlay({
      id: makeTextId(),
      kind: 'text',
      startMs,
      endMs,
      x: 0.5,
      y: 0.5,
      scale: 1,
      rotationDeg: 0,
      opacity: 1,
      enterAnimation: 'fade',
      exitAnimation: 'fade',
      payload: {
        type: 'text',
        text: '輸入標題文字',
        fontId: defaultFont.id,
        fontFamily: defaultFont.fontFamily,
        fontSize: 56,
        color: '#FFFFFF',
        bgColor: null,
        styleVariant: 'glass',
        align: 'center',
        letterSpacing: 0,
        lineHeight: 1.25,
      },
    });
    showToast('已新增文字圖層', 'success');
  };

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={handleAddText}
        className="w-full min-h-[42px] px-3 rounded-xl btn-primary-ivory text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
      >
        <Plus className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
        <span>新增標題文字</span>
      </button>

      {textOverlays.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {textOverlays.map((item) => {
            const active = selectedText?.id === item.id;
            const preview =
              item.payload.type === 'text'
                ? item.payload.text.replace(/\s+/g, ' ').trim().slice(0, 12) || '空白文字'
                : '文字';
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedItem({ kind: 'overlay', id: item.id })}
                className={`min-h-[32px] max-w-full px-3 rounded-full text-xs truncate cursor-pointer glass-capsule ${
                  active ? 'glass-capsule-active text-white' : 'text-[#C5C9D4]'
                }`}
              >
                {preview}
              </button>
            );
          })}
        </div>
      )}

      {!selectedText || selectedText.payload.type !== 'text' ? (
        <p className="text-xs text-[#A6ABB8] leading-relaxed">
          點擊「新增標題文字」即可在影片上疊加多行文字，支援 16 種字體、4 種版面樣式與進出場動畫，並可於預覽畫面直接拖曳定位。
        </p>
      ) : (
        <div className="space-y-3.5 pt-2 border-t border-white/10">
          {/* Quick Layer Actions */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#F4F5F7]">編輯選取文字</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="置中對齊畫布"
                title="置中"
                onClick={() => updateOverlay(selectedText.id, { x: 0.5, y: 0.5 })}
                className="w-8 h-8 rounded-lg glass-capsule flex items-center justify-center text-[#C5C9D4] hover:text-white cursor-pointer"
              >
                <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="複製文字"
                title="複製"
                onClick={() => {
                  duplicateOverlay(selectedText.id);
                  showToast('已複製文字', 'success');
                }}
                className="w-8 h-8 rounded-lg glass-capsule flex items-center justify-center text-[#C5C9D4] hover:text-white cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="刪除此文字"
                title="刪除"
                onClick={() => {
                  removeOverlay(selectedText.id);
                  showToast('已刪除文字');
                }}
                className="w-8 h-8 rounded-lg glass-capsule flex items-center justify-center text-[#FCA5A5] hover:bg-[#EF4444]/20 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <textarea
            rows={2}
            value={selectedText.payload.text}
            aria-label="文字覆蓋內容"
            onChange={(e) => {
              if (selectedText.payload.type !== 'text') return;
              updateOverlay(selectedText.id, {
                payload: { ...selectedText.payload, text: e.target.value },
              });
            }}
            className="w-full rounded-xl bg-[#0E1015] border border-white/16 px-3 py-2 text-xs text-[#F4F5F7] resize-none focus:outline-none focus:border-white/40"
          />

          {/* Style Variant */}
          <div className="grid grid-cols-4 gap-1.5">
            {TEXT_STYLE_OPTIONS.map((opt) => {
              const active =
                selectedText.payload.type === 'text' &&
                selectedText.payload.styleVariant === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    if (selectedText.payload.type !== 'text') return;
                    updateOverlay(selectedText.id, {
                      payload: { ...selectedText.payload, styleVariant: opt.id },
                    });
                  }}
                  className={`min-h-[34px] rounded-lg text-[11px] font-medium cursor-pointer ${
                    active
                      ? 'bg-white/22 text-white border border-white/35'
                      : 'bg-white/[0.05] text-[#C5C9D4] border border-white/10'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Font Family & Alignment */}
          <div className="grid grid-cols-[1fr_auto] gap-2 items-end">
            <div className="space-y-1">
              <label htmlFor="video-text-font" className="block text-[11px] text-[#C5C9D4]">
                字體（{FONT_REGISTRY.length} 種）
              </label>
              <select
                id="video-text-font"
                value={selectedText.payload.fontId}
                onChange={(e) => {
                  if (selectedText.payload.type !== 'text') return;
                  const def = getFontDefinition(e.target.value);
                  updateOverlay(selectedText.id, {
                    payload: {
                      ...selectedText.payload,
                      fontId: def.id,
                      fontFamily: def.fontFamily,
                    },
                  });
                }}
                className="w-full h-9 rounded-lg bg-[#0E1015] border border-white/15 px-2.5 text-xs text-[#F4F5F7]"
              >
                {FONT_REGISTRY.map((f) => (
                  <option key={f.id} value={f.id} className="bg-[#13151B]">
                    {f.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1">
              {TEXT_ALIGN_OPTIONS.map(({ id, label, Icon }) => {
                const active = (selectedText.payload.type === 'text' ? selectedText.payload.align ?? 'center' : 'center') === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-label={label}
                    aria-pressed={active}
                    onClick={() => {
                      if (selectedText.payload.type !== 'text') return;
                      updateOverlay(selectedText.id, {
                        payload: { ...selectedText.payload, align: id },
                      });
                    }}
                    className={`w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer ${
                      active
                        ? 'bg-white/22 text-white border border-white/35'
                        : 'bg-white/[0.05] text-[#C5C9D4] border border-white/10'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Color Swatches + Custom Color Picker */}
          <div className="space-y-1.5">
            <span className="block text-[11px] text-[#C5C9D4]">文字顏色</span>
            <div className="flex items-center gap-1.5 flex-wrap">
              <StudioColorTrigger
                value={selectedText.payload.color}
                title="自訂文字顏色"
                ariaLabel="自訂文字顏色"
                sizeClass="w-7 h-7"
                onChange={(hex) => {
                  if (selectedText.payload.type !== 'text') return;
                  updateOverlay(selectedText.id, {
                    payload: { ...selectedText.payload, color: hex },
                  });
                }}
              />
              {TEXT_COLORS.map((hex) => {
                const active =
                  selectedText.payload.type === 'text' &&
                  selectedText.payload.color.toUpperCase() === hex.toUpperCase();
                return (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`文字色彩 ${hex}`}
                    onClick={() => {
                      if (selectedText.payload.type !== 'text') return;
                      updateOverlay(selectedText.id, {
                        payload: { ...selectedText.payload, color: hex },
                      });
                    }}
                    style={{ backgroundColor: hex }}
                    className={`w-6 h-6 rounded-full border cursor-pointer ${
                      active
                        ? 'border-white scale-110 ring-2 ring-white/50'
                        : 'border-white/25'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          {/* Enter / Exit Animation */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#C5C9D4]">進場動畫</span>
              <button
                type="button"
                aria-pressed={selectedText.exitAnimation === 'fade'}
                onClick={() =>
                  updateOverlay(selectedText.id, {
                    exitAnimation: selectedText.exitAnimation === 'fade' ? 'none' : 'fade',
                  })
                }
                className={`px-2 py-0.5 rounded-md text-[10px] cursor-pointer ${
                  selectedText.exitAnimation === 'fade'
                    ? 'bg-white/20 text-white'
                    : 'bg-white/[0.06] text-[#A6ABB8]'
                }`}
              >
                出場淡出：{selectedText.exitAnimation === 'fade' ? '開' : '關'}
              </button>
            </div>
            <div className="grid grid-cols-5 gap-1">
              {OVERLAY_ENTER_ANIMATIONS.map((anim) => {
                const active = (selectedText.enterAnimation ?? 'none') === anim.id;
                return (
                  <button
                    key={anim.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      updateOverlay(selectedText.id, { enterAnimation: anim.id })
                    }
                    className={`min-h-[32px] px-1 rounded-lg text-[10px] font-medium cursor-pointer ${
                      active
                        ? 'bg-white/22 text-white border border-white/35'
                        : 'bg-white/[0.05] text-[#C5C9D4] border border-white/10'
                    }`}
                  >
                    {anim.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Timing In / Out */}
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="block text-[11px] text-[#C5C9D4]">出現時間 (秒)</span>
              <input
                type="number"
                min={0}
                max={Math.max(0, totalDurationMs / 1000)}
                step={0.1}
                value={Number((selectedText.startMs / 1000).toFixed(1))}
                onChange={(e) => {
                  const sec = Number(e.target.value);
                  if (Number.isFinite(sec)) {
                    updateOverlay(selectedText.id, { startMs: Math.round(sec * 1000) });
                  }
                }}
                className="w-full h-9 px-2.5 rounded-lg bg-[#0E1015] border border-white/15 font-numeric text-xs text-[#F4F5F7]"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] text-[#C5C9D4]">結束時間 (秒)</span>
              <input
                type="number"
                min={0.3}
                max={Math.max(0.3, totalDurationMs / 1000)}
                step={0.1}
                value={Number((selectedText.endMs / 1000).toFixed(1))}
                onChange={(e) => {
                  const sec = Number(e.target.value);
                  if (Number.isFinite(sec)) {
                    updateOverlay(selectedText.id, { endMs: Math.round(sec * 1000) });
                  }
                }}
                className="w-full h-9 px-2.5 rounded-lg bg-[#0E1015] border border-white/15 font-numeric text-xs text-[#F4F5F7]"
              />
            </label>
          </div>

          {/* Typography Sliders */}
          <div className="space-y-2">
            <div className="space-y-0.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#C5C9D4]">字級大小</span>
                <span className="font-numeric text-[#F4F5F7]">
                  {selectedText.payload.fontSize}px
                </span>
              </div>
              <input
                type="range"
                min={24}
                max={140}
                step={2}
                value={selectedText.payload.fontSize}
                aria-label="文字字級大小"
                onChange={(e) => {
                  if (selectedText.payload.type !== 'text') return;
                  updateOverlay(selectedText.id, {
                    payload: { ...selectedText.payload, fontSize: Number(e.target.value) },
                  });
                }}
                className="obsidian-slider"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#C5C9D4]">縮放</span>
                  <span className="font-numeric text-[#F4F5F7]">
                    {Math.round(selectedText.scale * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={25}
                  max={250}
                  step={5}
                  value={Math.round(selectedText.scale * 100)}
                  aria-label="文字縮放倍率"
                  onChange={(e) =>
                    updateOverlay(selectedText.id, { scale: Number(e.target.value) / 100 })
                  }
                  className="obsidian-slider"
                />
              </div>
              <div className="space-y-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#C5C9D4]">旋轉</span>
                  <span className="font-numeric text-[#F4F5F7]">
                    {Math.round(selectedText.rotationDeg)}°
                  </span>
                </div>
                <input
                  type="range"
                  min={-180}
                  max={180}
                  step={1}
                  value={Math.round(selectedText.rotationDeg)}
                  aria-label="文字旋轉角度"
                  onChange={(e) =>
                    updateOverlay(selectedText.id, { rotationDeg: Number(e.target.value) })
                  }
                  className="obsidian-slider"
                />
              </div>
            </div>

            <div className="space-y-0.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#C5C9D4]">不透明度</span>
                <span className="font-numeric text-[#F4F5F7]">
                  {Math.round(selectedText.opacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={10}
                max={100}
                step={2}
                value={Math.round(selectedText.opacity * 100)}
                aria-label="文字不透明度"
                onChange={(e) =>
                  updateOverlay(selectedText.id, { opacity: Number(e.target.value) / 100 })
                }
                className="obsidian-slider"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
