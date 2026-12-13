import { useState, type JSX, type MouseEvent } from 'react';
import { AudioLines, Film, Image, Presentation, Trash2 } from 'lucide-react';
import type { StudioProjectMeta } from '../types/project.types';

interface RecentProjectCardProps {
  project: StudioProjectMeta;
  onOpen: () => void;
  onDelete: () => void;
}

function formatDurationMs(durationMs: number): string {
  const safe = Math.max(0, Math.round(durationMs));
  const totalSec = Math.floor(safe / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return '剛剛';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} 分鐘前`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} 小時前`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay} 天前`;
  const d = new Date(timestamp);
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
}

export function RecentProjectCard({
  project,
  onOpen,
  onDelete,
}: RecentProjectCardProps): JSX.Element {
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const isVideo = project.kind === 'video';
  const isAudio = project.kind === 'audio';
  const isSlides = project.kind === 'slides';
  const kindLabel = isVideo ? '影片' : isAudio ? '音訊' : isSlides ? '簡報' : '照片';

  const handleRequestDelete = (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setConfirmingDelete(true);
  };

  const handleCancelDelete = (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setConfirmingDelete(false);
  };

  const handleConfirmDelete = (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setConfirmingDelete(false);
    onDelete();
  };

  const renderKindIcon = (sizeClass: string) => {
    if (isVideo) {
      return <Film className={sizeClass} strokeWidth={1.75} aria-hidden="true" />;
    }
    if (isAudio) {
      return <AudioLines className={sizeClass} strokeWidth={1.75} aria-hidden="true" />;
    }
    if (isSlides) {
      return <Presentation className={sizeClass} strokeWidth={1.75} aria-hidden="true" />;
    }
    return <Image className={sizeClass} strokeWidth={1.75} aria-hidden="true" />;
  };

  const rightMetaLabel = isAudio
    ? `${project.trackCount ?? 1} 軌`
    : isSlides && project.slideCount
      ? `${project.slideCount} 頁 · ${project.aspectRatio}`
      : project.aspectRatio;

  const deleteNote = isVideo
    ? '本地影片素材將一併移除。'
    : isAudio
      ? '本地音訊素材將一併移除。'
      : isSlides
        ? '本地簡報媒體將一併移除。'
        : '';

  return (
    <article
      className="group relative flex flex-col rounded-2xl bg-[#13151B] border border-white/12 overflow-hidden transition-[transform,border-color,background-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 hover:border-white/25 hover:bg-[#171A22]"
    >
      {/* Main clickable preview & metadata trigger */}
      <button
        type="button"
        onClick={onOpen}
        aria-label={`繼續編輯${kindLabel}專案：${project.title}`}
        className="w-full text-left flex flex-col cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#F4F5F7]"
      >
        <div className="relative aspect-[4/3] w-full bg-[#0E1015] overflow-hidden border-b border-white/8">
          {project.thumbnailDataUrl ? (
            <img
              src={project.thumbnailDataUrl}
              alt={project.title}
              loading="lazy"
              className="w-full h-full object-cover transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.03]"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-[#A6ABB8]/80 px-4">
              {isAudio ? (
                <>
                  <div className="w-full max-w-[140px] flex items-center justify-center gap-1 h-10" aria-hidden="true">
                    {[28, 62, 44, 88, 70, 96, 54, 78, 40, 84, 66, 36, 58, 30].map((h, i) => (
                      <span
                        key={i}
                        style={{ height: `${h}%` }}
                        className="flex-1 rounded-full bg-[#D4A373]/65"
                      />
                    ))}
                  </div>
                  <span className="font-numeric text-[11px] tracking-wide text-[#C5C9D4]">
                    {rightMetaLabel}
                  </span>
                </>
              ) : (
                <>
                  {renderKindIcon('w-7 h-7')}
                  <span className="font-numeric text-[11px] tracking-wide">
                    {project.aspectRatio}
                  </span>
                </>
              )}
            </div>
          )}

          {/* Top-left kind badge */}
          <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#0B0C10]/82 backdrop-blur-md border border-white/15 text-[11px] font-medium text-[#F4F5F7]">
            {renderKindIcon('w-3 h-3 text-[#C5C9D4]')}
            <span>{kindLabel}</span>
          </span>

          {/* Bottom-right duration badge (video & audio only; photo durationMs is always null) */}
          {(isVideo || isAudio) && project.durationMs !== null && (
            <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-md bg-[#0B0C10]/84 backdrop-blur-md border border-white/14 font-numeric text-[11px] font-medium text-[#F4F5F7]">
              {formatDurationMs(project.durationMs)}
            </span>
          )}
        </div>

        <div className="px-3.5 py-3 min-w-0">
          <h3 className="text-[14px] font-semibold text-[#F4F5F7] truncate pr-8">
            {project.title || '未命名作品'}
          </h3>
          <div className="mt-1 flex items-center justify-between gap-2 text-xs text-[#A6ABB8]">
            <span className="truncate">{formatRelativeTime(project.updatedAt)}</span>
            <span className="font-numeric shrink-0 text-[11px] text-[#C5C9D4]">
              {rightMetaLabel}
            </span>
          </div>
        </div>
      </button>

      {/* Top-right delete trigger (or inline two-step confirmation bar) */}
      {!confirmingDelete ? (
        <button
          type="button"
          onClick={handleRequestDelete}
          aria-label={`刪除專案 ${project.title}`}
          title="刪除專案"
          className="absolute top-2 right-2 w-9 h-9 min-w-[36px] min-h-[36px] rounded-full bg-[#0B0C10]/72 backdrop-blur-md border border-white/15 flex items-center justify-center text-[#C5C9D4] hover:text-[#EF4444] hover:border-[#EF4444]/45 hover:bg-[#0B0C10]/90 transition-colors cursor-pointer sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
        >
          <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
        </button>
      ) : (
        <div
          role="alertdialog"
          aria-label="確認刪除專案"
          onClick={(e) => e.stopPropagation()}
          className="absolute inset-0 z-10 bg-[#0B0C10]/92 backdrop-blur-md p-4 flex flex-col items-center justify-center text-center gap-3 animate-overlay-in"
        >
          <p className="text-xs font-medium text-[#F4F5F7] leading-relaxed">
            確定刪除「<span className="font-semibold">{project.title}</span>」？
            {deleteNote}
          </p>
          <div className="flex items-center gap-2 w-full">
            <button
              type="button"
              onClick={handleCancelDelete}
              className="flex-1 min-h-[40px] px-3 rounded-xl glass-capsule text-xs font-medium text-[#F4F5F7] cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleConfirmDelete}
              className="flex-1 min-h-[40px] px-3 rounded-xl bg-[#EF4444] hover:bg-[#DC2626] active:scale-[0.98] text-xs font-semibold text-white transition-all cursor-pointer"
            >
              確認刪除
            </button>
          </div>
        </div>
      )}
    </article>
  );
}
