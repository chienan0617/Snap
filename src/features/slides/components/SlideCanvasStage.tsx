import { useRef, type CSSProperties, type JSX } from 'react';
import { Lock, RotateCw } from 'lucide-react';
import {
  CA_MONOGRAM_PATHS,
  CA_MONOGRAM_VIEWBOX,
  computeRelativeLuminance,
  computeWatermarkLayout,
  resolveWatermarkTheme,
} from '../../../constants/watermarkLogo';
import {
  computeSelectionBounds,
  getSlideLogicalSize,
  type ResizeHandleDirection,
} from '../engine/slideGeometry';
import { useStageTransform } from '../hooks/useStageTransform';
import { useSlidesStore } from '../store/useSlidesStore';
import type { SlideAspectRatio, SlideBackground, SlidePage } from '../types/slides.types';
import { SlideElementView } from './SlideElementView';

const RESIZE_HANDLES: ReadonlyArray<{
  dir: ResizeHandleDirection;
  className: string;
  cursor: string;
}> = [
  { dir: 'nw', className: '-top-2 -left-2', cursor: 'nwse-resize' },
  { dir: 'n', className: '-top-2 left-1/2 -translate-x-1/2', cursor: 'ns-resize' },
  { dir: 'ne', className: '-top-2 -right-2', cursor: 'nesw-resize' },
  { dir: 'e', className: 'top-1/2 -right-2 -translate-y-1/2', cursor: 'ew-resize' },
  { dir: 'se', className: '-bottom-2 -right-2', cursor: 'nwse-resize' },
  { dir: 's', className: '-bottom-2 left-1/2 -translate-x-1/2', cursor: 'ns-resize' },
  { dir: 'sw', className: '-bottom-2 -left-2', cursor: 'nesw-resize' },
  { dir: 'w', className: 'top-1/2 -left-2 -translate-y-1/2', cursor: 'ew-resize' },
];

export function resolveSlideBackgroundStyle(background: SlideBackground): CSSProperties {
  if (background.kind === 'image' && background.imageSrc) {
    return {
      backgroundColor: background.color ?? '#0B0C10',
      backgroundImage: `url(${background.imageSrc})`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    };
  }
  if (background.kind === 'gradient' && background.gradientCss) {
    return {
      backgroundColor: background.color ?? '#0B0C10',
      backgroundImage: background.gradientCss,
    };
  }
  return {
    backgroundColor: background.color ?? '#0B0C10',
  };
}

function estimateBackgroundLuminance(bg: SlideBackground): number {
  const hex = (bg.kind === 'gradient' ? bg.gradientColors?.[1] ?? bg.color : bg.color) ?? '#0B0C10';
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return 16;
  const r = Number.parseInt(clean.slice(0, 2), 16) || 0;
  const g = Number.parseInt(clean.slice(2, 4), 16) || 0;
  const b = Number.parseInt(clean.slice(4, 6), 16) || 0;
  return computeRelativeLuminance(r, g, b);
}

function SlideWatermarkOverlay({
  width,
  height,
  background,
}: {
  width: number;
  height: number;
  background: SlideBackground;
}): JSX.Element {
  const rect = computeWatermarkLayout(width, height);
  const lum = estimateBackgroundLuminance(background);
  const theme = resolveWatermarkTheme(lum);

  return (
    <svg
      aria-hidden="true"
      viewBox={`${CA_MONOGRAM_VIEWBOX.minX} ${CA_MONOGRAM_VIEWBOX.minY} ${CA_MONOGRAM_VIEWBOX.width} ${CA_MONOGRAM_VIEWBOX.height}`}
      style={{
        position: 'absolute',
        left: `${rect.x}px`,
        top: `${rect.y}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
        opacity: theme.opacity,
        pointerEvents: 'none',
        zIndex: 9999,
      }}
    >
      <g fill={theme.fill} fillRule="nonzero">
        {CA_MONOGRAM_PATHS.map((d, i) => (
          <path key={i} d={d} />
        ))}
      </g>
    </svg>
  );
}

export interface SlideStaticStageViewProps {
  slide: SlidePage;
  aspectRatio: SlideAspectRatio;
  watermarkEnabled: boolean;
  projectId: string | null;
  isPresentMode?: boolean;
  isStaticPreview?: boolean;
  revealOrderLimit?: number | null;
}

/**
 * Pure scaled logical stage without editing chrome.
 * Reused across SlideFilmstripPanel thumbnails, Present Mode, and Offscreen PDF/PNG rasterization.
 */
export function SlideStaticStageView({
  slide,
  aspectRatio,
  watermarkEnabled,
  projectId,
  isPresentMode = false,
  isStaticPreview = true,
  revealOrderLimit = null,
}: SlideStaticStageViewProps): JSX.Element {
  const logicalSize = getSlideLogicalSize(aspectRatio);
  const sortedElements = [...slide.elements].sort((a, b) => a.zIndex - b.zIndex);

  return (
    <div
      style={{
        width: `${logicalSize.width}px`,
        height: `${logicalSize.height}px`,
        ...resolveSlideBackgroundStyle(slide.background),
      }}
      className="relative overflow-hidden"
    >
      {sortedElements.map((el) => (
        <SlideElementView
          key={el.id}
          element={el}
          projectId={projectId}
          isPresentMode={isPresentMode}
          isEditingInline={false}
          isStaticPreview={isStaticPreview}
          revealOrderLimit={revealOrderLimit}
        />
      ))}
      {watermarkEnabled && (
        <SlideWatermarkOverlay
          width={logicalSize.width}
          height={logicalSize.height}
          background={slide.background}
        />
      )}
    </div>
  );
}

export interface SlideCanvasStageProps {
  isPresentMode?: boolean;
}

export function SlideCanvasStage({ isPresentMode = false }: SlideCanvasStageProps): JSX.Element {
  const projectId = useSlidesStore((s) => s.projectId);
  const aspectRatio = useSlidesStore((s) => s.aspectRatio);
  const watermarkEnabled = useSlidesStore((s) => s.watermarkEnabled);
  const slides = useSlidesStore((s) => s.slides);
  const activeSlideId = useSlidesStore((s) => s.activeSlideId);
  const selectedElementIds = useSlidesStore((s) => s.selectedElementIds);
  const editingElementId = useSlidesStore((s) => s.editingElementId);
  const setEditingElementId = useSlidesStore((s) => s.setEditingElementId);
  const pushUndoSnapshot = useSlidesStore((s) => s.pushUndoSnapshot);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const activeSlide = slides.find((s) => s.id === activeSlideId) ?? slides[0];
  const logicalSize = getSlideLogicalSize(aspectRatio);

  const {
    stageScale,
    zoomMultiplier,
    setZoomMultiplier,
    resetZoom,
    guides,
    marqueeRect,
    startElementDrag,
    startResizeDrag,
    startRotateDrag,
    startMarqueeSelect,
  } = useStageTransform(containerRef, aspectRatio);

  if (!activeSlide) {
    return <div className="flex-1 bg-[#0B0C10]" />;
  }

  const sortedElements = [...activeSlide.elements].sort((a, b) => a.zIndex - b.zIndex);
  const selectedElements = sortedElements.filter((el) => selectedElementIds.includes(el.id));
  const multiSelectionBounds =
    selectedElements.length > 1 ? computeSelectionBounds(selectedElements) : null;
  const singleSelected = selectedElements.length === 1 ? selectedElements[0] : null;
  const invScale = 1 / Math.max(0.15, stageScale);

  return (
    <div
      ref={containerRef}
      className="relative flex-1 min-w-0 min-h-0 flex items-center justify-center overflow-hidden bg-[#0B0C10] select-none"
    >
      {/* Scaled Logical Stage Wrapper */}
      <div
        style={{
          width: `${Math.round(logicalSize.width * stageScale)}px`,
          height: `${Math.round(logicalSize.height * stageScale)}px`,
        }}
        className="relative studio-stage-shadow rounded-md shrink-0"
      >
        <div
          ref={stageRef}
          data-slides-stage="true"
          onPointerDown={(e) => {
            if (isPresentMode || !stageRef.current) return;
            startMarqueeSelect(e, stageRef.current);
          }}
          style={{
            width: `${logicalSize.width}px`,
            height: `${logicalSize.height}px`,
            transform: `scale(${stageScale})`,
            transformOrigin: 'top left',
            ...resolveSlideBackgroundStyle(activeSlide.background),
          }}
          className="relative overflow-hidden rounded-md"
        >
          {/* Elements */}
          {sortedElements.map((el) => {
            if (el.hidden) return null;
            const isSelected = selectedElementIds.includes(el.id);
            const isEditing = editingElementId === el.id;

            return (
              <div
                key={el.id}
                data-slide-element-box="true"
                onPointerDown={(e) => {
                  if (isPresentMode || isEditing) return;
                  startElementDrag(e, el);
                }}
                onDoubleClick={(e) => {
                  if (isPresentMode || el.locked) return;
                  if (el.type === 'text') {
                    e.stopPropagation();
                    pushUndoSnapshot();
                    setEditingElementId(el.id);
                  }
                }}
                style={{
                  position: 'absolute',
                  left: `${el.x}px`,
                  top: `${el.y}px`,
                  width: `${el.width}px`,
                  height: `${el.height}px`,
                  zIndex: el.zIndex,
                  transform: el.rotationDeg !== 0 ? `rotate(${el.rotationDeg}deg)` : undefined,
                  cursor: isPresentMode ? 'default' : el.locked ? 'not-allowed' : isEditing ? 'text' : 'move',
                }}
              >
                <div className="relative w-full h-full" style={{ opacity: el.opacity }}>
                  <SlideElementView
                    element={{ ...el, x: 0, y: 0, rotationDeg: 0, opacity: 1 }}
                    projectId={projectId}
                    isPresentMode={isPresentMode}
                    isEditingInline={isEditing}
                    onFinishInlineEdit={() => setEditingElementId(null)}
                  />
                </div>

                {/* Single-element selection chrome */}
                {!isPresentMode && isSelected && (
                  <div
                    style={{
                      outline: `${Math.max(1.5, 2 * invScale)}px solid ${el.locked ? '#D4A373' : '#F4F5F7'}`,
                      outlineOffset: '1px',
                    }}
                    className="pointer-events-none absolute inset-0 rounded-[2px]"
                  >
                    {el.locked && (
                      <div
                        style={{ transform: `scale(${invScale})`, transformOrigin: 'top right' }}
                        className="absolute -top-7 right-0 px-2 py-0.5 rounded-full bg-[#13151B]/95 border border-[#D4A373]/60 text-[#D4A373] text-[11px] font-medium inline-flex items-center gap-1"
                      >
                        <Lock className="w-3 h-3" aria-hidden="true" />
                        <span>已鎖定</span>
                      </div>
                    )}
                  </div>
                )}

                {/* 8-direction resize + rotate handles when single unlocked element selected */}
                {!isPresentMode &&
                  singleSelected?.id === el.id &&
                  !el.locked &&
                  !isEditing && (
                    <>
                      {RESIZE_HANDLES.map((h) => (
                        <button
                          key={h.dir}
                          type="button"
                          aria-label={`調整大小 ${h.dir}`}
                          onPointerDown={(e) => startResizeDrag(e, el, h.dir)}
                          style={{
                            cursor: h.cursor,
                            transform: `scale(${invScale})`,
                          }}
                          className={`absolute ${h.className} w-3.5 h-3.5 rounded-full bg-[#F4F5F7] border-2 border-[#0B0C10] shadow-md z-50`}
                        />
                      ))}

                      <button
                        type="button"
                        aria-label="旋轉元素"
                        onPointerDown={(e) => startRotateDrag(e, el)}
                        style={{
                          top: `${-36 * invScale}px`,
                          transform: `translateX(-50%) scale(${invScale})`,
                        }}
                        className="absolute left-1/2 w-7 h-7 rounded-full bg-[#13151B] border border-white/40 text-[#F4F5F7] flex items-center justify-center shadow-md cursor-grab active:cursor-grabbing z-50"
                      >
                        <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </>
                  )}
              </div>
            );
          })}

          {/* Multi-select / Group bounding box */}
          {!isPresentMode && multiSelectionBounds && (
            <div
              style={{
                position: 'absolute',
                left: `${multiSelectionBounds.x}px`,
                top: `${multiSelectionBounds.y}px`,
                width: `${multiSelectionBounds.width}px`,
                height: `${multiSelectionBounds.height}px`,
                border: `${Math.max(1.5, 2 * invScale)}px dashed #D4A373`,
                pointerEvents: 'none',
                zIndex: 9990,
              }}
            />
          )}

          {/* Magnetic Alignment Snap Guides */}
          {!isPresentMode &&
            guides.map((g, idx) =>
              g.orientation === 'vertical' ? (
                <div
                  key={`v-${idx}`}
                  data-snap-guide="vertical"
                  style={{
                    position: 'absolute',
                    left: `${g.position}px`,
                    top: `${g.start}px`,
                    width: `${Math.max(1.5, 1.5 * invScale)}px`,
                    height: `${Math.max(0, g.end - g.start)}px`,
                    backgroundColor: g.source === 'canvas-center' ? '#D4A373' : '#F4F5F7',
                    pointerEvents: 'none',
                    zIndex: 9995,
                  }}
                />
              ) : (
                <div
                  key={`h-${idx}`}
                  data-snap-guide="horizontal"
                  style={{
                    position: 'absolute',
                    left: `${g.start}px`,
                    top: `${g.position}px`,
                    width: `${Math.max(0, g.end - g.start)}px`,
                    height: `${Math.max(1.5, 1.5 * invScale)}px`,
                    backgroundColor: g.source === 'canvas-center' ? '#D4A373' : '#F4F5F7',
                    pointerEvents: 'none',
                    zIndex: 9995,
                  }}
                />
              ),
            )}

          {/* Marquee Selection Box */}
          {!isPresentMode && marqueeRect && (
            <div
              style={{
                position: 'absolute',
                left: `${marqueeRect.x}px`,
                top: `${marqueeRect.y}px`,
                width: `${marqueeRect.width}px`,
                height: `${marqueeRect.height}px`,
                backgroundColor: 'rgba(244, 245, 247, 0.12)',
                border: `${Math.max(1.5, 1.5 * invScale)}px solid rgba(244, 245, 247, 0.65)`,
                pointerEvents: 'none',
                zIndex: 9996,
              }}
            />
          )}

          {/* Optional CA corner watermark */}
          {watermarkEnabled && (
            <SlideWatermarkOverlay
              width={logicalSize.width}
              height={logicalSize.height}
              background={activeSlide.background}
            />
          )}
        </div>
      </div>

      {/* Bottom-right Zoom Readout Pill (Desktop & Tablet) */}
      {!isPresentMode && (
        <div className="hidden sm:flex items-center gap-1 absolute bottom-3 right-3 px-2 py-1 rounded-full glass-bar text-[11px] font-numeric text-[#C5C9D4] z-20">
          <button
            type="button"
            onClick={() => setZoomMultiplier(zoomMultiplier - 0.15)}
            aria-label="縮小檢視"
            className="w-6 h-6 rounded-full hover:bg-white/12 text-[#F4F5F7] cursor-pointer"
          >
            −
          </button>
          <button
            type="button"
            onClick={resetZoom}
            title="重設為符合視窗"
            className="px-1.5 hover:text-white cursor-pointer"
          >
            {Math.round(stageScale * 100)}%
          </button>
          <button
            type="button"
            onClick={() => setZoomMultiplier(zoomMultiplier + 0.15)}
            aria-label="放大檢視"
            className="w-6 h-6 rounded-full hover:bg-white/12 text-[#F4F5F7] cursor-pointer"
          >
            +
          </button>
        </div>
      )}
    </div>
  );
}
