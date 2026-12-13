import { useRef, type JSX, type PointerEvent as ReactPointerEvent } from 'react';
import {
  Captions,
  ChevronDown,
  Clapperboard,
  Layers,
  Music,
  SlidersHorizontal,
  Sparkles,
  Sticker,
  Type,
  Wand2,
  type LucideIcon,
} from 'lucide-react';
import type { StudioAssetItem } from '../../hub/storage/studioAssetVault';
import type { SharedBgmRecord } from '../../hub/types/project.types';
import { VIDEO_TOOL_TABS } from '../constants/videoConfig';
import type { VideoCutoutStickerItem } from '../hooks/useVideoMediaActions';
import type { VideoToolTab } from '../types/video.types';
import { AdjustToolPanel } from './panels/AdjustToolPanel';
import { EditToolPanel } from './panels/EditToolPanel';
import { EffectsToolPanel } from './panels/EffectsToolPanel';
import { FilterToolPanel } from './panels/FilterToolPanel';
import { MusicToolPanel } from './panels/MusicToolPanel';
import { PipOverlayToolPanel } from './panels/PipOverlayToolPanel';
import { StickerToolPanel } from './panels/StickerToolPanel';
import { SubtitlesToolPanel } from './panels/SubtitlesToolPanel';
import { TextToolPanel } from './panels/TextToolPanel';

export type { VideoToolTab };

const TOOL_ICONS: Record<VideoToolTab, LucideIcon> = {
  edit: Clapperboard,
  music: Music,
  text: Type,
  effects: Wand2,
  pip: Layers,
  subtitles: Captions,
  filter: Sparkles,
  adjust: SlidersHorizontal,
  sticker: Sticker,
};

interface VideoDesktopToolRailProps {
  activeTab: VideoToolTab;
  onSelectTab: (tab: VideoToolTab) => void;
}

/**
 * Desktop Left Vertical Tool Rail (74px) matching CA Studio's Editorial Obsidian 3-zone workbench.
 * Houses all 9 video tools cleanly without horizontal crowding.
 */
export function VideoDesktopToolRail({
  activeTab,
  onSelectTab,
}: VideoDesktopToolRailProps): JSX.Element {
  return (
    <nav
      aria-label="影片編輯工具列"
      className="w-[74px] shrink-0 border-r border-white/10 glass-chrome flex flex-col items-center py-2.5 px-1.5 gap-1 overflow-y-auto scrollbar-none z-20"
    >
      {VIDEO_TOOL_TABS.map((tab) => {
        const Icon = TOOL_ICONS[tab.id];
        const active = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            aria-pressed={active}
            title={`${tab.label} — ${tab.description}`}
            data-testid={`video-tool-tab-${tab.id}`}
            onClick={() => onSelectTab(tab.id)}
            className={`w-full min-h-[54px] px-1 py-1.5 rounded-xl flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
              active
                ? 'bg-white/18 text-white border border-white/28 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]'
                : 'text-[#A6ABB8] hover:text-[#F4F5F7] hover:bg-white/[0.06] border border-transparent'
            }`}
          >
            <Icon className="w-[18px] h-[18px]" strokeWidth={1.75} aria-hidden="true" />
            <span className="text-[11px] font-medium leading-none">{tab.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

const noop = () => undefined;
const noopAsyncNull = async () => null;

interface VideoToolDockProps {
  isMobile: boolean;
  activeTab: VideoToolTab;
  mobileDrawerOpen: boolean;
  onChangeActiveTab: (tab: VideoToolTab) => void;
  onChangeMobileDrawerOpen: (open: boolean) => void;
  mobileSheetHeightPx?: number;
  mobileSheetMinHeightPx?: number;
  mobileSheetMaxHeightPx?: number;
  onChangeMobileSheetHeightPx?: (heightPx: number) => void;
  musicInitialSubTab?: 'local' | 'shared' | 'builtin';
  isImporting: boolean;
  cutoutStickers: VideoCutoutStickerItem[];
  sharedBgmList: SharedBgmRecord[];
  vaultPhotos?: StudioAssetItem[];
  onSelectSharedBgm: (record: SharedBgmRecord) => void;
  onDeleteSharedBgm: (id: string) => void;
  onReadSharedBgmUrl: (record: SharedBgmRecord) => Promise<string | null>;
  onImportBuiltinPreset?: (presetId: string) => void;
  onRequestImportVideo: () => void;
  onRequestImportAudio: () => void;
  onRequestImportPipVideo?: () => void;
  onRequestImportPipImage?: () => void;
  onSelectVaultPhoto?: (item: StudioAssetItem) => void;
  onRequestCreateCutout?: () => void;
  onRequestImportStickerImage: () => void;
  onDeleteCutoutFromLibrary?: (id: string) => void;
  onReadImageAsDataUrl?: (file: File) => Promise<string | null>;
  onOpenAdjustDarkroom: () => void;
  onSeek?: (timeMs: number) => void;
}

export function VideoToolDock({
  isMobile,
  activeTab,
  mobileDrawerOpen,
  onChangeActiveTab,
  onChangeMobileDrawerOpen,
  mobileSheetHeightPx = 250,
  mobileSheetMinHeightPx = 176,
  mobileSheetMaxHeightPx = 360,
  onChangeMobileSheetHeightPx,
  musicInitialSubTab = 'local',
  isImporting,
  cutoutStickers,
  sharedBgmList,
  vaultPhotos = [],
  onSelectSharedBgm,
  onDeleteSharedBgm,
  onReadSharedBgmUrl,
  onImportBuiltinPreset = noop,
  onRequestImportVideo,
  onRequestImportAudio,
  onRequestImportPipVideo = noop,
  onRequestImportPipImage = noop,
  onSelectVaultPhoto = noop,
  onRequestCreateCutout = noop,
  onRequestImportStickerImage,
  onDeleteCutoutFromLibrary = noop,
  onReadImageAsDataUrl = noopAsyncNull,
  onOpenAdjustDarkroom,
  onSeek,
}: VideoToolDockProps): JSX.Element {
  const resizeRef = useRef<{ startY: number; startHeight: number } | null>(null);

  const activeTabDef =
    VIDEO_TOOL_TABS.find((t) => t.id === activeTab) ?? VIDEO_TOOL_TABS[0];

  const renderPanelContent = (): JSX.Element => {
    switch (activeTab) {
      case 'edit':
        return (
          <EditToolPanel
            isImporting={isImporting}
            onRequestImportVideo={onRequestImportVideo}
            onSeek={onSeek}
          />
        );
      case 'music':
        return (
          <MusicToolPanel
            isImporting={isImporting}
            sharedBgmList={sharedBgmList}
            initialSubTab={musicInitialSubTab}
            onSelectSharedBgm={onSelectSharedBgm}
            onDeleteSharedBgm={onDeleteSharedBgm}
            onReadSharedBgmUrl={onReadSharedBgmUrl}
            onImportBuiltinPreset={onImportBuiltinPreset}
            onRequestImportAudio={onRequestImportAudio}
          />
        );
      case 'text':
        return <TextToolPanel />;
      case 'effects':
        return <EffectsToolPanel />;
      case 'pip':
        return (
          <PipOverlayToolPanel
            isImporting={isImporting}
            vaultPhotos={vaultPhotos}
            onRequestImportPipVideo={onRequestImportPipVideo}
            onRequestImportPipImage={onRequestImportPipImage}
            onSelectVaultPhoto={onSelectVaultPhoto}
          />
        );
      case 'subtitles':
        return <SubtitlesToolPanel onSeek={onSeek} />;
      case 'filter':
        return <FilterToolPanel />;
      case 'adjust':
        return <AdjustToolPanel onOpenAdjustDarkroom={onOpenAdjustDarkroom} />;
      case 'sticker':
        return (
          <StickerToolPanel
            cutoutStickers={cutoutStickers}
            onRequestCreateCutout={onRequestCreateCutout}
            onRequestImportStickerImage={onRequestImportStickerImage}
            onDeleteCutoutFromLibrary={onDeleteCutoutFromLibrary}
            onReadImageAsDataUrl={onReadImageAsDataUrl}
          />
        );
    }
  };

  // Desktop Right Inspector Sidebar (>= 1024px)
  if (!isMobile) {
    return (
      <aside
        aria-label="影片編輯屬性面板"
        className="w-[324px] shrink-0 border-l border-white/10 glass-chrome flex flex-col h-full overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-white/10 shrink-0">
          <h2 className="text-sm font-semibold text-[#F4F5F7]">{activeTabDef.label}</h2>
          <p className="mt-0.5 text-[11px] text-[#A6ABB8] truncate">
            {activeTabDef.description}
          </p>
        </div>

        <div key={activeTab} className="flex-1 overflow-y-auto studio-scroll p-4 animate-panel-in">
          {renderPanelContent()}
        </div>
      </aside>
    );
  }

  // Mobile / Tablet In-Flow Resizable Bottom Sheet + 9-Tool Glass Dock (< 1024px)
  const handleSelectMobileTab = (tab: VideoToolTab) => {
    if (mobileDrawerOpen && activeTab === tab) {
      onChangeMobileDrawerOpen(false);
    } else {
      onChangeActiveTab(tab);
      onChangeMobileDrawerOpen(true);
    }
  };

  const handleResizePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!onChangeMobileSheetHeightPx) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    resizeRef.current = { startY: e.clientY, startHeight: mobileSheetHeightPx };
  };

  const handleResizePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!resizeRef.current || !onChangeMobileSheetHeightPx) return;
    const deltaY = resizeRef.current.startY - e.clientY;
    const next = Math.max(
      mobileSheetMinHeightPx,
      Math.min(mobileSheetMaxHeightPx, Math.round(resizeRef.current.startHeight + deltaY)),
    );
    onChangeMobileSheetHeightPx(next);
  };

  const handleResizePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!resizeRef.current) return;
    resizeRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  return (
    <>
      {mobileDrawerOpen && (
        <section
          data-testid="video-mobile-sheet"
          aria-label={`${activeTabDef.label}工具抽屜`}
          style={{ height: `${mobileSheetHeightPx}px` }}
          className="relative shrink-0 border-t border-white/16 glass-sheet flex flex-col overflow-hidden z-20"
        >
          {/* Drag-to-resize handle */}
          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label="拖曳調整工具抽屜高度"
            onPointerDown={handleResizePointerDown}
            onPointerMove={handleResizePointerMove}
            onPointerUp={handleResizePointerUp}
            onPointerCancel={handleResizePointerUp}
            className="w-full py-1.5 flex items-center justify-center cursor-ns-resize touch-none shrink-0"
          >
            <span className="w-10 h-1 rounded-full bg-white/25" />
          </div>

          <div className="px-4 pb-2 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
            <div className="min-w-0">
              <span className="text-xs font-semibold text-[#F4F5F7] block">
                {activeTabDef.label}
              </span>
              <span className="text-[10px] text-[#A6ABB8] truncate block">
                {activeTabDef.description}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onChangeMobileDrawerOpen(false)}
              aria-label="收合工具抽屜並顯示完整時間軸"
              className="w-8 h-8 rounded-full glass-capsule flex items-center justify-center text-[#C5C9D4] shrink-0 cursor-pointer"
            >
              <ChevronDown className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto studio-scroll p-3.5">
            {renderPanelContent()}
          </div>
        </section>
      )}

      <nav
        aria-label="行動版影片工具列"
        className="shrink-0 border-t border-white/10 bg-[#111319] px-1.5 pt-1.5 safe-bottom z-30"
      >
        <div className="flex items-center gap-1 overflow-x-auto scrollbar-none">
          {VIDEO_TOOL_TABS.map((tab) => {
            const Icon = TOOL_ICONS[tab.id];
            const active = mobileDrawerOpen && activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={active}
                data-testid={`mobile-video-tool-tab-${tab.id}`}
                onClick={() => handleSelectMobileTab(tab.id)}
                className={`shrink-0 min-w-[56px] min-h-[48px] px-2 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                  active ? 'bg-white/18 text-white' : 'text-[#C5C9D4] active:bg-white/10'
                }`}
              >
                <Icon className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
                <span className="text-[11px] font-medium">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
