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
  ImagePlus,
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
import type { PipMaskShape, StickerKind } from '../../types/editor';

const STICKER_ICONS: Record<StickerKind, LucideIcon> = {
  location: MapPin,
  mention: AtSign,
  hashtag: Hash,
  music: Music2,
  date: Calendar,
  polaroid: Camera,
  poll: BarChart2,
  qa: MessageSquare,
};

const PIP_MASKS: readonly { id: PipMaskShape; label: string }[] = [
  { id: 'rounded', label: COPY.sticker.pipMasks.rounded },
  { id: 'circle', label: COPY.sticker.pipMasks.circle },
  { id: 'heart', label: COPY.sticker.pipMasks.heart },
  { id: 'polaroid', label: COPY.sticker.pipMasks.polaroid },
];

interface StickerPanelProps {
  onRequestPipUpload: () => void;
}

export function StickerPanel({ onRequestPipUpload }: StickerPanelProps) {
  const selectedLayer = useEditorStore((s) => s.selectedLayer);
  const stickerLayers = useEditorStore((s) => s.doc.stickerLayers);
  const pipLayers = useEditorStore((s) => s.doc.pipLayers);
  const addStickerLayer = useEditorStore((s) => s.addStickerLayer);
  const updateStickerLayer = useEditorStore((s) => s.updateStickerLayer);
  const deleteStickerLayer = useEditorStore((s) => s.deleteStickerLayer);
  const duplicateStickerLayer = useEditorStore((s) => s.duplicateStickerLayer);
  const centerStickerLayer = useEditorStore((s) => s.centerStickerLayer);
  const updatePipLayer = useEditorStore((s) => s.updatePipLayer);
  const deletePipLayer = useEditorStore((s) => s.deletePipLayer);
  const duplicatePipLayer = useEditorStore((s) => s.duplicatePipLayer);
  const centerPipLayer = useEditorStore((s) => s.centerPipLayer);
  const setSelectedLayer = useEditorStore((s) => s.setSelectedLayer);
  const showToast = useEditorStore((s) => s.showToast);

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<StickerCategory>('all');
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  const activeSticker =
    selectedLayer?.kind === 'sticker'
      ? stickerLayers.find((s) => s.id === selectedLayer.id) ?? null
      : null;

  const activePip =
    selectedLayer?.kind === 'pip'
      ? pipLayers.find((p) => p.id === selectedLayer.id) ?? null
      : null;

  const handleCoverUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeSticker) return;
    try {
      const loaded = await loadPhotoFile(file);
      updateStickerLayer(activeSticker.id, { coverImageSrc: loaded.src });
    } catch {
      showToast(COPY.emptyStage.invalidFile, 'error');
    }
  };

  // Mode A: Active Sticker Editor
  if (activeSticker) {
    const hasSubtitle =
      activeSticker.kind === 'music' ||
      activeSticker.kind === 'date' ||
      activeSticker.kind === 'polaroid' ||
      activeSticker.kind === 'poll' ||
      activeSticker.kind === 'qa';
    const hasOptionB = activeSticker.kind === 'poll';
    const hasProgress = activeSticker.kind === 'music' || activeSticker.kind === 'poll';
    const supportsCover = activeSticker.kind === 'music' || activeSticker.kind === 'polaroid';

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
            className="min-h-[36px] px-2.5 rounded-xl glass-capsule flex items-center gap-1.5 text-xs text-[#B4B8C2] hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>{COPY.sticker.backToGallery}</span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label={COPY.text.centerText}
              onClick={() => centerStickerLayer(activeSticker.id)}
              className="w-9 h-9 rounded-xl glass-capsule flex items-center justify-center text-[#B4B8C2] cursor-pointer"
            >
              <Crosshair className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={COPY.text.duplicateText}
              onClick={() => duplicateStickerLayer(activeSticker.id)}
              className="w-9 h-9 rounded-xl glass-capsule flex items-center justify-center text-[#B4B8C2] cursor-pointer"
            >
              <Copy className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={COPY.layers.delete}
              onClick={() => deleteStickerLayer(activeSticker.id)}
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
              const active = activeSticker.theme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => updateStickerLayer(activeSticker.id, { theme: t.id })}
                  className={`min-h-[38px] rounded-xl text-xs font-medium cursor-pointer glass-capsule ${
                    active ? 'glass-capsule-active text-white' : 'text-[#B4B8C2]'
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
            <label htmlFor="sticker-title-input" className="block text-xs text-[#B4B8C2]">
              {COPY.sticker.titleField}
            </label>
            <input
              id="sticker-title-input"
              type="text"
              value={activeSticker.title}
              onChange={(e) => updateStickerLayer(activeSticker.id, { title: e.target.value })}
              className="w-full min-h-[42px] px-3 rounded-xl bg-white/[0.06] border border-white/15 text-sm text-[#F4F5F7] placeholder:text-[#A6ABB8] focus:border-white/40 outline-none"
            />
          </div>

          {hasSubtitle && (
            <div className="space-y-1">
              <label htmlFor="sticker-subtitle-input" className="block text-xs text-[#B4B8C2]">
                {COPY.sticker.subtitleField}
              </label>
              <input
                id="sticker-subtitle-input"
                type="text"
                value={activeSticker.subtitle}
                onChange={(e) =>
                  updateStickerLayer(activeSticker.id, { subtitle: e.target.value })
                }
                className="w-full min-h-[42px] px-3 rounded-xl bg-white/[0.06] border border-white/15 text-sm text-[#F4F5F7] placeholder:text-[#A6ABB8] focus:border-white/40 outline-none"
              />
            </div>
          )}

          {hasOptionB && (
            <div className="space-y-1">
              <label htmlFor="sticker-optionb-input" className="block text-xs text-[#B4B8C2]">
                {COPY.sticker.optionBField}
              </label>
              <input
                id="sticker-optionb-input"
                type="text"
                value={activeSticker.optionB}
                onChange={(e) =>
                  updateStickerLayer(activeSticker.id, { optionB: e.target.value })
                }
                className="w-full min-h-[42px] px-3 rounded-xl bg-white/[0.06] border border-white/15 text-sm text-[#F4F5F7] placeholder:text-[#A6ABB8] focus:border-white/40 outline-none"
              />
            </div>
          )}

          {hasProgress && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="sticker-progress-slider" className="text-[#B4B8C2]">
                  {COPY.sticker.progressField}
                </label>
                <span className="font-numeric text-[#F4F5F7]">{activeSticker.progress}%</span>
              </div>
              <input
                id="sticker-progress-slider"
                type="range"
                min={5}
                max={95}
                step={1}
                value={activeSticker.progress}
                onChange={(e) =>
                  updateStickerLayer(activeSticker.id, { progress: Number(e.target.value) })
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
              {activeSticker.coverImageSrc && (
                <button
                  type="button"
                  onClick={() => updateStickerLayer(activeSticker.id, { coverImageSrc: null })}
                  className="w-full min-h-[36px] text-xs text-[#A6ABB8] hover:text-white cursor-pointer"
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

  // Mode B: Active PiP Foreground Photo Editor
  if (activePip) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setSelectedLayer(null)}
            className="min-h-[36px] px-2.5 rounded-xl glass-capsule flex items-center gap-1.5 text-xs text-[#B4B8C2] hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>{COPY.sticker.backToGallery}</span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label={COPY.text.centerText}
              onClick={() => centerPipLayer(activePip.id)}
              className="w-9 h-9 rounded-xl glass-capsule flex items-center justify-center text-[#B4B8C2] cursor-pointer"
            >
              <Crosshair className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={COPY.text.duplicateText}
              onClick={() => duplicatePipLayer(activePip.id)}
              className="w-9 h-9 rounded-xl glass-capsule flex items-center justify-center text-[#B4B8C2] cursor-pointer"
            >
              <Copy className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={COPY.layers.delete}
              onClick={() => deletePipLayer(activePip.id)}
              className="w-9 h-9 rounded-xl glass-capsule flex items-center justify-center text-[#EF4444] cursor-pointer"
            >
              <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        </div>

        <section className="space-y-2">
          <span className="block text-[13px] font-semibold text-[#F4F5F7]">
            {COPY.sticker.pipMaskTitle}
          </span>
          <div className="grid grid-cols-2 gap-2">
            {PIP_MASKS.map((mask) => {
              const active = activePip.mask === mask.id;
              return (
                <button
                  key={mask.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => updatePipLayer(activePip.id, { mask: mask.id })}
                  className={`min-h-[42px] px-3 rounded-xl text-xs font-medium cursor-pointer glass-capsule ${
                    active ? 'glass-capsule-active text-white' : 'text-[#B4B8C2]'
                  }`}
                >
                  {mask.label}
                </button>
              );
            })}
          </div>
        </section>

        {activePip.mask === 'polaroid' && (
          <div className="space-y-1">
            <label htmlFor="pip-caption-input" className="block text-xs text-[#B4B8C2]">
              {COPY.sticker.pipCaptionLabel}
            </label>
            <input
              id="pip-caption-input"
              type="text"
              value={activePip.caption}
              onChange={(e) => updatePipLayer(activePip.id, { caption: e.target.value })}
              className="w-full min-h-[42px] px-3 rounded-xl bg-white/[0.06] border border-white/15 text-sm text-[#F4F5F7] focus:border-white/40 outline-none"
            />
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            aria-pressed={activePip.shadow}
            onClick={() => updatePipLayer(activePip.id, { shadow: !activePip.shadow })}
            className={`min-h-[42px] px-3 rounded-xl text-xs font-medium cursor-pointer glass-capsule ${
              activePip.shadow ? 'glass-capsule-active text-white' : 'text-[#B4B8C2]'
            }`}
          >
            {COPY.sticker.pipShadow}
          </button>
          <button
            type="button"
            aria-pressed={activePip.border}
            onClick={() => updatePipLayer(activePip.id, { border: !activePip.border })}
            className={`min-h-[42px] px-3 rounded-xl text-xs font-medium cursor-pointer glass-capsule ${
              activePip.border ? 'glass-capsule-active text-white' : 'text-[#B4B8C2]'
            }`}
          >
            {COPY.sticker.pipBorder}
          </button>
        </div>
      </div>
    );
  }

  // Mode C: Compact zero-scroll Sticker Registry Gallery & PiP Importer
  const filteredStickers = searchStickers(query, category);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search
            className="w-3.5 h-3.5 text-[#A6ABB8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜尋貼圖…"
            aria-label={COPY.sticker.searchPlaceholder}
            className="w-full min-h-[38px] pl-8 pr-2.5 rounded-xl bg-white/[0.06] border border-white/12 text-xs text-[#F4F5F7] placeholder:text-[#A6ABB8] focus:border-white/35 outline-none"
          />
        </div>
        <button
          type="button"
          onClick={onRequestPipUpload}
          className="shrink-0 min-h-[38px] px-3 rounded-xl btn-primary-ivory text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          <ImagePlus className="w-3.5 h-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span>疊加相片</span>
        </button>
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

      {/* Compact 2-col Grid: All 8 stickers fit immediately without scrolling */}
      {filteredStickers.length === 0 ? (
        <p className="text-xs leading-relaxed text-[#A6ABB8] py-4 text-center">
          {COPY.sticker.emptySearch}
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {filteredStickers.map((item) => {
            const Icon = STICKER_ICONS[item.kind];
            return (
              <button
                key={item.kind}
                type="button"
                onClick={() => {
                  addStickerLayer(item.kind);
                  showToast(COPY.toasts.stickerAdded);
                }}
                className="min-h-[56px] px-2.5 py-2 rounded-xl glass-capsule flex items-center gap-2 text-left cursor-pointer"
              >
                <Icon className="w-4 h-4 text-[#F4F5F7] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <div className="min-w-0">
                  <span className="block text-xs font-semibold text-[#F4F5F7] leading-tight truncate">
                    {item.label}
                  </span>
                  <span className="block mt-0.5 text-[11px] text-[#A6ABB8] truncate">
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
