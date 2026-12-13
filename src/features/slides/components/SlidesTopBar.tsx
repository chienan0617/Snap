import type { JSX } from 'react';
import {
  ArrowLeft,
  Check,
  Download,
  Group,
  LayoutGrid,
  Play,
  Redo2,
  Undo2,
  Ungroup,
} from 'lucide-react';
import { ASPECT_RATIO_OPTIONS } from '../constants/slideConfig';
import { useSlidesStore } from '../store/useSlidesStore';
import type { SlideAspectRatio } from '../types/slides.types';

export interface SlidesTopBarProps {
  onBackToHub: () => void;
  onStartPresent: () => void;
  onOpenExport: () => void;
  onOpenGridOverview: () => void;
}

export function SlidesTopBar({
  onBackToHub,
  onStartPresent,
  onOpenExport,
  onOpenGridOverview,
}: SlidesTopBarProps): JSX.Element {
  const title = useSlidesStore((s) => s.title);
  const aspectRatio = useSlidesStore((s) => s.aspectRatio);
  const saveStatus = useSlidesStore((s) => s.saveStatus);
  const canUndo = useSlidesStore((s) => s.past.length > 0);
  const canRedo = useSlidesStore((s) => s.future.length > 0);
  const selectedElementIds = useSlidesStore((s) => s.selectedElementIds);
  const activeSlide = useSlidesStore((s) => s.slides.find((sl) => sl.id === s.activeSlideId));

  const setTitle = useSlidesStore((s) => s.setTitle);
  const setAspectRatio = useSlidesStore((s) => s.setAspectRatio);
  const undo = useSlidesStore((s) => s.undo);
  const redo = useSlidesStore((s) => s.redo);
  const groupSelectedElements = useSlidesStore((s) => s.groupSelectedElements);
  const ungroupSelectedElements = useSlidesStore((s) => s.ungroupSelectedElements);

  const hasGroupedSelection = Boolean(
    activeSlide?.elements.some(
      (el) => selectedElementIds.includes(el.id) && el.groupId !== null,
    ),
  );
  const canGroup = selectedElementIds.length >= 2;

  return (
    <header className="border-b border-white/10 glass-chrome shrink-0 z-30 pt-[env(safe-area-inset-top)]">
      <div className="h-14 px-2.5 sm:px-4 flex items-center justify-between gap-2">
      {/* Left: Hub Back + Editable Title */}
      <div className="flex items-center gap-2 min-w-0 flex-1 max-w-[340px]">
        <button
          type="button"
          onClick={onBackToHub}
          aria-label="返回 Studio Hub 首頁"
          className="w-10 h-10 min-w-[40px] rounded-xl glass-capsule flex items-center justify-center text-[#F4F5F7] shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
        </button>

        <div className="min-w-0 flex-1">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={48}
            aria-label="簡報名稱"
            className="w-full bg-transparent text-sm font-semibold text-[#F4F5F7] truncate px-2 py-1 rounded-lg hover:bg-white/[0.05] focus:bg-[#13151B] focus:outline-none focus:ring-1 focus:ring-white/30"
          />
        </div>

        <span className="hidden md:inline-flex items-center gap-1 text-[11px] text-[#A6ABB8] shrink-0">
          {saveStatus === 'saving' ? (
            '儲存中…'
          ) : saveStatus === 'saved' ? (
            <>
              <Check className="w-3 h-3 text-[#7B9683]" aria-hidden="true" />
              <span>已儲存</span>
            </>
          ) : null}
        </span>
      </div>

      {/* Center: Aspect Ratio & Undo/Redo + Group Controls */}
      <div className="flex items-center gap-1.5 shrink-0">
        <div className="hidden md:flex items-center gap-0.5 p-0.5 rounded-xl bg-[#0B0C10] border border-white/12">
          {ASPECT_RATIO_OPTIONS.map((opt) => {
            const active = aspectRatio === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setAspectRatio(opt.id as SlideAspectRatio)}
                title={opt.hint}
                className={`px-2.5 h-8 rounded-lg font-numeric text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-white/16 text-[#F4F5F7]'
                    : 'text-[#A6ABB8] hover:text-[#F4F5F7]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={!canUndo}
            onClick={undo}
            aria-label="復原上一步"
            title="復原 (Ctrl/Cmd+Z)"
            className="w-9 h-9 rounded-xl glass-capsule flex items-center justify-center text-[#F4F5F7] disabled:opacity-35 cursor-pointer"
          >
            <Undo2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={redo}
            aria-label="重做下一步"
            title="重做 (Ctrl/Cmd+Shift+Z)"
            className="w-9 h-9 rounded-xl glass-capsule flex items-center justify-center text-[#F4F5F7] disabled:opacity-35 cursor-pointer"
          >
            <Redo2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        {(canGroup || hasGroupedSelection) && (
          <div className="hidden lg:flex items-center gap-1 pl-1 border-l border-white/10">
            {canGroup && !hasGroupedSelection && (
              <button
                type="button"
                onClick={groupSelectedElements}
                title="群組選取物件 (Ctrl/Cmd+G)"
                className="h-9 px-2.5 rounded-xl glass-capsule text-xs font-medium text-[#F4F5F7] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Group className="w-3.5 h-3.5" aria-hidden="true" />
                <span>群組</span>
              </button>
            )}
            {hasGroupedSelection && (
              <button
                type="button"
                onClick={ungroupSelectedElements}
                title="解散群組 (Ctrl/Cmd+Shift+G)"
                className="h-9 px-2.5 rounded-xl glass-capsule text-xs font-medium text-[#D4A373] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Ungroup className="w-3.5 h-3.5" aria-hidden="true" />
                <span>解散群組</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Right: Grid Overview, Present, Export */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenGridOverview}
          aria-label="投影片總覽排序"
          title="投影片總覽"
          className="hidden sm:inline-flex w-9 h-9 rounded-xl glass-capsule items-center justify-center text-[#C5C9D4] hover:text-white cursor-pointer"
        >
          <LayoutGrid className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onStartPresent}
          className="min-h-[40px] px-3 sm:px-3.5 rounded-full glass-capsule text-xs font-semibold text-[#F4F5F7] inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Play className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
          <span className="hidden sm:inline">放映</span>
        </button>

        <button
          type="button"
          onClick={onOpenExport}
          className="min-h-[40px] px-3.5 sm:px-4 rounded-full btn-primary-ivory text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
          <span>匯出</span>
        </button>
      </div>
      </div>
    </header>
  );
}
