import { useCallback, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { MAX_AUDIO_DURATION_MS, MIN_AUDIO_CLIP_DURATION_MS } from '../constants/audioConfig';
import { clampAudioSpeed, getAudioClipDurationMs } from '../engine/audioTimelineMath';
import { useAudioStore } from '../store/useAudioStore';
import type { AudioClip } from '../types/audio.types';

export interface ActiveClipDragPreview {
  mode: 'move' | 'trim-left' | 'trim-right';
  clipId: string;
  trackId: string;
  timelineStartMs: number;
  trimStartMs: number;
  trimEndMs: number;
}

interface UseWaveformDragOptions {
  zoomPxPerSec: number;
  trackRowHeightPx: number;
  headerWidthPx: number;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  onSeek: (timeMs: number) => void;
}

/**
 * Pointer-capture gesture engine for:
 *  - Time ruler playhead scrubbing
 *  - Horizontal & cross-track clip drag-to-move (single undo commit on drop)
 *  - Left / Right waveform Trim handles (live preview + single undo commit on release)
 */
export function useWaveformDrag({
  zoomPxPerSec,
  trackRowHeightPx,
  headerWidthPx,
  scrollContainerRef,
  onSeek,
}: UseWaveformDragOptions) {
  const [dragPreview, setDragPreview] = useState<ActiveClipDragPreview | null>(null);
  const previewRef = useRef<ActiveClipDragPreview | null>(null);

  const clientXToTimeMs = useCallback(
    (clientX: number): number => {
      const scroller = scrollContainerRef.current;
      if (!scroller) return 0;
      const rect = scroller.getBoundingClientRect();
      const xInTimeline = clientX - rect.left + scroller.scrollLeft - headerWidthPx;
      const rawMs = Math.round((Math.max(0, xInTimeline) / Math.max(1, zoomPxPerSec)) * 1000);
      return Math.max(0, Math.min(MAX_AUDIO_DURATION_MS, rawMs));
    },
    [headerWidthPx, scrollContainerRef, zoomPxPerSec],
  );

  const handleRulerPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      onSeek(clientXToTimeMs(e.clientX));

      const onMove = (ev: PointerEvent) => {
        onSeek(clientXToTimeMs(ev.clientX));
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [clientXToTimeMs, onSeek],
  );

  const startClipMove = useCallback(
    (e: ReactPointerEvent<HTMLElement>, clip: AudioClip) => {
      if (e.button !== 0) return;
      e.stopPropagation();

      useAudioStore.getState().setSelectedClipId(clip.id);

      const startX = e.clientX;
      const startY = e.clientY;
      const origStartMs = clip.timelineStartMs;
      const tracks = useAudioStore.getState().payload.tracks;
      const origTrackIdx = Math.max(
        0,
        tracks.findIndex((t) => t.id === clip.trackId),
      );

      let moved = false;

      const onMove = (ev: PointerEvent) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        if (!moved && Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
        moved = true;

        const deltaMs = Math.round((dx / Math.max(1, zoomPxPerSec)) * 1000);
        const clipDur = getAudioClipDurationMs(clip);
        const nextStartMs = Math.max(
          0,
          Math.min(MAX_AUDIO_DURATION_MS - clipDur, origStartMs + deltaMs),
        );

        const rowOffset = Math.round(dy / Math.max(40, trackRowHeightPx));
        const currentTracks = useAudioStore.getState().payload.tracks;
        const targetIdx = Math.max(0, Math.min(currentTracks.length - 1, origTrackIdx + rowOffset));
        const targetTrackId = currentTracks[targetIdx]?.id ?? clip.trackId;

        const nextPreview: ActiveClipDragPreview = {
          mode: 'move',
          clipId: clip.id,
          trackId: targetTrackId,
          timelineStartMs: nextStartMs,
          trimStartMs: clip.trimStartMs,
          trimEndMs: clip.trimEndMs,
        };
        previewRef.current = nextPreview;
        setDragPreview(nextPreview);
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);

        const finalPreview = previewRef.current;
        previewRef.current = null;
        setDragPreview(null);

        if (moved && finalPreview) {
          const res = useAudioStore
            .getState()
            .moveClipAction(
              clip.id,
              finalPreview.trackId,
              finalPreview.timelineStartMs,
              true,
            );
          if (!res.ok) {
            useAudioStore.getState().showToast(res.error.message, 'error');
          }
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [trackRowHeightPx, zoomPxPerSec],
  );

  const startClipTrim = useCallback(
    (e: ReactPointerEvent<HTMLElement>, clip: AudioClip, edge: 'left' | 'right') => {
      if (e.button !== 0) return;
      e.stopPropagation();
      e.preventDefault();

      useAudioStore.getState().setSelectedClipId(clip.id);

      const startX = e.clientX;
      const speed = clampAudioSpeed(clip.speed);
      const origTrimStart = clip.trimStartMs;
      const origTrimEnd = clip.trimEndMs;
      const origTimelineStart = clip.timelineStartMs;
      const origEndMs = origTimelineStart + getAudioClipDurationMs(clip);
      const minSourceSpan = Math.ceil(MIN_AUDIO_CLIP_DURATION_MS * speed);

      let moved = false;

      const onMove = (ev: PointerEvent) => {
        const dx = ev.clientX - startX;
        if (!moved && Math.abs(dx) < 3) return;
        moved = true;

        const deltaTimelineMs = Math.round((dx / Math.max(1, zoomPxPerSec)) * 1000);
        const deltaSourceMs = Math.round(deltaTimelineMs * speed);

        let nextTrimStart = origTrimStart;
        let nextTrimEnd = origTrimEnd;
        let nextTimelineStart = origTimelineStart;

        if (edge === 'left') {
          nextTrimStart = Math.max(
            0,
            Math.min(origTrimEnd - minSourceSpan, origTrimStart + deltaSourceMs),
          );
          const nextDur = getAudioClipDurationMs({
            trimStartMs: nextTrimStart,
            trimEndMs: origTrimEnd,
            speed,
          });
          nextTimelineStart = Math.max(0, origEndMs - nextDur);
        } else {
          const maxSourceByTimeline =
            origTrimStart + Math.floor((MAX_AUDIO_DURATION_MS - origTimelineStart) * speed);
          const maxTrimEnd = Math.min(clip.sourceDurationMs, maxSourceByTimeline);
          nextTrimEnd = Math.max(
            origTrimStart + minSourceSpan,
            Math.min(maxTrimEnd, origTrimEnd + deltaSourceMs),
          );
        }

        const nextPreview: ActiveClipDragPreview = {
          mode: edge === 'left' ? 'trim-left' : 'trim-right',
          clipId: clip.id,
          trackId: clip.trackId,
          timelineStartMs: nextTimelineStart,
          trimStartMs: nextTrimStart,
          trimEndMs: nextTrimEnd,
        };
        previewRef.current = nextPreview;
        setDragPreview(nextPreview);
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);

        const finalPreview = previewRef.current;
        previewRef.current = null;
        setDragPreview(null);

        if (moved && finalPreview) {
          const res = useAudioStore.getState().trimClipAction(
            clip.id,
            finalPreview.trimStartMs,
            finalPreview.trimEndMs,
            {
              anchorRightEdge: edge === 'left',
              recordHistory: true,
            },
          );
          if (!res.ok) {
            useAudioStore.getState().showToast(res.error.message, 'error');
          }
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [zoomPxPerSec],
  );

  return {
    dragPreview,
    handleRulerPointerDown,
    startClipMove,
    startClipTrim,
  };
}
