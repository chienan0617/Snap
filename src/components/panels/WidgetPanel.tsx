import { useRef, useState, type ChangeEvent } from 'react';
import {
  ArrowLeft,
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
  Search,
  Trash2,
  Upload,
  type LucideIcon,
} from 'lucide-react';
import { COPY } from '../../constants/copy.zh-TW';
import { loadPhotoFile } from '../../engine/imageLoader';
import {
  searchStickers,
  STICKER_CATEGORIES,
  STICKER_THEMES,
  type StickerCategory,
} from '../../registries/stickers';
import { useEditorStore } from '../../store/useEditorStore';
import type { StickerKind } from '../../types/editor';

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

export function WidgetPanel() {
  const selectedLayer = useEditorStore((s) => s.selectedLayer);
  const stickerLayers = useEditorStore((s) => s.doc.stickerLayers);
  const addStickerLayer = useEditorStore((s) => s.addStickerLayer);
  const updateStickerLayer = useEditorStore((s) => s.updateStickerLayer);
  const deleteStickerLayer = useEditorStore((s) => s.deleteStickerLayer);
  const duplicateStickerLayer = useEditorStore((s) => s.duplicateStickerLayer);
  const centerStickerLayer = useEditorStore((s) => s.centerStickerLayer);
  const setSelectedLayer = useEditorStore((s) => s.setSelectedLayer);
  const showToast = useEditorStore((s) => s.showToast);

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<StickerCategory>('all');
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  const activeWidget =
    selectedLayer?.kind === 'sticker'
      ? stickerLayers.find((s) => s.id === selectedLayer.id) ?? null
      : null;

  const handleCoverUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeWidget) return;
    try {
      const loaded = await loadPhotoFile(file);
      updateStickerLayer(activeWidget.id, { coverImageSrc: loaded.src });
    } catch {
      showToast(COPY.emptyStage.invalidFile, 'error');
    }
  };

  // Mode A: Active Interactive Widget Editor
  if (activeWidget) {
    const hasSubtitle =
      activeWidget.kind === 'music' ||
      activeWidget.kind === 'date' ||
      activeWidget.kind === 'polaroid' ||
      activeWidget.kind === 'poll' ||
      activeWidget.kind === 'qa';
    const hasOptionB = activeWidget.kind === 'poll';
    const hasProgress = activeWidget.kind === 'music' || activeWidget.kind === 'poll';
    const supportsCover = activeWidget.kind === 'music' || activeWidget.kind === 'polaroid';

    return (
      <div className="space-y-4">
        <input
          ref={coverInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => void handleCoverUpload(e)}
          className="sr-only"
          aria-label={COPY.sticker.uploadCover}
        />

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setSelectedLayer(null)}
            className="min-h-[36px] px-2.5 rounded-xl glass-capsule flex items-center gap-1.5 text-xs text-[#C5C9D4] hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>{COPY.sticker.backToGallery}</span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label={COPY.text.centerText}
              onClick={() => centerStickerLayer(activeWidget.id)}
              className="w-9 h-9 rounded-xl glass-capsule flex items-center justify-center text-[#C5C9D4] hover:text-white cursor-pointer"
            >
              <Crosshair className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={COPY.text.duplicateText}
              onClick={() => duplicateStickerLayer(activeWidget.id)}
              className="w-9 h-9 rounded-xl glass-capsule flex items-center justify-center text-[#C5C9D4] hover:text-white cursor-pointer"
            >
              <Copy className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={COPY.layers.delete}
              onClick={() => deleteStickerLayer(activeWidget.id)}
              className="w-9 h-9 rounded-xl glass-capsule flex items-center justify-center text-[#EF4444] cursor-pointer"
            >
              <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        </div>

        <section className="space-y-2">
          <span className="block text-[13px] font-semibold text-[#F4F5F7]">
            {COPY.sticker.themeTitle}
          </span>
          <div className="grid grid-cols-4 gap-1.5">
            {STICKER_THEMES.map((t) => {
              const active = activeWidget.theme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => updateStickerLayer(activeWidget.id, { theme: t.id })}
                  className={`min-h-[38px] rounded-xl text-xs font-medium cursor-pointer glass-capsule ${
                    active ? 'glass-capsule-active text-white' : 'text-[#C5C9D4]'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </section>

        <section className="space-y-3">
          <div className="space-y-1">
            <label htmlFor="widget-title-input" className="block text-xs text-[#C5C9D4]">
              {COPY.sticker.titleField}
            </label>
            <input
              id="widget-title-input"
              type="text"
              value={activeWidget.title}
              onChange={(e) => updateStickerLayer(activeWidget.id, { title: e.target.value })}
              className="w-full min-h-[42px] px-3 rounded-xl bg-white/[0.08] border border-white/18 text-sm text-[#F4F5F7] placeholder:text-[#A6ABB8] focus:border-white/45 outline-none"
            />
          </div>

          {hasSubtitle && (
            <div className="space-y-1">
              <label htmlFor="widget-subtitle-input" className="block text-xs text-[#C5C9D4]">
                {COPY.sticker.subtitleField}
              </label>
              <input
                id="widget-subtitle-input"
                type="text"
                value={activeWidget.subtitle}
                onChange={(e) =>
                  updateStickerLayer(activeWidget.id, { subtitle: e.target.value })
                }
                className="w-full min-h-[42px] px-3 rounded-xl bg-white/[0.08] border border-white/18 text-sm text-[#F4F5F7] placeholder:text-[#A6ABB8] focus:border-white/45 outline-none"
              />
            </div>
          )}

          {hasOptionB && (
            <div className="space-y-1">
              <label htmlFor="widget-optionb-input" className="block text-xs text-[#C5C9D4]">
                {COPY.sticker.optionBField}
              </label>
              <input
                id="widget-optionb-input"
                type="text"
                value={activeWidget.optionB}
                onChange={(e) =>
                  updateStickerLayer(activeWidget.id, { optionB: e.target.value })
                }
                className="w-full min-h-[42px] px-3 rounded-xl bg-white/[0.08] border border-white/18 text-sm text-[#F4F5F7] placeholder:text-[#A6ABB8] focus:border-white/45 outline-none"
              />
            </div>
          )}

          {hasProgress && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="widget-progress-slider" className="text-[#C5C9D4]">
                  {COPY.sticker.progressField}
                </label>
                <span className="font-numeric text-[#F4F5F7]">{activeWidget.progress}%</span>
              </div>
              <input
                id="widget-progress-slider"
                type="range"
                min={5}
                max={95}
                step={1}
                value={activeWidget.progress}
                onChange={(e) =>
                  updateStickerLayer(activeWidget.id, { progress: Number(e.target.value) })
                }
                className="obsidian-slider"
              />
            </div>
          )}

          {supportsCover && (
            <div className="pt-1 space-y-2">
              <button
                type="button"
                onClick={() => coverInputRef.current?.click()}
                className="w-full min-h-[42px] px-3 rounded-xl glass-capsule flex items-center justify-center gap-2 text-xs font-medium text-[#F4F5F7] cursor-pointer"
              >
                <Upload className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>{COPY.sticker.uploadCover}</span>
              </button>
              {activeWidget.coverImageSrc && (
                <button
                  type="button"
                  onClick={() => updateStickerLayer(activeWidget.id, { coverImageSrc: null })}
                  className="w-full min-h-[36px] text-xs text-[#C5C9D4] hover:text-white cursor-pointer"
                >
                  {COPY.sticker.removeCover}
                </button>
              )}
            </div>
          )}
        </section>
      </div>
    );
  }

  // Mode B: Interactive Story Widgets Gallery (地點、提及、主題、音樂、日期、拍立得、投票、問答)
  const filteredWidgets = searchStickers(query, category);

  return (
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
          aria-label={COPY.sticker.searchPlaceholder}
          className="w-full min-h-[38px] pl-8 pr-2.5 rounded-xl bg-white/[0.08] border border-white/16 text-xs text-[#F4F5F7] placeholder:text-[#A6ABB8] focus:border-white/40 outline-none"
        />
      </div>

      {/* Category Filter Pills */}
      <div className="grid grid-cols-4 gap-1.5">
        {STICKER_CATEGORIES.map((cat) => {
          const active = category === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              aria-pressed={active}
              onClick={() => setCategory(cat.id)}
              className={`min-h-[32px] px-1.5 rounded-full text-[11px] font-medium truncate cursor-pointer glass-capsule ${
                active ? 'glass-capsule-active text-white' : 'text-[#C5C9D4]'
              }`}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {/* Compact 2-col Grid: All 8 interactive cards */}
      {filteredWidgets.length === 0 ? (
        <p className="text-xs leading-relaxed text-[#C5C9D4] py-4 text-center">
          {COPY.sticker.emptySearch}
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {filteredWidgets.map((item) => {
            const Icon = WIDGET_ICONS[item.kind];
            return (
              <button
                key={item.kind}
                type="button"
                onClick={() => {
                  addStickerLayer(item.kind);
                  showToast(COPY.toasts.stickerAdded);
                }}
                className="min-h-[58px] px-2.5 py-2 rounded-xl glass-capsule flex items-center gap-2 text-left cursor-pointer"
              >
                <Icon className="w-4 h-4 text-[#F4F5F7] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <div className="min-w-0">
                  <span className="block text-xs font-semibold text-[#F4F5F7] leading-tight truncate">
                    {item.label}
                  </span>
                  <span className="block mt-0.5 text-[11px] text-[#C5C9D4] truncate">
                    {item.defaults.title}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
