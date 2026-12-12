import { useState, type JSX } from 'react';
import { Check, Download, Home, Loader2, Redo2, Undo2 } from 'lucide-react';
import caLogoUrl from '../../../assets/ca-logo.svg';
import { VIDEO_ASPECT_RATIOS } from '../constants/videoConfig';
import { useVideoStore } from '../store/useVideoStore';

interface VideoTopBarProps {
  onBackToHub: () => void;
  onOpenExport: () => void;
}

export function VideoTopBar({ onBackToHub, onOpenExport }: VideoTopBarProps): JSX.Element {
  const title = useVideoStore((s) => s.title);
  const aspectRatio = useVideoStore((s) => s.payload.aspectRatio);
  const clipCount = useVideoStore((s) => s.payload.clips.length);
  const undoCount = useVideoStore((s) => s.undoStack.length);
  const redoCount = useVideoStore((s) => s.redoStack.length);
  const autoSaveStatus = useVideoStore((s) => s.autoSaveStatus);

  const setTitle = useVideoStore((s) => s.setTitle);
  const setAspectRatio = useVideoStore((s) => s.setAspectRatio);
  const undo = useVideoStore((s) => s.undo);
  const redo = useVideoStore((s) => s.redo);
  const showToast = useVideoStore((s) => s.showToast);

  const [editingTitle, setEditingTitle] = useState(false);

  const handleCycleAspectRatio = () => {
    const idx = VIDEO_ASPECT_RATIOS.findIndex((r) => r.id === aspectRatio);
    const next = VIDEO_ASPECT_RATIOS[(idx + 1) % VIDEO_ASPECT_RATIOS.length];
    setAspectRatio(next.id);
    showToast(`已切換比例為 ${next.shortLabel}`);
  };

  return (
    <header className="min-h-[56px] px-3 sm:px-4 safe-top py-1.5 flex items-center justify-between gap-2 sm:gap-3 border-b border-white/10 glass-chrome z-20 shrink-0">
      {/* Left: Back to Hub + Logo + Editable Title + Auto-save Status */}
      <div className="flex items-center gap-2 min-w-0">
        <button
          type="button"
          onClick={onBackToHub}
          aria-label="返回 Studio Hub"
          title="儲存並返回 Studio Hub"
          className="w-10 h-10 sm:w-9 sm:h-9 rounded-xl glass-capsule flex items-center justify-center text-[#F4F5F7] shrink-0 cursor-pointer"
        >
          <Home className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
        </button>

        <div className="hidden sm:block w-8 h-8 rounded-lg overflow-hidden border border-white/22 shrink-0">
          <img
            src={caLogoUrl}
            alt="CA Studio"
            draggable={false}
            className="w-full h-full object-cover"
          />
        </div>

        <div className="min-w-0 flex items-center gap-2">
          {editingTitle ? (
            <input
              type="text"
              value={title}
              autoFocus
              maxLength={48}
              aria-label="影片專案名稱"
              onChange={(e) => setTitle(e.target.value)}
              onBlur={() => setEditingTitle(false)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                if (e.key === 'Enter' || e.key === 'Escape') {
                  setEditingTitle(false);
                }
              }}
              className="w-32 sm:w-44 h-8 px-2.5 rounded-lg bg-[#181B24] border border-white/25 text-xs font-medium text-[#F4F5F7] focus:outline-none"
            />
          ) : (
            <button
              type="button"
              onClick={() => setEditingTitle(true)}
              title="點擊重新命名專案"
              className="max-w-[110px] sm:max-w-[180px] text-left text-xs sm:text-sm font-semibold tracking-tight text-[#F4F5F7] hover:text-white truncate cursor-pointer"
            >
              {title || '未命名影片'}
            </button>
          )}

          {autoSaveStatus !== 'idle' && (
            <span className="hidden lg:inline-flex items-center gap-1 text-[11px] text-[#A6ABB8] shrink-0">
              {autoSaveStatus === 'saving' && (
                <>
                  <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                  <span>儲存中</span>
                </>
              )}
              {autoSaveStatus === 'saved' && (
                <>
                  <Check className="w-3 h-3 text-[#F4F5F7]" strokeWidth={2} aria-hidden="true" />
                  <span>已儲存</span>
                </>
              )}
              {autoSaveStatus === 'error' && (
                <span className="text-[#EF4444]">儲存失敗</span>
              )}
            </span>
          )}
        </div>
      </div>

      {/* Center: Aspect Ratio Selector (desktop segmented pill / mobile cycle button) */}
      <nav
        aria-label="影片畫布比例"
        className="hidden md:flex items-center gap-1 p-1 rounded-xl bg-[#161821] border border-white/12 shrink-0"
      >
        {VIDEO_ASPECT_RATIOS.map((ratio) => {
          const active = aspectRatio === ratio.id;
          return (
            <button
              key={ratio.id}
              type="button"
              aria-pressed={active}
              onClick={() => setAspectRatio(ratio.id)}
              className={`h-7 px-3 rounded-lg font-numeric text-xs font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-white/20 text-white border border-white/30'
                  : 'text-[#A6ABB8] hover:text-white border border-transparent'
              }`}
            >
              {ratio.shortLabel}
            </button>
          );
        })}
      </nav>

      {/* Right: Mobile ratio pill + Undo/Redo + Export CTA */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <button
          type="button"
          onClick={handleCycleAspectRatio}
          aria-label={`切換畫布比例，目前為 ${aspectRatio}`}
          className="md:hidden min-h-[40px] px-2.5 rounded-xl glass-capsule font-numeric text-xs font-medium text-[#F4F5F7] cursor-pointer"
        >
          {aspectRatio}
        </button>

        <button
          type="button"
          disabled={undoCount === 0}
          onClick={() => {
            if (undo()) showToast('已復原');
          }}
          aria-label="復原"
          title="復原 (Ctrl+Z)"
          className="w-10 h-10 sm:w-9 sm:h-9 rounded-xl glass-capsule flex items-center justify-center text-[#F4F5F7] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
        >
          <Undo2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
        </button>

        <button
          type="button"
          disabled={redoCount === 0}
          onClick={() => {
            if (redo()) showToast('已重做');
          }}
          aria-label="重做"
          title="重做 (Ctrl+Shift+Z)"
          className="w-10 h-10 sm:w-9 sm:h-9 rounded-xl glass-capsule flex items-center justify-center text-[#F4F5F7] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
        >
          <Redo2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
        </button>

        <button
          type="button"
          disabled={clipCount === 0}
          onClick={onOpenExport}
          className="min-h-[40px] sm:min-h-[36px] px-3.5 sm:px-4 rounded-xl btn-primary-ivory text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
          <span>匯出</span>
        </button>
      </div>
    </header>
  );
}
