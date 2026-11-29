import { Crop, Scissors, Sticker, X } from 'lucide-react';
import { COPY } from '../../constants/copy.zh-TW';
import { dataUrlToBlob } from '../../engine/cutoutProcessor';
import { MAX_SAVED_CUTOUTS } from '../../storage/cutoutLibraryStore';
import { useEditorStore } from '../../store/useEditorStore';

interface StickerPanelProps {
  onRequestCutoutUpload: () => void;
  onRemoveCutoutFromLibrary: (id: string) => Promise<void>;
}

/**
 * Pure Cutout Sticker Studio panel (desktop right inspector).
 * Interactive cards (location, hashtag, poll, music, Q&A) live in WidgetPanel.
 */
export function StickerPanel({
  onRequestCutoutUpload,
  onRemoveCutoutFromLibrary,
}: StickerPanelProps) {
  const photoSrc = useEditorStore((s) => s.doc.photoSrc);
  const cutoutLibrary = useEditorStore((s) => s.cutoutLibrary);
  const cutoutQuota = useEditorStore((s) => s.cutoutQuota);
  const addCutoutLayer = useEditorStore((s) => s.addCutoutLayer);
  const openCutoutModal = useEditorStore((s) => s.openCutoutModal);
  const showToast = useEditorStore((s) => s.showToast);

  return (
    <div className="space-y-4">
      {/* Primary AI Cutout CTA + Optional Active Canvas Cutout + Quota Pill */}
      <div className="space-y-2">
        <button
          type="button"
          onClick={onRequestCutoutUpload}
          title={
            cutoutQuota
              ? `${COPY.cutout.buttonLabel}（${COPY.cutout.quotaLabel} ${cutoutQuota.remaining}/${cutoutQuota.limit}）`
              : COPY.cutout.buttonLabel
          }
          className="w-full min-h-[46px] px-4 rounded-2xl btn-primary-ivory text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
        >
          <Scissors className="w-4 h-4 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span>{COPY.cutout.createButton}</span>
        </button>

        {photoSrc && (
          <button
            type="button"
            onClick={() => {
              void dataUrlToBlob(photoSrc)
                .then((blob) => openCutoutModal(blob, null))
                .catch(() => showToast(COPY.emptyStage.invalidFile, 'error'));
            }}
            className="w-full min-h-[40px] px-4 rounded-xl glass-capsule text-xs font-medium text-[#F4F5F7] flex items-center justify-center gap-2 cursor-pointer"
          >
            <Crop className="w-3.5 h-3.5 shrink-0" strokeWidth={1.85} aria-hidden="true" />
            <span>{COPY.cutout.fromCanvasButton}</span>
          </button>
        )}

        {cutoutQuota && (
          <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/[0.06] border border-white/12 text-[11px]">
            <span className="text-[#C5C9D4]">{COPY.cutout.quotaLabel}</span>
            <span className="font-numeric font-semibold text-[#F4F5F7]">
              {cutoutQuota.remaining} / {cutoutQuota.limit}
            </span>
          </div>
        )}
      </div>

      {/* Personal Cutout Sticker Collection ("我的去背貼圖") */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[13px] font-semibold text-[#F4F5F7]">
            {COPY.cutout.myCutoutsTitle}
          </span>
          <span className="font-numeric text-[11px] text-[#C5C9D4]">
            {cutoutLibrary.length}/{MAX_SAVED_CUTOUTS}
          </span>
        </div>

        {cutoutLibrary.length === 0 ? (
          <div className="rounded-2xl bg-white/[0.05] border border-white/12 px-4 py-7 flex flex-col items-center text-center gap-2.5">
            <div className="w-11 h-11 rounded-2xl bg-white/[0.08] border border-white/15 flex items-center justify-center text-[#F4F5F7]">
              <Sticker className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <p className="text-xs font-semibold text-[#F4F5F7]">{COPY.cutout.emptyTitle}</p>
            <p className="text-[11px] leading-relaxed text-[#C5C9D4] max-w-[24ch]">
              {COPY.cutout.emptySubtitle}
            </p>
          </div>
        ) : (
          <>
            <p className="text-[11px] text-[#C5C9D4]">{COPY.cutout.tapToInsertHint}</p>
            <div className="grid grid-cols-3 gap-2">
              {cutoutLibrary.map((item) => (
                <div
                  key={item.id}
                  className="relative group aspect-square rounded-2xl cutout-checkerboard border border-white/18 hover:border-white/40 transition-colors overflow-hidden"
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
                    }}
                    className="w-full h-full p-2 flex items-center justify-center cursor-pointer"
                  >
                    <img
                      src={item.previewDataUrl}
                      alt=""
                      className="max-w-full max-h-full object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.55)]"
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
                    className="absolute top-1 right-1 w-6 h-6 rounded-full bg-[#0B0C10]/85 border border-white/25 text-white opacity-0 group-hover:opacity-100 focus:opacity-100 flex items-center justify-center transition-opacity cursor-pointer"
                  >
                    <X className="w-3 h-3" strokeWidth={2.2} aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
