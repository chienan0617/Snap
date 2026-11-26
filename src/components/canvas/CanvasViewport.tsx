import { useEffect, useRef, useState, type DragEvent, type WheelEvent } from 'react';
import { Minus, Pipette, Plus, RotateCcw, X } from 'lucide-react';
import { COPY } from '../../constants/copy.zh-TW';
import { CanvasEngine } from '../../engine/CanvasEngine';
import { getCachedImage, loadImageElement } from '../../engine/imageLoader';
import { ensureFontsLoaded } from '../../registries/fonts';
import { useEditorStore } from '../../store/useEditorStore';

interface CanvasViewportProps {
  isMobile: boolean;
  onDropImageFile: (file: File) => void;
}

export function CanvasViewport({ isMobile, onDropImageFile }: CanvasViewportProps) {
  const doc = useEditorStore((s) => s.doc);
  const selectedTextId = useEditorStore((s) => s.selectedTextId);
  const editingTextId = useEditorStore((s) => s.editingTextId);
  const eyedropperTarget = useEditorStore((s) => s.eyedropperTarget);
  const viewportZoom = useEditorStore((s) => s.viewportZoom);
  const viewportPan = useEditorStore((s) => s.viewportPan);
  const snapGuides = useEditorStore((s) => s.snapGuides);

  const setSelectedTextId = useEditorStore((s) => s.setSelectedTextId);
  const setEditingTextId = useEditorStore((s) => s.setEditingTextId);
  const setActiveTool = useEditorStore((s) => s.setActiveTool);
  const updateTextLayer = useEditorStore((s) => s.updateTextLayer);
  const deleteTextLayer = useEditorStore((s) => s.deleteTextLayer);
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
  const [photoLoadedTick, setPhotoLoadedTick] = useState(0);
  const [fontsLoadedTick, setFontsLoadedTick] = useState(0);

  // Panning drag state for desktop Space+Drag or Middle-Mouse drag
  const panDragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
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
      onSelectText: (id) => {
        setSelectedTextId(id);
        if (id) {
          setActiveTool('text', false);
        }
      },
      onEditText: (id) => {
        setSelectedTextId(id);
        setEditingTextId(id);
      },
      onCommitTextTransform: (id, patch) => {
        updateTextLayer(id, patch);
      },
      onCommitPhotoTransform: (patch) => {
        updatePhotoTransform(patch);
      },
      onSnapGuidesChange: (guides) => {
        setSnapGuides(guides);
      },
      onMobileTextDragState: (dragging, hovering) => {
        setMobileTrashState(dragging, hovering);
      },
      onDeleteTextByTrash: (id) => {
        deleteTextLayer(id);
      },
      onPickColor: (hex) => {
        applyPickedColor(hex);
        showToast(`${COPY.toasts.colorPicked} ${hex}`, 'success');
      },
    });

    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [
    applyPickedColor,
    deleteTextLayer,
    setActiveTool,
    setEditingTextId,
    setMobileTrashState,
    setSelectedTextId,
    setSnapGuides,
    showToast,
    updatePhotoTransform,
    updateTextLayer,
  ]);

  // Keep responsive container measurements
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

  // Sync mobile viewport flag & eyedropper mode
  useEffect(() => {
    engineRef.current?.setMobileMode(isMobile);
  }, [isMobile]);

  useEffect(() => {
    engineRef.current?.setEyedropperEnabled(Boolean(eyedropperTarget));
  }, [eyedropperTarget]);

  // Ensure photo HTMLImageElement is loaded into engine (survives Undo/Redo switches)
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;

    if (!doc.photoSrc) {
      engine.setSourceImage(null);
      setPhotoLoadedTick((t) => t + 1);
      return;
    }

    const cached = getCachedImage(doc.photoSrc);
    if (cached) {
      engine.setSourceImage(cached);
      setPhotoLoadedTick((t) => t + 1);
      return;
    }

    let cancelled = false;
    loadImageElement(doc.photoSrc)
      .then((img) => {
        if (cancelled) return;
        engineRef.current?.setSourceImage(img);
        setPhotoLoadedTick((t) => t + 1);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [doc.photoSrc]);

  // Load web fonts used by current text layers and re-render once ready
  const usedFontsKey = doc.textLayers.map((l) => l.fontId).join(',');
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
      selectedTextId,
      editingTextId,
      stageBounds.width,
      stageBounds.height,
    );
    const sz = engine.getDisplaySize();
    setCanvasDisplaySize({ width: sz.width, height: sz.height });
  }, [doc, selectedTextId, editingTextId, stageBounds, photoLoadedTick, fontsLoadedTick]);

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

      {/* Desktop subtle zoom controls + text editing hint */}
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
          {doc.textLayers.length > 0 && (
            <span className="hidden lg:inline-block px-3 py-1.5 rounded-full glass-bar text-[11px] text-[#B4B8C2]">
              {COPY.text.doubleClickHint}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
