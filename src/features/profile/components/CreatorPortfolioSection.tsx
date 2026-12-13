import { useMemo, useState, type JSX, type MouseEvent } from 'react';
import {
  ArrowRight,
  AudioLines,
  Clapperboard,
  Film,
  Image,
  Pin,
  Presentation,
  SlidersHorizontal,
} from 'lucide-react';
import type { ProjectKind, StudioProjectMeta } from '../../hub/types/project.types';
import type { PortfolioFilterTab } from '../types/profile.types';

interface CreatorPortfolioSectionProps {
  projects: StudioProjectMeta[];
  pinnedProjectIds: string[];
  isLoading: boolean;
  onOpenProject: (id: string, kind: ProjectKind) => void;
  onTogglePin: (projectId: string) => void;
  onCreateProject: (kind: ProjectKind) => void;
}

function formatDurationMs(durationMs: number): string {
  const safe = Math.max(0, Math.round(durationMs));
  const totalSec = Math.floor(safe / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatDateLabel(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return '剛剛更新';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} 分鐘前`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} 小時前`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay} 天前`;
  const d = new Date(timestamp);
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
}

function getKindMeta(kind: ProjectKind): { label: string; icon: JSX.Element } {
  switch (kind) {
    case 'video':
      return {
        label: '影片',
        icon: <Film className="w-3 h-3 text-[#C5C9D4]" strokeWidth={1.75} aria-hidden="true" />,
      };
    case 'audio':
      return {
        label: '音訊',
        icon: <AudioLines className="w-3 h-3 text-[#C5C9D4]" strokeWidth={1.75} aria-hidden="true" />,
      };
    case 'slides':
      return {
        label: '簡報',
        icon: <Presentation className="w-3 h-3 text-[#C5C9D4]" strokeWidth={1.75} aria-hidden="true" />,
      };
    default:
      return {
        label: '照片',
        icon: <Image className="w-3 h-3 text-[#C5C9D4]" strokeWidth={1.75} aria-hidden="true" />,
      };
  }
}

interface PortfolioWorkCardProps {
  project: StudioProjectMeta;
  isPinned: boolean;
  featured?: boolean;
  onOpen: () => void;
  onTogglePin: () => void;
}

function PortfolioWorkCard({
  project,
  isPinned,
  featured = false,
  onOpen,
  onTogglePin,
}: PortfolioWorkCardProps): JSX.Element {
  const kindMeta = getKindMeta(project.kind);
  const isAudio = project.kind === 'audio';
  const isVideo = project.kind === 'video';
  const isSlides = project.kind === 'slides';

  const rightMetaLabel = isAudio
    ? `${project.trackCount ?? 1} 軌`
    : isSlides && project.slideCount
      ? `${project.slideCount} 頁`
      : project.aspectRatio;

  const handlePinClick = (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    onTogglePin();
  };

  return (
    <article className="group relative flex flex-col rounded-2xl bg-[#13151B] border border-white/12 overflow-hidden transition-[transform,border-color,background-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 hover:border-white/25 hover:bg-[#171A22]">
      <button
        type="button"
        onClick={onOpen}
        aria-label={`開啟${kindMeta.label}作品：${project.title}`}
        className="w-full text-left flex flex-col cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#F4F5F7]"
      >
        <div
          className={`relative w-full bg-[#0E1015] overflow-hidden border-b border-white/8 ${
            featured ? 'aspect-[16/10]' : 'aspect-[4/3]'
          }`}
        >
          {project.thumbnailDataUrl ? (
            <img
              src={project.thumbnailDataUrl}
              alt={project.title}
              loading="lazy"
              className="w-full h-full object-cover transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.03]"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-[#A6ABB8]/85 px-4">
              {isAudio ? (
                <>
                  <div
                    className="w-full max-w-[160px] flex items-center justify-center gap-1 h-11"
                    aria-hidden="true"
                  >
                    {[28, 62, 44, 88, 70, 96, 54, 78, 40, 84, 66, 36, 58, 30].map((h, i) => (
                      <span
                        key={i}
                        style={{ height: `${h}%` }}
                        className="flex-1 rounded-full bg-[#D4A373]/65"
                      />
                    ))}
                  </div>
                  <span className="font-numeric text-[11px] text-[#C5C9D4]">{rightMetaLabel}</span>
                </>
              ) : (
                <>
                  {project.kind === 'video' ? (
                    <Film className="w-7 h-7" strokeWidth={1.6} aria-hidden="true" />
                  ) : project.kind === 'slides' ? (
                    <Presentation className="w-7 h-7" strokeWidth={1.6} aria-hidden="true" />
                  ) : (
                    <Image className="w-7 h-7" strokeWidth={1.6} aria-hidden="true" />
                  )}
                  <span className="font-numeric text-[11px]">{rightMetaLabel}</span>
                </>
              )}
            </div>
          )}

          {/* Top-left kind pill */}
          <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#0B0C10]/82 backdrop-blur-md border border-white/15 text-[11px] font-medium text-[#F4F5F7]">
            {kindMeta.icon}
            <span>{kindMeta.label}</span>
          </span>

          {/* Bottom-right duration badge */}
          {(isVideo || isAudio) && project.durationMs !== null && (
            <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-md bg-[#0B0C10]/84 backdrop-blur-md border border-white/14 font-numeric text-[11px] font-medium text-[#F4F5F7]">
              {formatDurationMs(project.durationMs)}
            </span>
          )}
        </div>

        <div className="px-3.5 py-3 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[14px] font-semibold text-[#F4F5F7] truncate">
              {project.title || '未命名作品'}
            </h3>
            {isPinned && (
              <span className="shrink-0 text-[11px] font-medium text-[#F4F5F7]/80">精選</span>
            )}
          </div>
          <div className="mt-1 flex items-center justify-between gap-2 text-xs text-[#A6ABB8]">
            <span className="truncate">{formatDateLabel(project.updatedAt)}</span>
            <span className="font-numeric shrink-0 text-[11px] text-[#C5C9D4]">
              {rightMetaLabel}
            </span>
          </div>
        </div>
      </button>

      {/* Top-right pin/unpin button */}
      <button
        type="button"
        onClick={handlePinClick}
        aria-pressed={isPinned}
        aria-label={isPinned ? `取消精選 ${project.title}` : `將 ${project.title} 設為精選作品`}
        title={isPinned ? '取消精選置頂' : '設為精選置頂'}
        className={`absolute top-2 right-2 w-9 h-9 rounded-full backdrop-blur-md border flex items-center justify-center transition-colors cursor-pointer ${
          isPinned
            ? 'bg-[#F4F5F7] text-[#0B0C10] border-[#F4F5F7]'
            : 'bg-[#0B0C10]/74 text-[#C5C9D4] border-white/16 hover:text-[#F4F5F7] hover:border-white/35 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100'
        }`}
      >
        <Pin className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
      </button>
    </article>
  );
}

export function CreatorPortfolioSection({
  projects,
  pinnedProjectIds,
  isLoading,
  onOpenProject,
  onTogglePin,
  onCreateProject,
}: CreatorPortfolioSectionProps): JSX.Element {
  const [activeTab, setActiveTab] = useState<PortfolioFilterTab>('all');

  const pinnedSet = useMemo(() => new Set(pinnedProjectIds), [pinnedProjectIds]);

  const pinnedProjects = useMemo(() => {
    const byId = new Map(projects.map((p) => [p.id, p]));
    return pinnedProjectIds
      .map((id) => byId.get(id))
      .filter((p): p is StudioProjectMeta => Boolean(p));
  }, [projects, pinnedProjectIds]);

  const hasSlides = useMemo(() => projects.some((p) => p.kind === 'slides'), [projects]);

  const filterTabs = useMemo(() => {
    const counts = {
      all: projects.length,
      pinned: pinnedProjects.length,
      photo: projects.filter((p) => p.kind === 'photo').length,
      video: projects.filter((p) => p.kind === 'video').length,
      audio: projects.filter((p) => p.kind === 'audio').length,
      slides: projects.filter((p) => p.kind === 'slides').length,
    };

    const base: { id: PortfolioFilterTab; label: string; count: number }[] = [
      { id: 'all', label: '全部', count: counts.all },
      { id: 'pinned', label: '精選', count: counts.pinned },
      { id: 'photo', label: '照片', count: counts.photo },
      { id: 'video', label: '影片', count: counts.video },
      { id: 'audio', label: '音訊', count: counts.audio },
    ];
    if (hasSlides) {
      base.push({ id: 'slides', label: '簡報', count: counts.slides });
    }
    return base;
  }, [projects, pinnedProjects.length, hasSlides]);

  const displayedProjects = useMemo(() => {
    if (activeTab === 'all') {
      // When viewing all, pinned items are shown in the featured spotlight above,
      // and remaining items appear below to avoid visual duplication.
      if (pinnedProjects.length > 0) {
        return projects.filter((p) => !pinnedSet.has(p.id));
      }
      return projects;
    }
    if (activeTab === 'pinned') {
      return pinnedProjects;
    }
    return projects.filter((p) => p.kind === activeTab);
  }, [activeTab, projects, pinnedProjects, pinnedSet]);

  const showFeaturedRow = activeTab === 'all' && pinnedProjects.length > 0;

  return (
    <section aria-labelledby="profile-portfolio-heading" className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-baseline gap-2.5">
          <h2
            id="profile-portfolio-heading"
            className="text-[18px] font-semibold tracking-[-0.015em] text-[#F4F5F7]"
          >
            作品集
          </h2>
          <span className="font-numeric text-xs text-[#A6ABB8]">{projects.length} 件</span>
        </div>

        <div
          role="tablist"
          aria-label="篩選個人作品集"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#13151B] border border-white/12 self-start sm:self-auto overflow-x-auto max-w-full scrollbar-none"
        >
          {filterTabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[36px] px-3 sm:px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                  active
                    ? 'bg-white/16 text-[#F4F5F7]'
                    : 'text-[#A6ABB8] hover:text-[#F4F5F7]'
                }`}
              >
                <span>{tab.label}</span>
                <span className="font-numeric text-[11px] opacity-80">{tab.count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="rounded-2xl bg-[#13151B] border border-white/8 overflow-hidden animate-pulse"
            >
              <div className="aspect-[4/3] bg-white/[0.04]" />
              <div className="p-3.5 space-y-2">
                <div className="h-4 w-2/3 rounded bg-white/[0.07]" />
                <div className="h-3 w-1/2 rounded bg-white/[0.05]" />
              </div>
            </div>
          ))}
        </div>
      ) : projects.length === 0 ? (
        /* Action-oriented empty darkroom showcase */
        <div className="rounded-2xl bg-[#13151B] border border-white/10 px-6 py-10 sm:py-12 flex flex-col items-center text-center">
          <h3 className="text-[16px] font-semibold text-[#F4F5F7]">
            個人作品牆準備就緒
          </h3>
          <p className="mt-1.5 text-sm text-[#A6ABB8] max-w-[48ch] leading-relaxed">
            在任一工作區建立的作品都會自動匯聚到這裡，並可將代表作釘選至精選展示區。
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => onCreateProject('photo')}
              className="min-h-[44px] px-4 rounded-full btn-primary-ivory text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
              <span>開始修圖</span>
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onCreateProject('video')}
              className="min-h-[44px] px-4 rounded-full glass-capsule text-xs font-medium text-[#F4F5F7] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Clapperboard className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>開始剪片</span>
            </button>
            <button
              type="button"
              onClick={() => onCreateProject('audio')}
              className="min-h-[44px] px-4 rounded-full glass-capsule text-xs font-medium text-[#F4F5F7] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <AudioLines className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>開始混音</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Pinned Featured Showcase */}
          {showFeaturedRow && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-medium text-[#C5C9D4]">
                <Pin className="w-3.5 h-3.5 text-[#F4F5F7]" strokeWidth={1.75} aria-hidden="true" />
                <span>精選置頂</span>
                <span className="font-numeric text-[#A6ABB8]">{pinnedProjects.length}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {pinnedProjects.map((project) => (
                  <PortfolioWorkCard
                    key={`pinned-${project.kind}-${project.id}`}
                    project={project}
                    isPinned={true}
                    featured={true}
                    onOpen={() => onOpenProject(project.id, project.kind)}
                    onTogglePin={() => onTogglePin(project.id)}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Filtered / Remaining Works Grid */}
          {displayedProjects.length === 0 ? (
            !showFeaturedRow && (
              <div className="rounded-2xl bg-[#13151B] border border-white/10 px-6 py-10 flex flex-col items-center text-center">
                <p className="text-sm font-medium text-[#F4F5F7]">
                  {activeTab === 'pinned'
                    ? '尚未釘選精選作品'
                    : `目前沒有${filterTabs.find((t) => t.id === activeTab)?.label ?? ''}作品`}
                </p>
                <p className="mt-1.5 text-xs text-[#A6ABB8] max-w-[44ch] leading-relaxed">
                  {activeTab === 'pinned'
                    ? '點選任一作品卡片右上角的圖釘按鈕，即可將代表作置頂到精選展示區。'
                    : '切換其他分類，或直接進入對應工作區開始創作。'}
                </p>
                <div className="mt-4">
                  {activeTab === 'pinned' ? (
                    <button
                      type="button"
                      onClick={() => setActiveTab('all')}
                      className="min-h-[40px] px-4 rounded-full glass-capsule text-xs font-medium text-[#F4F5F7] cursor-pointer"
                    >
                      檢視全部作品
                    </button>
                  ) : activeTab !== 'all' ? (
                    <button
                      type="button"
                      onClick={() => onCreateProject(activeTab)}
                      className="min-h-[40px] px-4 rounded-full btn-primary-ivory text-xs font-semibold cursor-pointer"
                    >
                      建立新作品
                    </button>
                  ) : null}
                </div>
              </div>
            )
          ) : (
            <div className="space-y-3">
              {showFeaturedRow && (
                <h3 className="text-xs font-medium text-[#A6ABB8]">其他創作</h3>
              )}
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-4">
                {displayedProjects.map((project) => (
                  <PortfolioWorkCard
                    key={`${project.kind}-${project.id}`}
                    project={project}
                    isPinned={pinnedSet.has(project.id)}
                    onOpen={() => onOpenProject(project.id, project.kind)}
                    onTogglePin={() => onTogglePin(project.id)}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
