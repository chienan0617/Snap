import { useCallback, useEffect, useRef, type MouseEvent, type PointerEvent } from 'react';

const LONG_PRESS_DELAY_MS = 180;
const DOUBLE_TAP_WINDOW_MS = 280;
const MOVE_CANCEL_THRESHOLD_PX = 8;

export interface StageGestureOptions {
  zoomLevel: 1 | 2;
  panOffset: { x: number; y: number };
  onCompareChange: (active: boolean) => void;
  onPanChange: (pan: { x: number; y: number }) => void;
  onToggleZoom: () => void;
}

export interface StageGestureHandlers {
  onPointerDown: (e: PointerEvent<HTMLElement>) => void;
  onPointerMove: (e: PointerEvent<HTMLElement>) => void;
  onPointerUp: (e: PointerEvent<HTMLElement>) => void;
  onPointerCancel: (e: PointerEvent<HTMLElement>) => void;
  onPointerLeave: (e: PointerEvent<HTMLElement>) => void;
  onContextMenu: (e: MouseEvent<HTMLElement>) => void;
}

/**
 * Conflict-free gesture coordinator for the darkroom canvas stage:
 * - Press & hold (>=180ms, stationary) -> Before/After original comparison
 * - Quick double-tap (<280ms) -> 1x / 2x detail zoom toggle
 * - Drag while zoomed (2x) -> Smooth pan across image detail
 */
export function useLongPressCompare(
  options: StageGestureOptions,
): StageGestureHandlers {
  const { zoomLevel, panOffset, onCompareChange, onPanChange, onToggleZoom } = options;

  const timerRef = useRef<number | null>(null);
  const comparingRef = useRef(false);
  const pointerDownRef = useRef(false);
  const draggingPanRef = useRef(false);
  const movedRef = useRef(false);
  const downPosRef = useRef({ x: 0, y: 0, time: 0 });
  const panOriginRef = useRef({ x: 0, y: 0 });
  const lastTapTimeRef = useRef(0);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const stopCompare = useCallback(() => {
    clearTimer();
    if (comparingRef.current) {
      comparingRef.current = false;
      onCompareChange(false);
    }
  }, [clearTimer, onCompareChange]);

  useEffect(() => {
    return () => {
      clearTimer();
    };
  }, [clearTimer]);

  const onPointerDown = useCallback(
    (e: PointerEvent<HTMLElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      pointerDownRef.current = true;
      movedRef.current = false;
      draggingPanRef.current = false;
      downPosRef.current = { x: e.clientX, y: e.clientY, time: performance.now() };
      panOriginRef.current = { ...panOffset };

      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failures on synthetic events
      }

      clearTimer();
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        if (pointerDownRef.current && !movedRef.current) {
          comparingRef.current = true;
          onCompareChange(true);
        }
      }, LONG_PRESS_DELAY_MS);
    },
    [clearTimer, onCompareChange, panOffset],
  );

  const onPointerMove = useCallback(
    (e: PointerEvent<HTMLElement>) => {
      if (!pointerDownRef.current) return;
      const dx = e.clientX - downPosRef.current.x;
      const dy = e.clientY - downPosRef.current.y;
      const dist = Math.hypot(dx, dy);

      if (dist > MOVE_CANCEL_THRESHOLD_PX) {
        movedRef.current = true;
        clearTimer();
        if (!comparingRef.current && zoomLevel === 2) {
          draggingPanRef.current = true;
          const maxPan = 260;
          const nextX = Math.max(-maxPan, Math.min(maxPan, panOriginRef.current.x + dx));
          const nextY = Math.max(-maxPan, Math.min(maxPan, panOriginRef.current.y + dy));
          onPanChange({ x: nextX, y: nextY });
        }
      }
    },
    [clearTimer, onPanChange, zoomLevel],
  );

  const finishPointer = useCallback(
    (e: PointerEvent<HTMLElement>, allowTap: boolean) => {
      const wasComparing = comparingRef.current;
      const wasMoved = movedRef.current;
      const elapsed = performance.now() - downPosRef.current.time;

      pointerDownRef.current = false;
      draggingPanRef.current = false;
      stopCompare();

      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        try {
          e.currentTarget.releasePointerCapture(e.pointerId);
        } catch {
          // Ignore release failures
        }
      }

      if (allowTap && !wasComparing && !wasMoved && elapsed < 250) {
        const now = performance.now();
        if (now - lastTapTimeRef.current <= DOUBLE_TAP_WINDOW_MS) {
          lastTapTimeRef.current = 0;
          onToggleZoom();
        } else {
          lastTapTimeRef.current = now;
        }
      }
    },
    [onToggleZoom, stopCompare],
  );

  const onPointerUp = useCallback(
    (e: PointerEvent<HTMLElement>) => finishPointer(e, true),
    [finishPointer],
  );

  const onPointerCancel = useCallback(
    (e: PointerEvent<HTMLElement>) => finishPointer(e, false),
    [finishPointer],
  );

  const onPointerLeave = useCallback(
    (e: PointerEvent<HTMLElement>) => {
      if (!draggingPanRef.current) {
        finishPointer(e, false);
      }
    },
    [finishPointer],
  );

  const onContextMenu = useCallback((e: MouseEvent<HTMLElement>) => {
    e.preventDefault();
  }, []);

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onPointerLeave,
    onContextMenu,
  };
}

/**
 * Reliable double-click & mobile double-tap helper for resetting individual sliders to 0.
 */
export function useDoubleTapReset(onReset: () => void): {
  onDoubleClick: () => void;
  onTouchEnd: () => void;
} {
  const lastTouchRef = useRef(0);

  const onDoubleClick = useCallback(() => {
    onReset();
  }, [onReset]);

  const onTouchEnd = useCallback(() => {
    const now = performance.now();
    if (now - lastTouchRef.current <= DOUBLE_TAP_WINDOW_MS) {
      lastTouchRef.current = 0;
      onReset();
    } else {
      lastTouchRef.current = now;
    }
  }, [onReset]);

  return { onDoubleClick, onTouchEnd };
}
