import { useRef, useState, type ChangeEvent } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  AtSign,
  BarChart2,
  Calendar,
  Camera,
  Copy,
  Crop,
  Crosshair,
  Eraser,
  Eye,
  EyeOff,
  Hash,
  Highlighter,
  Image as ImageIcon,
  ImagePlus,
  LayoutGrid,
  Lock,
  MapPin,
  Maximize2,
  MessageSquare,
  Minimize2,
  Music2,
  PenTool,
  Pipette,
  RotateCcw,
  RotateCw,
  Scissors,
  Search,
  Sparkles,
  Sticker,
  Trash2,
  Type,
  Unlock,
  Upload,
  X,
  type LucideIcon,
} from 'lucide-react';
import { ENABLE_LOCAL_CUTOUT_MODEL } from '../../addons/sticker-cutout';
import { COPY } from '../../constants/copy.zh-TW';
import { dataUrlToBlob } from '../../engine/cutoutProcessor';
import { hasActiveAdjustments } from '../../engine/filterPipeline';
import { loadPhotoFile } from '../../engine/imageLoader';
import { FILTER_REGISTRY } from '../../registries/filters';
import { RATIO_REGISTRY } from '../../registries/ratios';
import {
  getStickerDefinition,
  searchStickers,
  STICKER_CATEGORIES,
  STICKER_THEMES,
  type StickerCategory,
} from '../../registries/stickers';
import { MAX_SAVED_CUTOUTS } from '../../storage/cutoutLibraryStore';
import { STUDIO_CLASSIC_SWATCHES, useEditorStore } from '../../store/useEditorStore';
import type {
  BackgroundMode,
  BrushMode,
  StickerKind,
  ToneAdjustments,
} from '../../types/editor';
import { StudioColorTrigger } from '../ui/StudioColorPicker';

interface MobileToolHudProps {
  onRequestUpload: () => void;
  onRequestPipUpload: () => void;
  onRequestCutoutUpload: () => void;
  onRemoveCutoutFromLibrary: (id: string) => Promise<void>;
}

const ADJUSTMENT_ITEMS: readonly {
  key: keyof ToneAdjustments;
  label: string;
  min: number;
  max: number;
}[] = [
  { key: 'brightness', label: '亮度', min: -50, max: 50 },
  { key: 'contrast', label: '對比', min: -50, max: 50 },
  { key: 'saturation', label: '飽和', min: -100, max: 100 },
  { key: 'temperature', label: '色溫', min: -50, max: 50 },
  { key: 'vignette', label: '暗角', min: 0, max: 100 },
  { key: 'grain', label: '顆粒', min: 0, max: 100 },
];

const BRUSH_MODES: readonly { id: BrushMode; label: string; Icon: LucideIcon }[] = [
  { id: 'marker', label: '麥克筆', Icon: PenTool },
  { id: 'highlighter', label: '螢光', Icon: Highlighter },
  { id: 'neon', label: '霓虹', Icon: Sparkles },
  { id: 'eraser', label: '擦除', Icon: Eraser },
];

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

const BG_MODES: readonly { id: BackgroundMode; label: string }[] = [
  { id: 'smart-gradient', label: '智慧漸層' },
  { id: 'solid', label: '純色' },
  { id: 'custom-gradient', label: '自訂漸層' },
  { id: 'blur', label: '原圖模糊' },
];

/**
 * Zero-shift floating edge HUD anchored directly over the canvas on Mobile (< 768px).
 * - Text editing is unified in ImeTextOverlay (no separate duplicate text bottom HUD).
 * - Left vertical sliders are bare & container-less directly on the image.
 * - Every tool includes an unmistakable frosted Close button.
 */
export function MobileToolHud({
  onRequestUpload,
  onRequestPipUpload,
  onRequestCutoutUpload,
  onRemoveCutoutFromLibrary,
}: MobileToolHudProps) {
  const activeTool = useEditorStore((s) => s.activeTool);
  const mobileSheetOpen = useEditorStore((s) => s.mobileSheetOpen);
  const doc = useEditorStore((s) => s.doc);
  const selectedLayer = useEditorStore((s) => s.selectedLayer);
  const brushSettings = useEditorStore((s) => s.brushSettings);
  const eyedropperTarget = useEditorStore((s) => s.eyedropperTarget);
  const comparingOriginal = useEditorStore((s) => s.comparingOriginal);
  const cutoutLibrary = useEditorStore((s) => s.cutoutLibrary);

  const setActiveTool = useEditorStore((s) => s.setActiveTool);
  const setMobileSheetOpen = useEditorStore((s) => s.setMobileSheetOpen);
  const setRatio = useEditorStore((s) => s.setRatio);
  const updatePhotoTransform = useEditorStore((s) => s.updatePhotoTransform);
  const resetPhotoTransform = useEditorStore((s) => s.resetPhotoTransform);
  const setBackground = useEditorStore((s) => s.setBackground);
  const setBackgroundMode = useEditorStore((s) => s.setBackgroundMode);
  const setFilter = useEditorStore((s) => s.setFilter);
  const setAdjustments = useEditorStore((s) => s.setAdjustments);
  const resetAdjustments = useEditorStore((s) => s.resetAdjustments);
  const setComparingOriginal = useEditorStore((s) => s.setComparingOriginal);
  const setBrushSettings = useEditorStore((s) => s.setBrushSettings);
  const clearBrushStrokes = useEditorStore((s) => s.clearBrushStrokes);
  const addStickerLayer = useEditorStore((s) => s.addStickerLayer);
  const addCutoutLayer = useEditorStore((s) => s.addCutoutLayer);
  const updateStickerLayer = useEditorStore((s) => s.updateStickerLayer);
  const deleteStickerLayer = useEditorStore((s) => s.deleteStickerLayer);
  const updatePipLayer = useEditorStore((s) => s.updatePipLayer);
  const deletePipLayer = useEditorStore((s) => s.deletePipLayer);
  const duplicatePipLayer = useEditorStore((s) => s.duplicatePipLayer);
  const centerPipLayer = useEditorStore((s) => s.centerPipLayer);
  const openCutoutModal = useEditorStore((s) => s.openCutoutModal);
  const setSelectedLayer = useEditorStore((s) => s.setSelectedLayer);
  const setEyedropperTarget = useEditorStore((s) => s.setEyedropperTarget);
  const moveLayerOrder = useEditorStore((s) => s.moveLayerOrder);
  const toggleLayerVisibility = useEditorStore((s) => s.toggleLayerVisibility);
  const toggleLayerLock = useEditorStore((s) => s.toggleLayerLock);
  const deleteLayerByRef = useEditorStore((s) => s.deleteLayerByRef);
  const setDrawingVisible = useEditorStore((s) => s.setDrawingVisible);
  const showToast = useEditorStore((s) => s.showToast);

  const [activeAdjKey, setActiveAdjKey] = useState<keyof ToneAdjustments | null>(null);
  const [photoSliderMode, setPhotoSliderMode] = useState<'scale' | 'radius'>('scale');
  const [widgetQuery, setWidgetQuery] = useState('');
  const [widgetCategory, setWidgetCategory] = useState<StickerCategory>('all');
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  if (!mobileSheetOpen || activeTool === 'text') return null;

  const swatches = Array.from(new Set([...doc.palette.swatches, ...STUDIO_CLASSIC_SWATCHES])).slice(
    0,
    9,
  );
  const hasBasePhoto = Boolean(doc.photoSrc);
  const filterPreviewSrc = doc.photoSrc ?? doc.pipLayers[0]?.src ?? null;
  const hasAnyPhoto = Boolean(filterPreviewSrc);

  const closeTool = () => {
    setMobileSheetOpen(false);
    if (activeTool === 'draw') {
      setActiveTool('photo', false);
    }
  };

  const renderCloseBadge = (label: string) => (
    <div className="flex items-center justify-end">
      <div className="inline-flex items-center gap-1.5 pl-3 pr-1 py-1 rounded-full glass-bar">
        <span className="text-[11px] font-medium text-[#F4F5F7]">{label}</span>
        <button
          type="button"
          aria-label={`關閉${label}`}
          onClick={closeTool}
          className="w-7 h-7 rounded-full bg-white/14 hover:bg-white/24 flex items-center justify-center text-white cursor-pointer"
        >
          <X className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
        </button>
      </div>
    </div>
  );

  // Subtle non-blocking edge dim around outer edges (keeps photo center unobstructed)
  const edgeScrim = (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-10 bg-gradient-to-t from-black/58 via-transparent to-black/22 animate-backdrop-in"
    />
  );

  // 1. FILTER & TONE ADJUSTMENTS HUD
  if (activeTool === 'filter') {
    const activeAdj = activeAdjKey
      ? ADJUSTMENT_ITEMS.find((a) => a.key === activeAdjKey) ?? null
      : null;
    const anyAdjusted = hasActiveAdjustments(doc.adjustments);
    const hasGrade = doc.filter.filterId !== 'original' || anyAdjusted;

    return (
      <>
        {edgeScrim}

        {hasAnyPhoto && (
          <div className="pointer-events-none fixed left-3 inset-y-0 z-30 flex items-center gap-2 animate-panel-in">
            <div className="pointer-events-auto flex flex-col gap-1.5">
              {ADJUSTMENT_ITEMS.map((item) => {
                const selected = activeAdjKey === item.key;
                const val = doc.adjustments[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setActiveAdjKey(selected ? null : item.key)}
                    className={`min-h-[34px] px-2.5 rounded-full text-[11px] font-medium flex items-center justify-between gap-1.5 cursor-pointer glass-bar ${
                      selected ? 'glass-capsule-active text-white' : 'text-[#F4F5F7]'
                    }`}
                  >
                    <span>{item.label}</span>
                    {val !== 0 && (
                      <span className="font-numeric text-[11px] text-white">
                        {val > 0 && item.min < 0 ? `+${val}` : val}
                      </span>
                    )}
                  </button>
                );
              })}

              {anyAdjusted && (
                <button
                  type="button"
                  aria-label={COPY.filter.resetAdjustments}
                  onClick={() => {
                    resetAdjustments();
                    setActiveAdjKey(null);
                  }}
                  className="min-h-[34px] px-2.5 rounded-full glass-bar text-[11px] text-[#C5C9D4] flex items-center justify-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                  <span>重設</span>
                </button>
              )}

              {hasGrade && (
                <button
                  type="button"
                  aria-label={COPY.filter.compareOriginal}
                  onPointerDown={() => setComparingOriginal(true)}
                  onPointerUp={() => setComparingOriginal(false)}
                  onPointerLeave={() => setComparingOriginal(false)}
                  onPointerCancel={() => setComparingOriginal(false)}
                  className={`min-h-[34px] px-2.5 rounded-full glass-bar text-[11px] font-medium flex items-center justify-center gap-1 select-none cursor-pointer ${
                    comparingOriginal ? 'glass-capsule-active text-white' : 'text-[#F4F5F7]'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  <span>原圖</span>
                </button>
              )}
            </div>

            {/* Bare container-less vertical slider */}
            {activeAdj && (
              <div className="pointer-events-auto flex flex-col items-center gap-1.5 animate-panel-in">
                <span className="font-numeric text-[11px] font-semibold text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
                  {doc.adjustments[activeAdj.key] > 0 && activeAdj.min < 0
                    ? `+${doc.adjustments[activeAdj.key]}`
                    : doc.adjustments[activeAdj.key]}
                </span>
                <input
                  type="range"
                  aria-label={activeAdj.label}
                  min={activeAdj.min}
                  max={activeAdj.max}
                  step={1}
                  value={doc.adjustments[activeAdj.key]}
                  onChange={(e) => setAdjustments({ [activeAdj.key]: Number(e.target.value) })}
                  className="vertical-glass-slider"
                />
              </div>
            )}
          </div>
        )}

        <div
          role="region"
          aria-label="濾鏡快速選擇列"
          className="fixed inset-x-0 bottom-0 z-30 px-3 pb-3 safe-bottom space-y-2 animate-sheet-up"
        >
          <div className="flex items-center justify-between gap-2">
            {doc.filter.filterId !== 'original' && hasAnyPhoto ? (
              <div className="flex-1 max-w-[240px] px-3 py-1 rounded-full glass-bar flex items-center gap-2">
                <span className="text-[11px] text-[#C5C9D4] shrink-0">強度</span>
                <input
                  type="range"
                  aria-label="濾鏡強度"
                  min={0}
                  max={100}
                  step={1}
                  value={doc.filter.intensity}
                  onChange={(e) => setFilter({ intensity: Number(e.target.value) })}
                  className="obsidian-slider"
                />
                <span className="font-numeric text-[11px] text-white shrink-0 w-8 text-right">
                  {doc.filter.intensity}%
                </span>
              </div>
            ) : (
              <span />
            )}
            {renderCloseBadge('濾鏡')}
          </div>

          <div className="flex items-center gap-2 overflow-x-auto scrollbar-none px-0.5 py-0.5">
            {FILTER_REGISTRY.map((preset) => {
              const active = doc.filter.filterId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  disabled={!hasAnyPhoto && preset.id !== 'original'}
                  aria-pressed={active}
                  onClick={() =>
                    setFilter({
                      filterId: preset.id,
                      intensity: preset.id === 'original' ? 100 : doc.filter.intensity || 100,
                    })
                  }
                  className={`shrink-0 w-[62px] rounded-xl p-1 flex flex-col items-center gap-1 cursor-pointer glass-bar disabled:opacity-40 ${
                    active ? 'glass-capsule-active text-white' : 'text-[#C5C9D4]'
                  }`}
                >
                  <div className="w-full aspect-square rounded-lg overflow-hidden bg-[#16181F]">
                    {filterPreviewSrc ? (
                      <img
                        src={filterPreviewSrc}
                        alt=""
                        aria-hidden="true"
                        style={{ filter: preset.cssPreview }}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div
                        style={{
                          background: 'linear-gradient(145deg, #2C3340 0%, #151820 100%)',
                          filter: preset.cssPreview,
                        }}
                        className="w-full h-full"
                      />
                    )}
                  </div>
                  <span className="text-[11px] font-medium leading-tight truncate max-w-full">
                    {preset.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </>
    );
  }

  // 2. SMOOTH FREEHAND BRUSH HUD: Bare left thickness slider + Bottom single-row modes & swatches
  if (activeTool === 'draw') {
    return (
      <>
        {/* Bare container-less vertical brush-size slider */}
        <div className="pointer-events-none fixed left-3 inset-y-0 z-30 flex items-center animate-panel-in">
          <div className="pointer-events-auto flex flex-col items-center gap-1.5">
            <span className="font-numeric text-[11px] font-semibold text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
              {brushSettings.size}
            </span>
            <input
              type="range"
              aria-label={COPY.draw.sizeLabel}
              min={4}
              max={48}
              step={1}
              value={brushSettings.size}
              onChange={(e) => setBrushSettings({ size: Number(e.target.value) })}
              className="vertical-glass-slider"
            />
          </div>
        </div>

        <div
          role="region"
          aria-label="筆刷浮動控制列"
          className="fixed inset-x-0 bottom-0 z-30 px-3 pb-3 safe-bottom space-y-2 animate-sheet-up"
        >
          {renderCloseBadge('塗鴉')}

          {brushSettings.mode !== 'eraser' && (
            <div className="flex items-center justify-start sm:justify-center gap-2 overflow-x-auto scrollbar-none py-0.5 px-0.5">
              <StudioColorTrigger
                value={brushSettings.color}
                title="自訂筆刷顏色"
                ariaLabel="自訂筆刷顏色"
                sizeClass="w-8 h-8"
                onChange={(hex) => setBrushSettings({ color: hex })}
                onRequestEyedropper={() => setEyedropperTarget('draw-color')}
              />
              <button
                type="button"
                aria-label={COPY.background.eyedropper}
                aria-pressed={eyedropperTarget === 'draw-color'}
                onClick={() =>
                  setEyedropperTarget(eyedropperTarget === 'draw-color' ? null : 'draw-color')
                }
                className={`shrink-0 w-9 h-9 rounded-full glass-bar flex items-center justify-center cursor-pointer ${
                  eyedropperTarget === 'draw-color' ? 'glass-capsule-active text-white' : 'text-[#F4F5F7]'
                }`}
              >
                <Pipette className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
              {swatches.map((hex) => {
                const selected = brushSettings.color.toUpperCase() === hex.toUpperCase();
                return (
                  <button
                    key={`mbr-${hex}`}
                    type="button"
                    aria-label={`筆刷顏色 ${hex}`}
                    onClick={() => setBrushSettings({ color: hex })}
                    style={{ backgroundColor: hex }}
                    className={`shrink-0 w-7 h-7 rounded-full border transition-transform cursor-pointer ${
                      selected ? 'border-white ring-2 ring-white/60 scale-110' : 'border-white/30'
                    }`}
                  />
                );
              })}
            </div>
          )}

          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
              {BRUSH_MODES.map(({ id, label, Icon }) => {
                const active = brushSettings.mode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setBrushSettings({ mode: id })}
                    className={`shrink-0 min-h-[40px] px-3 rounded-full glass-bar flex items-center gap-1.5 text-xs font-medium cursor-pointer ${
                      active ? 'glass-capsule-active text-white' : 'text-[#F4F5F7]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={doc.brushStrokes.length === 0}
              aria-label={COPY.draw.clearAll}
              onClick={() => {
                clearBrushStrokes();
                showToast(COPY.toasts.strokesCleared);
              }}
              className="shrink-0 w-10 h-10 rounded-full glass-bar flex items-center justify-center text-[#EF4444] disabled:opacity-35 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        </div>
      </>
    );
  }

  // 3. ADDED PHOTOS (PiP) FLOATING HUD: Bare left size slider + 7 shapes + quick actions
  if (activeTool === 'pip') {
    const activePip =
      selectedLayer?.kind === 'pip'
        ? doc.pipLayers.find((p) => p.id === selectedLayer.id) ??
          doc.pipLayers[doc.pipLayers.length - 1] ??
          null
        : doc.pipLayers[doc.pipLayers.length - 1] ?? null;

    return (
      <>
        {edgeScrim}

        {/* Bare container-less left vertical size slider */}
        {activePip && (
          <div className="pointer-events-none fixed left-3 inset-y-0 z-30 flex items-center animate-panel-in">
            <div className="pointer-events-auto flex flex-col items-center gap-1.5">
              <span className="font-numeric text-[11px] font-semibold text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
                {Math.round(activePip.scale * 100)}%
              </span>
              <input
                type="range"
                aria-label={COPY.sticker.pipScaleLabel}
                min={0.25}
                max={3}
                step={0.05}
                value={activePip.scale}
                onChange={(e) =>
                  updatePipLayer(activePip.id, { scale: Number(e.target.value) })
                }
                className="vertical-glass-slider"
              />
            </div>
          </div>
        )}

        <div
          role="region"
          aria-label="新增照片控制列"
          className="fixed inset-x-0 bottom-0 z-30 px-3 pb-3 safe-bottom space-y-2 animate-sheet-up"
        >
          <div className="flex items-center justify-between gap-2">
            {activePip ? (
              <span className="px-3 py-1 rounded-full glass-bar text-[11px] text-[#E6E8EE]">
                {activePip.mask === 'cutout'
                  ? COPY.sticker.pipMasks.cutout
                  : `${COPY.sticker.pipMasks[activePip.mask]} · ${COPY.sticker.pipTapHint}`}
              </span>
            ) : (
              <span />
            )}
            {renderCloseBadge('新增照片')}
          </div>

          {activePip ? (
            <div className="space-y-2">
              {activePip.mask === 'polaroid' && (
                <input
                  type="text"
                  aria-label={COPY.sticker.pipCaptionLabel}
                  value={activePip.caption}
                  onChange={(e) => updatePipLayer(activePip.id, { caption: e.target.value })}
                  placeholder="輸入拍立得註解…"
                  className="w-full min-h-[38px] px-3.5 rounded-full glass-bar text-xs text-white placeholder:text-[#C5C9D4] outline-none"
                />
              )}

              {/* Single clean action row (no redundant shape buttons — tap photo on canvas to cycle shape) */}
              <div className="flex items-center justify-start sm:justify-center gap-1.5 overflow-x-auto scrollbar-none py-0.5 px-0.5">
                <button
                  type="button"
                  onClick={onRequestPipUpload}
                  className="shrink-0 min-h-[38px] px-3.5 rounded-full btn-primary-ivory text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <ImagePlus className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                  <span>加圖</span>
                </button>
                {activePip.mask !== 'cutout' && (
                  <button
                    type="button"
                    onClick={() => {
                      void dataUrlToBlob(activePip.src)
                        .then((blob) => openCutoutModal(blob, activePip.id))
                        .catch(() => showToast(COPY.emptyStage.invalidFile, 'error'));
                    }}
                    className="shrink-0 min-h-[36px] px-3 rounded-full glass-bar text-xs font-medium text-[#F4F5F7] flex items-center gap-1 cursor-pointer"
                  >
                    <Scissors className="w-3.5 h-3.5" strokeWidth={1.8} aria-hidden="true" />
                    <span>{COPY.cutout.removeBgShort}</span>
                  </button>
                )}
                <button
                  type="button"
                  aria-label={COPY.ratioPhoto.rotate90}
                  onClick={() =>
                    updatePipLayer(activePip.id, { angle: (activePip.angle + 90) % 360 })
                  }
                  className="shrink-0 w-9 h-9 rounded-full glass-bar flex items-center justify-center text-[#F4F5F7] cursor-pointer"
                >
                  <RotateCw className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
                {activePip.mask !== 'cutout' && (
                  <button
                    type="button"
                    aria-pressed={activePip.border}
                    onClick={() => updatePipLayer(activePip.id, { border: !activePip.border })}
                    className={`shrink-0 min-h-[36px] px-3 rounded-full glass-bar text-xs font-medium cursor-pointer ${
                      activePip.border ? 'glass-capsule-active text-white' : 'text-[#C5C9D4]'
                    }`}
                  >
                    白邊
                  </button>
                )}
                <button
                  type="button"
                  aria-pressed={activePip.shadow}
                  onClick={() => updatePipLayer(activePip.id, { shadow: !activePip.shadow })}
                  className={`shrink-0 min-h-[36px] px-3 rounded-full glass-bar text-xs font-medium cursor-pointer ${
                    activePip.shadow ? 'glass-capsule-active text-white' : 'text-[#C5C9D4]'
                  }`}
                >
                  陰影
                </button>
                <button
                  type="button"
                  aria-label={COPY.text.centerText}
                  onClick={() => centerPipLayer(activePip.id)}
                  className="shrink-0 w-9 h-9 rounded-full glass-bar flex items-center justify-center text-[#F4F5F7] cursor-pointer"
                >
                  <Crosshair className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={COPY.text.duplicateText}
                  onClick={() => duplicatePipLayer(activePip.id)}
                  className="shrink-0 w-9 h-9 rounded-full glass-bar flex items-center justify-center text-[#F4F5F7] cursor-pointer"
                >
                  <Copy className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="刪除照片"
                  onClick={() => deletePipLayer(activePip.id)}
                  className="shrink-0 w-9 h-9 rounded-full glass-bar flex items-center justify-center text-[#EF4444] cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-center">
              <button
                type="button"
                onClick={onRequestPipUpload}
                className="min-h-[42px] px-5 rounded-full btn-primary-ivory text-xs font-semibold flex items-center gap-2 cursor-pointer"
              >
                <ImagePlus className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
                <span>{COPY.sticker.pipAddButton}</span>
              </button>
            </div>
          )}
        </div>
      </>
    );
  }

  // 4. PURE CUTOUT STICKERS FROSTED SHEET (High-contrast blurred sheet dedicated to dual-engine cutouts)
  if (activeTool === 'sticker') {
    return (
      <>
        <div
          aria-hidden="true"
          onClick={closeTool}
          className="fixed inset-0 z-[35] bg-black/20 animate-backdrop-in"
        />

        <div
          role="region"
          aria-label="去背貼圖面板"
          className="fixed inset-x-0 bottom-0 z-40 rounded-t-[28px] glass-sheet px-4 pt-2.5 pb-4 safe-bottom flex flex-col gap-3.5 max-h-[66dvh] animate-sheet-up"
        >
          {/* Grab indicator */}
          <div aria-hidden="true" className="w-9 h-1 rounded-full bg-white/25 mx-auto shrink-0" />

          {/* Sheet Header: Title + Dual-Engine Cue + Close */}
          <div className="flex items-center justify-between gap-2 shrink-0">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Sticker className="w-4 h-4 text-[#F4F5F7] shrink-0" strokeWidth={1.85} aria-hidden="true" />
                <h2 className="text-[15px] font-semibold text-[#F4F5F7] truncate">
                  {COPY.tools.sticker}
                </h2>
                {ENABLE_LOCAL_CUTOUT_MODEL && (
                  <span className="px-2 py-0.5 rounded-full bg-white/[0.1] border border-white/16 text-[11px] text-[#E6E8EE] shrink-0">
                    雲端快速 · 本機調整
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#C5C9D4] mt-0.5">
                {ENABLE_LOCAL_CUTOUT_MODEL
                  ? '照片不保留於雲端，可自由選擇雲端快速或本機調整'
                  : '照片僅供即時裁剪，不保留於雲端以保護隱私'}
              </p>
            </div>

            <button
              type="button"
              aria-label="關閉貼圖"
              onClick={closeTool}
              className="w-10 h-10 rounded-full bg-white/[0.1] hover:bg-white/[0.18] border border-white/18 flex items-center justify-center text-[#F4F5F7] cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
            </button>
          </div>

          {/* Primary Hero CTA + Crop From Current Photo */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onRequestCutoutUpload}
              className="flex-1 min-h-[46px] px-4 rounded-2xl btn-primary-ivory text-[13px] font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Scissors className="w-4 h-4 shrink-0" strokeWidth={2} aria-hidden="true" />
              <span>選照片製作</span>
            </button>

            {doc.photoSrc && (
              <button
                type="button"
                onClick={() => {
                  const currentPhoto = doc.photoSrc;
                  if (!currentPhoto) return;
                  void dataUrlToBlob(currentPhoto)
                    .then((blob) => openCutoutModal(blob, null))
                    .catch(() => showToast(COPY.emptyStage.invalidFile, 'error'));
                }}
                className="shrink-0 min-h-[46px] px-3.5 rounded-2xl bg-white/[0.1] hover:bg-white/[0.16] border border-white/18 text-xs font-medium text-[#F4F5F7] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Crop className="w-3.5 h-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
                <span>裁切目前照片</span>
              </button>
            )}
          </div>

          {/* Personal Reusable Cutout Stickers Gallery */}
          <div className="flex-1 min-h-0 flex flex-col gap-2 pt-2 border-t border-white/[0.1]">
            <div className="flex items-center justify-between text-xs shrink-0">
              <span className="font-semibold text-[#F4F5F7]">{COPY.cutout.myCutoutsTitle}</span>
              <span className="font-numeric text-[11px] text-[#C5C9D4]">
                {cutoutLibrary.length}/{MAX_SAVED_CUTOUTS}
              </span>
            </div>

            {cutoutLibrary.length === 0 ? (
              <div className="rounded-2xl bg-white/[0.06] border border-white/14 px-4 py-5 flex flex-col items-center text-center gap-2">
                <div className="w-10 h-10 rounded-2xl bg-white/[0.08] border border-white/16 flex items-center justify-center text-[#F4F5F7]">
                  <Sticker className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
                </div>
                <p className="text-xs font-semibold text-[#F4F5F7]">{COPY.cutout.emptyTitle}</p>
                <p className="text-[11px] leading-relaxed text-[#C5C9D4] max-w-[30ch]">
                  {ENABLE_LOCAL_CUTOUT_MODEL
                    ? '照片不保留於雲端，支援雲端快速與本機調整裁剪，完成後自動收藏於此。'
                    : '選擇照片即可一鍵裁剪並加上描邊，照片不保留於雲端，完成後自動收藏於此。'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-4 gap-2.5 overflow-y-auto studio-scroll pr-0.5 pb-1">
                {cutoutLibrary.map((item) => (
                  <div
                    key={`mc-${item.id}`}
                    className="relative aspect-square rounded-2xl cutout-checkerboard border border-white/22 overflow-hidden shadow-[0_6px_16px_rgba(0,0,0,0.4)]"
                  >
                    <button
                      type="button"
                      aria-label="套用已儲存去背貼圖"
                      onClick={() => {
                        addCutoutLayer({
                          src: item.previewDataUrl,
                          width: item.width,
                          height: item.height,
                        });
                        showToast(COPY.cutout.addedToCanvas, 'success');
                        setMobileSheetOpen(false);
                      }}
                      className="w-full h-full p-1.5 flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
                    >
                      <img
                        src={item.previewDataUrl}
                        alt=""
                        className="max-w-full max-h-full object-contain drop-shadow-[0_3px_8px_rgba(0,0,0,0.55)]"
                      />
                    </button>
                    <button
                      type="button"
                      aria-label={COPY.cutout.deleteItem}
                      onClick={(e) => {
                        e.stopPropagation();
                        void onRemoveCutoutFromLibrary(item.id);
                        showToast(COPY.cutout.deletedFromLibrary);
                      }}
                      className="absolute top-1 right-1 w-6 h-6 rounded-full bg-[#0B0C10]/85 border border-white/25 text-white flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3 h-3" strokeWidth={2.2} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </>
    );
  }

  // 5. INDEPENDENT INTERACTIVE WIDGETS SHEET (地點、@提及、#主題、音樂、日期、拍立得、投票、問答)
  if (activeTool === 'widget') {
    const activeWidget =
      selectedLayer?.kind === 'sticker'
        ? doc.stickerLayers.find((s) => s.id === selectedLayer.id) ?? null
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

    const filteredWidgets = searchStickers(widgetQuery, widgetCategory);

    return (
      <>
        <div
          aria-hidden="true"
          onClick={closeTool}
          className="fixed inset-0 z-[35] bg-black/16 animate-backdrop-in"
        />
        <input
          ref={coverInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => void handleCoverUpload(e)}
          className="sr-only"
          aria-label={COPY.sticker.uploadCover}
        />

        <div
          role="region"
          aria-label="互動卡片面板"
          className="fixed inset-x-0 bottom-0 z-40 rounded-t-[28px] glass-sheet px-4 pt-2.5 pb-4 safe-bottom flex flex-col gap-3 max-h-[64dvh] animate-sheet-up"
        >
          {/* Grab indicator */}
          <div aria-hidden="true" className="w-9 h-1 rounded-full bg-white/25 mx-auto shrink-0" />

          {/* Sheet Header */}
          <div className="flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <LayoutGrid className="w-4 h-4 text-[#F4F5F7] shrink-0" strokeWidth={1.85} aria-hidden="true" />
              <h2 className="text-[15px] font-semibold text-[#F4F5F7] truncate">
                {activeWidget ? COPY.sticker.editCardTitle : COPY.tools.widget}
              </h2>
            </div>

            <button
              type="button"
              aria-label="關閉互動卡片"
              onClick={closeTool}
              className="w-9 h-9 rounded-full bg-white/[0.1] hover:bg-white/[0.18] border border-white/18 flex items-center justify-center text-[#F4F5F7] cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
            </button>
          </div>

          {activeWidget ? (
            <div className="space-y-3 overflow-y-auto studio-scroll pb-1">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedLayer(null)}
                  className="min-h-[34px] px-3 rounded-full bg-white/[0.1] border border-white/18 flex items-center gap-1 text-xs font-medium text-[#F4F5F7] cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  <span>卡片庫</span>
                </button>

                <div className="flex items-center gap-1 overflow-x-auto scrollbar-none">
                  {STICKER_THEMES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      aria-pressed={activeWidget.theme === t.id}
                      onClick={() => updateStickerLayer(activeWidget.id, { theme: t.id })}
                      className={`shrink-0 min-h-[32px] px-2.5 rounded-full text-[11px] font-medium cursor-pointer border transition-colors ${
                        activeWidget.theme === t.id
                          ? 'bg-white/24 border-white/45 text-white'
                          : 'bg-white/[0.08] border-white/14 text-[#D2D6E0]'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  aria-label="刪除互動卡片"
                  onClick={() => deleteStickerLayer(activeWidget.id)}
                  className="w-9 h-9 rounded-full bg-white/[0.08] border border-white/16 flex items-center justify-center text-[#EF4444] shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </div>

              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    aria-label={COPY.sticker.titleField}
                    value={activeWidget.title}
                    onChange={(e) => updateStickerLayer(activeWidget.id, { title: e.target.value })}
                    placeholder="主要文字"
                    className="flex-1 min-h-[40px] px-3 rounded-xl bg-black/45 border border-white/20 text-xs text-white placeholder:text-[#A6ABB8] outline-none focus:border-white/45"
                  />
                  {(activeWidget.kind === 'music' || activeWidget.kind === 'polaroid') && (
                    <button
                      type="button"
                      aria-label={COPY.sticker.uploadCover}
                      onClick={() => coverInputRef.current?.click()}
                      className="w-10 h-10 rounded-xl bg-white/[0.1] border border-white/20 flex items-center justify-center text-white shrink-0 cursor-pointer"
                    >
                      <Upload className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  )}
                </div>

                {(activeWidget.kind === 'music' ||
                  activeWidget.kind === 'date' ||
                  activeWidget.kind === 'polaroid' ||
                  activeWidget.kind === 'poll' ||
                  activeWidget.kind === 'qa') && (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      aria-label={COPY.sticker.subtitleField}
                      value={activeWidget.subtitle}
                      onChange={(e) =>
                        updateStickerLayer(activeWidget.id, { subtitle: e.target.value })
                      }
                      placeholder={activeWidget.kind === 'poll' ? '選項 A' : '副標'}
                      className="flex-1 min-h-[40px] px-3 rounded-xl bg-black/45 border border-white/20 text-xs text-white placeholder:text-[#A6ABB8] outline-none focus:border-white/45"
                    />
                    {activeWidget.kind === 'poll' && (
                      <input
                        type="text"
                        aria-label={COPY.sticker.optionBField}
                        value={activeWidget.optionB}
                        onChange={(e) =>
                          updateStickerLayer(activeWidget.id, { optionB: e.target.value })
                        }
                        placeholder="選項 B"
                        className="flex-1 min-h-[40px] px-3 rounded-xl bg-black/45 border border-white/20 text-xs text-white placeholder:text-[#A6ABB8] outline-none focus:border-white/45"
                      />
                    )}
                  </div>
                )}

                {(activeWidget.kind === 'music' || activeWidget.kind === 'poll') && (
                  <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-white/[0.06] border border-white/12">
                    <span className="text-[11px] text-[#C5C9D4] shrink-0">
                      {COPY.sticker.progressField}
                    </span>
                    <input
                      type="range"
                      aria-label={COPY.sticker.progressField}
                      min={5}
                      max={95}
                      step={1}
                      value={activeWidget.progress}
                      onChange={(e) =>
                        updateStickerLayer(activeWidget.id, { progress: Number(e.target.value) })
                      }
                      className="obsidian-slider"
                    />
                    <span className="font-numeric text-[11px] text-[#F4F5F7] shrink-0 w-8 text-right">
                      {activeWidget.progress}%
                    </span>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3 overflow-y-auto studio-scroll pb-1">
              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 text-[#C5C9D4] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={widgetQuery}
                  onChange={(e) => setWidgetQuery(e.target.value)}
                  placeholder="搜尋地點、主題、投票、音樂…"
                  aria-label="搜尋互動卡片"
                  className="w-full min-h-[40px] pl-8 pr-3 rounded-xl bg-white/[0.08] border border-white/18 text-xs text-white placeholder:text-[#C5C9D4] outline-none focus:border-white/40"
                />
              </div>

              {/* Category Filter Pills */}
              <div className="grid grid-cols-4 gap-1.5">
                {STICKER_CATEGORIES.map((cat) => {
                  const active = widgetCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setWidgetCategory(cat.id)}
                      className={`min-h-[32px] px-1.5 rounded-full text-[11px] font-medium truncate cursor-pointer border transition-colors ${
                        active
                          ? 'bg-white/24 border-white/42 text-white'
                          : 'bg-white/[0.07] border-white/14 text-[#D2D6E0]'
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>

              {filteredWidgets.length === 0 ? (
                <p className="text-xs text-[#C5C9D4] py-4 text-center">{COPY.sticker.emptySearch}</p>
              ) : (
                <div className="grid grid-cols-4 gap-2">
                  {filteredWidgets.map((item) => {
                    const Icon = STICKER_ICONS[item.kind];
                    return (
                      <button
                        key={item.kind}
                        type="button"
                        onClick={() => {
                          addStickerLayer(item.kind);
                          showToast(COPY.toasts.stickerAdded);
                        }}
                        className="min-h-[64px] px-1.5 py-2.5 rounded-2xl bg-white/[0.08] hover:bg-white/[0.15] active:scale-95 border border-white/16 flex flex-col items-center justify-center gap-1.5 transition-all cursor-pointer"
                      >
                        <Icon className="w-[18px] h-[18px] text-[#F4F5F7]" strokeWidth={1.8} aria-hidden="true" />
                        <span className="text-[11px] font-medium text-[#F4F5F7] truncate max-w-full">
                          {item.label.replace(/標籤|卡片|相框卡/, '')}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </>
    );
  }

  // 4. RATIO & PHOTO FLOATING HUD: Bare left scale/radius slider + Bottom ratio & fit pills
  if (activeTool === 'photo') {
    return (
      <>
        {edgeScrim}
        {hasBasePhoto && (
          <div className="pointer-events-none fixed left-3 inset-y-0 z-30 flex items-center animate-panel-in">
            <div className="pointer-events-auto flex flex-col items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPhotoSliderMode(photoSliderMode === 'scale' ? 'radius' : 'scale')}
                className="px-2 py-0.5 rounded-full glass-bar text-[11px] font-medium text-white cursor-pointer"
              >
                {photoSliderMode === 'scale' ? '縮放' : '圓角'}
              </button>
              {photoSliderMode === 'scale' ? (
                <input
                  type="range"
                  aria-label={COPY.ratioPhoto.scale}
                  min={0.4}
                  max={2.6}
                  step={0.02}
                  value={doc.photoTransform.scale}
                  onChange={(e) =>
                    updatePhotoTransform({ scale: Number(e.target.value), fitMode: 'custom' })
                  }
                  className="vertical-glass-slider"
                />
              ) : (
                <input
                  type="range"
                  aria-label={COPY.ratioPhoto.cornerRadius}
                  min={0}
                  max={72}
                  step={2}
                  value={doc.photoTransform.cornerRadius}
                  onChange={(e) => updatePhotoTransform({ cornerRadius: Number(e.target.value) })}
                  className="vertical-glass-slider"
                />
              )}
            </div>
          </div>
        )}

        <div
          role="region"
          aria-label="比例與照片控制列"
          className="fixed inset-x-0 bottom-0 z-30 px-3 pb-3 safe-bottom space-y-2 animate-sheet-up"
        >
          {renderCloseBadge('比例與照片')}

          {hasBasePhoto && (
            <div className="flex items-center justify-center gap-1.5 overflow-x-auto scrollbar-none">
              <button
                type="button"
                aria-pressed={doc.photoTransform.fitMode === 'contain'}
                onClick={() => resetPhotoTransform('contain')}
                className={`shrink-0 min-h-[36px] px-3 rounded-full glass-bar text-xs flex items-center gap-1 cursor-pointer ${
                  doc.photoTransform.fitMode === 'contain' ? 'glass-capsule-active text-white' : 'text-[#F4F5F7]'
                }`}
              >
                <Minimize2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>貼齊</span>
              </button>
              <button
                type="button"
                aria-pressed={doc.photoTransform.fitMode === 'cover'}
                onClick={() => resetPhotoTransform('cover')}
                className={`shrink-0 min-h-[36px] px-3 rounded-full glass-bar text-xs flex items-center gap-1 cursor-pointer ${
                  doc.photoTransform.fitMode === 'cover' ? 'glass-capsule-active text-white' : 'text-[#F4F5F7]'
                }`}
              >
                <Maximize2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>填滿</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  updatePhotoTransform({ angle: (doc.photoTransform.angle + 90) % 360 })
                }
                className="shrink-0 min-h-[36px] px-3 rounded-full glass-bar text-xs text-[#F4F5F7] flex items-center gap-1 cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>旋轉</span>
              </button>
              <button
                type="button"
                onClick={onRequestUpload}
                className="shrink-0 min-h-[36px] px-3 rounded-full glass-bar text-xs text-[#F4F5F7] flex items-center gap-1 cursor-pointer"
              >
                <ImagePlus className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>換圖</span>
              </button>
            </div>
          )}

          <div className="flex items-center justify-center gap-1.5">
            {RATIO_REGISTRY.map((ratio) => {
              const active = doc.ratioId === ratio.id;
              return (
                <button
                  key={ratio.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setRatio(ratio.id)}
                  className={`min-h-[40px] px-3.5 rounded-full glass-bar font-numeric text-xs font-medium cursor-pointer ${
                    active ? 'glass-capsule-active text-white' : 'text-[#C5C9D4]'
                  }`}
                >
                  {ratio.shortLabel}
                </button>
              );
            })}
          </div>
        </div>
      </>
    );
  }

  // 5. BACKGROUND FLOATING HUD
  if (activeTool === 'background') {
    const applySwatch = (hex: string) => {
      if (doc.background.mode === 'custom-gradient' || doc.background.mode === 'smart-gradient') {
        setBackground({ mode: 'custom-gradient', gradientStart: hex });
      } else {
        setBackground({ mode: 'solid', solidColor: hex });
      }
    };

    return (
      <>
        {edgeScrim}
        <div
          role="region"
          aria-label="背景控制列"
          className="fixed inset-x-0 bottom-0 z-30 px-3 pb-3 safe-bottom space-y-2 animate-sheet-up"
        >
          {renderCloseBadge('背景')}

          {doc.background.mode === 'blur' && hasBasePhoto ? (
            <div className="mx-auto max-w-[280px] px-3 py-1 rounded-full glass-bar flex items-center gap-2.5">
              <span className="text-[11px] text-[#C5C9D4] shrink-0">模糊</span>
              <input
                type="range"
                aria-label={COPY.background.blurStrength}
                min={10}
                max={100}
                step={2}
                value={doc.background.blurAmount}
                onChange={(e) => setBackground({ blurAmount: Number(e.target.value) })}
                className="obsidian-slider"
              />
              <span className="font-numeric text-[11px] text-white shrink-0">
                {doc.background.blurAmount}%
              </span>
            </div>
          ) : (
            <div className="flex items-center justify-start sm:justify-center gap-2 overflow-x-auto scrollbar-none py-0.5 px-0.5">
              {doc.background.mode === 'solid' ? (
                <StudioColorTrigger
                  value={doc.background.solidColor}
                  title="自訂背景純色"
                  ariaLabel="自訂背景純色"
                  sizeClass="w-8 h-8"
                  onChange={(hex) => setBackground({ mode: 'solid', solidColor: hex })}
                  onRequestEyedropper={() => setEyedropperTarget('background-solid')}
                />
              ) : (
                <>
                  <StudioColorTrigger
                    value={doc.background.gradientStart}
                    title={COPY.background.gradientStart}
                    ariaLabel={COPY.background.gradientStart}
                    sizeClass="w-8 h-8"
                    onChange={(hex) =>
                      setBackground({ mode: 'custom-gradient', gradientStart: hex })
                    }
                    onRequestEyedropper={() => setEyedropperTarget('gradient-start')}
                  />
                  <StudioColorTrigger
                    value={doc.background.gradientEnd}
                    title={COPY.background.gradientEnd}
                    ariaLabel={COPY.background.gradientEnd}
                    sizeClass="w-8 h-8"
                    onChange={(hex) =>
                      setBackground({ mode: 'custom-gradient', gradientEnd: hex })
                    }
                    onRequestEyedropper={() => setEyedropperTarget('gradient-end')}
                  />
                </>
              )}
              <button
                type="button"
                aria-label={COPY.background.eyedropper}
                onClick={() =>
                  setEyedropperTarget(
                    doc.background.mode === 'solid' ? 'background-solid' : 'gradient-start',
                  )
                }
                className="shrink-0 w-9 h-9 rounded-full glass-bar flex items-center justify-center text-[#F4F5F7] cursor-pointer"
              >
                <Pipette className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
              {swatches.map((hex) => (
                <button
                  key={`mbg-${hex}`}
                  type="button"
                  aria-label={`背景色票 ${hex}`}
                  onClick={() => applySwatch(hex)}
                  style={{ backgroundColor: hex }}
                  className="shrink-0 w-7 h-7 rounded-full border border-white/30 cursor-pointer"
                />
              ))}
            </div>
          )}

          <div className="flex items-center justify-center gap-1.5">
            {BG_MODES.map((m) => {
              const active = doc.background.mode === m.id;
              const disabled = m.id === 'blur' && !hasBasePhoto;
              return (
                <button
                  key={m.id}
                  type="button"
                  disabled={disabled}
                  aria-pressed={active}
                  onClick={() => setBackgroundMode(m.id)}
                  className={`min-h-[40px] px-3 rounded-full glass-bar text-xs font-medium disabled:opacity-35 cursor-pointer ${
                    active ? 'glass-capsule-active text-white' : 'text-[#C5C9D4]'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
        </div>
      </>
    );
  }

  // 6. LAYERS COMPACT FLOATING HUD
  const visualOrder = [...doc.layerOrder].reverse();
  return (
    <>
      {edgeScrim}
      <div
        role="region"
        aria-label="圖層管理浮動卡片"
        className="fixed inset-x-3 bottom-3 z-30 max-h-[34dvh] flex flex-col rounded-2xl glass-bar safe-bottom overflow-hidden animate-sheet-up"
      >
        <div className="px-3.5 py-2.5 flex items-center justify-between border-b border-white/10 shrink-0">
          <span className="text-xs font-semibold text-white">{COPY.layers.title}</span>
          <button
            type="button"
            aria-label="關閉圖層管理"
            onClick={closeTool}
            className="w-8 h-8 rounded-full glass-capsule flex items-center justify-center text-[#F4F5F7] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto studio-scroll p-2.5 space-y-1.5">
          {doc.brushStrokes.length > 0 && (
            <div className="px-2.5 py-1.5 rounded-xl bg-white/[0.06] flex items-center justify-between gap-2">
              <span className="text-xs text-white flex items-center gap-1.5">
                <PenTool className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                {COPY.layers.drawingLayer} ({doc.brushStrokes.length})
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label={doc.drawingVisible ? COPY.layers.hide : COPY.layers.show}
                  onClick={() => setDrawingVisible(!doc.drawingVisible)}
                  className="w-8 h-8 rounded-lg glass-capsule flex items-center justify-center text-white cursor-pointer"
                >
                  {doc.drawingVisible ? (
                    <Eye className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  aria-label={COPY.draw.clearAll}
                  onClick={clearBrushStrokes}
                  className="w-8 h-8 rounded-lg glass-capsule flex items-center justify-center text-[#EF4444] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {visualOrder.length === 0 ? (
            <p className="text-xs text-[#C5C9D4] py-2 text-center">{COPY.layers.empty}</p>
          ) : (
            visualOrder.map((ref, idx) => {
              let title = '';
              let visible = true;
              let locked = false;
              let isCutoutPip = false;
              if (ref.kind === 'text') {
                const it = doc.textLayers.find((l) => l.id === ref.id);
                if (!it) return null;
                title = it.text.replace(/\s+/g, ' ').trim() || '文字';
                visible = it.visible;
                locked = it.locked;
              } else if (ref.kind === 'sticker') {
                const it = doc.stickerLayers.find((l) => l.id === ref.id);
                if (!it) return null;
                title = it.title || getStickerDefinition(it.kind).label;
                visible = it.visible;
                locked = it.locked;
              } else {
                const it = doc.pipLayers.find((l) => l.id === ref.id);
                if (!it) return null;
                isCutoutPip = it.mask === 'cutout';
                title = COPY.sticker.pipMasks[it.mask];
                visible = it.visible;
                locked = it.locked;
              }
              const Icon =
                ref.kind === 'text'
                  ? Type
                  : ref.kind === 'sticker'
                    ? LayoutGrid
                    : isCutoutPip
                      ? Scissors
                      : ImageIcon;
              return (
                <div
                  key={`${ref.kind}:${ref.id}`}
                  className="px-2.5 py-1.5 rounded-xl bg-white/[0.06] flex items-center justify-between gap-2"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedLayer(ref)}
                    className="flex-1 min-w-0 flex items-center gap-1.5 text-left text-xs text-white truncate cursor-pointer"
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0 text-[#C5C9D4]" strokeWidth={1.75} aria-hidden="true" />
                    <span className={visible ? 'truncate' : 'truncate line-through text-[#A6ABB8]'}>
                      {title}
                    </span>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      aria-label={COPY.layers.moveUp}
                      onClick={() => moveLayerOrder(ref.id, ref.kind, 'up')}
                      className="w-7 h-7 rounded-lg glass-capsule flex items-center justify-center text-white disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === visualOrder.length - 1}
                      aria-label={COPY.layers.moveDown}
                      onClick={() => moveLayerOrder(ref.id, ref.kind, 'down')}
                      className="w-7 h-7 rounded-lg glass-capsule flex items-center justify-center text-white disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={locked ? COPY.layers.unlock : COPY.layers.lock}
                      onClick={() => toggleLayerLock(ref.id, ref.kind)}
                      className="w-7 h-7 rounded-lg glass-capsule flex items-center justify-center text-white cursor-pointer"
                    >
                      {locked ? (
                        <Lock className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <Unlock className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      aria-label={visible ? COPY.layers.hide : COPY.layers.show}
                      onClick={() => toggleLayerVisibility(ref.id, ref.kind)}
                      className="w-7 h-7 rounded-lg glass-capsule flex items-center justify-center text-white cursor-pointer"
                    >
                      {visible ? (
                        <Eye className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <EyeOff className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      aria-label={COPY.layers.delete}
                      onClick={() => deleteLayerByRef(ref)}
                      className="w-7 h-7 rounded-lg glass-capsule flex items-center justify-center text-[#EF4444] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </>
  );
}
