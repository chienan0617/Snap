import { useEffect, useRef, useState, type DragEvent, type MutableRefObject, type WheelEvent } from 'react';
import { Minus, PenTool, Pipette, Plus, RotateCcw, X } from 'lucide-react';
import { COPY } from '../../constants/copy.zh-TW';
import { CanvasEngine } from '../../engine/CanvasEngine';
import { getCachedImage, loadImageElement } from '../../engine/imageLoader';
import { ensureFontsLoaded } from '../../registries/fonts';
import { useEditorStore } from '../../store/useEditorStore';
import { DrawingOverlay } from './DrawingOverlay';

interface CanvasViewportProps {
  isMobile: boolean;
  onDropImageFile: (file: File) => void;
  thumbnailCaptureRef: MutableRefObject<(() => string | null) | null>;
}

export function CanvasViewport({
  isMobile,
  onDropImageFile,
  thumbnailCaptureRef,
}: CanvasViewportProps) {
  const doc = useEditorStore((s) => s.doc);
  const activeTool = useEditorStore((s) => s.activeTool);
  const selectedLayer = useEditorStore((s) => s.selectedLayer);
  const editingTextId = useEditorStore((s) => s.editingTextId);
  const eyedropperTarget = useEditorStore((s) => s.eyedropperTarget);
  const viewportZoom = useEditorStore((s) => s.viewportZoom);
  const viewportPan = useEditorStore((s) => s.viewportPan);
  const snapGuides = useEditorStore((s) => s.snapGuides);

  const setSelectedLayer = useEditorStore((s) => s.setSelectedLayer);
  const setEditingTextId = useEditorStore((s) => s.setEditingTextId);
  const setActiveTool = useEditorStore((s) => s.setActiveTool);
  const updateTextLayer = useEditorStore((s) => s.updateTextLayer);
  const updateStickerLayer = useEditorStore((s) => s.updateStickerLayer);
  const updatePipLayer = useEditorStore((s) => s.updatePipLayer);
  const deleteLayerByRef = useEditorStore((s) => s.deleteLayerByRef);
  const updatePhotoTransform = useEditorStore((s) => s.updatePhotoTransform);
  const setSnapGuides = useEditorStore((s) => s.setSnapGuides);
  const setMobileTrashState = useEditorStore((s) => s.setMobileTrashState);
  const applyPickedColor = useEditorStore((s) => s.applyPickedColor);
  const setEyedropperTarget = useEditorStore((s) => s.setEyedropperTarget);
  const setViewportZoom = useEditorStore((s) => s.setViewportZoom);
  const setViewportPan = useEditorStore((s) => s.setViewportPan);
  const resetViewport = useEditorStore((s) => s.resetViewport);
  const showToast = useEditorStore((s) => s.showToast);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<CanvasEngine | null>(null);
  const [stageBounds, setStageBounds] = useState({ width: 420, height: 640 });
  const [canvasDisplaySize, setCanvasDisplaySize] = useState({ width: 320, height: 568 });
  const [dragOver, setDragOver] = useState(false);
  const [assetsLoadedTick, setAssetsLoadedTick] = useState(0);
  const [fontsLoadedTick, setFontsLoadedTick] = useState(0);

  const isDrawingActive = activeTool === 'draw' && !eyedropperTarget && !editingTextId;

  const panDragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  // Initialize Fabric.js CanvasEngine once
  useEffect(() => {
    const el = canvasElRef.current;
    if (!el) return;

    const engine = new CanvasEngine(el, {
      onSelectLayer: (ref) => {
        setSelectedLayer(ref);
        if (ref?.kind === 'text') {
          setActiveTool('text', false);
        } else if (ref?.kind === 'sticker' || ref?.kind === 'pip') {
          setActiveTool('sticker', false);
        }
      },
      onEditText: (id) => {
        setSelectedLayer({ id, kind: 'text' });
        setEditingTextId(id);
      },
      onCommitTextTransform: (id, patch) => updateTextLayer(id, patch),
      onCommitStickerTransform: (id, patch) => updateStickerLayer(id, patch),
      onCommitPipTransform: (id, patch) => updatePipLayer(id, patch),
      onCommitPhotoTransform: (patch) => updatePhotoTransform(patch),
      onSnapGuidesChange: (guides) => setSnapGuides(guides),
      onMobileLayerDragState: (dragging, hovering) => setMobileTrashState(dragging, hovering),
      onDeleteLayerByTrash: (ref) => deleteLayerByRef(ref),
      onPickColor: (hex) => {
        applyPickedColor(hex);
        showToast(`${COPY.toasts.colorPicked} ${hex}`, 'success');
      },
    });

    engineRef.current = engine;
    thumbnailCaptureRef.current = () => engine.captureThumbnailDataUrl(320);

    return () => {
      thumbnailCaptureRef.current = null;
      engine.dispose();
      engineRef.current = null;
    };
  }, [
    applyPickedColor,
    deleteLayerByRef,
    setActiveTool,
    setEditingTextId,
    setMobileTrashState,
    setSelectedLayer,
    setSnapGuides,
    showToast,
    thumbnailCaptureRef,
    updatePhotoTransform,
    updatePipLayer,
    updateStickerLayer,
    updateTextLayer,
  ]);

  // Responsive stage bounds
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const updateBounds = () => {
      const rect = container.getBoundingClientRect();
      const padX = isMobile ? 24 : 64;
      const padY = isMobile ? 120 : 64;
      setStageBounds({
        width: Math.max(200, rect.width - padX),
        height: Math.max(220, rect.height - padY),
      });
    };

    updateBounds();
    const observer = new ResizeObserver(updateBounds);
    observer.observe(container);
    return () => observer.disconnect();
  }, [isMobile]);

  useEffect(() => {
    engineRef.current?.setMobileMode(isMobile);
  }, [isMobile]);

  useEffect(() => {
    engineRef.current?.setInteractionModes(Boolean(eyedropperTarget), isDrawingActive);
  }, [eyedropperTarget, isDrawingActive]);

  // Preload base photo + any Sticker covers + PiP images so drafts & Undo restore instantly
  const secondaryImageKey = [
    ...doc.stickerLayers.map((s) => s.coverImageSrc || ''),
    ...doc.pipLayers.map((p) => p.src),
  ].join('|');

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    let cancelled = false;

    const loadAll = async () => {
      if (!doc.photoSrc) {
        engine.setSourceImage(null);
      } else {
        const cached = getCachedImage(doc.photoSrc);
        if (cached) {
          engine.setSourceImage(cached);
        } else {
          const img = await loadImageElement(doc.photoSrc).catch(() => null);
          if (!cancelled) engineRef.current?.setSourceImage(img);
        }
      }

      const extras = secondaryImageKey.split('|').filter(Boolean);
      const missing = extras.filter((src) => !getCachedImage(src));
      if (missing.length > 0) {
        await Promise.allSettled(missing.map((src) => loadImageElement(src)));
      }

      if (!cancelled) setAssetsLoadedTick((t) => t + 1);
    };

    void loadAll();
    return () => {
      cancelled = true;
    };
  }, [doc.photoSrc, secondaryImageKey]);

  // Ensure fonts used by text layers and sticker/polaroid cards are loaded
  const usedFontsKey = [
    ...doc.textLayers.map((l) => l.fontId),
    ...(doc.stickerLayers.length > 0 ? ['sans', 'mono', 'handwriting'] : []),
    ...(doc.pipLayers.some((p) => p.mask === 'polaroid') ? ['handwriting'] : []),
  ].join(',');

  useEffect(() => {
    if (!usedFontsKey) return;
    let cancelled = false;
    ensureFontsLoaded(usedFontsKey.split(',')).then(() => {
      if (!cancelled) setFontsLoadedTick((t) => t + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [usedFontsKey]);

  // Synchronize document state to Fabric engine
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.syncDocument(
      doc,
      selectedLayer,
      editingTextId,
      stageBounds.width,
      stageBounds.height,
    );
    const sz = engine.getDisplaySize();
    setCanvasDisplaySize({ width: sz.width, height: sz.height });
  }, [doc, selectedLayer, editingTextId, stageBounds, assetsLoadedTick, fontsLoadedTick]);

  const handleWheel = (e: WheelEvent<HTMLDivElement>) => {
    if (isMobile) return;
    if (e.ctrlKey || e.metaKey || e.altKey) {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.12 : -0.12;
      setViewportZoom(viewportZoom + delta);
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!dragOver) setDragOver(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setDragOver(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) onDropImageFile(file);
  };

  return (
    <div
      ref={containerRef}
      onWheel={handleWheel}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onMouseDown={(e) => {
        if (e.button === 1 || (e.button === 0 && e.altKey)) {
          e.preventDefault();
          panDragRef.current = {
            active: true,
            startX: e.clientX,
            startY: e.clientY,
            origX: viewportPan.x,
            origY: viewportPan.y,
          };
        }
      }}
      onMouseMove={(e) => {
        if (!panDragRef.current.active) return;
        const dx = e.clientX - panDragRef.current.startX;
        const dy = e.clientY - panDragRef.current.startY;
        setViewportPan({
          x: panDragRef.current.origX + dx,
          y: panDragRef.current.origY + dy,
        });
      }}
      onMouseUp={() => {
        panDragRef.current.active = false;
      }}
      onMouseLeave={() => {
        panDragRef.current.active = false;
      }}
      className="relative w-full h-full flex items-center justify-center overflow-hidden select-none"
    >
      {/* Eyedropper mode banner */}
      {eyedropperTarget && (
        <div
          role="status"
          className="absolute top-16 md:top-4 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-4 py-2 rounded-full glass-bar text-xs font-medium text-[#F4F5F7]"
        >
          <Pipette className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span className="whitespace-nowrap">{COPY.background.eyedropperActive}</span>
          <button
            type="button"
            aria-label="取消滴管模式"
            onClick={() => setEyedropperTarget(null)}
            className="w-6 h-6 rounded-full hover:bg-white/15 flex items-center justify-center cursor-pointer"
          >
            <X className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Drawing mode subtle hint banner */}
      {isDrawingActive && (
        <div
          role="status"
          className="absolute top-16 md:top-4 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-3.5 py-1.5 rounded-full glass-bar text-xs font-medium text-[#F4F5F7] max-w-[90vw]"
        >
          <PenTool className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span className="truncate">{COPY.draw.banner}</span>
        </div>
      )}

      {/* Drag-over replacement indicator */}
      {dragOver && (
        <div className="pointer-events-none absolute inset-4 z-30 rounded-3xl border border-dashed border-white/50 bg-[#0B0C10]/65 backdrop-blur-sm flex items-center justify-center">
          <span className="px-5 py-2.5 rounded-full glass-bar text-sm font-medium text-white">
            {COPY.emptyStage.dropHint}
          </span>
        </div>
      )}

      {/* Interactive Canvas Frame */}
      <div
        style={{
          transform: `translate3d(${viewportPan.x}px, ${viewportPan.y}px, 0) scale(${viewportZoom})`,
          transition: panDragRef.current.active ? 'none' : 'transform 160ms var(--ease-obsidian)',
        }}
        className="relative rounded-xl overflow-hidden studio-stage-shadow"
      >
        <canvas ref={canvasElRef} aria-label="CA Studio 影像創作畫布" />

        {/* Live 60fps Smooth Freehand Drawing Overlay */}
        {isDrawingActive && (
          <DrawingOverlay
            width={canvasDisplaySize.width}
            height={canvasDisplaySize.height}
          />
        )}

        {/* Magnetic Alignment & Safe Margin Overlay */}
        <div
          style={{ width: canvasDisplaySize.width, height: canvasDisplaySize.height }}
          className="pointer-events-none absolute inset-0"
        >
          {snapGuides.verticalCenter && (
            <div className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-px bg-white/85 shadow-[0_0_8px_rgba(255,255,255,0.65)]" />
          )}
          {snapGuides.horizontalCenter && (
            <div className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-px bg-white/85 shadow-[0_0_8px_rgba(255,255,255,0.65)]" />
          )}
          {snapGuides.safeBoundsWarning && (
            <div className="absolute inset-[6%] rounded-lg border border-dashed border-amber-300/75" />
          )}
          {snapGuides.snappedAngle !== null && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-black/75 border border-white/25 font-numeric text-[11px] text-white">
              {snapGuides.snappedAngle}°
            </div>
          )}
        </div>
      </div>

      {/* Desktop zoom pill */}
      {!isMobile && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3">
          <div className="flex items-center gap-1 px-2 py-1 rounded-full glass-bar">
            <button
              type="button"
              aria-label="縮小視角"
              onClick={() => setViewportZoom(viewportZoom - 0.15)}
              className="w-7 h-7 rounded-full flex items-center justify-center text-[#B4B8C2] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={resetViewport}
              title={COPY.topBar.zoomReset}
              className="px-2 font-numeric text-[11px] text-[#F4F5F7] hover:text-white cursor-pointer"
            >
              {Math.round(viewportZoom * 100)}%
            </button>
            <button
              type="button"
              aria-label="放大視角"
              onClick={() => setViewportZoom(viewportZoom + 0.15)}
              className="w-7 h-7 rounded-full flex items-center justify-center text-[#B4B8C2] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
            </button>
            {(viewportZoom !== 1 || viewportPan.x !== 0 || viewportPan.y !== 0) && (
              <button
                type="button"
                aria-label={COPY.topBar.zoomReset}
                onClick={resetViewport}
                className="w-7 h-7 rounded-full flex items-center justify-center text-[#B4B8C2] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            )}
          </div>
          {doc.textLayers.length > 0 && !isDrawingActive && (
            <span className="hidden lg:inline-block px-3 py-1.5 rounded-full glass-bar text-[11px] text-[#B4B8C2]">
              {COPY.text.doubleClickHint}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
