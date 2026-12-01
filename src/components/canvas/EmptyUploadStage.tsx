import { useState, type DragEvent } from 'react';
import { FolderClock, ImagePlus, Sparkles } from 'lucide-react';
import caLogoUrl from '../../assets/ca-logo.svg';
import { COPY } from '../../constants/copy.zh-TW';
import { useLongPress } from '../../hooks/useLongPress';
import { useEditorStore } from '../../store/useEditorStore';

interface EmptyUploadStageProps {
  onSelectFile: (file: File) => void;
  onRequestFileDialog: () => void;
  onStartBlank: () => void;
}

export function EmptyUploadStage({
  onSelectFile,
  onRequestFileDialog,
  onStartBlank,
}: EmptyUploadStageProps) {
  const [dragOver, setDragOver] = useState(false);
  const draftsCount = useEditorStore((s) => s.draftsList.length);
  const setDraftsModalOpen = useEditorStore((s) => s.setDraftsModalOpen);
  const setDebugDrawerOpen = useEditorStore((s) => s.setDebugDrawerOpen);
  const logoLongPress = useLongPress(() => setDebugDrawerOpen(true));

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!dragOver) setDragOver(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setDragOver(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) onSelectFile(file);
  };

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative w-full h-full flex items-center justify-center p-5 sm:p-8"
    >
      <div
        className={`w-full max-w-[440px] rounded-3xl glass-panel px-6 py-9 sm:px-9 sm:py-11 flex flex-col items-center text-center transition-all duration-200 animate-modal-in ${
          dragOver ? 'border-white/50 scale-[1.01] bg-white/[0.08]' : ''
        }`}
      >
        <div
          {...logoLongPress}
          className="w-16 h-16 rounded-2xl overflow-hidden border border-white/20 shadow-[0_12px_32px_rgba(0,0,0,0.65)] mb-6 shrink-0 select-none touch-none"
        >
          <img
            src={caLogoUrl}
            alt="CA Studio"
            draggable={false}
            className="w-full h-full object-cover pointer-events-none"
          />
        </div>

        <h1 className="text-xl sm:text-[22px] font-semibold tracking-tight text-[#F4F5F7] text-balance">
          {dragOver ? COPY.emptyStage.dropHint : COPY.emptyStage.title}
        </h1>

        <p className="mt-3 text-sm leading-relaxed text-[#B4B8C2] max-w-[34ch]">
          {COPY.emptyStage.subtitle}
        </p>

        <div className="mt-7 w-full flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onRequestFileDialog}
            className="w-full min-h-[48px] px-5 rounded-full btn-primary-ivory text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <ImagePlus className="w-4 h-4 shrink-0" strokeWidth={2} aria-hidden="true" />
            <span>{COPY.emptyStage.uploadButton}</span>
          </button>

          <button
            type="button"
            onClick={onStartBlank}
            className="w-full min-h-[46px] px-5 rounded-full glass-capsule text-[#F4F5F7] text-sm font-medium flex items-center justify-center gap-2 cursor-pointer"
          >
            <Sparkles
              className="w-4 h-4 shrink-0 text-[#B4B8C2]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>{COPY.emptyStage.blankButton}</span>
          </button>

          {draftsCount > 0 && (
            <button
              type="button"
              onClick={() => setDraftsModalOpen(true)}
              className="w-full min-h-[44px] px-5 rounded-full glass-capsule text-[#B4B8C2] hover:text-white text-xs font-medium flex items-center justify-center gap-2 cursor-pointer"
            >
              <FolderClock className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>
                {COPY.emptyStage.openDraftsButton}（{draftsCount}）
              </span>
            </button>
          )}
        </div>

        <p className="mt-6 text-xs text-[#A6ABB8] leading-relaxed">
          {COPY.emptyStage.formatsHint}
        </p>
      </div>
    </div>
  );
}
