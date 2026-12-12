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
  Sparkles,
  Sticker,
  Type,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import { useStore } from 'zustand';
import caLogoUrl from '../../assets/ca-logo.svg';
import { COPY } from '../../constants/copy.zh-TW';
import { countModifiedParams } from '../../features/adjustment';
import { useLongPress } from '../../hooks/useLongPress';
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
  Sparkles,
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
  onOpenAdjustmentMode: () => void;
}

export function MobileChrome({
  onRequestUpload,
  onRequestPipUpload,
  onRequestCutoutUpload,
  onRemoveCutoutFromLibrary,
  onGoHome,
  onSaveNow,
  onOpenAdjustmentMode,
}: MobileChromeProps) {
  const hasCanvas = useEditorStore((s) => s.doc.hasCanvas);
  const hasPhoto = useEditorStore((s) => Boolean(s.doc.photoSrc));
  const adjustments = useEditorStore((s) => s.doc.adjustments);
  const activeTool = useEditorStore((s) => s.activeTool);
  const selectedLayer = useEditorStore((s) => s.selectedLayer);
  const mobileSheetOpen = useEditorStore((s) => s.mobileSheetOpen);
  const editingTextId = useEditorStore((s) => s.editingTextId);
  const adjustmentChromeHidden = useEditorStore((s) => s.adjustmentChromeHidden);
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
  const logoLongPress = useLongPress(() => setDebugDrawerOpen(true));

  const pastCount = useStore(useEditorStore.temporal, (s) => s.pastStates.length);
  const futureCount = useStore(useEditorStore.temporal, (s) => s.futureStates.length);

  if (editingTextId || adjustmentChromeHidden) return null;

  const selectedTextId = selectedLayer?.kind === 'text' ? selectedLayer.id : null;
  const hasModifiedAdjustments = countModifiedParams(adjustments) > 0;

  return (
    <>
      {/* Unified frosted horizontal top bar */}
      <header className="fixed top-0 left-0 right-0 z-30 safe-top px-2.5 pb-2 pointer-events-none">
        <div className="pointer-events-auto w-full rounded-2xl glass-bar px-2 py-1.5 flex items-center justify-between gap-1">
          <div className="flex items-center gap-1 min-w-0">
            <div
              {...logoLongPress}
              title={`長按開啟${COPY.debug.buttonLabel}`}
              className="relative w-9 h-9 rounded-xl overflow-hidden border border-white/22 shadow-[0_4px_12px_rgba(0,0,0,0.45)] shrink-0 select-none touch-none cursor-pointer"
            >
              <img
                src={caLogoUrl}
                alt="CA Studio"
                draggable={false}
                className="w-full h-full object-cover pointer-events-none"
              />
              {debugErrorCount > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute top-1 right-1 w-2 h-2 rounded-full bg-red-500 ring-2 ring-[#0B0C10]"
                />
              )}
            </div>

            {hasCanvas ? (
              <>
                <button
                  type="button"
                  onClick={() => void onGoHome()}
                  aria-label={COPY.brand.goHome}
                  title={COPY.brand.goHome}
                  className="w-9 h-9 rounded-xl flex items-center justify-center text-[#F4F5F7] hover:bg-white/10 active:bg-white/15 active:scale-95 transition-all cursor-pointer shrink-0"
                >
                  <Home className="w-[18px] h-[18px]" strokeWidth={1.8} aria-hidden="true" />
                </button>
                <span className="w-px h-4 bg-white/15 mx-0.5 shrink-0" aria-hidden="true" />
                <button
                  type="button"
                  disabled={pastCount === 0}
                  aria-label={COPY.topBar.undo}
                  onClick={() => {
                    useEditorStore.temporal.getState().undo();
                    showToast(COPY.toasts.undone);
                  }}
                  className="w-9 h-9 rounded-xl flex items-center justify-center text-[#F4F5F7] hover:bg-white/10 active:bg-white/15 disabled:opacity-30 active:scale-95 transition-all cursor-pointer shrink-0"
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
                  className="w-9 h-9 rounded-xl flex items-center justify-center text-[#F4F5F7] hover:bg-white/10 active:bg-white/15 disabled:opacity-30 active:scale-95 transition-all cursor-pointer shrink-0"
                >
                  <Redo2 className="w-[18px] h-[18px]" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </>
            ) : (
              <span className="ml-1.5 text-sm font-semibold tracking-tight text-[#F4F5F7] truncate">
                {COPY.brand.name}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {hasCanvas && (
              <button
                type="button"
                aria-label={COPY.topBar.save}
                onClick={() => void onSaveNow()}
                className="w-9 h-9 rounded-xl flex items-center justify-center text-[#F4F5F7] hover:bg-white/10 active:bg-white/15 active:scale-95 transition-all cursor-pointer"
              >
                <Save className="w-[18px] h-[18px]" strokeWidth={1.75} aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              aria-label={COPY.topBar.drafts}
              onClick={() => setDraftsModalOpen(true)}
              className="w-9 h-9 rounded-xl flex items-center justify-center text-[#F4F5F7] hover:bg-white/10 active:bg-white/15 active:scale-95 transition-all cursor-pointer"
            >
              <FolderClock className="w-[18px] h-[18px]" strokeWidth={1.75} aria-hidden="true" />
            </button>

            {hasCanvas && (
              <button
                type="button"
                onClick={() => setExportModalOpen(true)}
                className="h-9 px-3 rounded-xl btn-primary-ivory text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
                <span>{COPY.topBar.export}</span>
              </button>
            )}
          </div>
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
            const isAdjustTool = tool.id === 'adjust';
            const isActive =
              tool.id === 'text'
                ? Boolean(selectedTextId)
                : !isAdjustTool && mobileSheetOpen && activeTool === tool.id;

            return (
              <button
                key={tool.id}
                type="button"
                data-testid={isAdjustTool ? 'tool-adjust-btn' : `tool-${tool.id}-btn`}
                disabled={isAdjustTool && !hasPhoto}
                aria-label={tool.label}
                aria-pressed={isActive}
                onClick={() => {
                  if (isAdjustTool) {
                    setMobileSheetOpen(false);
                    onOpenAdjustmentMode();
                    return;
                  }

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
                className={`relative pointer-events-auto w-10 h-10 sm:w-11 sm:h-11 rounded-full glass-bar flex items-center justify-center active:scale-95 transition-all cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                  isActive ? 'glass-capsule-active text-white' : 'text-[#F4F5F7]'
                }`}
              >
                <Icon className="w-[18px] h-[18px]" strokeWidth={1.75} aria-hidden="true" />
                {isAdjustTool && hasModifiedAdjustments && (
                  <span
                    aria-hidden="true"
                    className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[#F59E0B]"
                  />
                )}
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
