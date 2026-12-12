import { useCallback, useEffect, type MutableRefObject } from 'react';
import { VideoPlaybackEngine } from '../engine/videoPlaybackEngine';
import { useVideoStore } from '../store/useVideoStore';

const SINGLE_FRAME_MS = 33; // ~1 frame at 30fps

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable;
}

export interface UseVideoPlaybackOptions {
  engineRef: MutableRefObject<VideoPlaybackEngine | null>;
  disabled?: boolean;
}

/**
 * Bridges VideoPlaybackEngine with React lifecycle, play/pause syncing,
 * seeking, and IME-safe keyboard shortcuts (Space, Left/Right 1-frame step, Undo/Redo).
 */
export function useVideoPlayback({ engineRef, disabled = false }: UseVideoPlaybackOptions) {
  const projectId = useVideoStore((s) => s.projectId);
  const payload = useVideoStore((s) => s.payload);
  const isPlaying = useVideoStore((s) => s.isPlaying);
  const setCurrentTimeMs = useVideoStore((s) => s.setCurrentTimeMs);
  const setIsPlaying = useVideoStore((s) => s.setIsPlaying);
  const setMissingAssetIds = useVideoStore((s) => s.setMissingAssetIds);
  const undo = useVideoStore((s) => s.undo);
  const redo = useVideoStore((s) => s.redo);
  const showToast = useVideoStore((s) => s.showToast);

  // Sync project assets & re-render current frame whenever payload changes
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine || !projectId) return;

    let cancelled = false;
    const sync = async () => {
      const { missingAssetIds } = await engine.syncProject(projectId, payload);
      if (cancelled) return;
      setMissingAssetIds(missingAssetIds);
      if (!useVideoStore.getState().isPlaying) {
        await engine.seekTo(useVideoStore.getState().currentTimeMs);
      }
    };
    void sync();

    return () => {
      cancelled = true;
    };
  }, [engineRef, payload, projectId, setMissingAssetIds]);

  // Drive playback loop when isPlaying toggles
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;

    if (isPlaying) {
      engine.play(
        (timeMs) => {
          setCurrentTimeMs(timeMs);
        },
        () => {
          setIsPlaying(false);
        },
      );
    } else {
      engine.pause();
    }
  }, [engineRef, isPlaying, setCurrentTimeMs, setIsPlaying]);

  const seekTo = useCallback(
    (timeMs: number) => {
      const st = useVideoStore.getState();
      const clamped = Math.max(0, Math.min(st.totalDurationMs, Math.round(timeMs)));
      st.setCurrentTimeMs(clamped);
      const engine = engineRef.current;
      if (engine) {
        void engine.seekTo(clamped);
      }
    },
    [engineRef],
  );

  const togglePlay = useCallback(() => {
    const st = useVideoStore.getState();
    if (st.totalDurationMs <= 0) return;
    if (st.isPlaying) {
      st.setIsPlaying(false);
    } else {
      if (st.currentTimeMs >= st.totalDurationMs - 20) {
        seekTo(0);
      }
      st.setIsPlaying(true);
    }
  }, [seekTo]);

  const stepFrame = useCallback(
    (direction: -1 | 1) => {
      const st = useVideoStore.getState();
      if (st.totalDurationMs <= 0) return;
      if (st.isPlaying) st.setIsPlaying(false);
      seekTo(st.currentTimeMs + direction * SINGLE_FRAME_MS);
    },
    [seekTo],
  );

  // IME-safe keyboard shortcuts
  useEffect(() => {
    if (disabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // Strictly guard Traditional Chinese IME composition
      if (e.isComposing || e.keyCode === 229) return;
      if (isEditableElement(e.target)) return;

      const mod = e.ctrlKey || e.metaKey;

      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          if (redo()) showToast('已重做');
        } else {
          if (undo()) showToast('已復原');
        }
        return;
      }

      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        if (redo()) showToast('已重做');
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
        return;
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepFrame(-1);
        return;
      }

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepFrame(1);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [disabled, redo, showToast, stepFrame, togglePlay, undo]);

  return {
    seekTo,
    togglePlay,
    stepFrame,
  };
}
