import { useCallback, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { TIMELINE_SNAP_THRESHOLD_PX } from '../constants/videoConfig';
import { findNearestSnapTimeMs, getClipEffectiveDurationMs } from '../engine/timelineMath';
import { useVideoStore } from '../store/useVideoStore';
import type { AudioTrackClip, TimelineOverlayItem, VideoClip } from '../types/video.types';

export interface UseTimelineDragOptions {
  pxPerSec: number;
  onSeek: (timeMs: number) => void;
}

function collectSnapTargetsMs(includePlayhead: boolean): number[] {
  const st = useVideoStore.getState();
  const targets: number[] = [0, st.totalDurationMs];
  if (includePlayhead) {
    targets.push(st.currentTimeMs);
  }
  for (const clip of st.payload.clips) {
    targets.push(clip.timelineStartMs);
    targets.push(clip.timelineStartMs + getClipEffectiveDurationMs(clip));
  }
  for (const marker of st.payload.markers ?? []) {
    targets.push(marker.timeMs);
  }
  return targets;
}

/**
 * Unified mouse + touch Pointer Events controller for timeline scrubbing,
 * clip head/tail trimming, overlay range drag, BGM track move/trim, and magnetic snapping.
 */
export function useTimelineDrag({ pxPerSec, onSeek }: UseTimelineDragOptions) {
  const pxPerMs = Math.max(0.01, pxPerSec / 1000);
  const snapThresholdMs = Math.round(TIMELINE_SNAP_THRESHOLD_PX / pxPerMs);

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

  const audioDragRef = useRef<{
    audioId: string;
    mode: 'move' | 'start' | 'end';
    startClientX: number;
    initialTimelineStartMs: number;
    initialTrimStartMs: number;
    initialTrimEndMs: number;
    sourceDurationMs: number;
    moved: boolean;
  } | null>(null);

  const rangeDragRef = useRef<{
    kind: 'pip' | 'effect' | 'subtitle';
    id: string;
    mode: 'move' | 'start' | 'end';
    startClientX: number;
    initialStartMs: number;
    initialEndMs: number;
    moved: boolean;
  } | null>(null);

  const applySnapIfEnabled = useCallback(
    (candidateMs: number, includePlayhead: boolean): number => {
      const st = useVideoStore.getState();
      if (!st.snapEnabled) {
        if (st.activeSnapLineMs !== null) st.setActiveSnapLineMs(null);
        return Math.max(0, Math.round(candidateMs));
      }
      const res = findNearestSnapTimeMs(
        candidateMs,
        collectSnapTargetsMs(includePlayhead),
        snapThresholdMs,
      );
      st.setActiveSnapLineMs(res.snappedToMs);
      return Math.max(0, res.timeMs);
    },
    [snapThresholdMs],
  );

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
      const rawMs = Math.max(0, Math.round(x / pxPerMs));
      const snappedMs = applySnapIfEnabled(rawMs, false);
      onSeek(snappedMs);
    },
    [applySnapIfEnabled, onSeek, pxPerMs],
  );

  const moveScrub = useCallback(
    (e: ReactPointerEvent<HTMLElement>, scrollContainer: HTMLElement | null) => {
      if (!scrubRef.current) return;
      const scrollLeft = scrollContainer?.scrollLeft ?? scrubRef.current.scrollLeft;
      const x = e.clientX - (scrubRef.current.trackLeft + scrollLeft) + scrollLeft;
      const rawMs = Math.max(0, Math.round(x / pxPerMs));
      const snappedMs = applySnapIfEnabled(rawMs, false);
      onSeek(snappedMs);
    },
    [applySnapIfEnabled, onSeek, pxPerMs],
  );

  const endScrub = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    if (!scrubRef.current) return;
    scrubRef.current = null;
    useVideoStore.getState().setActiveSnapLineMs(null);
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

      const effDurMs = Math.max(100, getClipEffectiveDurationMs(clip));
      const effectiveSpeed = Math.max(
        0.1,
        (clip.trimEndMs - clip.trimStartMs) / effDurMs,
      );

      clipTrimRef.current = {
        clipId: clip.id,
        edge,
        startClientX: e.clientX,
        initialTrimStartMs: clip.trimStartMs,
        initialTrimEndMs: clip.trimEndMs,
        speed: effectiveSpeed,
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

  const computeOverlayBounds = useCallback(
    (
      drag: NonNullable<typeof overlayDragRef.current>,
      clientX: number,
    ): { startMs: number; endMs: number } => {
      const deltaPx = clientX - drag.startClientX;
      const deltaMs = Math.round(deltaPx / pxPerMs);
      const span = drag.initialEndMs - drag.initialStartMs;
      let startMs = drag.initialStartMs;
      let endMs = drag.initialEndMs;

      if (drag.mode === 'move') {
        const total = Math.max(span, useVideoStore.getState().totalDurationMs);
        const rawStart = Math.max(0, Math.min(total - span, drag.initialStartMs + deltaMs));
        const snappedStart = applySnapIfEnabled(rawStart, true);
        startMs = Math.max(0, Math.min(total - span, snappedStart));
        endMs = startMs + span;
      } else if (drag.mode === 'start') {
        startMs = applySnapIfEnabled(drag.initialStartMs + deltaMs, true);
      } else {
        endMs = applySnapIfEnabled(drag.initialEndMs + deltaMs, true);
      }

      return { startMs, endMs };
    },
    [applySnapIfEnabled, pxPerMs],
  );

  const moveOverlayDrag = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const drag = overlayDragRef.current;
      if (!drag) return;
      const deltaPx = e.clientX - drag.startClientX;
      if (Math.abs(deltaPx) < 2 && !drag.moved) return;
      drag.moved = true;

      const { startMs, endMs } = computeOverlayBounds(drag, e.clientX);
      useVideoStore.getState().updateOverlay(drag.overlayId, { startMs, endMs }, false);
    },
    [computeOverlayBounds],
  );

  const endOverlayDrag = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const drag = overlayDragRef.current;
      if (!drag) return;
      overlayDragRef.current = null;
      useVideoStore.getState().setActiveSnapLineMs(null);
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      if (!drag.moved) return;

      const { startMs, endMs } = computeOverlayBounds(drag, e.clientX);
      useVideoStore.getState().updateOverlay(drag.overlayId, { startMs, endMs }, true);
    },
    [computeOverlayBounds],
  );

  // --- BGM Audio Track Drag (Move / Trim Start / Trim End) ---
  const beginAudioDrag = useCallback(
    (
      e: ReactPointerEvent<HTMLElement>,
      audio: AudioTrackClip,
      mode: 'move' | 'start' | 'end',
    ) => {
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      useVideoStore.getState().setSelectedItem({ kind: 'audio', id: audio.id });

      audioDragRef.current = {
        audioId: audio.id,
        mode,
        startClientX: e.clientX,
        initialTimelineStartMs: audio.timelineStartMs,
        initialTrimStartMs: audio.trimStartMs,
        initialTrimEndMs: audio.trimEndMs,
        sourceDurationMs: audio.sourceDurationMs,
        moved: false,
      };
    },
    [],
  );

  const computeAudioPatch = useCallback(
    (
      drag: NonNullable<typeof audioDragRef.current>,
      clientX: number,
    ): Partial<AudioTrackClip> => {
      const deltaMs = Math.round((clientX - drag.startClientX) / pxPerMs);
      if (drag.mode === 'move') {
        const rawStart = Math.max(0, drag.initialTimelineStartMs + deltaMs);
        const snappedStart = applySnapIfEnabled(rawStart, true);
        return { timelineStartMs: Math.max(0, snappedStart) };
      }
      if (drag.mode === 'start') {
        const maxShift = drag.initialTrimEndMs - drag.initialTrimStartMs - 200;
        const minShift = -Math.min(drag.initialTrimStartMs, drag.initialTimelineStartMs);
        const rawShift = Math.max(minShift, Math.min(maxShift, deltaMs));
        const rawTimelineStart = drag.initialTimelineStartMs + rawShift;
        const snappedTimelineStart = applySnapIfEnabled(rawTimelineStart, true);
        const appliedShift = Math.max(
          minShift,
          Math.min(maxShift, snappedTimelineStart - drag.initialTimelineStartMs),
        );
        return {
          timelineStartMs: Math.max(0, drag.initialTimelineStartMs + appliedShift),
          trimStartMs: Math.max(0, drag.initialTrimStartMs + appliedShift),
        };
      }
      // mode === 'end'
      const rawDur = Math.max(200, drag.initialTrimEndMs - drag.initialTrimStartMs + deltaMs);
      const rawEndOnTimeline = drag.initialTimelineStartMs + rawDur;
      const snappedEndOnTimeline = applySnapIfEnabled(rawEndOnTimeline, true);
      const snappedDur = Math.max(200, snappedEndOnTimeline - drag.initialTimelineStartMs);
      const nextTrimEnd = Math.min(
        drag.sourceDurationMs,
        Math.max(drag.initialTrimStartMs + 200, drag.initialTrimStartMs + snappedDur),
      );
      return { trimEndMs: nextTrimEnd };
    },
    [applySnapIfEnabled, pxPerMs],
  );

  const moveAudioDrag = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const drag = audioDragRef.current;
      if (!drag) return;
      if (Math.abs(e.clientX - drag.startClientX) < 2 && !drag.moved) return;
      drag.moved = true;
      const patch = computeAudioPatch(drag, e.clientX);
      useVideoStore.getState().updateAudioClip(drag.audioId, patch, false);
    },
    [computeAudioPatch],
  );

  const endAudioDrag = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const drag = audioDragRef.current;
      if (!drag) return;
      audioDragRef.current = null;
      useVideoStore.getState().setActiveSnapLineMs(null);
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      if (!drag.moved) return;
      const patch = computeAudioPatch(drag, e.clientX);
      useVideoStore.getState().updateAudioClip(drag.audioId, patch, true);
    },
    [computeAudioPatch],
  );

  // --- Generic Time-Ranged Track Drag (PiP / Effect / Subtitle) ---
  const beginRangeDrag = useCallback(
    (
      e: ReactPointerEvent<HTMLElement>,
      kind: 'pip' | 'effect' | 'subtitle',
      item: { id: string; startMs: number; endMs: number },
      mode: 'move' | 'start' | 'end',
    ) => {
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      useVideoStore.getState().setSelectedItem({ kind, id: item.id });

      rangeDragRef.current = {
        kind,
        id: item.id,
        mode,
        startClientX: e.clientX,
        initialStartMs: item.startMs,
        initialEndMs: item.endMs,
        moved: false,
      };
    },
    [],
  );

  const commitRangeDragUpdate = useCallback(
    (
      drag: NonNullable<typeof rangeDragRef.current>,
      clientX: number,
      recordHistory: boolean,
    ) => {
      const deltaMs = Math.round((clientX - drag.startClientX) / pxPerMs);
      const span = drag.initialEndMs - drag.initialStartMs;
      let startMs = drag.initialStartMs;
      let endMs = drag.initialEndMs;

      if (drag.mode === 'move') {
        const total = Math.max(span, useVideoStore.getState().totalDurationMs);
        const rawStart = Math.max(0, Math.min(total - span, drag.initialStartMs + deltaMs));
        const snappedStart = applySnapIfEnabled(rawStart, true);
        startMs = Math.max(0, Math.min(total - span, snappedStart));
        endMs = startMs + span;
      } else if (drag.mode === 'start') {
        startMs = applySnapIfEnabled(drag.initialStartMs + deltaMs, true);
      } else {
        endMs = applySnapIfEnabled(drag.initialEndMs + deltaMs, true);
      }

      const st = useVideoStore.getState();
      if (drag.kind === 'pip') {
        st.updatePipClip(drag.id, { startMs, endMs }, recordHistory);
      } else if (drag.kind === 'effect') {
        st.updateEffectClip(drag.id, { startMs, endMs }, recordHistory);
      } else {
        st.updateSubtitleCue(drag.id, { startMs, endMs }, recordHistory);
      }
    },
    [applySnapIfEnabled, pxPerMs],
  );

  const moveRangeDrag = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const drag = rangeDragRef.current;
      if (!drag) return;
      if (Math.abs(e.clientX - drag.startClientX) < 2 && !drag.moved) return;
      drag.moved = true;
      commitRangeDragUpdate(drag, e.clientX, false);
    },
    [commitRangeDragUpdate],
  );

  const endRangeDrag = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const drag = rangeDragRef.current;
      if (!drag) return;
      rangeDragRef.current = null;
      useVideoStore.getState().setActiveSnapLineMs(null);
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      if (!drag.moved) return;
      commitRangeDragUpdate(drag, e.clientX, true);
    },
    [commitRangeDragUpdate],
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
    beginAudioDrag,
    moveAudioDrag,
    endAudioDrag,
    beginRangeDrag,
    moveRangeDrag,
    endRangeDrag,
  };
}
