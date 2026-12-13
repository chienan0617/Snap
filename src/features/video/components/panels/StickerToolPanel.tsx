import { useRef, useState, type ChangeEvent, type JSX } from 'react';
import {
  AtSign,
  BarChart2,
  Calendar,
  Camera,
  Copy,
  Crosshair,
  Hash,
  MapPin,
  MessageSquare,
  Music2,
  Scissors,
  Search,
  Sticker,
  Trash2,
  Upload,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  searchStickers,
  STICKER_CATEGORIES,
  STICKER_THEMES,
  type StickerCategory,
  type StickerDefinition,
} from '../../../../registries/stickers';
import { MAX_SAVED_CUTOUTS } from '../../../../storage/cutoutLibraryStore';
import type { StickerKind } from '../../../../types/editor';
import { OVERLAY_ENTER_ANIMATIONS } from '../../constants/videoConfig';
import type { VideoCutoutStickerItem } from '../../hooks/useVideoMediaActions';
import { useVideoStore } from '../../store/useVideoStore';

const WIDGET_ICONS: Record<StickerKind, LucideIcon> = {
  location: MapPin,
  mention: AtSign,
  hashtag: Hash,
  music: Music2,
  date: Calendar,
  polaroid: Camera,
  poll: BarChart2,
  qa: MessageSquare,
};

function makeStickerId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

interface StickerToolPanelProps {
  cutoutStickers: VideoCutoutStickerItem[];
  onRequestCreateCutout: () => void;
  onRequestImportStickerImage: () => void;
  onDeleteCutoutFromLibrary: (id: string) => void;
  onReadImageAsDataUrl: (file: File) => Promise<string | null>;
}

/**
 * Shared Photo Editor Sticker Library inside Video Studio:
 *   1. 我的去背貼圖 (shared `cutoutLibraryStore` + direct AI cutout creation + PNG upload)
 *   2. 互動貼圖卡片庫 (shared `STICKER_REGISTRY`: 地點、@提及、#標籤、音樂卡、日期、拍立得、投票、問答)
 */
export function StickerToolPanel({
  cutoutStickers,
  onRequestCreateCutout,
  onRequestImportStickerImage,
  onDeleteCutoutFromLibrary,
  onReadImageAsDataUrl,
}: StickerToolPanelProps): JSX.Element {
  const [subTab, setSubTab] = useState<'cutout' | 'cards'>('cutout');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<StickerCategory>('all');
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  const overlays = useVideoStore((s) => s.payload.overlays);
  const currentTimeMs = useVideoStore((s) => s.currentTimeMs);
  const totalDurationMs = useVideoStore((s) => s.totalDurationMs);
  const selectedItem = useVideoStore((s) => s.selectedItem);

  const addOverlay = useVideoStore((s) => s.addOverlay);
  const updateOverlay = useVideoStore((s) => s.updateOverlay);
  const duplicateOverlay = useVideoStore((s) => s.duplicateOverlay);
  const removeOverlay = useVideoStore((s) => s.removeOverlay);
  const showToast = useVideoStore((s) => s.showToast);

  const selectedStickerOverlay =
    selectedItem?.kind === 'overlay'
      ? (overlays.find(
          (o) =>
            o.id === selectedItem.id &&
            (o.payload.type === 'sticker' || o.payload.type === 'widget-sticker'),
        ) ?? null)
      : null;

  const handleInsertCutout = (imageUrl: string, label: string) => {
    const startMs = Math.min(currentTimeMs, Math.max(0, totalDurationMs - 500));
    const endMs = Math.min(Math.max(totalDurationMs, 3000), startMs + 2500);
    addOverlay({
      id: makeStickerId('stk'),
      kind: 'sticker',
      startMs,
      endMs,
      x: 0.5,
      y: 0.5,
      scale: 1,
      rotationDeg: 0,
      opacity: 1,
      enterAnimation: 'pop',
      exitAnimation: 'fade',
      payload: {
        type: 'sticker',
        imageUrl,
        label,
      },
    });
    showToast(`已加入貼圖「${label}」`, 'success');
  };

  const handleInsertWidgetSticker = (def: StickerDefinition) => {
    const startMs = Math.min(currentTimeMs, Math.max(0, totalDurationMs - 500));
    const endMs = Math.min(Math.max(totalDurationMs, 3000), startMs + 3000);
    addOverlay({
      id: makeStickerId('wgt'),
      kind: 'widget-sticker',
      startMs,
      endMs,
      x: 0.5,
      y: 0.5,
      scale: 1,
      rotationDeg: 0,
      opacity: 1,
      enterAnimation: 'pop',
      exitAnimation: 'fade',
      payload: {
        type: 'widget-sticker',
        kind: def.defaults.kind,
        theme: def.defaults.theme,
        title: def.defaults.title,
        subtitle: def.defaults.subtitle,
        optionB: def.defaults.optionB,
        progress: def.defaults.progress,
        accentColor: def.defaults.accentColor,
        coverImageSrc: def.defaults.coverImageSrc,
      },
    });
    showToast(`已加入「${def.label}」貼圖`, 'success');
  };

  const handleWidgetCoverUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedStickerOverlay || selectedStickerOverlay.payload.type !== 'widget-sticker') {
      return;
    }
    const dataUrl = await onReadImageAsDataUrl(file);
    if (!dataUrl) {
      showToast('無法讀取封面圖片，請換一張圖片。', 'error');
      return;
    }
    updateOverlay(selectedStickerOverlay.id, {
      payload: {
        ...selectedStickerOverlay.payload,
        coverImageSrc: dataUrl,
      },
    });
    showToast('已更新卡片封面圖片', 'success');
  };

  const filteredCards = searchStickers(query, category);

  return (
    <div className="space-y-4">
      <input
        ref={coverInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => void handleWidgetCoverUpload(e)}
        className="sr-only"
        aria-label="上傳互動貼圖封面圖片"
      />

      {/* Photo Editor Shared Sticker Library Sub-tabs */}
      <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#161922] border border-white/10">
        <button
          type="button"
          aria-pressed={subTab === 'cutout'}
          onClick={() => setSubTab('cutout')}
          className={`min-h-[34px] rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer ${
            subTab === 'cutout' ? 'bg-white/18 text-white' : 'text-[#A6ABB8] hover:text-white'
          }`}
        >
          <span>去背貼圖庫</span>
          <span className="font-numeric text-[10px] opacity-80">{cutoutStickers.length}</span>
        </button>
        <button
          type="button"
          aria-pressed={subTab === 'cards'}
          onClick={() => setSubTab('cards')}
          className={`min-h-[34px] rounded-lg text-xs font-medium cursor-pointer ${
            subTab === 'cards' ? 'bg-white/18 text-white' : 'text-[#A6ABB8] hover:text-white'
          }`}
        >
          互動貼圖卡片
        </button>
      </div>

      {subTab === 'cutout' ? (
        <div className="space-y-3">
          <button
            type="button"
            onClick={onRequestCreateCutout}
            className="w-full min-h-[42px] px-3 rounded-xl btn-primary-ivory text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Scissors className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
            <span>選擇照片製作去背貼圖</span>
          </button>

          <button
            type="button"
            onClick={onRequestImportStickerImage}
            className="w-full min-h-[38px] px-3 rounded-xl glass-capsule text-xs font-medium text-[#F4F5F7] inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>直接匯入本機 PNG／WebP 貼圖</span>
          </button>

          <section className="pt-2 border-t border-white/10 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#F4F5F7]">我的去背貼圖（共用修圖庫）</span>
              <span className="font-numeric text-[11px] text-[#A6ABB8]">
                {cutoutStickers.length}/{MAX_SAVED_CUTOUTS}
              </span>
            </div>

            {cutoutStickers.length === 0 ? (
              <div className="rounded-xl bg-[#161922] border border-white/10 px-4 py-6 text-center space-y-2">
                <Sticker className="w-6 h-6 text-[#C5C9D4] mx-auto" strokeWidth={1.6} aria-hidden="true" />
                <p className="text-xs font-medium text-[#F4F5F7]">尚無已收藏的去背貼圖</p>
                <p className="text-[11px] text-[#A6ABB8] leading-relaxed">
                  點擊上方「選擇照片製作去背貼圖」，或在修圖工作室收藏貼圖後，皆會即時同步於此。
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {cutoutStickers.map((stk, idx) => (
                  <div
                    key={stk.id}
                    className="relative group aspect-square rounded-xl cutout-checkerboard border border-white/16 hover:border-white/42 transition-colors overflow-hidden"
                  >
                    <button
                      type="button"
                      aria-label={`套用去背貼圖 ${idx + 1}`}
                      onClick={() => handleInsertCutout(stk.previewUrl, `去背貼圖 ${idx + 1}`)}
                      className="w-full h-full p-1.5 flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
                    >
                      <img
                        src={stk.previewUrl}
                        alt={`去背貼圖 ${idx + 1}`}
                        className="max-w-full max-h-full object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.55)]"
                      />
                    </button>
                    <button
                      type="button"
                      aria-label={`從貼圖庫刪除去背貼圖 ${idx + 1}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteCutoutFromLibrary(stk.id);
                      }}
                      className="absolute top-1 right-1 w-5 h-5 rounded-full bg-[#0B0C10]/85 border border-white/25 text-white opacity-0 group-hover:opacity-100 focus:opacity-100 flex items-center justify-center transition-opacity cursor-pointer"
                    >
                      <X className="w-3 h-3" strokeWidth={2.2} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : (
        /* Shared Photo Editor Interactive Cards Gallery */
        <div className="space-y-3">
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-[#C5C9D4] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜尋地點、主題、投票、音樂…"
              aria-label="搜尋圖片編輯貼圖庫"
              className="w-full min-h-[36px] pl-8 pr-2.5 rounded-xl bg-white/[0.08] border border-white/16 text-xs text-[#F4F5F7] placeholder:text-[#A6ABB8] focus:border-white/40 outline-none"
            />
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {STICKER_CATEGORIES.map((cat) => {
              const active = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setCategory(cat.id)}
                  className={`min-h-[30px] px-1 rounded-full text-[11px] font-medium truncate cursor-pointer glass-capsule ${
                    active ? 'glass-capsule-active text-white' : 'text-[#C5C9D4]'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          {filteredCards.length === 0 ? (
            <p className="text-xs text-[#A6ABB8] text-center py-4">找不到符合條件的貼圖卡片</p>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {filteredCards.map((item) => {
                const Icon = WIDGET_ICONS[item.kind];
                return (
                  <button
                    key={item.kind}
                    type="button"
                    onClick={() => handleInsertWidgetSticker(item)}
                    className="min-h-[54px] px-2.5 py-2 rounded-xl glass-capsule flex items-center gap-2 text-left cursor-pointer"
                  >
                    <Icon className="w-4 h-4 text-[#F4F5F7] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <div className="min-w-0">
                      <span className="block text-xs font-semibold text-[#F4F5F7] leading-tight truncate">
                        {item.label}
                      </span>
                      <span className="block mt-0.5 text-[10px] text-[#C5C9D4] truncate">
                        {item.defaults.title}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Selected Sticker / Widget-Sticker Inspector */}
      {selectedStickerOverlay && (
        <div className="rounded-xl bg-[#161922] border border-[#9FB3C8]/35 p-3 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#CBD8E6]">
              {selectedStickerOverlay.payload.type === 'widget-sticker'
                ? '編輯互動貼圖卡片'
                : '編輯去背貼圖'}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="置中貼圖"
                onClick={() => updateOverlay(selectedStickerOverlay.id, { x: 0.5, y: 0.5 })}
                className="p-1.5 rounded-lg text-[#C5C9D4] hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="複製貼圖"
                onClick={() => {
                  duplicateOverlay(selectedStickerOverlay.id);
                  showToast('已複製貼圖', 'success');
                }}
                className="p-1.5 rounded-lg text-[#C5C9D4] hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="刪除此貼圖"
                onClick={() => {
                  removeOverlay(selectedStickerOverlay.id);
                  showToast('已刪除貼圖');
                }}
                className="p-1.5 rounded-lg text-[#FCA5A5] hover:bg-[#EF4444]/20 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Photo Editor Widget Sticker Fields */}
          {selectedStickerOverlay.payload.type === 'widget-sticker' && (() => {
            const w = selectedStickerOverlay.payload;
            const hasSubtitle =
              w.kind === 'music' ||
              w.kind === 'date' ||
              w.kind === 'polaroid' ||
              w.kind === 'poll' ||
              w.kind === 'qa';
            const hasOptionB = w.kind === 'poll';
            const hasProgress = w.kind === 'music' || w.kind === 'poll';
            const supportsCover = w.kind === 'music' || w.kind === 'polaroid';

            return (
              <div className="space-y-2.5">
                <div className="grid grid-cols-4 gap-1">
                  {STICKER_THEMES.map((t) => {
                    const active = w.theme === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          updateOverlay(selectedStickerOverlay.id, {
                            payload: { ...w, theme: t.id },
                          })
                        }
                        className={`min-h-[32px] rounded-lg text-[11px] font-medium cursor-pointer ${
                          active
                            ? 'bg-white/22 text-white border border-white/35'
                            : 'bg-white/[0.05] text-[#C5C9D4] border border-white/10'
                        }`}
                      >
                        {t.label}
                      </button>
                    );
                  })}
                </div>

                <label className="block space-y-1">
                  <span className="block text-[11px] text-[#C5C9D4]">主標題</span>
                  <input
                    type="text"
                    value={w.title}
                    onChange={(e) =>
                      updateOverlay(selectedStickerOverlay.id, {
                        payload: { ...w, title: e.target.value },
                      })
                    }
                    className="w-full h-9 px-2.5 rounded-lg bg-[#0E1015] border border-white/15 text-xs text-[#F4F5F7]"
                  />
                </label>

                {hasSubtitle && (
                  <label className="block space-y-1">
                    <span className="block text-[11px] text-[#C5C9D4]">
                      {w.kind === 'poll' ? '選項 A' : '副標題／說明'}
                    </span>
                    <input
                      type="text"
                      value={w.subtitle}
                      onChange={(e) =>
                        updateOverlay(selectedStickerOverlay.id, {
                          payload: { ...w, subtitle: e.target.value },
                        })
                      }
                      className="w-full h-9 px-2.5 rounded-lg bg-[#0E1015] border border-white/15 text-xs text-[#F4F5F7]"
                    />
                  </label>
                )}

                {hasOptionB && (
                  <label className="block space-y-1">
                    <span className="block text-[11px] text-[#C5C9D4]">選項 B</span>
                    <input
                      type="text"
                      value={w.optionB}
                      onChange={(e) =>
                        updateOverlay(selectedStickerOverlay.id, {
                          payload: { ...w, optionB: e.target.value },
                        })
                      }
                      className="w-full h-9 px-2.5 rounded-lg bg-[#0E1015] border border-white/15 text-xs text-[#F4F5F7]"
                    />
                  </label>
                )}

                {hasProgress && (
                  <div className="space-y-0.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[#C5C9D4]">進度／比例</span>
                      <span className="font-numeric text-[#F4F5F7]">{w.progress}%</span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={95}
                      step={1}
                      value={w.progress}
                      aria-label="卡片進度比例"
                      onChange={(e) =>
                        updateOverlay(selectedStickerOverlay.id, {
                          payload: { ...w, progress: Number(e.target.value) },
                        })
                      }
                      className="obsidian-slider"
                    />
                  </div>
                )}

                {supportsCover && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => coverInputRef.current?.click()}
                      className="flex-1 min-h-[34px] px-2.5 rounded-lg glass-capsule text-[11px] text-[#F4F5F7] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>更換卡片內圖</span>
                    </button>
                    {w.coverImageSrc && (
                      <button
                        type="button"
                        onClick={() =>
                          updateOverlay(selectedStickerOverlay.id, {
                            payload: { ...w, coverImageSrc: null },
                          })
                        }
                        className="min-h-[34px] px-2.5 rounded-lg bg-white/[0.06] text-[11px] text-[#C5C9D4] hover:text-white cursor-pointer"
                      >
                        移除
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Enter Animation */}
          <div className="space-y-1">
            <span className="block text-[11px] text-[#C5C9D4]">進場動態</span>
            <div className="grid grid-cols-4 gap-1">
              {OVERLAY_ENTER_ANIMATIONS.filter((a) => a.id !== 'typewriter').map((anim) => {
                const active = (selectedStickerOverlay.enterAnimation ?? 'none') === anim.id;
                return (
                  <button
                    key={anim.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      updateOverlay(selectedStickerOverlay.id, { enterAnimation: anim.id })
                    }
                    className={`min-h-[30px] rounded-lg text-[10px] font-medium cursor-pointer ${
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
                value={Number((selectedStickerOverlay.startMs / 1000).toFixed(1))}
                onChange={(e) => {
                  const sec = Number(e.target.value);
                  if (Number.isFinite(sec)) {
                    updateOverlay(selectedStickerOverlay.id, {
                      startMs: Math.round(sec * 1000),
                    });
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
                value={Number((selectedStickerOverlay.endMs / 1000).toFixed(1))}
                onChange={(e) => {
                  const sec = Number(e.target.value);
                  if (Number.isFinite(sec)) {
                    updateOverlay(selectedStickerOverlay.id, {
                      endMs: Math.round(sec * 1000),
                    });
                  }
                }}
                className="w-full h-9 px-2.5 rounded-lg bg-[#0E1015] border border-white/15 font-numeric text-xs text-[#F4F5F7]"
              />
            </label>
          </div>

          {/* Scale / Rotation / Opacity */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-0.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#C5C9D4]">縮放</span>
                <span className="font-numeric text-[#F4F5F7]">
                  {Math.round(selectedStickerOverlay.scale * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={25}
                max={250}
                step={5}
                value={Math.round(selectedStickerOverlay.scale * 100)}
                aria-label="貼圖縮放倍率"
                onChange={(e) =>
                  updateOverlay(selectedStickerOverlay.id, { scale: Number(e.target.value) / 100 })
                }
                className="obsidian-slider"
              />
            </div>

            <div className="space-y-0.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#C5C9D4]">旋轉</span>
                <span className="font-numeric text-[#F4F5F7]">
                  {Math.round(selectedStickerOverlay.rotationDeg)}°
                </span>
              </div>
              <input
                type="range"
                min={-180}
                max={180}
                step={1}
                value={Math.round(selectedStickerOverlay.rotationDeg)}
                aria-label="貼圖旋轉角度"
                onChange={(e) =>
                  updateOverlay(selectedStickerOverlay.id, { rotationDeg: Number(e.target.value) })
                }
                className="obsidian-slider"
              />
            </div>
          </div>

          <div className="space-y-0.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#C5C9D4]">不透明度</span>
              <span className="font-numeric text-[#F4F5F7]">
                {Math.round(selectedStickerOverlay.opacity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={10}
              max={100}
              step={2}
              value={Math.round(selectedStickerOverlay.opacity * 100)}
              aria-label="貼圖不透明度"
              onChange={(e) =>
                updateOverlay(selectedStickerOverlay.id, { opacity: Number(e.target.value) / 100 })
              }
              className="obsidian-slider"
            />
          </div>
        </div>
      )}
    </div>
  );
}
