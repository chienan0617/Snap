import { Download, FolderClock, Redo2, Undo2 } from 'lucide-react';
import { useStore } from 'zustand';
import caLogoUrl from '../../assets/ca-logo.svg';
import { COPY } from '../../constants/copy.zh-TW';
import { RATIO_REGISTRY } from '../../registries/ratios';
import { useEditorStore } from '../../store/useEditorStore';

export function DesktopTopBar() {
  const hasCanvas = useEditorStore((s) => s.doc.hasCanvas);
  const ratioId = useEditorStore((s) => s.doc.ratioId);
  const setRatio = useEditorStore((s) => s.setRatio);
  const setExportModalOpen = useEditorStore((s) => s.setExportModalOpen);
  const setPhase2Feature = useEditorStore((s) => s.setPhase2Feature);
  const showToast = useEditorStore((s) => s.showToast);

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
    <header className="h-14 px-4 flex items-center justify-between gap-4 border-b border-white/10 bg-[#101116]/75 backdrop-blur-xl z-20 shrink-0">
      {/* Brand identity: Official rounded black square CA_logo */}
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-8 h-8 rounded-lg overflow-hidden border border-white/20 shrink-0">
          <img src={caLogoUrl} alt="CA Studio" className="w-full h-full object-cover" />
        </div>
        <span className="text-sm font-semibold tracking-tight text-[#F4F5F7] truncate">
          {COPY.brand.name}
        </span>
      </div>

      {/* Center aspect ratio segmented capsules */}
      {hasCanvas && (
        <nav aria-label="畫布比例快速切換" className="flex items-center gap-1 p-1 rounded-full bg-white/[0.04] border border-white/10">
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
                    ? 'bg-white/16 text-white border border-white/25'
                    : 'text-[#B4B8C2] hover:text-white border border-transparent'
                }`}
              >
                {ratio.shortLabel}
              </button>
            );
          })}
        </nav>
      )}

      {/* Right actions: Undo/Redo, Phase 2 Drafts preview, Export */}
      <div className="flex items-center gap-2">
        <div className="flex items-center gap-1">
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
          onClick={() => setPhase2Feature('drafts')}
          className="h-9 px-3 rounded-full glass-capsule flex items-center gap-1.5 text-xs font-medium text-[#B4B8C2] hover:text-white cursor-pointer"
        >
          <FolderClock className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          <span>{COPY.topBar.drafts}</span>
          <span className="px-1.5 py-0.5 rounded-full bg-white/10 text-[10px] font-numeric text-[#878C99]">
            P2
          </span>
        </button>

        <button
          type="button"
          disabled={!hasCanvas}
          onClick={() => setExportModalOpen(true)}
          className="h-9 px-4 rounded-full bg-[#F4F5F7] text-[#0B0C10] text-xs font-semibold flex items-center gap-1.5 hover:bg-white active:scale-[0.98] disabled:opacity-35 disabled:cursor-not-allowed transition-all cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
          <span>{COPY.topBar.export}</span>
        </button>
      </div>
    </header>
  );
}
