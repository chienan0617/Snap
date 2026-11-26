import { ImagePlus, Maximize2, Minimize2, RotateCw, RotateCcw, Trash2 } from 'lucide-react';
import { COPY } from '../../constants/copy.zh-TW';
import { RATIO_REGISTRY } from '../../registries/ratios';
import { useEditorStore } from '../../store/useEditorStore';
import type { AspectRatioId } from '../../types/editor';

interface RatioPhotoPanelProps {
  onRequestUpload: () => void;
}

function RatioSilhouette({ id }: { id: AspectRatioId }) {
  const shapeClass =
    id === '9:16'
      ? 'w-3 h-5'
      : id === '4:5'
        ? 'w-3.5 h-4.5'
        : id === '1:1'
          ? 'w-4 h-4'
          : id === '16:9'
            ? 'w-5 h-3'
            : 'w-4 h-4 border-dashed';
  return (
    <span
      aria-hidden="true"
      className={`inline-block rounded-[3px] border border-current ${shapeClass}`}
    />
  );
}

export function RatioPhotoPanel({ onRequestUpload }: RatioPhotoPanelProps) {
  const ratioId = useEditorStore((s) => s.doc.ratioId);
  const photoSrc = useEditorStore((s) => s.doc.photoSrc);
  const photoTransform = useEditorStore((s) => s.doc.photoTransform);
  const setRatio = useEditorStore((s) => s.setRatio);
  const updatePhotoTransform = useEditorStore((s) => s.updatePhotoTransform);
  const resetPhotoTransform = useEditorStore((s) => s.resetPhotoTransform);
  const removePhotoKeepCanvas = useEditorStore((s) => s.removePhotoKeepCanvas);

  return (
    <div className="space-y-5">
      <section aria-labelledby="ratio-heading">
        <h3 id="ratio-heading" className="text-[13px] font-semibold text-[#F4F5F7] mb-2.5">
          {COPY.ratioPhoto.ratioTitle}
        </h3>
        <div className="grid grid-cols-3 gap-2">
          {RATIO_REGISTRY.map((ratio) => {
            const active = ratioId === ratio.id;
            return (
              <button
                key={ratio.id}
                type="button"
                aria-pressed={active}
                onClick={() => setRatio(ratio.id)}
                className={`min-h-[48px] px-2 py-2 rounded-xl flex flex-col items-center justify-center gap-1.5 text-xs font-medium cursor-pointer glass-capsule ${
                  active ? 'glass-capsule-active text-white' : 'text-[#B4B8C2]'
                }`}
              >
                <RatioSilhouette id={ratio.id} />
                <span className="font-numeric text-[11px]">{ratio.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </section>

      <div className="h-px bg-white/10" />

      <section aria-labelledby="photo-controls-heading" className="space-y-4">
        <h3 id="photo-controls-heading" className="text-[13px] font-semibold text-[#F4F5F7]">
          {COPY.ratioPhoto.photoTitle}
        </h3>

        {photoSrc ? (
          <>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={photoTransform.fitMode === 'contain'}
                onClick={() => resetPhotoTransform('contain')}
                className={`min-h-[44px] px-3 rounded-xl flex items-center justify-center gap-2 text-xs font-medium cursor-pointer glass-capsule ${
                  photoTransform.fitMode === 'contain'
                    ? 'glass-capsule-active text-white'
                    : 'text-[#B4B8C2]'
                }`}
              >
                <Minimize2 className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>{COPY.ratioPhoto.contain}</span>
              </button>

              <button
                type="button"
                aria-pressed={photoTransform.fitMode === 'cover'}
                onClick={() => resetPhotoTransform('cover')}
                className={`min-h-[44px] px-3 rounded-xl flex items-center justify-center gap-2 text-xs font-medium cursor-pointer glass-capsule ${
                  photoTransform.fitMode === 'cover'
                    ? 'glass-capsule-active text-white'
                    : 'text-[#B4B8C2]'
                }`}
              >
                <Maximize2 className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>{COPY.ratioPhoto.cover}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  updatePhotoTransform({
                    angle: (photoTransform.angle + 90) % 360,
                  })
                }
                className="min-h-[44px] px-3 rounded-xl flex items-center justify-center gap-2 text-xs font-medium text-[#B4B8C2] cursor-pointer glass-capsule"
              >
                <RotateCw className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>{COPY.ratioPhoto.rotate90}</span>
              </button>

              <button
                type="button"
                onClick={() => resetPhotoTransform('contain')}
                className="min-h-[44px] px-3 rounded-xl flex items-center justify-center gap-2 text-xs font-medium text-[#B4B8C2] cursor-pointer glass-capsule"
              >
                <RotateCcw className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>{COPY.ratioPhoto.reset}</span>
              </button>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="photo-scale-slider" className="text-[#B4B8C2]">
                  {COPY.ratioPhoto.scale}
                </label>
                <span className="font-numeric text-[#F4F5F7]">
                  {Math.round(photoTransform.scale * 100)}%
                </span>
              </div>
              <input
                id="photo-scale-slider"
                type="range"
                min={0.4}
                max={2.6}
                step={0.02}
                value={photoTransform.scale}
                onChange={(e) =>
                  updatePhotoTransform({
                    scale: Number(e.target.value),
                    fitMode: 'custom',
                  })
                }
                className="obsidian-slider"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="photo-radius-slider" className="text-[#B4B8C2]">
                  {COPY.ratioPhoto.cornerRadius}
                </label>
                <span className="font-numeric text-[#F4F5F7]">{photoTransform.cornerRadius}px</span>
              </div>
              <input
                id="photo-radius-slider"
                type="range"
                min={0}
                max={72}
                step={2}
                value={photoTransform.cornerRadius}
                onChange={(e) =>
                  updatePhotoTransform({
                    cornerRadius: Number(e.target.value),
                  })
                }
                className="obsidian-slider"
              />
            </div>

            <div className="pt-1 space-y-2">
              <button
                type="button"
                onClick={onRequestUpload}
                className="w-full min-h-[44px] px-3.5 rounded-xl flex items-center justify-center gap-2 text-xs font-medium text-[#F4F5F7] cursor-pointer glass-capsule"
              >
                <ImagePlus className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>{COPY.ratioPhoto.replacePhoto}</span>
              </button>
              <button
                type="button"
                onClick={removePhotoKeepCanvas}
                className="w-full min-h-[40px] px-3 rounded-xl flex items-center justify-center gap-2 text-xs text-[#878C99] hover:text-[#F4F5F7] transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>{COPY.ratioPhoto.removePhoto}</span>
              </button>
            </div>
          </>
        ) : (
          <div className="space-y-3">
            <p className="text-xs leading-relaxed text-[#B4B8C2]">{COPY.ratioPhoto.noPhotoNote}</p>
            <button
              type="button"
              onClick={onRequestUpload}
              className="w-full min-h-[44px] px-4 rounded-full bg-[#F4F5F7] text-[#0B0C10] text-xs font-semibold flex items-center justify-center gap-2 hover:bg-white transition-colors cursor-pointer"
            >
              <ImagePlus className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>{COPY.ratioPhoto.addPhoto}</span>
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
