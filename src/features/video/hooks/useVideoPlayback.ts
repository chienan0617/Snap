import { useCallback, useEffect } from 'react';
import { getActiveClipAtTime } from '../engine/timelineMath';
import { VideoPlaybackEngine } from '../engine/videoPlaybackEngine';
import { useVideoStore } from '../store/useVideoStore';

const SINGLE_FRAME_MS = 33; // ~1 frame at 30fps
const ONE_SECOND_MS = 1000;

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable;
}

export interface UseVideoPlaybackOptions {
  engine: VideoPlaybackEngine | null;
  disabled?: boolean;
}

/**
 * Bridges VideoPlaybackEngine with React lifecycle, play/pause/loop syncing,
 * seeking, and IME-safe pro NLE keyboard shortcuts.
 */
export function useVideoPlayback({ engine, disabled = false }: UseVideoPlaybackOptions) {
  const projectId = useVideoStore((s) => s.projectId);
  const payload = useVideoStore((s) => s.payload);
  const isPlaying = useVideoStore((s) => s.isPlaying);
  const comparingOriginal = useVideoStore((s) => s.comparingOriginal);
  const setCurrentTimeMs = useVideoStore((s) => s.setCurrentTimeMs);
  const setIsPlaying = useVideoStore((s) => s.setIsPlaying);
  const setMissingAssetIds = useVideoStore((s) => s.setMissingAssetIds);
  const undo = useVideoStore((s) => s.undo);
  const redo = useVideoStore((s) => s.redo);
  const showToast = useVideoStore((s) => s.showToast);

  // Sync project assets & re-render current frame whenever payload, projectId, or engine changes
  useEffect(() => {
    if (!engine || !projectId) return;

    engine.setPayload(projectId, payload);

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
  }, [engine, payload, projectId, setMissingAssetIds]);

  // Sync hold-to-compare original flag to preview engine
  useEffect(() => {
    if (!engine) return;
    engine.setComparingOriginal(comparingOriginal);
  }, [comparingOriginal, engine]);

  // Drive playback loop (including seamless Loop playback when loopEnabled is true)
  useEffect(() => {
    if (!engine) return;

    if (isPlaying) {
      let stopped = false;

      const startCycle = (startMs: number) => {
        if (stopped || !engine) return;
        const st = useVideoStore.getState();
        engine.play(
          (timeMs) => {
            setCurrentTimeMs(timeMs);
          },
          () => {
            if (stopped) return;
            const latest = useVideoStore.getState();
            if (latest.loopEnabled && latest.totalDurationMs > 0) {
              setCurrentTimeMs(0);
              startCycle(0);
            } else {
              setIsPlaying(false);
            }
          },
          {
            startTimeMs: startMs,
            payload: st.payload,
          },
        );
      };

      startCycle(useVideoStore.getState().currentTimeMs);

      return () => {
        stopped = true;
        engine.pause();
      };
    }

    engine.pause();
    return undefined;
  }, [engine, isPlaying, setCurrentTimeMs, setIsPlaying]);

  const seekTo = useCallback(
    (timeMs: number) => {
      const st = useVideoStore.getState();
      const clamped = Math.max(0, Math.min(st.totalDurationMs, Math.round(timeMs)));
      st.setCurrentTimeMs(clamped);
      if (engine) {
        void engine.seekTo(clamped);
      }
    },
    [engine],
  );

  const togglePlay = useCallback(() => {
    const st = useVideoStore.getState();
    if (st.totalDurationMs <= 0) return;
    if (st.isPlaying) {
      st.setIsPlaying(false);
    } else {
      // Unlock Web Audio directly inside the user click/Space gesture call stack
      engine?.unlockPlaybackFromGesture();
      if (st.currentTimeMs >= st.totalDurationMs - 20) {
        st.setCurrentTimeMs(0);
      }
      st.setIsPlaying(true);
    }
  }, [engine]);

  const stepFrame = useCallback(
    (direction: -1 | 1, multiplier = 1) => {
      const st = useVideoStore.getState();
      if (st.totalDurationMs <= 0) return;
      if (st.isPlaying) st.setIsPlaying(false);
      seekTo(st.currentTimeMs + direction * SINGLE_FRAME_MS * multiplier);
    },
    [seekTo],
  );

  const jumpToAdjacentCutOrMarker = useCallback(
    (direction: -1 | 1) => {
      const st = useVideoStore.getState();
      if (st.totalDurationMs <= 0) return;
      if (st.isPlaying) st.setIsPlaying(false);

      const points = new Set<number>([0, st.totalDurationMs]);
      for (const c of st.payload.clips) {
        points.add(c.timelineStartMs);
      }
      for (const m of st.payload.markers ?? []) {
        points.add(m.timeMs);
      }
      const sorted = Array.from(points).sort((a, b) => a - b);
      const cur = st.currentTimeMs;

      if (direction < 0) {
        const prev = [...sorted].reverse().find((t) => t < cur - 40);
        seekTo(prev ?? 0);
      } else {
        const next = sorted.find((t) => t > cur + 40);
        seekTo(next ?? st.totalDurationMs);
      }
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
      const lower = e.key.toLowerCase();

      if (mod && lower === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          if (redo()) showToast('已重做');
        } else {
          if (undo()) showToast('已復原');
        }
        return;
      }

      if (mod && lower === 'y') {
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
        if (e.shiftKey) {
          const st = useVideoStore.getState();
          if (st.isPlaying) st.setIsPlaying(false);
          seekTo(st.currentTimeMs - ONE_SECOND_MS);
        } else {
          stepFrame(-1);
        }
        return;
      }

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (e.shiftKey) {
          const st = useVideoStore.getState();
          if (st.isPlaying) st.setIsPlaying(false);
          seekTo(st.currentTimeMs + ONE_SECOND_MS);
        } else {
          stepFrame(1);
        }
        return;
      }

      if (!mod && lower === 's') {
        const st = useVideoStore.getState();
        if (st.payload.clips.length === 0) return;
        e.preventDefault();
        const res = st.splitSelectedClip(st.currentTimeMs);
        if (!res.ok) showToast(res.error.message, 'error');
        else showToast('已於播放頭位置分割片段', 'success');
        return;
      }

      if (!mod && (lower === 'q' || lower === 'w')) {
        const st = useVideoStore.getState();
        const active = getActiveClipAtTime(st.payload.clips, st.currentTimeMs);
        if (!active) return;
        e.preventDefault();
        const edge = lower === 'q' ? 'start' : 'end';
        const res = st.trimClipToPlayheadAction(active.clip.id, edge, st.currentTimeMs);
        if (!res.ok) showToast(res.error.message, 'error');
        else showToast(edge === 'start' ? '已裁切入點至播放頭' : '已裁切出點至播放頭', 'success');
        return;
      }

      if (!mod && lower === 'm') {
        const st = useVideoStore.getState();
        if (st.totalDurationMs <= 0) return;
        e.preventDefault();
        st.addMarker(st.currentTimeMs);
        showToast('已新增時間軸標記', 'success');
        return;
      }

      if (!mod && lower === 'l') {
        const st = useVideoStore.getState();
        e.preventDefault();
        const next = !st.loopEnabled;
        st.setLoopEnabled(next);
        showToast(next ? '已開啟循環播放' : '已關閉循環播放');
        return;
      }

      if (!mod && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        const st = useVideoStore.getState();
        st.setTimelineZoomPxPerSec(Math.round(st.timelineZoomPxPerSec * 1.25));
        return;
      }

      if (!mod && e.key === '-') {
        e.preventDefault();
        const st = useVideoStore.getState();
        st.setTimelineZoomPxPerSec(Math.round(st.timelineZoomPxPerSec * 0.8));
        return;
      }

      if (!mod && (e.key === 'Delete' || e.key === 'Backspace')) {
        const st = useVideoStore.getState();
        if (!st.selectedItem) return;
        e.preventDefault();
        if (st.selectedItem.kind === 'clip') {
          st.removeClip(st.selectedItem.id);
          showToast('已刪除影片片段');
        } else if (st.selectedItem.kind === 'audio') {
          st.removeAudioClip(st.selectedItem.id);
          showToast('已移除背景音樂');
        } else if (st.selectedItem.kind === 'pip') {
          st.removePipClip(st.selectedItem.id);
          showToast('已移除重疊素材');
        } else if (st.selectedItem.kind === 'effect') {
          st.removeEffectClip(st.selectedItem.id);
          showToast('已移除視覺特效');
        } else if (st.selectedItem.kind === 'subtitle') {
          st.removeSubtitleCue(st.selectedItem.id);
          showToast('已刪除字幕');
        } else {
          st.removeOverlay(st.selectedItem.id);
          showToast('已刪除覆蓋層');
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [disabled, redo, seekTo, showToast, stepFrame, togglePlay, undo]);

  return {
    seekTo,
    togglePlay,
    stepFrame,
    jumpToAdjacentCutOrMarker,
  };
}
