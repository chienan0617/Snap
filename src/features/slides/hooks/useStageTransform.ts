import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import { SNAP_THRESHOLD_PX } from '../constants/slideConfig';
import {
  applyResizeHandleDelta,
  computeFitStageScale,
  computeSelectionBounds,
  computeSnapGuides,
  getSlideLogicalSize,
  rectsIntersect,
  screenDeltaToLogical,
  type ResizeHandleDirection,
} from '../engine/slideGeometry';
import { useSlidesStore } from '../store/useSlidesStore';
import type { AlignmentGuide, Rect, SlideAspectRatio, SlideElement } from '../types/slides.types';

export interface StageTransformHandle {
  stageScale: number;
  zoomMultiplier: number;
  setZoomMultiplier: (multiplier: number) => void;
  resetZoom: () => void;
  guides: AlignmentGuide[];
  marqueeRect: Rect | null;
  startElementDrag: (e: ReactPointerEvent, element: SlideElement) => void;
  startResizeDrag: (
    e: ReactPointerEvent,
    element: SlideElement,
    handle: ResizeHandleDirection,
  ) => void;
  startRotateDrag: (e: ReactPointerEvent, element: SlideElement) => void;
  startMarqueeSelect: (e: ReactPointerEvent, stageEl: HTMLElement) => void;
}

export function useStageTransform(
  containerRef: RefObject<HTMLElement | null>,
  ratio: SlideAspectRatio,
): StageTransformHandle {
  const [fitScale, setFitScale] = useState(0.5);
  const [zoomMultiplier, setZoomMultiplierState] = useState(1);
  const [guides, setGuides] = useState<AlignmentGuide[]>([]);
  const [marqueeRect, setMarqueeRect] = useState<Rect | null>(null);

  const slideSize = useMemo(() => getSlideLogicalSize(ratio), [ratio]);
  const stageScale = Math.max(0.1, Number((fitScale * zoomMultiplier).toFixed(4)));
  const stageScaleRef = useRef(stageScale);

  useEffect(() => {
    stageScaleRef.current = stageScale;
  }, [stageScale]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const padding = rect.width < 640 ? 16 : 36;
      setFitScale(computeFitStageScale(rect.width, rect.height, slideSize, padding));
    };

    update();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [containerRef, slideSize]);

  const setZoomMultiplier = useCallback((mult: number) => {
    setZoomMultiplierState(Math.max(0.5, Math.min(2, Number(mult.toFixed(2)))));
  }, []);

  const resetZoom = useCallback(() => {
    setZoomMultiplierState(1);
  }, []);

  const startElementDrag = useCallback(
    (e: ReactPointerEvent, element: SlideElement) => {
      if (e.button !== 0) return;
      e.stopPropagation();

      const store = useSlidesStore.getState();
      if (e.shiftKey) {
        store.toggleElementSelection(element.id);
        return;
      }

      const alreadySelected = store.selectedElementIds.includes(element.id);
      if (!alreadySelected) {
        store.selectElements([element.id]);
      }

      if (element.locked) return;

      const fresh = useSlidesStore.getState();
      const activeSlide = fresh.slides.find((s) => s.id === fresh.activeSlideId);
      if (!activeSlide) return;

      const movingElements = activeSlide.elements.filter(
        (el) => fresh.selectedElementIds.includes(el.id) && !el.locked,
      );
      if (movingElements.length === 0) return;

      const movingIds = new Set(movingElements.map((el) => el.id));
      const initialPositions = new Map(movingElements.map((el) => [el.id, { x: el.x, y: el.y }]));
      const initialBounds = computeSelectionBounds(movingElements);
      if (!initialBounds) return;

      const siblingRects: Rect[] = activeSlide.elements
        .filter((el) => !movingIds.has(el.id) && !el.hidden)
        .map((el) => ({ x: el.x, y: el.y, width: el.width, height: el.height }));

      const startClientX = e.clientX;
      const startClientY = e.clientY;
      let didMove = false;

      const onPointerMove = (moveEvent: PointerEvent) => {
        const rawDx = moveEvent.clientX - startClientX;
        const rawDy = moveEvent.clientY - startClientY;
        if (!didMove && Math.hypot(rawDx, rawDy) < 2) return;

        if (!didMove) {
          didMove = true;
          useSlidesStore.getState().pushUndoSnapshot();
        }

        const { dx, dy } = screenDeltaToLogical(rawDx, rawDy, stageScaleRef.current);
        const candidateBox: Rect = {
          x: initialBounds.x + dx,
          y: initialBounds.y + dy,
          width: initialBounds.width,
          height: initialBounds.height,
        };

        const snap = moveEvent.altKey
          ? { snappedX: Math.round(candidateBox.x), snappedY: Math.round(candidateBox.y), guides: [] }
          : computeSnapGuides(candidateBox, siblingRects, slideSize, SNAP_THRESHOLD_PX);

        const appliedDx = snap.snappedX - initialBounds.x;
        const appliedDy = snap.snappedY - initialBounds.y;

        setGuides(snap.guides);
        useSlidesStore.getState().updateElementsBatch(
          movingElements.map((el) => {
            const orig = initialPositions.get(el.id) ?? { x: el.x, y: el.y };
            return {
              id: el.id,
              patch: {
                x: Math.round(orig.x + appliedDx),
                y: Math.round(orig.y + appliedDy),
              },
            };
          }),
          { recordHistory: false },
        );
      };

      const onPointerUp = () => {
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerUp);
        setGuides([]);
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerUp);
    },
    [slideSize],
  );

  const startResizeDrag = useCallback(
    (e: ReactPointerEvent, element: SlideElement, handle: ResizeHandleDirection) => {
      if (e.button !== 0 || element.locked) return;
      e.stopPropagation();
      e.preventDefault();

      const startRect: Rect = {
        x: element.x,
        y: element.y,
        width: element.width,
        height: element.height,
      };
      const startClientX = e.clientX;
      const startClientY = e.clientY;
      let pushedHistory = false;

      const onPointerMove = (moveEvent: PointerEvent) => {
        const { dx, dy } = screenDeltaToLogical(
          moveEvent.clientX - startClientX,
          moveEvent.clientY - startClientY,
          stageScaleRef.current,
        );
        if (!pushedHistory) {
          pushedHistory = true;
          useSlidesStore.getState().pushUndoSnapshot();
        }
        const nextRect = applyResizeHandleDelta(startRect, handle, dx, dy);
        useSlidesStore.getState().updateElement(element.id, nextRect, { recordHistory: false });
      };

      const onPointerUp = () => {
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerUp);
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerUp);
    },
    [],
  );

  const startRotateDrag = useCallback((e: ReactPointerEvent, element: SlideElement) => {
    if (e.button !== 0 || element.locked) return;
    e.stopPropagation();
    e.preventDefault();

    const target = (e.currentTarget as HTMLElement).closest('[data-slide-element-box="true"]');
    if (!target) return;
    const box = target.getBoundingClientRect();
    const centerX = box.left + box.width / 2;
    const centerY = box.top + box.height / 2;
    let pushedHistory = false;

    const onPointerMove = (moveEvent: PointerEvent) => {
      if (!pushedHistory) {
        pushedHistory = true;
        useSlidesStore.getState().pushUndoSnapshot();
      }
      const rad = Math.atan2(moveEvent.clientY - centerY, moveEvent.clientX - centerX);
      let deg = Math.round((rad * 180) / Math.PI + 90);
      if (deg > 180) deg -= 360;
      if (deg < -180) deg += 360;
      if (moveEvent.shiftKey) {
        deg = Math.round(deg / 15) * 15;
      }
      useSlidesStore
        .getState()
        .updateElement(element.id, { rotationDeg: deg }, { recordHistory: false });
    };

    const onPointerUp = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
  }, []);

  const startMarqueeSelect = useCallback((e: ReactPointerEvent, stageEl: HTMLElement) => {
    if (e.button !== 0) return;

    const stageBox = stageEl.getBoundingClientRect();
    const startX = (e.clientX - stageBox.left) / stageScaleRef.current;
    const startY = (e.clientY - stageBox.top) / stageScaleRef.current;
    let didDrag = false;

    const onPointerMove = (moveEvent: PointerEvent) => {
      const curX = (moveEvent.clientX - stageBox.left) / stageScaleRef.current;
      const curY = (moveEvent.clientY - stageBox.top) / stageScaleRef.current;
      if (!didDrag && Math.hypot(curX - startX, curY - startY) < 6) return;
      didDrag = true;

      const rect: Rect = {
        x: Math.min(startX, curX),
        y: Math.min(startY, curY),
        width: Math.abs(curX - startX),
        height: Math.abs(curY - startY),
      };
      setMarqueeRect(rect);

      const state = useSlidesStore.getState();
      const slide = state.slides.find((s) => s.id === state.activeSlideId);
      if (!slide) return;
      const hitIds = slide.elements
        .filter((el) => !el.hidden && rectsIntersect(rect, el))
        .map((el) => el.id);
      state.selectElements(hitIds);
    };

    const onPointerUp = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      setMarqueeRect(null);
      if (!didDrag) {
        useSlidesStore.getState().clearSelection();
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
  }, []);

  return {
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
  };
}
