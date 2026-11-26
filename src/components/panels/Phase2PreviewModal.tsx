import { X, CheckCircle2 } from 'lucide-react';
import { COPY } from '../../constants/copy.zh-TW';
import { useEditorStore } from '../../store/useEditorStore';

export function Phase2PreviewModal() {
  const feature = useEditorStore((s) => s.phase2Feature);
  const setPhase2Feature = useEditorStore((s) => s.setPhase2Feature);

  if (!feature) return null;

  const detail = COPY.phase2.features[feature];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="phase2-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
      onClick={() => setPhase2Feature(null)}
    >
      <div
        className="w-full max-w-md rounded-2xl glass-panel p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1.5">
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-white/10 text-[#F4F5F7] border border-white/15">
              {COPY.phase2.label}
            </span>
            <h2 id="phase2-modal-title" className="text-base font-semibold text-[#F4F5F7]">
              {detail.title}
            </h2>
          </div>
          <button
            type="button"
            aria-label={COPY.phase2.close}
            onClick={() => setPhase2Feature(null)}
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#B4B8C2] hover:text-white glass-capsule cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <p className="text-sm leading-relaxed text-[#B4B8C2]">{detail.summary}</p>

        <ul className="space-y-2 pt-1">
          {detail.items.map((item) => (
            <li key={item} className="flex items-start gap-2.5 text-xs leading-relaxed text-[#F4F5F7]">
              <CheckCircle2
                className="w-4 h-4 text-[#B4B8C2] shrink-0 mt-0.5"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>{item}</span>
            </li>
          ))}
        </ul>

        <div className="pt-2 flex justify-end">
          <button
            type="button"
            onClick={() => setPhase2Feature(null)}
            className="min-h-[40px] px-5 rounded-full bg-[#F4F5F7] text-[#0B0C10] text-xs font-semibold hover:bg-white transition-colors cursor-pointer"
          >
            {COPY.phase2.close}
          </button>
        </div>
      </div>
    </div>
  );
}
