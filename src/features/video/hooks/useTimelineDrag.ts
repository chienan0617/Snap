import { useCallback, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { useVideoStore } from '../store/useVideoStore';
import type { TimelineOverlayItem, VideoClip } from '../types/video.types';

export interface UseTimelineDragOptions {
  pxPerSec: number;
  onSeek: (timeMs: number) => void;
}

/**
 * Unified mouse + touch Pointer Events controller for timeline scrubbing,
 * clip head/tail trimming, and overlay range adjustments.
 */
export function useTimelineDrag({ pxPerSec, onSeek }: UseTimelineDragOptions) {
  const pxPerMs = Math.max(0.01, pxPerSec / 1000);

  const scrubRef = useRef<{
    trackLeft: number;
    scrollLeft: number;
  } | null>(null);

  const clipTrimRef = useRef<{
    clipId: string;
    edge: 'start' | 'end';
    startClientX: number;
    initialTrimStartMs: number;
    initialTrimEndMs: number;
    speed: number;
    moved: boolean;
  } | null>(null);

  const overlayDragRef = useRef<{
    overlayId: string;
    mode: 'move' | 'start' | 'end';
    startClientX: number;
    initialStartMs: number;
    initialEndMs: number;
    moved: boolean;
  } | null>(null);

  // --- Playhead / Ruler Scrubbing ---
  const beginScrub = useCallback(
    (e: ReactPointerEvent<HTMLElement>, scrollContainer: HTMLElement | null) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const scrollLeft = scrollContainer?.scrollLeft ?? 0;
      e.currentTarget.setPointerCapture(e.pointerId);
      scrubRef.current = { trackLeft: rect.left - scrollLeft, scrollLeft };

      const st = useVideoStore.getState();
      if (st.isPlaying) st.setIsPlaying(false);

      const x = e.clientX - rect.left;
      onSeek(Math.max(0, Math.round(x / pxPerMs)));
    },
    [onSeek, pxPerMs],
  );

  const moveScrub = useCallback(
    (e: ReactPointerEvent<HTMLElement>, scrollContainer: HTMLElement | null) => {
      if (!scrubRef.current) return;
      const scrollLeft = scrollContainer?.scrollLeft ?? scrubRef.current.scrollLeft;
      const x = e.clientX - (scrubRef.current.trackLeft + scrollLeft) + scrollLeft;
      onSeek(Math.max(0, Math.round(x / pxPerMs)));
    },
    [onSeek, pxPerMs],
  );

  const endScrub = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    if (!scrubRef.current) return;
    scrubRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  }, []);

  // --- Clip Trim Head / Tail ---
  const beginClipTrim = useCallback(
    (e: ReactPointerEvent<HTMLElement>, clip: VideoClip, edge: 'start' | 'end') => {
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      const st = useVideoStore.getState();
      if (st.isPlaying) st.setIsPlaying(false);
      st.setSelectedItem({ kind: 'clip', id: clip.id });

      clipTrimRef.current = {
        clipId: clip.id,
        edge,
        startClientX: e.clientX,
        initialTrimStartMs: clip.trimStartMs,
        initialTrimEndMs: clip.trimEndMs,
        speed: clip.speed,
        moved: false,
      };
    },
    [],
  );

  const moveClipTrim = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const drag = clipTrimRef.current;
      if (!drag) return;
      const deltaPx = e.clientX - drag.startClientX;
      if (Math.abs(deltaPx) < 2 && !drag.moved) return;
      drag.moved = true;

      const deltaSourceMs = Math.round((deltaPx / pxPerMs) * drag.speed);
      const nextStart =
        drag.edge === 'start' ? drag.initialTrimStartMs + deltaSourceMs : drag.initialTrimStartMs;
      const nextEnd =
        drag.edge === 'end' ? drag.initialTrimEndMs + deltaSourceMs : drag.initialTrimEndMs;

      useVideoStore.getState().trimClipAction(drag.clipId, nextStart, nextEnd, false);
    },
    [pxPerMs],
  );

  const endClipTrim = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const drag = clipTrimRef.current;
      if (!drag) return;
      clipTrimRef.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      if (!drag.moved) return;

      const deltaPx = e.clientX - drag.startClientX;
      const deltaSourceMs = Math.round((deltaPx / pxPerMs) * drag.speed);
      const nextStart =
        drag.edge === 'start' ? drag.initialTrimStartMs + deltaSourceMs : drag.initialTrimStartMs;
      const nextEnd =
        drag.edge === 'end' ? drag.initialTrimEndMs + deltaSourceMs : drag.initialTrimEndMs;

      const res = useVideoStore.getState().trimClipAction(drag.clipId, nextStart, nextEnd, true);
      if (!res.ok) {
        useVideoStore.getState().showToast(res.error.message, 'error');
      }
    },
    [pxPerMs],
  );

  // --- Overlay Time Range Drag (Move / Resize Start / Resize End) ---
  const beginOverlayDrag = useCallback(
    (
      e: ReactPointerEvent<HTMLElement>,
      overlay: TimelineOverlayItem,
      mode: 'move' | 'start' | 'end',
    ) => {
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      useVideoStore.getState().setSelectedItem({ kind: 'overlay', id: overlay.id });

      overlayDragRef.current = {
        overlayId: overlay.id,
        mode,
        startClientX: e.clientX,
        initialStartMs: overlay.startMs,
        initialEndMs: overlay.endMs,
        moved: false,
      };
    },
    [],
  );

  const moveOverlayDrag = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const drag = overlayDragRef.current;
      if (!drag) return;
      const deltaPx = e.clientX - drag.startClientX;
      if (Math.abs(deltaPx) < 2 && !drag.moved) return;
      drag.moved = true;

      const deltaMs = Math.round(deltaPx / pxPerMs);
      const span = drag.initialEndMs - drag.initialStartMs;
      let startMs = drag.initialStartMs;
      let endMs = drag.initialEndMs;

      if (drag.mode === 'move') {
        const total = Math.max(span, useVideoStore.getState().totalDurationMs);
        startMs = Math.max(0, Math.min(total - span, drag.initialStartMs + deltaMs));
        endMs = startMs + span;
      } else if (drag.mode === 'start') {
        startMs = drag.initialStartMs + deltaMs;
      } else {
        endMs = drag.initialEndMs + deltaMs;
      }

      useVideoStore.getState().updateOverlay(drag.overlayId, { startMs, endMs }, false);
    },
    [pxPerMs],
  );

  const endOverlayDrag = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const drag = overlayDragRef.current;
      if (!drag) return;
      overlayDragRef.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      if (!drag.moved) return;

      const deltaPx = e.clientX - drag.startClientX;
      const deltaMs = Math.round(deltaPx / pxPerMs);
      const span = drag.initialEndMs - drag.initialStartMs;
      let startMs = drag.initialStartMs;
      let endMs = drag.initialEndMs;

      if (drag.mode === 'move') {
        const total = Math.max(span, useVideoStore.getState().totalDurationMs);
        startMs = Math.max(0, Math.min(total - span, drag.initialStartMs + deltaMs));
        endMs = startMs + span;
      } else if (drag.mode === 'start') {
        startMs = drag.initialStartMs + deltaMs;
      } else {
        endMs = drag.initialEndMs + deltaMs;
      }

      useVideoStore.getState().updateOverlay(drag.overlayId, { startMs, endMs }, true);
    },
    [pxPerMs],
  );

  return {
    beginScrub,
    moveScrub,
    endScrub,
    beginClipTrim,
    moveClipTrim,
    endClipTrim,
    beginOverlayDrag,
    moveOverlayDrag,
    endOverlayDrag,
  };
}
