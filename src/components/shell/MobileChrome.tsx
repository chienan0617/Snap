import {
  Crop,
  Download,
  FolderClock,
  Palette,
  PenTool,
  Redo2,
  SlidersHorizontal,
  Sticker,
  Type,
  Undo2,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useStore } from 'zustand';
import caLogoUrl from '../../assets/ca-logo.svg';
import { COPY } from '../../constants/copy.zh-TW';
import { TOOL_REGISTRY, type ToolDefinition } from '../../registries/tools';
import { useEditorStore } from '../../store/useEditorStore';
import { BackgroundPanel } from '../panels/BackgroundPanel';
import { FilterPanel } from '../panels/FilterPanel';
import { RatioPhotoPanel } from '../panels/RatioPhotoPanel';
import { TextInspectorPanel } from '../panels/TextInspectorPanel';

const ICON_MAP: Record<ToolDefinition['iconName'], LucideIcon> = {
  Crop,
  Palette,
  Type,
  SlidersHorizontal,
  Sticker,
  PenTool,
};

interface MobileChromeProps {
  onRequestUpload: () => void;
}

export function MobileChrome({ onRequestUpload }: MobileChromeProps) {
  const hasCanvas = useEditorStore((s) => s.doc.hasCanvas);
  const activeTool = useEditorStore((s) => s.activeTool);
  const mobileSheetOpen = useEditorStore((s) => s.mobileSheetOpen);
  const editingTextId = useEditorStore((s) => s.editingTextId);
  const draggingTextOnMobile = useEditorStore((s) => s.draggingTextOnMobile);

  const setActiveTool = useEditorStore((s) => s.setActiveTool);
  const setMobileSheetOpen = useEditorStore((s) => s.setMobileSheetOpen);
  const setExportModalOpen = useEditorStore((s) => s.setExportModalOpen);
  const setPhase2Feature = useEditorStore((s) => s.setPhase2Feature);
  const addTextLayer = useEditorStore((s) => s.addTextLayer);
  const showToast = useEditorStore((s) => s.showToast);

  const pastCount = useStore(useEditorStore.temporal, (s) => s.pastStates.length);
  const futureCount = useStore(useEditorStore.temporal, (s) => s.futureStates.length);

  if (editingTextId) return null;

  const activeToolDef = TOOL_REGISTRY.find((t) => t.id === activeTool) ?? TOOL_REGISTRY[0];

  return (
    <>
      {/* Floating compact top bar */}
      <header className="fixed top-0 left-0 right-0 z-20 safe-top px-3 pb-2 flex items-center justify-between gap-2 pointer-events-none">
        <div className="flex items-center gap-2 pointer-events-auto">
          <div className="w-10 h-10 rounded-xl overflow-hidden border border-white/20 shadow-[0_8px_24px_rgba(0,0,0,0.6)] shrink-0">
            <img src={caLogoUrl} alt="CA Studio" className="w-full h-full object-cover" />
          </div>

          {hasCanvas && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={pastCount === 0}
                aria-label={COPY.topBar.undo}
                onClick={() => {
                  useEditorStore.temporal.getState().undo();
                  showToast(COPY.toasts.undone);
                }}
                className="w-11 h-11 rounded-full glass-bar flex items-center justify-center text-[#F4F5F7] disabled:opacity-35 cursor-pointer"
              >
                <Undo2 className="w-[18px] h-[18px]" strokeWidth={1.75} aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={futureCount === 0}
                aria-label={COPY.topBar.redo}
                onClick={() => {
                  useEditorStore.temporal.getState().redo();
                  showToast(COPY.toasts.redone);
                }}
                className="w-11 h-11 rounded-full glass-bar flex items-center justify-center text-[#F4F5F7] disabled:opacity-35 cursor-pointer"
              >
                <Redo2 className="w-[18px] h-[18px]" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            aria-label={`${COPY.topBar.drafts}（${COPY.phase2.label}）`}
            onClick={() => setPhase2Feature('drafts')}
            className="w-11 h-11 rounded-full glass-bar flex items-center justify-center text-[#B4B8C2] cursor-pointer"
          >
            <FolderClock className="w-[18px] h-[18px]" strokeWidth={1.75} aria-hidden="true" />
          </button>

          {hasCanvas && (
            <button
              type="button"
              onClick={() => setExportModalOpen(true)}
              className="min-h-[44px] px-4 rounded-full bg-[#F4F5F7] text-[#0B0C10] text-xs font-semibold flex items-center gap-1.5 shadow-[0_8px_24px_rgba(0,0,0,0.55)] active:scale-[0.97] transition-transform cursor-pointer"
            >
              <Download className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
              <span>{COPY.topBar.export}</span>
            </button>
          )}
        </div>
      </header>

      {/* IG Story-style right-edge circular glass tool rail (>=44px touch targets, 8px gap) */}
      {hasCanvas && !draggingTextOnMobile && (
        <nav
          aria-label="行動版創作工具列"
          className="fixed right-3 top-1/2 -translate-y-1/2 z-20 flex flex-col items-center gap-2"
        >
          {TOOL_REGISTRY.map((tool) => {
            const Icon = ICON_MAP[tool.iconName];
            const isPhase2 = tool.status === 'phase2';
            const isActive = !isPhase2 && mobileSheetOpen && activeTool === tool.id;

            return (
              <button
                key={tool.id}
                type="button"
                aria-label={isPhase2 ? `${tool.label}（${COPY.phase2.label}）` : tool.label}
                aria-pressed={isActive}
                onClick={() => {
                  if (isPhase2 && tool.phase2Key) {
                    setPhase2Feature(tool.phase2Key);
                    return;
                  }
                  if (tool.id === 'text' && useEditorStore.getState().doc.textLayers.length === 0) {
                    addTextLayer('輸入文字');
                    return;
                  }
                  if (mobileSheetOpen && activeTool === tool.id) {
                    setMobileSheetOpen(false);
                  } else {
                    setActiveTool(tool.id, true);
                  }
                }}
                className={`relative w-11 h-11 rounded-full glass-bar flex items-center justify-center transition-all cursor-pointer ${
                  isActive
                    ? 'bg-white/24 border-white/45 text-white'
                    : isPhase2
                      ? 'text-[#878C99]'
                      : 'text-[#F4F5F7]'
                }`}
              >
                <Icon className="w-[19px] h-[19px]" strokeWidth={1.75} aria-hidden="true" />
                {isPhase2 && (
                  <span className="absolute -bottom-1 -right-1 px-1 rounded-full bg-[#13151B] border border-white/20 font-numeric text-[10px] text-[#B4B8C2]">
                    P2
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      )}

      {/* Slide-up glass bottom sheet */}
      {hasCanvas && mobileSheetOpen && !draggingTextOnMobile && (
        <div
          role="dialog"
          aria-label={activeToolDef.label}
          className="fixed inset-x-0 bottom-0 z-30 max-h-[58dvh] flex flex-col rounded-t-3xl glass-panel safe-bottom"
        >
          <div className="px-5 pt-3 pb-3 flex items-center justify-between border-b border-white/10 shrink-0">
            <h2 className="text-sm font-semibold text-[#F4F5F7]">{activeToolDef.label}</h2>
            <button
              type="button"
              aria-label="收合面板"
              onClick={() => setMobileSheetOpen(false)}
              className="w-10 h-10 rounded-full glass-capsule flex items-center justify-center text-[#B4B8C2] cursor-pointer"
            >
              <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto studio-scroll px-5 py-4">
            {activeTool === 'photo' ? (
              <RatioPhotoPanel onRequestUpload={onRequestUpload} />
            ) : activeTool === 'background' ? (
              <BackgroundPanel />
            ) : activeTool === 'text' ? (
              <TextInspectorPanel />
            ) : (
              <FilterPanel />
            )}
          </div>
        </div>
      )}
    </>
  );
}
