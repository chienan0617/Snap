import { useState, type JSX } from 'react';
import { Check, Download, Home, Loader2, Redo2, Undo2 } from 'lucide-react';
import caLogoUrl from '../../../assets/ca-logo.svg';
import type { MasterVuLevels } from '../engine/audioPlaybackEngine';
import { useAudioStore } from '../store/useAudioStore';

interface AudioTopBarProps {
  onBackToHub: () => void;
  onOpenExport: () => void;
  vuLevels: MasterVuLevels;
}

function amplitudeToDbLabel(peak: number): string {
  if (peak <= 0.0005) return '-∞ dB';
  const db = 20 * Math.log10(Math.min(1.5, peak));
  return `${db >= 0 ? '+' : ''}${db.toFixed(1)} dB`;
}

function VuChannelStrip({ label, level, clipped }: { label: 'L' | 'R'; level: number; clipped: boolean }): JSX.Element {
  const pct = Math.max(0, Math.min(100, Math.round(level * 100)));
  const fillColor = clipped
    ? '#EF4444'
    : pct >= 78
      ? '#D4A373'
      : '#7B9683';

  return (
    <div className="flex items-center gap-1.5">
      <span className="font-numeric text-[10px] text-[#A6ABB8] w-2.5">{label}</span>
      <div className="w-20 sm:w-28 h-1.5 rounded-full bg-white/10 overflow-hidden">
        <div
          style={{ width: `${pct}%`, backgroundColor: fillColor }}
          className="h-full rounded-full transition-[width] duration-75"
        />
      </div>
    </div>
  );
}

export function AudioTopBar({
  onBackToHub,
  onOpenExport,
  vuLevels,
}: AudioTopBarProps): JSX.Element {
  const title = useAudioStore((s) => s.title);
  const clipCount = useAudioStore((s) => s.payload.clips.length);
  const undoCount = useAudioStore((s) => s.undoStack.length);
  const redoCount = useAudioStore((s) => s.redoStack.length);
  const autoSaveStatus = useAudioStore((s) => s.autoSaveStatus);

  const setTitle = useAudioStore((s) => s.setTitle);
  const undo = useAudioStore((s) => s.undo);
  const redo = useAudioStore((s) => s.redo);
  const showToast = useAudioStore((s) => s.showToast);

  const [editingTitle, setEditingTitle] = useState(false);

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
              aria-label="音訊專案名稱"
              onChange={(e) => setTitle(e.target.value)}
              onBlur={() => setEditingTitle(false)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                if (e.key === 'Enter' || e.key === 'Escape') {
                  setEditingTitle(false);
                }
              }}
              className="w-32 sm:w-48 h-8 px-2.5 rounded-lg bg-[#181B24] border border-white/25 text-xs font-medium text-[#F4F5F7] focus:outline-none"
            />
          ) : (
            <button
              type="button"
              onClick={() => setEditingTitle(true)}
              title="點擊重新命名專案"
              className="max-w-[120px] sm:max-w-[200px] text-left text-xs sm:text-sm font-semibold tracking-tight text-[#F4F5F7] hover:text-white truncate cursor-pointer"
            >
              {title || '未命名音訊專案'}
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

      {/* Center: Stereo Master VU Meter */}
      <div
        role="meter"
        aria-label="主輸出分貝表"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(vuLevels.peak * 100)}
        className="hidden md:flex items-center gap-3 px-3 py-1.5 rounded-xl bg-[#161922] border border-white/10 shrink-0"
      >
        <div className="space-y-1">
          <VuChannelStrip label="L" level={vuLevels.left} clipped={vuLevels.clipped} />
          <VuChannelStrip label="R" level={vuLevels.right} clipped={vuLevels.clipped} />
        </div>
        <div className="flex items-center gap-1.5 pl-1 border-l border-white/10">
          <span
            className={`w-2 h-2 rounded-full transition-colors ${
              vuLevels.clipped ? 'bg-[#EF4444]' : vuLevels.peak > 0.02 ? 'bg-[#7B9683]' : 'bg-white/18'
            }`}
            title={vuLevels.clipped ? '輸出過載警示 (0 dBFS)' : '主輸出正常'}
          />
          <span
            className={`font-numeric text-[11px] w-14 text-right ${
              vuLevels.clipped ? 'text-[#FCA5A5] font-semibold' : 'text-[#C5C9D4]'
            }`}
          >
            {amplitudeToDbLabel(vuLevels.peak)}
          </span>
        </div>
      </div>

      {/* Right: Compact Mobile VU dot + Undo/Redo + Export CTA */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {/* Compact mobile VU indicator */}
        <div
          aria-hidden="true"
          className="md:hidden flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#161922] border border-white/10"
        >
          <span
            className={`w-1.5 h-4 rounded-full transition-colors ${
              vuLevels.clipped
                ? 'bg-[#EF4444]'
                : vuLevels.peak > 0.65
                  ? 'bg-[#D4A373]'
                  : vuLevels.peak > 0.02
                    ? 'bg-[#7B9683]'
                    : 'bg-white/15'
            }`}
          />
          <div className="w-8 h-1.5 rounded-full bg-white/10 overflow-hidden">
            <div
              style={{
                width: `${Math.round(vuLevels.peak * 100)}%`,
                backgroundColor: vuLevels.clipped ? '#EF4444' : '#7B9683',
              }}
              className="h-full rounded-full"
            />
          </div>
        </div>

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
