import { useRef, type ChangeEvent } from 'react';
import {
  Copy,
  Crosshair,
  ImagePlus,
  RefreshCw,
  RotateCw,
  Scissors,
  Trash2,
} from 'lucide-react';
import { COPY } from '../../constants/copy.zh-TW';
import { dataUrlToBlob } from '../../engine/cutoutProcessor';
import { loadPhotoFile } from '../../engine/imageLoader';
import { useEditorStore } from '../../store/useEditorStore';

interface PipPanelProps {
  onRequestPipUpload: () => void;
}

export function PipPanel({ onRequestPipUpload }: PipPanelProps) {
  const selectedLayer = useEditorStore((s) => s.selectedLayer);
  const pipLayers = useEditorStore((s) => s.doc.pipLayers);
  const setSelectedLayer = useEditorStore((s) => s.setSelectedLayer);
  const updatePipLayer = useEditorStore((s) => s.updatePipLayer);
  const deletePipLayer = useEditorStore((s) => s.deletePipLayer);
  const duplicatePipLayer = useEditorStore((s) => s.duplicatePipLayer);
  const centerPipLayer = useEditorStore((s) => s.centerPipLayer);
  const openCutoutModal = useEditorStore((s) => s.openCutoutModal);
  const showToast = useEditorStore((s) => s.showToast);

  const replaceInputRef = useRef<HTMLInputElement | null>(null);

  const activePip =
    selectedLayer?.kind === 'pip'
      ? pipLayers.find((p) => p.id === selectedLayer.id) ?? pipLayers[pipLayers.length - 1] ?? null
      : pipLayers[pipLayers.length - 1] ?? null;

  const handleReplacePhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activePip) return;
    try {
      const loaded = await loadPhotoFile(file);
      updatePipLayer(activePip.id, {
        src: loaded.src,
        width: loaded.width,
        height: loaded.height,
      });
      showToast(COPY.toasts.photoReplaced, 'success');
    } catch {
      showToast(COPY.emptyStage.invalidFile, 'error');
    }
  };

  return (
    <div className="space-y-4">
      <input
        ref={replaceInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/avif,image/*"
        onChange={(e) => void handleReplacePhoto(e)}
        className="sr-only"
        aria-label={COPY.sticker.pipReplaceButton}
      />

      {/* Primary Add Photo CTA */}
      <button
        type="button"
        onClick={onRequestPipUpload}
        className="w-full min-h-[44px] px-4 rounded-full btn-primary-ivory text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
      >
        <ImagePlus className="w-4 h-4 shrink-0" strokeWidth={2} aria-hidden="true" />
        <span>{COPY.sticker.pipAddButton}</span>
      </button>

      {/* Multi-photo thumbnail switcher */}
      {pipLayers.length > 1 && (
        <section className="space-y-1.5">
          <span className="block text-xs font-medium text-[#C5C9D4]">
            已加入照片 ({pipLayers.length})
          </span>
          <div className="flex items-center gap-2 overflow-x-auto scrollbar-none py-0.5">
            {pipLayers.map((pip, idx) => {
              const selected = activePip?.id === pip.id;
              return (
                <button
                  key={pip.id}
                  type="button"
                  aria-label={`選擇照片 ${idx + 1}`}
                  aria-pressed={selected}
                  onClick={() => setSelectedLayer({ id: pip.id, kind: 'pip' })}
                  className={`shrink-0 w-11 h-11 rounded-xl overflow-hidden border transition-all cursor-pointer ${
                    selected
                      ? 'border-white ring-2 ring-white/50 scale-105'
                      : 'border-white/20 opacity-75 hover:opacity-100'
                  }`}
                >
                  <img src={pip.src} alt="" className="w-full h-full object-cover" />
                </button>
              );
            })}
          </div>
        </section>
      )}

      {!activePip ? (
        <p className="text-xs leading-relaxed text-[#A6ABB8]">{COPY.sticker.pipEmptyHint}</p>
      ) : (
        <div className="space-y-4">
          {/* Quick layer actions */}
          <div className="grid grid-cols-5 gap-1.5">
            <button
              type="button"
              title={COPY.text.centerText}
              aria-label={COPY.text.centerText}
              onClick={() => centerPipLayer(activePip.id)}
              className="min-h-[38px] rounded-xl glass-capsule flex items-center justify-center text-[#F4F5F7] cursor-pointer"
            >
              <Crosshair className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              title={COPY.ratioPhoto.rotate90}
              aria-label={COPY.ratioPhoto.rotate90}
              onClick={() =>
                updatePipLayer(activePip.id, { angle: ((activePip.angle + 90) % 360) })
              }
              className="min-h-[38px] rounded-xl glass-capsule flex items-center justify-center text-[#F4F5F7] cursor-pointer"
            >
              <RotateCw className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              title={COPY.sticker.pipReplaceButton}
              aria-label={COPY.sticker.pipReplaceButton}
              onClick={() => replaceInputRef.current?.click()}
              className="min-h-[38px] rounded-xl glass-capsule flex items-center justify-center text-[#F4F5F7] cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              title={COPY.text.duplicateText}
              aria-label={COPY.text.duplicateText}
              onClick={() => duplicatePipLayer(activePip.id)}
              className="min-h-[38px] rounded-xl glass-capsule flex items-center justify-center text-[#F4F5F7] cursor-pointer"
            >
              <Copy className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              title={COPY.layers.delete}
              aria-label={COPY.layers.delete}
              onClick={() => deletePipLayer(activePip.id)}
              className="min-h-[38px] rounded-xl glass-capsule flex items-center justify-center text-[#EF4444] hover:bg-red-500/15 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>

          {/* Current shape status + 1-tap AI Cutout shortcut for placed photos */}
          {activePip.mask === 'cutout' ? (
            <div className="px-3.5 py-2.5 rounded-xl bg-white/[0.04] border border-white/10 flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#F4F5F7]">
                {COPY.sticker.pipMasks.cutout}
              </span>
              <span className="text-[11px] text-[#A6ABB8]">透明去背輪廓 · 同步濾鏡</span>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="px-3.5 py-2.5 rounded-xl bg-white/[0.04] border border-white/10 flex items-center justify-between gap-2">
                <span className="text-xs text-[#C5C9D4]">
                  形狀：<strong className="font-medium text-[#F4F5F7]">{COPY.sticker.pipMasks[activePip.mask]}</strong>
                </span>
                <span className="text-[11px] text-[#A6ABB8]">{COPY.sticker.pipTapHint}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  void dataUrlToBlob(activePip.src)
                    .then((blob) => openCutoutModal(blob, activePip.id))
                    .catch(() => showToast(COPY.emptyStage.invalidFile, 'error'));
                }}
                className="w-full min-h-[40px] px-3.5 rounded-xl glass-capsule text-xs font-medium text-[#F4F5F7] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Scissors className="w-3.5 h-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                <span>{COPY.cutout.buttonLabel}</span>
              </button>
            </div>
          )}

          {/* Size & Rotation sliders */}
          <section className="space-y-2.5">
            <div className="space-y-0.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="pip-scale-slider" className="text-[#C5C9D4]">
                  {COPY.sticker.pipScaleLabel}
                </label>
                <span className="font-numeric text-[#F4F5F7]">
                  {Math.round(activePip.scale * 100)}%
                </span>
              </div>
              <input
                id="pip-scale-slider"
                type="range"
                min={0.25}
                max={3}
                step={0.05}
                value={activePip.scale}
                onChange={(e) =>
                  updatePipLayer(activePip.id, { scale: Number(e.target.value) })
                }
                className="obsidian-slider"
              />
            </div>

            <div className="space-y-0.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="pip-angle-slider" className="text-[#C5C9D4]">
                  {COPY.sticker.pipAngleLabel}
                </label>
                <span className="font-numeric text-[#F4F5F7]">{Math.round(activePip.angle)}°</span>
              </div>
              <input
                id="pip-angle-slider"
                type="range"
                min={-180}
                max={180}
                step={1}
                value={activePip.angle > 180 ? activePip.angle - 360 : activePip.angle}
                onChange={(e) =>
                  updatePipLayer(activePip.id, { angle: Number(e.target.value) })
                }
                className="obsidian-slider"
              />
            </div>
          </section>

          {/* Polaroid caption */}
          {activePip.mask === 'polaroid' && (
            <div className="space-y-1">
              <label htmlFor="pip-caption-input" className="block text-xs text-[#C5C9D4]">
                {COPY.sticker.pipCaptionLabel}
              </label>
              <input
                id="pip-caption-input"
                type="text"
                value={activePip.caption}
                onChange={(e) => updatePipLayer(activePip.id, { caption: e.target.value })}
                placeholder="輸入拍立得註解…"
                className="w-full min-h-[40px] px-3 rounded-xl bg-white/[0.06] border border-white/15 text-xs text-[#F4F5F7] focus:border-white/40 outline-none"
              />
            </div>
          )}

          {/* Shadow & White Border toggles */}
          <div className={`grid gap-2 ${activePip.mask === 'cutout' ? 'grid-cols-1' : 'grid-cols-2'}`}>
            <button
              type="button"
              aria-pressed={activePip.shadow}
              onClick={() => updatePipLayer(activePip.id, { shadow: !activePip.shadow })}
              className={`min-h-[40px] px-3 rounded-xl text-xs font-medium cursor-pointer glass-capsule ${
                activePip.shadow ? 'glass-capsule-active text-white' : 'text-[#C5C9D4]'
              }`}
            >
              {COPY.sticker.pipShadow}
            </button>
            {activePip.mask !== 'cutout' && (
              <button
                type="button"
                aria-pressed={activePip.border}
                onClick={() => updatePipLayer(activePip.id, { border: !activePip.border })}
                className={`min-h-[40px] px-3 rounded-xl text-xs font-medium cursor-pointer glass-capsule ${
                  activePip.border ? 'glass-capsule-active text-white' : 'text-[#C5C9D4]'
                }`}
              >
                {COPY.sticker.pipBorder}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
