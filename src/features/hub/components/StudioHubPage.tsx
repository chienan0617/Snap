import { useEffect, type JSX } from 'react';
import {
  ArrowRight,
  AudioLines,
  Clapperboard,
  FolderOpen,
  HardDrive,
  SlidersHorizontal,
} from 'lucide-react';
import caLogoUrl from '../../../assets/ca-logo.svg';
import { useHubStore } from '../store/useHubStore';
import type { ProjectFilterKind } from '../types/project.types';
import { RecentProjectCard } from './RecentProjectCard';

const FILTER_OPTIONS: readonly { id: ProjectFilterKind; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'photo', label: '照片' },
  { id: 'video', label: '影片' },
  { id: 'audio', label: '音訊' },
];

function PhotoWorkbenchSchematic(): JSX.Element {
  return (
    <div
      aria-hidden="true"
      className="relative w-full h-36 sm:h-40 rounded-xl bg-[#0D0F14] border border-white/10 overflow-hidden p-4 flex items-center justify-between gap-4"
    >
      {/* Left: Framed darkroom photo plate with subtle corner crop ticks */}
      <div className="relative h-full aspect-[4/5] rounded-lg bg-[#161922] border border-white/15 flex items-center justify-center shrink-0">
        <span className="absolute top-1.5 left-1.5 w-2.5 h-2.5 border-t border-l border-white/45" />
        <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 border-t border-r border-white/45" />
        <span className="absolute bottom-1.5 left-1.5 w-2.5 h-2.5 border-b border-l border-white/45" />
        <span className="absolute bottom-1.5 right-1.5 w-2.5 h-2.5 border-b border-r border-white/45" />
        <div className="w-8 h-8 rounded-full border border-white/25 flex items-center justify-center">
          <div className="w-3.5 h-3.5 rounded-full bg-white/75" />
        </div>
      </div>

      {/* Right: 15-param tonal curves / slider schematic */}
      <div className="flex-1 min-w-0 flex flex-col justify-between h-full py-0.5">
        <div className="flex items-end gap-1 h-11 px-1">
          {[22, 38, 54, 72, 90, 78, 62, 84, 68, 46, 30, 18].map((h, i) => (
            <span
              key={i}
              style={{ height: `${h}%` }}
              className="flex-1 rounded-t-sm bg-white/22"
            />
          ))}
        </div>
        <div className="space-y-2.5">
          {[68, 42, 82].map((pos, idx) => (
            <div key={idx} className="relative h-1 rounded-full bg-white/14">
              <span
                style={{ width: `${pos}%` }}
                className="block h-full rounded-full bg-white/55"
              />
              <span
                style={{ left: `${pos}%` }}
                className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-[#F4F5F7] border border-[#0B0C10]"
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function VideoTimelineSchematic(): JSX.Element {
  return (
    <div
      aria-hidden="true"
      className="relative w-full h-36 sm:h-40 rounded-xl bg-[#0D0F14] border border-white/10 overflow-hidden p-4 flex flex-col justify-between"
    >
      {/* Time ruler ticks */}
      <div className="flex items-center justify-between text-[10px] font-numeric text-[#A6ABB8]/80 pb-1 border-b border-white/8">
        <span>00:00</span>
        <span>00:05</span>
        <span>00:10</span>
        <span>00:15</span>
      </div>

      {/* Three restrained functional tracks matching VideoTimeline */}
      <div className="relative flex-1 flex flex-col justify-center gap-2 pt-2">
        {/* Main video filmstrip track (Ivory) */}
        <div className="h-7 flex items-center gap-1.5">
          <div className="h-full w-[54%] rounded-md bg-white/12 border border-white/25 px-2 flex items-center justify-between">
            <span className="w-6 h-1.5 rounded-full bg-white/45" />
            <span className="font-numeric text-[10px] text-[#F4F5F7]/85">1.0x</span>
          </div>
          <div className="h-full flex-1 rounded-md bg-white/10 border border-white/20 px-2 flex items-center justify-end">
            <span className="font-numeric text-[10px] text-[#C5C9D4]">2.0x</span>
          </div>
        </div>

        {/* Overlay text/sticker track (Cool Slate-Silver) */}
        <div className="h-5 flex items-center pl-[16%]">
          <div className="h-full w-[46%] rounded-md bg-[#9FB3C8]/16 border border-[#9FB3C8]/38 px-2 flex items-center">
            <span className="w-10 h-1 rounded-full bg-[#CBD8E6]/75" />
          </div>
        </div>

        {/* BGM audio track (Warm Muted Amber) */}
        <div className="h-5 flex items-center">
          <div className="h-full w-[88%] rounded-md bg-[#D4A373]/16 border border-[#D4A373]/38 px-2 flex items-center gap-1">
            {[40, 75, 55, 90, 65, 80, 45, 70, 60, 85, 50, 75, 40, 65].map((h, i) => (
              <span
                key={i}
                style={{ height: `${Math.round(h * 0.6)}%` }}
                className="flex-1 rounded-full bg-[#E6C29F]/65"
              />
            ))}
          </div>
        </div>

        {/* Signature slender crimson playhead needle */}
        <div className="absolute top-0 bottom-0 left-[44%] w-px bg-[#EF4444]">
          <span className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-sm bg-[#EF4444]" />
        </div>
      </div>
    </div>
  );
}

function AudioConsoleSchematic(): JSX.Element {
  return (
    <div
      aria-hidden="true"
      className="relative w-full h-36 sm:h-40 rounded-xl bg-[#0D0F14] border border-white/10 overflow-hidden p-4 flex flex-col justify-between"
    >
      {/* Top meter & EQ readout bar */}
      <div className="flex items-center justify-between text-[10px] font-numeric text-[#A6ABB8]/85 pb-1 border-b border-white/8">
        <span>44.1kHz</span>
        <div className="flex items-center gap-1">
          <span className="w-12 h-1.5 rounded-full bg-white/10 overflow-hidden">
            <span className="block w-[74%] h-full bg-[#7B9683]" />
          </span>
          <span className="text-[#C5C9D4]">-2dB</span>
        </div>
      </div>

      {/* Three muted mineral/earth multi-track waveforms */}
      <div className="relative flex-1 flex flex-col justify-center gap-2 pt-2">
        {/* Track 1: Warm Amber Vocal */}
        <div className="h-6 flex items-center">
          <div className="h-full w-[84%] rounded-md bg-[#D4A373]/14 border border-[#D4A373]/38 px-2 flex items-center gap-1">
            {[25, 65, 45, 92, 70, 82, 35, 90, 60, 75, 42, 86, 58, 30, 52, 24].map((h, i) => (
              <span
                key={i}
                style={{ height: `${Math.round(h * 0.65)}%` }}
                className="flex-1 rounded-full bg-[#E6C29F]/75"
              />
            ))}
          </div>
        </div>

        {/* Track 2: Sage Moss BGM */}
        <div className="h-5 flex items-center pl-[12%]">
          <div className="h-full w-[78%] rounded-md bg-[#7B9683]/16 border border-[#7B9683]/38 px-2 flex items-center gap-1">
            {[45, 55, 62, 50, 72, 65, 58, 70, 60, 68, 52, 64, 48, 36].map((h, i) => (
              <span
                key={i}
                style={{ height: `${Math.round(h * 0.58)}%` }}
                className="flex-1 rounded-full bg-[#9BB6A3]/75"
              />
            ))}
          </div>
        </div>

        {/* Track 3: Cool Slate SFX */}
        <div className="h-5 flex items-center pl-[32%]">
          <div className="h-full w-[44%] rounded-md bg-[#9FB3C8]/16 border border-[#9FB3C8]/38 px-2 flex items-center gap-1">
            {[30, 80, 60, 95, 50, 40, 72, 35].map((h, i) => (
              <span
                key={i}
                style={{ height: `${Math.round(h * 0.6)}%` }}
                className="flex-1 rounded-full bg-[#CBD8E6]/75"
              />
            ))}
          </div>
        </div>

        {/* Signature slender crimson playhead needle */}
        <div className="absolute top-0 bottom-0 left-[52%] w-px bg-[#EF4444]">
          <span className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-sm bg-[#EF4444]" />
        </div>
      </div>
    </div>
  );
}

export function StudioHubPage(): JSX.Element {
  const recentProjects = useHubStore((s) => s.recentProjects);
  const filterKind = useHubStore((s) => s.filterKind);
  const isLoadingProjects = useHubStore((s) => s.isLoadingProjects);
  const lastError = useHubStore((s) => s.lastError);

  const loadRecentProjects = useHubStore((s) => s.loadRecentProjects);
  const setFilterKind = useHubStore((s) => s.setFilterKind);
  const createNewProject = useHubStore((s) => s.createNewProject);
  const openProject = useHubStore((s) => s.openProject);
  const deleteProject = useHubStore((s) => s.deleteProject);
  const clearError = useHubStore((s) => s.clearError);

  useEffect(() => {
    void loadRecentProjects();
  }, [loadRecentProjects]);

  const filteredProjects =
    filterKind === 'all'
      ? recentProjects
      : recentProjects.filter((project) => project.kind === filterKind);

  const photoCount = recentProjects.filter((p) => p.kind === 'photo').length;
  const videoCount = recentProjects.filter((p) => p.kind === 'video').length;
  const audioCount = recentProjects.filter((p) => p.kind === 'audio').length;

  const emptyFilterLabel =
    filterKind === 'photo' ? '照片' : filterKind === 'video' ? '影片' : '音訊';

  return (
    <div className="h-dvh w-screen overflow-y-auto overflow-x-hidden studio-scroll bg-[#0B0C10] text-[#F4F5F7]">
      {/* Minimal structural obsidian header */}
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#0B0C10]/88 backdrop-blur-xl safe-top">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl overflow-hidden border border-white/22 shadow-[0_6px_18px_rgba(0,0,0,0.5)] shrink-0">
              <img
                src={caLogoUrl}
                alt="CA Studio"
                draggable={false}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <span className="block text-[15px] font-semibold tracking-tight text-[#F4F5F7] truncate">
                CA Studio
              </span>
              <span className="block text-xs text-[#A6ABB8] truncate">
                圖／影／音三模式本機創作工作台
              </span>
            </div>
          </div>

          <div className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/[0.05] border border-white/12 text-xs text-[#C5C9D4] shrink-0">
            <HardDrive className="w-3.5 h-3.5 text-[#F4F5F7]" strokeWidth={1.75} aria-hidden="true" />
            <span>純本機運算 · 專案留存於此裝置</span>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-5 sm:px-8 pt-8 sm:pt-12 pb-16 safe-bottom space-y-12">
        {/* Workspace Entry Section */}
        <section aria-labelledby="hub-workspace-heading">
          <div className="mb-6">
            <h1
              id="hub-workspace-heading"
              className="text-[22px] sm:text-[26px] font-semibold tracking-[-0.015em] text-[#F4F5F7]"
            >
              選擇創作工作區
            </h1>
            <p className="mt-1.5 text-sm text-[#C5C9D4] max-w-[64ch]">
              在瀏覽器內完成專業照片調色、多段影片剪輯與 12 軌音樂混音，零上傳、即時匯出並共享影片配樂。
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
            {/* Photo Studio Entry Card */}
            <button
              type="button"
              onClick={() => createNewProject('photo')}
              className="group text-left rounded-2xl glass-panel p-5 flex flex-col justify-between gap-5 transition-[transform,border-color,background-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 hover:border-white/28 active:scale-[0.99] cursor-pointer"
            >
              <div className="space-y-4">
                <PhotoWorkbenchSchematic />
                <div>
                  <div className="flex items-center gap-2">
                    <SlidersHorizontal
                      className="w-4 h-4 text-[#F4F5F7] shrink-0"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-[#F4F5F7]">
                      修圖工作室
                    </h2>
                  </div>
                  <p className="mt-1.5 text-sm text-[#C5C9D4] leading-relaxed">
                    15 項 WebGL2 專業調色、風格濾鏡、去背貼圖、繁中文字排版與高畫質匯出。
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end">
                <span className="min-h-[44px] px-4 rounded-full btn-primary-ivory text-xs font-semibold inline-flex items-center gap-1.5">
                  <span>開始修圖</span>
                  <ArrowRight
                    className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                </span>
              </div>
            </button>

            {/* Video Studio Entry Card */}
            <button
              type="button"
              onClick={() => createNewProject('video')}
              className="group text-left rounded-2xl glass-panel p-5 flex flex-col justify-between gap-5 transition-[transform,border-color,background-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 hover:border-white/28 active:scale-[0.99] cursor-pointer"
            >
              <div className="space-y-4">
                <VideoTimelineSchematic />
                <div>
                  <div className="flex items-center gap-2">
                    <Clapperboard
                      className="w-4 h-4 text-[#F4F5F7] shrink-0"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-[#F4F5F7]">
                      影片剪輯
                    </h2>
                  </div>
                  <p className="mt-1.5 text-sm text-[#C5C9D4] leading-relaxed">
                    多段影片拼接修剪、變速配樂混音、時間軸字貼覆蓋、15 項調色與 MP4 匯出。
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end">
                <span className="min-h-[44px] px-4 rounded-full btn-primary-ivory text-xs font-semibold inline-flex items-center gap-1.5">
                  <span>開始剪片</span>
                  <ArrowRight
                    className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                </span>
              </div>
            </button>

            {/* Audio Studio Entry Card */}
            <button
              type="button"
              onClick={() => createNewProject('audio')}
              className="group text-left rounded-2xl glass-panel p-5 flex flex-col justify-between gap-5 transition-[transform,border-color,background-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 hover:border-white/28 active:scale-[0.99] cursor-pointer"
            >
              <div className="space-y-4">
                <AudioConsoleSchematic />
                <div>
                  <div className="flex items-center gap-2">
                    <AudioLines
                      className="w-4 h-4 text-[#F4F5F7] shrink-0"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-[#F4F5F7]">
                      音樂剪輯
                    </h2>
                  </div>
                  <p className="mt-1.5 text-sm text-[#C5C9D4] leading-relaxed">
                    12 軌波形混音、3 段 EQ、影片抽音、MP3／WAV 匯出與一鍵存為影片配樂。
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end">
                <span className="min-h-[44px] px-4 rounded-full btn-primary-ivory text-xs font-semibold inline-flex items-center gap-1.5">
                  <span>開始混音</span>
                  <ArrowRight
                    className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                </span>
              </div>
            </button>
          </div>
        </section>

        {/* Recent Projects Section */}
        <section aria-labelledby="hub-recent-heading" className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-baseline gap-2.5">
              <h2
                id="hub-recent-heading"
                className="text-[17px] font-semibold tracking-[-0.01em] text-[#F4F5F7]"
              >
                近期專案
              </h2>
              <span className="font-numeric text-xs text-[#A6ABB8]">
                {recentProjects.length} 件
              </span>
            </div>

            {/* Segmented filter pills */}
            <div
              role="tablist"
              aria-label="篩選近期專案類型"
              className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#13151B] border border-white/12 self-start sm:self-auto overflow-x-auto max-w-full scrollbar-none"
            >
              {FILTER_OPTIONS.map((opt) => {
                const active = filterKind === opt.id;
                const count =
                  opt.id === 'all'
                    ? recentProjects.length
                    : opt.id === 'photo'
                      ? photoCount
                      : opt.id === 'video'
                        ? videoCount
                        : audioCount;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilterKind(opt.id)}
                    className={`min-h-[36px] px-3 sm:px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                      active
                        ? 'bg-white/16 text-[#F4F5F7]'
                        : 'text-[#A6ABB8] hover:text-[#F4F5F7]'
                    }`}
                  >
                    <span>{opt.label}</span>
                    <span className="font-numeric text-[11px] opacity-80">{count}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {lastError && (
            <div
              role="alert"
              className="rounded-xl bg-[#EF4444]/12 border border-[#EF4444]/35 px-4 py-3 flex items-center justify-between gap-3 text-xs text-[#FECACA]"
            >
              <span>{lastError}</span>
              <button
                type="button"
                onClick={clearError}
                className="px-2.5 py-1 rounded-lg bg-white/10 text-white hover:bg-white/18 cursor-pointer shrink-0"
              >
                關閉
              </button>
            </div>
          )}

          {isLoadingProjects ? (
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
          ) : filteredProjects.length === 0 ? (
            <div className="rounded-2xl bg-[#13151B] border border-white/10 px-6 py-12 flex flex-col items-center text-center">
              <div className="w-11 h-11 rounded-2xl bg-white/[0.06] border border-white/12 flex items-center justify-center text-[#C5C9D4] mb-3.5">
                <FolderOpen className="w-5 h-5" strokeWidth={1.6} aria-hidden="true" />
              </div>
              <h3 className="text-[15px] font-semibold text-[#F4F5F7]">
                {recentProjects.length === 0
                  ? '尚未建立任何專案草稿'
                  : `目前沒有${emptyFilterLabel}專案`}
              </h3>
              <p className="mt-1.5 text-sm text-[#A6ABB8] max-w-[44ch] leading-relaxed">
                {recentProjects.length === 0
                  ? '點選上方「修圖工作室」、「影片剪輯」或「音樂剪輯」開始創作，編輯進度會自動儲存於本機裝置。'
                  : '切換篩選條件或建立新的創作專案即可於此檢視並一鍵續編。'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-4">
              {filteredProjects.map((project) => (
                <RecentProjectCard
                  key={`${project.kind}-${project.id}`}
                  project={project}
                  onOpen={() => openProject(project.id, project.kind)}
                  onDelete={() => void deleteProject(project.id, project.kind)}
                />
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
