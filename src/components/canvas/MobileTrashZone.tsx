import { Trash2 } from 'lucide-react';
import { COPY } from '../../constants/copy.zh-TW';
import { useEditorStore } from '../../store/useEditorStore';

export function MobileTrashZone() {
  const dragging = useEditorStore((s) => s.draggingLayerOnMobile);
  const hovering = useEditorStore((s) => s.hoveringMobileTrash);

  if (!dragging) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 pointer-events-none safe-bottom"
    >
      <div
        className={`flex flex-col items-center gap-1.5 px-5 py-3 rounded-full border transition-all duration-150 ${
          hovering
            ? 'bg-[#EF4444]/90 border-red-300 text-white scale-110 shadow-[0_12px_32px_rgba(239,68,68,0.45)]'
            : 'glass-bar text-[#F4F5F7]'
        }`}
      >
        <Trash2 className="w-5 h-5" strokeWidth={1.85} aria-hidden="true" />
        <span className="text-[11px] font-medium whitespace-nowrap">
          {hovering ? COPY.text.trashActive : COPY.text.trashHint}
        </span>
      </div>
    </div>
  );
}
