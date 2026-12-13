import { useRef, useState, type ChangeEvent, type JSX } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Bold,
  Copy,
  Eye,
  EyeOff,
  Group,
  Italic,
  Layers,
  List,
  ListOrdered,
  Lock,
  Plus,
  Sliders,
  Trash2,
  Underline,
  Ungroup,
  Unlock,
  Upload,
} from 'lucide-react';
import {
  ANIMATION_OPTIONS,
  ASPECT_RATIO_OPTIONS,
  BACKGROUND_PRESETS,
  MAX_TABLE_COLS,
  MAX_TABLE_ROWS,
  SLIDE_FONTS,
  SLIDE_THEMES,
  TRANSITION_OPTIONS,
} from '../constants/slideConfig';
import { imageFileToDataUrl } from '../engine/slidesMediaStorage';
import { useSlidesStore } from '../store/useSlidesStore';
import type {
  ChartKind,
  ElementAnimationType,
  SlideAspectRatio,
  SlideElement,
  SlideTransitionType,
} from '../types/slides.types';

export interface SlideInspectorPanelProps {
  embeddedInSheet?: boolean;
  initialTab?: 'properties' | 'layers';
}

function getElementDisplayLabel(el: SlideElement): string {
  if (el.name && el.name.trim()) return el.name;
  if (el.type === 'text') return el.text.trim().slice(0, 14) || '文字盒';
  if (el.type === 'shape') return el.shapeKind === 'glass-card' ? '毛玻璃卡片' : '幾何形狀';
  if (el.type === 'image') return el.isSticker ? '去背貼圖' : '圖片';
  if (el.type === 'table') return `表格 (${el.rows}×${el.cols})`;
  if (el.type === 'chart') return el.title || '數據圖表';
  if (el.type === 'video') return el.fileName || '內嵌影片';
  return el.fileName || '背景音訊';
}

export function SlideInspectorPanel({
  embeddedInSheet = false,
  initialTab = 'properties',
}: SlideInspectorPanelProps): JSX.Element {
  const [tab, setTab] = useState<'properties' | 'layers'>(initialTab);
  const bgFileInputRef = useRef<HTMLInputElement | null>(null);

  const aspectRatio = useSlidesStore((s) => s.aspectRatio);
  const themeId = useSlidesStore((s) => s.themeId);
  const watermarkEnabled = useSlidesStore((s) => s.watermarkEnabled);
  const activeSlide = useSlidesStore((s) => s.slides.find((sl) => sl.id === s.activeSlideId));
  const selectedElementIds = useSlidesStore((s) => s.selectedElementIds);

  const setAspectRatio = useSlidesStore((s) => s.setAspectRatio);
  const setWatermarkEnabled = useSlidesStore((s) => s.setWatermarkEnabled);
  const updateSlideBackground = useSlidesStore((s) => s.updateSlideBackground);
  const updateSlideTransition = useSlidesStore((s) => s.updateSlideTransition);
  const selectElements = useSlidesStore((s) => s.selectElements);
  const updateElement = useSlidesStore((s) => s.updateElement);
  const deleteSelectedElements = useSlidesStore((s) => s.deleteSelectedElements);
  const duplicateSelectedElements = useSlidesStore((s) => s.duplicateSelectedElements);
  const groupSelectedElements = useSlidesStore((s) => s.groupSelectedElements);
  const ungroupSelectedElements = useSlidesStore((s) => s.ungroupSelectedElements);
  const bringForward = useSlidesStore((s) => s.bringForward);
  const sendBackward = useSlidesStore((s) => s.sendBackward);
  const toggleElementLock = useSlidesStore((s) => s.toggleElementLock);
  const toggleElementHidden = useSlidesStore((s) => s.toggleElementHidden);
  const addTableRow = useSlidesStore((s) => s.addTableRow);
  const removeTableRow = useSlidesStore((s) => s.removeTableRow);
  const addTableCol = useSlidesStore((s) => s.addTableCol);
  const removeTableCol = useSlidesStore((s) => s.removeTableCol);
  const setError = useSlidesStore((s) => s.setError);

  const theme = SLIDE_THEMES[themeId];
  const selectedElements =
    activeSlide?.elements.filter((el) => selectedElementIds.includes(el.id)) ?? [];
  const primary = selectedElements.length === 1 ? selectedElements[0] : null;
  const hasGrouped = selectedElements.some((el) => el.groupId !== null);

  const handleUploadBgImage = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const res = await imageFileToDataUrl(file, 1920);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    updateSlideBackground({
      kind: 'image',
      color: theme.bgSolid,
      imageSrc: res.value.dataUrl,
    });
  };

  // Layers sorted highest Z-index first (intuitive visual stacking order)
  const layersDescending = activeSlide
    ? [...activeSlide.elements].sort((a, b) => b.zIndex - a.zIndex)
    : [];

  return (
    <aside
      aria-label="屬性與圖層面板"
      className={
        embeddedInSheet
          ? 'flex flex-col h-full min-h-0'
          : 'w-[280px] h-full shrink-0 border-l border-white/10 glass-chrome flex flex-col min-h-0 z-20'
      }
    >
      {/* Top Tab Bar: Properties / Layers */}
      <div className="p-2.5 border-b border-white/10 shrink-0">
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0B0C10] border border-white/10">
          <button
            type="button"
            onClick={() => setTab('properties')}
            className={`min-h-[34px] rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
              tab === 'properties'
                ? 'bg-white/16 text-[#F4F5F7]'
                : 'text-[#A6ABB8] hover:text-[#F4F5F7]'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" aria-hidden="true" />
            <span>屬性</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('layers')}
            className={`min-h-[34px] rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
              tab === 'layers'
                ? 'bg-white/16 text-[#F4F5F7]'
                : 'text-[#A6ABB8] hover:text-[#F4F5F7]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" aria-hidden="true" />
            <span>圖層 ({layersDescending.length})</span>
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-3.5 space-y-4">
        {tab === 'layers' ? (
          layersDescending.length === 0 ? (
            <p className="text-xs text-[#A6ABB8] text-center py-8">
              此頁尚無元素，請從左側抽屜新增文字、形狀、圖表或素材。
            </p>
          ) : (
            <div className="space-y-1.5">
              {layersDescending.map((el, listIdx) => {
                const isSelected = selectedElementIds.includes(el.id);
                return (
                  <div
                    key={el.id}
                    className={`rounded-xl px-2.5 py-2 border flex items-center gap-2 transition-colors ${
                      isSelected
                        ? 'bg-white/14 border-white/35'
                        : 'bg-[#0B0C10]/70 border-white/10 hover:border-white/22'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => selectElements([el.id])}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <span className="block text-xs font-medium text-[#F4F5F7] truncate">
                        {getElementDisplayLabel(el)}
                      </span>
                      <span className="block text-[10px] font-numeric text-[#A6ABB8]">
                        Z:{el.zIndex}
                        {el.groupId ? ' · 已群組' : ''}
                      </span>
                    </button>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={listIdx === 0}
                        onClick={() => bringForward(el.id)}
                        aria-label={`上移圖層 ${getElementDisplayLabel(el)}`}
                        className="w-7 h-7 rounded-lg hover:bg-white/12 flex items-center justify-center text-[#C5C9D4] disabled:opacity-25 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={listIdx === layersDescending.length - 1}
                        onClick={() => sendBackward(el.id)}
                        aria-label={`下移圖層 ${getElementDisplayLabel(el)}`}
                        className="w-7 h-7 rounded-lg hover:bg-white/12 flex items-center justify-center text-[#C5C9D4] disabled:opacity-25 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleElementHidden(el.id)}
                        aria-label={el.hidden ? '顯示圖層' : '隱藏圖層'}
                        className={`w-7 h-7 rounded-lg hover:bg-white/12 flex items-center justify-center cursor-pointer ${
                          el.hidden ? 'text-[#A6ABB8]/50' : 'text-[#C5C9D4]'
                        }`}
                      >
                        {el.hidden ? (
                          <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleElementLock(el.id)}
                        aria-label={el.locked ? '解鎖圖層' : '鎖定圖層'}
                        className={`w-7 h-7 rounded-lg hover:bg-white/12 flex items-center justify-center cursor-pointer ${
                          el.locked ? 'text-[#D4A373]' : 'text-[#C5C9D4]'
                        }`}
                      >
                        {el.locked ? (
                          <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : selectedElements.length > 1 ? (
          /* Multi-Selection Inspector */
          <div className="space-y-3">
            <h3 className="text-xs font-semibold text-[#F4F5F7]">
              已選取 {selectedElements.length} 個元素
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {!hasGrouped ? (
                <button
                  type="button"
                  onClick={groupSelectedElements}
                  className="min-h-[38px] rounded-xl glass-capsule text-xs font-medium text-[#F4F5F7] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Group className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>群組</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={ungroupSelectedElements}
                  className="min-h-[38px] rounded-xl glass-capsule text-xs font-medium text-[#D4A373] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Ungroup className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>解散群組</span>
                </button>
              )}
              <button
                type="button"
                onClick={duplicateSelectedElements}
                className="min-h-[38px] rounded-xl glass-capsule text-xs font-medium text-[#F4F5F7] inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>複製</span>
              </button>
            </div>
            <button
              type="button"
              onClick={deleteSelectedElements}
              className="w-full min-h-[38px] rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/40 text-xs font-semibold text-[#FECACA] hover:bg-[#EF4444]/25 inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>刪除已選元素</span>
            </button>
          </div>
        ) : primary ? (
          /* Single Selected Element Inspector */
          <div className="space-y-4">
            {/* Quick Actions Row */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={duplicateSelectedElements}
                title="複製"
                className="flex-1 min-h-[36px] rounded-xl glass-capsule text-xs font-medium text-[#F4F5F7] inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>複製</span>
              </button>
              <button
                type="button"
                onClick={() => toggleElementLock(primary.id)}
                title={primary.locked ? '解鎖' : '鎖定'}
                className={`min-h-[36px] px-3 rounded-xl glass-capsule text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                  primary.locked ? 'text-[#D4A373]' : 'text-[#F4F5F7]'
                }`}
              >
                {primary.locked ? (
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{primary.locked ? '解鎖' : '鎖定'}</span>
              </button>
              <button
                type="button"
                disabled={primary.locked}
                onClick={deleteSelectedElements}
                aria-label="刪除選取元素"
                className="w-9 h-9 rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/35 text-[#FECACA] hover:bg-[#EF4444]/28 disabled:opacity-35 flex items-center justify-center cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {/* Transform Coordinates (WCAG 2.2 AA single-pointer precision) */}
            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-[#F4F5F7]">位置與尺寸（邏輯像素）</h4>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { key: 'x', label: 'X', val: primary.x },
                    { key: 'y', label: 'Y', val: primary.y },
                    { key: 'width', label: '寬 W', val: primary.width },
                    { key: 'height', label: '高 H', val: primary.height },
                  ] as const
                ).map((field) => (
                  <label key={field.key} className="block">
                    <span className="block text-[10px] text-[#A6ABB8] mb-0.5">{field.label}</span>
                    <input
                      type="number"
                      disabled={primary.locked}
                      value={Math.round(field.val)}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        if (!Number.isFinite(n)) return;
                        const clamped =
                          field.key === 'width' || field.key === 'height' ? Math.max(24, n) : n;
                        updateElement(primary.id, { [field.key]: Math.round(clamped) });
                      }}
                      className="w-full h-8 px-2 rounded-lg bg-[#0B0C10] border border-white/12 font-numeric text-xs text-[#F4F5F7] focus:border-white/35 focus:outline-none disabled:opacity-45"
                    />
                  </label>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <label className="block">
                  <span className="flex justify-between text-[10px] text-[#A6ABB8] mb-0.5">
                    <span>旋轉角度</span>
                    <span className="font-numeric">{primary.rotationDeg}°</span>
                  </span>
                  <input
                    type="range"
                    disabled={primary.locked}
                    min={-180}
                    max={180}
                    value={primary.rotationDeg}
                    onChange={(e) =>
                      updateElement(
                        primary.id,
                        { rotationDeg: Number(e.target.value) },
                        { recordHistory: false },
                      )
                    }
                    className="obsidian-slider"
                  />
                </label>
                <label className="block">
                  <span className="flex justify-between text-[10px] text-[#A6ABB8] mb-0.5">
                    <span>不透明度</span>
                    <span className="font-numeric">{Math.round(primary.opacity * 100)}%</span>
                  </span>
                  <input
                    type="range"
                    disabled={primary.locked}
                    min={10}
                    max={100}
                    value={Math.round(primary.opacity * 100)}
                    onChange={(e) =>
                      updateElement(
                        primary.id,
                        { opacity: Number(e.target.value) / 100 },
                        { recordHistory: false },
                      )
                    }
                    className="obsidian-slider"
                  />
                </label>
              </div>
            </div>

            {/* Text-Specific Controls */}
            {primary.type === 'text' && (
              <div className="space-y-3 pt-2 border-t border-white/10">
                <h4 className="text-xs font-semibold text-[#F4F5F7]">文字排版</h4>

                <label className="block">
                  <span className="block text-[10px] text-[#A6ABB8] mb-1">字體（16 種精選）</span>
                  <select
                    value={primary.fontFamily}
                    onChange={(e) => {
                      const picked =
                        SLIDE_FONTS.find((f) => f.fontFamily === e.target.value) ?? SLIDE_FONTS[0];
                      updateElement(primary.id, {
                        fontId: picked.id,
                        fontFamily: picked.fontFamily,
                      });
                    }}
                    className="w-full h-9 px-2.5 rounded-xl bg-[#0B0C10] border border-white/14 text-xs text-[#F4F5F7] focus:border-white/35 focus:outline-none"
                  >
                    {SLIDE_FONTS.map((f) => (
                      <option key={f.id} value={f.fontFamily} className="bg-[#13151B]">
                        {f.label} ({f.sample})
                      </option>
                    ))}
                  </select>
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="block text-[10px] text-[#A6ABB8] mb-1">字級 (px)</span>
                    <input
                      type="number"
                      min={12}
                      max={200}
                      value={primary.fontSize}
                      onChange={(e) =>
                        updateElement(primary.id, {
                          fontSize: Math.max(12, Math.min(200, Number(e.target.value) || 24)),
                        })
                      }
                      className="w-full h-8 px-2 rounded-lg bg-[#0B0C10] border border-white/12 font-numeric text-xs text-[#F4F5F7]"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-[10px] text-[#A6ABB8] mb-1">行距</span>
                    <input
                      type="number"
                      step={0.1}
                      min={1}
                      max={2.4}
                      value={primary.lineHeight}
                      onChange={(e) =>
                        updateElement(primary.id, {
                          lineHeight: Math.max(1, Math.min(2.4, Number(e.target.value) || 1.4)),
                        })
                      }
                      className="w-full h-8 px-2 rounded-lg bg-[#0B0C10] border border-white/12 font-numeric text-xs text-[#F4F5F7]"
                    />
                  </label>
                </div>

                {/* Format & Alignment & List Toggles */}
                <div className="flex items-center gap-1 flex-wrap">
                  <button
                    type="button"
                    onClick={() =>
                      updateElement(primary.id, {
                        fontWeight: primary.fontWeight >= 700 ? 400 : 700,
                      })
                    }
                    aria-label="粗體"
                    className={`w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer ${
                      primary.fontWeight >= 700 ? 'bg-white/22 text-white' : 'glass-capsule text-[#C5C9D4]'
                    }`}
                  >
                    <Bold className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => updateElement(primary.id, { italic: !primary.italic })}
                    aria-label="斜體"
                    className={`w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer ${
                      primary.italic ? 'bg-white/22 text-white' : 'glass-capsule text-[#C5C9D4]'
                    }`}
                  >
                    <Italic className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => updateElement(primary.id, { underline: !primary.underline })}
                    aria-label="底線"
                    className={`w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer ${
                      primary.underline ? 'bg-white/22 text-white' : 'glass-capsule text-[#C5C9D4]'
                    }`}
                  >
                    <Underline className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>

                  <span className="w-px h-5 bg-white/10 mx-0.5" />

                  {(
                    [
                      { id: 'left', icon: AlignLeft, label: '靠左對齊' },
                      { id: 'center', icon: AlignCenter, label: '置中對齊' },
                      { id: 'right', icon: AlignRight, label: '靠右對齊' },
                    ] as const
                  ).map((al) => {
                    const Icon = al.icon;
                    return (
                      <button
                        key={al.id}
                        type="button"
                        onClick={() => updateElement(primary.id, { align: al.id })}
                        aria-label={al.label}
                        className={`w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer ${
                          primary.align === al.id ? 'bg-white/22 text-white' : 'glass-capsule text-[#C5C9D4]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    );
                  })}

                  <span className="w-px h-5 bg-white/10 mx-0.5" />

                  <button
                    type="button"
                    onClick={() =>
                      updateElement(primary.id, {
                        listStyle: primary.listStyle === 'bullet' ? 'none' : 'bullet',
                      })
                    }
                    aria-label="項目符號清單"
                    className={`w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer ${
                      primary.listStyle === 'bullet' ? 'bg-white/22 text-white' : 'glass-capsule text-[#C5C9D4]'
                    }`}
                  >
                    <List className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateElement(primary.id, {
                        listStyle: primary.listStyle === 'numbered' ? 'none' : 'numbered',
                      })
                    }
                    aria-label="編號清單"
                    className={`w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer ${
                      primary.listStyle === 'numbered' ? 'bg-white/22 text-white' : 'glass-capsule text-[#C5C9D4]'
                    }`}
                  >
                    <ListOrdered className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>

                {/* Theme-Coordinated Text Color Swatches */}
                <div>
                  <span className="block text-[10px] text-[#A6ABB8] mb-1.5">文字顏色（主題連動色票）</span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {theme.swatches.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => updateElement(primary.id, { color: hex })}
                        aria-label={`設定文字顏色 ${hex}`}
                        style={{ backgroundColor: hex }}
                        className={`w-6 h-6 rounded-full border cursor-pointer ${
                          primary.color.toLowerCase() === hex.toLowerCase()
                            ? 'border-white scale-110'
                            : 'border-white/25'
                        }`}
                      />
                    ))}
                    <input
                      type="color"
                      value={primary.color.startsWith('#') ? primary.color : '#F4F5F7'}
                      onChange={(e) => updateElement(primary.id, { color: e.target.value })}
                      aria-label="自訂文字顏色"
                      className="w-6 h-6 rounded-full bg-transparent border border-white/25 cursor-pointer"
                    />
                  </div>
                </div>

                <label className="flex items-center justify-between text-xs text-[#C5C9D4] cursor-pointer">
                  <span>文字柔和陰影</span>
                  <input
                    type="checkbox"
                    checked={primary.shadow}
                    onChange={(e) => updateElement(primary.id, { shadow: e.target.checked })}
                    className="accent-[#F4F5F7]"
                  />
                </label>
              </div>
            )}

            {/* Shape-Specific Controls */}
            {primary.type === 'shape' && (
              <div className="space-y-3 pt-2 border-t border-white/10">
                <h4 className="text-xs font-semibold text-[#F4F5F7]">形狀與材質</h4>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {theme.swatches.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() =>
                        updateElement(primary.id, {
                          fillColor:
                            primary.shapeKind === 'glass-card' ? `${hex}22` : hex,
                        })
                      }
                      style={{ backgroundColor: hex }}
                      aria-label={`填色 ${hex}`}
                      className="w-6 h-6 rounded-full border border-white/25 cursor-pointer"
                    />
                  ))}
                  <input
                    type="color"
                    value={primary.fillColor.startsWith('#') ? primary.fillColor.slice(0, 7) : '#151821'}
                    onChange={(e) => updateElement(primary.id, { fillColor: e.target.value })}
                    aria-label="自訂填色"
                    className="w-6 h-6 rounded-full bg-transparent border border-white/25 cursor-pointer"
                  />
                </div>

                <label className="block">
                  <span className="flex justify-between text-[10px] text-[#A6ABB8] mb-0.5">
                    <span>圓角半徑</span>
                    <span className="font-numeric">{primary.borderRadius}px</span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={80}
                    value={primary.borderRadius}
                    onChange={(e) =>
                      updateElement(
                        primary.id,
                        { borderRadius: Number(e.target.value) },
                        { recordHistory: false },
                      )
                    }
                    className="obsidian-slider"
                  />
                </label>

                {primary.shapeKind === 'glass-card' && (
                  <label className="block">
                    <span className="flex justify-between text-[10px] text-[#A6ABB8] mb-0.5">
                      <span>毛玻璃模糊度</span>
                      <span className="font-numeric">{primary.glassBlurPx ?? 20}px</span>
                    </span>
                    <input
                      type="range"
                      min={4}
                      max={40}
                      value={primary.glassBlurPx ?? 20}
                      onChange={(e) =>
                        updateElement(
                          primary.id,
                          { glassBlurPx: Number(e.target.value) },
                          { recordHistory: false },
                        )
                      }
                      className="obsidian-slider"
                    />
                  </label>
                )}
              </div>
            )}

            {/* Image Controls */}
            {primary.type === 'image' && (
              <div className="space-y-3 pt-2 border-t border-white/10">
                <h4 className="text-xs font-semibold text-[#F4F5F7]">圖片顯示</h4>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['contain', 'cover'] as const).map((fitMode) => (
                    <button
                      key={fitMode}
                      type="button"
                      onClick={() => updateElement(primary.id, { fit: fitMode })}
                      className={`min-h-[34px] rounded-xl text-xs font-medium cursor-pointer ${
                        primary.fit === fitMode ? 'bg-white/18 text-white' : 'glass-capsule text-[#C5C9D4]'
                      }`}
                    >
                      {fitMode === 'contain' ? '完整顯示' : '填滿裁切'}
                    </button>
                  ))}
                </div>
                <label className="block">
                  <span className="flex justify-between text-[10px] text-[#A6ABB8] mb-0.5">
                    <span>圓角</span>
                    <span className="font-numeric">{primary.borderRadius}px</span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={64}
                    value={primary.borderRadius}
                    onChange={(e) =>
                      updateElement(
                        primary.id,
                        { borderRadius: Number(e.target.value) },
                        { recordHistory: false },
                      )
                    }
                    className="obsidian-slider"
                  />
                </label>
              </div>
            )}

            {/* Table Controls */}
            {primary.type === 'table' && (
              <div className="space-y-3 pt-2 border-t border-white/10">
                <h4 className="text-xs font-semibold text-[#F4F5F7]">
                  表格結構（{primary.rows} 列 × {primary.cols} 欄）
                </h4>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={primary.rows >= MAX_TABLE_ROWS}
                    onClick={() => addTableRow(primary.id)}
                    className="min-h-[34px] rounded-lg glass-capsule text-xs text-[#F4F5F7] disabled:opacity-35 cursor-pointer"
                  >
                    + 新增列
                  </button>
                  <button
                    type="button"
                    disabled={primary.rows <= 1}
                    onClick={() => removeTableRow(primary.id)}
                    className="min-h-[34px] rounded-lg glass-capsule text-xs text-[#C5C9D4] disabled:opacity-35 cursor-pointer"
                  >
                    − 刪除列
                  </button>
                  <button
                    type="button"
                    disabled={primary.cols >= MAX_TABLE_COLS}
                    onClick={() => addTableCol(primary.id)}
                    className="min-h-[34px] rounded-lg glass-capsule text-xs text-[#F4F5F7] disabled:opacity-35 cursor-pointer"
                  >
                    + 新增欄
                  </button>
                  <button
                    type="button"
                    disabled={primary.cols <= 1}
                    onClick={() => removeTableCol(primary.id)}
                    className="min-h-[34px] rounded-lg glass-capsule text-xs text-[#C5C9D4] disabled:opacity-35 cursor-pointer"
                  >
                    − 刪除欄
                  </button>
                </div>
                <label className="flex items-center justify-between text-xs text-[#C5C9D4] cursor-pointer">
                  <span>強調首列標題</span>
                  <input
                    type="checkbox"
                    checked={primary.headerRow}
                    onChange={(e) => updateElement(primary.id, { headerRow: e.target.checked })}
                    className="accent-[#F4F5F7]"
                  />
                </label>
                <p className="text-[11px] text-[#A6ABB8]">雙擊畫布上的任意儲存格即可編輯內容。</p>
              </div>
            )}

            {/* Chart Live Data Editor */}
            {primary.type === 'chart' && (
              <div className="space-y-3 pt-2 border-t border-white/10">
                <h4 className="text-xs font-semibold text-[#F4F5F7]">圖表設定與數據</h4>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'bar', label: '柱狀' },
                      { id: 'line', label: '折線' },
                      { id: 'pie', label: '圓餅' },
                    ] as const
                  ).map((ck) => (
                    <button
                      key={ck.id}
                      type="button"
                      onClick={() => updateElement(primary.id, { chartKind: ck.id as ChartKind })}
                      className={`min-h-[32px] rounded-lg text-xs font-medium cursor-pointer ${
                        primary.chartKind === ck.id
                          ? 'bg-white/18 text-white'
                          : 'glass-capsule text-[#C5C9D4]'
                      }`}
                    >
                      {ck.label}
                    </button>
                  ))}
                </div>

                <label className="block">
                  <span className="block text-[10px] text-[#A6ABB8] mb-1">圖表標題</span>
                  <input
                    type="text"
                    value={primary.title}
                    onChange={(e) => updateElement(primary.id, { title: e.target.value })}
                    className="w-full h-8 px-2.5 rounded-lg bg-[#0B0C10] border border-white/12 text-xs text-[#F4F5F7]"
                  />
                </label>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-[#A6ABB8]">數據項目（即時重繪 SVG）</span>
                    <button
                      type="button"
                      onClick={() =>
                        updateElement(primary.id, {
                          labels: [...primary.labels, `項目 ${primary.labels.length + 1}`],
                          values: [...primary.values, 40],
                        })
                      }
                      className="text-[11px] text-[#D4A373] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" aria-hidden="true" />
                      <span>新增</span>
                    </button>
                  </div>
                  {primary.labels.map((lbl, idx) => (
                    <div key={idx} className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={lbl}
                        aria-label={`標籤 ${idx + 1}`}
                        onChange={(e) => {
                          const nextLabels = [...primary.labels];
                          nextLabels[idx] = e.target.value;
                          updateElement(primary.id, { labels: nextLabels });
                        }}
                        className="flex-1 min-w-0 h-8 px-2 rounded-lg bg-[#0B0C10] border border-white/12 text-xs text-[#F4F5F7]"
                      />
                      <input
                        type="number"
                        value={primary.values[idx] ?? 0}
                        aria-label={`數值 ${idx + 1}`}
                        onChange={(e) => {
                          const nextVals = [...primary.values];
                          const parsed = Number(e.target.value);
                          nextVals[idx] = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
                          updateElement(primary.id, { values: nextVals });
                        }}
                        className="w-20 h-8 px-2 rounded-lg bg-[#0B0C10] border border-white/12 font-numeric text-xs text-[#F4F5F7]"
                      />
                      {primary.labels.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            updateElement(primary.id, {
                              labels: primary.labels.filter((_, i) => i !== idx),
                              values: primary.values.filter((_, i) => i !== idx),
                            })
                          }
                          aria-label={`移除數據 ${lbl}`}
                          className="w-7 h-7 rounded-lg hover:bg-white/10 text-[#A6ABB8] hover:text-[#EF4444] flex items-center justify-center cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <label className="flex items-center justify-between text-xs text-[#C5C9D4] cursor-pointer">
                  <span>顯示圖例</span>
                  <input
                    type="checkbox"
                    checked={primary.showLegend}
                    onChange={(e) => updateElement(primary.id, { showLegend: e.target.checked })}
                    className="accent-[#F4F5F7]"
                  />
                </label>
              </div>
            )}

            {/* Embedded Video / Audio Controls */}
            {(primary.type === 'video' || primary.type === 'audio') && (
              <div className="space-y-2.5 pt-2 border-t border-white/10">
                <h4 className="text-xs font-semibold text-[#F4F5F7]">放映播放選項</h4>
                <label className="flex items-center justify-between text-xs text-[#C5C9D4] cursor-pointer">
                  <span>進入放映時自動播放</span>
                  <input
                    type="checkbox"
                    checked={primary.autoplayInPresent}
                    onChange={(e) =>
                      updateElement(primary.id, { autoplayInPresent: e.target.checked })
                    }
                    className="accent-[#F4F5F7]"
                  />
                </label>
                <label className="flex items-center justify-between text-xs text-[#C5C9D4] cursor-pointer">
                  <span>循環播放</span>
                  <input
                    type="checkbox"
                    checked={primary.loop}
                    onChange={(e) => updateElement(primary.id, { loop: e.target.checked })}
                    className="accent-[#F4F5F7]"
                  />
                </label>
                <label className="flex items-center justify-between text-xs text-[#C5C9D4] cursor-pointer">
                  <span>靜音</span>
                  <input
                    type="checkbox"
                    checked={primary.muted}
                    onChange={(e) => updateElement(primary.id, { muted: e.target.checked })}
                    className="accent-[#F4F5F7]"
                  />
                </label>
              </div>
            )}

            {/* Element Entrance Animation Controls */}
            <div className="space-y-2.5 pt-2 border-t border-white/10">
              <h4 className="text-xs font-semibold text-[#F4F5F7]">入場動畫</h4>
              <div className="grid grid-cols-3 gap-1">
                {ANIMATION_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      updateElement(primary.id, {
                        animation: { ...primary.animation, type: opt.id as ElementAnimationType },
                      })
                    }
                    className={`min-h-[32px] rounded-lg text-[11px] font-medium cursor-pointer ${
                      primary.animation.type === opt.id
                        ? 'bg-white/18 text-white'
                        : 'glass-capsule text-[#C5C9D4]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {primary.animation.type !== 'none' && (
                <div className="grid grid-cols-3 gap-1.5">
                  <label className="block">
                    <span className="block text-[10px] text-[#A6ABB8] mb-0.5">順序</span>
                    <input
                      type="number"
                      min={0}
                      max={20}
                      value={primary.animation.order}
                      onChange={(e) =>
                        updateElement(primary.id, {
                          animation: {
                            ...primary.animation,
                            order: Math.max(0, Number(e.target.value) || 0),
                          },
                        })
                      }
                      className="w-full h-8 px-2 rounded-lg bg-[#0B0C10] border border-white/12 font-numeric text-xs text-[#F4F5F7]"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-[10px] text-[#A6ABB8] mb-0.5">時長 ms</span>
                    <input
                      type="number"
                      step={100}
                      min={200}
                      max={2000}
                      value={primary.animation.durationMs}
                      onChange={(e) =>
                        updateElement(primary.id, {
                          animation: {
                            ...primary.animation,
                            durationMs: Math.max(200, Math.min(2000, Number(e.target.value) || 500)),
                          },
                        })
                      }
                      className="w-full h-8 px-2 rounded-lg bg-[#0B0C10] border border-white/12 font-numeric text-xs text-[#F4F5F7]"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-[10px] text-[#A6ABB8] mb-0.5">延遲 ms</span>
                    <input
                      type="number"
                      step={100}
                      min={0}
                      max={5000}
                      value={primary.animation.delayMs}
                      onChange={(e) =>
                        updateElement(primary.id, {
                          animation: {
                            ...primary.animation,
                            delayMs: Math.max(0, Math.min(5000, Number(e.target.value) || 0)),
                          },
                        })
                      }
                      className="w-full h-8 px-2 rounded-lg bg-[#0B0C10] border border-white/12 font-numeric text-xs text-[#F4F5F7]"
                    />
                  </label>
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Slide-Level Settings (No element selected) */
          <div className="space-y-4">
            {/* Aspect Ratio Selector (also convenient on mobile sheet) */}
            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-[#F4F5F7]">投影片比例</h4>
              <div className="grid grid-cols-4 gap-1">
                {ASPECT_RATIO_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAspectRatio(opt.id as SlideAspectRatio)}
                    className={`min-h-[34px] rounded-lg font-numeric text-xs font-medium cursor-pointer ${
                      aspectRatio === opt.id
                        ? 'bg-white/18 text-white border border-white/30'
                        : 'bg-[#0B0C10] border border-white/10 text-[#A6ABB8] hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Slide Background Presets & Custom Image */}
            <div className="space-y-2 pt-2 border-t border-white/10">
              <h4 className="text-xs font-semibold text-[#F4F5F7]">投影片背景</h4>
              <div className="grid grid-cols-4 gap-1.5">
                {BACKGROUND_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    title={preset.label}
                    onClick={() =>
                      updateSlideBackground({
                        kind: preset.kind,
                        color: preset.color,
                        gradientCss: preset.gradientCss,
                        gradientColors: preset.gradientColors,
                      })
                    }
                    style={{
                      background:
                        preset.kind === 'gradient' && preset.gradientCss
                          ? preset.gradientCss
                          : preset.color,
                    }}
                    className="h-9 rounded-lg border border-white/20 hover:border-white/50 cursor-pointer"
                  />
                ))}
              </div>

              <div className="flex items-center gap-2 pt-1">
                <label className="flex items-center gap-2 flex-1 rounded-xl bg-[#0B0C10] border border-white/12 px-2.5 h-9 cursor-pointer">
                  <input
                    type="color"
                    value={activeSlide?.background.color ?? '#0B0C10'}
                    onChange={(e) =>
                      updateSlideBackground({ kind: 'solid', color: e.target.value })
                    }
                    className="w-5 h-5 bg-transparent border-0 cursor-pointer"
                  />
                  <span className="text-[11px] text-[#C5C9D4]">自訂純色</span>
                </label>

                <input
                  ref={bgFileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleUploadBgImage(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => bgFileInputRef.current?.click()}
                  className="h-9 px-3 rounded-xl glass-capsule text-[11px] font-medium text-[#F4F5F7] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>背景圖</span>
                </button>
              </div>
            </div>

            {/* Slide Transition */}
            <div className="space-y-2 pt-2 border-t border-white/10">
              <h4 className="text-xs font-semibold text-[#F4F5F7]">切換轉場動畫</h4>
              <div className="grid grid-cols-2 gap-1.5">
                {TRANSITION_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateSlideTransition(opt.id as SlideTransitionType)}
                    className={`min-h-[34px] rounded-xl text-xs font-medium cursor-pointer ${
                      activeSlide?.transition === opt.id
                        ? 'bg-white/18 text-white border border-white/30'
                        : 'glass-capsule text-[#C5C9D4]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Optional Watermark Setting */}
            <div className="pt-2 border-t border-white/10">
              <label className="flex items-center justify-between gap-2 text-xs text-[#C5C9D4] cursor-pointer">
                <span>右下角 CA 品牌浮水印</span>
                <input
                  type="checkbox"
                  checked={watermarkEnabled}
                  onChange={(e) => setWatermarkEnabled(e.target.checked)}
                  className="accent-[#F4F5F7]"
                />
              </label>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
