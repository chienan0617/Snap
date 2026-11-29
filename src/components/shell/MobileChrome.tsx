import {
  Crop,
  Download,
  FolderClock,
  Home,
  ImagePlus,
  Layers,
  LayoutGrid,
  Palette,
  Pencil,
  PenTool,
  Redo2,
  Save,
  SlidersHorizontal,
  Sticker,
  Terminal,
  Type,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import { useStore } from 'zustand';
import caLogoUrl from '../../assets/ca-logo.svg';
import { COPY } from '../../constants/copy.zh-TW';
import { TOOL_REGISTRY, type ToolDefinition } from '../../registries/tools';
import { useEditorStore } from '../../store/useEditorStore';
import { useDebugErrorCount } from '../debug/DebugLogDrawer';
import { MobileToolHud } from './MobileToolHud';

const ICON_MAP: Record<ToolDefinition['iconName'], LucideIcon> = {
  Crop,
  Palette,
  Type,
  ImagePlus,
  Sticker,
  LayoutGrid,
  PenTool,
  SlidersHorizontal,
  Layers,
};

interface MobileChromeProps {
  onRequestUpload: () => void;
  onRequestPipUpload: () => void;
  onRequestCutoutUpload: () => void;
  onRemoveCutoutFromLibrary: (id: string) => Promise<void>;
  onGoHome: () => Promise<void>;
  onSaveNow: () => Promise<void>;
}

export function MobileChrome({
  onRequestUpload,
  onRequestPipUpload,
  onRequestCutoutUpload,
  onRemoveCutoutFromLibrary,
  onGoHome,
  onSaveNow,
}: MobileChromeProps) {
  const hasCanvas = useEditorStore((s) => s.doc.hasCanvas);
  const activeTool = useEditorStore((s) => s.activeTool);
  const selectedLayer = useEditorStore((s) => s.selectedLayer);
  const mobileSheetOpen = useEditorStore((s) => s.mobileSheetOpen);
  const editingTextId = useEditorStore((s) => s.editingTextId);
  const draggingLayerOnMobile = useEditorStore((s) => s.draggingLayerOnMobile);

  const setActiveTool = useEditorStore((s) => s.setActiveTool);
  const setMobileSheetOpen = useEditorStore((s) => s.setMobileSheetOpen);
  const setEditingTextId = useEditorStore((s) => s.setEditingTextId);
  const setExportModalOpen = useEditorStore((s) => s.setExportModalOpen);
  const setDraftsModalOpen = useEditorStore((s) => s.setDraftsModalOpen);
  const setDebugDrawerOpen = useEditorStore((s) => s.setDebugDrawerOpen);
  const addTextLayer = useEditorStore((s) => s.addTextLayer);
  const showToast = useEditorStore((s) => s.showToast);
  const debugErrorCount = useDebugErrorCount();

  const pastCount = useStore(useEditorStore.temporal, (s) => s.pastStates.length);
  const futureCount = useStore(useEditorStore.temporal, (s) => s.futureStates.length);

  if (editingTextId) return null;

  const selectedTextId = selectedLayer?.kind === 'text' ? selectedLayer.id : null;

  return (
    <>
      {/* Floating frosted top bar */}
      <header className="fixed top-0 left-0 right-0 z-30 safe-top px-3 pb-2 flex items-center justify-between gap-2 pointer-events-none">
        <div className="flex items-center gap-2 pointer-events-auto">
          {hasCanvas ? (
            <button
              type="button"
              onClick={() => void onGoHome()}
              aria-label={COPY.brand.goHome}
              title={COPY.brand.goHome}
              className="w-11 h-11 rounded-full glass-bar flex items-center justify-center text-[#F4F5F7] active:scale-95 transition-transform cursor-pointer shrink-0"
            >
              <Home className="w-[18px] h-[18px]" strokeWidth={1.8} aria-hidden="true" />
            </button>
          ) : (
            <div className="w-11 h-11 rounded-xl overflow-hidden border border-white/22 shadow-[0_8px_20px_rgba(0,0,0,0.55)] shrink-0">
              <img src={caLogoUrl} alt="CA Studio" className="w-full h-full object-cover" />
            </div>
          )}

          {hasCanvas && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={pastCount === 0}
                aria-label={COPY.topBar.undo}
                onClick={() => {
                  useEditorStore.temporal.getState().undo();
                  showToast(COPY.toasts.undone);
                }}
                className="w-11 h-11 rounded-full glass-bar flex items-center justify-center text-[#F4F5F7] disabled:opacity-35 active:scale-95 transition-transform cursor-pointer"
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
                className="w-11 h-11 rounded-full glass-bar flex items-center justify-center text-[#F4F5F7] disabled:opacity-35 active:scale-95 transition-transform cursor-pointer"
              >
                <Redo2 className="w-[18px] h-[18px]" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 pointer-events-auto">
          {hasCanvas && (
            <button
              type="button"
              aria-label={COPY.topBar.save}
              onClick={() => void onSaveNow()}
              className="w-11 h-11 rounded-full glass-bar flex items-center justify-center text-[#F4F5F7] active:scale-95 transition-transform cursor-pointer"
            >
              <Save className="w-[18px] h-[18px]" strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            aria-label={COPY.debug.buttonLabel}
            onClick={() => setDebugDrawerOpen(true)}
            className="relative w-11 h-11 rounded-full glass-bar flex items-center justify-center text-[#F4F5F7] active:scale-95 transition-transform cursor-pointer"
          >
            <Terminal className="w-[18px] h-[18px]" strokeWidth={1.75} aria-hidden="true" />
            {debugErrorCount > 0 && (
              <span
                aria-hidden="true"
                className="absolute top-2 right-2 w-2 h-2 rounded-full bg-red-500 ring-2 ring-[#0B0C10]"
              />
            )}
          </button>

          <button
            type="button"
            aria-label={COPY.topBar.drafts}
            onClick={() => setDraftsModalOpen(true)}
            className="w-11 h-11 rounded-full glass-bar flex items-center justify-center text-[#F4F5F7] active:scale-95 transition-transform cursor-pointer"
          >
            <FolderClock className="w-[18px] h-[18px]" strokeWidth={1.75} aria-hidden="true" />
          </button>

          {hasCanvas && (
            <button
              type="button"
              onClick={() => setExportModalOpen(true)}
              className="min-h-[44px] px-3.5 rounded-full btn-primary-ivory text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
              <span>{COPY.topBar.export}</span>
            </button>
          )}
        </div>
      </header>

      {/* Right-edge circular frosted tool dock (no parent transform so backdrop-filter blurs the photo) */}
      {hasCanvas && !draggingLayerOnMobile && (
        <nav
          aria-label="行動版創作工具列"
          className="pointer-events-none fixed right-3 inset-y-0 z-30 flex flex-col items-center justify-center gap-1.5"
        >
          {TOOL_REGISTRY.map((tool) => {
            const Icon = ICON_MAP[tool.iconName];
            const isActive =
              tool.id === 'text'
                ? Boolean(selectedTextId)
                : mobileSheetOpen && activeTool === tool.id;

            return (
              <button
                key={tool.id}
                type="button"
                aria-label={tool.label}
                aria-pressed={isActive}
                onClick={() => {
                  // Unified Add + Edit Text: tapping T edits selected text layer or adds a new one directly
                  if (tool.id === 'text') {
                    setMobileSheetOpen(false);
                    if (selectedTextId) {
                      setEditingTextId(selectedTextId);
                    } else {
                      addTextLayer('輸入文字');
                    }
                    return;
                  }

                  // Dedicated Add Photo (PiP): opens file picker immediately if none added yet
                  if (tool.id === 'pip' && useEditorStore.getState().doc.pipLayers.length === 0) {
                    onRequestPipUpload();
                    return;
                  }

                  if (mobileSheetOpen && activeTool === tool.id) {
                    setMobileSheetOpen(false);
                    if (tool.id === 'draw') setActiveTool('photo', false);
                  } else {
                    setActiveTool(tool.id, true);
                  }
                }}
                className={`pointer-events-auto w-10 h-10 sm:w-11 sm:h-11 rounded-full glass-bar flex items-center justify-center active:scale-95 transition-all cursor-pointer ${
                  isActive ? 'glass-capsule-active text-white' : 'text-[#F4F5F7]'
                }`}
              >
                <Icon className="w-[18px] h-[18px]" strokeWidth={1.75} aria-hidden="true" />
              </button>
            );
          })}
        </nav>
      )}

      {/* Single minimal floating Edit pill when a text layer is selected on canvas */}
      {hasCanvas && !mobileSheetOpen && !draggingLayerOnMobile && selectedTextId && (
        <div className="pointer-events-none fixed inset-x-0 bottom-3 safe-bottom z-30 flex justify-center animate-sheet-up">
          <button
            type="button"
            onClick={() => setEditingTextId(selectedTextId)}
            className="pointer-events-auto min-h-[40px] px-4 rounded-full glass-bar text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>{COPY.text.editText}</span>
          </button>
        </div>
      )}

      {/* Zero-shift floating edge HUD controls anchored over the live canvas */}
      {hasCanvas && !draggingLayerOnMobile && (
        <MobileToolHud
          onRequestUpload={onRequestUpload}
          onRequestPipUpload={onRequestPipUpload}
          onRequestCutoutUpload={onRequestCutoutUpload}
          onRemoveCutoutFromLibrary={onRemoveCutoutFromLibrary}
        />
      )}
    </>
  );
}
