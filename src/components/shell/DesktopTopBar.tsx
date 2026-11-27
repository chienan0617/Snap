import { Check, Download, FolderClock, Home, Redo2, Save, Terminal, Undo2 } from 'lucide-react';
import { useStore } from 'zustand';
import caLogoUrl from '../../assets/ca-logo.svg';
import { COPY } from '../../constants/copy.zh-TW';
import { RATIO_REGISTRY } from '../../registries/ratios';
import { useEditorStore } from '../../store/useEditorStore';
import { useDebugErrorCount } from '../debug/DebugLogDrawer';

interface DesktopTopBarProps {
  onGoHome: () => Promise<void>;
  onSaveNow: () => Promise<void>;
}

export function DesktopTopBar({ onGoHome, onSaveNow }: DesktopTopBarProps) {
  const hasCanvas = useEditorStore((s) => s.doc.hasCanvas);
  const ratioId = useEditorStore((s) => s.doc.ratioId);
  const draftsCount = useEditorStore((s) => s.draftsList.length);
  const autoSaveStatus = useEditorStore((s) => s.autoSaveStatus);
  const setRatio = useEditorStore((s) => s.setRatio);
  const setExportModalOpen = useEditorStore((s) => s.setExportModalOpen);
  const setDraftsModalOpen = useEditorStore((s) => s.setDraftsModalOpen);
  const setDebugDrawerOpen = useEditorStore((s) => s.setDebugDrawerOpen);
  const showToast = useEditorStore((s) => s.showToast);
  const debugErrorCount = useDebugErrorCount();

  const pastCount = useStore(useEditorStore.temporal, (s) => s.pastStates.length);
  const futureCount = useStore(useEditorStore.temporal, (s) => s.futureStates.length);

  const handleUndo = () => {
    if (pastCount === 0) return;
    useEditorStore.temporal.getState().undo();
    showToast(COPY.toasts.undone);
  };

  const handleRedo = () => {
    if (futureCount === 0) return;
    useEditorStore.temporal.getState().redo();
    showToast(COPY.toasts.redone);
  };

  return (
    <header className="h-14 px-4 flex items-center justify-between gap-4 border-b border-white/10 glass-chrome z-20 shrink-0">
      {/* Left: Home icon button (when editing) + Brand identity */}
      <div className="flex items-center gap-2.5 min-w-0">
        {hasCanvas && (
          <button
            type="button"
            onClick={() => void onGoHome()}
            title={COPY.brand.goHome}
            aria-label={COPY.brand.goHome}
            className="w-9 h-9 rounded-full glass-capsule flex items-center justify-center text-[#F4F5F7] shrink-0 cursor-pointer"
          >
            <Home className="w-4 h-4" strokeWidth={1.8} aria-hidden="true" />
          </button>
        )}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg overflow-hidden border border-white/25 shadow-[0_4px_12px_rgba(0,0,0,0.45)] shrink-0">
            <img src={caLogoUrl} alt="CA Studio" className="w-full h-full object-cover" />
          </div>
          <span className="text-sm font-semibold tracking-tight text-[#F4F5F7] truncate">
            {COPY.brand.name}
          </span>
        </div>

        {hasCanvas && autoSaveStatus !== 'idle' && (
          <span className="hidden lg:inline-flex items-center gap-1 text-[11px] text-[#C5C9D4]">
            {autoSaveStatus === 'saved' && (
              <Check className="w-3 h-3 text-[#F4F5F7]" strokeWidth={2} aria-hidden="true" />
            )}
            <span>
              {autoSaveStatus === 'saving' ? COPY.topBar.saving : COPY.topBar.saved}
            </span>
          </span>
        )}
      </div>

      {/* Center aspect ratio segmented frosted capsules */}
      {hasCanvas && (
        <nav
          aria-label="畫布比例快速切換"
          className="flex items-center gap-1 p-1 rounded-full glass-bar"
        >
          {RATIO_REGISTRY.map((ratio) => {
            const active = ratioId === ratio.id;
            return (
              <button
                key={ratio.id}
                type="button"
                aria-pressed={active}
                onClick={() => setRatio(ratio.id)}
                className={`h-7 px-3 rounded-full font-numeric text-xs font-medium transition-all cursor-pointer ${
                  active
                    ? 'bg-white/24 text-white border border-white/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]'
                    : 'text-[#C5C9D4] hover:text-white border border-transparent'
                }`}
              >
                {ratio.shortLabel}
              </button>
            );
          })}
        </nav>
      )}

      {/* Right actions: Undo/Redo, Save, Drafts, Export */}
      <div className="flex items-center gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={pastCount === 0}
            onClick={handleUndo}
            title={`${COPY.topBar.undo} (Ctrl+Z)`}
            aria-label={COPY.topBar.undo}
            className="w-9 h-9 rounded-full glass-capsule flex items-center justify-center text-[#F4F5F7] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
          >
            <Undo2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={futureCount === 0}
            onClick={handleRedo}
            title={`${COPY.topBar.redo} (Ctrl+Shift+Z)`}
            aria-label={COPY.topBar.redo}
            className="w-9 h-9 rounded-full glass-capsule flex items-center justify-center text-[#F4F5F7] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
          >
            <Redo2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          disabled={!hasCanvas}
          onClick={() => void onSaveNow()}
          title={`${COPY.topBar.save} (Ctrl+S)`}
          className="h-9 px-3.5 rounded-full glass-capsule flex items-center gap-1.5 text-xs font-medium text-[#F4F5F7] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
        >
          <Save className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          <span>{COPY.topBar.save}</span>
        </button>

        <button
          type="button"
          onClick={() => setDraftsModalOpen(true)}
          className="h-9 px-3.5 rounded-full glass-capsule flex items-center gap-1.5 text-xs font-medium text-[#F4F5F7] cursor-pointer"
        >
          <FolderClock className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          <span>{COPY.topBar.drafts}</span>
          {draftsCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-white/16 text-[11px] font-numeric text-white">
              {draftsCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setDebugDrawerOpen(true)}
          title={
            debugErrorCount > 0
              ? `${COPY.debug.buttonLabel}（${debugErrorCount} 個錯誤）`
              : COPY.debug.buttonLabel
          }
          aria-label={COPY.debug.buttonLabel}
          className="relative w-9 h-9 rounded-full glass-capsule flex items-center justify-center text-[#C5C9D4] hover:text-white cursor-pointer"
        >
          <Terminal className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          {debugErrorCount > 0 && (
            <span
              aria-hidden="true"
              className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-red-500 ring-2 ring-[#0B0C10]"
            />
          )}
        </button>

        <button
          type="button"
          disabled={!hasCanvas}
          onClick={() => setExportModalOpen(true)}
          className="h-9 px-4 rounded-full btn-primary-ivory text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
          <span>{COPY.topBar.export}</span>
        </button>
      </div>
    </header>
  );
}
