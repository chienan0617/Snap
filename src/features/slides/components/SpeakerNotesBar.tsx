import { useState, type JSX } from 'react';
import { ChevronDown, ChevronUp, StickyNote } from 'lucide-react';
import { useSlidesStore } from '../store/useSlidesStore';

export function SpeakerNotesBar(): JSX.Element {
  const [expanded, setExpanded] = useState(false);
  const activeSlide = useSlidesStore((s) => s.slides.find((sl) => sl.id === s.activeSlideId));
  const updateSpeakerNotes = useSlidesStore((s) => s.updateSpeakerNotes);

  const notes = activeSlide?.speakerNotes ?? '';

  return (
    <div className="border-t border-white/10 glass-chrome shrink-0">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="w-full h-9 px-3.5 flex items-center justify-between text-xs text-[#C5C9D4] hover:text-[#F4F5F7] cursor-pointer"
      >
        <span className="inline-flex items-center gap-2 min-w-0">
          <StickyNote className="w-3.5 h-3.5 text-[#D4A373] shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span className="font-medium">講者備忘稿</span>
          {!expanded && notes.trim().length > 0 && (
            <span className="text-[#A6ABB8] truncate max-w-[360px]">— {notes.trim()}</span>
          )}
        </span>
        <span className="inline-flex items-center gap-2 shrink-0">
          <span className="font-numeric text-[11px] text-[#A6ABB8]">{notes.length} 字</span>
          {expanded ? (
            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
          )}
        </span>
      </button>

      {expanded && (
        <div className="px-3.5 pb-3">
          <textarea
            value={notes}
            onChange={(e) => updateSpeakerNotes(e.target.value)}
            rows={3}
            placeholder="輸入此頁的演講提示、轉場語或數據補充（匯出 PPTX 時會自動寫入講者備忘稿，放映模式亦可切換檢視）"
            aria-label="講者備忘稿內容"
            className="w-full rounded-xl bg-[#0B0C10] border border-white/12 px-3 py-2 text-xs text-[#F4F5F7] placeholder:text-[#A6ABB8]/60 resize-none focus:border-white/30 focus:outline-none studio-scroll"
          />
        </div>
      )}
    </div>
  );
}
