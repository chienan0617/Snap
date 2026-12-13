import { useCallback, useEffect, useRef, useState, type JSX } from 'react';
import {
  FolderPlus,
  Layers,
  LayoutGrid,
  Sliders,
  StickyNote,
  X,
} from 'lucide-react';
import { getSlideLogicalSize } from '../engine/slideGeometry';
import { rasterizeSlideNodeToPng } from '../exporters/slideRasterizer';
import { useSlidesShortcuts } from '../hooks/useSlidesShortcuts';
import { useSlidesStore } from '../store/useSlidesStore';
import type { SlidePage } from '../types/slides.types';
import { SlideCanvasStage, SlideStaticStageView } from './SlideCanvasStage';
import { SlideFilmstripPanel } from './SlideFilmstripPanel';
import { SlideInspectorPanel } from './SlideInspectorPanel';
import { SlidePresentOverlay } from './SlidePresentOverlay';
import { SlidesExportModal } from './SlidesExportModal';
import { SlidesTopBar } from './SlidesTopBar';
import { SpeakerNotesBar } from './SpeakerNotesBar';
import { StudioAssetDrawer } from './StudioAssetDrawer';

export interface SlidesStudioPageProps {
  projectId: string;
  onBackToHub: () => void;
}

type MobileSheetMode = 'assets' | 'properties' | 'layers' | 'notes' | null;

export function SlidesStudioPage({
  projectId,
  onBackToHub,
}: SlidesStudioPageProps): JSX.Element {
  const [exportOpen, setExportOpen] = useState(false);
  const [gridOverviewOpen, setGridOverviewOpen] = useState(false);
  const [mobileSheet, setMobileSheet] = useState<MobileSheetMode>(null);
  const [rasterSlide, setRasterSlide] = useState<SlidePage | null>(null);

  const offscreenStageRef = useRef<HTMLDivElement | null>(null);

  const aspectRatio = useSlidesStore((s) => s.aspectRatio);
  const watermarkEnabled = useSlidesStore((s) => s.watermarkEnabled);
  const editingElementId = useSlidesStore((s) => s.editingElementId);
  const isPresenting = useSlidesStore((s) => s.isPresenting);
  const lastError = useSlidesStore((s) => s.lastError);
  const activeSlide = useSlidesStore((s) => s.slides.find((sl) => sl.id === s.activeSlideId));
  const loadDeck = useSlidesStore((s) => s.loadDeck);
  const persistNow = useSlidesStore((s) => s.persistNow);
  const setPresenting = useSlidesStore((s) => s.setPresenting);
  const clearError = useSlidesStore((s) => s.clearError);
  const updateSpeakerNotes = useSlidesStore((s) => s.updateSpeakerNotes);

  useSlidesShortcuts(Boolean(editingElementId));

  useEffect(() => {
    void loadDeck(projectId);
    return () => {
      void useSlidesStore.getState().persistNow();
    };
  }, [projectId, loadDeck]);

  // Offscreen clean DOM rasterizer used by PDF / PNG-ZIP export & Hub thumbnail capture
  const rasterizeSlideById = useCallback(
    async (slideId: string, _pageIndex: number, signal: AbortSignal): Promise<string> => {
      const state = useSlidesStore.getState();
      const target = state.slides.find((s) => s.id === slideId);
      if (!target) {
        throw new Error('找不到指定投影片頁面');
      }
      if (signal.aborted) {
        throw new Error('已取消匯出');
      }

      setRasterSlide(target);

      // Wait two animation frames so offscreen DOM paints fonts/SVG/styles cleanly
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );

      if (signal.aborted || !offscreenStageRef.current) {
        setRasterSlide(null);
        throw new Error('匯出中斷');
      }

      const size = getSlideLogicalSize(state.aspectRatio);
      try {
        return await rasterizeSlideNodeToPng(
          offscreenStageRef.current,
          size.width,
          size.height,
          2,
        );
      } finally {
        setRasterSlide(null);
      }
    },
    [],
  );

  const handleBackToHub = useCallback(() => {
    void (async () => {
      const state = useSlidesStore.getState();
      const firstSlide = state.slides[0];
      let thumb: string | null | undefined;
      if (firstSlide) {
        try {
          setRasterSlide(firstSlide);
          await new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          );
          if (offscreenStageRef.current) {
            const size = getSlideLogicalSize(state.aspectRatio);
            thumb = await rasterizeSlideNodeToPng(
              offscreenStageRef.current,
              size.width,
              size.height,
              0.3,
            );
          }
        } catch {
          thumb = undefined;
        } finally {
          setRasterSlide(null);
        }
      }
      await persistNow(thumb);
      onBackToHub();
    })();
  }, [onBackToHub, persistNow]);

  const logicalSize = getSlideLogicalSize(aspectRatio);

  return (
    <div className="h-dvh w-screen overflow-hidden flex flex-col bg-[#0B0C10] text-[#F4F5F7]">
      {/* Top Bar */}
      <SlidesTopBar
        onBackToHub={handleBackToHub}
        onStartPresent={() => setPresenting(true)}
        onOpenExport={() => setExportOpen(true)}
        onOpenGridOverview={() => setGridOverviewOpen(true)}
      />

      {/* Non-blocking Error Toast */}
      {lastError && (
        <div
          role="alert"
          className="fixed top-16 left-1/2 z-50 animate-toast-in px-4 py-2.5 rounded-full glass-panel border-[#EF4444]/40 flex items-center gap-3 text-xs text-[#FECACA] max-w-[92vw]"
        >
          <span className="truncate">{lastError.message}</span>
          <button
            type="button"
            onClick={clearError}
            aria-label="關閉提示"
            className="w-6 h-6 rounded-full hover:bg-white/12 flex items-center justify-center text-white shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Main Three-Zone Workbench */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Desktop Left Rail + Asset/Template Drawer */}
        <div className="hidden lg:flex h-full shrink-0">
          <StudioAssetDrawer />
        </div>

        {/* Center Stage + Collapsible Speaker Notes + Horizontal Filmstrip */}
        <main className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
          <SlideCanvasStage />

          {/* Desktop / Tablet Speaker Notes */}
          <div className="hidden lg:block">
            <SpeakerNotesBar />
          </div>

          <SlideFilmstripPanel
            gridOverviewOpen={gridOverviewOpen}
            onCloseGridOverview={() => setGridOverviewOpen(false)}
          />
        </main>

        {/* Desktop Right Inspector & Layers Panel */}
        <div className="hidden lg:flex h-full shrink-0">
          <SlideInspectorPanel />
        </div>
      </div>

      {/* Tablet / Mobile (< 1024px) Bottom Glass Action Dock */}
      <nav
        aria-label="行動端簡報工具列"
        className="lg:hidden border-t border-white/12 glass-chrome px-2 py-1.5 flex items-center justify-around gap-1 shrink-0 safe-bottom z-30"
      >
        {(
          [
            { id: 'assets', label: '範本素材', icon: FolderPlus },
            { id: 'properties', label: '樣式', icon: Sliders },
            { id: 'layers', label: '圖層', icon: Layers },
            { id: 'notes', label: '備忘稿', icon: StickyNote },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = mobileSheet === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setMobileSheet((prev) => (prev === item.id ? null : item.id))}
              className={`min-h-[44px] flex-1 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
                active ? 'bg-white/16 text-[#F4F5F7]' : 'text-[#C5C9D4]'
              }`}
            >
              <Icon className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setGridOverviewOpen(true)}
          className="min-h-[44px] flex-1 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-[#C5C9D4] cursor-pointer"
        >
          <LayoutGrid className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          <span>總覽</span>
        </button>
      </nav>

      {/* Tablet / Mobile Slide-Up Frosted Bottom Sheet */}
      {mobileSheet && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="行動端編輯抽屜"
          onClick={() => setMobileSheet(null)}
          className="lg:hidden fixed inset-0 z-40 bg-[#050609]/60 flex items-end animate-backdrop-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full h-[64dvh] rounded-t-3xl glass-sheet flex flex-col overflow-hidden animate-sheet-up safe-bottom"
          >
            <div className="px-4 py-3 border-b border-white/12 flex items-center justify-between shrink-0">
              <span className="text-sm font-semibold text-[#F4F5F7]">
                {mobileSheet === 'assets'
                  ? '範本與素材'
                  : mobileSheet === 'properties'
                    ? '樣式與屬性'
                    : mobileSheet === 'layers'
                      ? '圖層管理'
                      : '講者備忘稿'}
              </span>
              <button
                type="button"
                onClick={() => setMobileSheet(null)}
                aria-label="關閉抽屜"
                className="w-9 h-9 rounded-full glass-capsule flex items-center justify-center text-[#F4F5F7] cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-hidden">
              {mobileSheet === 'assets' && (
                <StudioAssetDrawer
                  embeddedInSheet
                  onItemInserted={() => setMobileSheet(null)}
                />
              )}
              {mobileSheet === 'properties' && (
                <SlideInspectorPanel embeddedInSheet initialTab="properties" />
              )}
              {mobileSheet === 'layers' && (
                <SlideInspectorPanel embeddedInSheet initialTab="layers" />
              )}
              {mobileSheet === 'notes' && (
                <div className="p-4 h-full flex flex-col gap-2">
                  <textarea
                    value={activeSlide?.speakerNotes ?? ''}
                    onChange={(e) => updateSpeakerNotes(e.target.value)}
                    placeholder="輸入此頁的演講提示或重點備忘…"
                    className="flex-1 w-full rounded-xl bg-[#0B0C10] border border-white/14 p-3 text-sm text-[#F4F5F7] resize-none focus:border-white/35 focus:outline-none"
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Three-Format Export Modal */}
      <SlidesExportModal
        isOpen={exportOpen}
        onClose={() => setExportOpen(false)}
        rasterizeSlideById={rasterizeSlideById}
      />

      {/* Fullscreen Present Mode Overlay */}
      <SlidePresentOverlay
        isOpen={isPresenting}
        onClose={() => setPresenting(false)}
      />

      {/* Offscreen 1:1 High-Res Rasterizer Stage (zero edit chrome, cleaned up immediately) */}
      {rasterSlide && (
        <div
          aria-hidden="true"
          style={{
            position: 'fixed',
            left: '-99999px',
            top: 0,
            width: `${logicalSize.width}px`,
            height: `${logicalSize.height}px`,
            pointerEvents: 'none',
            zIndex: -1,
          }}
        >
          <div
            ref={offscreenStageRef}
            style={{
              width: `${logicalSize.width}px`,
              height: `${logicalSize.height}px`,
            }}
          >
            <SlideStaticStageView
              slide={rasterSlide}
              aspectRatio={aspectRatio}
              watermarkEnabled={watermarkEnabled}
              projectId={projectId}
              isStaticPreview
            />
          </div>
        </div>
      )}
    </div>
  );
}
